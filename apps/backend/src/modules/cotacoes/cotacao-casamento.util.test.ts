import { decidirCasamento, itemCasaComLinha, palavrasCandidatas } from "./cotacao-casamento.util";
import type { EntradaCasamento } from "./cotacao-casamento.util";

const GTIN = "7891234567895";

function entrada(extra: Partial<EntradaCasamento> = {}): EntradaCasamento {
  return { gtin: null, produtosPorGtin: [], memoriaApp: null, referenciasAthos: [], ...extra };
}

describe("decidirCasamento", () => {
  it("sem gtin e sem outra evidencia: nenhum", () => {
    expect(decidirCasamento(entrada())).toEqual({ idprodutoAthos: null, casamento: "nenhum" });
  });

  it("gtin com exatamente um produto: ean", () => {
    expect(decidirCasamento(entrada({ gtin: GTIN, produtosPorGtin: [42] }))).toEqual({ idprodutoAthos: 42, casamento: "ean" });
  });

  it("o mesmo produto repetido na lista ainda e um produto", () => {
    expect(decidirCasamento(entrada({ gtin: GTIN, produtosPorGtin: [42, 42] })).casamento).toBe("ean");
  });

  it("gtin com dois produtos: ambiguo, sem usar a memoria", () => {
    const r = decidirCasamento(entrada({ gtin: GTIN, produtosPorGtin: [42, 43], memoriaApp: 99, referenciasAthos: [7] }));
    expect(r).toEqual({ idprodutoAthos: null, casamento: "ambiguo" });
  });

  it("gtin sem produto cai para a memoria", () => {
    expect(decidirCasamento(entrada({ gtin: GTIN, produtosPorGtin: [], memoriaApp: 99 }))).toEqual({
      idprodutoAthos: 99,
      casamento: "memoria",
    });
  });

  it("gtin sem produto cai para a referencia do Athos", () => {
    expect(decidirCasamento(entrada({ gtin: GTIN, produtosPorGtin: [], referenciasAthos: [7] }))).toEqual({
      idprodutoAthos: 7,
      casamento: "referencia",
    });
  });

  it("a memoria vence a referencia do Athos", () => {
    expect(decidirCasamento(entrada({ memoriaApp: 99, referenciasAthos: [7] }))).toEqual({ idprodutoAthos: 99, casamento: "memoria" });
  });

  it("a memoria vence ate uma referencia ambigua do Athos", () => {
    expect(decidirCasamento(entrada({ memoriaApp: 99, referenciasAthos: [7, 8] })).casamento).toBe("memoria");
  });

  it("exatamente um produto de referencia: referencia", () => {
    expect(decidirCasamento(entrada({ referenciasAthos: [7] }))).toEqual({ idprodutoAthos: 7, casamento: "referencia" });
  });

  it("dois produtos de referencia: ambiguo", () => {
    expect(decidirCasamento(entrada({ referenciasAthos: [7, 8] }))).toEqual({ idprodutoAthos: null, casamento: "ambiguo" });
  });

  it("SEM GTIN e lixo contam como sem gtin", () => {
    expect(decidirCasamento(entrada({ gtin: "SEM GTIN", produtosPorGtin: [42] })).casamento).toBe("nenhum");
    expect(decidirCasamento(entrada({ gtin: "0000000000000", produtosPorGtin: [42] })).casamento).toBe("nenhum");
    expect(decidirCasamento(entrada({ gtin: "12345", produtosPorGtin: [42] })).casamento).toBe("nenhum");
  });

  it("gtin com 8, 12, 13 e 14 digitos sao validos", () => {
    for (const g of ["12345670", "123456789012", "7891234567895", "17891234567892"]) {
      expect(decidirCasamento(entrada({ gtin: g, produtosPorGtin: [5] })).casamento).toBe("ean");
    }
  });

  it("produtos do gtin sao ignorados quando o gtin e invalido (nunca casa pela lista sozinha)", () => {
    expect(decidirCasamento(entrada({ gtin: null, produtosPorGtin: [42] }))).toEqual({ idprodutoAthos: null, casamento: "nenhum" });
  });

  it("o tipo de entrada nao tem campo de nome de produto (so gtin, produtosPorGtin, memoriaApp e referenciasAthos)", () => {
    // Falha de compilacao se uma chave for acrescentada (falta a propriedade) ou removida (propriedade a mais).
    const chaves: Record<keyof EntradaCasamento, true> = {
      gtin: true,
      produtosPorGtin: true,
      memoriaApp: true,
      referenciasAthos: true,
    };
    expect(Object.keys(chaves).sort()).toEqual(["gtin", "memoriaApp", "produtosPorGtin", "referenciasAthos"]);
    expect(Object.keys(chaves).some((k) => /nome|descricao|xprod|name/i.test(k))).toBe(false);
  });
});

