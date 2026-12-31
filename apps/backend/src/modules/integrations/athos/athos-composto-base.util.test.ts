import {
  BaseSoma,
  caixaParaNovaQuantidade,
  detectarBase,
  LinhaComposicao,
  LinhaProdutoComposto,
  planejarRecalculo,
} from "./athos-composto-custo.util";

const produto = (
  idproduto: number,
  caixa: number,
  quantidade = 1,
  extra: Partial<LinhaProdutoComposto> = {},
): LinhaProdutoComposto => ({
  idproduto,
  valorcustocaixa: caixa.toFixed(3),
  quantidadecaixa: quantidade.toFixed(3),
  valorcustounitario: (caixa / quantidade).toFixed(3),
  custorealcaixa: caixa.toFixed(3),
  custorealunitario: (caixa / quantidade).toFixed(3),
  ...extra,
});
const linha = (master: number, detail: number, quantidade: number): LinhaComposicao => ({
  idprodutocomposto: master * 100000 + detail,
  idprodutomaster: master,
  idprodutodetail: detail,
  quantidade: quantidade.toFixed(3),
});
const planejar = (
  origem: number,
  custoNovo: number,
  produtos: LinhaProdutoComposto[],
  composicao: LinhaComposicao[],
  opcoes: { confirmados?: number[]; bases?: [number, BaseSoma][] } = {},
) => {
  const mapa = new Map(produtos.map((p) => [p.idproduto, p]));
  return planejarRecalculo({
    idprodutoOrigem: origem,
    avaliarOrigem: false,
    composicaoAntes: composicao,
    composicaoDepois: composicao,
    produtos: mapa,
    custoOrigemAnterior: Number(mapa.get(origem)!.custorealunitario),
    custoOrigemNovo: custoNovo,
    confirmados: new Set(opcoes.confirmados ?? []),
    bases: new Map(opcoes.bases ?? []),
  });
};

describe("base da soma dos componentes (quantidadecaixa > 1)", () => {
  // 90011: 4 panfletos por folha; a soma 1.480 e o custo da folha
  const panfleto = [produto(90018, 0.22), produto(90016, 0.6), produto(90011, 1.48, 4, { valorvenda1: "1.600" })];
  const composicaoPanfleto = [linha(90011, 90018, 4), linha(90011, 90016, 1)];
  // 90012: pacote de 100 folhas; a soma 31.200 e o custo de um pacote
  const pacote = [produto(90014, 0.312), produto(90012, 93.6, 3, { valorvenda1: "75.500" })];
  const composicaoPacote = [linha(90012, 90014, 100)];

  it("base caixa: a soma vira o custo da caixa, sem multiplicar", () => {
    const { entradas, escritas } = planejar(90018, 0.25, panfleto, composicaoPanfleto);
    expect(entradas[0]).toMatchObject({ status: "atualizar", base: "caixa", custoNovo: 1.6 });
    expect(escritas[0].colunas).toMatchObject({
      valorcustocaixa: 1.6,
      valorcustounitario: 0.4,
      custorealunitario: 0.4,
      margemvenda1: 300,
    });
    expect(Object.keys(escritas[0].colunas).some((c) => c.startsWith("valorvenda"))).toBe(false);
  });

  it("base unidade: a soma e multiplicada pela quantidade", () => {
    const { entradas, escritas } = planejar(90014, 0.33, pacote, composicaoPacote);
    expect(entradas[0]).toMatchObject({ status: "atualizar", base: "unidade", custoNovo: 99 });
    expect(escritas[0].colunas).toMatchObject({ valorcustounitario: 33, custorealunitario: 33 });
  });

  it("base desconhecida: mostra os dois valores e nao grava, nem confirmado", () => {
    // 90013: gravado 33.400 por pacote, soma 32.400
    const produtos = [produto(90015, 0.324), produto(90013, 167, 5)];
    const composicao = [linha(90013, 90015, 100)];
    const semBase = planejar(90015, 0.34, produtos, composicao, { confirmados: [90013] });
    expect(semBase.escritas).toEqual([]);
    expect(semBase.entradas[0]).toMatchObject({
      status: "divergente",
      divergente: true,
      base: null,
      custoNovo: null,
      custoNovoPorBase: { unidade: 170, caixa: 34 },
    });

    const comBase = planejar(90015, 0.34, produtos, composicao, {
      confirmados: [90013],
      bases: [[90013, "unidade"]],
    });
    expect(comBase.escritas[0].colunas).toMatchObject({ valorcustocaixa: 170, custorealunitario: 34 });
  });

  it("base informada sem confirmacao nao grava um divergente", () => {
    const plano = planejar(90015, 0.34, [produto(90015, 0.324), produto(90013, 167, 5)], [linha(90013, 90015, 100)], {
      bases: [[90013, "unidade"]],
    });
    expect(plano.entradas[0]).toMatchObject({ status: "divergente", custoNovo: 170 });
    expect(plano.escritas).toEqual([]);
  });

  it("base informada sem confirmacao nao troca a base deduzida de um consistente", () => {
    const { entradas, escritas } = planejar(90018, 0.25, panfleto, composicaoPanfleto, {
      bases: [[90011, "unidade"]],
    });
    expect(entradas[0]).toMatchObject({ base: "caixa", custoNovo: 1.6 });
    expect(escritas[0].colunas).toMatchObject({ valorcustocaixa: 1.6 });
  });

  it("linha incoerente (caixa igual ao unitario com quantidade 5) nao deduz base", () => {
    const linhaIncoerente = produto(90017, 12.7, 5, { valorcustounitario: "12.700", custorealunitario: "12.700" });
    expect(detectarBase(linhaIncoerente, 12.7)).toBeNull();
  });

  it("propaga o custo unitario da base caixa para o composto de cima", () => {
    const produtos = [...panfleto, produto(900, 0.74)];
    const { escritas } = planejar(90018, 0.25, produtos, [...composicaoPanfleto, linha(900, 90011, 2)]);
    expect(escritas.map((e) => [e.idproduto, e.colunas.valorcustocaixa])).toEqual([[90011, 1.6], [900, 0.8]]);
  });

  it("mudar so a quantidade: base caixa mantem a caixa, base unidade reescala", () => {
    const de = (lista: LinhaProdutoComposto[]) => new Map(lista.map((p) => [p.idproduto, p]));
    expect(
      caixaParaNovaQuantidade({ idproduto: 90011, quantidadeNova: 8, composicao: composicaoPanfleto, produtos: de(panfleto) }),
    ).toBeNull();
    expect(
      caixaParaNovaQuantidade({ idproduto: 90012, quantidadeNova: 6, composicao: composicaoPacote, produtos: de(pacote) }),
    ).toBe(187.2);
  });
});