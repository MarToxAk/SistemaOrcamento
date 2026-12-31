import {
  arredondar,
  calcularCustoRealCaixa,
  calcularMargens,
  derivarCustosCriacao,
  derivarCustosEdicao,
} from "./athos-produto-custo.util";

describe("athos-produto-custo.util", () => {
  describe("arredondar", () => {
    it("arredonda a metade para longe do zero apesar da representacao binaria", () => {
      expect(arredondar(1.005, 2)).toBe(1.01);
      expect(arredondar(-1.005, 2)).toBe(-1.01);
    });
  });

  describe("calcularCustoRealCaixa", () => {
    it("soma os impostos percentuais sobre a caixa e o ST por unidade", () => {
      expect(
        calcularCustoRealCaixa({
          valorcustocaixa: 100,
          quantidadecaixa: 10,
          imposto: 5,
          ipi: 10,
          frete: 3,
          outroimposto: 2,
          valorst: 0.5,
        }),
      ).toBe(125);
    });

    it("aceita os valores numeric como string, como o pg retorna", () => {
      expect(
        calcularCustoRealCaixa({
          valorcustocaixa: "100.000",
          quantidadecaixa: "10.000",
          imposto: "5.00",
          ipi: "10.00",
          frete: "3.00",
          outroimposto: "2.00",
          valorst: "0.5000",
        }),
      ).toBe(125);
    });

    it("trata impostos nulos como 0 e quantidade nula ou 0 como 1", () => {
      const semImpostos = { valorcustocaixa: 100, imposto: null, ipi: null, frete: null, outroimposto: null };
      expect(calcularCustoRealCaixa({ ...semImpostos, quantidadecaixa: null, valorst: 2 })).toBe(102);
      expect(calcularCustoRealCaixa({ ...semImpostos, quantidadecaixa: 0, valorst: 2 })).toBe(102);
    });

    it("retorna null sem custo de caixa", () => {
      expect(calcularCustoRealCaixa({ quantidadecaixa: 10, valorst: 1 })).toBeNull();
      expect(calcularCustoRealCaixa({ valorcustocaixa: null })).toBeNull();
    });
  });

  describe("calcularMargens", () => {
    it.each([
      [70.2, 350, 0.78],
      [21.06, 35, 0.26],
      [22.62, 45, 0.31],
      [78, 400, 0.8],
      [22, 41.03, 0.29],
      [27, 73.08, 0.42],
    ])("captura real do Athos: custo 15.6, preco %p", (preco, margemvenda, margemliquida) => {
      expect(calcularMargens(preco, 15.6)).toEqual({ margemvenda, margemliquida });
    });

    it("retorna null sem preco positivo ou sem custo", () => {
      const nulas = { margemvenda: null, margemliquida: null };
      expect(calcularMargens(0, 15.6)).toEqual(nulas);
      expect(calcularMargens(null, 15.6)).toEqual(nulas);
      expect(calcularMargens(10, null)).toEqual(nulas);
    });

    it("nunca devolve margem infinita ou fora do alcance da coluna", () => {
      expect(calcularMargens(10, 0)).toEqual({ margemvenda: null, margemliquida: 1 });
      expect(calcularMargens(500, 0.01)).toEqual({ margemvenda: null, margemliquida: 1 });
    });
  });

  describe("derivarCustosCriacao", () => {
    it("retorna null quando nenhum custo e informado (quantidade nao e custo)", () => {
      expect(derivarCustosCriacao({ quantidadecaixa: 5, valorvenda1: 10 })).toBeNull();
    });

    it("grava null em vez de um valor fora do alcance da coluna", () => {
      const derivados = derivarCustosCriacao({ custorealunitario: 900000, quantidadecaixa: 2 });

      expect(derivados).toEqual({
        valorcustocaixa: null,
        valorcustounitario: 900000,
        custorealcaixa: null,
      });
    });
  });

  describe("derivarCustosEdicao", () => {
    // Strings como o pg retorna
    const base = {
      valorcustocaixa: "78.000",
      quantidadecaixa: "5.000",
      valorcustounitario: "15.600",
      custorealcaixa: "78.000",
      custorealunitario: "15.600",
      imposto: null,
      ipi: "0.00",
      frete: null,
      outroimposto: null,
      valorst: null,
      valorvenda1: "70.200",
      valorvenda2: "21.060",
      valorvenda3: "22.620",
      valorvenda4: null,
      valorvenda5: "0.000",
      valorvenda6: null,
    };
    const comImpostos = {
      ...base,
      quantidadecaixa: "10.000",
      valorcustocaixa: "100.000",
      imposto: "5.00",
      ipi: "10.00",
      frete: "3.00",
      outroimposto: "2.00",
      valorst: "0.5000",
    };
    const margensCaixa100 = {
      margemvenda1: 251,
      margemliquidavenda1: 0.72,
      margemvenda2: 5.3,
      margemliquidavenda2: 0.05,
      margemvenda3: 13.1,
      margemliquidavenda3: 0.12,
    };

    it("so o preco: recalcula apenas as margens daquele nivel", () => {
      expect(derivarCustosEdicao({ valorvenda1: 78 }, base)).toEqual({
        margemvenda1: 400,
        margemliquidavenda1: 0.8,
      });
    });

    it("custo da caixa: deriva os custos e as margens dos niveis com preco", () => {
      expect(derivarCustosEdicao({ valorcustocaixa: 100 }, base)).toEqual({
        valorcustounitario: 20,
        custorealcaixa: 100,
        custorealunitario: 20,
        ...margensCaixa100,
      });
    });

    it("quantidade por caixa: recalcula os unitarios sem reescrever a caixa", () => {
      expect(derivarCustosEdicao({ quantidadecaixa: 6 }, base)).toEqual({
        valorcustounitario: 13,
        custorealcaixa: 78,
        custorealunitario: 13,
        margemvenda1: 440,
        margemliquidavenda1: 0.81,
        margemvenda2: 62,
        margemliquidavenda2: 0.38,
        margemvenda3: 74,
        margemliquidavenda3: 0.43,
      });
    });

    it("custo unitario de tabela: deriva a caixa e os custos reais", () => {
      const derivados = derivarCustosEdicao({ valorcustounitario: 10 }, base);

      expect(derivados).toMatchObject({
        valorcustocaixa: 50,
        custorealcaixa: 50,
        custorealunitario: 10,
        margemvenda1: 602,
        margemliquidavenda1: 0.86,
      });
      expect(derivados).not.toHaveProperty("valorcustounitario");
    });

    it("so o custo real unitario: deriva o custo real da caixa e nao toca os de tabela", () => {
      expect(derivarCustosEdicao({ custorealunitario: 20 }, base)).toEqual({
        custorealcaixa: 100,
        ...margensCaixa100,
      });
    });

    it("margemvenda1 explicita prevalece", () => {
      const derivados = derivarCustosEdicao({ valorcustocaixa: 100, margemvenda1: 99 }, base);

      expect(derivados).not.toHaveProperty("margemvenda1");
      expect(derivados.margemliquidavenda1).toBe(0.72);
    });

    it("preco zerado anula as margens do nivel", () => {
      expect(derivarCustosEdicao({ valorvenda2: 0 }, base)).toEqual({
        margemvenda2: null,
        margemliquidavenda2: null,
      });
    });

    it("usa impostos e ST da linha no custo real", () => {
      expect(derivarCustosEdicao({ valorvenda1: 25 }, comImpostos)).toEqual({
        margemvenda1: 100,
        margemliquidavenda1: 0.5,
      });
      expect(derivarCustosEdicao({ valorcustocaixa: 100 }, comImpostos)).toMatchObject({
        custorealcaixa: 125,
        custorealunitario: 12.5,
        valorcustounitario: 10,
      });
    });

    it("linha com custo real 0.01 errado: margem vem do custo da caixa", () => {
      const ruim = {
        ...base,
        valorcustocaixa: "10.000",
        quantidadecaixa: "1.000",
        custorealunitario: "0.010",
      };

      expect(derivarCustosEdicao({ valorvenda1: 20 }, ruim)).toEqual({
        margemvenda1: 100,
        margemliquidavenda1: 0.5,
      });
    });

    it("linha sem nenhum custo: margens nulas, e quantidade nao deriva nada", () => {
      const semCusto = { quantidadecaixa: "1.000" };

      expect(derivarCustosEdicao({ valorvenda1: 9.9 }, semCusto)).toEqual({
        margemvenda1: null,
        margemliquidavenda1: null,
      });
      expect(derivarCustosEdicao({ quantidadecaixa: 2 }, semCusto)).toEqual({});
    });

    it("edicao sem preco nem custo nao deriva nada", () => {
      expect(derivarCustosEdicao({ ncm: "48025590" } as object, base)).toEqual({});
      expect(derivarCustosEdicao({ margemvenda1: 30 }, base)).toEqual({});
    });
  });
});

