import {
  LIMITE_MENSAGEM_CARACTERES,
  formatarQuantidade,
  limparLinhaUnica,
  montarAssuntoCotacao,
  montarAssuntoPedido,
  montarMensagemCotacao,
  montarMensagemPedido,
  textoParaHtml,
} from "./cotacao-mensagem.util";

const base = {
  lojaNome: "Bom Custo Papelaria",
  numeroCotacao: "C-0007",
  fornecedorNome: "Distribuidora Alfa",
  planilhaAnexada: false,
};

describe("formatarQuantidade", () => {
  it.each([
    [10, "10"],
    [2.5, "2,5"],
    [0.125, "0,125"],
    [3.0, "3"],
    [1000, "1000"],
    [0.0004, "0"],
    [1.2346, "1,235"],
    [Number.NaN, "0"],
  ])("%p vira %p", (entrada, esperado) => {
    expect(formatarQuantidade(entrada)).toBe(esperado);
  });
});

describe("limparLinhaUnica", () => {
  it("remove CR, LF e controles e colapsa espacos", () => {
    expect(limparLinhaUnica("A\r\nBcc: x@y.z\u0000  B\tC")).toBe("A Bcc: x@y.z B C");
  });
  it("limita o tamanho", () => {
    expect(limparLinhaUnica("x".repeat(300), 150)).toHaveLength(150);
  });
  it("aceita nulo", () => {
    expect(limparLinhaUnica(null)).toBe("");
  });
});

describe("textoParaHtml", () => {
  it("escapa e troca quebras de linha por <br>", () => {
    expect(textoParaHtml(`a & b <c> "d" 'e'\nlinha2\r\nlinha3`)).toBe(
      "a &amp; b &lt;c&gt; &quot;d&quot; &#39;e&#39;<br>linha2<br>linha3",
    );
  });
});

describe("montarMensagemCotacao (D-13)", () => {
  it("lista itens numerados com quantidade pt-BR, saudacao, loja e numero", () => {
    const msg = montarMensagemCotacao({
      ...base,
      itens: [
        { nome: "Papel A4 75g", quantidade: 10, unidade: "UN" },
        { nome: "Fita adesiva", quantidade: 2.5, unidade: "CX" },
      ],
    });
    expect(msg).toContain("1) Papel A4 75g - 10 UN");
    expect(msg).toContain("2) Fita adesiva - 2,5 CX");
    expect(msg).toContain("Distribuidora Alfa");
    expect(msg).toContain("Bom Custo Papelaria");
    expect(msg).toContain("C-0007");
  });

  it("inclui o link so quando informado e cita a planilha so quando anexada", () => {
    const itens = [{ nome: "Caneta", quantidade: 1, unidade: "UN" }];
    const sem = montarMensagemCotacao({ ...base, itens });
    expect(sem).not.toContain("http");
    expect(sem).not.toMatch(/planilha/i);

    const com = montarMensagemCotacao({
      ...base,
      itens,
      linkUrl: "https://loja.exemplo.test/cotacao/abc",
      planilhaAnexada: true,
    });
    expect(com).toContain("https://loja.exemplo.test/cotacao/abc");
    expect(com).toMatch(/planilha/i);
  });

  it("item sem unidade nao deixa espaco sobrando", () => {
    const msg = montarMensagemCotacao({ ...base, itens: [{ nome: "Caneta", quantidade: 3 }] });
    expect(msg).toContain("1) Caneta - 3\n");
  });

  it("nunca passa de 3500 caracteres, corta em linha inteira e avisa quantos itens faltam", () => {
    const itens = Array.from({ length: 200 }, (_, i) => ({
      nome: `Produto numero ${i + 1} com nome razoavelmente longo para ocupar espaco`,
      quantidade: i + 1,
      unidade: "UN",
    }));
    const msg = montarMensagemCotacao({
      ...base,
      itens,
      linkUrl: "https://loja.exemplo.test/cotacao/abc",
      planilhaAnexada: true,
    });
    expect(msg.length).toBeLessThanOrEqual(LIMITE_MENSAGEM_CARACTERES);
    const m = msg.match(/\.\.\. e mais (\d+) itens \(veja o link ou a planilha\)/);
    expect(m).not.toBeNull();
    const restantes = Number(m![1]);
    const mostrados = msg.split("\n").filter((l) => /^\d+\) /.test(l));
    expect(mostrados.length + restantes).toBe(200);
    // nenhuma linha cortada ao meio: cada linha de item termina na unidade
    for (const linha of mostrados) expect(linha).toMatch(/ - \d+ UN$/);
    // o link e o rodape continuam presentes
    expect(msg).toContain("https://loja.exemplo.test/cotacao/abc");
    expect(msg.trimEnd().endsWith("Obrigado!")).toBe(true);
  });

  it("no limite exato nao trunca (fronteira)", () => {
    const itens = Array.from({ length: 5 }, (_, i) => ({ nome: `Item ${i}`, quantidade: 1, unidade: "UN" }));
    const msg = montarMensagemCotacao({ ...base, itens });
    expect(msg).not.toContain("e mais");
  });

  it("nome com quebra de linha nao cria linhas falsas de item", () => {
    const msg = montarMensagemCotacao({
      ...base,
      itens: [{ nome: "Caneta\n2) Item falso - 99 UN", quantidade: 1, unidade: "UN" }],
    });
    expect(msg.split("\n").filter((l) => /^\d+\) /.test(l))).toHaveLength(1);
  });

  it("so carrega nome, quantidade e unidade: campos internos extras nao aparecem no texto", () => {
    const itemComExtras = {
      nome: "Caneta",
      quantidade: 1,
      unidade: "UN",
      ultimoPrecoPago: 7.77,
      custo: 3.33,
      outrosFornecedores: ["Concorrente Beta"],
    } as unknown as { nome: string; quantidade: number; unidade: string };
    const msg = montarMensagemCotacao({ ...base, itens: [itemComExtras] });
    expect(msg).not.toContain("7,77");
    expect(msg).not.toContain("7.77");
    expect(msg).not.toContain("3,33");
    expect(msg).not.toContain("Concorrente Beta");
  });
});

