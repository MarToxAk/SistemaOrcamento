/**
 * Regras puras do ultimo preco pago e do alerta de preco (Fase 61, plano 61-12; D-08, D-09, D-20, D-21, D-22).
 *
 * - O ultimo preco e o MAIS RECENTE entre o historico de compras do Athos e as linhas de NF-e, comparando o DIA do
 *   calendario em America/Sao_Paulo; no empate vence a NF-e (D-21).
 * - O alerta so existe quando o preco cotado e ESTRITAMENTE maior que o ultimo preco pago, sem tolerancia (D-22), e
 *   somente quando as duas unidades existem e sao iguais (Pitfall 8). Unidade diferente ou ausente mostra o preco
 *   sem alerta.
 * - Dinheiro e texto decimal e a comparacao e em BigInt: nunca ha aritmetica de ponto flutuante sobre preco.
 */

export type FonteUltimoPreco = "athos" | "nfe";

export interface UltimoPrecoFonte {
  fonte: FonteUltimoPreco;
  /** Texto decimal exato (ate 10 casas na NF-e). */
  preco: string;
  unidade: string | null;
  /** YYYY-MM-DD no calendario de America/Sao_Paulo. */
  dia: string;
  fornecedorNome: string | null;
  fornecedorDocumento: string | null;
  numeroNota: string | null;
}

export interface ResultadoUltimo {
  ultimo: UltimoPrecoFonte;
  fonte: FonteUltimoPreco;
  /** As duas fontes sempre acompanham o resultado, para exibicao. */
  athos: UltimoPrecoFonte | null;
  nfe: UltimoPrecoFonte | null;
  /** As fontes presentes que nao foram escolhidas. */
  outras: UltimoPrecoFonte[];
}

export type MotivoAlerta = "maior" | "igual_ou_menor" | "unidade_diferente" | "sem_referencia";

export interface ResultadoAlerta {
  alerta: boolean;
  motivo: MotivoAlerta;
  /** Diferenca percentual com uma casa (meio para cima), ex.: "4.2"; null quando nao ha alerta ou nao ha base. */
  diferencaPercentual: string | null;
}

const FUSO = "America/Sao_Paulo";
const RE_DIA = /^(\d{4})-(\d{2})-(\d{2})$/;

let formatador: Intl.DateTimeFormat | null | undefined;

