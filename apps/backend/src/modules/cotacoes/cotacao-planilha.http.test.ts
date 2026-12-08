/**
 * HTTP do xlsx de fornecedor e dos precos de concorrentes (plano 61-07): guards reais (InternalAuthGuard global e
 * AdminAuthGuard via @AdminOnly), ValidationPipe igual ao main.ts e Prisma em memoria. Os .xlsx sao montados com
 * exceljs dentro do teste.
 */
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import * as ExcelJS from "exceljs";

import { PrismaService } from "../database/prisma.service";
import { InternalAuthGuard } from "../security/internal-auth.guard";
import { criarPrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import type { PrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import { CotacaoImportacaoController } from "./cotacao-importacao.controller";
import { CotacaoImportacaoService } from "./cotacao-importacao.service";
import { LIMITE_BYTES_XLSX } from "./cotacao-planilha.util";
import { CotacaoRevisaoService } from "./cotacao-revisao.service";

const CHAVE_INTERNA = "chave-interna-teste-61-07";
const CHAVE_ADMIN = "chave-admin-teste-61-07";
const UUID_INEXISTENTE = "11111111-1111-4111-8111-111111111111";
const CAB_CONC = "cotacao;item;descricao;fonte;preco_unitario;url;data_consulta;observacao";
const TIPO_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

interface Resposta {
  status: number;
  texto: string;
  json: any;
  headers: Headers;
  bytes: Buffer;
}

describe("xlsx de fornecedor e precos de concorrentes (HTTP, 61-07)", () => {
  let app: INestApplication;
  let base = "";
  let prisma: PrismaCotacaoFake;
  const envAnterior: Record<string, string | undefined> = {};

  async function chamar(
    metodo: string,
    caminho: string,
    corpo?: unknown,
    chaves: { interna?: string | null; admin?: string | null } = { interna: CHAVE_INTERNA, admin: CHAVE_ADMIN },
  ): Promise<Resposta> {
    const h: Record<string, string> = { "content-type": "application/json" };
    if (chaves.interna) h["x-internal-api-key"] = chaves.interna;
    if (chaves.admin) h["x-admin-api-key"] = chaves.admin;
    const res = await fetch(`${base}/api${caminho}`, {
      method: metodo,
      headers: h,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const bytes = Buffer.from(await res.arrayBuffer());
    const texto = bytes.toString("utf8");
    let json: any = null;
    try {
      json = JSON.parse(texto);
    } catch {
      json = null;
    }
    return { status: res.status, texto, json, headers: res.headers, bytes };
  }

  interface Cotacao {
    id: string;
    itens: Record<string, string>;
    fornecedores: Record<string, string>;
  }

  async function semear(numeroCotacao: number, status = "ABERTA"): Promise<Cotacao> {
    const c = await prisma.cotacao.create({ data: { numeroCotacao, status } });
    const itens: Record<string, string> = {};
    const fornecedores: Record<string, string> = {};
    for (const [n, nome] of ["Papel A4 75g", "Caneta azul", "Grampo 26/6"].entries()) {
      const codigo = `I0${n + 1}`;
      const i = await prisma.cotacaoItem.create({
        data: { cotacaoId: c.id, codigo, sequencia: n + 1, nome, quantidade: "10.000", unidade: "UN" },
      });
      itens[codigo] = i.id;
    }
    for (const [codigo, nome] of [
      ["F01", "Alfa Papelaria"],
      ["F02", "Beta Distribuidora"],
    ]) {
      const f = await prisma.cotacaoFornecedor.create({ data: { cotacaoId: c.id, codigo, nome } });
      fornecedores[codigo] = f.id;
    }
    return { id: c.id, itens, fornecedores };
  }

  async function abrirXlsx(bytes: Buffer): Promise<ExcelJS.Workbook> {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes as unknown as Parameters<typeof wb.xlsx.load>[0]);
    return wb;
  }

  function importarXlsx(c: Cotacao, bytes: Buffer, tipo = "fornecedor"): Promise<Resposta> {
    return chamar("POST", `/cotacoes/${c.id}/importar`, {
      tipo,
      formato: "xlsx",
      arquivoNome: "C-0007-F01.xlsx",
      conteudoBase64: bytes.toString("base64"),
    });
  }

  function importarConcorrentes(c: Cotacao, ...linhas: string[]): Promise<Resposta> {
    return chamar("POST", `/cotacoes/${c.id}/importar`, {
      tipo: "concorrente",
      formato: "csv",
      arquivoNome: "concorrentes.csv",
      texto: [CAB_CONC, ...linhas].join("\n"),
    });
  }

  beforeAll(async () => {
    for (const k of ["INTERNAL_API_KEY", "ADMIN_API_KEY", "EMPRESA_NOME"]) envAnterior[k] = process.env[k];
    process.env.INTERNAL_API_KEY = CHAVE_INTERNA;
    process.env.ADMIN_API_KEY = CHAVE_ADMIN;
    process.env.EMPRESA_NOME = "Papelaria Teste";
    prisma = criarPrismaCotacaoFake();
    const modulo = await Test.createTestingModule({
      controllers: [CotacaoImportacaoController],
      providers: [
        CotacaoImportacaoService,
        CotacaoRevisaoService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: { get: (k: string) => process.env[k] } },
        { provide: APP_GUARD, useClass: InternalAuthGuard },
      ],
    }).compile();
    app = modulo.createNestApplication();
    app.setGlobalPrefix("api");
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    await app.listen(0, "127.0.0.1");
    base = (await app.getUrl()).replace("[::1]", "127.0.0.1");
  });

  afterAll(async () => {
    if (app) await app.close();
    for (const [k, v] of Object.entries(envAnterior)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  beforeEach(() => {
    for (const t of Object.values(prisma._tabelas)) t.length = 0;
  });

  it("toda rota nova exige a chave admin: so com a chave interna responde 401 e nada e gravado", async () => {
    const c = await semear(1);
    const sem = { interna: CHAVE_INTERNA, admin: null };
    const rotas: Array<[string, string, unknown?]> = [
      ["GET", `/cotacoes/${c.id}/modelo-xlsx?fornecedor=F01`],
      ["GET", `/cotacoes/${c.id}/modelo-concorrentes`],
      ["GET", `/cotacoes/${c.id}/concorrentes`],
      ["POST", `/cotacoes/${c.id}/concorrentes/aceitar`, { todasPendentes: true }],
      ["PATCH", `/cotacoes/${c.id}/concorrentes/${UUID_INEXISTENTE}`, { preco: "1,00" }],
      ["POST", `/cotacoes/${c.id}/importar`, { tipo: "fornecedor", formato: "xlsx", arquivoNome: "a.xlsx", conteudoBase64: "QUJD" }],
    ];
    for (const [metodo, caminho, corpo] of rotas) {
      const r = await chamar(metodo, caminho, corpo, sem);
      expect([metodo, caminho, r.status]).toEqual([metodo, caminho, 401]);
    }
    expect(prisma._tabelas.cotacaoImportacao).toHaveLength(0);
    expect(prisma._tabelas.precoReferenciaConcorrente).toHaveLength(0);
  });

  describe("GET modelo-xlsx", () => {
    it("exige o parametro fornecedor (400 sem ele ou mal formado)", async () => {
      const c = await semear(7);
      expect((await chamar("GET", `/cotacoes/${c.id}/modelo-xlsx`)).status).toBe(400);
      expect((await chamar("GET", `/cotacoes/${c.id}/modelo-xlsx?fornecedor=banana`)).status).toBe(400);
      const nao = await chamar("GET", `/cotacoes/${c.id}/modelo-xlsx?fornecedor=F09`);
      expect(nao.status).toBe(404);
      expect(nao.json.codigo).toBe("FORNECEDOR_NAO_ENCONTRADO");
    });

    it("F02: devolve o xlsx com o tipo da planilha e o nome C-0007-F02.xlsx", async () => {
      const c = await semear(7);
      const r = await chamar("GET", `/cotacoes/${c.id}/modelo-xlsx?fornecedor=F02`);
      expect(r.status).toBe(200);
      expect(r.headers.get("content-type")).toBe(TIPO_XLSX);
      expect(r.headers.get("content-disposition")).toBe('attachment; filename="C-0007-F02.xlsx"');
      expect(r.bytes.subarray(0, 2).toString("latin1")).toBe("PK");
      const wb = await abrirXlsx(r.bytes);
      expect(wb.getWorksheet("Cotacao")!.rowCount).toBe(4);
    });

    it("o arquivo de F01 nao contem o outro fornecedor nem preco", async () => {
      const c = await semear(7);
      const r = await chamar("GET", `/cotacoes/${c.id}/modelo-xlsx?fornecedor=F01`);
      const wb = await abrirXlsx(r.bytes);
      const textos: string[] = [];
      wb.eachSheet((s) =>
        s.eachRow((l) =>
          l.eachCell((cell) => {
            textos.push(String(cell.value));
          }),
        ),
      );
      const todo = textos.join("|");
      expect(todo).toContain("Alfa Papelaria");
      expect(todo).not.toContain("Beta");
      expect(todo).not.toContain("F02");
      const aba = wb.getWorksheet("Cotacao")!;
      aba.eachRow((l, n) => {
        if (n > 1) expect(l.getCell(7).value).toBeNull();
      });
    });
  });

  describe("importar xlsx de fornecedor", () => {
    it("baixa o modelo de F01, preenche dois precos, importa em base64, lista PENDENTE origem XLSX e aceita", async () => {
      const c = await semear(7);
      const modelo = await chamar("GET", `/cotacoes/${c.id}/modelo-xlsx?fornecedor=F01`);
      const wb = await abrirXlsx(modelo.bytes);
      const aba = wb.getWorksheet("Cotacao")!;
      aba.getRow(2).getCell(7).value = 12.5;
      aba.getRow(2).getCell(8).value = 7;
      aba.getRow(3).getCell(7).value = "3,40";
      const preenchido = Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);

      const imp = await importarXlsx(c, preenchido);
      expect(imp.status).toBe(201);
      expect(imp.json).toMatchObject({ linhasLidas: 3, linhasGravadas: 2, semPreco: 1, errosTotal: 0 });

      const lista = await chamar("GET", `/cotacoes/${c.id}/respostas`);
      expect(lista.json.resumo).toMatchObject({ total: 2, pendentes: 2 });
      expect(lista.json.respostas.map((r: any) => [r.itemCodigo, r.fornecedorCodigo, r.precoUnitario, r.situacao, r.origem])).toEqual([
        ["I01", "F01", "12.5000", "PENDENTE", "XLSX"],
        ["I02", "F01", "3.4000", "PENDENTE", "XLSX"],
      ]);
      expect(lista.json.respostas[0].prazoDias).toBe(7);
      expect(prisma._tabelas.cotacaoImportacao[0]).toMatchObject({ tipo: "fornecedor", formato: "xlsx", linhasGravadas: 2 });

      const ac = await chamar("POST", `/cotacoes/${c.id}/respostas/aceitar`, { todasPendentes: true });
      expect(ac.json).toEqual({ aceitas: 2 });
    });

    it("erros de celula e de validacao voltam por linha e as linhas boas sao gravadas", async () => {
      const c = await semear(7);
      const modelo = await chamar("GET", `/cotacoes/${c.id}/modelo-xlsx?fornecedor=F01`);
      const wb = await abrirXlsx(modelo.bytes);
      const aba = wb.getWorksheet("Cotacao")!;
      aba.getRow(2).getCell(7).value = 0.30000000000000004;
      aba.getRow(3).getCell(7).value = "1.250";
      aba.getRow(4).getCell(7).value = { formula: "5+5" };
      aba.addRow(["C-0007", "F01", "I01", "x", 1, "UN", 9]);
      const imp = await importarXlsx(c, Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer));
      expect(imp.status).toBe(201);
      // linhas 2 a 4 sao erros de celula/preco; a linha 5 (I01 de F01, preco 9) e a unica valida
      expect(imp.json.errosTotal).toBe(3);
      expect(imp.json.erros.map((e: any) => e.linha)).toEqual([2, 3, 4]);
      expect(imp.json.erros[0].mensagem).toMatch(/4 casas decimais/);
      expect(imp.json.erros[1].mensagem).toMatch(/ambíguo/);
      expect(imp.json.erros[2].mensagem).toMatch(/fórmula sem resultado/);
      expect(imp.json.linhasGravadas).toBe(1);
      expect(prisma._tabelas.cotacaoResposta).toHaveLength(1);
      expect(prisma._tabelas.cotacaoResposta[0]).toMatchObject({ precoUnitario: "9.00", origem: "XLSX" });
    });

    it("bytes que nao sao zip e arquivo acima de 60000 bytes sao 422 ARQUIVO_INVALIDO", async () => {
      const c = await semear(7);
      const texto = await importarXlsx(c, Buffer.from("isto e so um texto, nao uma planilha xlsx de verdade"));
      expect(texto.status).toBe(422);
      expect(texto.json.codigo).toBe("ARQUIVO_INVALIDO");
      const grande = await importarXlsx(c, Buffer.alloc(LIMITE_BYTES_XLSX + 1, 65));
      expect(grande.status).toBe(422);
      expect(grande.json.mensagem).toMatch(/passa de 60 KB/);
      expect(prisma._tabelas.cotacaoImportacao).toHaveLength(0);
    });

    it("tipo concorrente com formato xlsx e 422 FORMATO_NAO_SUPORTADO", async () => {
      const c = await semear(7);
      const r = await importarXlsx(c, Buffer.from("QUJD"), "concorrente");
      expect(r.status).toBe(422);
      expect(r.json.codigo).toBe("FORMATO_NAO_SUPORTADO");
    });

    it("cotacao fechada nao aceita importacao (409)", async () => {
      const c = await semear(7, "FECHADA");
      const r = await importarXlsx(c, Buffer.from("QUJD"));
      expect(r.status).toBe(409);
    });
  });

  describe("concorrentes", () => {
    it("o modelo e um CSV com BOM, instrucoes para a IA e uma linha por item", async () => {
      const c = await semear(7);
      const r = await chamar("GET", `/cotacoes/${c.id}/modelo-concorrentes`);
      expect(r.status).toBe(200);
      expect(r.headers.get("content-type")).toContain("text/csv");
      expect(r.headers.get("content-disposition")).toBe('attachment; filename="C-0007-concorrentes.csv"');
      expect([...r.bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
      const linhas = r.texto.replace(/^﻿/, "").split("\r\n");
      expect(linhas.filter((l) => l.startsWith("#")).length).toBeGreaterThanOrEqual(8);
      expect(linhas).toContain(CAB_CONC);
      expect(linhas.filter((l) => l.startsWith("C-0007;I0"))).toHaveLength(3);
      expect(r.texto).not.toContain("Alfa");
    });

    it("importa PENDENTE: url javascript vira null com aviso e o mesmo item e fonte duas vezes marca as duas linhas", async () => {
      const c = await semear(7);
      const r = await importarConcorrentes(
        c,
        "C-0007;I01;Papel;Kalunga;23,90;https://kalunga.com.br/p;2026-12-08;ok",
        "C-0007;I01;Papel;Amazon;21,00;javascript:alert(1);08/12/2026;",
        "C-0007;I02;Caneta;Kalunga;2,50;;;",
        "C-0007;I02;Caneta;kalunga;2,60;;;",
        "C-0007;I03;Grampo;Kalunga;;;;",
      );
      expect(r.status).toBe(201);
      expect(r.json).toMatchObject({ linhasLidas: 5, linhasGravadas: 2, semPreco: 1, errosTotal: 2 });
      expect(r.json.erros.map((e: any) => e.linha)).toEqual([4, 5]);
      expect(r.json.avisos.join("\n")).toMatch(/Linha 3: a url foi descartada/);

      const lista = await chamar("GET", `/cotacoes/${c.id}/concorrentes`);
      expect(lista.status).toBe(200);
      expect(lista.json.itens.map((i: any) => [i.itemCodigo, i.fonte, i.preco, i.url, i.dataConsulta, i.situacao])).toEqual([
        ["I01", "amazon", "21.0000", null, "2026-12-08", "PENDENTE"],
        ["I01", "kalunga", "23.9000", "https://kalunga.com.br/p", "2026-12-08", "PENDENTE"],
      ]);
      expect(prisma._tabelas.precoReferenciaConcorrente.every((x: any) => x.url !== "javascript:alert(1)")).toBe(true);
    });

    it("revisao: edita, aceita por ids e todas as pendentes, descarta; reimportar linha identica mantem a situacao", async () => {
      const c = await semear(7);
      await importarConcorrentes(c, "C-0007;I01;Papel;Kalunga;23,90;;;", "C-0007;I02;Caneta;Amazon;2,50;;;", "C-0007;I03;Grampo;Amazon;1,10;;;");
      const lista = (await chamar("GET", `/cotacoes/${c.id}/concorrentes`)).json.itens;
      const [a, b, d] = lista;

      const edit = await chamar("PATCH", `/cotacoes/${c.id}/concorrentes/${a.id}`, {
        preco: "24,50",
        url: "https://novo.com/x",
        dataConsulta: "2026-12-01",
        observacao: "frete incluso",
      });
      expect(edit.status).toBe(200);
      expect(edit.json).toMatchObject({ preco: "24.5000", url: "https://novo.com/x", dataConsulta: "2026-12-01", observacao: "frete incluso" });

      expect((await chamar("POST", `/cotacoes/${c.id}/concorrentes/aceitar`, { ids: [a.id] })).json).toEqual({ aceitas: 1 });
      expect((await chamar("PATCH", `/cotacoes/${c.id}/concorrentes/${b.id}`, { situacao: "DESCARTADA" })).json.situacao).toBe("DESCARTADA");
      expect((await chamar("POST", `/cotacoes/${c.id}/concorrentes/aceitar`, { todasPendentes: true })).json).toEqual({ aceitas: 1 });
      const situacoes = (await chamar("GET", `/cotacoes/${c.id}/concorrentes`)).json.itens.map((i: any) => i.situacao);
      expect(situacoes.sort()).toEqual(["ACEITA", "ACEITA", "DESCARTADA"]);
      expect(d.id).toBeDefined();

      // linha igual ao que esta salvo (I02 amazon, descartada): mantida, continua DESCARTADA; alterada: volta para PENDENTE
      const re = await importarConcorrentes(c, "C-0007;I02;Caneta;Amazon;2,50;;;", "C-0007;I03;Grampo;Amazon;1,20;;;");
      expect(re.json).toMatchObject({ linhasGravadas: 1, linhasMantidas: 1 });
      const depois = (await chamar("GET", `/cotacoes/${c.id}/concorrentes`)).json.itens;
      expect(depois.find((i: any) => i.itemCodigo === "I02").situacao).toBe("DESCARTADA");
      expect(depois.find((i: any) => i.itemCodigo === "I03")).toMatchObject({ situacao: "PENDENTE", preco: "1.2000" });
    });

    it("edicao invalida e 400: preco ambiguo, url javascript, data impossivel, corpo vazio; ids de outra cotacao e 404", async () => {
      const c = await semear(7);
      const outra = await semear(8);
      await importarConcorrentes(c, "C-0007;I01;Papel;Kalunga;23,90;;;");
      await importarConcorrentes(outra, "C-0008;I01;Papel;Kalunga;1,00;;;");
      const id = (await chamar("GET", `/cotacoes/${c.id}/concorrentes`)).json.itens[0].id;
      const idOutra = (await chamar("GET", `/cotacoes/${outra.id}/concorrentes`)).json.itens[0].id;
      const url = `/cotacoes/${c.id}/concorrentes/${id}`;
      expect((await chamar("PATCH", url, { preco: "1.250" })).status).toBe(400);
      expect((await chamar("PATCH", url, { url: "javascript:alert(1)" })).status).toBe(400);
      expect((await chamar("PATCH", url, { dataConsulta: "2026-02-30" })).status).toBe(400);
      expect((await chamar("PATCH", url, {})).status).toBe(400);
      expect((await chamar("PATCH", url, { situacao: "XPTO" })).status).toBe(400);
      expect((await chamar("PATCH", `/cotacoes/${c.id}/concorrentes/${idOutra}`, { preco: "2,00" })).status).toBe(404);
      expect((await chamar("POST", `/cotacoes/${c.id}/concorrentes/aceitar`, { ids: [idOutra] })).status).toBe(404);
      expect((await chamar("POST", `/cotacoes/${c.id}/concorrentes/aceitar`, {})).status).toBe(400);
      expect(prisma._tabelas.precoReferenciaConcorrente.find((x: any) => x.id === idOutra)).toMatchObject({ situacao: "PENDENTE" });
    });

    it("escritas sao 409 em cotacao fechada; a leitura continua funcionando", async () => {
      const c = await semear(7);
      await importarConcorrentes(c, "C-0007;I01;Papel;Kalunga;23,90;;;");
      const id = (await chamar("GET", `/cotacoes/${c.id}/concorrentes`)).json.itens[0].id;
      await prisma.cotacao.update({ where: { id: c.id }, data: { status: "FECHADA" } });
      expect((await chamar("PATCH", `/cotacoes/${c.id}/concorrentes/${id}`, { preco: "2,00" })).status).toBe(409);
      expect((await chamar("POST", `/cotacoes/${c.id}/concorrentes/aceitar`, { todasPendentes: true })).status).toBe(409);
      expect((await importarConcorrentes(c, "C-0007;I01;Papel;Amazon;1,00;;;")).status).toBe(409);
      expect((await chamar("GET", `/cotacoes/${c.id}/concorrentes`)).status).toBe(200);
    });

    it("os precos de concorrentes ficam separados das respostas de fornecedores", async () => {
      const c = await semear(7);
      await importarConcorrentes(c, "C-0007;I01;Papel;Kalunga;23,90;;;");
      await chamar("POST", `/cotacoes/${c.id}/concorrentes/aceitar`, { todasPendentes: true });
      const respostas = await chamar("GET", `/cotacoes/${c.id}/respostas`);
      expect(respostas.json.respostas).toEqual([]);
      expect(respostas.json.resumo).toMatchObject({ total: 0, aceitas: 0 });
      expect(prisma._tabelas.cotacaoResposta).toHaveLength(0);
    });

    it("cabecalho sem as colunas obrigatorias e 422 ARQUIVO_INVALIDO", async () => {
      const c = await semear(7);
      const r = await chamar("POST", `/cotacoes/${c.id}/importar`, {
        tipo: "concorrente",
        formato: "csv",
        arquivoNome: "x.csv",
        texto: "cotacao;item;preco_unitario\nC-0007;I01;1",
      });
      expect(r.status).toBe(422);
      expect(r.json.codigo).toBe("ARQUIVO_INVALIDO");
    });
  });
});
