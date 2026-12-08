import { Injectable, Logger, Optional } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";

import { PrismaService } from "../database/prisma.service";
import { carregarBaseCotacao } from "./cotacao-comparacao.service";
import { compararCotacao } from "./cotacao-comparacao.util";
import type { ComparacaoCotacao } from "./cotacao-comparacao.util";
import { centavosParaDecimal, formatarCentavosBRL, formatarPrecoBRL, somarCentavos, totalLinhaCentavos } from "./cotacao-dinheiro.util";
import { formatarQuantidade } from "./cotacao-mensagem.util";
import { formatarNumeroCotacao, formatarNumeroPedido } from "./cotacao-numero.util";
import { CotacaoPedidoPdfService } from "./cotacao-pedido-pdf.service";
import { CotacaoError } from "./cotacoes.errors";
import type { GerarPedidosDto } from "./dto/cotacao-pedido.dto";

/**
 * Pedido de compra (Fase 61, D-15, D-18, D-23). Cada pedido guarda um snapshot (dados da loja, identificacao do
 * fornecedor e linhas) para que o documento possa ser regerado identico. D-18: so itens, quantidades, precos e
 * dados da loja; nenhum campo de pagamento, entrega ou prazo existe no que e gravado. Nada vai para o Athos.
 */

/** Linha gravada em PedidoCompra.itens. Dinheiro e quantidade em texto; totalCentavos e inteiro em texto. */
export interface PedidoLinha {
  itemCodigo: string;
  nome: string;
  unidade: string | null;
  quantidade: string;
  precoUnitario: string;
  totalCentavos: string;
}

/** Snapshot gravado em PedidoCompra.snapshot. */
export interface PedidoSnapshot {
  versao: 1;
  numero: string;
  cotacaoNumero: string;
  geradoEm: string;
  loja: { nome: string; cnpj: string; endereco: string; telefones: string; email: string; logoUrl: string };
  fornecedor: { codigo: string; nome: string; documento: string };
}

export interface PedidoResumo {
  id: string;
  numero: string;
  fornecedorCodigo: string;
  fornecedorNome: string;
  total: string;
  totalItens: number;
  canceladoEm: Date | null;
  temPdf: boolean;
  criadoEm: Date;
}

export interface PedidoDetalhe extends PedidoResumo {
  cotacaoId: string;
  cotacaoFornecedorId: string;
  itens: PedidoLinha[];
  snapshot: PedidoSnapshot;
  pdfObjectName: string | null;
}

export interface PedidosGerados {
  pedidos: PedidoResumo[];
  /** itens que nenhum fornecedor cotou (modo otimizada) */
  itensSemOferta: string[];
  /** itens do resultado que ja estavam em outro pedido ativo (modo otimizada) e foram pulados */
  jaEmPedido: string[];
}

export interface PedidoParaEnvio {
  id: string;
  numero: string;
  cotacaoId: string;
  fornecedorId: string;
  fornecedorNome: string;
  lojaNome: string;
  itens: Array<{ nome: string; quantidade: string; unidade: string | null; precoUnitario: string; total: string }>;
  total: string;
}

interface Escolha {
  itemCodigo: string;
  fornecedorCodigo: string;
}

interface RegistroPedido {
  id: string;
  cotacaoId: string;
  cotacaoFornecedorId: string;
  numeroPedido: number;
  total: unknown;
  itens: unknown;
  snapshot: unknown;
  pdfObjectName: string | null;
  canceladoEm: Date | null;
  criadoEm: Date;
}

const STATUS_GERAVEIS: ReadonlyArray<string> = ["ABERTA", "FECHADA"];

function maiusculo(codigo: string): string {
  return codigo.trim().toUpperCase();
}

function textoConfig(valor: string | undefined): string {
  return (valor ?? "").trim();
}

function linhasDe(registro: { itens: unknown }): PedidoLinha[] {
  return Array.isArray(registro.itens) ? (registro.itens as PedidoLinha[]) : [];
}

@Injectable()
export class PedidoCompraService {
  private readonly logger = new Logger(PedidoCompraService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Optional() private readonly pdf?: CotacaoPedidoPdfService,
  ) {}

