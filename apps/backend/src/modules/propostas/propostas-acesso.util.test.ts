import { chaveAdminValida, ocultarSenhaBalcao } from "./propostas-acesso.util";

describe("chaveAdminValida", () => {
  it.each([
    ["chave correta", "segredo", "segredo", true],
    ["chave errada do mesmo tamanho", "segredx", "segredo", false],
    ["tamanhos diferentes", "segredo-longo", "segredo", false],
    ["chave vazia", "", "segredo", false],
    ["chave ausente (undefined)", undefined, "segredo", false],
    ["chave ausente (null)", null, "segredo", false],
    ["lista com a chave correta no primeiro item", ["segredo", "outra"], "segredo", true],
    ["lista com a chave correta so no segundo item", ["outra", "segredo"], "segredo", false],
    ["lista vazia", [], "segredo", false],
    ["esperada vazia", "segredo", "", false],
    ["esperada ausente", "segredo", undefined, false],
    ["ambas vazias", "", "", false],
  ])("%s", (_nome, fornecida, esperada, resultado) => {
    expect(chaveAdminValida(fornecida as any, esperada as any)).toBe(resultado);
  });

  it("nunca lanca com tipos inesperados", () => {
    expect(chaveAdminValida(123 as any, "segredo")).toBe(false);
    expect(chaveAdminValida({} as any, "segredo")).toBe(false);
  });
});

describe("ocultarSenhaBalcao", () => {
  it("com admin devolve o mesmo valor (mesma referencia)", () => {
    const valor = { id: "a", senhaBalcao: 12 };
    expect(ocultarSenhaBalcao(valor, true)).toBe(valor);
  });

  it("sem admin zera senhaBalcao no topo e em qualquer profundidade, sem mutar o original", () => {
    const original = {
      id: "a",
      senhaBalcao: 12,
      aninhado: { fundo: { senhaBalcao: 99, outro: 1 } },
      lancamento: { senhaBalcao: 7 },
    };
    const copia = ocultarSenhaBalcao(original, false);
    expect(copia).toEqual({
      id: "a",
      senhaBalcao: null,
      aninhado: { fundo: { senhaBalcao: null, outro: 1 } },
      lancamento: { senhaBalcao: null },
    });
    expect(copia).not.toBe(original);
    expect(original.senhaBalcao).toBe(12);
    expect(original.aninhado.fundo.senhaBalcao).toBe(99);
  });

  it("lista de resumos: zera cada linha", () => {
    const lista = { itens: [{ id: "1", senhaBalcao: 4 }, { id: "2", senhaBalcao: null }, { id: "3", senhaBalcao: 5 }], total: 3 };
    expect(ocultarSenhaBalcao(lista, false)).toEqual({
      itens: [{ id: "1", senhaBalcao: null }, { id: "2", senhaBalcao: null }, { id: "3", senhaBalcao: null }],
      total: 3,
    });
  });

  it("lista no topo", () => {
    expect(ocultarSenhaBalcao([{ senhaBalcao: 1 }], false)).toEqual([{ senhaBalcao: null }]);
  });

  it("preserva Date, Buffer, nulos e primitivos", () => {
    const data = new Date("2026-11-28T10:00:00Z");
    const buf = Buffer.from("pdf");
    const r: any = ocultarSenhaBalcao({ data, buf, nulo: null, n: 3, s: "x", b: true, senhaBalcao: 1 }, false);
    expect(r.data).toBe(data);
    expect(r.buf).toBe(buf);
    expect(r.nulo).toBeNull();
    expect(r.n).toBe(3);
    expect(r.s).toBe("x");
    expect(r.b).toBe(true);
    expect(r.senhaBalcao).toBeNull();
    expect(ocultarSenhaBalcao(null, false)).toBeNull();
    expect(ocultarSenhaBalcao("texto", false)).toBe("texto");
    expect(ocultarSenhaBalcao(undefined, false)).toBeUndefined();
  });
});
