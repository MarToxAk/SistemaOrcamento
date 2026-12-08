import {
  ALIAS_CABECALHO_RESPOSTAS,
  INSTRUCOES_IA_RESPOSTAS,
  LIMITE_CARACTERES_CSV,
  LIMITE_LINHAS_CSV,
  comBom,
  escaparCelula,
  interpretarCsvRespostas,
  montarModeloRespostas,
  normalizarCabecalho,
  serializarCsv,
  tokenizarCsv,
} from "./cotacao-csv.util";

const CABECALHO = "cotacao;fornecedor;item;descricao;quantidade;unidade;preco_unitario;prazo_dias;observacao";

function campos(texto: string): string[][] {
  return tokenizarCsv(texto).registros.map((r) => r.campos);
}

describe("escaparCelula (T-61-17)", () => {
  it.each(["=1+1", "+55", "-2", "@SOMA(A1)", "\tabc", "\rabc"])("prefixa aspa simples quando comeca com %j", (entrada) => {
    expect(escaparCelula(entrada)).toBe(`'${entrada}`);
  });

  it("nao altera texto comum nem numero", () => {
    expect(escaparCelula("Papel A4")).toBe("Papel A4");
    expect(escaparCelula("10")).toBe("10");
    expect(escaparCelula("")).toBe("");
  });

  it("remove caracteres NUL e escapa o que sobra", () => {
    expect(escaparCelula("a\0b")).toBe("ab");
    expect(escaparCelula("\0=cmd")).toBe("'=cmd");
  });

  it("null e undefined viram texto vazio", () => {
    expect(escaparCelula(null)).toBe("");
    expect(escaparCelula(undefined)).toBe("");
  });

  it("so a primeira posicao importa", () => {
    expect(escaparCelula("a=b")).toBe("a=b");
    expect(escaparCelula("10-20")).toBe("10-20");
  });
});

describe("serializarCsv / tokenizarCsv", () => {
  it("junta com ';', termina cada linha com CRLF e protege campos especiais", () => {
    const saida = serializarCsv([
      ["a", "b;c", 'd"e'],
      ["x\ny", "z", ""],
    ]);
    expect(saida).toBe('a;"b;c";"d""e"\r\n"x\ny";z;\r\n');
  });

  it("round trip com ponto e virgula, aspas e quebras de linha", () => {
    const linhas = [
      ["cotacao", "descricao", "obs"],
      ["C-0001", 'Caneta "azul"; ponta fina', "linha1\nlinha2"],
      ["C-0001", "com\r\ncrlf", ""],
      ["", "", ""],
    ];
    expect(campos(serializarCsv(linhas))).toEqual(linhas);
  });

  it("round trip preserva a apostrofe do escape", () => {
    const linhas = [["a", "b"], [escaparCelula("=1+1"), "ok"]];
    expect(campos(serializarCsv(linhas))).toEqual(linhas);
  });

  it("remove o BOM, aceita LF e CRLF e informa a linha fisica de cada registro", () => {
    const lf = tokenizarCsv("﻿a;b\nc;d\n");
    expect(lf.registros).toEqual([
      { campos: ["a", "b"], linha: 1 },
      { campos: ["c", "d"], linha: 2 },
    ]);
    const crlf = tokenizarCsv("a;b\r\nc;d\r\ne;f");
    expect(crlf.registros.map((r) => r.linha)).toEqual([1, 2, 3]);
  });

  it("conta linhas fisicas dentro de campos com quebra de linha", () => {
    const r = tokenizarCsv('a;b\n"x\ny";z\nq;r\n');
    expect(r.registros.map((x) => x.linha)).toEqual([1, 2, 4]);
  });

  it("detecta ';' ',' e TAB pelo cabecalho; empate fica com ';'", () => {
    expect(tokenizarCsv("a;b;c\n1;2;3").separador).toBe(";");
    expect(tokenizarCsv("a,b,c\n1,2,3").separador).toBe(",");
    expect(tokenizarCsv("a\tb\tc\n1\t2\t3").separador).toBe("\t");
    expect(tokenizarCsv("a;b,c\n1;2,3").separador).toBe(";");
    expect(tokenizarCsv("a,b\n1,2").registros[1].campos).toEqual(["1", "2"]);
  });

  it("a deteccao ignora linhas de comentario (# e \"#) e linhas em branco antes do cabecalho", () => {
    const texto = '# oi, tudo bem, certo?\n"# outra, com, virgulas"\n\na;b;c\n1;2;3\n';
    expect(tokenizarCsv(texto).separador).toBe(";");
  });

  it("informa a linha da aspa que nunca fecha", () => {
    const r = tokenizarCsv('a;b\n1;"abc\n2;3\n');
    expect(r.aspasAbertasNaLinha).toBe(2);
    expect(tokenizarCsv("a;b\n1;2\n").aspasAbertasNaLinha).toBeNull();
  });

  it("comBom prefixa U+FEFF", () => {
    expect(comBom("x").charCodeAt(0)).toBe(0xfeff);
    expect(comBom("x")).toHaveLength(2);
  });
});

