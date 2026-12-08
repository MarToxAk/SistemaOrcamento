/**
 * Numeracao da cotacao de precos (Fase 61, D-23). Modulo puro, sem Nest nem Prisma.
 * - Cotacao: "C-NNNN" (sequence Cotacao_numeroCotacao_seq).
 * - Pedido de compra: "PC-NNNN" (sequence PedidoCompra_numeroPedido_seq).
 * - Codigos estaveis do CSV (D-04): item "I01", fornecedor "F01".
 */

const INT4_MAX = 2147483647;

/** Limites de uma cotacao (D-02). */
export const LIMITE_ITENS_COTACAO = 200;
export const LIMITE_FORNECEDORES_COTACAO = 50;

function formatar(prefixo: string, n: number): string {
  return `${prefixo}${String(n).padStart(4, "0")}`;
}

function lerInteiro(texto: unknown, prefixo: RegExp): number | null {
  if (typeof texto !== "string") return null;
  const m = prefixo.exec(texto.trim());
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isSafeInteger(n) || n < 1 || n > INT4_MAX) return null;
  return n;
}

/** "C-NNNN": zeros a esquerda ate 4 digitos; numeros maiores crescem sem truncar. */
export function formatarNumeroCotacao(n: number): string {
  return formatar("C-", n);
}

/** Le "C-0012" ou "c-12" e devolve o inteiro positivo (ate o limite do INTEGER); senao null. */
export function parseNumeroCotacao(texto: string): number | null {
  return lerInteiro(texto, /^C-(\d{1,10})$/i);
}

/** "PC-NNNN" do pedido de compra. */
export function formatarNumeroPedido(n: number): string {
  return formatar("PC-", n);
}

/** Le "PC-0012" ou "pc-12"; aceita somente o prefixo PC-. */
export function parseNumeroPedido(texto: string): number | null {
  return lerInteiro(texto, /^PC-(\d{1,10})$/i);
}

function formatarCodigo(letra: string, n: number): string {
  return `${letra}${String(n).padStart(2, "0")}`;
}

function lerCodigo(texto: unknown, letra: string): number | null {
  if (typeof texto !== "string") return null;
  const m = new RegExp(`^${letra}(\\d{2,6})$`, "i").exec(texto.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isSafeInteger(n) && n >= 1 ? n : null;
}

/** Codigo estavel do item no CSV: I01, I02, ... I100. */
export function codigoItem(n: number): string {
  return formatarCodigo("I", n);
}

/** Codigo estavel do fornecedor no CSV: F01, F02, ... */
export function codigoFornecedor(n: number): string {
  return formatarCodigo("F", n);
}

/** "i01" -> 1; "I1" -> null (minimo 2 digitos); nao texto -> null. */
export function parseCodigoItem(texto: unknown): number | null {
  return lerCodigo(texto, "I");
}

/** "F02" -> 2; invalido -> null. */
export function parseCodigoFornecedor(texto: unknown): number | null {
  return lerCodigo(texto, "F");
}
