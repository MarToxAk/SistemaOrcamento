import { analisarListaProposta } from "./propostas-lista.util";

/** Atalho: analisa uma unica linha e devolve a primeira entrada. */
function umaLinha(texto: string) {
  const analise = analisarListaProposta(texto);
  expect(analise.linhas).toHaveLength(1);
  return analise.linhas[0];
}

describe("propostas-lista.util (P56-L1)", () => {
  describe("entrada vazia ou invalida", () => {
    it("texto vazio devolve analise vazia", () => {
      expect(analisarListaProposta("")).toEqual({ linhas: [], validas: 0, invalidas: 0, ignoradas: 0 });
    });

    it("nunca lanca para entradas que nao sao string", () => {
      const vazia = { linhas: [], validas: 0, invalidas: 0, ignoradas: 0 };
      expect(analisarListaProposta(undefined as unknown as string)).toEqual(vazia);
      expect(analisarListaProposta(null as unknown as string)).toEqual(vazia);
      expect(analisarListaProposta(42 as unknown as string)).toEqual(vazia);
      expect(analisarListaProposta({} as unknown as string)).toEqual(vazia);
    });

    it("so espacos e quebras de linha nao geram entradas", () => {
      expect(analisarListaProposta("   \n\n \t \r\n").linhas).toEqual([]);
    });
  });

  describe("ponto e virgula", () => {
    it("'nome; quantidade'", () => {
      const l = umaLinha("Caneta; 10");
      expect(l).toMatchObject({ linha: 1, textoOriginal: "Caneta; 10", nome: "Caneta", quantidade: "10" });
      expect(l.erro).toBeUndefined();
      expect(l.unidade).toBeUndefined();
    });

    it("'nome; quantidade; unidade' (unidade em maiuscula)", () => {
      const l = umaLinha("Caneta; 10; cx");
      expect(l).toMatchObject({ nome: "Caneta", quantidade: "10", unidade: "CX" });
      expect(l.erro).toBeUndefined();
    });

    it("mais de tres colunas e erro", () => {
      const l = umaLinha("Caneta; 10; UN; extra");
      expect(l.erro).toContain("colunas demais");
      expect(l.quantidade).toBeUndefined();
    });

    it("quantidade zero ou acima do limite e erro de intervalo", () => {
      for (const texto of ["Caneta; 0", "Caneta; 20000"]) {
        const l = umaLinha(texto);
        expect(l.erro).toContain("fora do intervalo");
        expect(l.quantidade).toBeUndefined();
      }
    });
  });

  describe("numero no inicio ou no fim", () => {
    it("'Caneta 10' (numero no fim)", () => {
      expect(umaLinha("Caneta 10")).toMatchObject({ nome: "Caneta", quantidade: "10" });
    });

    it("'10 Caneta' (numero no inicio)", () => {
      expect(umaLinha("10 Caneta")).toMatchObject({ nome: "Caneta", quantidade: "10" });
    });

    it("pedido real: 'Tatame 1m x 1m 20cm, 48 un' (virgula antes do numero e unidade conhecida)", () => {
      const l = umaLinha("Tatame 1m x 1m 20cm, 48 un");
      expect(l).toMatchObject({ nome: "Tatame 1m x 1m 20cm", quantidade: "48", unidade: "UN" });
      expect(l.erro).toBeUndefined();
    });

    it("virgula decimal vira ponto canonico: '2,5 resma de papel'", () => {
      const l = umaLinha("2,5 resma de papel");
      expect(l.quantidade).toBe("2.5");
      expect(l.erro).toBeUndefined();
      expect(l.nome).toContain("papel");
    });

    it("unidade conhecida logo depois do numero inicial: '10 cx lapis'", () => {
      expect(umaLinha("10 cx lapis")).toMatchObject({ nome: "lapis", quantidade: "10", unidade: "CX" });
    });

    it("ponto decimal com 1 ou 2 casas e aceito; zeros a direita sao tirados", () => {
      expect(umaLinha("Fita; 2.5").quantidade).toBe("2.5");
      expect(umaLinha("Fita; 2.25").quantidade).toBe("2.25");
      expect(umaLinha("Fita; 2,50").quantidade).toBe("2.5");
      expect(umaLinha("Fita; 0,001").quantidade).toBe("0.001");
      expect(umaLinha("Fita; 10000").quantidade).toBe("10000");
    });

    it("espacos internos repetidos no nome sao colapsados", () => {
      expect(umaLinha("Caneta    azul    fina; 3").nome).toBe("Caneta azul fina");
    });

    it("dois numeros ambiguos ('10 Caneta 2') ficam marcados e sem quantidade", () => {
      const l = umaLinha("10 Caneta 2");
      expect(l.erro).toContain("dois numeros");
      expect(l.quantidade).toBeUndefined();
    });

    it("ponto de milhar ambiguo ('1.000 parafusos') fica marcado e sem quantidade", () => {
      const l = umaLinha("1.000 parafusos");
      expect(l.erro).toContain("milhar");
      expect(l.quantidade).toBeUndefined();
    });

    it("ponto de milhar ambiguo tambem em 'nome; 12.500'", () => {
      const l = umaLinha("Parafuso; 12.500");
      expect(l.erro).toContain("milhar");
      expect(l.quantidade).toBeUndefined();
    });

    it("sem quantidade ('Caneta') e erro", () => {
      const l = umaLinha("Caneta");
      expect(l.erro).toContain("quantidade");
      expect(l.quantidade).toBeUndefined();
    });

    it("so numero ('123') e erro de nome", () => {
      const l = umaLinha("123");
      expect(l.erro).toContain("nome");
    });

    it("numero e unidade sem nome ('10 un') e erro de nome", () => {
      expect(umaLinha("10 un").erro).toContain("nome");
    });
  });

  describe("nome", () => {
    it("nome de ate 200 caracteres passa; 201 e erro", () => {
      expect(umaLinha(`${"a".repeat(200)}; 1`).erro).toBeUndefined();
      const l = umaLinha(`${"a".repeat(201)}; 1`);
      expect(l.erro).toContain("200");
      expect(l.nome).toBeUndefined();
    });

    it("HTML no nome volta cru (o escape e do render)", () => {
      expect(umaLinha("<b>x</b>; 2").nome).toBe("<b>x</b>");
    });
  });

  describe("linhas", () => {
    it("linhas vazias sao ignoradas e a numeracao original e preservada", () => {
      const a = analisarListaProposta("Caneta; 10\n\n   \nLapis; 5\nBorracha");
      expect(a.linhas.map((l) => l.linha)).toEqual([1, 4, 5]);
      expect(a.validas).toBe(2);
      expect(a.invalidas).toBe(1);
      expect(a.ignoradas).toBe(0);
    });

    it("aceita CRLF, CR e LF", () => {
      const a = analisarListaProposta("Caneta; 10\r\nLapis; 5\rBorracha; 2\nCola; 1");
      expect(a.linhas.map((l) => l.nome)).toEqual(["Caneta", "Lapis", "Borracha", "Cola"]);
      expect(a.linhas.map((l) => l.linha)).toEqual([1, 2, 3, 4]);
      expect(a.validas).toBe(4);
    });
  });
});
