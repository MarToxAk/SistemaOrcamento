import { calcularOrcamento } from "../integrations/athos/athos-orcamento-calc.util";
import {
  CalcPropostaError,
  MAX_LINHAS_PROPOSTA,
  ajustarPrecoMilli,
  calcularItemProposta,
  calcularLinhasProposta,
  calcularLinhasPropostaTolerante,
  calcularMargem,
  parseMargemMilli,
  parsePercentualMilli,
  parsePrecoDigitadoMilli,
  resolverPrecoUnitarioMilli,
} from "./propostas-calc.util";

function codigoDe(fn: () => unknown): { codigo?: string; indice?: number } {
  try {
    fn();
  } catch (err) {
    if (err instanceof CalcPropostaError) return { codigo: err.codigo, indice: err.indice };
    throw err;
  }
  return {};
}

describe("propostas-calc.util", () => {
  describe("ajustarPrecoMilli (D-02, 3 casas desde 2026-12-11)", () => {
    it("aplica percentual com ceil exato no milesimo", () => {
      expect(ajustarPrecoMilli(3500n, 10000n)).toBe(3850n);
      expect(ajustarPrecoMilli(2900n, 15000n)).toBe(3335n);
      expect(ajustarPrecoMilli(1100n, 10000n)).toBe(1210n);
      expect(ajustarPrecoMilli(4100n, 20000n)).toBe(4920n);
      expect(ajustarPrecoMilli(7700n, 30000n)).toBe(10010n);
    });

    it("0% mantem o preco com 3 casas (nao arredonda para o centavo)", () => {
      expect(ajustarPrecoMilli(3456n, 0n)).toBe(3456n);
    });

    it("sub-milesimo sobe para o proximo milesimo, tambem com percentual negativo", () => {
      expect(ajustarPrecoMilli(3456n, 10000n)).toBe(3802n); // 3,8016
      expect(ajustarPrecoMilli(3300n, -10000n)).toBe(2970n);
      expect(ajustarPrecoMilli(3355n, -10000n)).toBe(3020n); // 3,0195
    });

    it("recusa percentual menor ou igual a -100%", () => {
      expect(codigoDe(() => ajustarPrecoMilli(3500n, -100000n)).codigo).toBe("PERCENTUAL_INVALIDO");
      expect(codigoDe(() => ajustarPrecoMilli(3500n, -150000n)).codigo).toBe("PERCENTUAL_INVALIDO");
    });

    it("prova anti-float: 3,50 +10% e 3,850 (o float ingenuo daria 3,851)", () => {
      const ingenuo = 3.5 * 1.1 * 1000; // 3850.0000000000005
      expect(ingenuo).not.toBe(3850);
      expect(Math.ceil(ingenuo)).toBe(3851);
      expect(ajustarPrecoMilli(3500n, 10000n)).toBe(3850n);
    });
  });

  describe("parsePercentualMilli", () => {
    it("converte numero ou texto com ponto em milesimos de percentual", () => {
      expect(parsePercentualMilli("10")).toBe(10000n);
      expect(parsePercentualMilli(12.5)).toBe(12500n);
      expect(parsePercentualMilli("-10")).toBe(-10000n);
      expect(parsePercentualMilli("0")).toBe(0n);
      expect(parsePercentualMilli("1000")).toBe(1000000n);
      expect(parsePercentualMilli("-99.999")).toBe(-99999n);
    });

    it("recusa formato invalido, casas demais e fora do intervalo", () => {
      const ruins: Array<number | string> = [
        "10.5555",
        "abc",
        "",
        Number.NaN,
        "1e2",
        "1000.001",
        1001,
        "-100",
        -100,
        -150,
        Number.POSITIVE_INFINITY,
        "10,5",
      ];
      for (const ruim of ruins) {
        expect(codigoDe(() => parsePercentualMilli(ruim)).codigo).toBe("PERCENTUAL_INVALIDO");
      }
    });
  });

  describe("parseMargemMilli (D-31)", () => {
    it("aceita margem alta, zero e negativa maior que -100", () => {
      expect(parseMargemMilli(350)).toBe(350000n);
      expect(parseMargemMilli("350.000")).toBe(350000n);
      expect(parseMargemMilli("0")).toBe(0n);
      expect(parseMargemMilli("-50")).toBe(-50000n);
      expect(parseMargemMilli("-99.999")).toBe(-99999n);
      expect(parseMargemMilli(100000)).toBe(100000000n);
      expect(parseMargemMilli("100000")).toBe(100000000n);
    });

    it("recusa -100, acima do teto, 4 casas e texto", () => {
      const ruins: Array<number | string> = ["-100", -100, -150, "100000.001", "10.5555", "abc", "", "1e2", "10,5"];
      for (const ruim of ruins) {
        expect(codigoDe(() => parseMargemMilli(ruim)).codigo).toBe("PERCENTUAL_INVALIDO");
      }
    });

    it("o percentual comum continua limitado a 1000", () => {
      expect(codigoDe(() => parsePercentualMilli("1000.001")).codigo).toBe("PERCENTUAL_INVALIDO");
      expect(codigoDe(() => parsePercentualMilli(5000)).codigo).toBe("PERCENTUAL_INVALIDO");
    });
  });


  describe("parsePrecoDigitadoMilli", () => {
    it("converte para milesimos, com ate 3 casas", () => {
      expect(parsePrecoDigitadoMilli("2.90")).toBe(2900n);
      expect(parsePrecoDigitadoMilli(2.9)).toBe(2900n);
      expect(parsePrecoDigitadoMilli("2.905")).toBe(2905n);
      expect(parsePrecoDigitadoMilli(0.125)).toBe(125n);
    });

    it("recusa 4 casas, zero, negativo e texto invalido", () => {
      const ruins: Array<number | string> = ["2.9055", 0, "0.000", -1, "-2.00", "abc", "1e3", Number.NaN];
      for (const ruim of ruins) {
        expect(codigoDe(() => parsePrecoDigitadoMilli(ruim)).codigo).toBe("PRECO_INVALIDO");
      }
    });
  });

  describe("resolverPrecoUnitarioMilli (D-02, D-02a)", () => {
    it("sem ajuste devolve o preco base com as 3 casas", () => {
      expect(resolverPrecoUnitarioMilli({ precoBaseMilli: 3456n })).toBe(3456n);
      expect(resolverPrecoUnitarioMilli({ precoBaseMilli: 3500n, ajuste: null })).toBe(3500n);
      expect(resolverPrecoUnitarioMilli({ precoBaseMilli: 3500n, ajuste: undefined })).toBe(3500n);
    });

    it("ajuste PERCENTUAL aplica o ceil exato", () => {
      expect(resolverPrecoUnitarioMilli({ precoBaseMilli: 3500n, ajuste: { tipo: "PERCENTUAL", valor: 10 } })).toBe(3850n);
      expect(resolverPrecoUnitarioMilli({ precoBaseMilli: 3300n, ajuste: { tipo: "PERCENTUAL", valor: "-10" } })).toBe(
        2970n,
      );
    });

    it("ajuste VALOR SUBSTITUI o preco base (nao e acrescimo em R$) e aceita 3 casas", () => {
      expect(resolverPrecoUnitarioMilli({ precoBaseMilli: 2000n, ajuste: { tipo: "VALOR", valor: "2.90" } })).toBe(2900n);
      expect(resolverPrecoUnitarioMilli({ precoBaseMilli: 2000n, ajuste: { tipo: "VALOR", valor: "2.90" } })).not.toBe(
        4900n,
      );
      expect(resolverPrecoUnitarioMilli({ precoBaseMilli: 3500n, ajuste: { tipo: "VALOR", valor: "0.125" } })).toBe(125n);
    });

    it("recusa resultado menor ou igual a zero", () => {
      expect(codigoDe(() => resolverPrecoUnitarioMilli({ precoBaseMilli: 0n })).codigo).toBe("PRECO_INVALIDO");
      expect(
        codigoDe(() => resolverPrecoUnitarioMilli({ precoBaseMilli: 0n, ajuste: { tipo: "PERCENTUAL", valor: 10 } }))
          .codigo,
      ).toBe("PRECO_INVALIDO");
      expect(
        codigoDe(() => resolverPrecoUnitarioMilli({ precoBaseMilli: 3500n, ajuste: { tipo: "VALOR", valor: 0 } })).codigo,
      ).toBe("PRECO_INVALIDO");
    });

    it("propaga percentual invalido com codigo tipado", () => {
      expect(
        codigoDe(() => resolverPrecoUnitarioMilli({ precoBaseMilli: 3500n, ajuste: { tipo: "PERCENTUAL", valor: -100 } }))
          .codigo,
      ).toBe("PERCENTUAL_INVALIDO");
    });

    describe("ajuste MARGEM sobre o custo (D-31)", () => {
      const margem = (custoMilli: bigint | undefined, valor: number | string) =>
        resolverPrecoUnitarioMilli({ precoBaseMilli: 20000n, custoMilli, ajuste: { tipo: "MARGEM", valor } });

      it("caso da tela de produto do Athos: custo 15,60 a 350% = 70,20", () => {
        expect(margem(15600n, 350)).toBe(70200n);
      });

      it("o preco-base nao entra na conta da MARGEM", () => {
        expect(
          resolverPrecoUnitarioMilli({ precoBaseMilli: 1n, custoMilli: 15600n, ajuste: { tipo: "MARGEM", valor: 350 } }),
        ).toBe(70200n);
      });

      it("ceil unico no milesimo", () => {
        expect(margem(1234n, 10)).toBe(1358n); // 1,3574
        expect(margem(1234n, 0)).toBe(1234n);
        expect(margem(1500n, 0)).toBe(1500n);
      });

      it("anti-float: 3,50 a 10% = 3,850", () => {
        expect(margem(3500n, 10)).toBe(3850n);
      });

      it("margem negativa vale se o resultado for maior que zero", () => {
        expect(margem(15600n, -50)).toBe(7800n);
        expect(margem(15600n, -10)).toBe(14040n);
        expect(margem(10n, "-99.999")).toBe(1n);
      });

      it("recusa -100 e acima de 100000 por cento", () => {
        expect(codigoDe(() => margem(15600n, -100)).codigo).toBe("PERCENTUAL_INVALIDO");
        expect(codigoDe(() => margem(15600n, "100000.001")).codigo).toBe("PERCENTUAL_INVALIDO");
      });

      it("sem custo (ausente ou zero) lanca CUSTO_INDISPONIVEL com mensagem legivel", () => {
        expect(codigoDe(() => margem(undefined, 10)).codigo).toBe("CUSTO_INDISPONIVEL");
        expect(codigoDe(() => margem(0n, 10)).codigo).toBe("CUSTO_INDISPONIVEL");
        let mensagem = "";
        try {
          margem(0n, 10);
        } catch (err) {
          mensagem = (err as Error).message;
        }
        expect(mensagem).toMatch(/custo/i);
      });

      it("PERCENTUAL e VALOR seguem iguais com custo informado", () => {
        expect(
          resolverPrecoUnitarioMilli({ precoBaseMilli: 3500n, custoMilli: 1000n, ajuste: { tipo: "PERCENTUAL", valor: 10 } }),
        ).toBe(3850n);
        expect(
          resolverPrecoUnitarioMilli({ precoBaseMilli: 3500n, custoMilli: 1000n, ajuste: { tipo: "VALOR", valor: "2.90" } }),
        ).toBe(2900n);
      });
    });
  });

  describe("calcularLinhasProposta (D-03)", () => {
    it("preco final vira valorItem, sem desconto de linha nem de total", () => {
      const r = calcularLinhasProposta([{ qMilli: 2000n, precoMilli: 2900n }]);
      expect(r.linhas[0]).toEqual({ valorItemMilli: 2900n, totalC: 580n, descontoC: 0n, finalC: 580n });
      expect(r.brutoC).toBe(580n);
      expect(r.descontoC).toBe(0n);
      expect(r.liquidoC).toBe(580n);
      expect(r.percentualMilli).toBe(0n);
    });

    it("contraste com a Fase 44: preco abaixo do cadastro vira desconto em calcularOrcamento, mas nao aqui", () => {
      const fase44 = calcularOrcamento([{ qMilli: 2000n, precoMilli: 3300n, valorUnitarioMilli: 2900n }], 0n, 100000n);
      expect(fase44.descontoC > 0n).toBe(true);
      expect(fase44.linhas[0].valorItemMilli).toBe(3300n);

      const proposta = calcularLinhasProposta([{ qMilli: 2000n, precoMilli: 2900n }]);
      expect(proposta.linhas[0].descontoC).toBe(0n);
      expect(proposta.descontoC).toBe(0n);
      expect(proposta.linhas[0].valorItemMilli).toBe(2900n);
    });

    it("quantidade fracionada arredonda half-up por linha e o total soma as linhas ja arredondadas", () => {
      const r = calcularLinhasProposta([
        { qMilli: 1500n, precoMilli: 3850n },
        { qMilli: 1000n, precoMilli: 1000n },
      ]);
      expect(r.linhas[0].totalC).toBe(578n);
      expect(r.brutoC).toBe(678n);
      expect(r.liquidoC).toBe(678n);
    });

    it("recusa linha maior ou igual a 1.000.000,00 com o indice do item", () => {
      const r = codigoDe(() =>
        calcularLinhasProposta([
          { qMilli: 1000n, precoMilli: 1000n },
          { qMilli: 1_000_000n, precoMilli: 1000000n },
        ]),
      );
      expect(r).toEqual({ codigo: "VALOR_FORA_DO_LIMITE", indice: 1 });
    });

    it("recusa quantidade fora de 0,001 a 10.000,000", () => {
      expect(codigoDe(() => calcularLinhasProposta([{ qMilli: 0n, precoMilli: 1000n }]))).toEqual({
        codigo: "QUANTIDADE_INVALIDA",
        indice: 0,
      });
      expect(codigoDe(() => calcularLinhasProposta([{ qMilli: 10_000_001n, precoMilli: 1000n }]))).toEqual({
        codigo: "QUANTIDADE_INVALIDA",
        indice: 0,
      });
      expect(() => calcularLinhasProposta([{ qMilli: 10_000_000n, precoMilli: 10n }])).not.toThrow();
    });

    it("recusa preco menor ou igual a zero", () => {
      expect(codigoDe(() => calcularLinhasProposta([{ qMilli: 1000n, precoMilli: 0n }]))).toEqual({
        codigo: "PRECO_INVALIDO",
        indice: 0,
      });
    });

    it("recusa lista vazia e mais de MAX_LINHAS_PROPOSTA linhas", () => {
      expect(codigoDe(() => calcularLinhasProposta([])).codigo).toBe("QUANTIDADE_INVALIDA");
      expect(MAX_LINHAS_PROPOSTA).toBe(200);
      const linha = { qMilli: 1000n, precoMilli: 1000n };
      expect(() => calcularLinhasProposta(Array.from({ length: 200 }, () => linha))).not.toThrow();
      expect(codigoDe(() => calcularLinhasProposta(Array.from({ length: 201 }, () => linha))).codigo).toBe(
        "LIMITE_ITENS",
      );
    });
  });

  describe("calcularLinhasPropostaTolerante (Fase 56, D-05 revisado)", () => {
    it("aceita preco zero com total zero", () => {
      const r = calcularLinhasPropostaTolerante([
        { qMilli: 2000n, precoMilli: 0n },
        { qMilli: 1000n, precoMilli: 2500n },
      ]);
      expect(r.linhas[0]).toEqual({ valorItemMilli: 0n, totalC: 0n, descontoC: 0n, finalC: 0n });
      expect(r.linhas[1].totalC).toBe(250n);
      expect(r.liquidoC).toBe(250n);
      expect(r.brutoC).toBe(250n);
    });

    it("so itens sem preco totalizam zero", () => {
      const r = calcularLinhasPropostaTolerante([{ qMilli: 1000n, precoMilli: 0n }]);
      expect(r.liquidoC).toBe(0n);
    });

    it("preco negativo continua erro PRECO_INVALIDO", () => {
      expect(codigoDe(() => calcularLinhasPropostaTolerante([{ qMilli: 1000n, precoMilli: -10n }]))).toEqual({
        codigo: "PRECO_INVALIDO",
        indice: 0,
      });
    });

    it("quantidade fora da faixa continua recusada", () => {
      expect(codigoDe(() => calcularLinhasPropostaTolerante([{ qMilli: 0n, precoMilli: 0n }]))).toEqual({
        codigo: "QUANTIDADE_INVALIDA",
        indice: 0,
      });
      expect(codigoDe(() => calcularLinhasPropostaTolerante([{ qMilli: 10_000_001n, precoMilli: 1000n }]))).toEqual({
        codigo: "QUANTIDADE_INVALIDA",
        indice: 0,
      });
    });

    it("limite de 200 linhas: 200 passa, 201 recusa", () => {
      const linha = { qMilli: 1000n, precoMilli: 0n };
      expect(() => calcularLinhasPropostaTolerante(Array.from({ length: MAX_LINHAS_PROPOSTA }, () => linha))).not.toThrow();
      expect(codigoDe(() => calcularLinhasPropostaTolerante(Array.from({ length: MAX_LINHAS_PROPOSTA + 1 }, () => linha))).codigo).toBe(
        "LIMITE_ITENS",
      );
    });

    it("lista vazia devolve totais zerados em vez de lancar", () => {
      expect(calcularLinhasPropostaTolerante([])).toEqual({
        linhas: [],
        brutoC: 0n,
        descontoC: 0n,
        liquidoC: 0n,
        percentualMilli: 0n,
      });
    });

    it("resultado igual ao de calcularLinhasProposta quando todos os precos sao positivos", () => {
      const linhas = [
        { qMilli: 2000n, precoMilli: 2900n },
        { qMilli: 1500n, precoMilli: 10000n },
        { qMilli: 3000n, precoMilli: 3460n },
      ];
      expect(calcularLinhasPropostaTolerante(linhas)).toEqual(calcularLinhasProposta(linhas));
    });
  });

  describe("calcularMargem (D-27 revisado, D-13)", () => {
    it("markup sobre o custo (preco - custo) / custo em milesimos de percentual", () => {
      expect(calcularMargem({ precoMilli: 3850n, custoMilli: 1283n })).toEqual({
        margemMilli: 200078n,
        abaixoDoCusto: false,
      });
      expect(calcularMargem({ precoMilli: 70200n, custoMilli: 15600n })).toEqual({
        margemMilli: 350000n,
        abaixoDoCusto: false,
      });
      expect(calcularMargem({ precoMilli: 3460n, custoMilli: 1000n })).toEqual({
        margemMilli: 246000n,
        abaixoDoCusto: false,
      });
      expect(calcularMargem({ precoMilli: 1360n, custoMilli: 1234n })).toEqual({
        margemMilli: 10211n,
        abaixoDoCusto: false,
      });
    });

    it("abaixo do custo: margem negativa arredondada half-up afastando de zero e flag verdadeira", () => {
      expect(calcularMargem({ precoMilli: 2900n, custoMilli: 3000n })).toEqual({
        margemMilli: -3333n,
        abaixoDoCusto: true,
      });
    });

    it("preco igual ao custo nao destaca", () => {
      expect(calcularMargem({ precoMilli: 3850n, custoMilli: 3850n })).toEqual({
        margemMilli: 0n,
        abaixoDoCusto: false,
      });
    });

    it("sem custo (zero ou negativo) a margem e null e nao ha destaque", () => {
      expect(calcularMargem({ precoMilli: 3850n, custoMilli: 0n })).toEqual({
        margemMilli: null,
        abaixoDoCusto: false,
      });
      expect(calcularMargem({ precoMilli: 3850n, custoMilli: -1n })).toEqual({
        margemMilli: null,
        abaixoDoCusto: false,
      });
    });
  });

  describe("calcularItemProposta", () => {
    it("compoe preco resolvido, total da linha e margem", () => {
      expect(
        calcularItemProposta({
          precoBaseMilli: 3500n,
          ajuste: { tipo: "PERCENTUAL", valor: 10 },
          qMilli: 2000n,
          custoMilli: 1283n,
        }),
      ).toEqual({ precoMilli: 3850n, totalC: 770n, margemMilli: 200078n, abaixoDoCusto: false });
    });

    it("ajuste MARGEM resolve o preco a partir do custo e devolve markup igual a margem pedida", () => {
      const r = calcularItemProposta({
        precoBaseMilli: 20000n,
        ajuste: { tipo: "MARGEM", valor: 350 },
        qMilli: 3000n,
        custoMilli: 15600n,
      });
      expect(r).toEqual({ precoMilli: 70200n, totalC: 21060n, margemMilli: 350000n, abaixoDoCusto: false });
    });

    it("MARGEM sem custo lanca CUSTO_INDISPONIVEL", () => {
      expect(
        codigoDe(() =>
          calcularItemProposta({
            precoBaseMilli: 20000n,
            ajuste: { tipo: "MARGEM", valor: 10 },
            qMilli: 1000n,
            custoMilli: 0n,
          }),
        ).codigo,
      ).toBe("CUSTO_INDISPONIVEL");
    });

    it("valor digitado abaixo do custo marca abaixoDoCusto", () => {
      const r = calcularItemProposta({
        precoBaseMilli: 3500n,
        ajuste: { tipo: "VALOR", valor: "1.00" },
        qMilli: 1000n,
        custoMilli: 1283n,
      });
      expect(r.precoMilli).toBe(1000n);
      expect(r.abaixoDoCusto).toBe(true);
    });
  });
});
