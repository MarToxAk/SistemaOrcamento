import { CalcPropostaError } from "./propostas-calc.util";
import { precosUnitariosDoOrcamentoAthos } from "./propostas-importar-orcamento.util";

const item = (quantidade: string, valorUnitario: string, valorFinal: string) => ({ quantidade, valorUnitario, valorFinal });

function erroDe(fn: () => unknown): CalcPropostaError {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(CalcPropostaError);
    return e as CalcPropostaError;
  }
  throw new Error("nao lancou");
}

describe("precosUnitariosDoOrcamentoAthos (quick 261211-eo9, D-03)", () => {
  it("com finais preenchidos: final / quantidade com teto no milesimo, ignorando o desconto do cabecalho", () => {
    const r = precosUnitariosDoOrcamentoAthos({
      descontoRS: "0.600",
      itens: [item("4.000", "1.900", "7.380"), item("4.000", "3.300", "12.820")],
    });
    expect(r).toEqual([1845n, 3205n]);
  });

  it("teto no milesimo: 10.000 / 3 = 3.334", () => {
    expect(precosUnitariosDoOrcamentoAthos({ descontoRS: "0.000", itens: [item("3.000", "3.340", "10.000")] })).toEqual([3334n]);
  });

  it("preco muito pequeno continua positivo", () => {
    expect(precosUnitariosDoOrcamentoAthos({ descontoRS: "0.000", itens: [item("10000.000", "0.001", "0.010")] })).toEqual([1n]);
  });

  it("legado (todos os finais zerados): rateia o desconto do cabecalho pelas linhas brutas", () => {
    const itens = [item("1.000", "10.000", "0.000"), item("2.000", "5.000", "0.000")];
    expect(precosUnitariosDoOrcamentoAthos({ descontoRS: "2.000", itens })).toEqual([9000n, 4500n]);
    expect(precosUnitariosDoOrcamentoAthos({ descontoRS: "0.000", itens })).toEqual([10000n, 5000n]);
  });

  it("legado: valor unitario com 3 casas sem desconto", () => {
    expect(precosUnitariosDoOrcamentoAthos({ descontoRS: "0.000", itens: [item("7.000", "1.445", "0.000")] })).toEqual([1445n]);
  });

  it("legado com desconto maior que o bruto: PRECO_INVALIDO", () => {
    const e = erroDe(() =>
      precosUnitariosDoOrcamentoAthos({ descontoRS: "50.000", itens: [item("1.000", "10.000", "0.000")] }),
    );
    expect(e.codigo).toBe("PRECO_INVALIDO");
  });

  it("orcamento misto (um final zerado, outro positivo): PRECO_INVALIDO com o indice do item zerado", () => {
    const e = erroDe(() =>
      precosUnitariosDoOrcamentoAthos({
        descontoRS: "0.000",
        itens: [item("1.000", "5.000", "5.000"), item("1.000", "5.000", "0.000")],
      }),
    );
    expect(e.codigo).toBe("PRECO_INVALIDO");
    expect(e.indice).toBe(1);
    expect(e.message).toContain("valor final zerado");
    expect(e.message).toContain("2");
  });

  it("quantidade zero ou nao numerica: QUANTIDADE_INVALIDA com indice", () => {
    const zero = erroDe(() => precosUnitariosDoOrcamentoAthos({ descontoRS: "0", itens: [item("0.000", "1.000", "1.000")] }));
    expect(zero.codigo).toBe("QUANTIDADE_INVALIDA");
    expect(zero.indice).toBe(0);
    const texto = erroDe(() =>
      precosUnitariosDoOrcamentoAthos({ descontoRS: "0", itens: [item("1.000", "1.000", "1.000"), item("abc", "1.000", "1.000")] }),
    );
    expect(texto.codigo).toBe("QUANTIDADE_INVALIDA");
    expect(texto.indice).toBe(1);
  });

  it("final ou valor unitario nao numerico: PRECO_INVALIDO com indice", () => {
    const f = erroDe(() => precosUnitariosDoOrcamentoAthos({ descontoRS: "0", itens: [item("1.000", "1.000", "xx")] }));
    expect(f.codigo).toBe("PRECO_INVALIDO");
    expect(f.indice).toBe(0);
    const v = erroDe(() => precosUnitariosDoOrcamentoAthos({ descontoRS: "0", itens: [item("1.000", "yy", "0.000")] }));
    expect(v.codigo).toBe("PRECO_INVALIDO");
    expect(v.indice).toBe(0);
  });

  it("lista vazia devolve lista vazia", () => {
    expect(precosUnitariosDoOrcamentoAthos({ descontoRS: "0", itens: [] })).toEqual([]);
  });
});
