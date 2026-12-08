import { Injectable, Logger } from "@nestjs/common";
import { CotacaoStatus, Prisma } from "@prisma/client";

import { PrismaService } from "../database/prisma.service";
import { formatarNumeroCotacao, parseNumeroCotacao } from "./cotacao-numero.util";
import { CotacaoError } from "./cotacoes.errors";
import type { CriarCotacaoDto, ListarCotacoesQueryDto } from "./dto/cotacoes.dto";

const INT4_MAX = 2147483647;
const TAMANHO_PADRAO = 20;

export interface CotacaoResumo {
  id: string;
  numeroCotacao: number;
  numero: string;
  status: CotacaoStatus;
  titulo: string | null;
  totalItens: number;
  totalFornecedores: number;
  atualizadoEm: Date;
}

export interface CotacaoListagem {
  itens: CotacaoResumo[];
  total: number;
  pagina: number;
  tamanho: number;
}

export interface CotacaoItemDetalhe {
  id: string;
  codigo: string;
  sequencia: number;
  idprodutoAthos: number | null;
  nomeAthos: string | null;
  nome: string;
  unidade: string | null;
  quantidade: string;
  permiteFracionar: boolean;
  codigoBarra: string | null;
  observacao: string | null;
}

/** Fornecedor da cotacao SEM o token do link: so expoe se o link esta ativo e quando expira (T-61-03). */
export interface CotacaoFornecedorDetalhe {
  id: string;
  codigo: string;
  registroId: string | null;
  idfornecedorAthos: number | null;
  documento: string | null;
  nome: string;
  whatsapp: string | null;
  email: string | null;
  observacao: string | null;
  linkAtivo: boolean;
  linkExpiraEm: Date | null;
}

export interface CotacaoDetalhe {
  id: string;
  numeroCotacao: number;
  numero: string;
  status: CotacaoStatus;
  titulo: string | null;
  observacao: string | null;
  abertaEm: Date | null;
  fechadaEm: Date | null;
  canceladaEm: Date | null;
  criadoEm: Date;
  atualizadoEm: Date;
  itens: CotacaoItemDetalhe[];
  fornecedores: CotacaoFornecedorDetalhe[];
}

interface CotacaoComFilhos {
  id: string;
  numeroCotacao: number;
  status: CotacaoStatus;
  titulo: string | null;
  observacao: string | null;
  abertaEm: Date | null;
  fechadaEm: Date | null;
  canceladaEm: Date | null;
  criadoEm: Date;
  atualizadoEm: Date;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  itens: Array<Record<string, any>>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  fornecedores: Array<Record<string, any>>;
}

/** Quantidade e dinheiro saem como texto com escala fixa, nunca como number. */
function decimalTexto(valor: unknown, casas: number): string {
  return new Prisma.Decimal(valor as Prisma.Decimal.Value).toFixed(casas);
}