  /**
   * Gera um pedido por fornecedor vencedor. Tudo em uma transacao: a linha da cotacao e travada primeiro (UPDATE),
   * de modo que duas geracoes simultaneas se serializam e a segunda ve os itens da primeira como ja pedidos. Toda
   * validacao acontece antes do primeiro nextval, para nao queimar numeros em requisicoes rejeitadas.
   */
  async gerar(cotacaoId: string, dto: GerarPedidosDto): Promise<PedidosGerados> {
    const gerados = await this.prisma.$transaction(async (tx) => {
      try {
        await tx.cotacao.update({ where: { id: cotacaoId }, data: { atualizadoEm: new Date() } });
      } catch (erro) {
        if ((erro as { code?: string }).code === "P2025") {
          throw new CotacaoError("COTACAO_NAO_ENCONTRADA", "Cotacao nao encontrada.", 404);
        }
        throw erro;
      }

      const base = await carregarBaseCotacao(tx, cotacaoId);
      if (!STATUS_GERAVEIS.includes(base.cotacao.status)) {
        throw new CotacaoError(
          "COTACAO_NAO_EDITAVEL",
          "Pedidos de compra so podem ser gerados com a cotacao aberta ou fechada.",
          409,
        );
      }
      if (base.entrada.respostas.length === 0) {
        throw new CotacaoError("SEM_RESPOSTAS_ACEITAS", "Aceite pelo menos um preco de fornecedor antes de gerar pedidos.", 422);
      }

      // Itens ja cobertos por pedido ativo (relido depois da trava).
      const ativos = (await tx.pedidoCompra.findMany({
        where: { cotacaoId, canceladoEm: null },
        select: { itens: true },
      })) as Array<{ itens: unknown }>;
      const jaPedidos = new Set<string>();
      for (const p of ativos) for (const l of linhasDe(p)) jaPedidos.add(l.itemCodigo);

      const comparacao = compararCotacao(base.entrada);
      const itensSemOferta: string[] = [];
      const jaEmPedido: string[] = [];
      let escolhas: Escolha[];

      if (dto.modo === "manual") {
        escolhas = this.validarEscolhas(dto.escolhas ?? [], comparacao, jaPedidos);
      } else {
        escolhas = [];
        for (const item of comparacao.itens) {
          if (item.melhorFornecedorCodigo === null) {
            itensSemOferta.push(item.codigo);
          } else if (jaPedidos.has(item.codigo)) {
            jaEmPedido.push(item.codigo);
          } else {
            escolhas.push({ itemCodigo: item.codigo, fornecedorCodigo: item.melhorFornecedorCodigo });
          }
        }
      }

      // Agrupa por fornecedor (codigo crescente) e itens na ordem da cotacao.
      const ordemItem = new Map(comparacao.itens.map((i, idx) => [i.codigo, idx] as const));
      const porFornecedor = new Map<string, string[]>();
      for (const e of escolhas) {
        const lista = porFornecedor.get(e.fornecedorCodigo) ?? [];
        lista.push(e.itemCodigo);
        porFornecedor.set(e.fornecedorCodigo, lista);
      }

      const loja = {
        nome: textoConfig(this.config.get<string>("EMPRESA_NOME")),
        cnpj: textoConfig(this.config.get<string>("EMPRESA_CNPJ")),
        endereco: textoConfig(this.config.get<string>("EMPRESA_ENDERECO")),
        telefones: textoConfig(this.config.get<string>("EMPRESA_TELEFONES")),
        email: textoConfig(this.config.get<string>("EMPRESA_EMAIL")),
        logoUrl: textoConfig(this.config.get<string>("EMPRESA_LOGO_URL")),
      };
      const geradoEm = new Date();
      const cotacaoNumero = formatarNumeroCotacao(base.cotacao.numeroCotacao);

      const codigosFornecedor = Array.from(porFornecedor.keys()).sort((a, b) => {
        const fa = base.fornecedores.findIndex((f) => f.codigo === a);
        const fb = base.fornecedores.findIndex((f) => f.codigo === b);
        return fa - fb;
      });

      const criados: RegistroPedido[] = [];
      for (const codigo of codigosFornecedor) {
        const fornecedor = base.fornecedores.find((f) => f.codigo === codigo)!;
        const linhas: PedidoLinha[] = (porFornecedor.get(codigo) ?? [])
          .sort((a, b) => (ordemItem.get(a) ?? 0) - (ordemItem.get(b) ?? 0))
          .map((itemCodigo) => {
            const item = base.itens.find((i) => i.codigo === itemCodigo)!;
            const oferta = comparacao.itens[ordemItem.get(itemCodigo)!].ofertas.find((o) => o.fornecedorCodigo === codigo)!;
            return {
              itemCodigo,
              nome: item.nome,
              unidade: item.unidade,
              quantidade: item.quantidade,
              precoUnitario: oferta.precoUnitario,
              totalCentavos: totalLinhaCentavos(oferta.precoUnitario, item.quantidade).toString(),
            };
          });
        const total = somarCentavos(linhas.map((l) => BigInt(l.totalCentavos)));

        const linhasSeq = await tx.$queryRaw<Array<{ nextval: number | bigint }>>`SELECT nextval('"PedidoCompra_numeroPedido_seq"')::integer AS nextval`;
        const numeroPedido = Number(linhasSeq[0].nextval);
        const snapshot: PedidoSnapshot = {
          versao: 1,
          numero: formatarNumeroPedido(numeroPedido),
          cotacaoNumero,
          geradoEm: geradoEm.toISOString(),
          loja,
          fornecedor: { codigo: fornecedor.codigo, nome: fornecedor.nome, documento: fornecedor.documento ?? "" },
        };
        const criado = await tx.pedidoCompra.create({
          data: {
            cotacaoId,
            cotacaoFornecedorId: fornecedor.id,
            numeroPedido,
            total: centavosParaDecimal(total),
            itens: linhas as unknown as Prisma.InputJsonValue,
            snapshot: snapshot as unknown as Prisma.InputJsonValue,
          },
        });
        criados.push(criado as RegistroPedido);
      }

      return { criados, itensSemOferta, jaEmPedido };
    });

    this.logger.log(`Cotacao ${cotacaoId}: ${gerados.criados.length} pedido(s) de compra gerado(s)`);
    // PDF depois do commit, em segundo plano e em fila (um Chromium por vez): a resposta nao espera o render e uma
    // falha de PDF nunca a derruba; o download regera o PDF quando o objeto nao existe (plano 61-19).
    void this.gerarPdfs(gerados.criados.map((p) => p.id));
    return {
      pedidos: gerados.criados.map((p) => this.resumir(p)),
      itensSemOferta: gerados.itensSemOferta,
      jaEmPedido: gerados.jaEmPedido,
    };
  }

