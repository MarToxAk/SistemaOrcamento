/**
 * Numero proprio da proposta (Fase 56): "P-NNNN". Modulo puro, sem Nest nem Prisma.
 * O inteiro vem da sequence do Postgres (Proposta_numeroProposta_seq) e e impresso no PDF.
 */

const INT4_MAX = 2147483647;
const PREFIXO = "P-";

/**
 * Formata o numero proprio: prefixo "P-" mais o inteiro com zeros a esquerda ate 4 digitos.
 * Numeros maiores que 9999 crescem alem de 4 digitos, sem truncar.
 */
export function formatarNumeroProposta(n: number): string {
  return `${PREFIXO}${String(n).padStart(4, "0")}`;
}

/**
 * Le o texto digitado pelo operador (ex.: "P-0012", "p-12") e devolve o inteiro positivo.
 * Aceita SOMENTE o prefixo "P-" (sem diferenciar maiuscula) seguido de 1 a 10 digitos; devolve null para
 * qualquer outra forma, para zero e para valores acima de 2147483647 (limite do INTEGER do Postgres).
 */
export function parseNumeroProposta(texto: string): number | null {
  if (typeof texto !== "string") return null;
  const m = /^P-(\d{1,10})$/i.exec(texto.trim());
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isSafeInteger(n) || n < 1 || n > INT4_MAX) return null;
  return n;
}

/**
 * Numero mostrado ao usuario: o P-NNNN quando a proposta tem numero proprio; senao o numero do orcamento
 * do Athos como texto (propostas legadas da Fase 55); senao null.
 */
export function numeroExibicaoProposta(p: {
  numeroProposta?: number | null;
  idorcamentoAthos?: number | null;
}): string | null {
  if (p.numeroProposta !== null && p.numeroProposta !== undefined) return formatarNumeroProposta(p.numeroProposta);
  if (p.idorcamentoAthos !== null && p.idorcamentoAthos !== undefined) return String(p.idorcamentoAthos);
  return null;
}
