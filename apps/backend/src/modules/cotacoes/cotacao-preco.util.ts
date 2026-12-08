/**
 * Gramatica unica de preco e prazo da cotacao (Fase 61, D-06, T-61-21). Modulo puro, sem imports.
 *
 * Aceita "12,50", "1234,50", "1.234,50", "12.50", "12", "12,5", "R$ 12,50", "0,125", "1.234.567,89".
 * Rejeita a forma ambigua "1.250" (ponto e exatamente tres digitos, sem virgula, parte inteira de 1 a 3 digitos
 * diferente de 0), zero, negativo, mais de 4 decimais, notacao exponencial e separadores misturados na ordem errada.
 * O texto canonico usa ponto decimal, sem separador de milhar, com no minimo 2 e no maximo 4 decimais.
 */

/** Maior parte inteira aceita: 99999999 (coluna Decimal(12,4)). */
const MAX_DIGITOS_INTEIROS = 8;
const MAX_DECIMAIS = 4;
export const PRAZO_MAXIMO_DIAS = 365;

export type ResultadoPreco = { ok: true; valor: string } | { ok: false; erro: string };
export type ResultadoPrazo = { ok: true; valor: number | null } | { ok: false; erro: string };

function citar(texto: string): string {
  const curto = texto.length > 40 ? `${texto.slice(0, 40)}...` : texto;
  return `"${curto}"`;
}

/** Branco: nada a gravar (o chamador conta como "sem preco" em vez de erro). */
export function ehPrecoVazio(texto: string | null | undefined): boolean {
  return (texto ?? "").trim() === "";
}

function montarCanonico(inteiro: string, decimais: string, original: string): ResultadoPreco {
  const int = inteiro.replace(/^0+(?=\d)/, "");
  if (int.length > MAX_DIGITOS_INTEIROS) {
    return { ok: false, erro: `Preço ${citar(original)} é alto demais (máximo 99999999,9999).` };
  }
  if (decimais.length > MAX_DECIMAIS) {
    return { ok: false, erro: `Preço ${citar(original)} tem mais de ${MAX_DECIMAIS} casas decimais.` };
  }
  if (/^0*$/.test(int) && /^0*$/.test(decimais)) {
    return { ok: false, erro: `Preço ${citar(original)} deve ser maior que zero.` };
  }
  return { ok: true, valor: `${int}.${decimais.padEnd(2, "0")}` };
}

/** Converte o texto digitado no preco canonico ("1234.50"); o erro e uma mensagem curta em portugues. */
export function interpretarPreco(texto: string | null | undefined): ResultadoPreco {
  const original = (texto ?? "").trim();
  if (original === "") return { ok: false, erro: "Preço em branco." };

  // Simbolo de moeda e espacos nas pontas ("R$ 12,50"); espaco no meio continua invalido.
  const t = original.replace(/^R\$\s*/i, "").trim();
  if (t === "") return { ok: false, erro: `Preço ${citar(original)} não tem valor.` };
  if (t.startsWith("-")) return { ok: false, erro: `Preço ${citar(original)} não pode ser negativo.` };
  if (/e/i.test(t) && /^[\d.,]*e/i.test(t)) {
    return { ok: false, erro: `Preço ${citar(original)} não pode usar notação científica.` };
  }
  if (!/^[\d.,]+$/.test(t)) {
    return { ok: false, erro: `Preço ${citar(original)} não é um número válido. Use 12,50.` };
  }

  const temVirgula = t.includes(",");
  const temPonto = t.includes(".");

  if (temVirgula && temPonto) {
    // So vale o formato pt-BR: pontos de milhar (grupos de 3) e uma unica virgula decimal depois de todos.
    const m = /^(\d{1,3}(?:\.\d{3})+),(\d+)$/.exec(t);
    if (!m) {
      return {
        ok: false,
        erro: `Preço ${citar(original)} mistura ponto e vírgula. Use 1.234,50 ou 1234,50 ou 1234.50.`,
      };
    }
    return montarCanonico(m[1].replace(/\./g, ""), m[2], original);
  }

  if (temVirgula) {
    const m = /^(\d+),(\d+)$/.exec(t);
    if (!m) return { ok: false, erro: `Preço ${citar(original)} tem vírgulas demais. Use 12,50.` };
    return montarCanonico(m[1], m[2], original);
  }

  if (temPonto) {
    const m = /^(\d+)\.(\d+)$/.exec(t);
    if (m) {
      const [, inteiro, decimais] = m;
      if (decimais.length === 3 && inteiro.length <= 3 && /[1-9]/.test(inteiro)) {
        const sugestao = `${inteiro}${decimais}`;
        return {
          ok: false,
          erro: `Preço ${citar(original)} é ambíguo (milhar ou decimal). Escreva ${sugestao},00 ou ${sugestao}.00 para mil, ou ${inteiro},${decimais} para decimal.`,
        };
      }
      return montarCanonico(inteiro, decimais, original);
    }
    // Varios pontos sem virgula: so aceito como milhar inequivoco ("1.234.567").
    const milhar = /^(\d{1,3}(?:\.\d{3}){2,})$/.exec(t);
    if (milhar) return montarCanonico(t.replace(/\./g, ""), "", original);
    return { ok: false, erro: `Preço ${citar(original)} não é um número válido. Use 12,50.` };
  }

  return montarCanonico(t, "", original);
}

/** Prazo em dias inteiros: branco vira null (opcional); 0 a 365. */
export function interpretarPrazo(texto: string | null | undefined): ResultadoPrazo {
  const t = (texto ?? "").trim();
  if (t === "") return { ok: true, valor: null };
  if (!/^\d{1,4}$/.test(t)) {
    return { ok: false, erro: `Prazo ${citar(t)} deve ser um número inteiro de dias (ex.: 7).` };
  }
  const n = Number(t);
  if (n > PRAZO_MAXIMO_DIAS) {
    return { ok: false, erro: `Prazo ${citar(t)} passa de ${PRAZO_MAXIMO_DIAS} dias.` };
  }
  return { ok: true, valor: n };
}

/** "1234.5000" -> "1234,50": ponto vira virgula, mantem no minimo 2 decimais e remove zeros sobrando ate 2. */
export function formatarPrecoParaCsv(valor: string | number | { toString(): string }): string {
  const texto = String(valor).trim();
  const [inteiro, decimais = ""] = texto.split(".");
  let casas = decimais;
  while (casas.length > 2 && casas.endsWith("0")) casas = casas.slice(0, -1);
  return `${inteiro},${casas.padEnd(2, "0")}`;
}