describe("montarAssuntoCotacao / montarAssuntoPedido", () => {
  it("devolvem uma linha de no maximo 150 caracteres sem controles", () => {
    const a = montarAssuntoCotacao({ lojaNome: `Loja\r\nBcc: x@y.z ${"x".repeat(300)}`, numeroCotacao: "C-0001" });
    expect(a).not.toMatch(/[\r\n\u0000-\u001f]/);
    expect(a.length).toBeLessThanOrEqual(150);
    expect(a).toContain("C-0001");

    const p = montarAssuntoPedido({ lojaNome: "Loja\nX", numeroPedido: "PC-0002" });
    expect(p).toBe("Pedido de compra PC-0002 - Loja X");
  });

  it("assunto da cotacao tem o formato esperado", () => {
    expect(montarAssuntoCotacao({ lojaNome: "Bom Custo", numeroCotacao: "C-0007" })).toBe("Cotação C-0007 - Bom Custo");
  });
});

describe("montarMensagemPedido (D-18)", () => {
  const pedido = {
    lojaNome: "Bom Custo Papelaria",
    numeroPedido: "PC-0003",
    fornecedorNome: "Distribuidora Alfa",
    itens: [
      { nome: "Papel A4 75g", quantidade: 10, unidade: "UN", precoUnitario: "R$ 2,50", totalLinha: "R$ 25,00" },
      { nome: "Fita adesiva", quantidade: 2.5, unidade: "CX", precoUnitario: "R$ 4,00", totalLinha: "R$ 10,00" },
    ],
    total: "R$ 35,00",
  };

  it("lista quantidade, preco unitario, total da linha e o total geral", () => {
    const msg = montarMensagemPedido(pedido);
    expect(msg).toContain("1) Papel A4 75g - 10 UN x R$ 2,50 = R$ 25,00");
    expect(msg).toContain("2) Fita adesiva - 2,5 CX x R$ 4,00 = R$ 10,00");
    expect(msg).toContain("Total do pedido: R$ 35,00");
    expect(msg).toContain("PC-0003");
    expect(msg).toContain("Bom Custo Papelaria");
  });

  it("nao promete pagamento nem prazo de entrega", () => {
    const msg = montarMensagemPedido(pedido);
    expect(msg).not.toMatch(/pagamento|prazo|entrega|pagar|boleto|pix|vencimento/i);
  });

  it("respeita o limite de caracteres com muitos itens", () => {
    const itens = Array.from({ length: 150 }, (_, i) => ({
      nome: `Produto ${i + 1} descricao longa para ocupar bastante espaco`,
      quantidade: 1,
      unidade: "UN",
      precoUnitario: "R$ 10,00",
      totalLinha: "R$ 10,00",
    }));
    const msg = montarMensagemPedido({ ...pedido, itens, total: "R$ 1.500,00" });
    expect(msg.length).toBeLessThanOrEqual(LIMITE_MENSAGEM_CARACTERES);
    expect(msg).toContain("Total do pedido: R$ 1.500,00");
    expect(msg).toMatch(/\.\.\. e mais \d+ itens/);
  });
});