  /** Gera e guarda o PDF de cada pedido, em sequencia. Nunca lanca. */
  private async gerarPdfs(ids: string[]): Promise<void> {
    if (!this.pdf) return;
    for (const id of ids) {
      try {
        await this.pdf.gerarEArmazenar(id);
      } catch (erro) {
        this.logger.warn(`PDF do pedido ${id} nao gerado (${erro instanceof Error ? erro.name : "ErroDesconhecido"})`);
      }
    }
  }

  async listar(cotacaoId: string): Promise<PedidoResumo[]> {
    const cotacao = await this.prisma.cotacao.findUnique({ where: { id: cotacaoId }, select: { id: true } });
    if (!cotacao) {
      throw new CotacaoError("COTACAO_NAO_ENCONTRADA", "Cotacao nao encontrada.", 404);
    }
    const pedidos = (await this.prisma.pedidoCompra.findMany({
      where: { cotacaoId },
      orderBy: { numeroPedido: "asc" },
    })) as RegistroPedido[];
    return pedidos.map((p) => this.resumir(p));
  }

  async obter(pedidoId: string): Promise<PedidoDetalhe> {
    const pedido = await this.carregar(pedidoId);
    return {
      ...this.resumir(pedido),
      cotacaoId: pedido.cotacaoId,
      cotacaoFornecedorId: pedido.cotacaoFornecedorId,
      itens: linhasDe(pedido),
      snapshot: pedido.snapshot as PedidoSnapshot,
      pdfObjectName: pedido.pdfObjectName ?? null,
    };
  }

  /** Cancela uma unica vez; os itens ficam livres para um novo pedido. */
  async cancelar(pedidoId: string): Promise<PedidoResumo> {
    await this.carregar(pedidoId);
    // Condicional no banco: de dois cancelamentos simultaneos so um muda a linha.
    const resultado = await this.prisma.pedidoCompra.updateMany({
      where: { id: pedidoId, canceladoEm: null },
      data: { canceladoEm: new Date() },
    });
    if (resultado.count !== 1) {
      throw new CotacaoError("TRANSICAO_INVALIDA", "Este pedido de compra ja foi cancelado.", 409);
    }
    return this.resumir(await this.carregar(pedidoId));
  }

