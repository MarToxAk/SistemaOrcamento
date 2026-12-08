import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";

import { PrismaService } from "../database/prisma.service";
import { AthosOrcamentoService } from "../integrations/athos/athos-orcamento.service";
import type { ProdutoPropostaResultado } from "../integrations/athos/athos-orcamento.service";
import { LIMITE_ITENS_COTACAO, codigoItem } from "./cotacao-numero.util";
import { CotacaoError } from "./cotacoes.errors";
import type { AdicionarItemDto, AtualizarItemDto } from "./dto/cotacao-itens.dto";

/**
 * Itens da cotacao de precos (Fase 61, D-04 e D-07).
 *
 * - Item do Athos: nome, unidade, codigo de barras e fracionamento sao copiados como SNAPSHOT do cadastro; o
 *   operador pode renomear o item, mas somente aqui dentro. `nomeAthos` nunca muda por edicao e nada chega ao Athos.
 * - Item avulso: texto livre, sem idprodutoAthos.
 * - Codigos I01, I02... vem do contador atomico Cotacao.contadorItem e nunca sao reaproveitados (D-04).
 *
 * COT-12: este servico so depende de metodos de LEITURA de produtos (obterProdutoProposta e
 * buscarProdutosProposta). Nenhum nome, observacao ou quantidade e escrito em log.
 */

const NOME_MAX = 200;
const UNIDADE_MAX = 10;
const OBSERVACAO_MAX = 500;
/** Decimal(12,3): 999999999,999 em milesimos. */
const QUANTIDADE_MAX_MILI = 999_999_999_999n;
const STATUS_EDITAVEIS = new Set<string>(["RASCUNHO", "ABERTA"]);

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
  avulso: boolean;
}

export interface ProdutoBuscaCotacao {
  idproduto: number;
  descricao: string;
  referencia: string | null;
  codigoBarra: string | null;
  unidade: string | null;
  permiteFracionar: boolean;
  /** Preco de venda (texto decimal). Custo nunca e exposto. */
  preco: string | null;
}

function valorInvalido(mensagem: string): CotacaoError {
  return new CotacaoError("VALOR_INVALIDO", mensagem, 422);
}

/**
 * Interpreta a quantidade digitada: "10", "2,5", "2.5" e "1.234,5" (ponto como milhar quando ha virgula ou mais de
 * um ponto). Devolve texto canonico com 3 casas ("2.500"). Recusa zero, negativo, mais de 3 casas, acima de
 * 999999999.999 e texto qualquer. Com `permiteFracionar` false, valor nao inteiro e 422 QUANTIDADE_FRACIONADA.
 */
