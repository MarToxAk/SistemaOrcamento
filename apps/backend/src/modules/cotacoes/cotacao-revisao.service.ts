import { Injectable, Logger } from "@nestjs/common";
import { Prisma } from "@prisma/client";

import { PrismaService } from "../database/prisma.service";
import { codigoFornecedor, codigoItem, formatarNumeroCotacao, parseCodigoFornecedor, parseCodigoItem } from "./cotacao-numero.util";
import { ehPrecoVazio, interpretarPreco } from "./cotacao-preco.util";
import { montarContextoValidacao, validarLinhas } from "./cotacao-respostas.util";
import { gravarRespostas } from "./cotacao-respostas.writer";
import { CotacaoError } from "./cotacoes.errors";
import type { AceitarRespostasDto, AtualizarRespostaDto, LancarRespostaManualDto } from "./dto/cotacao-importacao.dto";

const STATUS_EDITAVEIS = ["RASCUNHO", "ABERTA"];

export interface RespostaRevisao {
  id: string;
  itemCodigo: string;
  fornecedorCodigo: string;
  /** Texto decimal com 4 casas ("12.5000"). */
  precoUnitario: string;
  prazoDias: number | null;
  observacao: string | null;
  situacao: "PENDENTE" | "ACEITA" | "DESCARTADA";
  origem: string;
  atualizadoEm: Date;
}

export interface ResumoRevisao {
  total: number;
  pendentes: number;
  aceitas: number;
  descartadas: number;
}

export interface MatrizRespostas {
  cotacao: { id: string; numeroCotacao: number; numero: string; status: string; titulo: string | null };
  itens: Array<{ id: string; codigo: string; nome: string; unidade: string | null; quantidade: string }>;
  fornecedores: Array<{ id: string; codigo: string; nome: string }>;
  respostas: RespostaRevisao[];
  resumo: ResumoRevisao;
}

interface CotacaoCarregada {
  id: string;
  numeroCotacao: number;
  status: string;
  titulo: string | null;
  itens: Array<{ id: string; codigo: string; nome: string; unidade: string | null; quantidade: unknown }>;
  fornecedores: Array<{ id: string; codigo: string; nome: string }>;
}

/**
 * Revisao da matriz item x fornecedor (D-06, COT-05). Somente linhas ACEITA alimentam comparacao, alertas de
 * preco e pedidos; este servico nunca apaga uma resposta (descartar e uma situacao). Toda busca de resposta
 * inclui o id da cotacao, entao ids de outra cotacao nunca casam (T-61-18).
 */
@Injectable()
export class CotacaoRevisaoService {
  private readonly logger = new Logger(CotacaoRevisaoService.name);

  constructor(private readonly prisma: PrismaService) {}

  async listar(cotacaoId: string): Promise<MatrizRespostas> {
    const cotacao = await this.carregar(cotacaoId);
    const linhas = await this.prisma.cotacaoResposta.findMany({
      where: { item: { cotacaoId } },
      orderBy: [{ criadoEm: "asc" }],
    });
    const itemPorId = new Map(cotacao.itens.map((i) => [i.id, i]));
    const fornecedorPorId = new Map(cotacao.fornecedores.map((f) => [f.id, f]));
    const respostas = linhas
      .filter((r) => itemPorId.has(r.cotacaoItemId) && fornecedorPorId.has(r.cotacaoFornecedorId))
      .map((r) => this.serializar(r, itemPorId.get(r.cotacaoItemId)!.codigo, fornecedorPorId.get(r.cotacaoFornecedorId)!.codigo))
      .sort((a, b) => a.itemCodigo.localeCompare(b.itemCodigo) || a.fornecedorCodigo.localeCompare(b.fornecedorCodigo));

    return {
      cotacao: {
        id: cotacao.id,
        numeroCotacao: cotacao.numeroCotacao,
        numero: formatarNumeroCotacao(cotacao.numeroCotacao),
        status: cotacao.status,
        titulo: cotacao.titulo,
      },
      itens: cotacao.itens.map((i) => ({
        id: i.id,
        codigo: i.codigo,
        nome: i.nome,
        unidade: i.unidade ?? null,
        quantidade: new Prisma.Decimal(i.quantidade as Prisma.Decimal.Value).toFixed(3),
      })),
      fornecedores: cotacao.fornecedores.map((f) => ({ id: f.id, codigo: f.codigo, nome: f.nome })),
      respostas,
      resumo: {
        total: respostas.length,
        pendentes: respostas.filter((r) => r.situacao === "PENDENTE").length,
        aceitas: respostas.filter((r) => r.situacao === "ACEITA").length,
        descartadas: respostas.filter((r) => r.situacao === "DESCARTADA").length,
      },
    };
  }

