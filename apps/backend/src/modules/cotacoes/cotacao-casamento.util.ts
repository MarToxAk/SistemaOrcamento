/**
 * Regras puras do casamento de linhas de NF-e com produtos do Athos (Fase 61, plano 61-12; D-10, COT-07).
 *
 * A escada e fechada: GTIN valido com exatamente um produto ativo; depois a memoria de codigo do fornecedor
 * (tabela deste sistema, depois a referencia do Athos com exatamente um produto). GTIN ou referencia ambiguos
 * NUNCA casam sozinhos. Nao existe campo de nome de produto na entrada: o nome serve apenas para SUGERIR candidatos
 * a um humano (palavrasCandidatas).
 */
import { normalizarGtin } from "../integrations/nfse/nfe-item-parser.util";

export type MetodoCasamento = "ean" | "memoria" | "referencia" | "ambiguo" | "nenhum";

export interface EntradaCasamento {
  /** GTIN da linha (pode vir cru: so um GTIN valido conta). */
  gtin: string | null;
  /** Ids de produto ativos do Athos que tem esse GTIN. */
  produtosPorGtin: readonly number[];
  /** Produto confirmado antes para este (fornecedor, codigo) em ProdutoFornecedorReferencia, se houver. */
  memoriaApp: number | null;
  /** Ids de produto do Athos para este (fornecedor, codigo): referencia cadastrada e compras anteriores. */
  referenciasAthos: readonly number[];
}

export interface DecisaoCasamento {
  idprodutoAthos: number | null;
  casamento: MetodoCasamento;
}

function unicos(ids: readonly number[] | null | undefined): number[] {
  return [...new Set((ids ?? []).filter((n) => Number.isSafeInteger(n)))];
}

/**
 * Escada de casamento. Um GTIN ambiguo (2 ou mais produtos) encerra a decisao como "ambiguo" sem consultar a
 * memoria: se o codigo de barras e compartilhado, nao ha como saber qual produto e.
 */
export function decidirCasamento(entrada: EntradaCasamento): DecisaoCasamento {
  const gtin = normalizarGtin(entrada.gtin);
  if (gtin !== null) {
    const produtos = unicos(entrada.produtosPorGtin);
    if (produtos.length === 1) return { idprodutoAthos: produtos[0], casamento: "ean" };
    if (produtos.length > 1) return { idprodutoAthos: null, casamento: "ambiguo" };
  }

  if (entrada.memoriaApp !== null && entrada.memoriaApp !== undefined && Number.isSafeInteger(entrada.memoriaApp)) {
    return { idprodutoAthos: entrada.memoriaApp, casamento: "memoria" };
  }

  const referencias = unicos(entrada.referenciasAthos);
  if (referencias.length === 1) return { idprodutoAthos: referencias[0], casamento: "referencia" };
  if (referencias.length > 1) return { idprodutoAthos: null, casamento: "ambiguo" };

  return { idprodutoAthos: null, casamento: "nenhum" };
}

export interface ItemParaCasar {
  idprodutoAthos: number | null;
  codigoBarra: string | null;
}

export interface LinhaParaCasar {
  idprodutoAthos: number | null;
  gtin: string | null;
}

/**
 * Uma linha de NF-e vale para um item da cotacao quando foi casada com o mesmo produto do Athos, ou quando esta
 * sem produto e tem o mesmo GTIN do item. Uma linha confirmada para OUTRO produto nunca vale, mesmo com o GTIN igual.
 */
export function itemCasaComLinha(item: ItemParaCasar, linha: LinhaParaCasar): boolean {
  if (linha.idprodutoAthos !== null && linha.idprodutoAthos !== undefined) {
    return item.idprodutoAthos !== null && item.idprodutoAthos === linha.idprodutoAthos;
  }
  const gtinItem = normalizarGtin(item.codigoBarra);
  const gtinLinha = normalizarGtin(linha.gtin);
  return gtinItem !== null && gtinLinha !== null && gtinItem === gtinLinha;
}

const PALAVRAS_VAZIAS = new Set(["de", "da", "do", "das", "dos", "com", "para", "por", "uma", "c", "p"]);
const MAX_PALAVRAS = 4;
const MIN_TAMANHO = 3;

/** Ate 4 palavras (minusculas, sem acento, 3 ou mais caracteres, sem palavras vazias) na ordem original. */
export function palavrasCandidatas(nome: string | null | undefined): string[] {
  const folded = String(nome ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
  const palavras: string[] = [];
  for (const token of folded.split(/[^a-z0-9]+/)) {
    if (token.length < MIN_TAMANHO || PALAVRAS_VAZIAS.has(token) || palavras.includes(token)) continue;
    palavras.push(token);
    if (palavras.length === MAX_PALAVRAS) break;
  }
  return palavras;
}
