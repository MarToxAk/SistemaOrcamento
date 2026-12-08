/**
 * Mescla pura de fornecedores que ja venderam os itens (Fase 61, plano 61-12; D-12, COT-02).
 *
 * Athos e NF-e se unem pelo documento normalizado. Um fornecedor do Athos sem documento valido fica com a chave do
 * proprio id do Athos e nunca e unido por nome. Ranking: itens cobertos (desc), compra mais recente (desc), nome.
 * Este modulo nao sabe nada de produto do Athos: "itens" sao os codigos dos itens da cotacao (I01...).
 */
import { normalizarDocumento } from "./fornecedor-registro.service";

export interface FornecedorAthosParaMesclar {
  idfornecedor: number;
  nome: string | null;
  documento: string | null;
  /** Quantidade de linhas de compra. */
  compras: number;
  /** YYYY-MM-DD */
  ultimaCompra: string | null;
  /** Codigos dos itens da cotacao cobertos. */
  itens: readonly string[];
}

export interface FornecedorNfeParaMesclar {
  documento: string;
  nome: string | null;
  compras: number;
  ultimaCompra: string | null;
  itens: readonly string[];
}

export interface EntradaMesclagem {
  athos: readonly FornecedorAthosParaMesclar[];
  nfe: readonly FornecedorNfeParaMesclar[];
  /** Documentos (qualquer formato) dos fornecedores que ja estao na cotacao. */
  documentosNaCotacao: Iterable<string>;
  /** Ids do Athos dos fornecedores que ja estao na cotacao (cobre fornecedor sem documento). */
  idsAthosNaCotacao?: Iterable<number>;
  totalItens: number;
}

export type FonteFornecedor = "athos" | "nfe";

export interface FornecedorMesclado {
  /** Chave de uniao: documento normalizado, ou athos:ID quando o documento falta. */
  chave: string;
  documento: string | null;
  nome: string | null;
  idfornecedorAthos: number | null;
  compras: number;
  ultimaCompra: string | null;
  fontes: FonteFornecedor[];
  itens: string[];
  itensCobertos: number;
  totalItens: number;
  jaNaCotacao: boolean;
}

interface Acumulado {
  chave: string;
  documento: string | null;
  nomeAthos: string | null;
  nomeNfe: string | null;
  idAthos: number | null;
  comprasAthos: number;
  comprasNfe: number;
  ultima: string | null;
  fontes: Set<FonteFornecedor>;
  itens: Set<string>;
}

function maisRecente(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return a >= b ? a : b;
}

function limpo(texto: string | null | undefined): string | null {
  if (typeof texto !== "string") return null;
  const t = texto.trim();
  return t === "" ? null : t;
}

export function mesclarFornecedores(entrada: EntradaMesclagem): FornecedorMesclado[] {
  const mapa = new Map<string, Acumulado>();
  const obter = (chave: string, documento: string | null): Acumulado => {
    let ac = mapa.get(chave);
    if (!ac) {
      ac = {
        chave,
        documento,
        nomeAthos: null,
        nomeNfe: null,
        idAthos: null,
        comprasAthos: 0,
        comprasNfe: 0,
        ultima: null,
        fontes: new Set(),
        itens: new Set(),
      };
      mapa.set(chave, ac);
    }
    return ac;
  };

  for (const f of entrada.athos) {
    const doc = normalizarDocumento(f.documento);
    const ac = obter(doc ?? `athos:${f.idfornecedor}`, doc);
    ac.fontes.add("athos");
    ac.idAthos = ac.idAthos === null ? f.idfornecedor : Math.min(ac.idAthos, f.idfornecedor);
    ac.nomeAthos ??= limpo(f.nome);
    ac.comprasAthos += Math.max(0, f.compras);
    ac.ultima = maisRecente(ac.ultima, f.ultimaCompra);
    for (const i of f.itens) ac.itens.add(i);
  }

  for (const f of entrada.nfe) {
    const doc = normalizarDocumento(f.documento);
    const chave = doc ?? `nfe:${String(f.documento ?? "").replace(/[^0-9A-Za-z]/g, "").toUpperCase()}`;
    const ac = obter(chave, doc);
    ac.fontes.add("nfe");
    ac.nomeNfe ??= limpo(f.nome);
    ac.comprasNfe += Math.max(0, f.compras);
    ac.ultima = maisRecente(ac.ultima, f.ultimaCompra);
    for (const i of f.itens) ac.itens.add(i);
  }

  const documentosNaCotacao = new Set<string>();
  for (const d of entrada.documentosNaCotacao ?? []) {
    const n = normalizarDocumento(d);
    if (n !== null) documentosNaCotacao.add(n);
  }
  const idsAthosNaCotacao = new Set<number>(entrada.idsAthosNaCotacao ?? []);

  const lista: FornecedorMesclado[] = [...mapa.values()].map((ac) => {
    const itens = [...ac.itens].sort();
    const jaNaCotacao =
      (ac.documento !== null && documentosNaCotacao.has(ac.documento)) ||
      (ac.idAthos !== null && idsAthosNaCotacao.has(ac.idAthos));
    return {
      chave: ac.chave,
      documento: ac.documento,
      nome: ac.nomeAthos ?? ac.nomeNfe,
      idfornecedorAthos: ac.idAthos,
      // A mesma compra pode existir nos dois sistemas: vale a maior contagem, nunca a soma.
      compras: Math.max(ac.comprasAthos, ac.comprasNfe),
      ultimaCompra: ac.ultima,
      fontes: (["athos", "nfe"] as const).filter((f) => ac.fontes.has(f)),
      itens,
      itensCobertos: itens.length,
      totalItens: entrada.totalItens,
      jaNaCotacao,
    };
  });

  lista.sort(
    (a, b) =>
      b.itensCobertos - a.itensCobertos ||
      (b.ultimaCompra ?? "").localeCompare(a.ultimaCompra ?? "") ||
      (a.nome ?? "").localeCompare(b.nome ?? "", "pt-BR") ||
      a.chave.localeCompare(b.chave),
  );
  return lista;
}