function obterFormatador(): Intl.DateTimeFormat | null {
  if (formatador !== undefined) return formatador;
  try {
    formatador = new Intl.DateTimeFormat("en-US", {
      timeZone: FUSO,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
  } catch {
    formatador = null;
  }
  return formatador;
}

function diaValido(ano: number, mes: number, dia: number): boolean {
  if (mes < 1 || mes > 12 || dia < 1) return false;
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  return d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

/**
 * Dia YYYY-MM-DD de America/Sao_Paulo. Uma string YYYY-MM-DD (data do Athos, sem hora) volta como esta; um Date
 * converte do instante UTC para o calendario de Sao Paulo (UTC-3); qualquer outra coisa e null.
 */
export function diaBrasilia(valor: Date | string | null | undefined): string | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === "string") {
    const m = RE_DIA.exec(valor.trim());
    if (!m) return null;
    return diaValido(parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10)) ? valor.trim() : null;
  }
  if (!(valor instanceof Date) || Number.isNaN(valor.getTime())) return null;
  const fmt = obterFormatador();
  if (fmt) {
    const partes = fmt.formatToParts(valor);
    const pega = (tipo: string) => partes.find((p) => p.type === tipo)?.value;
    const a = pega("year");
    const m = pega("month");
    const d = pega("day");
    if (a && m && d) return `${a.padStart(4, "0")}-${m}-${d}`;
  }
  // Sem Intl com fuso: Brasil sem horario de verao desde 2019 (UTC-3 fixo).
  return new Date(valor.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * Escolhe o ultimo preco pago entre Athos e NF-e: o dia mais recente vence; no empate vence a NF-e (D-21). Sem
 * nenhuma das duas fontes devolve null.
 */
export function escolherUltimo(athos: UltimoPrecoFonte | null, nfe: UltimoPrecoFonte | null): ResultadoUltimo | null {
  if (!athos && !nfe) return null;
  let escolhida: UltimoPrecoFonte;
  if (athos && nfe) escolhida = athos.dia > nfe.dia ? athos : nfe;
  else escolhida = (athos ?? nfe) as UltimoPrecoFonte;
  const outras = [athos, nfe].filter((f): f is UltimoPrecoFonte => f !== null && f !== escolhida);
  return { ultimo: escolhida, fonte: escolhida.fonte, athos, nfe, outras };
}

// ---------------------------------------------------------------------------
// Comparacao decimal exata (BigInt)
// ---------------------------------------------------------------------------

interface DecimalExato {
  /** Inteiro com `escala` casas implicitas. */
  inteiro: bigint;
  escala: number;
}

function lerDecimal(texto: unknown): DecimalExato | null {
  if (typeof texto !== "string") return null;
  const m = /^\s*(\d{1,20})(?:\.(\d{1,20}))?\s*$/.exec(texto);
  if (!m) return null;
  const frac = m[2] ?? "";
  return { inteiro: BigInt(m[1] + frac), escala: frac.length };
}

function alinhar(a: DecimalExato, b: DecimalExato): [bigint, bigint] {
  const escala = Math.max(a.escala, b.escala);
  return [a.inteiro * 10n ** BigInt(escala - a.escala), b.inteiro * 10n ** BigInt(escala - b.escala)];
}

/** Unidade para comparacao: sem espacos nas pontas, caixa alta; vazio e null. */
function normalizarUnidade(valor: string | null | undefined): string | null {
  if (typeof valor !== "string") return null;
  const t = valor.trim().toUpperCase();
  return t === "" ? null : t;
}

function formatarDecimos(decimos: bigint): string {
  const inteira = decimos / 10n;
  const frac = decimos % 10n;
  return `${inteira.toString()}.${frac.toString()}`;
}

/**
 * D-22: alerta quando o preco cotado e estritamente maior que o ultimo preco pago, sem tolerancia, e somente com a
 * mesma unidade nos dois lados. A diferenca percentual e calculada em decimos de por cento, meio para cima.
 */
export function compararComUltimo(
  cotado: { precoCotado: string; unidadeCotada: string | null },
  ultimo: Pick<UltimoPrecoFonte, "preco" | "unidade"> | null,
): ResultadoAlerta {
  if (!ultimo) return { alerta: false, motivo: "sem_referencia", diferencaPercentual: null };
  const precoCotado = lerDecimal(cotado.precoCotado);
  const precoUltimo = lerDecimal(ultimo.preco);
  if (!precoCotado || !precoUltimo) return { alerta: false, motivo: "sem_referencia", diferencaPercentual: null };

  const unidadeCotada = normalizarUnidade(cotado.unidadeCotada);
  const unidadeUltimo = normalizarUnidade(ultimo.unidade);
  if (unidadeCotada === null || unidadeUltimo === null || unidadeCotada !== unidadeUltimo) {
    return { alerta: false, motivo: "unidade_diferente", diferencaPercentual: null };
  }

  const [c, u] = alinhar(precoCotado, precoUltimo);
  if (c <= u) return { alerta: false, motivo: "igual_ou_menor", diferencaPercentual: null };
  if (u === 0n) return { alerta: true, motivo: "maior", diferencaPercentual: null };

  // (c - u) / u em decimos de por cento: (c - u) * 1000 / u, arredondado meio para cima.
  const decimos = ((c - u) * 1000n * 2n + u) / (2n * u);
  return { alerta: true, motivo: "maior", diferencaPercentual: formatarDecimos(decimos) };
}
