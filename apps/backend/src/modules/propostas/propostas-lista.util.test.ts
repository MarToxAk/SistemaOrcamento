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

  describe("planilha com TAB", () => {
    it("4 colunas com ITEM: a coluna do numero do item e ignorada", () => {
      const l = umaLinha("1\tBrinquedo A\tUN\t12");
      expect(l).toMatchObject({ nome: "Brinquedo A", unidade: "UN", quantidade: "12" });
      expect(l.erro).toBeUndefined();
    });

    it("linha do pedido real: '3<TAB>Tatame 1m x 1m 20cm<TAB>UN<TAB>48'", () => {
      expect(umaLinha("3\tTatame 1m x 1m 20cm\tUN\t48")).toMatchObject({
        nome: "Tatame 1m x 1m 20cm",
        unidade: "UN",
        quantidade: "48",
      });
    });

    it("3 colunas: nome, unidade, quantidade", () => {
      expect(umaLinha("Tatame 1m x 1m 20cm\tUN\t48")).toMatchObject({
        nome: "Tatame 1m x 1m 20cm",
        unidade: "UN",
        quantidade: "48",
      });
    });

    it("3 colunas: nome, quantidade, unidade", () => {
      expect(umaLinha("Caneta\t10\tCX")).toMatchObject({ nome: "Caneta", quantidade: "10", unidade: "CX" });
    });

    it("3 colunas com unidade conhecida antes do nome troca as duas", () => {
      expect(umaLinha("CX\tCaneta azul\t10")).toMatchObject({ nome: "Caneta azul", quantidade: "10", unidade: "CX" });
    });

    it("2 colunas por TAB: nome e quantidade", () => {
      expect(umaLinha("Caneta\t10")).toMatchObject({ nome: "Caneta", quantidade: "10" });
    });

    it("colunas vazias no fim sao descartadas", () => {
      expect(umaLinha("Caneta\t10\t\t")).toMatchObject({ nome: "Caneta", quantidade: "10" });
    });

    it("TAB com uma unica coluna cai nas regras de texto livre", () => {
      expect(umaLinha("Caneta 10\t")).toMatchObject({ nome: "Caneta", quantidade: "10" });
    });

    it("inteiro na primeira coluna com menos de 4 colunas NAO e tratado como ITEM", () => {
      // 3 colunas: o 2 e a unica coluna numerica (quantidade), nao um numero de item.
      expect(umaLinha("2\tCaneta\tUN")).toMatchObject({ nome: "Caneta", quantidade: "2", unidade: "UN" });
    });

    it("5 ou mais colunas e erro de colunas demais", () => {
      const l = umaLinha("1\tBrinquedo A\tUN\t12\textra");
      expect(l.erro).toContain("colunas demais");
      expect(l.quantidade).toBeUndefined();
    });

    it("4 colunas cuja primeira nao e inteira e erro de colunas demais", () => {
      expect(umaLinha("A1\tBrinquedo A\tUN\t12").erro).toContain("colunas demais");
      expect(umaLinha("1,5\tBrinquedo A\tUN\t12").erro).toContain("colunas demais");
    });

    it("duas colunas numericas e erro", () => {
      const l = umaLinha("Caneta\t10\t20");
      expect(l.erro).toContain("numerica");
      expect(l.quantidade).toBeUndefined();
    });

    it("nenhuma coluna numerica e erro", () => {
      const l = umaLinha("Caneta\tazul");
      expect(l.erro).toContain("quantidade");
      expect(l.quantidade).toBeUndefined();
    });

    it("unidade com mais de 10 caracteres e erro", () => {
      const l = umaLinha("Caneta\t10\tCAIXA GRANDE");
      expect(l.erro).toContain("unidade longa demais");
      expect(l.quantidade).toBeUndefined();
    });

    it("milhar ambiguo numa coluna de planilha e erro", () => {
      const l = umaLinha("1\tParafuso\tUN\t1.000");
      expect(l.erro).toContain("milhar");
      expect(l.quantidade).toBeUndefined();
    });
  });

  describe("cabecalho", () => {
    it("'ITEM<TAB>MATERIAL<TAB>UNIDADE<TAB>QUANTIDADE' e ignorada, sem erro", () => {
      const l = umaLinha("ITEM\tMATERIAL\tUNIDADE\tQUANTIDADE");
      expect(l.ignorada).toBe(true);
      expect(l.erro).toBeUndefined();
    });

    it("compara sem acento e sem diferenciar maiuscula, tambem com ponto e virgula", () => {
      expect(umaLinha("Descrição; Qtd").ignorada).toBe(true);
      expect(umaLinha("item\tdescricao\tund\tqtde").ignorada).toBe(true);
    });

    it("conta em ignoradas, nao em invalidas", () => {
      const a = analisarListaProposta("ITEM\tMATERIAL\tUNIDADE\tQUANTIDADE\n1\tCaneta\tUN\t5");
      expect(a.ignoradas).toBe(1);
      expect(a.invalidas).toBe(0);
      expect(a.validas).toBe(1);
    });

    it("uma unica palavra de cabecalho nao basta (pode ser um item)", () => {
      expect(umaLinha("Material; 10")).toMatchObject({ nome: "Material", quantidade: "10" });
    });

    it("coluna numerica impede que a linha seja tratada como cabecalho", () => {
      const l = umaLinha("Item\tQuantidade\t10");
      expect(l.ignorada).toBeUndefined();
    });
  });

  describe("colagem completa de planilha de brinquedos", () => {
    const colagem = [
      "ITEM\tMATERIAL\tUNIDADE\tQUANTIDADE",
      "1\tBola de borracha\tUN\t12",
      "2\tTatame 1m x 1m 20cm\tUN\t48",
      "",
      "3\tCorda de pular\tUN\t20",
      "4\tPiao de madeira\tUN\t1.000",
      "5\tQuebra-cabeca 100 pecas\tCX\t8",
      "   ",
      "6\tBlocos de montar\tKIT\t15",
      "7\tMassa de modelar\tCX\t2,5",
      "8\tBambole\tUN\t30",
      "Peteca\tUN\t",
      "10\tBoliche infantil\tJG\t6",
      "11\tJogo da memoria\tUN\t25",
      "12\tTunel de tecido\tUN\t4",
    ].join("\r\n");

    it("conta validas, ignoradas e invalidas e preserva a numeracao de linha", () => {
      const a = analisarListaProposta(colagem);
      expect(a.linhas).toHaveLength(13);
      expect(a.ignoradas).toBe(1);
      expect(a.invalidas).toBe(2); // 1.000 (milhar ambiguo) e "Peteca" (sem coluna numerica)
      expect(a.validas).toBe(10);
      expect(a.linhas[0].ignorada).toBe(true);
      expect(a.linhas[0].linha).toBe(1);
      // linha 4 e vazia, linha 8 so tem espacos: nao entram na saida e nao deslocam a numeracao.
      expect(a.linhas.map((l) => l.linha)).toEqual([1, 2, 3, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15]);
      const piao = a.linhas.find((l) => l.textoOriginal.includes("Piao"));
      expect(piao?.erro).toContain("milhar");
      const peteca = a.linhas.find((l) => l.textoOriginal.includes("Peteca"));
      expect(peteca?.erro).toBeDefined();
      const massa = a.linhas.find((l) => l.textoOriginal.includes("Massa"));
      expect(massa).toMatchObject({ quantidade: "2.5", unidade: "CX", nome: "Massa de modelar" });
    });
  });

  describe("limites e entrada hostil", () => {
    it("250 linhas devolvem 250 entradas (o limite de 200 e do servico)", () => {
      const texto = Array.from({ length: 250 }, (_, i) => `Item ${i + 1}; 1`).join("\n");
      const a = analisarListaProposta(texto);
      expect(a.linhas).toHaveLength(250);
      expect(a.validas).toBe(250);
    });

    it("20000 caracteres sem quebra de linha processam em menos de 200 ms", () => {
      for (const texto of ["a".repeat(20000), "1".repeat(20000), "a ".repeat(10000), "1,".repeat(10000)]) {
        const inicio = Date.now();
        const a = analisarListaProposta(texto);
        expect(Date.now() - inicio).toBeLessThan(200);
        expect(a.linhas).toHaveLength(1);
        expect(a.linhas[0].erro).toBeDefined();
      }
    });

    it("5000 repeticoes de ';' processam rapido e nao estouram", () => {
      const inicio = Date.now();
      const a = analisarListaProposta(";".repeat(5000));
      expect(Date.now() - inicio).toBeLessThan(200);
      expect(a.linhas).toHaveLength(1);
      expect(a.linhas[0].erro).toBeDefined();
      const b = analisarListaProposta("a;".repeat(5000));
      expect(b.linhas).toHaveLength(1);
      expect(b.linhas[0].erro).toContain("colunas demais");
    });

    it("5000 TABs processam rapido", () => {
      const inicio = Date.now();
      const a = analisarListaProposta(`x${"\t".repeat(5000)}x`);
      expect(Date.now() - inicio).toBeLessThan(200);
      expect(a.linhas[0].erro).toContain("colunas demais");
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
