// Funcoes puras das notas fiscais por titulo (Fase 59, D-03, D-10..D-13).
// Sem imports e so com sintaxe TypeScript apagavel, para o script de checagem do Node importar direto.

/** Maximo de titulos por POST /cobranca/notas/por-titulos (limite do endpoint). */
export const LIMITE_TITULOS_POR_CONSULTA = 200;

/** Maximo de titulos consultados de uma vez para uma lista de boletos (5 requisicoes de 200). */
export const LIMITE_TITULOS_LOTE_LISTA = 1000;

export type SituacaoNotaTitulo = "isento" | "com_nota" | "nfe_cancelada" | "sem_nota" | "indisponivel";

export interface NfeDoTitulo {
  idnota: number;
  modelo: number | null;
  numero: string | null;
  serie: number | null;
  chave: string | null;
  dataEmissao: string | null;
  valor: number | null;
  cancelada: boolean;
  temXml: boolean;
}

export interface NfseDoTitulo {
  id: number;
  numero: string;
  valor: number;
  dataEmissao: string;
  xml: "salvo" | "link" | "indisponivel";
}

export interface NotasDoTitulo {
  idcontareceber: number;
  situacao: SituacaoNotaTitulo;
  semNota: boolean;
  lotenfse: boolean;
  nfe: NfeDoTitulo[];
  nfse: NfseDoTitulo[];
}

export interface ResumoSemNota {
  total: number;
  porCliente: Array<{ idclienteAthos: number; titulosSemNota: number }>;
  truncado: boolean;
  avisoNfe: string | null;
}

const SITUACOES: readonly string[] = ["isento", "com_nota", "nfe_cancelada", "sem_nota", "indisponivel"];

function inteiroPositivo(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isInteger(valor) && valor > 0;
}

/** Divide `lista` em lotes de `tamanho`; tamanho invalido (<= 0) devolve um lote unico. */
export function dividirEmLotes<T>(lista: T[], tamanho: number): T[][] {
  if (lista.length === 0) return [];
  if (!Number.isInteger(tamanho) || tamanho <= 0) return [lista.slice()];
  const lotes: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanho) lotes.push(lista.slice(i, i + tamanho));
  return lotes;
}

/**
 * Normaliza o corpo de POST /cobranca/notas/por-titulos. `semNota` e derivado so da situacao
 * (sem_nota e nfe_cancelada); situacao desconhecida vira "indisponivel" (nunca um falso "Sem Nota").
 */
export function normalizarRespostaPorTitulos(corpo: unknown): { titulos: NotasDoTitulo[]; avisoNfe: string | null } {
  const o = corpo && typeof corpo === "object" ? (corpo as Record<string, unknown>) : {};
  const bruto = Array.isArray(o.titulos) ? o.titulos : [];
  const titulos: NotasDoTitulo[] = [];
  for (const item of bruto) {
    if (!item || typeof item !== "object") continue;
    const t = item as Record<string, unknown>;
    if (typeof t.idcontareceber !== "number" || !Number.isFinite(t.idcontareceber)) continue;
    const situacao: SituacaoNotaTitulo =
      typeof t.situacao === "string" && SITUACOES.includes(t.situacao)
        ? (t.situacao as SituacaoNotaTitulo)
        : "indisponivel";
    titulos.push({
      idcontareceber: t.idcontareceber,
      situacao,
      semNota: situacao === "sem_nota" || situacao === "nfe_cancelada",
      lotenfse: t.lotenfse === true,
      nfe: Array.isArray(t.nfe) ? (t.nfe as NfeDoTitulo[]) : [],
      nfse: Array.isArray(t.nfse) ? (t.nfse as NfseDoTitulo[]) : [],
    });
  }
  return { titulos, avisoNfe: typeof o.avisoNfe === "string" ? o.avisoNfe : null };
}

/** Indice por idcontareceber (o ultimo vence). */
export function indexarPorTitulo(lista: NotasDoTitulo[]): Record<number, NotasDoTitulo> {
  const indice: Record<number, NotasDoTitulo> = {};
  for (const item of lista) indice[item.idcontareceber] = item;
  return indice;
}

type ComNotas = { notasTitulo?: { semNota: boolean } | null };

/** Quantidade de titulos com notasTitulo.semNota verdadeiro. */
export function contarSemNota(titulos: ComNotas[]): number {
  return titulos.filter((t) => t.notasTitulo?.semNota === true).length;
}

/** Com o filtro ativo fica so com os titulos sem nota valida; inativo devolve a mesma lista. */
export function filtrarSemNota<T extends ComNotas>(titulos: T[], ativo: boolean): T[] {
  return ativo ? titulos.filter((t) => t.notasTitulo?.semNota === true) : titulos;
}

/** Rotulo e variante de pill da situacao; situacao desconhecida/indisponivel nao tem rotulo (fallback visual). */
export function rotuloSituacaoNota(
  situacao: SituacaoNotaTitulo | string | null | undefined,
): { rotulo: string; variante: "danger" | "warning" | "secondary" | "success" } | null {
  switch (situacao) {
    case "sem_nota":
      return { rotulo: "Sem Nota", variante: "danger" };
    case "nfe_cancelada":
      return { rotulo: "NF-e Cancelada", variante: "warning" };
    case "isento":
      return { rotulo: "Não Exige Nota", variante: "secondary" };
    case "com_nota":
      return { rotulo: "Com Nota", variante: "success" };
    default:
      return null;
  }
}

