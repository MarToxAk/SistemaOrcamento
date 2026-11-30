import { BadRequestException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { PrismaService } from "../database/prisma.service";
import {
  AthosContaReceberBaixaService,
  BaixaAthosError,
} from "../integrations/athos/athos-conta-receber-baixa.service";
import { resolverConfigBaixaAthos } from "./cobranca-baixa-athos.service";

/**
 * Troca do vencimento dos titulos no Athos ao emitir um boleto pela primeira vez (quick 261130-p5k).
 *
 * Contrato: `aplicar` NUNCA lanca. O boleto ja foi emitido na EFI e salvo; uma falha aqui apenas e
 * reportada (status 'falhou') e pode ser repetida por `retentar` (idempotente: titulos ja na data sao pulados).
 * O boleto atualizado (boletoOrigemId) nunca altera vencimentos no Athos.
 */

export type StatusVencimentoAthos = "alterado" | "nada_a_alterar" | "falhou" | "nao_solicitado";

export interface VencimentoAthosResultado {
  status: StatusVencimentoAthos;
  alterados: number[];
  jaNaData: number[];
  ignoradosRecebidos: number[];
  novoVencimento: string | null;
  mensagem?: string;
  codigo?: string;
}

export const VENCIMENTO_ATHOS_NAO_SOLICITADO: VencimentoAthosResultado = Object.freeze({
  status: "nao_solicitado",
  alterados: [],
  jaNaData: [],
  ignoradosRecebidos: [],
  novoVencimento: null,
}) as VencimentoAthosResultado;

export interface AplicarVencimentoAthosInput {
  idclienteAthos: number;
  idcontasReceber: number[];
  /** YYYY-MM-DD (ou ISO datetime; so os 10 primeiros caracteres contam) */
  expireAt: string;
}

const MSG_PERMISSAO =
  "Sem permissão de escrita no Athos para alterar o vencimento. Peça ao responsável pelo banco do Athos para liberar UPDATE em conta_receber e INSERT em log.";
const MSG_GENERICA = "Não foi possível alterar o vencimento no Athos.";

@Injectable()
export class CobrancaVencimentoAthosService {
  private readonly logger = new Logger(CobrancaVencimentoAthosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly athosBaixa: AthosContaReceberBaixaService,
    private readonly config: ConfigService,
  ) {}

  /** NUNCA lanca. */
  async aplicar(input: AplicarVencimentoAthosInput): Promise<VencimentoAthosResultado> {
    const novoVencimento = String(input.expireAt ?? "").slice(0, 10);
    try {
      const { idFuncionario } = resolverConfigBaixaAthos((k) => this.config.get<string>(k)).constantes;
      const r = await this.athosBaixa.trocarVencimentoTitulos({
        idclienteAthos: input.idclienteAthos,
        idcontasReceber: input.idcontasReceber,
        novoVencimento,
        idFuncionario,
      });
      const alterados = r.alterados.map((a) => a.idcontareceber);
      const resultado: VencimentoAthosResultado = {
        status: alterados.length > 0 ? "alterado" : "nada_a_alterar",
        alterados,
        jaNaData: r.jaNaData,
        ignoradosRecebidos: r.ignoradosRecebidos,
        novoVencimento: r.novoVencimento,
      };
      if (r.ignoradosRecebidos.length > 0) {
        resultado.mensagem = `Título(s) já recebido(s) no Athos, vencimento não alterado: ${r.ignoradosRecebidos.join(", ")}.`;
      }
      return resultado;
    } catch (err) {
      const codigo = err instanceof BaixaAthosError ? err.codigo : "ERRO_INESPERADO";
      let mensagem = MSG_GENERICA;
      if (err instanceof BaixaAthosError) {
        mensagem = err.codigo === "PERMISSAO_NEGADA" ? MSG_PERMISSAO : err.message.slice(0, 300);
      }
      this.logger.error(
        `Troca de vencimento no Athos falhou: codigo=${codigo} titulos=${(input.idcontasReceber ?? []).join(",")}`,
      );
      return {
        status: "falhou",
        alterados: [],
        jaNaData: [],
        ignoradosRecebidos: [],
        novoVencimento: novoVencimento || null,
        mensagem,
        codigo,
      };
    }
  }

  /** Repete somente a troca de vencimento de um boleto de primeira emissao ja gerado. */
  async retentar(cobrancaBoletoId: number): Promise<VencimentoAthosResultado> {
    const boleto = await this.prisma.cobrancaBoleto.findUnique({
      where: { id: cobrancaBoletoId },
      include: { titulos: true },
    });
    if (!boleto) throw new NotFoundException("Boleto não encontrado.");
    if (boleto.boletoOrigemId) {
      throw new BadRequestException("Boleto atualizado não altera o vencimento no Athos.");
    }
    if (boleto.status !== "pendente") {
      throw new BadRequestException("Só é possível trocar o vencimento de boleto pendente.");
    }
    const expireAt = String(boleto.expireAt ?? "").trim();
    const titulos = boleto.titulos ?? [];
    if (!expireAt || titulos.length === 0) {
      throw new BadRequestException("Boleto sem vencimento ou sem títulos para alterar.");
    }
    return this.aplicar({
      idclienteAthos: boleto.idclienteAthos,
      idcontasReceber: titulos.map((t) => t.idcontareceber),
      expireAt,
    });
  }
}
