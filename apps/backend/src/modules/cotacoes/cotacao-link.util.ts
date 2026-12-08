/**
 * Funcoes puras do link publico de fornecedor (Fase 61, D-17, COT-13). O token usa o mesmo gerador da pesquisa de
 * satisfacao (randomBytes(24) em hex, 48 caracteres) e a mesma regra de resultado generico: token malformado,
 * desconhecido, expirado, revogado ou de cotacao que nao esta ABERTA terminam todos em INDISPONIVEL.
 */
import { REGEX_TOKEN, gerarToken } from "../pesquisa/pesquisa-regras";
import type { LinhaBruta } from "./cotacao-respostas.util";
import { CotacaoError } from "./cotacoes.errors";

/** Limites da rota publica da cotacao: um formulario de precos precisa de mais chamadas por token que a pesquisa. */
export const LIMITES_COTACAO_PUBLICA = {
  porIpReal: { max: 60, janelaMs: 60_000 },
  porIpSocketCompartilhado: { max: 20, janelaMs: 60_000 },
  porToken: { max: 120, janelaMs: 3_600_000 },
  tetoDaRota: { max: 300, janelaMs: 60_000 },
} as const;

/** 48 caracteres hexadecimais minusculos (192 bits). */
export function gerarTokenLink(): string {
  return gerarToken();
}

/** Aceita exatamente /^[0-9a-f]{48}$/; qualquer outra coisa (inclusive nao-texto) e recusada sem consultar o banco. */
export function tokenLinkValido(token: unknown): token is string {
  return typeof token === "string" && REGEX_TOKEN.test(token);
}

export interface LinkFornecedor {
  linkToken: string | null;
  linkExpiraEm: Date | null;
  linkRevogadoEm: Date | null;
}

export type ClassificacaoLink = "OK" | "INDISPONIVEL";

/**
 * "OK" so com token definido, sem revogacao, expiracao no futuro (no instante exato da expiracao ja esta
 * indisponivel) e cotacao ABERTA. Todo o resto e INDISPONIVEL (resposta unica, sem revelar o motivo).
 */
export function classificarLink(e: {
  fornecedor: LinkFornecedor;
  cotacao: { status: string };
  agora: Date;
}): ClassificacaoLink {
  const { fornecedor, cotacao, agora } = e;
  if (!fornecedor.linkToken) return "INDISPONIVEL";
  if (fornecedor.linkRevogadoEm) return "INDISPONIVEL";
  if (!fornecedor.linkExpiraEm || fornecedor.linkExpiraEm.getTime() <= agora.getTime()) return "INDISPONIVEL";
  if (cotacao.status !== "ABERTA") return "INDISPONIVEL";
  return "OK";
}

/** `${base}/cotacao/${token}` sem barras finais; base vazia e erro (o link seria inutil para o fornecedor). */
export function montarUrlLink(baseUrl: string | null | undefined, token: string): string {
  const base = (baseUrl ?? "").trim().replace(/\/+$/, "");
  if (base === "") {
    throw new CotacaoError(
      "LINK_INDISPONIVEL",
      "Não foi possível montar o link: defina a variável APP_BASE_URL com o endereço público do sistema.",
      409,
    );
  }
  return `${base}/cotacao/${token}`;
}

export interface ItemEnviadoPeloLink {
  codigo: string;
  preco: string;
  prazoDias?: string | null;
  observacao?: string | null;
}

/**
 * Converte o envio do fornecedor em linhas do validador unico. O fornecedor NUNCA vem do corpo: e o codigo do
 * proprio fornecedor do token. A "linha fisica" e a posicao na lista (1-based).
 */
export function montarLinhasDoLink(
  itens: ItemEnviadoPeloLink[],
  contexto: { numeroCotacao: string; fornecedorCodigo: string },
): LinhaBruta[] {
  return itens.map((i, indice) => ({
    linha: indice + 1,
    cotacao: contexto.numeroCotacao,
    fornecedor: contexto.fornecedorCodigo,
    item: i.codigo,
    preco: i.preco,
    prazo: i.prazoDias ?? "",
    observacao: i.observacao ?? "",
  }));
}