describe("ipi no custo (261231-iuu)", () => {
  const criacao = { quantidadecaixa: 10 };

  describe("derivarCustosCriacao", () => {
    it("custo de tabela da caixa: o custo real inclui o ipi", () => {
      expect(derivarCustosCriacao({ valorcustocaixa: 100, ipi: 10, valorvenda1: 220 })).toEqual({
        valorcustounitario: 100,
        custorealcaixa: 110,
        custorealunitario: 110,
        margemvenda1: 100,
        margemliquidavenda1: 0.5,
      });
    });

    it("custo de tabela unitario: caixa de tabela e custo real com ipi", () => {
      expect(derivarCustosCriacao({ ...criacao, valorcustounitario: 10, ipi: 10 })).toEqual({
        valorcustocaixa: 100,
        custorealcaixa: 110,
        custorealunitario: 11,
      });
    });

    it.each([
      ["custo real da caixa", { custorealcaixa: 110 }, { custorealunitario: 11 }],
      ["custo real unitario", { custorealunitario: 11 }, { custorealcaixa: 110 }],
    ])("so o %s: o custo de tabela sai sem o ipi", (_nome, enviado, outroReal) => {
      expect(derivarCustosCriacao({ ...criacao, ...enviado, ipi: 10 })).toEqual({
        valorcustocaixa: 100,
        valorcustounitario: 10,
        ...outroReal,
      });
    });

    it("custo real explicito prevalece sobre o ipi", () => {
      expect(derivarCustosCriacao({ valorcustocaixa: 100, custorealcaixa: 130, ipi: 10 })).toEqual({
        valorcustounitario: 100,
        custorealunitario: 130,
      });
    });

    it("ipi tem 2 casas como a coluna e null conta como 0", () => {
      expect(derivarCustosCriacao({ valorcustocaixa: 1000, ipi: 10.004 })).toMatchObject({
        custorealcaixa: 1100,
      });
      for (const ipi of [null, undefined, 0]) {
        expect(derivarCustosCriacao({ valorcustocaixa: 100, ipi })).toMatchObject({
          custorealcaixa: 100,
          custorealunitario: 100,
        });
        expect(derivarCustosCriacao({ custorealcaixa: 100, ipi })).toMatchObject({
          valorcustocaixa: 100,
        });
      }
    });

    it("so o ipi nao e custo", () => {
      expect(derivarCustosCriacao({ ipi: 10 })).toBeNull();
    });
  });

  describe("derivarCustosEdicao", () => {
    const semIpi = {
      valorcustocaixa: "100.000",
      quantidadecaixa: "10.000",
      custorealcaixa: "100.000",
      custorealunitario: "10.000",
      ipi: "0.00",
      valorvenda1: "22.000",
    };
    const comIpi = { ...semIpi, ipi: "10.00", custorealcaixa: "110.000", custorealunitario: "11.000" };
    const margens = { margemvenda1: 100, margemliquidavenda1: 0.5 };

    it("so o ipi: custos reais e margens seguem a caixa gravada, sem escrever o custo de tabela", () => {
      expect(derivarCustosEdicao({ ipi: 10 }, semIpi)).toEqual({
        custorealcaixa: 110,
        custorealunitario: 11,
        ...margens,
      });
    });

    it("ipi null conta como 0", () => {
      expect(derivarCustosEdicao({ ipi: null }, comIpi)).toEqual({
        custorealcaixa: 100,
        custorealunitario: 10,
        margemvenda1: 120,
        margemliquidavenda1: 0.55,
      });
    });

    it("reenviar o ipi gravado recalcula o custo real", () => {
      const digitado = { ...comIpi, custorealcaixa: "150.000", custorealunitario: "15.000" };

      expect(derivarCustosEdicao({ ipi: 10 }, digitado)).toMatchObject({ custorealcaixa: 110 });
    });

    it("custo real enviado prevalece", () => {
      expect(derivarCustosEdicao({ ipi: 10, custorealcaixa: 130 }, semIpi)).toMatchObject({
        custorealunitario: 13,
      });
      expect(derivarCustosEdicao({ ipi: 10, custorealcaixa: 130 }, semIpi)).not.toHaveProperty(
        "custorealcaixa",
      );
      expect(derivarCustosEdicao({ ipi: 10, custorealunitario: 13 }, semIpi)).toMatchObject({
        custorealcaixa: 130,
      });
    });

    it("com custo de tabela enviado o calculo usa o ipi novo", () => {
      expect(derivarCustosEdicao({ ipi: 10, valorcustocaixa: 200 }, semIpi)).toMatchObject({
        valorcustounitario: 20,
        custorealcaixa: 220,
        custorealunitario: 22,
      });
    });

    it.each([null, "0.000"])("caixa gravada %s: o ipi nao mexe em custo", (valorcustocaixa) => {
      expect(derivarCustosEdicao({ ipi: 10 }, { ...semIpi, valorcustocaixa })).toEqual({});
    });
  });
});