describe("itemCasaComLinha", () => {
  it("mesmo produto do Athos casa", () => {
    expect(itemCasaComLinha({ idprodutoAthos: 5, codigoBarra: null }, { idprodutoAthos: 5, gtin: null })).toBe(true);
  });

  it("linha sem produto casa pelo gtin do item", () => {
    expect(itemCasaComLinha({ idprodutoAthos: null, codigoBarra: GTIN }, { idprodutoAthos: null, gtin: GTIN })).toBe(true);
    expect(itemCasaComLinha({ idprodutoAthos: 5, codigoBarra: GTIN }, { idprodutoAthos: null, gtin: GTIN })).toBe(true);
  });

  it("linha confirmada para outro produto nunca casa, mesmo com gtin igual", () => {
    expect(itemCasaComLinha({ idprodutoAthos: 5, codigoBarra: GTIN }, { idprodutoAthos: 6, gtin: GTIN })).toBe(false);
    expect(itemCasaComLinha({ idprodutoAthos: null, codigoBarra: GTIN }, { idprodutoAthos: 6, gtin: GTIN })).toBe(false);
  });

  it("gtins diferentes ou invalidos nao casam", () => {
    expect(itemCasaComLinha({ idprodutoAthos: null, codigoBarra: GTIN }, { idprodutoAthos: null, gtin: "7890000000009" })).toBe(false);
    expect(itemCasaComLinha({ idprodutoAthos: null, codigoBarra: "SEM GTIN" }, { idprodutoAthos: null, gtin: "SEM GTIN" })).toBe(false);
    expect(itemCasaComLinha({ idprodutoAthos: null, codigoBarra: null }, { idprodutoAthos: null, gtin: null })).toBe(false);
  });

  it("o codigo de barras do item e normalizado antes de comparar", () => {
    expect(itemCasaComLinha({ idprodutoAthos: null, codigoBarra: ` ${GTIN} ` }, { idprodutoAthos: null, gtin: GTIN })).toBe(true);
  });
});

describe("palavrasCandidatas", () => {
  it("ate 4 palavras sem acento, sem palavras vazias, na ordem", () => {
    expect(palavrasCandidatas("Papel Sulfite A4 75g c/ 500 folhas")).toEqual(["papel", "sulfite", "75g", "500"]);
  });

  it("remove acentos e passa para minusculas", () => {
    expect(palavrasCandidatas("CANETA ESFEROGRAFICA AZUL")).toEqual(["caneta", "esferografica", "azul"]);
    expect(palavrasCandidatas("Lápis Preto Nº 2 Cartão")).toEqual(["lapis", "preto", "cartao"]);
  });

  it("descarta palavras vazias e tokens curtos", () => {
    expect(palavrasCandidatas("Caneta de gel com tinta para escrita")).toEqual(["caneta", "gel", "tinta", "escrita"]);
  });

  it("nao repete palavras", () => {
    expect(palavrasCandidatas("papel papel papel sulfite")).toEqual(["papel", "sulfite"]);
  });

  it("vazio ou nulo devolve lista vazia", () => {
    expect(palavrasCandidatas("")).toEqual([]);
    expect(palavrasCandidatas(null)).toEqual([]);
    expect(palavrasCandidatas(undefined)).toEqual([]);
    expect(palavrasCandidatas("a b c")).toEqual([]);
  });
});