  async atualizar(cotacaoId: string, respostaId: string, dto: AtualizarRespostaDto): Promise<RespostaRevisao> {
    const cotacao = await this.carregar(cotacaoId);
    this.exigirEditavel(cotacao.status);

    const atual = await this.prisma.cotacaoResposta.findFirst({
      where: { id: respostaId, item: { cotacaoId } },
    });
    if (!atual) throw new CotacaoError("RESPOSTA_NAO_ENCONTRADA", "Resposta não encontrada nesta cotação.", 404);

    const data: Prisma.CotacaoRespostaUpdateInput = {};
    if (dto.precoUnitario !== undefined) {
      if (ehPrecoVazio(dto.precoUnitario)) {
        throw new CotacaoError("VALOR_INVALIDO", "Informe o preço unitário.", 400);
      }
      const preco = interpretarPreco(dto.precoUnitario);
      if (!preco.ok) throw new CotacaoError("VALOR_INVALIDO", preco.erro, 400);
      data.precoUnitario = preco.valor;
    }
    if (dto.prazoDias !== undefined) data.prazoDias = dto.prazoDias;
    if (dto.observacao !== undefined) data.observacao = this.limparObservacao(dto.observacao);
    if (dto.situacao !== undefined) data.situacao = dto.situacao;
    if (Object.keys(data).length === 0) {
      throw new CotacaoError("VALOR_INVALIDO", "Nenhuma alteração informada.", 400);
    }

    const atualizada = await this.prisma.cotacaoResposta.update({ where: { id: respostaId }, data });
    this.logger.log(`Resposta atualizada id=${respostaId} cotacao=${cotacaoId} situacao=${atualizada.situacao}`);
    return this.serializar(atualizada, this.codigoDoItem(cotacao, atualizada.cotacaoItemId), this.codigoDoFornecedor(cotacao, atualizada.cotacaoFornecedorId));
  }

  /** Aceita linhas pelos ids (ate 200) ou todas as pendentes da cotacao. Devolve quantas mudaram para ACEITA. */
  async aceitar(cotacaoId: string, dto: AceitarRespostasDto): Promise<{ aceitas: number }> {
    const cotacao = await this.carregar(cotacaoId);
    this.exigirEditavel(cotacao.status);

    const temIds = Array.isArray(dto.ids) && dto.ids.length > 0;
    const todas = dto.todasPendentes === true;
    if (temIds === todas) {
      throw new CotacaoError("VALOR_INVALIDO", "Informe ids ou todasPendentes, mas não os dois.", 400);
    }

    if (todas) {
      const r = await this.prisma.cotacaoResposta.updateMany({
        where: { situacao: "PENDENTE", item: { cotacaoId } },
        data: { situacao: "ACEITA" },
      });
      this.logger.log(`Respostas aceitas cotacao=${cotacaoId} quantidade=${r.count} (todas pendentes)`);
      return { aceitas: r.count };
    }

    const ids = [...new Set(dto.ids as string[])];
    const encontradas = await this.prisma.cotacaoResposta.findMany({
      where: { id: { in: ids }, item: { cotacaoId } },
    });
    if (encontradas.length !== ids.length) {
      throw new CotacaoError("RESPOSTA_NAO_ENCONTRADA", "Alguma resposta não pertence a esta cotação.", 404);
    }
    const mudar = encontradas.filter((r) => r.situacao !== "ACEITA").map((r) => r.id);
    if (mudar.length === 0) return { aceitas: 0 };
    const r = await this.prisma.cotacaoResposta.updateMany({
      where: { id: { in: mudar } },
      data: { situacao: "ACEITA" },
    });
    this.logger.log(`Respostas aceitas cotacao=${cotacaoId} quantidade=${r.count}`);
    return { aceitas: r.count };
  }