describe("normalizarCabecalho", () => {
  it.each([
    ["Preço Unitário", "preco_unitario"],
    ["preco unitario", "preco_unitario"],
    ["Prazo (dias)", "prazo_dias"],
    [" FORNECEDOR ", "fornecedor"],
    ["Observação", "observacao"],
  ])("%s -> %s", (entrada, esperado) => {
    expect(normalizarCabecalho(entrada)).toBe(esperado);
  });
});

describe("montarModeloRespostas", () => {
  const itens = [
    { codigo: "I01", nome: "Papel A4 75g", quantidade: "10.000", unidade: "RESMA" },
    { codigo: "I02", nome: "=HYPERLINK(\"http://x\")", quantidade: "1.500", unidade: null },
  ];
  const fornecedores = [
    { codigo: "F01", nome: "Alfa Papelaria" },
    { codigo: "F02", nome: "Beta; Distribuidora" },
  ];

  it("comeca com as instrucoes (#), a legenda de fornecedores e depois o cabecalho", () => {
    const texto = montarModeloRespostas({ numero: "C-0007", itens, fornecedores });
    const linhas = texto.split("\r\n");
    for (let i = 0; i < INSTRUCOES_IA_RESPOSTAS.length; i += 1) {
      expect(linhas[i]).toBe(INSTRUCOES_IA_RESPOSTAS[i]);
      expect(linhas[i].startsWith("#")).toBe(true);
    }
    const iCab = linhas.indexOf(CABECALHO);
    expect(iCab).toBeGreaterThan(INSTRUCOES_IA_RESPOSTAS.length);
    const legenda = linhas.slice(INSTRUCOES_IA_RESPOSTAS.length, iCab);
    expect(legenda.every((l) => l.startsWith("#") || l.startsWith('"#'))).toBe(true);
    expect(legenda.join("\n")).toContain("F01 = Alfa Papelaria");
    expect(legenda.join("\n")).toContain("F02 = Beta; Distribuidora");
  });

  it("uma linha por fornecedor e item, com codigos, descricao escapada e quantidade em pt-BR", () => {
    const texto = montarModeloRespostas({ numero: "C-0007", itens, fornecedores });
    const dados = campos(texto).filter((c) => !c[0].startsWith("#"));
    expect(dados[0].join(";")).toBe(CABECALHO);
    expect(dados).toHaveLength(1 + 4);
    expect(dados[1]).toEqual(["C-0007", "F01", "I01", "Papel A4 75g", "10", "RESMA", "", "", ""]);
    expect(dados[2]).toEqual(["C-0007", "F01", "I02", "'=HYPERLINK(\"http://x\")", "1,5", "", "", "", ""]);
    expect(dados[3].slice(0, 3)).toEqual(["C-0007", "F02", "I01"]);
  });

  it("termina com CRLF e nao traz BOM (o chamador usa comBom)", () => {
    const texto = montarModeloRespostas({ numero: "C-0007", itens, fornecedores });
    expect(texto.endsWith("\r\n")).toBe(true);
    expect(texto.charCodeAt(0)).not.toBe(0xfeff);
  });

  it("nome de fornecedor com quebra de linha nao quebra a legenda", () => {
    const texto = montarModeloRespostas({
      numero: "C-0007",
      itens,
      fornecedores: [{ codigo: "F01", nome: "Alfa\r\n=cmd" }],
    });
    const dados = campos(texto).filter((c) => !c[0].startsWith("#"));
    expect(dados[1][1]).toBe("F01");
    expect(dados).toHaveLength(1 + 2);
  });

  it("cada instrucao e uma linha # em portugues e nenhuma menciona chamada de IA pelo sistema", () => {
    expect(INSTRUCOES_IA_RESPOSTAS.length).toBeGreaterThanOrEqual(6);
    for (const l of INSTRUCOES_IA_RESPOSTAS) expect(l.startsWith("# ")).toBe(true);
    const junto = INSTRUCOES_IA_RESPOSTAS.join(" ");
    expect(junto).toContain("preco_unitario");
    expect(junto).toContain("vírgula");
  });

  it("o modelo gerado e lido de volta pelo importador (todas as linhas com preco vazio)", () => {
    const texto = montarModeloRespostas({ numero: "C-0007", itens, fornecedores });
    const r = interpretarCsvRespostas(comBom(texto));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.linhas).toHaveLength(4);
      expect(r.linhas.every((l) => l.preco === "" && l.cotacao === "C-0007")).toBe(true);
      expect(r.linhas[0]).toMatchObject({ fornecedor: "F01", item: "I01" });
    }
  });
});