export function interpretarQuantidade(entrada: unknown, permiteFracionar = true): string {
  const bruto = typeof entrada === "number" ? (Number.isFinite(entrada) ? String(entrada) : "") : entrada;
  if (typeof bruto !== "string") throw valorInvalido("Informe a quantidade.");
  const texto = bruto.trim();
  if (texto === "") throw valorInvalido("Informe a quantidade.");
  if (!/^[0-9.,]+$/.test(texto)) throw valorInvalido("Quantidade invalida: use apenas numeros positivos.");

  let inteira: string;
  let fracao = "";
  const virgulas = texto.split(",").length - 1;
  if (virgulas > 1) throw valorInvalido("Quantidade invalida.");
  if (virgulas === 1) {
    const [esq, dir] = texto.split(",");
    if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(esq) || !/^\d+$/.test(dir)) throw valorInvalido("Quantidade invalida.");
    inteira = esq.replace(/\./g, "");
    fracao = dir;
  } else {
    const pontos = texto.split(".").length - 1;
    if (pontos === 0) {
      if (!/^\d+$/.test(texto)) throw valorInvalido("Quantidade invalida.");
      inteira = texto;
    } else if (pontos === 1) {
      const [esq, dir] = texto.split(".");
      if (!/^\d+$/.test(esq) || !/^\d+$/.test(dir)) throw valorInvalido("Quantidade invalida.");
      inteira = esq;
      fracao = dir;
    } else {
      // Varios pontos e nenhuma virgula: so pode ser separador de milhar ("1.234.567").
      if (!/^\d{1,3}(\.\d{3})+$/.test(texto)) throw valorInvalido("Quantidade invalida.");
      inteira = texto.replace(/\./g, "");
    }
  }

  if (fracao.length > 3) throw valorInvalido("A quantidade aceita no maximo 3 casas decimais.");
  const mili = BigInt(inteira) * 1000n + BigInt(fracao.padEnd(3, "0") || "0");
  if (mili <= 0n) throw valorInvalido("A quantidade deve ser maior que zero.");
  if (mili > QUANTIDADE_MAX_MILI) throw valorInvalido("A quantidade maxima e 999999999,999.");
  if (!permiteFracionar && mili % 1000n !== 0n) {
    throw new CotacaoError("QUANTIDADE_FRACIONADA", "Este produto so permite quantidade inteira.", 422);
  }
  const inteiroTexto = (mili / 1000n).toString();
  const fracaoTexto = (mili % 1000n).toString().padStart(3, "0");
  return `${inteiroTexto}.${fracaoTexto}`;
}

/** Texto canonico com 3 casas para qualquer representacao da coluna Decimal (Decimal, texto ou numero). */
function quantidadeTexto(valor: unknown): string {
  try {
    return new Prisma.Decimal(String(valor)).toFixed(3);
  } catch {
    return String(valor);
  }
}

function textoOuNull(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  const t = String(valor).trim();
  return t === "" ? null : t;
}

function serializarItem(item: Record<string, any>): CotacaoItemDetalhe {
  return {
    id: item.id,
    codigo: item.codigo,
    sequencia: item.sequencia,
    idprodutoAthos: item.idprodutoAthos ?? null,
    nomeAthos: item.nomeAthos ?? null,
    nome: item.nome,
    unidade: item.unidade ?? null,
    quantidade: quantidadeTexto(item.quantidade),
    permiteFracionar: item.permiteFracionar !== false,
    codigoBarra: item.codigoBarra ?? null,
    observacao: item.observacao ?? null,
    avulso: item.idprodutoAthos === null || item.idprodutoAthos === undefined,
  };
}

function nomeValido(valor: unknown): string {
  const nome = typeof valor === "string" ? valor.trim() : "";
  if (nome === "" || nome.length > NOME_MAX) throw valorInvalido(`Informe o nome do item (1 a ${NOME_MAX} caracteres).`);
  return nome;
}

function unidadeValida(valor: unknown): string {
  const unidade = typeof valor === "string" ? valor.trim().toUpperCase() : "";
  if (unidade === "" || unidade.length > UNIDADE_MAX) throw valorInvalido(`Informe a unidade (1 a ${UNIDADE_MAX} caracteres).`);
  return unidade;
}

function observacaoValida(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor !== "string") throw valorInvalido("Observacao invalida.");
  const t = valor.trim();
  if (t.length > OBSERVACAO_MAX) throw valorInvalido(`A observacao aceita no maximo ${OBSERVACAO_MAX} caracteres.`);
  return t === "" ? null : t;
}

