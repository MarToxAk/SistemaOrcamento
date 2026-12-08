/**
 * Fase 61 (plano 61-10): motor de comparacao da cotacao (D-14, COT-05, COT-09). Funcao pura; importa apenas o
 * util de dinheiro. Considera SOMENTE respostas ACEITA com preco. Nao muta a entrada. Nenhum valor monetario
 * sai como BigInt ou number: totais saem como texto (centavos inteiros e decimal com 2 casas).
 *
 * Regras:
 * - total por fornecedor = soma dos totais de linha (centavos) dos itens que ele cotou; so e `comparavel` quando
 *   cotou todos os itens (Pitfall 14: cobertura parcial torna totais enganosos);
 * - vencedor por item = menor preco; empate: menor prazoDias (null perde de qualquer numero), depois menor
 *   codigo de fornecedor pela parte numerica; `empate` marca preco minimo repetido;
 * - `maisBarato` so existe entre fornecedores comparaveis (menor total; empate: menor codigo);
 * - compra otimizada = soma dos totais de linha dos vencedores; itens que ninguem cotou ficam em `itensSemOferta`.
 */
import { centavosParaDecimal, paraEscala, precoCanonico, somarCentavos, totalLinhaCentavos, CASAS_PRECO } from "./cotacao-dinheiro.util";

export interface ComparacaoEntradaItem {
  codigo: string;
  nome: string;
  /** decimal em texto, ate 3 casas */
  quantidade: string;
  unidade: string | null;
}

export interface ComparacaoEntradaFornecedor {
  codigo: string;
  nome: string;
}

export interface ComparacaoEntradaResposta {
  itemCodigo: string;
  fornecedorCodigo: string;
  /** decimal em texto, ate 4 casas; vazio ou ausente = sem preco */
  precoUnitario: string | null | undefined;
  prazoDias: number | null | undefined;
  situacao: string;
}

export interface ComparacaoEntrada {
  itens: ComparacaoEntradaItem[];
  fornecedores: ComparacaoEntradaFornecedor[];
  respostas: ComparacaoEntradaResposta[];
}

export interface OfertaItem {
  fornecedorCodigo: string;
  /** preco canonico: ponto decimal, 2 a 4 casas */
  precoUnitario: string;
  prazoDias: number | null;
  totalCentavos: string;
  total: string;
  /** true na oferta vencedora do item */
  melhor: boolean;
}

export interface ComparacaoItem {
  codigo: string;
  nome: string;
  quantidade: string;
  unidade: string | null;
  ofertas: OfertaItem[];
  /** codigo do fornecedor vencedor, ou null quando ninguem cotou */
  melhorFornecedorCodigo: string | null;
  /** dois ou mais fornecedores com o mesmo menor preco */
  empate: boolean;
}

export type CoberturaFornecedor = "completa" | "parcial" | "nenhuma";

export interface ComparacaoFornecedor {
  codigo: string;
  nome: string;
  itensCotados: number;
  totalItens: number;
  cobertura: CoberturaFornecedor;
  comparavel: boolean;
  maisBarato: boolean;
  totalCentavos: string;
  total: string;
}

export interface OtimizadaLinha {
  itemCodigo: string;
  nome: string;
  quantidade: string;
  unidade: string | null;
  precoUnitario: string;
  totalCentavos: string;
  total: string;
}

export interface OtimizadaFornecedor {
  fornecedorCodigo: string;
  fornecedorNome: string;
  itens: OtimizadaLinha[];
  subtotalCentavos: string;
  subtotal: string;
}

export interface ComparacaoOtimizada {
  totalCentavos: string;
  total: string;
  itensSemOferta: string[];
  porFornecedor: OtimizadaFornecedor[];
}

export interface ComparacaoCotacao {
  itens: ComparacaoItem[];
  fornecedores: ComparacaoFornecedor[];
  otimizada: ComparacaoOtimizada;
}

/** Parte numerica do codigo ("F02" -> 2); sem numero vira infinito (ordena por ultimo). */
function numeroDoCodigo(codigo: string): number {
  const m = /(\d+)/.exec(codigo);
  return m ? parseInt(m[1], 10) : Number.POSITIVE_INFINITY;
}

