import { decidirUpsert, validarLinhas } from "./cotacao-respostas.util";
import type { ContextoValidacao, LinhaBruta } from "./cotacao-respostas.util";

const ctx: ContextoValidacao = {
  numeroCotacao: 7,
  itens: new Map([
    ["I01", { id: "item-1" }],
    ["I02", { id: "item-2" }],
    ["I10", { id: "item-10" }],
  ]),
  fornecedores: new Map([
    ["F01", { id: "forn-1" }],
    ["F02", { id: "forn-2" }],
  ]),
};

function linha(parcial: Partial<LinhaBruta> & { linha: number }): LinhaBruta {
  return { cotacao: "C-0007", fornecedor: "F01", item: "I01", preco: "12,50", prazo: "", observacao: "", ...parcial };
}

describe("validarLinhas", () => {
  it("linha correta vira LinhaValida com preco canonico, prazo e observacao", () => {
    const r = validarLinhas([linha({ linha: 5, preco: "1.234,50", prazo: "7", observacao: " entrega rapida " })], ctx);
    expect(r.erros).toEqual([]);
    expect(r.validas).toEqual([
      {
        linha: 5,
        cotacaoItemId: "item-1",
        cotacaoFornecedorId: "forn-1",
        itemCodigo: "I01",
        fornecedorCodigo: "F01",
        precoUnitario: "1234.50",
        prazoDias: 7,
        observacao: "entrega rapida",
      },
    ]);
    expect(r.semPreco).toBe(0);
  });

  it("coluna cotacao de outro numero e erro; em branco ou igual e aceita", () => {
    const r = validarLinhas(
      [linha({ linha: 4, cotacao: "C-0009" }), linha({ linha: 5, cotacao: "" }), linha({ linha: 6, cotacao: "c-7", item: "I02" })],
      ctx,
    );
    expect(r.erros).toHaveLength(1);
    expect(r.erros[0].linha).toBe(4);
    expect(r.erros[0].mensagem).toContain("a cotação C-0009 não é esta cotação (C-0007)");
    expect(r.validas.map((v) => v.linha)).toEqual([5, 6]);
  });

  it("cotacao ilegivel tambem e erro", () => {
    const r = validarLinhas([linha({ linha: 2, cotacao: "xyz" })], ctx);
    expect(r.erros[0].mensagem).toContain("não é esta cotação");
  });

  it("fornecedor ou item desconhecido e erro; codigos de outra cotacao nao casam", () => {
    const r = validarLinhas(
      [linha({ linha: 2, fornecedor: "F09" }), linha({ linha: 3, item: "I99" }), linha({ linha: 4, fornecedor: "", item: "" })],
      ctx,
    );
    expect(r.validas).toEqual([]);
    expect(r.erros.map((e) => e.linha)).toEqual([2, 3, 4]);
    expect(r.erros[0].mensagem).toContain("fornecedor");
    expect(r.erros[1].mensagem).toContain("item");
  });

  it("codigos sao case-insensitive e canonicalizados: f02 e F02 valem, f2 nao", () => {
    const r = validarLinhas(
      [
        linha({ linha: 2, fornecedor: "f02", item: "i01" }),
        linha({ linha: 3, fornecedor: "F02", item: "I02" }),
        linha({ linha: 4, fornecedor: "f2" }),
        linha({ linha: 5, item: "i10", fornecedor: "F01" }),
      ],
      ctx,
    );
    expect(r.validas.map((v) => [v.fornecedorCodigo, v.itemCodigo])).toEqual([
      ["F02", "I01"],
      ["F02", "I02"],
      ["F01", "I10"],
    ]);
    expect(r.erros.map((e) => e.linha)).toEqual([4]);
  });

  it("preco em branco conta em semPreco, sem erro e sem linha valida", () => {
    const r = validarLinhas([linha({ linha: 2, preco: "" }), linha({ linha: 3, preco: "   ", item: "I02" })], ctx);
    expect(r.semPreco).toBe(2);
    expect(r.erros).toEqual([]);
    expect(r.validas).toEqual([]);
  });

  it("preco em branco com codigo desconhecido continua sendo erro", () => {
    const r = validarLinhas([linha({ linha: 2, preco: "", item: "I77" })], ctx);
    expect(r.semPreco).toBe(0);
    expect(r.erros).toHaveLength(1);
  });

  it("preco invalido e prazo invalido trazem a linha", () => {
    const r = validarLinhas(
      [
        linha({ linha: 2, preco: "1.250" }),
        linha({ linha: 3, preco: "abc", item: "I02" }),
        linha({ linha: 4, preco: "5,00", prazo: "400", fornecedor: "F02" }),
        linha({ linha: 5, preco: "5,00", prazo: "7 dias", fornecedor: "F02", item: "I02" }),
      ],
      ctx,
    );
    expect(r.validas).toEqual([]);
    expect(r.erros.map((e) => e.linha)).toEqual([2, 3, 4, 5]);
    expect(r.erros[0].mensagem).toContain("ambíguo");
    expect(r.erros[2].mensagem).toContain("365");
  });

  it("observacao acima de 500 caracteres e erro; exatamente 500 passa", () => {
    const r = validarLinhas(
      [linha({ linha: 2, observacao: "a".repeat(501) }), linha({ linha: 3, observacao: "a".repeat(500), item: "I02" })],
      ctx,
    );
    expect(r.erros.map((e) => e.linha)).toEqual([2]);
    expect(r.validas.map((v) => v.linha)).toEqual([3]);
  });

  it("observacao em branco vira null e NUL e removido", () => {
    const r = validarLinhas([linha({ linha: 2, observacao: "  " }), linha({ linha: 3, observacao: "a\0b", item: "I02" })], ctx);
    expect(r.validas[0].observacao).toBeNull();
    expect(r.validas[1].observacao).toBe("ab");
  });

  it("duplicadas: as duas linhas sao erro e nenhuma e valida (mesmo com grafias diferentes)", () => {
    const r = validarLinhas(
      [
        linha({ linha: 2 }),
        linha({ linha: 3, item: "I02" }),
        linha({ linha: 9, fornecedor: "f01", item: "i01", preco: "13,00" }),
      ],
      ctx,
    );
    expect(r.validas.map((v) => v.linha)).toEqual([3]);
    expect(r.erros.map((e) => e.linha)).toEqual([2, 9]);
    expect(r.erros[0].mensagem).toContain("mais de uma vez");
    expect(r.erros[0].mensagem).toContain("2, 9");
  });

  it("duplicada com preco em branco numa das linhas tambem marca as duas", () => {
    const r = validarLinhas([linha({ linha: 2 }), linha({ linha: 3, preco: "" })], ctx);
    expect(r.erros.map((e) => e.linha)).toEqual([2, 3]);
    expect(r.semPreco).toBe(0);
  });

  it("erros saem ordenados por linha", () => {
    const r = validarLinhas([linha({ linha: 9, item: "I99" }), linha({ linha: 3, fornecedor: "F09" })], ctx);
    expect(r.erros.map((e) => e.linha)).toEqual([3, 9]);
  });

  it("devolve no maximo 200 erros e informa os omitidos", () => {
    const muitas = Array.from({ length: 250 }, (_, i) => linha({ linha: i + 2, item: "I99" }));
    const r = validarLinhas(muitas, ctx);
    expect(r.erros).toHaveLength(200);
    expect(r.errosOmitidos).toBe(50);
  });
});

