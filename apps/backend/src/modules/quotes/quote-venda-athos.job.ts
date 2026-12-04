/**
 * Lanca no caixa do Athos a venda dos orcamentos quitados por PIX (EFI).
 *
 * So roda com ATHOS_VENDA_AUTOMATICA exatamente "true" (Box ligado, papelaria desligada). A cada 5 minutos:
 * 1. marca como `pendente` os PIX quitados nos ultimos 7 dias ainda nao avaliados;
 * 2. com caixa aberto, lanca cada pendente; com caixa fechado, eles esperam o proximo abrir;
 * 3. o que nao da para lancar sozinho (ou passou de 7 dias) vira `falha` e gera UMA nota privada na conversa.
 *
 * Sem duplicar: a transacao no Athos trava o orcamento e recusa se ele ja tem venda; nesse caso o orcamento e
 * so marcado como lancado. Isso cobre tambem a queda entre o COMMIT no Athos e a gravacao aqui, e a venda que o
 * caixa fez importando o orcamento. Venda digitada no PDV sem importar o orcamento nao tem como ser detectada.
 */
import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Cron, CronExpression } from "@nestjs/schedule";
import type { Prisma } from "@prisma/client";

import { PrismaService } from "../database/prisma.service";
import { AthosVendaService } from "../integrations/athos/athos-venda.service";
import { type VendaAthosCodigo, VendaAthosError } from "../integrations/athos/athos-venda.util";
import { ChatwootService } from "../integrations/chatwoot/chatwoot.service";
import { comTravaAdvisory } from "../pesquisa/pesquisa-trava";
import { paraCentavos } from "./quote-payment.util";

/** Distinta de 520001, 520101, 520102 (pesquisa) e 600101 (Receita). */
export const CHAVE_TRAVA_VENDA_ATHOS = 530101;
export const DIAS_ESPERA_VENDA = 7;
const MAX_POR_CICLO = 50;
const MAX_ERRO = 300;

/** Problema do ambiente, nao do orcamento: continua pendente e o ciclo para. */
const ERROS_DE_AMBIENTE: ReadonlySet<VendaAthosCodigo> = new Set<VendaAthosCodigo>([
  "CAIXA_FECHADO",
  "ATHOS_INDISPONIVEL",
  "PERMISSAO_NEGADA",
  "ESQUEMA_DIVERGENTE",
  "CONFIG_INVALIDA",
  "RECURSO_DESLIGADO",
  "AMBIENTE_TESTE_HOST_REAL",
]);
/** Pode ser passageiro (deadlock, queda no meio): continua pendente, mas os outros orcamentos seguem. */
const ERROS_PASSAGEIROS: ReadonlySet<VendaAthosCodigo> = new Set<VendaAthosCodigo>(["ERRO_BANCO", "ERRO_INTERNO"]);

const CAMPOS = {
  id: true,
  internalNumber: true,
  externalQuoteId: true,
  conversationId: true,
  total: true,
  paidTotal: true,
  paymentDiscount: true,
  paymentNote: true,
  paymentConfirmedAt: true,
} satisfies Prisma.QuoteSelect;

type QuotePendente = Prisma.QuoteGetPayload<{ select: typeof CAMPOS }>;

export interface ResumoVendaAthos {
  pendentes: number;
  lancadas: number;
  falhas: number;
  caixaAberto: boolean;
}

@Injectable()
export class QuoteVendaAthosJob {
  private readonly logger = new Logger(QuoteVendaAthosJob.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly venda: AthosVendaService,
    private readonly chatwoot: ChatwootService,
    private readonly config: ConfigService,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES, { name: "quote-venda-athos" })
  async executar(): Promise<ResumoVendaAthos | null> {
    if (this.config.get<string>("ATHOS_VENDA_AUTOMATICA") !== "true") return null;
    try {
      const trava = await comTravaAdvisory(this.prisma, CHAVE_TRAVA_VENDA_ATHOS, () => this.ciclo(new Date()));
      return trava.executou ? trava.resultado : null;
    } catch (err) {
      this.logger.error(`Venda automatica: ciclo falhou: ${this.mensagem(err)}`);
      return null;
    }
  }

