import {
  centavosParaDecimal,
  chavePreco,
  formatarCentavosBRL,
  formatarPrecoBRL,
  paraEscala,
  precoCanonico,
  somarCentavos,
  totalLinhaCentavos,
} from "./cotacao-dinheiro.util";

describe("cotacao-dinheiro.util (plano 61-10)", () => {
  describe("paraEscala", () => {
    it.each([
      ["12.5", 4, 125000n],
      ["12.5000", 4, 125000n],
      ["3", 3, 3000n],
      ["0", 4, 0n],
      ["0.0001", 4, 1n],
      ["007.5", 3, 7500n],
    ])("paraEscala(%s, %i) = %s", (texto, casas, esperado) => {
      expect(paraEscala(texto, casas)).toBe(esperado);
    });

    it.each(["", " ", "1.23456", "-1", "+1", "abc", "1,5", "1e3", ".5", "5.", "1 000", "1.2.3"])(
      "texto %j lanca RangeError",
      (texto) => {
        expect(() => paraEscala(texto, 4)).toThrow(RangeError);
      },
    );

    it("mais casas que a escala lanca RangeError", () => {
      expect(() => paraEscala("1.2345", 3)).toThrow(RangeError);
      expect(() => paraEscala("1.234", 3)).not.toThrow();
    });

    it("entrada que nao e texto lanca RangeError", () => {
      expect(() => paraEscala(12 as unknown as string, 4)).toThrow(RangeError);
      expect(() => paraEscala(null as unknown as string, 4)).toThrow(RangeError);
    });
  });

  describe("totalLinhaCentavos", () => {
    it.each([
      ["12.5000", "3.000", 3750n],
      ["0.3333", "3.000", 100n],
      ["0.1250", "1.000", 13n],
      ["0.0049", "1.000", 0n],
      ["0.0050", "1.000", 1n],
      ["0.0000", "5.000", 0n],
      ["2.50", "0.500", 125n],
      ["1.99", "1", 199n],
    ])("%s x %s = %s centavos", (preco, quantidade, esperado) => {
      expect(totalLinhaCentavos(preco, quantidade)).toBe(esperado);
    });

    it("nao estoura nos maiores valores do banco e devolve o inteiro exato", () => {
      const preco = 999999999999n; // 99999999.9999 em escala 4 (12 digitos)
      const quantidade = 999999999999n; // 999999999.999 em escala 3
      const produto = preco * quantidade; // escala 7
      const esperado = (produto + 50000n) / 100000n;
      expect(totalLinhaCentavos("99999999.9999", "999999999.999")).toBe(esperado);
      expect(esperado > BigInt(Number.MAX_SAFE_INTEGER)).toBe(true);
    });

    it("preco ou quantidade malformados lancam RangeError", () => {
      expect(() => totalLinhaCentavos("abc", "1")).toThrow(RangeError);
      expect(() => totalLinhaCentavos("1", "1.2345")).toThrow(RangeError);
    });

    it("12 pares de preco e quantidade batem com uma conta independente de inteiros", () => {
      const pares: Array<[string, string]> = [
        ["7.3412", "13.457"],
        ["0.0871", "250.000"],
        ["123.4567", "0.001"],
        ["19.9900", "7.250"],
        ["0.4999", "1.000"],
        ["0.5001", "1.000"],
        ["1234.5678", "12.345"],
        ["3.1415", "2.718"],
        ["0.0333", "30.000"],
        ["88.8800", "0.125"],
        ["5.5555", "5.555"],
        ["0.0001", "999999.999"],
      ];
      // Conta independente: tira o ponto, soma as casas e arredonda meio para cima com a regra 2*N + D / 2*D.
      const independente = (preco: string, quantidade: string): bigint => {
        const casasP = preco.includes(".") ? preco.split(".")[1].length : 0;
        const casasQ = quantidade.includes(".") ? quantidade.split(".")[1].length : 0;
        const p = BigInt(preco.replace(".", ""));
        const q = BigInt(quantidade.replace(".", ""));
        const denominador = 10n ** BigInt(casasP + casasQ); // produto = p*q / denominador (em reais)
        const numeradorCentavos = p * q * 100n;
        return (2n * numeradorCentavos + denominador) / (2n * denominador);
      };
      expect(pares).toHaveLength(12);
      for (const [preco, quantidade] of pares) {
        expect(totalLinhaCentavos(preco, quantidade)).toBe(independente(preco, quantidade));
      }
    });
  });

  describe("somarCentavos e centavosParaDecimal", () => {
    it("somarCentavos([]) e 0n e soma sem perda", () => {
      expect(somarCentavos([])).toBe(0n);
      expect(somarCentavos([100n, 13n, 0n, 3750n])).toBe(3863n);
    });

    it.each([
      [3750n, "37.50"],
      [5n, "0.05"],
      [0n, "0.00"],
      [123456789n, "1234567.89"],
      [100n, "1.00"],
      [99n, "0.99"],
      [-250n, "-2.50"],
    ])("centavosParaDecimal(%s) = %s", (centavos, esperado) => {
      expect(centavosParaDecimal(centavos)).toBe(esperado);
    });
  });

  describe("formatacao pt-BR", () => {
    it.each([
      [123456n, "R$ 1.234,56"],
      [0n, "R$ 0,00"],
      [5n, "R$ 0,05"],
      [100000000n, "R$ 1.000.000,00"],
      [99999n, "R$ 999,99"],
    ])("formatarCentavosBRL(%s) = %s", (centavos, esperado) => {
      expect(formatarCentavosBRL(centavos)).toBe(esperado);
    });

    it.each([
      ["12.5000", "R$ 12,50"],
      ["0.3333", "R$ 0,3333"],
      ["12.3400", "R$ 12,34"],
      ["12.3", "R$ 12,30"],
      ["1234.5000", "R$ 1.234,50"],
      ["0.1250", "R$ 0,125"],
      ["7", "R$ 7,00"],
    ])("formatarPrecoBRL(%s) = %s", (texto, esperado) => {
      expect(formatarPrecoBRL(texto)).toBe(esperado);
    });

    it("formatarPrecoBRL com texto malformado lanca RangeError", () => {
      expect(() => formatarPrecoBRL("12,50")).toThrow(RangeError);
      expect(() => formatarPrecoBRL("1.23456")).toThrow(RangeError);
    });

    it.each([
      ["12.5000", "12.50"],
      ["0.3333", "0.3333"],
      ["3", "3.00"],
      ["0.1250", "0.125"],
    ])("precoCanonico(%s) = %s", (texto, esperado) => {
      expect(precoCanonico(texto)).toBe(esperado);
    });
  });
  describe("chavePreco (comparacao exata, sem ponto flutuante)", () => {
    it("12.5, 12.50 e 12.5000 dao a mesma chave; 12.5001 e 12.4999 sao diferentes", () => {
      expect(chavePreco("12.5")).toBe(chavePreco("12.5000"));
      expect(chavePreco(12.5)).toBe(chavePreco("12.50"));
      expect(chavePreco({ toString: () => "12.5000" })).toBe(chavePreco("12.5"));
      expect(chavePreco("12.5001")).not.toBe(chavePreco("12.5"));
      expect(chavePreco("12.4999")).not.toBe(chavePreco("12.5"));
    });

    it("valor grande e centavo exato nao sofrem erro de float", () => {
      expect(chavePreco("0.1")).not.toBe(chavePreco("0.1000000001"));
      expect(chavePreco("12345678.9012")).toBe("123456789012");
    });

    it("texto que nao e decimal com ate 4 casas compara como texto e nunca lanca", () => {
      expect(chavePreco("abc")).toBe("texto:abc");
      expect(chavePreco("1.23456")).toBe("texto:1.23456");
      expect(chavePreco("1e-7")).toBe("texto:1e-7");
    });
  });
});