describe("decidirUpsert", () => {
  const novo = { precoUnitario: "12.50", prazoDias: 7, observacao: "ok" };

  it("criar quando nao existe", () => {
    expect(decidirUpsert(null, novo)).toBe("criar");
    expect(decidirUpsert(undefined, novo)).toBe("criar");
  });

  it("manter quando preco (4 decimais), prazo e observacao sao iguais", () => {
    expect(decidirUpsert({ precoUnitario: "12.5000", prazoDias: 7, observacao: "ok" }, novo)).toBe("manter");
    expect(decidirUpsert({ precoUnitario: 12.5, prazoDias: 7, observacao: "ok" }, novo)).toBe("manter");
    expect(
      decidirUpsert({ precoUnitario: { toString: () => "12.5000" }, prazoDias: 7, observacao: " ok " }, novo),
    ).toBe("manter");
  });

  it("observacao vazia e null sao iguais", () => {
    expect(decidirUpsert({ precoUnitario: "1.00", prazoDias: null, observacao: "" }, { precoUnitario: "1.00", prazoDias: null, observacao: null })).toBe("manter");
  });

  it.each([
    [{ precoUnitario: "12.51", prazoDias: 7, observacao: "ok" }],
    [{ precoUnitario: "12.50", prazoDias: 8, observacao: "ok" }],
    [{ precoUnitario: "12.50", prazoDias: null, observacao: "ok" }],
    [{ precoUnitario: "12.50", prazoDias: 7, observacao: "outra" }],
    [{ precoUnitario: "12.50", prazoDias: 7, observacao: null }],
    [{ precoUnitario: "12.5001", prazoDias: 7, observacao: "ok" }],
  ])("atualizar quando algo muda (%j)", (existente) => {
    expect(decidirUpsert(existente, novo)).toBe("atualizar");
  });
});