/** Notas unicas dos titulos de um boleto, na ordem da primeira aparicao, com os titulos de cada uma. */
export function agruparNotasDoBoleto(lista: NotasDoTitulo[]): {
  nfe: Array<NfeDoTitulo & { titulos: number[] }>;
  nfse: Array<NfseDoTitulo & { titulos: number[] }>;
  titulosSemNota: number[];
  titulosIndisponiveis: number[];
} {
  const nfe: Array<NfeDoTitulo & { titulos: number[] }> = [];
  const nfse: Array<NfseDoTitulo & { titulos: number[] }> = [];
  const titulosSemNota: number[] = [];
  const titulosIndisponiveis: number[] = [];
  const nfeVistas = new Map<number, NfeDoTitulo & { titulos: number[] }>();
  const nfseVistas = new Map<number, NfseDoTitulo & { titulos: number[] }>();

  for (const t of lista) {
    if (t.situacao === "indisponivel") {
      titulosIndisponiveis.push(t.idcontareceber);
      continue;
    }
    if (t.semNota) titulosSemNota.push(t.idcontareceber);
    for (const nota of t.nfe) {
      const existente = nfeVistas.get(nota.idnota);
      if (existente) {
        if (!existente.titulos.includes(t.idcontareceber)) existente.titulos.push(t.idcontareceber);
      } else {
        const novo = { ...nota, titulos: [t.idcontareceber] };
        nfeVistas.set(nota.idnota, novo);
        nfe.push(novo);
      }
    }
    for (const nota of t.nfse) {
      const existente = nfseVistas.get(nota.id);
      if (existente) {
        if (!existente.titulos.includes(t.idcontareceber)) existente.titulos.push(t.idcontareceber);
      } else {
        const novo = { ...nota, titulos: [t.idcontareceber] };
        nfseVistas.set(nota.id, novo);
        nfse.push(novo);
      }
    }
  }
  return { nfe, nfse, titulosSemNota, titulosIndisponiveis };
}

/** Ids inteiros positivos unicos de varias listas, na ordem da primeira aparicao, no maximo `limite`. */
export function coletarIdsUnicos(listas: number[][], limite: number): number[] {
  const ids: number[] = [];
  if (!Number.isFinite(limite) || limite <= 0) return ids;
  const vistos = new Set<number>();
  for (const lista of listas) {
    for (const id of lista) {
      if (!inteiroPositivo(id) || vistos.has(id)) continue;
      vistos.add(id);
      ids.push(id);
      if (ids.length >= limite) return ids;
    }
  }
  return ids;
}

/**
 * Separa os ids (validos e unicos, na ordem) entre os que o indice ja tem com situacao conhecida
 * e os que faltam (ausentes ou "indisponivel").
 */
export function selecionarNotasDosTitulos(
  ids: number[],
  indice: Record<number, NotasDoTitulo>,
): { encontrados: NotasDoTitulo[]; faltantes: number[] } {
  const encontrados: NotasDoTitulo[] = [];
  const faltantes: number[] = [];
  for (const id of coletarIdsUnicos([ids], Number.MAX_SAFE_INTEGER)) {
    const entrada = indice[id];
    if (entrada && entrada.situacao !== "indisponivel") encontrados.push(entrada);
    else faltantes.push(id);
  }
  return { encontrados, faltantes };
}

/** Normaliza o corpo de GET /cobranca/notas/sem-nota/resumo. */
export function normalizarResumoSemNota(corpo: unknown): ResumoSemNota {
  const o = corpo && typeof corpo === "object" ? (corpo as Record<string, unknown>) : {};
  const porCliente: ResumoSemNota["porCliente"] = [];
  if (Array.isArray(o.porCliente)) {
    for (const item of o.porCliente) {
      if (!item || typeof item !== "object") continue;
      const e = item as Record<string, unknown>;
      if (!inteiroPositivo(e.idclienteAthos)) continue;
      if (typeof e.titulosSemNota !== "number" || !Number.isInteger(e.titulosSemNota) || e.titulosSemNota < 0) continue;
      porCliente.push({ idclienteAthos: e.idclienteAthos, titulosSemNota: e.titulosSemNota });
    }
  }
  return {
    total: typeof o.total === "number" && Number.isFinite(o.total) && o.total >= 0 ? o.total : 0,
    porCliente,
    truncado: o.truncado === true,
    avisoNfe: typeof o.avisoNfe === "string" ? o.avisoNfe : null,
  };
}

/** Titulos sem nota do cliente no resumo (0 quando ausente). */
export function semNotaDoCliente(resumo: ResumoSemNota, idcliente: number): number {
  return resumo.porCliente.find((c) => c.idclienteAthos === idcliente)?.titulosSemNota ?? 0;
}

/** Link da lista filtrada do cliente; id invalido volta para a lista geral. */
export function urlClienteSemNota(idcliente: number): string {
  return inteiroPositivo(idcliente) ? `/contas-receber/${idcliente}?semnota=1` : "/contas-receber";
}
