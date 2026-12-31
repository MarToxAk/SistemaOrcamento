import {
  arredondar,
  calcularCustoRealCaixa,
  calcularMargens,
  derivarCustosCriacao,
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
});
