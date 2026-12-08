import { Injectable } from "@nestjs/common";
import { CotacaoStatus, Prisma } from "@prisma/client";

import { PrismaService } from "../database/prisma.service";
import { compararCotacao } from "./cotacao-comparacao.util";
import type { ComparacaoCotacao, ComparacaoEntrada } from "./cotacao-comparacao.util";
import { formatarNumeroCotacao } from "./cotacao-numero.util";
import { CotacaoError } from "./cotacoes.errors";

/** Delegates que a leitura precisa; aceita o PrismaService e o cliente de transacao. */
export type DbCotacao = Pick<Prisma.TransactionClient, "cotacao" | "cotacaoResposta">;

export interface CotacaoBase {
  cotacao: { id: string; numeroCotacao: number; status: CotacaoStatus };
  itens: Array<{ id: string; codigo: string; nome: string; unidade: string | null; quantidade: string }>;
  fornecedores: Array<{ id: string; codigo: string; nome: string; documento: string | null }>;
  /** Entrada do motor de comparacao: somente respostas ACEITA. */
  entrada: ComparacaoEntrada;
  /** Respostas PENDENTE (nao contam na comparacao). */
  pendentes: number;
}

/** Decimal do banco para texto com escala fixa (quantidade 3, preco 4); nunca number. */
function decimalTexto(valor: unknown, casas: number): string {
  return new Prisma.Decimal(valor as Prisma.Decimal.Value).toFixed(casas);
}

/**
 * Carrega a cotacao com itens, fornecedores e SOMENTE as respostas ACEITA (T-61-45) e monta a entrada do motor
 * de comparacao. Compartilhada com o PedidoCompraService, que a chama dentro da transacao.
 */
export async function carregarBaseCotacao(db: DbCotacao, cotacaoId: string): Promise<CotacaoBase> {
  const cotacao = await db.cotacao.findUnique({
    where: { id: cotacaoId },
    include: {
      itens: { orderBy: { sequencia: "asc" } },
      fornecedores: { orderBy: { codigo: "asc" } },
    },
  });
  if (!cotacao) {
    throw new CotacaoError("COTACAO_NAO_ENCONTRADA", "Cotacao nao encontrada.", 404);
  }
  const [aceitas, pendentes] = await Promise.all([
    db.cotacaoResposta.findMany({
      where: { situacao: "ACEITA", item: { cotacaoId } },
      select: { cotacaoItemId: true, cotacaoFornecedorId: true, precoUnitario: true, prazoDias: true, situacao: true },
    }),
    db.cotacaoResposta.count({ where: { situacao: "PENDENTE", item: { cotacaoId } } }),
  ]);

  const itens = cotacao.itens.map((i) => ({
    id: i.id,
    codigo: i.codigo,
    nome: i.nome,
    unidade: i.unidade ?? null,
    quantidade: decimalTexto(i.quantidade, 3),
  }));
  const fornecedores = cotacao.fornecedores.map((f) => ({
    id: f.id,
    codigo: f.codigo,
    nome: f.nome,
    documento: f.documento ?? null,
  }));
  const codigoItem = new Map(itens.map((i) => [i.id, i.codigo] as const));
  const codigoFornecedor = new Map(fornecedores.map((f) => [f.id, f.codigo] as const));

  const respostas: ComparacaoEntrada["respostas"] = [];
  for (const r of aceitas) {
    const itemCodigo = codigoItem.get(r.cotacaoItemId);
    const fornecedorCodigo = codigoFornecedor.get(r.cotacaoFornecedorId);
    if (!itemCodigo || !fornecedorCodigo) continue;
    respostas.push({
      itemCodigo,
      fornecedorCodigo,
      precoUnitario: decimalTexto(r.precoUnitario, 4),
      prazoDias: r.prazoDias ?? null,
      situacao: r.situacao,
    });
  }

  return {
    cotacao: { id: cotacao.id, numeroCotacao: cotacao.numeroCotacao, status: cotacao.status },
    itens,
    fornecedores,
    entrada: {
      itens: itens.map((i) => ({ codigo: i.codigo, nome: i.nome, quantidade: i.quantidade, unidade: i.unidade })),
      fornecedores: fornecedores.map((f) => ({ codigo: f.codigo, nome: f.nome })),
      respostas,
    },
    pendentes,
  };
}

export interface ComparacaoResposta {
  cotacao: { id: string; numero: string; status: CotacaoStatus };
  comparacao: ComparacaoCotacao;
  /** respostas ainda nao conferidas: nao entram na comparacao */
  pendentes: number;
}

@Injectable()
export class CotacaoComparacaoService {
  constructor(private readonly prisma: PrismaService) {}

  /** Comparacao item x fornecedor com cobertura e compra otimizada, so com respostas ACEITA (COT-05, COT-09). */
  async obter(cotacaoId: string): Promise<ComparacaoResposta> {
    const base = await carregarBaseCotacao(this.prisma, cotacaoId);
    return {
      cotacao: {
        id: base.cotacao.id,
        numero: formatarNumeroCotacao(base.cotacao.numeroCotacao),
        status: base.cotacao.status,
      },
      comparacao: compararCotacao(base.entrada),
      pendentes: base.pendentes,
    };
  }
}
