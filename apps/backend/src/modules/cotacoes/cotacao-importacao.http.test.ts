/**
 * HTTP do modelo CSV, importacao e revisao de respostas (plano 61-05): guards reais (InternalAuthGuard global e
 * AdminAuthGuard via @AdminOnly), ValidationPipe igual ao main.ts e Prisma em memoria.
 */
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";

import { PrismaService } from "../database/prisma.service";
import { InternalAuthGuard } from "../security/internal-auth.guard";
import { criarPrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import type { PrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import { CotacaoImportacaoController } from "./cotacao-importacao.controller";
import { CotacaoImportacaoService } from "./cotacao-importacao.service";
import { CotacaoRevisaoService } from "./cotacao-revisao.service";

const CHAVE_INTERNA = "chave-interna-teste-61-05";
const CHAVE_ADMIN = "chave-admin-teste-61-05";
const CAB = "cotacao;fornecedor;item;descricao;quantidade;unidade;preco_unitario;prazo_dias;observacao";
const UUID_INEXISTENTE = "11111111-1111-4111-8111-111111111111";

interface Resposta {
  status: number;
  texto: string;
  json: any;
  headers: Headers;
  /** Bytes crus: res.text() descarta o BOM, e o BOM faz parte do contrato do arquivo. */
  bytes: Buffer;
}

describe("Importacao e revisao de respostas (HTTP, 61-05)", () => {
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

  function csvDe(numero: string, ...linhas: string[]): string {
    return [CAB, ...linhas.map((l) => l.replace("{C}", numero))].join("\n");
  }

  beforeAll(async () => {
    for (const k of ["INTERNAL_API_KEY", "ADMIN_API_KEY"]) envAnterior[k] = process.env[k];
    process.env.INTERNAL_API_KEY = CHAVE_INTERNA;
    process.env.ADMIN_API_KEY = CHAVE_ADMIN;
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

  it("toda rota exige a chave admin: so com a chave interna responde 401 e nada e gravado", async () => {
    const c = await semear(1);
    const sem = { interna: CHAVE_INTERNA, admin: null };
    const rotas: Array<[string, string, unknown?]> = [
      ["GET", `/cotacoes/${c.id}/modelo-csv`],
      ["POST", `/cotacoes/${c.id}/importar`, { tipo: "fornecedor", formato: "csv", arquivoNome: "a.csv", texto: csvDe("C-0001", "{C};F01;I01;x;1;UN;5,00;;") }],
      ["GET", `/cotacoes/${c.id}/respostas`],
      ["POST", `/cotacoes/${c.id}/respostas`, { itemCodigo: "I01", fornecedorCodigo: "F01", precoUnitario: "5,00" }],
      ["POST", `/cotacoes/${c.id}/respostas/aceitar`, { todasPendentes: true }],
      ["PATCH", `/cotacoes/${c.id}/respostas/${UUID_INEXISTENTE}`, { situacao: "ACEITA" }],
    ];
    for (const [metodo, caminho, corpo] of rotas) {
      const r = await chamar(metodo, caminho, corpo, sem);
      expect([metodo, caminho, r.status]).toEqual([metodo, caminho, 401]);
    }
    expect(prisma._tabelas.cotacaoResposta).toHaveLength(0);
    expect(prisma._tabelas.cotacaoImportacao).toHaveLength(0);
  });

  describe("GET modelo-csv", () => {
    it("F02: text/csv com BOM, CRLF, nome C-0007-F02.csv e so dados de F02", async () => {
      const c = await semear(7);
      const r = await chamar("GET", `/cotacoes/${c.id}/modelo-csv?fornecedor=F02`);
      expect(r.status).toBe(200);
      expect(r.headers.get("content-type")).toContain("text/csv");
      expect(r.headers.get("content-type")).toContain("utf-8");
      expect(r.headers.get("content-disposition")).toBe('attachment; filename="C-0007-F02.csv"');
      expect([...r.bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
      expect(r.texto.replace(/\r\n/g, "").includes("\n")).toBe(false);
      expect(r.texto).toContain("F02 = Beta Distribuidora");
      expect(r.texto).not.toContain("Alfa");
      expect(r.texto).not.toContain("F01");
      expect(r.texto.split("\r\n").filter((l) => l.startsWith("C-0007;F02;"))).toHaveLength(3);
    });

    it("sem o parametro traz todos os fornecedores (C-0007-todos.csv)", async () => {
      const c = await semear(7);
      const r = await chamar("GET", `/cotacoes/${c.id}/modelo-csv`);
      expect(r.status).toBe(200);
      expect(r.headers.get("content-disposition")).toBe('attachment; filename="C-0007-todos.csv"');
      expect(r.texto.split("\r\n").filter((l) => l.startsWith("C-0007;"))).toHaveLength(6);
    });

    it("fornecedor mal formado e 400; codigo fora da cotacao e 404; cotacao inexistente 404; id nao uuid 400", async () => {
      const c = await semear(7);
      expect((await chamar("GET", `/cotacoes/${c.id}/modelo-csv?fornecedor=banana`)).status).toBe(400);
      const nao = await chamar("GET", `/cotacoes/${c.id}/modelo-csv?fornecedor=F09`);
      expect(nao.status).toBe(404);
      expect(nao.json.codigo).toBe("FORNECEDOR_NAO_ENCONTRADO");
      expect((await chamar("GET", `/cotacoes/${UUID_INEXISTENTE}/modelo-csv`)).status).toBe(404);
      expect((await chamar("GET", `/cotacoes/abc/modelo-csv`)).status).toBe(400);
    });
  });

  describe("POST importar", () => {
    it("devolve o resumo e grava PENDENTE origem CSV", async () => {
      const c = await semear(7);
      const texto = csvDe("C-0007", "{C};F01;I01;Papel;10;UN;12,50;7;ok", "{C};F01;I02;Caneta;10;UN;;;", "{C};F01;I03;Grampo;10;UN;1.250;;");
      const r = await chamar("POST", `/cotacoes/${c.id}/importar`, { tipo: "fornecedor", formato: "csv", arquivoNome: "resp.csv", texto });
      expect(r.status).toBe(201);
      expect(r.json).toMatchObject({ linhasLidas: 3, linhasGravadas: 1, linhasMantidas: 0, semPreco: 1, errosTotal: 1 });
      expect(r.json.erros).toEqual([expect.objectContaining({ linha: 4 })]);
      expect(r.json.importacaoId).toEqual(expect.any(String));
      expect(prisma._tabelas.cotacaoResposta).toHaveLength(1);
      expect(prisma._tabelas.cotacaoResposta[0]).toMatchObject({ situacao: "PENDENTE", origem: "CSV", precoUnitario: "12.50" });
    });

    it("corpo invalido e 400: os dois conteudos, nenhum, texto acima de 100000, formato ou tipo desconhecido, extra", async () => {
      const c = await semear(7);
      const url = `/cotacoes/${c.id}/importar`;
      const ok = { tipo: "fornecedor", formato: "csv", arquivoNome: "a.csv", texto: "x" };
      expect((await chamar("POST", url, { ...ok, conteudoBase64: "QUJD" })).status).toBe(400);
      expect((await chamar("POST", url, { tipo: "fornecedor", formato: "csv", arquivoNome: "a.csv" })).status).toBe(400);
      expect((await chamar("POST", url, { ...ok, texto: "a".repeat(100001) })).status).toBe(400);
      expect((await chamar("POST", url, { ...ok, formato: "pdf" })).status).toBe(400);
      expect((await chamar("POST", url, { ...ok, tipo: "outro" })).status).toBe(400);
      expect((await chamar("POST", url, { ...ok, arquivoNome: "" })).status).toBe(400);
      expect((await chamar("POST", url, { ...ok, arquivoNome: "n".repeat(121) })).status).toBe(400);
      expect((await chamar("POST", url, { ...ok, extra: 1 })).status).toBe(400);
      expect((await chamar("POST", url, { tipo: "fornecedor", formato: "xlsx", arquivoNome: "a.xlsx", texto: "x" })).status).toBe(400);
      expect((await chamar("POST", url, { tipo: "fornecedor", formato: "xlsx", arquivoNome: "a.xlsx", conteudoBase64: "nao e base64!" })).status).toBe(400);
      expect(prisma._tabelas.cotacaoImportacao).toHaveLength(0);
    });

    it("texto grande, abaixo do limite de 100000, chega ao servico (422 do arquivo, nao 400 do DTO)", async () => {
      const c = await semear(7);
      const grande = `${CAB}\n` + "a".repeat(99000);
      const r = await chamar("POST", `/cotacoes/${c.id}/importar`, { tipo: "fornecedor", formato: "csv", arquivoNome: "g.csv", texto: grande });
      expect(r.status).toBe(422);
    });

    it("arquivo estruturalmente invalido e 422 ARQUIVO_INVALIDO", async () => {
      const c = await semear(7);
      const r = await chamar("POST", `/cotacoes/${c.id}/importar`, { tipo: "fornecedor", formato: "csv", arquivoNome: "a.csv", texto: "a;b\n1;2" });
      expect(r.status).toBe(422);
      expect(r.json.codigo).toBe("ARQUIVO_INVALIDO");
    });

    it("concorrente com xlsx e 422 FORMATO_NAO_SUPORTADO (o xlsx de fornecedor e do plano 61-07)", async () => {
      const c = await semear(7);
      const x = await chamar("POST", `/cotacoes/${c.id}/importar`, { tipo: "concorrente", formato: "xlsx", arquivoNome: "a.xlsx", conteudoBase64: "QUJD" });
      expect(x.status).toBe(422);
      expect(x.json.codigo).toBe("FORMATO_NAO_SUPORTADO");
    });

    it("cotacao FECHADA ou CANCELADA recusa com 409 e nao grava", async () => {
      for (const status of ["FECHADA", "CANCELADA"]) {
        const c = await semear(status === "FECHADA" ? 20 : 21, status);
        const r = await chamar("POST", `/cotacoes/${c.id}/importar`, {
          tipo: "fornecedor",
          formato: "csv",
          arquivoNome: "a.csv",
          texto: csvDe(status === "FECHADA" ? "C-0020" : "C-0021", "{C};F01;I01;x;1;UN;5,00;;"),
        });
        expect(r.status).toBe(409);
        expect(r.json.codigo).toBe("COTACAO_NAO_EDITAVEL");
      }
      expect(prisma._tabelas.cotacaoResposta).toHaveLength(0);
    });

    it("reimportar o mesmo arquivo mantem a linha ACEITA; mudar o preco volta para PENDENTE", async () => {
      const c = await semear(7);
      const texto = csvDe("C-0007", "{C};F01;I01;x;1;UN;12,50;7;ok", "{C};F02;I01;x;1;UN;13,00;;");
      const corpo = (t: string) => ({ tipo: "fornecedor", formato: "csv", arquivoNome: "r.csv", texto: t });
      await chamar("POST", `/cotacoes/${c.id}/importar`, corpo(texto));
      await chamar("POST", `/cotacoes/${c.id}/respostas/aceitar`, { todasPendentes: true });

      const igual = await chamar("POST", `/cotacoes/${c.id}/importar`, corpo(texto));
      expect(igual.json).toMatchObject({ linhasGravadas: 0, linhasMantidas: 2 });
      let lista = await chamar("GET", `/cotacoes/${c.id}/respostas`);
      expect(lista.json.resumo).toMatchObject({ aceitas: 2, pendentes: 0 });

      const mudou = await chamar("POST", `/cotacoes/${c.id}/importar`, corpo(texto.replace("12,50", "11,00")));
      expect(mudou.json).toMatchObject({ linhasGravadas: 1, linhasMantidas: 1 });
      lista = await chamar("GET", `/cotacoes/${c.id}/respostas`);
      expect(lista.json.resumo).toMatchObject({ aceitas: 1, pendentes: 1 });
    });

    it("isolamento: a coluna cotacao de outra cotacao e erro de linha e ids de uma cotacao nao gravam na outra", async () => {
      const a = await semear(7);
      const b = await semear(8);
      const r = await chamar("POST", `/cotacoes/${b.id}/importar`, {
        tipo: "fornecedor",
        formato: "csv",
        arquivoNome: "a.csv",
        texto: csvDe("C-0007", "{C};F01;I01;x;1;UN;5,00;;"),
      });
      expect(r.status).toBe(201);
      expect(r.json).toMatchObject({ linhasGravadas: 0, errosTotal: 1 });
      expect(r.json.erros[0].mensagem).toContain("não é esta cotação (C-0008)");
      expect(prisma._tabelas.cotacaoResposta).toHaveLength(0);
      expect(a.id).not.toBe(b.id);
    });
  });

  describe("GET respostas", () => {
    it("devolve cotacao, itens, fornecedores, respostas e resumo", async () => {
      const c = await semear(7);
      await chamar("POST", `/cotacoes/${c.id}/importar`, {
        tipo: "fornecedor",
        formato: "csv",
        arquivoNome: "a.csv",
        texto: csvDe("C-0007", "{C};F02;I02;x;1;UN;3,5;4;obs", "{C};F01;I01;x;1;UN;12,50;;"),
      });
      const r = await chamar("GET", `/cotacoes/${c.id}/respostas`);
      expect(r.status).toBe(200);
      expect(r.json.cotacao).toMatchObject({ id: c.id, numero: "C-0007", status: "ABERTA" });
      expect(r.json.itens.map((i: any) => i.codigo)).toEqual(["I01", "I02", "I03"]);
      expect(r.json.itens[0]).toMatchObject({ nome: "Papel A4 75g", quantidade: "10.000" });
      expect(r.json.fornecedores.map((f: any) => f.codigo)).toEqual(["F01", "F02"]);
      expect(r.json.respostas).toHaveLength(2);
      expect(r.json.respostas[0]).toEqual({
        id: expect.any(String),
        itemCodigo: "I01",
        fornecedorCodigo: "F01",
        precoUnitario: "12.5000",
        prazoDias: null,
        observacao: null,
        situacao: "PENDENTE",
        origem: "CSV",
        atualizadoEm: expect.any(String),
      });
      expect(r.json.respostas[1]).toMatchObject({ itemCodigo: "I02", fornecedorCodigo: "F02", precoUnitario: "3.5000", prazoDias: 4, observacao: "obs" });
      expect(r.json.resumo).toEqual({ total: 2, pendentes: 2, aceitas: 0, descartadas: 0 });
    });

    it("so lista respostas da propria cotacao; cotacao inexistente 404", async () => {
      const a = await semear(7);
      const b = await semear(8);
      await chamar("POST", `/cotacoes/${a.id}/respostas`, { itemCodigo: "I01", fornecedorCodigo: "F01", precoUnitario: "5,00" });
      expect((await chamar("GET", `/cotacoes/${a.id}/respostas`)).json.respostas).toHaveLength(1);
      expect((await chamar("GET", `/cotacoes/${b.id}/respostas`)).json.respostas).toHaveLength(0);
      expect((await chamar("GET", `/cotacoes/${UUID_INEXISTENTE}/respostas`)).status).toBe(404);
    });
  });

  describe("PATCH respostas/:respostaId", () => {
    async function umaResposta(c: Cotacao): Promise<string> {
      await chamar("POST", `/cotacoes/${c.id}/importar`, {
        tipo: "fornecedor",
        formato: "csv",
        arquivoNome: "a.csv",
        texto: csvDe(`C-${String(prisma._tabelas.cotacao.find((x) => x.id === c.id)!.numeroCotacao).padStart(4, "0")}`, "{C};F01;I01;x;1;UN;12,50;7;ok"),
      });
      return prisma._tabelas.cotacaoResposta.find((r) => r.cotacaoItemId === c.itens.I01)!.id;
    }

    it("edita o preco com a mesma gramatica, prazo, observacao e situacao", async () => {
      const c = await semear(7);
      const id = await umaResposta(c);
      const r = await chamar("PATCH", `/cotacoes/${c.id}/respostas/${id}`, { precoUnitario: "1.234,50", prazoDias: 3, observacao: "  novo  ", situacao: "ACEITA" });
      expect(r.status).toBe(200);
      expect(r.json).toMatchObject({ id, precoUnitario: "1234.5000", prazoDias: 3, observacao: "novo", situacao: "ACEITA" });
      const limpar = await chamar("PATCH", `/cotacoes/${c.id}/respostas/${id}`, { prazoDias: null, observacao: "" });
      expect(limpar.json).toMatchObject({ prazoDias: null, observacao: null, precoUnitario: "1234.5000" });
    });

    it("descartar e uma situacao: a linha continua existindo", async () => {
      const c = await semear(7);
      const id = await umaResposta(c);
      const r = await chamar("PATCH", `/cotacoes/${c.id}/respostas/${id}`, { situacao: "DESCARTADA" });
      expect(r.json.situacao).toBe("DESCARTADA");
      expect(prisma._tabelas.cotacaoResposta).toHaveLength(1);
      expect((await chamar("GET", `/cotacoes/${c.id}/respostas`)).json.resumo).toMatchObject({ descartadas: 1, pendentes: 0 });
    });

    it("preco ambiguo, zero ou vazio e 400; corpo vazio e 400; situacao desconhecida e 400", async () => {
      const c = await semear(7);
      const id = await umaResposta(c);
      const url = `/cotacoes/${c.id}/respostas/${id}`;
      const ambiguo = await chamar("PATCH", url, { precoUnitario: "1.250" });
      expect(ambiguo.status).toBe(400);
      expect(ambiguo.json.codigo).toBe("VALOR_INVALIDO");
      expect((await chamar("PATCH", url, { precoUnitario: "0" })).status).toBe(400);
      expect((await chamar("PATCH", url, { precoUnitario: "" })).status).toBe(400);
      expect((await chamar("PATCH", url, {})).status).toBe(400);
      expect((await chamar("PATCH", url, { situacao: "TALVEZ" })).status).toBe(400);
      expect((await chamar("PATCH", url, { precoUnitario: 12.5 })).status).toBe(400);
      expect(prisma._tabelas.cotacaoResposta[0].precoUnitario).toBe("12.50");
    });

    it("resposta de outra cotacao e 404 RESPOSTA_NAO_ENCONTRADA", async () => {
      const a = await semear(7);
      const b = await semear(8);
      const idA = await umaResposta(a);
      const r = await chamar("PATCH", `/cotacoes/${b.id}/respostas/${idA}`, { situacao: "ACEITA" });
      expect(r.status).toBe(404);
      expect(r.json.codigo).toBe("RESPOSTA_NAO_ENCONTRADA");
      expect(prisma._tabelas.cotacaoResposta[0].situacao).toBe("PENDENTE");
      expect((await chamar("PATCH", `/cotacoes/${a.id}/respostas/${UUID_INEXISTENTE}`, { situacao: "ACEITA" })).status).toBe(404);
    });

    it("cotacao FECHADA ou CANCELADA recusa com 409", async () => {
      const c = await semear(7);
      const id = await umaResposta(c);
      for (const status of ["FECHADA", "CANCELADA"]) {
        await prisma.cotacao.update({ where: { id: c.id }, data: { status } });
        const r = await chamar("PATCH", `/cotacoes/${c.id}/respostas/${id}`, { situacao: "ACEITA" });
        expect(r.status).toBe(409);
        expect(r.json.codigo).toBe("COTACAO_NAO_EDITAVEL");
      }
      expect(prisma._tabelas.cotacaoResposta[0].situacao).toBe("PENDENTE");
    });
  });

  describe("POST respostas/aceitar", () => {
    async function tresRespostas(c: Cotacao): Promise<string[]> {
      await chamar("POST", `/cotacoes/${c.id}/importar`, {
        tipo: "fornecedor",
        formato: "csv",
        arquivoNome: "a.csv",
        texto: csvDe("C-0007", "{C};F01;I01;x;1;UN;1,00;;", "{C};F01;I02;x;1;UN;2,00;;", "{C};F02;I01;x;1;UN;3,00;;"),
      });
      return prisma._tabelas.cotacaoResposta.map((r) => r.id);
    }

    it("aceita por ids e so mexe nos ids enviados", async () => {
      const c = await semear(7);
      const ids = await tresRespostas(c);
      const r = await chamar("POST", `/cotacoes/${c.id}/respostas/aceitar`, { ids: ids.slice(0, 2) });
      expect(r.status).toBe(200);
      expect(r.json).toEqual({ aceitas: 2 });
      expect((await chamar("GET", `/cotacoes/${c.id}/respostas`)).json.resumo).toMatchObject({ aceitas: 2, pendentes: 1 });
      // Repetir nao conta de novo.
      expect((await chamar("POST", `/cotacoes/${c.id}/respostas/aceitar`, { ids: ids.slice(0, 2) })).json).toEqual({ aceitas: 0 });
    });

    it("todasPendentes aceita as pendentes e preserva as descartadas", async () => {
      const c = await semear(7);
      const ids = await tresRespostas(c);
      await chamar("PATCH", `/cotacoes/${c.id}/respostas/${ids[0]}`, { situacao: "DESCARTADA" });
      const r = await chamar("POST", `/cotacoes/${c.id}/respostas/aceitar`, { todasPendentes: true });
      expect(r.json).toEqual({ aceitas: 2 });
      expect((await chamar("GET", `/cotacoes/${c.id}/respostas`)).json.resumo).toMatchObject({ aceitas: 2, descartadas: 1, pendentes: 0 });
    });

    it("os dois, nenhum, todasPendentes false, mais de 200 ids, id nao uuid ou lista vazia e 400", async () => {
      const c = await semear(7);
      const ids = await tresRespostas(c);
      const url = `/cotacoes/${c.id}/respostas/aceitar`;
      expect((await chamar("POST", url, { ids, todasPendentes: true })).status).toBe(400);
      expect((await chamar("POST", url, {})).status).toBe(400);
      expect((await chamar("POST", url, { todasPendentes: false })).status).toBe(400);
      expect((await chamar("POST", url, { ids: Array.from({ length: 201 }, () => UUID_INEXISTENTE) })).status).toBe(400);
      expect((await chamar("POST", url, { ids: ["abc"] })).status).toBe(400);
      expect((await chamar("POST", url, { ids: [] })).status).toBe(400);
      expect((await chamar("GET", `/cotacoes/${c.id}/respostas`)).json.resumo.aceitas).toBe(0);
    });

    it("id de outra cotacao e 404 e nada muda; cotacao fechada e 409", async () => {
      const a = await semear(7);
      const b = await semear(8);
      const ids = await tresRespostas(a);
      const r = await chamar("POST", `/cotacoes/${b.id}/respostas/aceitar`, { ids: [ids[0]] });
      expect(r.status).toBe(404);
      expect(r.json.codigo).toBe("RESPOSTA_NAO_ENCONTRADA");
      expect((await chamar("POST", `/cotacoes/${b.id}/respostas/aceitar`, { todasPendentes: true })).json).toEqual({ aceitas: 0 });
      expect((await chamar("GET", `/cotacoes/${a.id}/respostas`)).json.resumo.aceitas).toBe(0);

      await prisma.cotacao.update({ where: { id: a.id }, data: { status: "FECHADA" } });
      expect((await chamar("POST", `/cotacoes/${a.id}/respostas/aceitar`, { todasPendentes: true })).status).toBe(409);
    });
  });

  describe("POST respostas (manual)", () => {
    it("grava origem MANUAL ja ACEITA e substitui a linha existente do mesmo par", async () => {
      const c = await semear(7);
      await chamar("POST", `/cotacoes/${c.id}/importar`, {
        tipo: "fornecedor",
        formato: "csv",
        arquivoNome: "a.csv",
        texto: csvDe("C-0007", "{C};F01;I01;x;1;UN;12,50;;"),
      });
      const r = await chamar("POST", `/cotacoes/${c.id}/respostas`, { itemCodigo: "i01", fornecedorCodigo: "f01", precoUnitario: "11,90", prazoDias: 5, observacao: "por telefone" });
      expect(r.status).toBe(201);
      expect(r.json).toMatchObject({ itemCodigo: "I01", fornecedorCodigo: "F01", precoUnitario: "11.9000", prazoDias: 5, observacao: "por telefone", situacao: "ACEITA", origem: "MANUAL" });
      expect(prisma._tabelas.cotacaoResposta).toHaveLength(1);
      expect((await chamar("GET", `/cotacoes/${c.id}/respostas`)).json.resumo).toMatchObject({ aceitas: 1, pendentes: 0 });
    });

    it("codigo desconhecido e 404; preco invalido ou vazio e 400; codigo mal formado e 400; cotacao fechada 409", async () => {
      const c = await semear(7);
      const url = `/cotacoes/${c.id}/respostas`;
      const base = { itemCodigo: "I01", fornecedorCodigo: "F01", precoUnitario: "5,00" };
      const itemX = await chamar("POST", url, { ...base, itemCodigo: "I09" });
      expect([itemX.status, itemX.json.codigo]).toEqual([404, "ITEM_NAO_ENCONTRADO"]);
      const fornX = await chamar("POST", url, { ...base, fornecedorCodigo: "F09" });
      expect([fornX.status, fornX.json.codigo]).toEqual([404, "FORNECEDOR_NAO_ENCONTRADO"]);
      expect((await chamar("POST", url, { ...base, precoUnitario: "1.250" })).status).toBe(400);
      expect((await chamar("POST", url, { ...base, precoUnitario: "" })).status).toBe(400);
      expect((await chamar("POST", url, { ...base, precoUnitario: "-3" })).status).toBe(400);
      expect((await chamar("POST", url, { ...base, itemCodigo: "banana" })).status).toBe(400);
      expect((await chamar("POST", url, { ...base, prazoDias: 400 })).status).toBe(400);
      expect(prisma._tabelas.cotacaoResposta).toHaveLength(0);

      await prisma.cotacao.update({ where: { id: c.id }, data: { status: "FECHADA" } });
      expect((await chamar("POST", url, base)).status).toBe(409);
    });
  });

  it("ida e volta: baixa o modelo de F01, preenche dois precos, importa, lista 2 PENDENTE, aceita tudo, lista 2 ACEITA", async () => {
    const c = await semear(7);
    const modelo = await chamar("GET", `/cotacoes/${c.id}/modelo-csv?fornecedor=F01`);
    expect(modelo.status).toBe(200);

    // Edicao de texto como faria a IA externa: preenche preco_unitario das linhas I01 e I03 e deixa I02 vazia.
    const preenchido = modelo.texto
      .split("\r\n")
      .map((l) => {
        if (l.startsWith("C-0007;F01;I01;")) return l.replace(/;;;$/, ";12,50;7;ok");
        if (l.startsWith("C-0007;F01;I03;")) return l.replace(/;;;$/, ";1.234,56;;");
        return l;
      })
      .join("\r\n");
    expect(preenchido).toContain("12,50;7;ok");

    const imp = await chamar("POST", `/cotacoes/${c.id}/importar`, { tipo: "fornecedor", formato: "csv", arquivoNome: "C-0007-F01.csv", texto: preenchido });
    expect(imp.status).toBe(201);
    expect(imp.json).toMatchObject({ linhasLidas: 3, linhasGravadas: 2, semPreco: 1, errosTotal: 0 });

    const antes = await chamar("GET", `/cotacoes/${c.id}/respostas`);
    expect(antes.json.respostas.map((r: any) => r.situacao)).toEqual(["PENDENTE", "PENDENTE"]);
    expect(antes.json.respostas.map((r: any) => r.precoUnitario)).toEqual(["12.5000", "1234.5600"]);

    expect((await chamar("POST", `/cotacoes/${c.id}/respostas/aceitar`, { todasPendentes: true })).json).toEqual({ aceitas: 2 });
    const depois = await chamar("GET", `/cotacoes/${c.id}/respostas`);
    expect(depois.json.respostas.map((r: any) => r.situacao)).toEqual(["ACEITA", "ACEITA"]);
    expect(depois.json.resumo).toEqual({ total: 2, pendentes: 0, aceitas: 2, descartadas: 0 });
  });
});
