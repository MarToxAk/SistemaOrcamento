import * as ExcelJS from "exceljs";

import {
  LIMITE_BYTES_XLSX,
  LIMITE_COLUNAS_XLSX,
  LIMITE_LINHAS_XLSX,
  LIMITE_TEXTO_CELULA,
  NOME_ABA_COTACAO,
  NOME_ABA_INSTRUCOES,
  TEMPO_LIMITE_XLSX_MS,
  comTimeout,
  inspecionarZip,
  lerPlanilhaRespostas,
  montarPlanilhaModelo,
} from "./cotacao-planilha.util";

const ITENS = [
  { codigo: "I01", nome: "Papel A4 75g", quantidade: "10.000", unidade: "UN" },
  { codigo: "I02", nome: "Caneta azul", quantidade: "1.500", unidade: "CX" },
  { codigo: "I03", nome: "Grampo 26/6", quantidade: "3.000", unidade: null },
];

async function modelo(extra: Partial<Parameters<typeof montarPlanilhaModelo>[0]> = {}): Promise<Buffer> {
  return montarPlanilhaModelo({
    numero: "C-0007",
    empresaNome: "Bom Custo",
    fornecedor: { codigo: "F01", nome: "Alfa Papelaria" },
    itens: ITENS,
    ...extra,
  });
}

/** Abre um .xlsx gerado e devolve o workbook para editar e regravar (cada teste monta seu proprio arquivo). */
async function abrir(buf: Buffer): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as Parameters<typeof wb.xlsx.load>[0]);
  return wb;
}

async function gravar(wb: ExcelJS.Workbook): Promise<Buffer> {
  return Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

/** Zip minimo so com diretorio central (sem dados): serve para provar que a inspecao rejeita antes de parsear. */
function zipFalso(entradas: Array<{ nome: string; tamanho?: number; flags?: number }>): Buffer {
  const centrais: Buffer[] = [];
  for (const e of entradas) {
    const nome = Buffer.from(e.nome, "utf8");
    const c = Buffer.alloc(46 + nome.length);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(e.flags ?? 0, 8);
    c.writeUInt32LE(e.tamanho ?? 10, 24);
    c.writeUInt16LE(nome.length, 28);
    nome.copy(c, 46);
    centrais.push(c);
  }
  const central = Buffer.concat(centrais);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entradas.length, 8);
  eocd.writeUInt16LE(entradas.length, 10);
  eocd.writeUInt32LE(central.length, 12);
  eocd.writeUInt32LE(0, 16);
  return Buffer.concat([central, eocd]);
}

describe("inspecionarZip", () => {
  it("aceita uma planilha gerada por montarPlanilhaModelo", async () => {
    const r = inspecionarZip(await modelo());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.entradas).toBeGreaterThan(3);
  });

  it("recusa buffer curto e bytes sem registro de fim de diretorio", () => {
    expect(inspecionarZip(Buffer.alloc(10)).ok).toBe(false);
    expect(inspecionarZip(Buffer.from("isto nao e um zip, e so um texto comprido o bastante")).ok).toBe(false);
  });

  it("recusa mais de 40 entradas", () => {
    const r = inspecionarZip(zipFalso(Array.from({ length: 41 }, (_, i) => ({ nome: `p${i}.xml` }))));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toMatch(/entradas demais/);
    expect(inspecionarZip(zipFalso(Array.from({ length: 40 }, (_, i) => ({ nome: `p${i}.xml` })))).ok).toBe(true);
  });

  it("recusa entrada acima de 3 MiB declarados e total acima de 5 MiB", () => {
    const grande = inspecionarZip(zipFalso([{ nome: "a.xml", tamanho: 3 * 1024 * 1024 + 1 }]));
    expect(grande.ok).toBe(false);
    expect(inspecionarZip(zipFalso([{ nome: "a.xml", tamanho: 3 * 1024 * 1024 }])).ok).toBe(true);
    const total = inspecionarZip(
      zipFalso([
        { nome: "a.xml", tamanho: 2 * 1024 * 1024 },
        { nome: "b.xml", tamanho: 2 * 1024 * 1024 },
        { nome: "c.xml", tamanho: 2 * 1024 * 1024 },
      ]),
    );
    expect(total.ok).toBe(false);
    if (!total.ok) expect(total.erro).toMatch(/descompactado/);
  });

  it("recusa entrada criptografada", () => {
    const r = inspecionarZip(zipFalso([{ nome: "a.xml", flags: 0x1 }]));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toMatch(/senha/);
  });

  it("recusa nomes com .. ou iniciados por /", () => {
    expect(inspecionarZip(zipFalso([{ nome: "../fora.xml" }])).ok).toBe(false);
    expect(inspecionarZip(zipFalso([{ nome: "/etc/passwd" }])).ok).toBe(false);
    expect(inspecionarZip(zipFalso([{ nome: "xl/workbook.xml" }])).ok).toBe(true);
  });
});