  /** Preco digitado pelo operador: origem MANUAL e ACEITA (a digitacao e a revisao); substitui a linha do mesmo par. */
  async lancarManual(cotacaoId: string, dto: LancarRespostaManualDto): Promise<RespostaRevisao> {
    const cotacao = await this.carregar(cotacaoId);
    this.exigirEditavel(cotacao.status);

    const nf = parseCodigoFornecedor(dto.fornecedorCodigo);
    const ni = parseCodigoItem(dto.itemCodigo);
    const forn = nf === null ? undefined : cotacao.fornecedores.find((f) => f.codigo === codigoFornecedor(nf));
    const item = ni === null ? undefined : cotacao.itens.find((i) => i.codigo === codigoItem(ni));
    if (!forn) throw new CotacaoError("FORNECEDOR_NAO_ENCONTRADO", "Fornecedor não encontrado nesta cotação.", 404);
    if (!item) throw new CotacaoError("ITEM_NAO_ENCONTRADO", "Item não encontrado nesta cotação.", 404);

    if (ehPrecoVazio(dto.precoUnitario)) {
      throw new CotacaoError("VALOR_INVALIDO", "Informe o preço unitário.", 400);
    }
    const validacao = validarLinhas(
      [
        {
          linha: 1,
          cotacao: "",
          fornecedor: forn.codigo,
          item: item.codigo,
          preco: dto.precoUnitario,
          prazo: dto.prazoDias === undefined || dto.prazoDias === null ? "" : String(dto.prazoDias),
          observacao: this.limparObservacao(dto.observacao) ?? "",
        },
      ],
      montarContextoValidacao(cotacao),
    );
    if (validacao.erros.length > 0) {
      throw new CotacaoError("VALOR_INVALIDO", validacao.erros[0].mensagem, 400);
    }

    await this.prisma.$transaction(async (tx) => {
      await gravarRespostas(tx, { linhas: validacao.validas, origem: "MANUAL" });
    });
    const gravada = await this.prisma.cotacaoResposta.findFirst({
      where: { cotacaoItemId: item.id, cotacaoFornecedorId: forn.id },
    });
    this.logger.log(`Resposta manual cotacao=${cotacaoId} item=${item.codigo} fornecedor=${forn.codigo}`);
    return this.serializar(gravada, item.codigo, forn.codigo);
  }

  private limparObservacao(valor: string | null | undefined): string | null {
    const t = (valor ?? "").replace(/\0/g, "").trim();
    return t === "" ? null : t;
  }

  private exigirEditavel(status: string): void {
    if (!STATUS_EDITAVEIS.includes(status)) {
      throw new CotacaoError(
        "COTACAO_NAO_EDITAVEL",
        "A cotação não aceita alterações de respostas: só rascunho ou aberta.",
        409,
      );
    }
  }

  private codigoDoItem(c: CotacaoCarregada, id: string): string {
    return c.itens.find((i) => i.id === id)?.codigo ?? "";
  }

  private codigoDoFornecedor(c: CotacaoCarregada, id: string): string {
    return c.fornecedores.find((f) => f.id === id)?.codigo ?? "";
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private serializar(r: any, itemCodigo: string, fornecedorCodigo: string): RespostaRevisao {
    return {
      id: r.id,
      itemCodigo,
      fornecedorCodigo,
      precoUnitario: new Prisma.Decimal(r.precoUnitario).toFixed(4),
      prazoDias: r.prazoDias ?? null,
      observacao: r.observacao ?? null,
      situacao: r.situacao,
      origem: r.origem,
      atualizadoEm: r.atualizadoEm,
    };
  }

  private async carregar(cotacaoId: string): Promise<CotacaoCarregada> {
    const cotacao = await this.prisma.cotacao.findUnique({
      where: { id: cotacaoId },
      include: {
        itens: { orderBy: { sequencia: "asc" } },
        fornecedores: { orderBy: { codigo: "asc" } },
      },
    });
    if (!cotacao) throw new CotacaoError("COTACAO_NAO_ENCONTRADA", "Cotação não encontrada.", 404);
    return cotacao;
  }
}
