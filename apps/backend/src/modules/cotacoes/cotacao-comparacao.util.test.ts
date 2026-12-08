import { compararCotacao } from "./cotacao-comparacao.util";
import type { ComparacaoEntrada, ComparacaoEntradaResposta } from "./cotacao-comparacao.util";

const itens = [
  { codigo: "I01", nome: "Papel A4", quantidade: "10.000", unidade: "RESMA" },
  { codigo: "I02", nome: "Caneta azul", quantidade: "100.000", unidade: "UN" },
  { codigo: "I03", nome: "Grampo", quantidade: "2.500", unidade: "CX" },
];
const fornecedores = [
  { codigo: "F01", nome: "Alfa" },
  { codigo: "F02", nome: "Beta" },
];

function resp(
  itemCodigo: string,
  fornecedorCodigo: string,
  precoUnitario: string | null,
  extra: Partial<ComparacaoEntradaResposta> = {},
): ComparacaoEntradaResposta {
  return { itemCodigo, fornecedorCodigo, precoUnitario, prazoDias: null, situacao: "ACEITA", ...extra };
}

function entrada(respostas: ComparacaoEntradaResposta[], over: Partial<ComparacaoEntrada> = {}): ComparacaoEntrada {
  return { itens, fornecedores, respostas, ...over };
}