describe("montarPlanilhaModelo", () => {
  it("cria a aba Cotacao com cabecalho, uma linha por item e as tres ultimas colunas vazias", async () => {
    const wb = await abrir(await modelo());
    const aba = wb.getWorksheet(NOME_ABA_COTACAO)!;
    expect(aba.getRow(1).values).toEqual([
      undefined,
      "cotacao",
      "fornecedor",
      "item",
      "descricao",
      "quantidade",
      "unidade",
      "preco_unitario",
      "prazo_dias",
      "observacao",
    ]);
    expect(aba.rowCount).toBe(1 + ITENS.length);
    const l2 = aba.getRow(2);
    expect([l2.getCell(1).value, l2.getCell(2).value, l2.getCell(3).value, l2.getCell(4).value]).toEqual([
      "C-0007",
      "F01",
      "I01",
      "Papel A4 75g",
    ]);
    expect(l2.getCell(5).value).toBe(10);
    expect(aba.getRow(3).getCell(5).value).toBe(1.5);
    expect(aba.getRow(4).getCell(6).value).toBe("");
    for (const n of [2, 3, 4]) {
      for (const c of [7, 8, 9]) expect(aba.getRow(n).getCell(c).value).toBeNull();
    }
  });

  it("formata o preco com 2 a 4 casas e congela o cabecalho", async () => {
    const wb = await abrir(await modelo());
    const aba = wb.getWorksheet(NOME_ABA_COTACAO)!;
    expect(aba.getRow(2).getCell(7).numFmt).toBe("#,##0.00##");
    expect(aba.getRow(4).getCell(7).numFmt).toBe("#,##0.00##");
    expect(aba.getRow(2).getCell(5).numFmt).toBe("0.###");
    expect(aba.getRow(2).getCell(8).numFmt).toBe("0");
    expect(aba.views[0]).toEqual(expect.objectContaining({ state: "frozen", ySplit: 1 }));
  });

  it("cria a aba Instrucoes em portugues para o fornecedor", async () => {
    const wb = await abrir(await modelo());
    const aba = wb.getWorksheet(NOME_ABA_INSTRUCOES)!;
    const texto: string[] = [];
    aba.eachRow((l) => texto.push(String(l.getCell(1).value)));
    const todo = texto.join("\n");
    expect(todo).toContain("preco_unitario, prazo_dias e observacao");
    expect(todo).toContain("Não altere");
    expect(todo).toContain("devolva");
    expect(todo).toContain("Alfa Papelaria");
  });

  it("prefixa com apostrofo texto que comeca com = + - @ TAB ou CR (T-61-28)", async () => {
    const itens = ["=1+1", "+cmd", "-2", "@SUM(A1)", "\tx", "\rx"].map((nome, i) => ({
      codigo: `I0${i + 1}`,
      nome,
      quantidade: "1.000",
      unidade: "=UN",
    }));
    const wb = await abrir(await modelo({ itens, fornecedor: { codigo: "F01", nome: "=HYPERLINK(1)" } }));
    const aba = wb.getWorksheet(NOME_ABA_COTACAO)!;
    for (let i = 0; i < itens.length; i += 1) {
      const valor = String(aba.getRow(i + 2).getCell(4).value);
      expect(valor.startsWith("'")).toBe(true);
      // TAB e CR sobrevivem ao ciclo xml com espaco normalizado; o apostrofo na frente e o que importa
      if (!/^[\t\r]/.test(itens[i].nome)) expect(valor).toBe(`'${itens[i].nome}`);
    }
    expect(aba.getRow(2).getCell(6).value).toBe("'=UN");
    const instr = wb.getWorksheet(NOME_ABA_INSTRUCOES)!;
    expect(String(instr.getRow(1).getCell(1).value)).toContain("'=HYPERLINK(1)");
    // nenhuma celula de texto fica com formula
    wb.eachSheet((s) =>
      s.eachRow((l) =>
        l.eachCell((c) => {
          expect(typeof c.value === "object" && c.value !== null && "formula" in c.value).toBe(false);
        }),
      ),
    );
  });

  it("contem so o fornecedor pedido e nenhum preco preenchido", async () => {
    const wb = await abrir(await modelo({ fornecedor: { codigo: "F01", nome: "Alfa Papelaria" } }));
    const aba = wb.getWorksheet(NOME_ABA_COTACAO)!;
    const fornecedores = new Set<unknown>();
    aba.eachRow((l, n) => {
      if (n > 1) {
        fornecedores.add(l.getCell(2).value);
        expect(l.getCell(7).value).toBeNull();
      }
    });
    expect([...fornecedores]).toEqual(["F01"]);
    expect((await modelo()).toString("latin1")).not.toContain("Beta");
  });
});