  private async ciclo(agora: Date): Promise<ResumoVendaAthos> {
    const limite = new Date(agora.getTime() - DIAS_ESPERA_VENDA * 24 * 60 * 60 * 1000);
    const resumo: ResumoVendaAthos = { pendentes: 0, lancadas: 0, falhas: 0, caixaAberto: false };

    await this.prisma.quote.updateMany({
      where: {
        athosVendaStatus: null,
        status: { not: "CANCELADO" },
        paymentSource: "EFI",
        paymentMethod: "PIX",
        paymentConfirmedAt: { gte: limite },
        paidTotal: { gt: 0 },
        pendingTotal: { lte: 0 },
        externalQuoteId: { gt: 0 },
        // Parte paga no cartao nao pode entrar inteira como PIX.
        paymentTransactions: { none: { method: { not: "PIX" } } },
      },
      data: { athosVendaStatus: "pendente" },
    });
    await this.prisma.quote.updateMany({
      where: { athosVendaStatus: "pendente", status: "CANCELADO" },
      data: { athosVendaStatus: "ignorada", athosVendaErro: "Orcamento cancelado antes do lancamento." },
    });

    const pendentes = await this.prisma.quote.findMany({
      where: { athosVendaStatus: "pendente" },
      select: CAMPOS,
      orderBy: { paymentConfirmedAt: "asc" },
      take: MAX_POR_CICLO,
    });
    resumo.pendentes = pendentes.length;
    if (pendentes.length === 0) return resumo;

    const idvendedor = Number(this.config.get("ATHOS_ORCAMENTO_ID_VENDEDOR"));
    const terminal = Number(this.config.get("ATHOS_ORCAMENTO_ID_TERMINAL")) || 1;
    if (!Number.isInteger(idvendedor) || idvendedor <= 0) {
      this.logger.error("Venda automatica: ATHOS_ORCAMENTO_ID_VENDEDOR nao configurado - nada foi lancado.");
      return resumo;
    }
    let caixa: Awaited<ReturnType<AthosVendaService["buscarCaixaAberto"]>> = null;
    try {
      caixa = await this.venda.buscarCaixaAberto(terminal);
    } catch (err) {
      this.logger.warn(`Venda automatica: nao foi possivel consultar o caixa: ${this.mensagem(err)}`);
    }
    resumo.caixaAberto = caixa !== null;

    let ambienteOk = caixa !== null;
    for (const quote of pendentes) {
      if (ambienteOk && caixa) {
        const r = await this.lancar(quote, caixa, idvendedor);
        if (r === "lancada") resumo.lancadas++;
        if (r === "falha") resumo.falhas++;
        if (r === "ambiente") ambienteOk = false;
        if (r === "lancada" || r === "falha") continue;
      }
      if (quote.paymentConfirmedAt && quote.paymentConfirmedAt < limite) {
        await this.registrarFalha(quote, `Nao foi possivel lancar em ${DIAS_ESPERA_VENDA} dias.`);
        resumo.falhas++;
      }
    }

    if (resumo.lancadas > 0 || resumo.falhas > 0) {
      this.logger.log(
        `Venda automatica: pendentes=${resumo.pendentes} lancadas=${resumo.lancadas} falhas=${resumo.falhas}.`,
      );
    }
    return resumo;
  }

  private async lancar(
    quote: QuotePendente,
    caixa: { idcaixaMovimento: number; idterminal: number },
    idvendedor: number,
  ): Promise<"lancada" | "falha" | "ambiente" | "depois"> {
    const pago = paraCentavos(quote.paidTotal);
    // Quem pagou o total cheio nao usou o desconto do PIX.
    const desconto = pago >= paraCentavos(quote.total) ? 0 : paraCentavos(quote.paymentDiscount);
    let idvenda: number;
    try {
      const r = await this.venda.lancarVendaDeOrcamento({
        idorcamento: Number(quote.externalQuoteId),
        idvendedor,
        idterminal: caixa.idterminal,
        idcaixaMovimento: caixa.idcaixaMovimento,
        descontoCupom: desconto / 100,
        valorEsperado: pago / 100,
        simular: false,
      });
      idvenda = Number(r.idvenda);
    } catch (err) {
      const codigo = err instanceof VendaAthosError ? err.codigo : "ERRO_INTERNO";
      if (codigo === "ORCAMENTO_JA_LANCADO" && err instanceof VendaAthosError && err.idvenda) {
        idvenda = err.idvenda;
      } else {
        const msg = this.mensagem(err);
        if (ERROS_DE_AMBIENTE.has(codigo) || ERROS_PASSAGEIROS.has(codigo)) {
          this.logger.warn(`Venda automatica: orcamento ${quote.externalQuoteId} segue pendente (${codigo}): ${msg}`);
          await this.prisma.quote.update({ where: { id: quote.id }, data: { athosVendaErro: `${codigo}: ${msg}` } });
          return ERROS_DE_AMBIENTE.has(codigo) ? "ambiente" : "depois";
        }
        await this.registrarFalha(quote, msg);
        return "falha";
      }
    }

    await this.prisma.quote.update({
      where: { id: quote.id },
      data: {
        athosVendaStatus: "lancada",
        athosVendaErro: null,
        athosVendaEm: new Date(),
        saleExternalId: BigInt(idvenda),
        // Sem isto a conciliacao anotaria "Pagamento feito no caixa" num PIX.
        ...(quote.paymentNote ? {} : { paymentNote: "PIX lancado no caixa" }),
      },
    });
    return "lancada";
  }

  /** Marca a falha e avisa uma unica vez na conversa (nota privada: o cliente nao ve). */
  private async registrarFalha(quote: QuotePendente, motivo: string): Promise<void> {
    const { count } = await this.prisma.quote.updateMany({
      where: { id: quote.id, athosVendaStatus: "pendente" },
      data: { athosVendaStatus: "falha", athosVendaErro: motivo, athosVendaEm: new Date() },
    });
    this.logger.warn(`Venda automatica: orcamento ${quote.externalQuoteId} precisa de lancamento manual: ${motivo}`);
    if (count === 0 || !quote.conversationId) return;
    const valor = (paraCentavos(quote.paidTotal) / 100).toFixed(2).replace(".", ",");
    try {
      await this.chatwoot.postConversationNote(
        String(quote.conversationId),
        `⚠️ O PIX de R$ ${valor} do orçamento #${quote.externalQuoteId} não foi lançado sozinho no caixa. ` +
          `Lance a venda à mão no PDV.\nMotivo: ${motivo}`,
      );
    } catch (err) {
      this.logger.warn(`Venda automatica: nota privada falhou: ${err instanceof Error ? err.name : "erro"}`);
    }
  }

  private mensagem(err: unknown): string {
    return (err instanceof Error ? err.message : String(err)).slice(0, MAX_ERRO);
  }
}
