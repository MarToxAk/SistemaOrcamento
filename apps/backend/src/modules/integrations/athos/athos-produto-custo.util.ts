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

/** Colunas lidas da linha atual do produto para recalcular na edicao. */
export type LinhaAtual = LinhaCusto & Precos & { custorealunitario?: Numerico };

export type DadosCustoDto = Precos & {
  valorcustocaixa?: Numerico;
  quantidadecaixa?: Numerico;
  valorcustounitario?: Numerico;
  custorealcaixa?: Numerico;
  custorealunitario?: Numerico;
  margemvenda1?: Numerico;
  /** Percentual de entrada: unico imposto que o chamador informa, entra no custo real. */
  ipi?: Numerico;
};

// Dominio monetario / numeric(9,3) do Athos
const LIMITE_COLUNA = 999999.999;
const CASAS_CUSTO = 3;
const CASAS_MARGEM = 2;
const CASAS_IPI = 2; // coluna numeric(6,2)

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
export function paraColuna(valor: number | null, casas: number): number | null {
  if (valor === null || !Number.isFinite(valor)) return null;
  const arredondado = arredondar(valor, casas);
  return Math.abs(arredondado) <= LIMITE_COLUNA ? arredondado : null;
}

/** IPI como a coluna o gravaria; null ou ausente conta como 0. */
function ipiEfetivo(ipi: Numerico): number {
  return arredondar(toNumber(ipi) ?? 0, CASAS_IPI);
}

export function quantidadeEfetiva(quantidade: Numerico): number {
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

/**
 * Custo unitario vigente quando a edicao nao muda o custo. Prefere o custo da caixa,
 * sem arredondamento e correto mesmo em linhas com custorealunitario 0.01 gravado.
 */
function custoUnitarioAtual(atual: LinhaAtual): number | null {
  const caixa = toNumber(atual.valorcustocaixa);
  const realCaixa = calcularCustoRealCaixa(atual);
  if (caixa !== null && caixa > 0 && realCaixa !== null) {
    return realCaixa / quantidadeEfetiva(atual.quantidadecaixa);
  }
  return toNumber(atual.custorealunitario);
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

  // Na criacao o unico imposto do DTO e o IPI: sem ele, custo real e de tabela sao iguais
  const ipi = ipiEfetivo(dto.ipi);
  const realInformado =
    realCaixaInformado ??
    (realUnitarioInformado !== null ? realUnitarioInformado * quantidade : null);
  // So com custo real informado, o de tabela sai sem o IPI
  const caixa =
    caixaInformada ??
    (unitarioInformado !== null ? unitarioInformado * quantidade : null) ??
    (realInformado !== null ? realInformado / (1 + ipi / 100) : null);
  if (caixa === null) return null;

  const realCaixa =
    realInformado ??
    calcularCustoRealCaixa({ valorcustocaixa: caixa, quantidadecaixa: quantidade, ipi }) ??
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

/**
 * Colunas a derivar na edicao, a partir do DTO parcial e da linha atual do produto.
 * Nunca devolve uma coluna enviada pelo chamador; objeto vazio quando nao ha o que derivar.
 */
export function derivarCustosEdicao(
  dto: DadosCustoDto,
  atual: LinhaAtual,
): Record<string, number | null> {
  const caixaInformada = toNumber(dto.valorcustocaixa);
  const quantidadeInformada = toNumber(dto.quantidadecaixa);
  const unitarioInformado = toNumber(dto.valorcustounitario);
  const realCaixaInformado = toNumber(dto.custorealcaixa);
  const realUnitarioInformado = toNumber(dto.custorealunitario);
  const quantidade = quantidadeEfetiva(quantidadeInformada ?? atual.quantidadecaixa);
  // Os calculos abaixo usam o IPI novo quando ele foi enviado
  const linha = dto.ipi === undefined ? atual : { ...atual, ipi: ipiEfetivo(dto.ipi) };

  const baseCaixa =
    caixaInformada ??
    (unitarioInformado !== null
      ? unitarioInformado * quantidade
      : toNumber(atual.valorcustocaixa));
  const mudouTabela =
    caixaInformada !== null || quantidadeInformada !== null || unitarioInformado !== null;

  const derivados: Record<string, number | null> = {};
  let custoMudou = false;
  let custoUnitario: number | null = null;

  if (mudouTabela && baseCaixa !== null) {
    const realCaixa =
      realCaixaInformado ??
      (realUnitarioInformado !== null ? realUnitarioInformado * quantidade : null) ??
      calcularCustoRealCaixa({
        ...linha,
        valorcustocaixa: baseCaixa,
        quantidadecaixa: quantidade,
      }) ??
      baseCaixa;
    custoUnitario = realUnitarioInformado ?? realCaixa / quantidade;
    custoMudou = true;

    if (caixaInformada === null && unitarioInformado !== null) {
      derivados.valorcustocaixa = paraColuna(baseCaixa, CASAS_CUSTO);
    }
    derivados.valorcustounitario = paraColuna(baseCaixa / quantidade, CASAS_CUSTO);
    derivados.custorealcaixa = paraColuna(realCaixa, CASAS_CUSTO);
    derivados.custorealunitario = paraColuna(custoUnitario, CASAS_CUSTO);
  } else if (realCaixaInformado !== null) {
    custoUnitario = realUnitarioInformado ?? realCaixaInformado / quantidade;
    custoMudou = true;
    derivados.custorealunitario = paraColuna(custoUnitario, CASAS_CUSTO);
  } else if (realUnitarioInformado !== null) {
    custoUnitario = realUnitarioInformado;
    custoMudou = true;
    derivados.custorealcaixa = paraColuna(realUnitarioInformado * quantidade, CASAS_CUSTO);
  } else if (dto.ipi !== undefined && (toNumber(atual.valorcustocaixa) ?? 0) > 0) {
    // So o IPI: o custo de tabela fica, mudam os custos reais
    const realCaixa = calcularCustoRealCaixa({ ...linha, quantidadecaixa: quantidade })!;
    custoUnitario = realCaixa / quantidade;
    custoMudou = true;
    derivados.custorealcaixa = paraColuna(realCaixa, CASAS_CUSTO);
    derivados.custorealunitario = paraColuna(custoUnitario, CASAS_CUSTO);
  } else {
    custoUnitario = custoUnitarioAtual(atual);
  }

  for (const nivel of NIVEIS_PRECO) {
    const precoEnviado = dto[`valorvenda${nivel}`];
    if (precoEnviado !== undefined) {
      atribuirMargens(derivados, nivel, precoEnviado, custoUnitario);
    } else if (custoMudou) {
      const precoAtual = toNumber(atual[`valorvenda${nivel}`]);
      if (precoAtual !== null && precoAtual > 0) {
        atribuirMargens(derivados, nivel, precoAtual, custoUnitario);
      }
    }
  }

  // Colunas enviadas pelo chamador prevalecem (inclui margemvenda1 explicita)
  for (const coluna of Object.keys(derivados)) {
    if (dto[coluna as keyof DadosCustoDto] !== undefined) delete derivados[coluna];
  }

  return derivados;
}
