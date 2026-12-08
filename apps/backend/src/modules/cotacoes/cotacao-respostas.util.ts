/**
 * Validador compartilhado das respostas de fornecedor (Fase 61, D-04, D-06, T-61-18, T-61-21). Modulo puro: o CSV,
 * a planilha xlsx, o link publico e a digitacao manual produzem `LinhaBruta` e passam todos por `validarLinhas`,
 * entao uma unica gramatica de preco e uma unica regra de chave valem para todos os canais.
 */
import type { LinhaBruta } from "./cotacao-csv.util";
import { chavePreco } from "./cotacao-dinheiro.util";
import {
  codigoFornecedor,
  codigoItem,
  formatarNumeroCotacao,
  parseCodigoFornecedor,
  parseCodigoItem,
  parseNumeroCotacao,
} from "./cotacao-numero.util";
import { ehPrecoVazio, interpretarPrazo, interpretarPreco } from "./cotacao-preco.util";

export type { LinhaBruta };

export const LIMITE_OBSERVACAO_RESPOSTA = 500;
/** No maximo este numero de erros e devolvido; o resto vira `errosOmitidos`. */
export const LIMITE_ERROS_VALIDACAO = 200;

export interface LinhaValida {
  /** Linha fisica de origem (CSV/planilha) ou posicao na lista (link). */
  linha: number;
  cotacaoItemId: string;
  cotacaoFornecedorId: string;
  itemCodigo: string;
  fornecedorCodigo: string;
  /** Texto canonico com ponto decimal e 2 a 4 casas ("12.50"). */
  precoUnitario: string;
  prazoDias: number | null;
  observacao: string | null;
}

export interface ErroLinha {
  linha: number;
  mensagem: string;
}

export interface ContextoValidacao {
  /** Numero inteiro da cotacao (Cotacao.numeroCotacao); a coluna "cotacao" do arquivo e comparada com ele. */
  numeroCotacao: number;
  /** Codigo canonico ("I01") -> id do item DESTA cotacao. Ids de outras cotacoes nunca entram aqui. */
  itens: Map<string, { id: string }>;
  /** Codigo canonico ("F02") -> id do fornecedor DESTA cotacao. */
  fornecedores: Map<string, { id: string }>;
}

/** Contexto montado SOMENTE com os itens e fornecedores da cotacao alvo (D-04, T-61-18). */
export function montarContextoValidacao(cotacao: {
  numeroCotacao: number;
  itens: Array<{ id: string; codigo: string }>;
  fornecedores: Array<{ id: string; codigo: string }>;
}): ContextoValidacao {
  return {
    numeroCotacao: cotacao.numeroCotacao,
    itens: new Map(cotacao.itens.map((i) => [i.codigo, { id: i.id }])),
    fornecedores: new Map(cotacao.fornecedores.map((f) => [f.codigo, { id: f.id }])),
  };
}

export interface ResultadoValidacao {
  validas: LinhaValida[];
  /** Ordenados por linha; no maximo LIMITE_ERROS_VALIDACAO. */
  erros: ErroLinha[];
  errosOmitidos: number;
  /** Linhas com codigos validos e preco em branco: nao geram resposta nem erro. */
  semPreco: number;
}

export interface RespostaComparavel {
  precoUnitario: string | number | { toString(): string };
  prazoDias: number | null;
  observacao: string | null;
}

export type DecisaoUpsert = "criar" | "manter" | "atualizar";

function preco4(valor: string | number | { toString(): string }): string {
  return chavePreco(valor);
}

function textoOuNulo(valor: string | null | undefined): string | null {
  const t = (valor ?? "").trim();
  return t === "" ? null : t;
}

/** "criar" sem linha existente; "manter" se preco (4 decimais), prazo e observacao sao iguais; senao "atualizar". */
export function decidirUpsert(existente: RespostaComparavel | null | undefined, novo: RespostaComparavel): DecisaoUpsert {
  if (!existente) return "criar";
  const igual =
    preco4(existente.precoUnitario) === preco4(novo.precoUnitario) &&
    (existente.prazoDias ?? null) === (novo.prazoDias ?? null) &&
    textoOuNulo(existente.observacao) === textoOuNulo(novo.observacao);
  return igual ? "manter" : "atualizar";
}

interface Preliminar {
  bruta: LinhaBruta;
  fornecedorId?: string;
  itemId?: string;
  fornecedorCodigo?: string;
  itemCodigo?: string;
  chave?: string;
  erro?: string;
}

