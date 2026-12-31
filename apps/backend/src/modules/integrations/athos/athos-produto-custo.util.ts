/**
 * Calculo de custos e margens do produto Athos (puro: sem NestJS, pg ou I/O).
 *
 *   custorealcaixa      = valorcustocaixa * (1 + (imposto + ipi + frete + outroimposto) / 100)
 *                         + valorst * quantidadecaixa          (valorst em reais por unidade)
 *   custorealunitario   = custorealcaixa / quantidadecaixa
 *   valorcustounitario  = valorcustocaixa / quantidadecaixa
 *   margemvendaN        = (valorvendaN / custorealunitario - 1) * 100           (percentual)
 *   margemliquidavendaN = (valorvendaN - custorealunitario) / valorvendaN       (fracao)
 */

export const NIVEIS_PRECO = [1, 2, 3, 4, 5, 6] as const;

type Nivel = (typeof NIVEIS_PRECO)[number];

/** Colunas numeric chegam do pg como string. */
export type Numerico = number | string | null | undefined;

export type LinhaCusto = {
  valorcustocaixa?: Numerico;
  quantidadecaixa?: Numerico;
  imposto?: Numerico;
  ipi?: Numerico;
  frete?: Numerico;
  outroimposto?: Numerico;
  valorst?: Numerico;
};

type Precos = { [K in `valorvenda${Nivel}`]?: Numerico };

export type DadosCustoDto = Precos & {
  valorcustocaixa?: Numerico;
  quantidadecaixa?: Numerico;
  valorcustounitario?: Numerico;
  custorealcaixa?: Numerico;
  custorealunitario?: Numerico;
  margemvenda1?: Numerico;
};

// Dominio monetario / numeric(9,3) do Athos
const LIMITE_COLUNA = 999999.999;
const CASAS_CUSTO = 3;
const CASAS_MARGEM = 2;

function toNumber(valor: Numerico): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
}

/** Arredonda a metade para longe do zero, tolerando a representacao binaria. */
export function arredondar(valor: number, casas: number): number {
  const escala = 10 ** casas;
  const absoluto = Math.round(Math.abs(valor) * escala * (1 + Number.EPSILON)) / escala;
  return valor < 0 && absoluto !== 0 ? -absoluto : absoluto;
}

/** Valor pronto para uma coluna: arredondado, ou null se nao couber nela. */
function paraColuna(valor: number | null, casas: number): number | null {
  if (valor === null || !Number.isFinite(valor)) return null;
  const arredondado = arredondar(valor, casas);
  return Math.abs(arredondado) <= LIMITE_COLUNA ? arredondado : null;
}

function quantidadeEfetiva(quantidade: Numerico): number {
  const n = toNumber(quantidade);
  return n !== null && n > 0 ? n : 1;
}

/** Custo real da caixa, sem arredondamento. Null quando nao ha custo de caixa. */
export function calcularCustoRealCaixa(linha: LinhaCusto): number | null {
  const caixa = toNumber(linha.valorcustocaixa);
  if (caixa === null) return null;
  const percentual = [linha.imposto, linha.ipi, linha.frete, linha.outroimposto].reduce<number>(
    (soma, taxa) => soma + (toNumber(taxa) ?? 0),
    0,
  );
  const st = (toNumber(linha.valorst) ?? 0) * quantidadeEfetiva(linha.quantidadecaixa);
  return caixa * (1 + percentual / 100) + st;
}

export function calcularMargens(
  preco: Numerico,
  custoUnitario: number | null,
): { margemvenda: number | null; margemliquida: number | null } {
  const valor = toNumber(preco);
  if (valor === null || valor <= 0 || custoUnitario === null) {
    return { margemvenda: null, margemliquida: null };
  }
  return {
    margemvenda:
      custoUnitario === 0 ? null : paraColuna((valor / custoUnitario - 1) * 100, CASAS_MARGEM),
    margemliquida: paraColuna((valor - custoUnitario) / valor, CASAS_MARGEM),
  };
}

function atribuirMargens(
  destino: Record<string, number | null>,
  nivel: Nivel,
  preco: Numerico,
  custoUnitario: number | null,
): void {
  const { margemvenda, margemliquida } = calcularMargens(preco, custoUnitario);
  destino[`margemvenda${nivel}`] = margemvenda;
  destino[`margemliquidavenda${nivel}`] = margemliquida;
}

/**
 * Colunas a derivar na criacao a partir do custo informado.
 * Retorna apenas o que o chamador nao enviou; null quando nenhum custo foi informado.
 */
export function derivarCustosCriacao(dto: DadosCustoDto): Record<string, number | null> | null {
  const caixaInformada = toNumber(dto.valorcustocaixa);
  const unitarioInformado = toNumber(dto.valorcustounitario);
  const realCaixaInformado = toNumber(dto.custorealcaixa);
  const realUnitarioInformado = toNumber(dto.custorealunitario);
  const quantidade = quantidadeEfetiva(dto.quantidadecaixa);

  // Na criacao o DTO nao tem impostos nem ST: custo real e de tabela sao iguais
  const caixa =
    caixaInformada ??
    (unitarioInformado !== null ? unitarioInformado * quantidade : null) ??
    realCaixaInformado ??
    (realUnitarioInformado !== null ? realUnitarioInformado * quantidade : null);
  if (caixa === null) return null;

  const realCaixa =
    realCaixaInformado ??
    (realUnitarioInformado !== null ? realUnitarioInformado * quantidade : null) ??
    calcularCustoRealCaixa({ valorcustocaixa: caixa, quantidadecaixa: quantidade }) ??
    caixa;
  const custoUnitario = realUnitarioInformado ?? realCaixa / quantidade;

  const custos = {
    valorcustocaixa: caixa,
    valorcustounitario: caixa / quantidade,
    custorealcaixa: realCaixa,
    custorealunitario: custoUnitario,
  };
  const derivados: Record<string, number | null> = {};
  for (const [coluna, valor] of Object.entries(custos)) {
    if (dto[coluna as keyof typeof custos] == null) {
      derivados[coluna] = paraColuna(valor, CASAS_CUSTO);
    }
  }

  for (const nivel of NIVEIS_PRECO) {
    const preco = dto[`valorvenda${nivel}`];
    if (preco == null) continue;
    atribuirMargens(derivados, nivel, preco, custoUnitario);
  }
  // Margem explicita do operador prevalece
  if (dto.margemvenda1 != null) delete derivados.margemvenda1;

  return derivados;
}
