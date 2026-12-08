import { mesclarFornecedores } from "./cotacao-sugestao.util";
import type { FornecedorAthosParaMesclar, FornecedorNfeParaMesclar } from "./cotacao-sugestao.util";

const CNPJ_A = "11222333000181";
const CNPJ_A_FORMATADO = "11.222.333/0001-81";
const CNPJ_B = "45997418000153";

function athos(extra: Partial<FornecedorAthosParaMesclar> = {}): FornecedorAthosParaMesclar {
  return {
    idfornecedor: 1,
    nome: "Alfa Distribuidora",
    documento: CNPJ_A_FORMATADO,
    compras: 3,
    ultimaCompra: "2026-10-01",
    itens: ["I01"],
    ...extra,
  };
}

function nfe(extra: Partial<FornecedorNfeParaMesclar> = {}): FornecedorNfeParaMesclar {
  return { documento: CNPJ_A, nome: "ALFA DISTRIBUIDORA LTDA", compras: 2, ultimaCompra: "2026-11-05", itens: ["I02"], ...extra };
}

const base = { documentosNaCotacao: [] as string[], totalItens: 3 };

describe("mesclarFornecedores", () => {
  it("une Athos e NF-e pelo documento normalizado e junta fontes, itens e a compra mais recente", () => {
    const r = mesclarFornecedores({ ...base, athos: [athos()], nfe: [nfe()] });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({
      documento: CNPJ_A,
      nome: "Alfa Distribuidora",
      idfornecedorAthos: 1,
      fontes: ["athos", "nfe"],
      itens: ["I01", "I02"],
      itensCobertos: 2,
      totalItens: 3,
      ultimaCompra: "2026-11-05",
    });
  });

  it("compras e a maior das contagens, nunca a soma (a mesma compra existe nos dois sistemas)", () => {
    const r = mesclarFornecedores({ ...base, athos: [athos({ compras: 3 })], nfe: [nfe({ compras: 5 })] });
    expect(r[0].compras).toBe(5);
    const r2 = mesclarFornecedores({ ...base, athos: [athos({ compras: 7 })], nfe: [nfe({ compras: 5 })] });
    expect(r2[0].compras).toBe(7);
  });

  it("fornecedor do Athos sem documento fica separado pelo id e nunca e unido por nome", () => {
    const r = mesclarFornecedores({
      ...base,
      athos: [athos({ idfornecedor: 9, documento: null, nome: "Alfa Distribuidora" })],
      nfe: [nfe({ nome: "Alfa Distribuidora" })],
    });
    expect(r).toHaveLength(2);
    expect(r.map((f) => f.chave).sort()).toEqual([CNPJ_A, "athos:9"]);
    const semDoc = r.find((f) => f.chave === "athos:9")!;
    expect(semDoc.documento).toBeNull();
    expect(semDoc.idfornecedorAthos).toBe(9);
    expect(semDoc.fontes).toEqual(["athos"]);
  });

  it("documento invalido no Athos tambem usa a chave do id", () => {
    const r = mesclarFornecedores({ ...base, athos: [athos({ idfornecedor: 4, documento: "123" })], nfe: [] });
    expect(r[0].chave).toBe("athos:4");
    expect(r[0].documento).toBeNull();
  });

  it("dois cadastros do Athos com o mesmo documento viram um fornecedor", () => {
    const r = mesclarFornecedores({
      ...base,
      athos: [athos({ idfornecedor: 8, compras: 1, itens: ["I01"] }), athos({ idfornecedor: 3, compras: 2, itens: ["I03"] })],
      nfe: [],
    });
    expect(r).toHaveLength(1);
    expect(r[0].idfornecedorAthos).toBe(3);
    expect(r[0].compras).toBe(3);
    expect(r[0].itens).toEqual(["I01", "I03"]);
  });

  it("marca jaNaCotacao por documento, em qualquer formato, e por id do Athos", () => {
    const porDoc = mesclarFornecedores({ athos: [athos()], nfe: [], documentosNaCotacao: ["11.222.333/0001-81"], totalItens: 1 });
    expect(porDoc[0].jaNaCotacao).toBe(true);
    const porId = mesclarFornecedores({
      athos: [athos({ idfornecedor: 9, documento: null })],
      nfe: [],
      documentosNaCotacao: [],
      idsAthosNaCotacao: [9],
      totalItens: 1,
    });
    expect(porId[0].jaNaCotacao).toBe(true);
    const nao = mesclarFornecedores({ ...base, athos: [athos()], nfe: [] });
    expect(nao[0].jaNaCotacao).toBe(false);
  });

  it("ordena por itens cobertos, depois compra mais recente, depois nome", () => {
    const r = mesclarFornecedores({
      ...base,
      athos: [
        athos({ idfornecedor: 1, nome: "Zeta", documento: null, itens: ["I01"], ultimaCompra: "2026-09-01" }),
        athos({ idfornecedor: 2, nome: "Beta", documento: null, itens: ["I01", "I02"], ultimaCompra: "2026-01-01" }),
        athos({ idfornecedor: 3, nome: "Gama", documento: null, itens: ["I01"], ultimaCompra: "2026-10-01" }),
      ],
      nfe: [],
    });
    expect(r.map((f) => f.nome)).toEqual(["Beta", "Gama", "Zeta"]);
  });

  it("empate total desempata pelo nome em ordem alfabetica", () => {
    const r = mesclarFornecedores({
      ...base,
      athos: [
        athos({ idfornecedor: 1, nome: "Zeta", documento: null, ultimaCompra: "2026-10-01" }),
        athos({ idfornecedor: 2, nome: "Alfa", documento: null, ultimaCompra: "2026-10-01" }),
      ],
      nfe: [],
    });
    expect(r.map((f) => f.nome)).toEqual(["Alfa", "Zeta"]);
  });

  it("sem compra datada vai depois dos datados no mesmo numero de itens", () => {
    const r = mesclarFornecedores({
      ...base,
      athos: [
        athos({ idfornecedor: 1, nome: "Sem data", documento: null, ultimaCompra: null }),
        athos({ idfornecedor: 2, nome: "Com data", documento: null, ultimaCompra: "2020-01-01" }),
      ],
      nfe: [],
    });
    expect(r.map((f) => f.nome)).toEqual(["Com data", "Sem data"]);
  });

  it("so NF-e usa o nome da nota e a fonte nfe", () => {
    const r = mesclarFornecedores({ ...base, athos: [], nfe: [nfe({ documento: CNPJ_B, nome: "Beta Papeis" })] });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ documento: CNPJ_B, nome: "Beta Papeis", idfornecedorAthos: null, fontes: ["nfe"] });
  });

  it("entradas vazias devolvem lista vazia", () => {
    expect(mesclarFornecedores({ ...base, athos: [], nfe: [] })).toEqual([]);
  });
});