function resolverChaves(bruta: LinhaBruta, ctx: ContextoValidacao): Preliminar {
  const p: Preliminar = { bruta };

  const cot = (bruta.cotacao ?? "").trim();
  if (cot !== "") {
    const n = parseNumeroCotacao(cot);
    if (n !== ctx.numeroCotacao) {
      const citada = n === null ? `"${cot.slice(0, 20)}"` : formatarNumeroCotacao(n);
      p.erro = `a cotação ${citada} não é esta cotação (${formatarNumeroCotacao(ctx.numeroCotacao)}).`;
      return p;
    }
  }

  const f = (bruta.fornecedor ?? "").trim();
  const nf = parseCodigoFornecedor(f);
  const codF = nf === null ? null : codigoFornecedor(nf);
  const forn = codF === null ? undefined : ctx.fornecedores.get(codF);
  if (!forn || codF === null) {
    p.erro = f === "" ? "o código do fornecedor está em branco." : `o fornecedor "${f.slice(0, 20)}" não existe nesta cotação.`;
    return p;
  }

  const i = (bruta.item ?? "").trim();
  const ni = parseCodigoItem(i);
  const codI = ni === null ? null : codigoItem(ni);
  const item = codI === null ? undefined : ctx.itens.get(codI);
  if (!item || codI === null) {
    p.erro = i === "" ? "o código do item está em branco." : `o item "${i.slice(0, 20)}" não existe nesta cotação.`;
    return p;
  }

  p.fornecedorId = forn.id;
  p.itemId = item.id;
  p.fornecedorCodigo = codF;
  p.itemCodigo = codI;
  p.chave = `${codF}|${codI}`;
  return p;
}

/**
 * Valida as linhas brutas contra o contexto da cotacao. Uma mensagem por linha (a primeira regra violada):
 * cotacao, fornecedor, item, duplicidade, preco, prazo, observacao. Linhas duplicadas (mesmo fornecedor e item
 * canonicos) sao erro nas duas e nenhuma delas e valida.
 */
export function validarLinhas(linhas: LinhaBruta[], ctx: ContextoValidacao): ResultadoValidacao {
  const preliminares = linhas.map((l) => resolverChaves(l, ctx));

  const porChave = new Map<string, Preliminar[]>();
  for (const p of preliminares) {
    if (!p.chave) continue;
    const grupo = porChave.get(p.chave) ?? [];
    grupo.push(p);
    porChave.set(p.chave, grupo);
  }

  const validas: LinhaValida[] = [];
  const erros: ErroLinha[] = [];
  let semPreco = 0;

  for (const p of preliminares) {
    const { bruta } = p;
    if (p.erro) {
      erros.push({ linha: bruta.linha, mensagem: p.erro });
      continue;
    }
    const grupo = porChave.get(p.chave as string) as Preliminar[];
    if (grupo.length > 1) {
      const outras = grupo.filter((g) => g !== p).map((g) => g.bruta.linha);
      erros.push({
        linha: bruta.linha,
        mensagem: `${p.fornecedorCodigo} e ${p.itemCodigo} aparecem mais de uma vez no arquivo (linhas ${[bruta.linha, ...outras].sort((a, b) => a - b).join(", ")}). Deixe uma única linha.`,
      });
      continue;
    }

    if (ehPrecoVazio(bruta.preco)) {
      semPreco += 1;
      continue;
    }
    const preco = interpretarPreco(bruta.preco);
    if (!preco.ok) {
      erros.push({ linha: bruta.linha, mensagem: preco.erro });
      continue;
    }
    const prazo = interpretarPrazo(bruta.prazo);
    if (!prazo.ok) {
      erros.push({ linha: bruta.linha, mensagem: prazo.erro });
      continue;
    }
    const observacao = textoOuNulo((bruta.observacao ?? "").replace(/\0/g, ""));
    if (observacao !== null && observacao.length > LIMITE_OBSERVACAO_RESPOSTA) {
      erros.push({
        linha: bruta.linha,
        mensagem: `a observação passa de ${LIMITE_OBSERVACAO_RESPOSTA} caracteres.`,
      });
      continue;
    }

    validas.push({
      linha: bruta.linha,
      cotacaoItemId: p.itemId as string,
      cotacaoFornecedorId: p.fornecedorId as string,
      itemCodigo: p.itemCodigo as string,
      fornecedorCodigo: p.fornecedorCodigo as string,
      precoUnitario: preco.valor,
      prazoDias: prazo.valor,
      observacao,
    });
  }

  erros.sort((a, b) => a.linha - b.linha);
  const errosOmitidos = Math.max(0, erros.length - LIMITE_ERROS_VALIDACAO);
  return { validas, erros: erros.slice(0, LIMITE_ERROS_VALIDACAO), errosOmitidos, semPreco };
}
