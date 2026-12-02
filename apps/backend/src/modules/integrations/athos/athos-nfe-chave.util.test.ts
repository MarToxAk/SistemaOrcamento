import { numeroDaChave } from "./athos-nfe-chave.util";

describe("numeroDaChave (Fase 59, numero derivado da chave de acesso)", () => {
  // cUF(2) AAMM(4) CNPJ(14) modelo(2) serie(3) = 25 digitos; nNF(9); tpEmis(1) cNF(8) DV(1) = 10 digitos.
  const montar = (nnf: string) => "3526116239192700015755001" + nnf + "1123456780";

  it("chave de 44 digitos devolve o nNF sem zeros a esquerda", () => {
    const chave = montar("000045533");
    expect(chave).toHaveLength(44);
    expect(numeroDaChave(chave)).toBe("45533");
  });

  it("nNF zerado, chave curta, com letra, vazia ou so espacos devolve null", () => {
    expect(numeroDaChave(montar("000000000"))).toBeNull();
    expect(numeroDaChave(montar("000045533").slice(0, 43))).toBeNull();
    expect(numeroDaChave(montar("000045533").slice(0, 43) + "x")).toBeNull();
    expect(numeroDaChave("")).toBeNull();
    expect(numeroDaChave("   ")).toBeNull();
  });

  it("null e undefined devolvem null; espacos ao redor sao ignorados", () => {
    expect(numeroDaChave(null)).toBeNull();
    expect(numeroDaChave(undefined)).toBeNull();
    expect(numeroDaChave("  " + montar("000041769") + " ")).toBe("41769");
  });
});