export function compararCodigos(a: string, b: string): number {
  const na = numeroDoCodigo(a);
  const nb = numeroDoCodigo(b);
  if (na !== nb) return na < nb ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

interface OfertaInterna {
  fornecedorCodigo: string;
  precoEscalado: bigint;
  precoTexto: string;
  prazoDias: number | null;
  totalCentavos: bigint;
}

/** Menor preco; empate: menor prazo (null perde), depois menor codigo do fornecedor. */
function comparaOfertas(a: OfertaInterna, b: OfertaInterna): number {
  if (a.precoEscalado !== b.precoEscalado) return a.precoEscalado < b.precoEscalado ? -1 : 1;
  if (a.prazoDias !== b.prazoDias) {
    if (a.prazoDias === null) return 1;
    if (b.prazoDias === null) return -1;
    return a.prazoDias - b.prazoDias;
  }
  return compararCodigos(a.fornecedorCodigo, b.fornecedorCodigo);
}

export function compararCotacao(entrada: ComparacaoEntrada): ComparacaoCotacao {
  const fornecedoresOrdenados = [...entrada.fornecedores].sort((a, b) => compararCodigos(a.codigo, b.codigo));
  const itemPorCodigo = new Map(entrada.itens.map((i) => [i.codigo, i] as const));
  const fornecedorCodigos = new Set(fornecedoresOrdenados.map((f) => f.codigo));

  // Respostas validas, a ultima de cada par (item, fornecedor) prevalece.
  const ultima = new Map<string, ComparacaoEntradaResposta>();
  for (const r of entrada.respostas) {
    if (r.situacao !== "ACEITA") continue;
    if (r.precoUnitario === null || r.precoUnitario === undefined || r.precoUnitario === "") continue;
    if (!itemPorCodigo.has(r.itemCodigo) || !fornecedorCodigos.has(r.fornecedorCodigo)) continue;
    ultima.set(`${r.itemCodigo}\u0000${r.fornecedorCodigo}`, r);
  }

  const itensSaida: ComparacaoItem[] = [];
  const vencedoresPorItem = new Map<string, OfertaInterna>();
  const cotadosPorFornecedor = new Map<string, bigint[]>(fornecedoresOrdenados.map((f) => [f.codigo, []]));

  for (const item of entrada.itens) {
    const ofertas: OfertaInterna[] = [];
    for (const f of fornecedoresOrdenados) {
      const r = ultima.get(`${item.codigo}\u0000${f.codigo}`);
      if (!r) continue;
      const precoTexto = r.precoUnitario as string;
      const oferta: OfertaInterna = {
        fornecedorCodigo: f.codigo,
        precoEscalado: paraEscala(precoTexto, CASAS_PRECO),
        precoTexto: precoCanonico(precoTexto),
        prazoDias: typeof r.prazoDias === "number" ? r.prazoDias : null,
        totalCentavos: totalLinhaCentavos(precoTexto, item.quantidade),
      };
      ofertas.push(oferta);
      cotadosPorFornecedor.get(f.codigo)!.push(oferta.totalCentavos);
    }
    const vencedora = ofertas.length > 0 ? [...ofertas].sort(comparaOfertas)[0] : null;
    if (vencedora) vencedoresPorItem.set(item.codigo, vencedora);
    const empate = vencedora !== null && ofertas.filter((o) => o.precoEscalado === vencedora.precoEscalado).length > 1;
    itensSaida.push({
      codigo: item.codigo,
      nome: item.nome,
      quantidade: item.quantidade,
      unidade: item.unidade ?? null,
      ofertas: ofertas.map((o) => ({
        fornecedorCodigo: o.fornecedorCodigo,
        precoUnitario: o.precoTexto,
        prazoDias: o.prazoDias,
        totalCentavos: o.totalCentavos.toString(),
        total: centavosParaDecimal(o.totalCentavos),
        melhor: vencedora !== null && o.fornecedorCodigo === vencedora.fornecedorCodigo,
      })),
      melhorFornecedorCodigo: vencedora ? vencedora.fornecedorCodigo : null,
      empate,
    });
  }

  // Fornecedores: cobertura, comparabilidade e total.
  const totalItens = entrada.itens.length;
  const resumos = fornecedoresOrdenados.map((f) => {
    const linhas = cotadosPorFornecedor.get(f.codigo) ?? [];
    const total = somarCentavos(linhas);
    const cobertura: CoberturaFornecedor = linhas.length === 0 ? "nenhuma" : linhas.length === totalItens ? "completa" : "parcial";
    return { f, linhas: linhas.length, total, cobertura, comparavel: cobertura === "completa" };
  });
  let codigoMaisBarato: string | null = null;
  let menorTotal: bigint | null = null;
  for (const r of resumos) {
    if (!r.comparavel) continue;
    if (menorTotal === null || r.total < menorTotal) {
      menorTotal = r.total;
      codigoMaisBarato = r.f.codigo;
    }
  }
  const fornecedoresSaida: ComparacaoFornecedor[] = resumos.map((r) => ({
    codigo: r.f.codigo,
    nome: r.f.nome,
    itensCotados: r.linhas,
    totalItens,
    cobertura: r.cobertura,
    comparavel: r.comparavel,
    maisBarato: r.f.codigo === codigoMaisBarato,
    totalCentavos: r.total.toString(),
    total: centavosParaDecimal(r.total),
  }));

  // Compra otimizada.
  const itensSemOferta: string[] = [];
  const grupos = new Map<string, OtimizadaLinha[]>();
  const totaisLinha: bigint[] = [];
  for (const item of entrada.itens) {
    const v = vencedoresPorItem.get(item.codigo);
    if (!v) {
      itensSemOferta.push(item.codigo);
      continue;
    }
    totaisLinha.push(v.totalCentavos);
    const lista = grupos.get(v.fornecedorCodigo) ?? [];
    lista.push({
      itemCodigo: item.codigo,
      nome: item.nome,
      quantidade: item.quantidade,
      unidade: item.unidade ?? null,
      precoUnitario: v.precoTexto,
      totalCentavos: v.totalCentavos.toString(),
      total: centavosParaDecimal(v.totalCentavos),
    });
    grupos.set(v.fornecedorCodigo, lista);
  }
  const porFornecedor: OtimizadaFornecedor[] = fornecedoresOrdenados
    .filter((f) => grupos.has(f.codigo))
    .map((f) => {
      const itens = grupos.get(f.codigo)!;
      const subtotal = somarCentavos(itens.map((l) => BigInt(l.totalCentavos)));
      return {
        fornecedorCodigo: f.codigo,
        fornecedorNome: f.nome,
        itens,
        subtotalCentavos: subtotal.toString(),
        subtotal: centavosParaDecimal(subtotal),
      };
    });
  const totalOtimizado = somarCentavos(totaisLinha);

  return {
    itens: itensSaida,
    fornecedores: fornecedoresSaida,
    otimizada: {
      totalCentavos: totalOtimizado.toString(),
      total: centavosParaDecimal(totalOtimizado),
      itensSemOferta,
      porFornecedor,
    },
  };
}