@Injectable()
export class CotacaoItensService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly athosOrcamento: AthosOrcamentoService,
  ) {}

  /** Cotacao existente e editavel (RASCUNHO ou ABERTA); senao 404 ou 409. */
  private async carregarEditavel(cotacaoId: string): Promise<{ id: string; status: string }> {
    const cotacao = await this.prisma.cotacao.findUnique({ where: { id: cotacaoId }, select: { id: true, status: true } });
    if (!cotacao) throw new CotacaoError("COTACAO_NAO_ENCONTRADA", "Cotacao nao encontrada.", 404);
    if (!STATUS_EDITAVEIS.has(String(cotacao.status))) {
      throw new CotacaoError("COTACAO_NAO_EDITAVEL", "Esta cotacao nao pode mais ser alterada.", 409);
    }
    return cotacao;
  }

  private async carregarItem(cotacaoId: string, itemId: string): Promise<Record<string, any>> {
    const item = await this.prisma.cotacaoItem.findFirst({ where: { id: itemId, cotacaoId } });
    if (!item) throw new CotacaoError("ITEM_NAO_ENCONTRADO", "Item nao encontrado nesta cotacao.", 404);
    return item;
  }

  /** Produto vendavel do Athos (somente leitura); ausente ou inativo e 404 PRODUTO_INEXISTENTE. */
  private async lerProduto(idproduto: number): Promise<ProdutoPropostaResultado> {
    const produto = await this.athosOrcamento.obterProdutoProposta(idproduto);
    if (!produto) throw new CotacaoError("PRODUTO_INEXISTENTE", "Produto nao encontrado ou inativo no Athos.", 404);
    return produto;
  }

  private limiteItens(): CotacaoError {
    return new CotacaoError("LIMITE_ITENS", `A cotacao aceita no maximo ${LIMITE_ITENS_COTACAO} itens.`, 422);
  }

  async adicionar(cotacaoId: string, dto: AdicionarItemDto): Promise<CotacaoItemDetalhe> {
    await this.carregarEditavel(cotacaoId);

    const temProduto = dto.idproduto !== undefined && dto.idproduto !== null;
    const temNome = dto.nome !== undefined && dto.nome !== null;
    if (temProduto === temNome) {
      throw valorInvalido("Informe o produto do Athos (idproduto) ou o nome do item avulso, nunca os dois.");
    }

    if ((await this.prisma.cotacaoItem.count({ where: { cotacaoId } })) >= LIMITE_ITENS_COTACAO) throw this.limiteItens();

    let dados: {
      idprodutoAthos: number | null;
      nomeAthos: string | null;
      nome: string;
      unidade: string | null;
      quantidade: string;
      permiteFracionar: boolean;
      codigoBarra: string | null;
    };
    if (temProduto) {
      const produto = await this.lerProduto(dto.idproduto as number);
      const unidade = dto.unidade !== undefined ? unidadeValida(dto.unidade) : (textoOuNull(produto.unidade)?.slice(0, UNIDADE_MAX) ?? "UN");
      dados = {
        idprodutoAthos: produto.idproduto,
        nomeAthos: produto.descricao,
        nome: nomeValido(produto.descricao.slice(0, NOME_MAX)),
        unidade,
        quantidade: interpretarQuantidade(dto.quantidade, produto.permiteFracionar),
        permiteFracionar: produto.permiteFracionar,
        codigoBarra: produto.codigoBarra ?? null,
      };
    } else {
      dados = {
        idprodutoAthos: null,
        nomeAthos: null,
        nome: nomeValido(dto.nome),
        unidade: dto.unidade !== undefined ? unidadeValida(dto.unidade) : "UN",
        quantidade: interpretarQuantidade(dto.quantidade, true),
        permiteFracionar: true,
        codigoBarra: null,
      };
    }
    const observacao = observacaoValida(dto.observacao);

    const criado = await this.prisma.$transaction(async (tx) => {
      // O UPDATE do contador trava a linha da cotacao: adicoes concorrentes se enfileiram e cada uma recebe um
      // numero distinto; so depois disso o limite e reconferido (T-61-26).
      const { contadorItem } = await tx.cotacao.update({
        where: { id: cotacaoId },
        data: { contadorItem: { increment: 1 } },
        select: { contadorItem: true },
      });
      if ((await tx.cotacaoItem.count({ where: { cotacaoId } })) >= LIMITE_ITENS_COTACAO) throw this.limiteItens();
      return tx.cotacaoItem.create({
        data: { cotacaoId, codigo: codigoItem(contadorItem), sequencia: contadorItem, ...dados, observacao },
      });
    });
    return serializarItem(criado);
  }

  /** Edita nome, unidade, quantidade e observacao DENTRO da cotacao. Nunca toca nomeAthos, idprodutoAthos nem o Athos. */
  async atualizar(cotacaoId: string, itemId: string, dto: AtualizarItemDto): Promise<CotacaoItemDetalhe> {
    await this.carregarEditavel(cotacaoId);
    const item = await this.carregarItem(cotacaoId, itemId);

    const data: Record<string, unknown> = {};
    if (dto.nome !== undefined) data.nome = nomeValido(dto.nome);
    if (dto.unidade !== undefined) data.unidade = unidadeValida(dto.unidade);
    if (dto.quantidade !== undefined) data.quantidade = interpretarQuantidade(dto.quantidade, item.permiteFracionar !== false);
    if (dto.observacao !== undefined) data.observacao = observacaoValida(dto.observacao);
    if (Object.keys(data).length === 0) throw valorInvalido("Informe ao menos um campo para atualizar.");

    const atualizado = await this.prisma.cotacaoItem.update({ where: { id: item.id }, data });
    return serializarItem(atualizado);
  }

  /** Remove o item (e as respostas dele, em cascata). O codigo removido nunca volta a ser usado. */
  async remover(cotacaoId: string, itemId: string): Promise<{ removido: true; codigo: string }> {
    await this.carregarEditavel(cotacaoId);
    const item = await this.carregarItem(cotacaoId, itemId);
    await this.prisma.cotacaoItem.delete({ where: { id: item.id } });
    return { removido: true, codigo: item.codigo };
  }

  /**
   * Associa o item a um produto do Athos (copia idprodutoAthos, nomeAthos, codigoBarra e fracionamento; completa a
   * unidade so se vazia; mantem o nome do operador) ou, com `null`, desfaz a associacao (D-07).
   */
  async associarProduto(cotacaoId: string, itemId: string, idproduto: number | null): Promise<CotacaoItemDetalhe> {
    await this.carregarEditavel(cotacaoId);
    const item = await this.carregarItem(cotacaoId, itemId);

    if (idproduto === null) {
      const desfeito = await this.prisma.cotacaoItem.update({
        where: { id: item.id },
        data: { idprodutoAthos: null, nomeAthos: null, codigoBarra: null },
      });
      return serializarItem(desfeito);
    }

    const produto = await this.lerProduto(idproduto);
    // Quantidade ja digitada e conferida contra a regra do produto novo (nao muda a quantidade).
    interpretarQuantidade(quantidadeTexto(item.quantidade), produto.permiteFracionar);

    const data: Record<string, unknown> = {
      idprodutoAthos: produto.idproduto,
      nomeAthos: produto.descricao,
      codigoBarra: produto.codigoBarra ?? null,
      permiteFracionar: produto.permiteFracionar,
    };
    const unidadeProduto = textoOuNull(produto.unidade)?.slice(0, UNIDADE_MAX);
    if (textoOuNull(item.unidade) === null && unidadeProduto) data.unidade = unidadeProduto;

    const atualizado = await this.prisma.cotacaoItem.update({ where: { id: item.id }, data });
    return serializarItem(atualizado);
  }

  /** Atalho de busca no Athos (somente leitura): so preco de venda, nunca custo. */
  async buscarProdutos(q: string, limit?: number): Promise<ProdutoBuscaCotacao[]> {
    const produtos = await this.athosOrcamento.buscarProdutosProposta(q, limit);
    return produtos.map((p) => ({
      idproduto: p.idproduto,
      descricao: p.descricao,
      referencia: p.referencia,
      codigoBarra: p.codigoBarra,
      unidade: p.unidade,
      permiteFracionar: p.permiteFracionar,
      preco: p.preco,
    }));
  }
}