describe("lerPlanilhaRespostas", () => {
  async function preenchida(precos: Array<unknown>, extra?: (aba: ExcelJS.Worksheet) => void): Promise<Buffer> {
    const wb = await abrir(await modelo());
    const aba = wb.getWorksheet(NOME_ABA_COTACAO)!;
    precos.forEach((p, i) => {
      if (p !== undefined) aba.getRow(i + 2).getCell(7).value = p as ExcelJS.CellValue;
    });
    extra?.(aba);
    return gravar(wb);
  }

  it("round trip: preco numerico 12.5 e texto \"12,50\" viram LinhaBruta com linha fisica e codigos", async () => {
    const r = await lerPlanilhaRespostas(await preenchida([12.5, "12,50", undefined]));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.linhas).toHaveLength(3);
    expect(r.linhas[0]).toEqual({
      linha: 2,
      cotacao: "C-0007",
      fornecedor: "F01",
      item: "I01",
      preco: "12.5",
      prazo: "",
      observacao: "",
    });
    expect(r.linhas[1]).toEqual(expect.objectContaining({ linha: 3, item: "I02", preco: "12,50" }));
    expect(r.linhas[2]).toEqual(expect.objectContaining({ linha: 4, item: "I03", preco: "" }));
    expect(r.errosLinha).toEqual([]);
  });

  it("le prazo e observacao preenchidos", async () => {
    const buf = await preenchida([9.9], (aba) => {
      aba.getRow(2).getCell(8).value = 7;
      aba.getRow(2).getCell(9).value = "entrega em 7 dias";
    });
    const r = await lerPlanilhaRespostas(buf);
    expect(r.ok && r.linhas[0]).toEqual(expect.objectContaining({ prazo: "7", observacao: "entrega em 7 dias" }));
  });

  it("rejeita acima de 60000 bytes antes de qualquer inspecao e aceita exatamente 60000 no limite de bytes", async () => {
    expect(LIMITE_BYTES_XLSX).toBe(60000);
    const acima = await lerPlanilhaRespostas(Buffer.alloc(LIMITE_BYTES_XLSX + 1));
    expect(acima.ok).toBe(false);
    if (!acima.ok) expect(acima.erro).toMatch(/passa de 60 KB/);
    // 60000 bytes passam do limite de bytes e so falham depois, na inspecao do zip (outra mensagem)
    const no = await lerPlanilhaRespostas(Buffer.alloc(LIMITE_BYTES_XLSX));
    expect(no.ok).toBe(false);
    if (!no.ok) expect(no.erro).not.toMatch(/passa de 60 KB/);
  });

  it("rejeita bytes que nao sao zip", async () => {
    const r = await lerPlanilhaRespostas(Buffer.from("cotacao;fornecedor;item\r\nC-0007;F01;I01\r\n".repeat(3)));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toMatch(/não é uma planilha/);
  });

  it("rejeita uma declaracao de 10 MiB montada a mao sem chamar o parser", async () => {
    const r = await lerPlanilhaRespostas(zipFalso([{ nome: "xl/worksheets/sheet1.xml", tamanho: 10 * 1024 * 1024 }]));
    expect(r.ok).toBe(false);
    // so a inspecao do zip produz esta mensagem; o exceljs diria "não é uma planilha"
    if (!r.ok) expect(r.erro).toMatch(/grande demais depois de descompactada/);
  });

  it("rejeita pasta de trabalho vazia", async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet(NOME_ABA_COTACAO);
    const r = await lerPlanilhaRespostas(await gravar(wb));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toMatch(/vazia/);
  });

  it("rejeita planilha so com cabecalho e cabecalho sem as colunas obrigatorias", async () => {
    const wb1 = new ExcelJS.Workbook();
    wb1.addWorksheet(NOME_ABA_COTACAO).addRow(["fornecedor", "item", "preco_unitario"]);
    const r1 = await lerPlanilhaRespostas(await gravar(wb1));
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.erro).toMatch(/não tem linhas/);

    const wb2 = new ExcelJS.Workbook();
    wb2.addWorksheet(NOME_ABA_COTACAO).addRow(["a", "b", "c"]);
    const r2 = await lerPlanilhaRespostas(await gravar(wb2));
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.erro).toMatch(/cabeçalho/);
  });

  it("rejeita mais de 200 linhas de dados e aceita 200", async () => {
    const montar = async (n: number) => {
      const wb = new ExcelJS.Workbook();
      const aba = wb.addWorksheet(NOME_ABA_COTACAO);
      aba.addRow(["fornecedor", "item", "preco_unitario"]);
      for (let i = 1; i <= n; i += 1) aba.addRow(["F01", `I${String(i).padStart(3, "0")}`, 1]);
      return gravar(wb);
    };
    expect(LIMITE_LINHAS_XLSX).toBe(200);
    const ok = await lerPlanilhaRespostas(await montar(200));
    expect(ok.ok && ok.linhas).toHaveLength(200);
    const demais = await lerPlanilhaRespostas(await montar(201));
    expect(demais.ok).toBe(false);
    if (!demais.ok) expect(demais.erro).toMatch(/passa de 200 linhas/);
  });

  it("rejeita mais de 12 colunas usadas", async () => {
    const wb = new ExcelJS.Workbook();
    const aba = wb.addWorksheet(NOME_ABA_COTACAO);
    aba.addRow(["fornecedor", "item", "preco_unitario"]);
    aba.addRow(["F01", "I01", 5]);
    aba.getRow(2).getCell(LIMITE_COLUNAS_XLSX + 1).value = "extra";
    const r = await lerPlanilhaRespostas(await gravar(wb));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toMatch(/mais de 12 colunas/);
  });

  it("rejeita celula com mais de 500 caracteres apontando a linha, e aceita exatamente 500", async () => {
    const montar = async (texto: string) => {
      const wb = new ExcelJS.Workbook();
      const aba = wb.addWorksheet(NOME_ABA_COTACAO);
      aba.addRow(["fornecedor", "item", "preco_unitario", "observacao"]);
      aba.addRow(["F01", "I01", 5, "ok"]);
      aba.addRow(["F01", "I02", 6, texto]);
      return gravar(wb);
    };
    const longa = await lerPlanilhaRespostas(await montar("x".repeat(LIMITE_TEXTO_CELULA + 1)));
    expect(longa.ok).toBe(false);
    if (!longa.ok) expect(longa.erro).toMatch(/^Linha 3:/);
    const limite = await lerPlanilhaRespostas(await montar("x".repeat(LIMITE_TEXTO_CELULA)));
    expect(limite.ok).toBe(true);
  });

  it("preco numerico com mais de 4 casas, data e logico sao erros de linha e a linha nao entra", async () => {
    const r = await lerPlanilhaRespostas(
      await preenchida([0.30000000000000004, new Date("2026-01-02T00:00:00Z"), true], (aba) => {
        aba.getRow(5).values = [undefined, "C-0007", "F01", "I04", "x", 1, "UN", 5];
        // so uma celula formatada como data volta como Date (a formatacao de preco do modelo volta como numero)
        const celulaData = aba.getRow(3).getCell(7);
        celulaData.style = { ...celulaData.style, numFmt: "dd/mm/yyyy" };
      }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.errosLinha.map((e) => e.linha)).toEqual([2, 3, 4]);
    expect(r.errosLinha[0].mensagem).toMatch(/4 casas decimais/);
    expect(r.errosLinha[1].mensagem).toMatch(/data/);
    expect(r.errosLinha[2].mensagem).toMatch(/lógico/);
    expect(r.linhas.map((l) => l.linha)).toEqual([5]);
  });

  it("formula com resultado em cache le o resultado e nunca o texto da formula", async () => {
    const r = await lerPlanilhaRespostas(
      await preenchida([{ formula: "SUM(1,2)*5", result: 15 }, { formula: 'CONCAT("12",",50")', result: "12,50" }]),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.linhas[0].preco).toBe("15");
    expect(r.linhas[1].preco).toBe("12,50");
    expect(JSON.stringify(r.linhas)).not.toMatch(/SUM|CONCAT/);
    expect(r.avisos.join(" ")).toMatch(/fórmula/);
  });

  it("formula sem resultado em cache e erro da linha", async () => {
    const r = await lerPlanilhaRespostas(await preenchida([{ formula: "1+1" }, 8]));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.errosLinha).toHaveLength(1);
    expect(r.errosLinha[0].linha).toBe(2);
    expect(r.errosLinha[0].mensagem).toMatch(/fórmula sem resultado/);
    expect(r.linhas.map((l) => l.linha)).toEqual([3, 4]);
  });

  it("formula que referencia arquivo externo nao e seguida: so o resultado em cache e lido", async () => {
    // O exceljs nao grava partes de link externo; este teste documenta a limitacao e cobre a formula externa.
    const r = await lerPlanilhaRespostas(await preenchida([{ formula: "'[1]Precos'!A1", result: 4.5 }]));
    expect(r.ok && r.linhas[0].preco).toBe("4.5");
  });

  it("texto rico vira o texto concatenado e hiperlink vira o texto de exibicao", async () => {
    const r = await lerPlanilhaRespostas(
      await preenchida([undefined], (aba) => {
        aba.getRow(2).getCell(7).value = { richText: [{ text: "12," }, { text: "50", font: { bold: true } }] };
        aba.getRow(3).getCell(7).value = { text: "7,25", hyperlink: "https://exemplo.com/a" };
      }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.linhas[0].preco).toBe("12,50");
    expect(r.linhas[1].preco).toBe("7,25");
    expect(JSON.stringify(r.linhas)).not.toContain("exemplo.com");
  });

  it("ignora linhas que comecam com # e linhas em branco", async () => {
    const wb = new ExcelJS.Workbook();
    const aba = wb.addWorksheet(NOME_ABA_COTACAO);
    aba.addRow(["# instrucoes do modelo"]);
    aba.addRow(["fornecedor", "item", "preco_unitario"]);
    aba.addRow(["# comentario", "x", "y"]);
    aba.addRow([]);
    aba.addRow(["F01", "I01", 5]);
    const r = await lerPlanilhaRespostas(await gravar(wb));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.linhas).toEqual([expect.objectContaining({ linha: 5, fornecedor: "F01", item: "I01", preco: "5" })]);
  });

  it("le a aba Cotacao quando existe e senao a primeira aba; aceita apelidos de cabecalho", async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Outra").addRow(["fornecedor", "item", "preco_unitario"]);
    const cot = wb.addWorksheet(NOME_ABA_COTACAO);
    cot.addRow(["Cód. Fornecedor", "Código Item", "Preço Unit", "Prazo (dias)", "Obs"]);
    cot.addRow(["F02", "I01", "3,10", 4, "ok"]);
    const r1 = await lerPlanilhaRespostas(await gravar(wb));
    expect(r1.ok && r1.linhas[0]).toEqual(
      expect.objectContaining({ fornecedor: "F02", item: "I01", preco: "3,10", prazo: "4", observacao: "ok" }),
    );

    const wb2 = new ExcelJS.Workbook();
    const unica = wb2.addWorksheet("Planilha1");
    unica.addRow(["fornecedor", "item", "valor_unitario"]);
    unica.addRow(["F01", "I02", 2]);
    const r2 = await lerPlanilhaRespostas(await gravar(wb2));
    expect(r2.ok && r2.linhas[0]).toEqual(expect.objectContaining({ item: "I02", preco: "2" }));
  });
});

describe("comTimeout", () => {
  it("aborta com erro quando a operacao passa do prazo e limpa o temporizador", async () => {
    await expect(comTimeout(new Promise(() => undefined), 20, "demorou")).rejects.toThrow("demorou");
  });

  it("devolve o valor quando termina antes", async () => {
    await expect(comTimeout(Promise.resolve(7), 1000, "x")).resolves.toBe(7);
  });

  it("o prazo padrao da leitura e de 5000 ms", () => {
    expect(TEMPO_LIMITE_XLSX_MS).toBe(5000);
  });
});