  /** Dados ja formatados em pt-BR para a mensagem de envio (plano 61-13). Pedido cancelado nao e enviado. */
  async obterParaEnvio(pedidoId: string): Promise<PedidoParaEnvio> {
    const pedido = await this.carregar(pedidoId);
    if (pedido.canceladoEm) {
      throw new CotacaoError("TRANSICAO_INVALIDA", "Este pedido de compra foi cancelado e nao pode ser enviado.", 409);
    }
    const snapshot = pedido.snapshot as PedidoSnapshot;
    return {
      id: pedido.id,
      numero: formatarNumeroPedido(pedido.numeroPedido),
      cotacaoId: pedido.cotacaoId,
      fornecedorId: pedido.cotacaoFornecedorId,
      fornecedorNome: snapshot.fornecedor.nome,
      lojaNome: snapshot.loja.nome,
      itens: linhasDe(pedido).map((l) => ({
        nome: l.nome,
        // quantidade nao e dinheiro: ate 3 casas cabem sem perda em um number
        quantidade: formatarQuantidade(Number(l.quantidade)),
        unidade: l.unidade,
        precoUnitario: formatarPrecoBRL(l.precoUnitario),
        total: formatarCentavosBRL(BigInt(l.totalCentavos)),
      })),
      total: formatarPrecoBRL(new Prisma.Decimal(pedido.total as Prisma.Decimal.Value).toFixed(2)),
    };
  }

  private async carregar(pedidoId: string): Promise<RegistroPedido> {
    const pedido = (await this.prisma.pedidoCompra.findUnique({ where: { id: pedidoId } })) as RegistroPedido | null;
    if (!pedido) {
      throw new CotacaoError("PEDIDO_NAO_ENCONTRADO", "Pedido de compra nao encontrado.", 404);
    }
    return pedido;
  }

  private resumir(p: RegistroPedido): PedidoResumo {
    const snapshot = p.snapshot as PedidoSnapshot;
    return {
      id: p.id,
      numero: formatarNumeroPedido(p.numeroPedido),
      fornecedorCodigo: snapshot.fornecedor.codigo,
      fornecedorNome: snapshot.fornecedor.nome,
      total: new Prisma.Decimal(p.total as Prisma.Decimal.Value).toFixed(2),
      totalItens: linhasDe(p).length,
      canceladoEm: p.canceladoEm ?? null,
      temPdf: !!p.pdfObjectName,
      criadoEm: p.criadoEm,
    };
  }

  /**
   * Valida as escolhas manuais contra as respostas ACEITA (T-61-45): codigo desconhecido, item repetido ou
   * fornecedor sem preco aceito para o item e ESCOLHA_INVALIDA; item ja em pedido ativo e ITEM_JA_NO_PEDIDO.
   */
  private validarEscolhas(entrada: Escolha[], comparacao: ComparacaoCotacao, jaPedidos: Set<string>): Escolha[] {
    const escolhas = entrada.map((e) => ({ itemCodigo: maiusculo(e.itemCodigo), fornecedorCodigo: maiusculo(e.fornecedorCodigo) }));
    const itensPorCodigo = new Map(comparacao.itens.map((i) => [i.codigo, i] as const));
    const invalidas: string[] = [];
    const vistos = new Set<string>();
    for (const e of escolhas) {
      const item = itensPorCodigo.get(e.itemCodigo);
      const aceito = item?.ofertas.some((o) => o.fornecedorCodigo === e.fornecedorCodigo) ?? false;
      if (!item || vistos.has(e.itemCodigo) || !aceito) invalidas.push(e.itemCodigo);
      vistos.add(e.itemCodigo);
    }
    if (invalidas.length > 0) {
      throw new CotacaoError(
        "ESCOLHA_INVALIDA",
        `Escolha invalida para os itens: ${Array.from(new Set(invalidas)).join(", ")}. Cada item precisa de um preco aceito do fornecedor escolhido e aparecer uma unica vez.`,
        422,
      );
    }
    const ocupados = escolhas.filter((e) => jaPedidos.has(e.itemCodigo)).map((e) => e.itemCodigo);
    if (ocupados.length > 0) {
      throw new CotacaoError(
        "ITEM_JA_NO_PEDIDO",
        `Estes itens ja estao em um pedido de compra ativo: ${ocupados.join(", ")}. Cancele o pedido para escolher de novo.`,
        409,
      );
    }
    return escolhas;
  }
}
