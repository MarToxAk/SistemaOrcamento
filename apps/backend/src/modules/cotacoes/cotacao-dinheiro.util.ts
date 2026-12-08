/**
 * Fase 61 (plano 61-10): dinheiro exato da cotacao e do pedido de compra (D-14, T-61-44). Modulo puro, sem imports.
 *
 * Todo calculo e inteiro (BigInt): preco em escala 1e4 vezes quantidade em escala 1e3 da escala 1e7; o total de
 * cada linha e arredondado para centavos UMA vez, meio para cima, e os totais sao somas de centavos de linha.
 * Nenhum preco ou total passa por ponto flutuante. Quem chama valida a entrada antes; texto malformado lanca RangeError.
 */

/** Escala do preco unitario (Decimal(12,4)). */
export const CASAS_PRECO = 4;
/** Escala da quantidade (Decimal(12,3)). */
export const CASAS_QUANTIDADE = 3;

const PRECO_CENTAVOS_DIVISOR = 100000n; // escala 1e7 (preco 1e4 x quantidade 1e3) para escala 1e2 (centavos)
const METADE = 50000n;

/**
 * Converte um decimal em texto ("12.5", "3") para inteiro na escala dada (casas decimais). Aceita somente
 * digitos com ponto decimal opcional; mais casas que a escala, sinal, letras ou texto vazio lancam RangeError.
 */
export function paraEscala(texto: string, casas: number): bigint {
  if (typeof texto !== "string" || !/^\d+(\.\d+)?$/.test(texto)) {
    throw new RangeError(`Valor decimal invalido: "${String(texto)}".`);
  }
  const [inteiro, fracao = ""] = texto.split(".");
  if (fracao.length > casas) {
    throw new RangeError(`Valor com mais de ${casas} casas decimais: "${texto}".`);
  }
  return BigInt(inteiro + fracao.padEnd(casas, "0"));
}

/**
 * Chave EXATA para comparar dois precos sem ponto flutuante: o inteiro na escala de 4 casas ("12.5" e "12.5000"
 * dao a mesma chave). Texto que nao e decimal com ate 4 casas compara como texto (nunca lanca).
 */
export function chavePreco(valor: unknown): string {
  const t = String(valor).trim();
  if (/^\d+(\.\d+)?$/.test(t) && (t.split(".")[1] ?? "").length <= CASAS_PRECO) return paraEscala(t, CASAS_PRECO).toString();
  return `texto:${t}`;
}

/** Total da linha em centavos: preco (ate 4 casas) x quantidade (ate 3 casas), meio para cima. */
export function totalLinhaCentavos(precoTexto: string, quantidadeTexto: string): bigint {
  const produto = paraEscala(precoTexto, CASAS_PRECO) * paraEscala(quantidadeTexto, CASAS_QUANTIDADE);
  return (produto + METADE) / PRECO_CENTAVOS_DIVISOR;
}

export function somarCentavos(lista: readonly bigint[]): bigint {
  let soma = 0n;
  for (const c of lista) soma += c;
  return soma;
}

/** Centavos inteiros para texto decimal com 2 casas: 3750n -> "37.50", 5n -> "0.05". */
export function centavosParaDecimal(centavos: bigint): string {
  const negativo = centavos < 0n;
  const abs = negativo ? -centavos : centavos;
  const inteiro = abs / 100n;
  const resto = (abs % 100n).toString().padStart(2, "0");
  return `${negativo ? "-" : ""}${inteiro.toString()}.${resto}`;
}

function agruparMilhares(inteiro: string): string {
  return inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** 123456n -> "R$ 1.234,56". */
export function formatarCentavosBRL(centavos: bigint): string {
  const abs = centavos < 0n ? -centavos : centavos;
  const [inteiro, fracao] = centavosParaDecimal(abs).split(".");
  return `${centavos < 0n ? "-" : ""}R$ ${agruparMilhares(inteiro)},${fracao}`;
}

/**
 * Preco canonico em texto: ponto decimal, minimo de 2 e maximo de 4 casas, sem zeros a direita alem da segunda
 * casa ("12.5000" -> "12.50", "0.3333" -> "0.3333"). Lanca RangeError se malformado.
 */
export function precoCanonico(textoDecimal: string): string {
  const escalado = paraEscala(textoDecimal, CASAS_PRECO);
  const inteiro = (escalado / 10000n).toString();
  let fracao = (escalado % 10000n).toString().padStart(CASAS_PRECO, "0");
  while (fracao.length > 2 && fracao.endsWith("0")) fracao = fracao.slice(0, -1);
  return `${inteiro}.${fracao}`;
}

/** "12.5000" -> "R$ 12,50"; "0.3333" -> "R$ 0,3333"; "12.3400" -> "R$ 12,34". */
export function formatarPrecoBRL(textoDecimal: string): string {
  const [inteiro, fracao] = precoCanonico(textoDecimal).split(".");
  return `R$ ${agruparMilhares(inteiro)},${fracao}`;
}
