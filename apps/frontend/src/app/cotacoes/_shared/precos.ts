/**
 * Formatacao e selecao de precos em texto (Fase 61, plano 61-14; D-02). Modulo puro e sem imports: roda direto no Node
 * por type stripping. O navegador NAO calcula preco: so formata o decimal em texto devolvido pelo servidor (BigInt,
 * sem ponto flutuante) e escolhe o menor e o maior valor comparando textos decimais.
 */

const SEM_VALOR = "—";

interface DecimalTexto {
  negativo: boolean;
  inteiro: string;
  fracao: string;
}

function lerDecimal(texto: unknown): DecimalTexto | null {
  if (typeof texto !== "string") return null;
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(texto.trim());
  if (!m) return null;
  return { negativo: m[1] === "-", inteiro: m[2], fracao: m[3] ?? "" };
}

function agruparMilhares(inteiro: string): string {
  return inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** Mostra de 2 a 4 casas: arredonda half-up em 4 e tira zeros finais ate sobrar o minimo de 2. */
function arredondarPreco(d: DecimalTexto): { inteiro: string; fracao: string; zero: boolean } {
  const casas = 4;
  const fracao = d.fracao.padEnd(casas + 1, "0");
  const escala = 10n ** BigInt(casas);
  let valor = BigInt(d.inteiro) * escala + BigInt(fracao.slice(0, casas));
  if (fracao[casas] >= "5") valor += 1n;
  const inteiro = (valor / escala).toString();
  let resto = (valor % escala).toString().padStart(casas, "0");
  while (resto.length > 2 && resto.endsWith("0")) resto = resto.slice(0, -1);
  return { inteiro, fracao: resto, zero: valor === 0n };
}

/** "12.5000" = "R$ 12,50"; "0.3333" = "R$ 0,3333"; "1234.5" = "R$ 1.234,50"; vazio ou invalido = "—". */
export function formatarPrecoTexto(texto: string | null | undefined): string {
  const d = lerDecimal(texto);
  if (!d) return SEM_VALOR;
  const r = arredondarPreco(d);
  return `${d.negativo && !r.zero ? "-" : ""}R$ ${agruparMilhares(r.inteiro)},${r.fracao}`;
}

function alinhar(a: DecimalTexto, b: DecimalTexto): [bigint, bigint] {
  const casas = Math.max(a.fracao.length, b.fracao.length);
  const valor = (d: DecimalTexto): bigint => {
    const v = BigInt(d.inteiro + d.fracao.padEnd(casas, "0"));
    return d.negativo ? -v : v;
  };
  return [valor(a), valor(b)];
}

/** -1, 0 ou 1 comparando dois decimais em texto; entrada invalida = null. */
export function compararDecimais(a: string | null | undefined, b: string | null | undefined): -1 | 0 | 1 | null {
  const da = lerDecimal(a);
  const db = lerDecimal(b);
  if (!da || !db) return null;
  const [x, y] = alinhar(da, db);
  if (x === y) return 0;
  return x < y ? -1 : 1;
}

/** Menor e maior valor da lista, escolhidos por comparacao de texto (sem aritmetica); invalidos sao ignorados. */
export function selecionarMenorEMaior(valores: ReadonlyArray<string | null | undefined>): {
  menor: string | null;
  maior: string | null;
} {
  let menor: string | null = null;
  let maior: string | null = null;
  for (const v of valores) {
    if (lerDecimal(v) === null) continue;
    const texto = v as string;
    if (menor === null || compararDecimais(texto, menor) === -1) menor = texto;
    if (maior === null || compararDecimais(texto, maior) === 1) maior = texto;
  }
  return { menor, maior };
}

/** Diferenca percentual ja calculada pelo servidor ("4.2") em texto de tela: "+4,2%". Invalido ou ausente = "". */
export function formatarDiferenca(texto: string | null | undefined): string {
  const d = lerDecimal(texto);
  if (!d) return "";
  const sinal = d.negativo ? "-" : "+";
  return `${sinal}${agruparMilhares(d.inteiro)}${d.fracao ? `,${d.fracao}` : ""}%`;
}