@Injectable()
export class CotacoesService {
  private readonly logger = new Logger(CotacoesService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Cria a cotacao em RASCUNHO; o numero vem da sequence do Postgres dentro da mesma transacao (T-61-04). */
  async criar(dto: CriarCotacaoDto): Promise<CotacaoDetalhe> {
    const criada = await this.prisma.$transaction(async (tx) => {
      const linhas = await tx.$queryRaw<Array<{ nextval: number | bigint }>>`SELECT nextval('"Cotacao_numeroCotacao_seq"')::integer AS nextval`;
      const numeroCotacao = Number(linhas[0].nextval);
      return tx.cotacao.create({
        data: {
          numeroCotacao,
          titulo: dto.titulo || null,
          observacao: dto.observacao || null,
        },
        include: { itens: true, fornecedores: true },
      });
    });
    this.logger.log(`Cotacao criada id=${criada.id} numero=${criada.numeroCotacao}`);
    return this.serializar(criada);
  }

  async listar(query: ListarCotacoesQueryDto): Promise<CotacaoListagem> {
    const pagina = query.pagina ?? 1;
    const tamanho = query.tamanho ?? TAMANHO_PADRAO;
    const where: Prisma.CotacaoWhereInput = {};
    if (query.status) where.status = query.status;

    const q = query.q?.trim();
    if (q) {
      const numeroFormatado = parseNumeroCotacao(q);
      const soDigitos = /^\d{1,10}$/.test(q) ? Number(q) : null;
      if (numeroFormatado !== null) {
        where.numeroCotacao = numeroFormatado;
      } else if (soDigitos !== null && soDigitos >= 1 && soDigitos <= INT4_MAX) {
        where.OR = [{ numeroCotacao: soDigitos }, { titulo: { contains: q, mode: "insensitive" } }];
      } else {
        where.titulo = { contains: q, mode: "insensitive" };
      }
    }

    const [total, linhas] = await Promise.all([
      this.prisma.cotacao.count({ where }),
      this.prisma.cotacao.findMany({
        where,
        orderBy: [{ atualizadoEm: "desc" }, { numeroCotacao: "desc" }],
        skip: (pagina - 1) * tamanho,
        take: tamanho,
        include: { _count: { select: { itens: true, fornecedores: true } } },
      }),
    ]);

    return {
      itens: linhas.map((c) => ({
        id: c.id,
        numeroCotacao: c.numeroCotacao,
        numero: formatarNumeroCotacao(c.numeroCotacao),
        status: c.status,
        titulo: c.titulo,
        totalItens: c._count.itens,
        totalFornecedores: c._count.fornecedores,
        atualizadoEm: c.atualizadoEm,
      })),
      total,
      pagina,
      tamanho,
    };
  }

  async obter(id: string): Promise<CotacaoDetalhe> {
    const cotacao = await this.prisma.cotacao.findUnique({
      where: { id },
      include: {
        itens: { orderBy: { sequencia: "asc" } },
        fornecedores: { orderBy: { codigo: "asc" } },
      },
    });
    if (!cotacao) {
      throw new CotacaoError("COTACAO_NAO_ENCONTRADA", "Cotacao nao encontrada.", 404);
    }
    return this.serializar(cotacao);
  }

  private serializar(c: CotacaoComFilhos): CotacaoDetalhe {
    const agora = Date.now();
    return {
      id: c.id,
      numeroCotacao: c.numeroCotacao,
      numero: formatarNumeroCotacao(c.numeroCotacao),
      status: c.status,
      titulo: c.titulo,
      observacao: c.observacao,
      abertaEm: c.abertaEm,
      fechadaEm: c.fechadaEm,
      canceladaEm: c.canceladaEm,
      criadoEm: c.criadoEm,
      atualizadoEm: c.atualizadoEm,
      itens: c.itens.map((i) => ({
        id: i.id,
        codigo: i.codigo,
        sequencia: i.sequencia,
        idprodutoAthos: i.idprodutoAthos ?? null,
        nomeAthos: i.nomeAthos ?? null,
        nome: i.nome,
        unidade: i.unidade ?? null,
        quantidade: decimalTexto(i.quantidade, 3),
        permiteFracionar: i.permiteFracionar,
        codigoBarra: i.codigoBarra ?? null,
        observacao: i.observacao ?? null,
      })),
      fornecedores: c.fornecedores.map((f) => ({
        id: f.id,
        codigo: f.codigo,
        registroId: f.registroId ?? null,
        idfornecedorAthos: f.idfornecedorAthos ?? null,
        documento: f.documento ?? null,
        nome: f.nome,
        whatsapp: f.whatsapp ?? null,
        email: f.email ?? null,
        observacao: f.observacao ?? null,
        linkAtivo: !!f.linkToken && !f.linkRevogadoEm && (!f.linkExpiraEm || new Date(f.linkExpiraEm).getTime() > agora),
        linkExpiraEm: f.linkExpiraEm ?? null,
      })),
    };
  }
}
