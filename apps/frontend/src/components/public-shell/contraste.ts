/**
 * Helpers puros de contraste WCAG 2 para o PublicShell (Fase 58, D-04/D-09, regra D3 do UI-SPEC). Sem imports e so com
 * sintaxe apagavel pelo type stripping do Node (sem enum nem namespace), para a checagem executavel importar o modulo
 * direto. Nenhuma funcao lanca: entrada estranha cai no padrao.
 *
 * `normalizarHex` e o unico caminho pelo qual a cor da empresa entra no estilo inline (T-58-25): so #rgb ou #rrggbb.
 */

export const COR_PRIMARIA_PADRAO = "#0d6efd";
export const TINTA = "#1b2431";
export const FUNDO_PUBLICO = "#f9f7ed";

const BRANCO = "#ffffff";
const MIN_TEXTO = 4.5;
const MIN_FOCO = 3;

/** "#RGB" ou "#RRGGBB" (qualquer caixa) vira "#rrggbb" minusculo; qualquer outra coisa vira null. */
export function normalizarHex(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const texto = valor.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(texto)) return texto.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(texto)) {
    const [, r, g, b] = texto.toLowerCase();
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return null;
}

function canalLinear(canal8bits: number): number {
  const c = canal8bits / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** Luminancia relativa WCAG 2 de um hex valido; cor invalida usa o padrao. */
export function luminanciaRelativa(hex: string): number {
  const h = normalizarHex(hex) ?? COR_PRIMARIA_PADRAO;
  const r = canalLinear(parseInt(h.slice(1, 3), 16));
  const g = canalLinear(parseInt(h.slice(3, 5), 16));
  const b = canalLinear(parseInt(h.slice(5, 7), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razao de contraste WCAG 2 entre duas cores (simetrica, de 1 a 21). */
export function razaoDeContraste(a: string, b: string): number {
  const la = luminanciaRelativa(a);
  const lb = luminanciaRelativa(b);
  const [claro, escuro] = la >= lb ? [la, lb] : [lb, la];
  return (claro + 0.05) / (escuro + 0.05);
}

/** Branco quando a razao com o fundo e >= 4.5; senao a tinta informada (padrao #1b2431). */
export function corDoTextoSobre(fundo: unknown, tinta: string = TINTA): string {
  const hex = normalizarHex(fundo) ?? COR_PRIMARIA_PADRAO;
  return razaoDeContraste(BRANCO, hex) >= MIN_TEXTO ? BRANCO : tinta;
}

/** Cor primaria normalizada quando tem >= 3:1 sobre o creme do fundo publico; senao a tinta. */
export function corDoFoco(corPrimaria: unknown): string {
  const hex = normalizarHex(corPrimaria) ?? COR_PRIMARIA_PADRAO;
  return razaoDeContraste(hex, FUNDO_PUBLICO) >= MIN_FOCO ? hex : TINTA;
}