describe("compararCotacao (plano 61-10)", () => {
  const completa = entrada([
    resp("I01", "F01", "25.0000"),
    resp("I02", "F01", "1.2000"),
    resp("I03", "F01", "4.0000"),
    resp("I01", "F02", "24.0000"),
    resp("I02", "F02", "1.5000"),
  ]);

  it("cobertura completa e parcial, comparavel apenas para quem cotou tudo", () => {
    const r = compararCotacao(completa);
    const f01 = r.fornecedores.find((f) => f.codigo === "F01")!;
    const f02 = r.fornecedores.find((f) => f.codigo === "F02")!;
    expect(f01).toMatchObject({ cobertura: "completa", comparavel: true, itensCotados: 3, totalItens: 3 });
    expect(f02).toMatchObject({ cobertura: "parcial", comparavel: false, itensCotados: 2, totalItens: 3 });
  });

  it("total por fornecedor soma os totais de linha em centavos", () => {
    const r = compararCotacao(completa);
    // F01: 250.00 + 120.00 + 10.00 = 380.00 ; F02: 240.00 + 150.00 = 390.00
    expect(r.fornecedores[0]).toMatchObject({ totalCentavos: "38000", total: "380.00" });
    expect(r.fornecedores[1]).toMatchObject({ totalCentavos: "39000", total: "390.00" });
  });

  it("maisBarato so no fornecedor comparavel de menor total (o parcial mais barato nao ganha)", () => {
    const r = compararCotacao(
      entrada([
        resp("I01", "F01", "25.0000"),
        resp("I02", "F01", "1.2000"),
        resp("I03", "F01", "4.0000"),
        resp("I01", "F02", "1.0000"),
      ]),
    );
    expect(r.fornecedores.map((f) => [f.codigo, f.maisBarato])).toEqual([
      ["F01", true],
      ["F02", false],
    ]);
  });

  it("nenhum fornecedor comparavel: ninguem e maisBarato", () => {
    const r = compararCotacao(entrada([resp("I01", "F01", "25.0000"), resp("I02", "F02", "1.0000")]));
    expect(r.fornecedores.every((f) => !f.maisBarato && !f.comparavel)).toBe(true);
  });

  it("entre dois comparaveis ganha o de menor total; total igual: menor codigo", () => {
    const cheio = (a: string, b: string, c: string, f: string) => [resp("I01", f, a), resp("I02", f, b), resp("I03", f, c)];
    const r1 = compararCotacao(entrada([...cheio("25.0000", "1.0000", "4.0000", "F01"), ...cheio("24.0000", "1.0000", "4.0000", "F02")]));
    expect(r1.fornecedores.find((f) => f.maisBarato)?.codigo).toBe("F02");
    const r2 = compararCotacao(entrada([...cheio("25.0000", "1.0000", "4.0000", "F01"), ...cheio("25.0000", "1.0000", "4.0000", "F02")]));
    expect(r2.fornecedores.filter((f) => f.maisBarato).map((f) => f.codigo)).toEqual(["F01"]);
  });

  it("vencedor por item e o menor preco; ofertas ordenadas por codigo de fornecedor", () => {
    const r = compararCotacao(completa);
    expect(r.itens[0]).toMatchObject({ codigo: "I01", melhorFornecedorCodigo: "F02", empate: false });
    expect(r.itens[0].ofertas.map((o) => [o.fornecedorCodigo, o.melhor])).toEqual([
      ["F01", false],
      ["F02", true],
    ]);
    expect(r.itens[1]).toMatchObject({ codigo: "I02", melhorFornecedorCodigo: "F01" });
    expect(r.itens[2]).toMatchObject({ codigo: "I03", melhorFornecedorCodigo: "F01" });
  });

  it("empate de preco: menor prazoDias vence e empate fica true", () => {
    const r = compararCotacao(
      entrada(
        [resp("I01", "F01", "10.0000", { prazoDias: 7 }), resp("I01", "F02", "10.0000", { prazoDias: 3 })],
      ),
    );
    expect(r.itens[0]).toMatchObject({ melhorFornecedorCodigo: "F02", empate: true });
  });

  it("empate de preco: prazoDias nulo perde de qualquer numero", () => {
    const r = compararCotacao(
      entrada([resp("I01", "F01", "10.0000", { prazoDias: null }), resp("I01", "F02", "10.0000", { prazoDias: 30 })]),
    );
    expect(r.itens[0].melhorFornecedorCodigo).toBe("F02");
  });

  it("empate de preco e de prazo: menor codigo pela parte numerica (F2 antes de F10)", () => {
    const r = compararCotacao({
      itens: [itens[0]],
      fornecedores: [
        { codigo: "F10", nome: "Dez" },
        { codigo: "F02", nome: "Dois" },
      ],
      respostas: [resp("I01", "F10", "10.0000", { prazoDias: 5 }), resp("I01", "F02", "10.0000", { prazoDias: 5 })],
    });
    expect(r.itens[0].melhorFornecedorCodigo).toBe("F02");
    expect(r.fornecedores.map((f) => f.codigo)).toEqual(["F02", "F10"]);
  });

  it("precos iguais em notacao diferente (10.5 e 10.5000) empatam", () => {
    const r = compararCotacao(entrada([resp("I01", "F01", "10.5"), resp("I01", "F02", "10.5000")]));
    expect(r.itens[0]).toMatchObject({ empate: true, melhorFornecedorCodigo: "F01" });
  });

  it("preco menor vence mesmo com prazo pior", () => {
    const r = compararCotacao(
      entrada([resp("I01", "F01", "9.9999", { prazoDias: 90 }), resp("I01", "F02", "10.0000", { prazoDias: 1 })]),
    );
    expect(r.itens[0]).toMatchObject({ melhorFornecedorCodigo: "F01", empate: false });
  });

  it("ignora situacoes diferentes de ACEITA e respostas sem preco", () => {
    const r = compararCotacao(
      entrada([
        resp("I01", "F01", "1.0000", { situacao: "PENDENTE" }),
        resp("I01", "F01", "1.0000", { situacao: "DESCARTADA" }),
        resp("I02", "F01", null),
        resp("I03", "F01", ""),
        resp("I01", "F02", "30.0000"),
      ]),
    );
    expect(r.itens[0].ofertas.map((o) => o.fornecedorCodigo)).toEqual(["F02"]);
    expect(r.fornecedores[0]).toMatchObject({ itensCotados: 0, cobertura: "nenhuma", totalCentavos: "0" });
    expect(r.otimizada.itensSemOferta).toEqual(["I02", "I03"]);
  });

  it("respostas duplicadas do mesmo par: a ultima na ordem de entrada prevalece", () => {
    const r = compararCotacao(entrada([resp("I01", "F01", "20.0000"), resp("I01", "F01", "18.0000")]));
    expect(r.itens[0].ofertas).toHaveLength(1);
    expect(r.itens[0].ofertas[0].precoUnitario).toBe("18.00");
    // a duplicata PENDENTE depois da ACEITA nao a esconde (so a ACEITA conta)
    const r2 = compararCotacao(entrada([resp("I01", "F01", "20.0000"), resp("I01", "F01", "1.0000", { situacao: "PENDENTE" })]));
    expect(r2.itens[0].ofertas[0].precoUnitario).toBe("20.00");
  });

  it("codigos desconhecidos de item ou fornecedor sao ignorados", () => {
    const r = compararCotacao(entrada([resp("I99", "F01", "1.0000"), resp("I01", "F99", "1.0000")]));
    expect(r.fornecedores.every((f) => f.itensCotados === 0)).toBe(true);
    expect(r.itens.every((i) => i.ofertas.length === 0)).toBe(true);
  });

  it("compra otimizada: soma dos vencedores, itens sem oferta fora do total, agrupada por fornecedor", () => {
    const r = compararCotacao(
      entrada([
        resp("I01", "F01", "25.0000"),
        resp("I01", "F02", "24.0000"),
        resp("I02", "F01", "1.2000"),
        resp("I02", "F02", "1.5000"),
      ]),
    );
    expect(r.otimizada.itensSemOferta).toEqual(["I03"]);
    // I01 -> F02: 240.00 ; I02 -> F01: 120.00
    expect(r.otimizada.totalCentavos).toBe("36000");
    expect(r.otimizada.total).toBe("360.00");
    expect(r.otimizada.porFornecedor.map((g) => [g.fornecedorCodigo, g.fornecedorNome, g.subtotal])).toEqual([
      ["F01", "Alfa", "120.00"],
      ["F02", "Beta", "240.00"],
    ]);
    expect(r.otimizada.porFornecedor[1].itens).toEqual([
      {
        itemCodigo: "I01",
        nome: "Papel A4",
        quantidade: "10.000",
        unidade: "RESMA",
        precoUnitario: "24.00",
        totalCentavos: "24000",
        total: "240.00",
      },
    ]);
  });

  it("o total otimizado e igual a soma dos subtotais por fornecedor", () => {
    const r = compararCotacao(completa);
    const soma = r.otimizada.porFornecedor.reduce((acc, g) => acc + BigInt(g.subtotalCentavos), 0n);
    expect(BigInt(r.otimizada.totalCentavos)).toBe(soma);
  });

  it("arredondamento por linha: tres linhas de 0.3333 x 1 nao viram 1.00 em uma unica conta", () => {
    const r = compararCotacao({
      itens: [
        { codigo: "I01", nome: "A", quantidade: "1.000", unidade: null },
        { codigo: "I02", nome: "B", quantidade: "1.000", unidade: null },
        { codigo: "I03", nome: "C", quantidade: "1.000", unidade: null },
      ],
      fornecedores: [{ codigo: "F01", nome: "Alfa" }],
      respostas: [resp("I01", "F01", "0.3333"), resp("I02", "F01", "0.3333"), resp("I03", "F01", "0.3333")],
    });
    // cada linha vale 0.33; a soma e 0.99
    expect(r.fornecedores[0].totalCentavos).toBe("99");
    expect(r.otimizada.total).toBe("0.99");
  });

  it("entradas vazias: sem itens, sem fornecedores e sem respostas", () => {
    expect(compararCotacao({ itens: [], fornecedores: [], respostas: [] })).toEqual({
      itens: [],
      fornecedores: [],
      otimizada: { totalCentavos: "0", total: "0.00", itensSemOferta: [], porFornecedor: [] },
    });
    const semFornecedores = compararCotacao({ itens, fornecedores: [], respostas: [resp("I01", "F01", "1.0000")] });
    expect(semFornecedores.itens).toHaveLength(3);
    expect(semFornecedores.otimizada.itensSemOferta).toEqual(["I01", "I02", "I03"]);
    const semRespostas = compararCotacao(entrada([]));
    expect(semRespostas.fornecedores.every((f) => f.cobertura === "nenhuma" && !f.comparavel && !f.maisBarato)).toBe(true);
    expect(semRespostas.otimizada.total).toBe("0.00");
    const semItens = compararCotacao({ itens: [], fornecedores, respostas: [] });
    expect(semItens.fornecedores.every((f) => f.totalItens === 0 && !f.comparavel)).toBe(true);
  });

  it("saida so tem texto e booleanos para dinheiro: nada de BigInt ou number de preco", () => {
    const r = compararCotacao(completa);
    const json = JSON.stringify(r); // JSON.stringify lancaria TypeError diante de um BigInt
    expect(typeof json).toBe("string");
    for (const f of r.fornecedores) {
      expect(typeof f.totalCentavos).toBe("string");
      expect(typeof f.total).toBe("string");
    }
    for (const i of r.itens) {
      for (const o of i.ofertas) {
        expect(typeof o.precoUnitario).toBe("string");
        expect(typeof o.totalCentavos).toBe("string");
        expect(typeof o.total).toBe("string");
      }
    }
    expect(typeof r.otimizada.totalCentavos).toBe("string");
  });

  it("nao muta a entrada e e deterministica", () => {
    const e = entrada([resp("I01", "F02", "24.0000"), resp("I01", "F01", "25.0000")], {
      fornecedores: [
        { codigo: "F02", nome: "Beta" },
        { codigo: "F01", nome: "Alfa" },
      ],
    });
    const copia = JSON.parse(JSON.stringify(e));
    const a = compararCotacao(e);
    const b = compararCotacao(e);
    expect(e).toEqual(copia);
    expect(a).toEqual(b);
    expect(a.fornecedores.map((f) => f.codigo)).toEqual(["F01", "F02"]);
  });

  it("itens saem na ordem de entrada", () => {
    const r = compararCotacao(entrada([], { itens: [itens[2], itens[0], itens[1]] }));
    expect(r.itens.map((i) => i.codigo)).toEqual(["I03", "I01", "I02"]);
  });

  it("quantidade fracionada usa as tres casas: 2.500 x 4.00 = 10.00", () => {
    const r = compararCotacao(entrada([resp("I03", "F01", "4.0000")]));
    expect(r.itens[2].ofertas[0]).toMatchObject({ totalCentavos: "1000", total: "10.00" });
  });
});