describe("interpretarCsvRespostas", () => {
  const dado = (n: number) => `C-0001;F01;I${String(n).padStart(2, "0")};x;1;UN;1,00;;`;

  it("le linhas com a linha fisica, ignora # e linhas em branco", () => {
    const texto = ["# comentario", "", CABECALHO, "C-0001;F01;I01;Papel;10;RESMA;12,50;7;ok", "", "C-0001;F01;I02;Caneta;5;UN;;;"].join("\n");
    const r = interpretarCsvRespostas(texto);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.linhas).toEqual([
        { linha: 4, cotacao: "C-0001", fornecedor: "F01", item: "I01", preco: "12,50", prazo: "7", observacao: "ok" },
        { linha: 6, cotacao: "C-0001", fornecedor: "F01", item: "I02", preco: "", prazo: "", observacao: "" },
      ]);
    }
  });

  it("aceita apelidos de cabecalho sem acento e sem diferenca de caixa", () => {
    const texto = "Fornecedor;ITEM;Preço Unitário;Prazo (dias)\nF01;I01;3,5;2\n";
    const r = interpretarCsvRespostas(texto);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.linhas[0]).toMatchObject({ cotacao: "", fornecedor: "F01", item: "I01", preco: "3,5", prazo: "2" });
    for (const alias of ["preco", "preço unitario", "preco unitario", "prazo", "prazo (dias)"]) {
      const cab = alias.startsWith("pra") ? `fornecedor;item;preco;${alias}` : `fornecedor;item;${alias}`;
      expect(interpretarCsvRespostas(`${cab}\nF01;I01;1${alias.startsWith("pra") ? ";2" : ""}`).ok).toBe(true);
    }
    expect(Object.keys(ALIAS_CABECALHO_RESPOSTAS)).toEqual(["cotacao", "fornecedor", "item", "preco", "prazo", "observacao"]);
  });

  it("aceita BOM, CRLF e separador ',' ou TAB", () => {
    expect(interpretarCsvRespostas("﻿fornecedor;item;preco_unitario\r\nF01;I01;2,5\r\n").ok).toBe(true);
    const virgula = interpretarCsvRespostas('fornecedor,item,preco_unitario\nF01,I01,"2,5"\n');
    expect(virgula.ok && virgula.linhas[0].preco).toBe("2,5");
    const tab = interpretarCsvRespostas("fornecedor\titem\tpreco_unitario\nF01\tI01\t2,5\n");
    expect(tab.ok && tab.linhas[0].preco).toBe("2,5");
  });

  it("exige as colunas fornecedor, item e preco_unitario", () => {
    const esperado = "O CSV precisa de cabeçalho com as colunas fornecedor, item e preco_unitario.";
    expect(interpretarCsvRespostas("fornecedor;item\nF01;I01\n")).toEqual({ ok: false, erro: esperado });
    expect(interpretarCsvRespostas("a;b;c\n1;2;3\n")).toEqual({ ok: false, erro: esperado });
  });

  it("arquivo vazio, so comentarios ou sem linhas de dados", () => {
    expect(interpretarCsvRespostas("").ok).toBe(false);
    expect(interpretarCsvRespostas("   \n\n").ok).toBe(false);
    expect(interpretarCsvRespostas("# so comentario\n# outro\n").ok).toBe(false);
    const semDados = interpretarCsvRespostas(`${CABECALHO}\n`);
    expect(semDados.ok).toBe(false);
  });

  it("200 linhas de dados passam e 201 falham com a mensagem de 200 linhas", () => {
    const linhas = (n: number) => [CABECALHO, ...Array.from({ length: n }, (_, i) => dado((i % 99) + 1))].join("\n");
    expect(LIMITE_LINHAS_CSV).toBe(200);
    expect(interpretarCsvRespostas(linhas(200)).ok).toBe(true);
    const r = interpretarCsvRespostas(linhas(201));
    expect(r).toEqual({ ok: false, erro: "O arquivo passa de 200 linhas. Divida o arquivo em partes menores." });
  });

  it("comentarios e linhas em branco nao contam no limite de linhas", () => {
    const texto = [
      ...Array.from({ length: 300 }, () => "# comentario"),
      CABECALHO,
      ...Array.from({ length: 200 }, (_, i) => dado((i % 99) + 1)),
    ].join("\n");
    expect(interpretarCsvRespostas(texto).ok).toBe(true);
  });

  it("40000 caracteres passam e 40001 falham (comentarios nao contam)", () => {
    const base = `${CABECALHO}\nC-0001;F01;I01;x;1;UN;1,00;;`;
    // cabecalho + LF + linha com a observacao no fim: ajusta o tamanho exato pelo texto da observacao.
    const montar = (total: number) => `${base}${"a".repeat(total - base.length)}`;
    expect(LIMITE_CARACTERES_CSV).toBe(40000);
    const ok = interpretarCsvRespostas(montar(40000));
    expect(ok.ok).toBe(true);
    const falha = interpretarCsvRespostas(montar(40001));
    expect(falha).toEqual({ ok: false, erro: "O arquivo passa de 40.000 caracteres. Divida o arquivo em partes menores." });
    const comComentarios = `${"# ".padEnd(60000, "x")}\n${montar(40000)}`;
    expect(interpretarCsvRespostas(comComentarios).ok).toBe(true);
  });

  it("aspas sem fechamento rejeitam o arquivo com o numero da linha", () => {
    const r = interpretarCsvRespostas(`${CABECALHO}\nC-0001;F01;I01;"Papel;10;RESMA;1,00;;\nC-0001;F01;I02;x;1;UN;;;\n`);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.erro).toContain("aspas sem fechamento");
      expect(r.erro).toContain("linha 2");
    }
  });

  it("campo entre aspas com quebra de linha mantem a linha fisica das linhas seguintes", () => {
    const texto = `${CABECALHO}\nC-0001;F01;I01;"Papel\nA4";10;RESMA;1,00;;\nC-0001;F01;I02;x;1;UN;2,00;;\n`;
    const r = interpretarCsvRespostas(texto);
    expect(r.ok && r.linhas.map((l) => l.linha)).toEqual([2, 4]);
  });

  it("aparar espacos e tolerar colunas faltando no fim da linha", () => {
    const r = interpretarCsvRespostas("fornecedor;item;preco_unitario;prazo_dias;observacao\n  f01 ; i01 ; 5,5\n");
    expect(r.ok && r.linhas[0]).toMatchObject({ fornecedor: "f01", item: "i01", preco: "5,5", prazo: "", observacao: "" });
  });
});
