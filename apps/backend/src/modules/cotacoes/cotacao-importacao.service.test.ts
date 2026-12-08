import { createHash } from "crypto";

import { criarPrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import type { PrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import { CotacaoImportacaoService } from "./cotacao-importacao.service";
import type { ImportarArquivoEntrada } from "./cotacao-importacao.service";
import { gravarRespostas } from "./cotacao-respostas.writer";
import type { LinhaValida } from "./cotacao-respostas.util";
import { CotacaoError } from "./cotacoes.errors";

const CAB = "cotacao;fornecedor;item;descricao;quantidade;unidade;preco_unitario;prazo_dias;observacao";

interface Cenario {
  prisma: PrismaCotacaoFake;
  servico: CotacaoImportacaoService;
  cotacaoId: string;
  itemIds: Record<string, string>;
  fornecedorIds: Record<string, string>;
}

async function montar(status = "ABERTA", numeroCotacao = 7): Promise<Cenario> {
  const prisma = criarPrismaCotacaoFake();
  const cotacao = await prisma.cotacao.create({ data: { numeroCotacao, status, titulo: "Teste" } });
  const itemIds: Record<string, string> = {};
  const fornecedorIds: Record<string, string> = {};
  const itens = [
    { codigo: "I01", nome: "Papel A4 75g", quantidade: "10.000", unidade: "RESMA" },
    { codigo: "I02", nome: "=Caneta azul", quantidade: "50.000", unidade: "UN" },
    { codigo: "I03", nome: "Grampo", quantidade: "1.500", unidade: null },
  ];
  for (const [n, i] of itens.entries()) {
    const c = await prisma.cotacaoItem.create({ data: { cotacaoId: cotacao.id, sequencia: n + 1, ...i } });
    itemIds[i.codigo] = c.id;
  }
  for (const f of [
    { codigo: "F01", nome: "Alfa Papelaria LTDA" },
    { codigo: "F02", nome: "Beta Distribuidora" },
  ]) {
    const c = await prisma.cotacaoFornecedor.create({ data: { cotacaoId: cotacao.id, ...f } });
    fornecedorIds[f.codigo] = c.id;
  }
  return { prisma, servico: new CotacaoImportacaoService(prisma as never), cotacaoId: cotacao.id, itemIds, fornecedorIds };
}

function csv(...linhas: string[]): string {
  return [CAB, ...linhas].join("\n");
}

function entradaCsv(texto: string, extra: Partial<ImportarArquivoEntrada> = {}): ImportarArquivoEntrada {
  return { tipo: "fornecedor", formato: "csv", arquivoNome: "resposta.csv", texto, ...extra };
}

describe("CotacaoImportacaoService.gerarModeloCsv", () => {
  it("modelo de F02 so tem linhas, legenda e nome de F02 e nenhum preco", async () => {
    const { servico, cotacaoId } = await montar();
    const m = await servico.gerarModeloCsv(cotacaoId, "F02");
    expect(m.nomeArquivo).toBe("C-0007-F02.csv");
    const texto = m.conteudo.toString("utf8");
    expect(texto.charCodeAt(0)).toBe(0xfeff);
    expect(texto).toContain("F02 = Beta Distribuidora");
    expect(texto).not.toContain("F01");
    expect(texto).not.toContain("Alfa");
    const linhasDados = texto.split("\r\n").filter((l) => l.startsWith("C-0007;"));
    expect(linhasDados).toHaveLength(3);
    for (const l of linhasDados) {
      expect(l.split(";").slice(6)).toEqual(["", "", ""]);
    }
  });

  it("sem fornecedor traz todos, com nome C-0007-todos.csv, CRLF e escape de formula", async () => {
    const { servico, cotacaoId } = await montar();
    const m = await servico.gerarModeloCsv(cotacaoId);
    expect(m.nomeArquivo).toBe("C-0007-todos.csv");
    const texto = m.conteudo.toString("utf8");
    expect(texto).toContain("F01 = Alfa Papelaria LTDA");
    expect(texto).toContain("F02 = Beta Distribuidora");
    expect(texto.split("\r\n").filter((l) => l.startsWith("C-0007;"))).toHaveLength(6);
    expect(texto).toContain("'=Caneta azul");
    expect(texto).toContain("1,5");
    expect(texto.replace(/\r\n/g, "").includes("\n")).toBe(false);
  });

  it("codigo em minusculas e aceito; codigo ausente e 404; malformado e 400", async () => {
    const { servico, cotacaoId } = await montar();
    expect((await servico.gerarModeloCsv(cotacaoId, "f01")).nomeArquivo).toBe("C-0007-F01.csv");
    await expect(servico.gerarModeloCsv(cotacaoId, "F09")).rejects.toMatchObject({ codigo: "FORNECEDOR_NAO_ENCONTRADO", status: 404 });
    await expect(servico.gerarModeloCsv(cotacaoId, "xx")).rejects.toMatchObject({ codigo: "VALOR_INVALIDO" });
  });

  it("cotacao sem itens, sem fornecedores ou inexistente e rejeitada", async () => {
    const { prisma, servico, cotacaoId } = await montar();
    await expect(servico.gerarModeloCsv("id-que-nao-existe")).rejects.toMatchObject({ codigo: "COTACAO_NAO_ENCONTRADA", status: 404 });

    const vazia = await prisma.cotacao.create({ data: { numeroCotacao: 8 } });
    await expect(servico.gerarModeloCsv(vazia.id)).rejects.toMatchObject({ codigo: "COTACAO_SEM_ITENS", status: 422 });
    await prisma.cotacaoItem.create({ data: { cotacaoId: vazia.id, codigo: "I01", sequencia: 1, nome: "x", quantidade: "1.000" } });
    await expect(servico.gerarModeloCsv(vazia.id)).rejects.toMatchObject({ codigo: "COTACAO_SEM_FORNECEDORES", status: 422 });
    expect(cotacaoId).toBeTruthy();
  });

  it("o modelo gerado volta pelo importador sem erros (todas as linhas sem preco)", async () => {
    const { servico, cotacaoId, prisma } = await montar();
    const m = await servico.gerarModeloCsv(cotacaoId);
    const r = await servico.importar(cotacaoId, entradaCsv(m.conteudo.toString("utf8")));
    expect(r).toMatchObject({ linhasLidas: 6, linhasGravadas: 0, semPreco: 6, errosTotal: 0 });
    expect(prisma._tabelas.cotacaoResposta).toHaveLength(0);
  });
});

describe("CotacaoImportacaoService.importar (fornecedor, csv)", () => {
  it("grava PENDENTE origem CSV com importacaoId e guarda a auditoria com sha256", async () => {
    const { servico, prisma, cotacaoId, itemIds, fornecedorIds } = await montar();
    const texto = csv("C-0007;F01;I01;Papel;10;RESMA;12,50;7;ok", "C-0007;F01;I02;Caneta;50;UN;1.234,5;;");
    const r = await servico.importar(cotacaoId, entradaCsv(texto));

    expect(r).toMatchObject({ linhasLidas: 2, linhasGravadas: 2, linhasMantidas: 0, semPreco: 0, errosTotal: 0, erros: [] });
    const rows = prisma._tabelas.cotacaoResposta;
    expect(rows).toHaveLength(2);
    expect(rows.every((x) => x.situacao === "PENDENTE" && x.origem === "CSV" && x.importacaoId === r.importacaoId)).toBe(true);
    const primeira = rows.find((x) => x.cotacaoItemId === itemIds.I01);
    expect(primeira).toMatchObject({ cotacaoFornecedorId: fornecedorIds.F01, precoUnitario: "12.50", prazoDias: 7, observacao: "ok" });
    expect(rows.find((x) => x.cotacaoItemId === itemIds.I02)?.precoUnitario).toBe("1234.50");

    const aud = prisma._tabelas.cotacaoImportacao;
    expect(aud).toHaveLength(1);
    expect(aud[0]).toMatchObject({
      id: r.importacaoId,
      cotacaoId,
      tipo: "fornecedor",
      formato: "csv",
      arquivoNome: "resposta.csv",
      sha256: createHash("sha256").update(texto, "utf8").digest("hex"),
      linhasLidas: 2,
      linhasGravadas: 2,
    });
  });

  it("linhas em branco no preco criam nada e sao contadas", async () => {
    const { servico, prisma, cotacaoId } = await montar();
    const r = await servico.importar(cotacaoId, entradaCsv(csv("C-0007;F01;I01;x;1;UN;;;", "C-0007;F01;I02;x;1;UN;3,00;;")));
    expect(r).toMatchObject({ linhasLidas: 2, linhasGravadas: 1, semPreco: 1 });
    expect(r.avisos.join(" ")).toContain("sem preço");
    expect(prisma._tabelas.cotacaoResposta).toHaveLength(1);
  });

  it("arquivo com erros em algumas linhas ainda grava as validas e informa a linha de cada erro", async () => {
    const { servico, prisma, cotacaoId } = await montar();
    const texto = csv(
      "C-0007;F01;I01;x;1;UN;5,00;;",
      "C-0007;F01;I02;x;1;UN;1.250;;",
      "C-0007;F09;I03;x;1;UN;2,00;;",
      "C-0009;F01;I03;x;1;UN;2,00;;",
    );
    const r = await servico.importar(cotacaoId, entradaCsv(texto));
    expect(r.linhasGravadas).toBe(1);
    expect(r.errosTotal).toBe(3);
    expect(r.erros.map((e) => e.linha)).toEqual([3, 4, 5]);
    expect(prisma._tabelas.cotacaoResposta).toHaveLength(1);
    expect(prisma._tabelas.cotacaoImportacao[0].erros).toHaveLength(3);
  });

  it("duplicatas no arquivo marcam as duas linhas e nao gravam nenhuma delas", async () => {
    const { servico, prisma, cotacaoId } = await montar();
    const r = await servico.importar(cotacaoId, entradaCsv(csv("C-0007;F01;I01;x;1;UN;5,00;;", "C-0007;F01;I01;x;1;UN;6,00;;")));
    expect(r.linhasGravadas).toBe(0);
    expect(r.erros.map((e) => e.linha)).toEqual([2, 3]);
    expect(prisma._tabelas.cotacaoResposta).toHaveLength(0);
  });

  it("devolve so os primeiros 100 erros e o total", async () => {
    const { servico, cotacaoId } = await montar();
    const ruins = Array.from({ length: 150 }, () => "C-0007;F09;I01;x;1;UN;5,00;;");
    const r = await servico.importar(cotacaoId, entradaCsv(csv(...ruins)));
    expect(r.erros).toHaveLength(100);
    expect(r.errosTotal).toBe(150);
  });

  it("reimportar o mesmo arquivo mantem uma linha ACEITA; mudar o preco volta para PENDENTE", async () => {
    const { servico, prisma, cotacaoId } = await montar();
    const texto = csv("C-0007;F01;I01;x;1;UN;12,50;7;ok", "C-0007;F01;I02;x;1;UN;3,00;;");
    await servico.importar(cotacaoId, entradaCsv(texto));
    for (const x of prisma._tabelas.cotacaoResposta) x.situacao = "ACEITA";

    const igual = await servico.importar(cotacaoId, entradaCsv(texto));
    expect(igual).toMatchObject({ linhasGravadas: 0, linhasMantidas: 2 });
    expect(prisma._tabelas.cotacaoResposta.every((x) => x.situacao === "ACEITA")).toBe(true);
    expect(prisma._tabelas.cotacaoImportacao).toHaveLength(2);

    const alterado = csv("C-0007;F01;I01;x;1;UN;11,90;7;ok", "C-0007;F01;I02;x;1;UN;3,00;;");
    const r = await servico.importar(cotacaoId, entradaCsv(alterado));
    expect(r).toMatchObject({ linhasGravadas: 1, linhasMantidas: 1 });
    const porPreco = (p: string) => prisma._tabelas.cotacaoResposta.find((x) => x.precoUnitario === p);
    expect(porPreco("11.90")?.situacao).toBe("PENDENTE");
    expect(porPreco("3.00")?.situacao).toBe("ACEITA");
    expect(prisma._tabelas.cotacaoResposta).toHaveLength(2);
  });

  it("usa uma transacao: falha no meio da gravacao sobe o erro e nao cria o registro de auditoria", async () => {
    const { servico, prisma, cotacaoId } = await montar();
    const original = prisma.cotacaoResposta.create;
    let chamadas = 0;
    prisma.cotacaoResposta.create = async (args: unknown) => {
      chamadas += 1;
      if (chamadas === 2) throw new Error("falha simulada");
      return original(args);
    };
    // O fake nao desfaz escritas; o contrato testado e que o erro sobe e a auditoria nao e criada.
    await expect(
      servico.importar(cotacaoId, entradaCsv(csv("C-0007;F01;I01;x;1;UN;5,00;;", "C-0007;F01;I02;x;1;UN;6,00;;"))),
    ).rejects.toThrow("falha simulada");
    expect(prisma._tabelas.cotacaoImportacao).toHaveLength(0);
  });

  it("ids de outra cotacao nunca casam: item F01/I01 de outra cotacao nao recebe preco", async () => {
    const { servico, prisma, cotacaoId } = await montar();
    const outra = await prisma.cotacao.create({ data: { numeroCotacao: 8, status: "ABERTA" } });
    const itemOutra = await prisma.cotacaoItem.create({ data: { cotacaoId: outra.id, codigo: "I09", sequencia: 1, nome: "z", quantidade: "1.000" } });
    const r = await servico.importar(cotacaoId, entradaCsv(csv("C-0007;F01;I09;x;1;UN;5,00;;", "C-0008;F01;I01;x;1;UN;5,00;;")));
    expect(r.linhasGravadas).toBe(0);
    expect(r.errosTotal).toBe(2);
    expect(prisma._tabelas.cotacaoResposta.some((x) => x.cotacaoItemId === itemOutra.id)).toBe(false);
  });

  it.each(["RASCUNHO", "ABERTA"])("cotacao %s aceita importacao", async (status) => {
    const { servico, cotacaoId } = await montar(status);
    const r = await servico.importar(cotacaoId, entradaCsv(csv("C-0007;F01;I01;x;1;UN;5,00;;")));
    expect(r.linhasGravadas).toBe(1);
  });

  it.each(["FECHADA", "CANCELADA"])("cotacao %s recusa com 409 COTACAO_NAO_EDITAVEL e nada e gravado", async (status) => {
    const { servico, prisma, cotacaoId } = await montar(status);
    await expect(servico.importar(cotacaoId, entradaCsv(csv("C-0007;F01;I01;x;1;UN;5,00;;")))).rejects.toMatchObject({
      codigo: "COTACAO_NAO_EDITAVEL",
      status: 409,
    });
    expect(prisma._tabelas.cotacaoResposta).toHaveLength(0);
    expect(prisma._tabelas.cotacaoImportacao).toHaveLength(0);
  });

  it("arquivo estruturalmente invalido e 422 ARQUIVO_INVALIDO e nao grava nada", async () => {
    const { servico, prisma, cotacaoId } = await montar();
    const invalidos = [
      "",
      "a;b;c\n1;2;3",
      `${CAB}\nC-0007;F01;I01;"aberta;1;UN;5,00;;`,
      csv(...Array.from({ length: 201 }, () => "C-0007;F01;I01;x;1;UN;5,00;;")),
    ];
    for (const texto of invalidos) {
      await expect(servico.importar(cotacaoId, entradaCsv(texto))).rejects.toMatchObject({ codigo: "ARQUIVO_INVALIDO", status: 422 });
    }
    await expect(servico.importar(cotacaoId, { tipo: "fornecedor", formato: "csv", arquivoNome: "x.csv" })).rejects.toMatchObject({
      codigo: "ARQUIVO_INVALIDO",
    });
    expect(prisma._tabelas.cotacaoImportacao).toHaveLength(0);
    expect(prisma._tabelas.cotacaoResposta).toHaveLength(0);
  });

  it("tipo concorrente com xlsx e 422 FORMATO_NAO_SUPORTADO; xlsx de fornecedor so aceita planilha valida (plano 61-07)", async () => {
    const { servico, cotacaoId } = await montar();
    await expect(
      servico.importar(cotacaoId, { tipo: "concorrente", formato: "xlsx", arquivoNome: "a.xlsx", conteudoBase64: "AAAA" }),
    ).rejects.toMatchObject({ codigo: "FORMATO_NAO_SUPORTADO", status: 422 });
    await expect(
      servico.importar(cotacaoId, { tipo: "fornecedor", formato: "xlsx", arquivoNome: "a.xlsx", conteudoBase64: "AAAA" }),
    ).rejects.toMatchObject({ codigo: "ARQUIVO_INVALIDO", status: 422 });
    await expect(servico.importar(cotacaoId, entradaCsv(csv("C-0007;F01;I01;x;1;UN;5,00;;"), { tipo: "concorrente" }))).rejects.toBeInstanceOf(CotacaoError);
  });

  it("cotacao inexistente e 404", async () => {
    const { servico } = await montar();
    await expect(servico.importar("nao-existe", entradaCsv(csv("C-0007;F01;I01;x;1;UN;5,00;;")))).rejects.toMatchObject({ status: 404 });
  });
});

describe("gravarRespostas (escritor compartilhado)", () => {
  function valida(cenario: Cenario, preco: string, parcial: Partial<LinhaValida> = {}): LinhaValida {
    return {
      linha: 1,
      cotacaoItemId: cenario.itemIds.I01,
      cotacaoFornecedorId: cenario.fornecedorIds.F01,
      itemCodigo: "I01",
      fornecedorCodigo: "F01",
      precoUnitario: preco,
      prazoDias: null,
      observacao: null,
      ...parcial,
    };
  }

  it.each(["CSV", "XLSX", "LINK"] as const)("origem %s: nova linha PENDENTE; alterada volta a PENDENTE; identica fica", async (origem) => {
    const c = await montar();
    const a = await gravarRespostas(c.prisma, { linhas: [valida(c, "5.00")], origem });
    expect(a).toEqual({ criadas: 1, atualizadas: 0, mantidas: 0 });
    c.prisma._tabelas.cotacaoResposta[0].situacao = "ACEITA";

    const b = await gravarRespostas(c.prisma, { linhas: [valida(c, "5.0000")], origem });
    expect(b).toEqual({ criadas: 0, atualizadas: 0, mantidas: 1 });
    expect(c.prisma._tabelas.cotacaoResposta[0].situacao).toBe("ACEITA");

    const d = await gravarRespostas(c.prisma, { linhas: [valida(c, "6.00")], origem });
    expect(d).toEqual({ criadas: 0, atualizadas: 1, mantidas: 0 });
    expect(c.prisma._tabelas.cotacaoResposta[0]).toMatchObject({ situacao: "PENDENTE", origem, precoUnitario: "6.00" });
    expect(c.prisma._tabelas.cotacaoResposta).toHaveLength(1);
  });

  it("origem MANUAL grava ACEITA, substitui a linha do mesmo par e aceita uma linha identica pendente", async () => {
    const c = await montar();
    await gravarRespostas(c.prisma, { linhas: [valida(c, "5.00")], origem: "CSV" });
    expect(c.prisma._tabelas.cotacaoResposta[0].situacao).toBe("PENDENTE");

    const r1 = await gravarRespostas(c.prisma, { linhas: [valida(c, "5.00")], origem: "MANUAL" });
    expect(r1).toEqual({ criadas: 0, atualizadas: 1, mantidas: 0 });
    expect(c.prisma._tabelas.cotacaoResposta[0].situacao).toBe("ACEITA");

    const r2 = await gravarRespostas(c.prisma, { linhas: [valida(c, "4.50", { prazoDias: 3 })], origem: "MANUAL" });
    expect(r2.atualizadas).toBe(1);
    expect(c.prisma._tabelas.cotacaoResposta[0]).toMatchObject({ situacao: "ACEITA", origem: "MANUAL", precoUnitario: "4.50", prazoDias: 3 });
    expect(c.prisma._tabelas.cotacaoResposta).toHaveLength(1);
  });

  it("recusa mais de 200 linhas por chamada e aceita lista vazia", async () => {
    const c = await montar();
    const muitas = Array.from({ length: 201 }, () => valida(c, "1.00"));
    await expect(gravarRespostas(c.prisma, { linhas: muitas, origem: "CSV" })).rejects.toBeInstanceOf(CotacaoError);
    expect(await gravarRespostas(c.prisma, { linhas: [], origem: "CSV" })).toEqual({ criadas: 0, atualizadas: 0, mantidas: 0 });
  });
});
