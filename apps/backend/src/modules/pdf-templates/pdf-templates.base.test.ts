/**
 * pdf-templates.base.test.ts — quick 261128-g1i
 *
 * Template base para IA (GET /pdf-templates/base). Cobre:
 *  - o arquivo renderizado e IDENTICO ao do template padrao da familia (comentarios Handlebars somem);
 *  - o catalogo de variaveis cobre o builder REAL do contexto, nos dois sentidos (teste que morde);
 *  - o arquivo baixado, sem edicao, passa em validateUpload e no render hardened;
 *  - nenhum dado real da empresa (sentinela de ambiente);
 *  - HTTP com guards reais: admin-only, familia invalida 400, headers de download.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { INestApplication } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import { PdfTemplateFamilia } from "@prisma/client";
import Handlebars from "handlebars";

import { PrismaService } from "../database/prisma.service";
import { QuotesPdfStorageService } from "../quotes/quotes-pdf-storage.service";
import { InternalAuthGuard } from "../security/internal-auth.guard";
import { PdfTemplatesController } from "./pdf-templates.controller";
import {
  catalogoDa,
  contextoDeExemplo,
  documentadasSemContexto,
  gerarTemplateBase,
  caminhosDoContexto,
  variaveisSemDocumentacao,
} from "./pdf-templates.base";
import { PdfTemplatesService } from "./pdf-templates.service";

const TEMPLATES_DIR = path.resolve(__dirname, "..", "..", "..", "templates");

const FAMILIAS_TESTADAS: PdfTemplateFamilia[] = [PdfTemplateFamilia.ORCAMENTO, PdfTemplateFamilia.PROPOSTA];

const PRESET_DA_FAMILIA: Record<string, string> = {
  PROPOSTA: "proposta-institucional.hbs",
  ORCAMENTO: "quote-default.hbs",
};

const BOMCUSTO_LITERALS = [/BOMCUSTO/i, /BOM CUSTO/i, /62\.391\.927/, /62391927/, /ilhabela/i];

function renderHardened(source: string, contexto: Record<string, unknown>): string {
  const hbs = Handlebars.create();
  const template = hbs.compile(source, { knownHelpers: {}, knownHelpersOnly: true, strict: false, noEscape: false });
  return template(contexto);
}

function colapsar(html: string): string {
  return html.replace(/\s+/g, " ").trim();
}

const REGEX_COMENTARIO = /\{\{!--[\s\S]*?--\}\}/g;

function comentariosDe(texto: string): string[] {
  return texto.match(REGEX_COMENTARIO) ?? [];
}

function foraDosComentarios(texto: string): string {
  return texto.replace(REGEX_COMENTARIO, "");
}

function servicoReal(): PdfTemplatesService {
  return new PdfTemplatesService({} as unknown as PrismaService);
}

describe.each(FAMILIAS_TESTADAS)("gerarTemplateBase(%s)", (familia) => {
  const texto = gerarTemplateBase(familia);
  const contexto = contextoDeExemplo(familia);
  const catalogo = catalogoDa(familia);

  it("comeca pelo comentario de instrucoes para IA", () => {
    expect(texto.startsWith("{{!--")).toBe(true);
    expect(texto).toContain("OBJETIVO");
    expect(texto).toContain("REGRAS QUE NAO PODEM SER QUEBRADAS");
    expect(texto).toContain("DADOS DE EXEMPLO");
    expect(texto).toContain("COMO TESTAR E ENVIAR");
  });

  it("renderiza o MESMO HTML do template padrao da familia (comentarios somem)", () => {
    const original = readFileSync(path.join(TEMPLATES_DIR, PRESET_DA_FAMILIA[familia]), "utf-8");
    const esperado = colapsar(renderHardened(original, contexto));
    const obtido = colapsar(renderHardened(texto, contexto));
    expect(obtido).toBe(esperado);
    expect(obtido.length).toBeGreaterThan(500);
  });

  it("documenta TODA variavel do builder real (e so as que existem)", () => {
    expect(variaveisSemDocumentacao(contexto, catalogo)).toEqual([]);
    expect(documentadasSemContexto(contexto, catalogo)).toEqual([]);
    for (const caminho of caminhosDoContexto(contexto)) {
      expect(texto).toContain(`\n  ${caminho} | `);
    }
  });

  it("o teste de cobertura morde: variavel nova no builder sem documentacao e detectada", () => {
    const comNova = { ...contexto, novaVariavelDeTeste: "x" };
    expect(variaveisSemDocumentacao(comNova, catalogo)).toEqual(["novaVariavelDeTeste"]);
    const semUma = Object.fromEntries(Object.entries(contexto).filter(([k]) => k !== caminhosDoContexto(contexto)[0]));
    expect(documentadasSemContexto(semUma, catalogo).length).toBeGreaterThan(0);
  });

  it("passa em validateUpload SEM edicao e fica abaixo de 512 KB", () => {
    expect(servicoReal().validateUpload(texto)).toBe(texto);
    expect(Buffer.byteLength(texto, "utf8")).toBeLessThan(512 * 1024);
  });

  it("os comentarios nao tem tag aberta e o corpo nao tem chave tripla nem URL externa", () => {
    const comentarios = comentariosDe(texto);
    expect(comentarios.length).toBeGreaterThan(5);
    for (const c of comentarios) {
      expect(c).not.toMatch(/[<>]/);
    }
    const corpo = foraDosComentarios(texto);
    expect(corpo).not.toContain("{{{");
    expect(corpo).not.toMatch(/\{\{&/);
    const semXmlns = corpo.replace(/xmlns=["']http:\/\/www\.w3\.org\/[^"']*["']/g, "");
    expect(semXmlns).not.toMatch(/https?:\/\//i);
  });

  it("compila e renderiza com os dados de exemplo em knownHelpersOnly", () => {
    expect(() => renderHardened(texto, contexto)).not.toThrow();
  });

  it("nao vaza dado real: ambiente sentinela nunca entra no arquivo", () => {
    const anterior = { nome: process.env.EMPRESA_NOME, cnpj: process.env.EMPRESA_CNPJ };
    process.env.EMPRESA_NOME = "SENTINELA-EMPRESA-REAL";
    process.env.EMPRESA_CNPJ = "SENTINELA-CNPJ-REAL";
    try {
      const gerado = gerarTemplateBase(familia);
      expect(gerado).not.toContain("SENTINELA");
      for (const literal of BOMCUSTO_LITERALS) expect(gerado).not.toMatch(literal);
      expect(gerado).toBe(texto);
    } finally {
      if (anterior.nome === undefined) delete process.env.EMPRESA_NOME;
      else process.env.EMPRESA_NOME = anterior.nome;
      if (anterior.cnpj === undefined) delete process.env.EMPRESA_CNPJ;
      else process.env.EMPRESA_CNPJ = anterior.cnpj;
    }
  });

  it("nao documenta custo, margem nem ajuste (lista branca D-12)", () => {
    const caminhos = caminhosDoContexto(contexto).join(" ");
    expect(caminhos).not.toMatch(/custo|margem|ajuste|precoBase/i);
    expect(catalogo.map((v) => v.caminho).join(" ")).not.toMatch(/custo|margem|ajuste|precoBase/i);
  });
});

describe("gerarTemplateBase(ORCAMENTO): so variaveis que existem de verdade", () => {
  const texto = gerarTemplateBase(PdfTemplateFamilia.ORCAMENTO);

  it.each(["pencilsTopUrl", "pencilsBottomUrl", "valoracrescimo"])(
    "%s nao e documentada como variavel (sem linha da lista)",
    (nome) => {
      expect(texto).not.toContain(`\n  ${nome} | `);
      expect(catalogoDa(PdfTemplateFamilia.ORCAMENTO).map((v) => v.caminho)).not.toContain(nome);
      expect(caminhosDoContexto(contextoDeExemplo(PdfTemplateFamilia.ORCAMENTO))).not.toContain(nome);
    },
  );

  it("o comentario das faixas diz que sao decorativas e inertes", () => {
    expect(texto).toMatch(/decorativas e inertes/);
  });
});

describe("caminhosDoContexto", () => {
  it("emite containers e folhas, une as chaves dos elementos da lista e conta chaves undefined", () => {
    const caminhos = caminhosDoContexto({
      a: 1,
      b: { c: null, d: { e: "x" } },
      lista: [{ x: 1 }, { y: 2, z: undefined }],
      vazia: [],
    });
    expect(caminhos).toEqual([
      "a",
      "b",
      "b.c",
      "b.d",
      "b.d.e",
      "lista",
      "lista[].x",
      "lista[].y",
      "lista[].z",
      "vazia",
    ]);
  });
});

describe("GET /api/pdf-templates/base (guards reais)", () => {
  const CHAVE_INTERNA = "chave-interna-teste-g1i";
  const CHAVE_ADMIN = "chave-admin-teste-g1i";
  let app: INestApplication;
  let base = "";
  const envAnterior: Record<string, string | undefined> = {};

  async function baixar(query: string, chaves: { interna?: string | null; admin?: string | null } = {
    interna: CHAVE_INTERNA,
    admin: CHAVE_ADMIN,
  }) {
    const h: Record<string, string> = {};
    if (chaves.interna) h["x-internal-api-key"] = chaves.interna;
    if (chaves.admin) h["x-admin-api-key"] = chaves.admin;
    const res = await fetch(`${base}/api/pdf-templates/base${query}`, { headers: h });
    const corpo = await res.text();
    return { res, corpo };
  }

  beforeAll(async () => {
    for (const k of ["INTERNAL_API_KEY", "ADMIN_API_KEY"]) envAnterior[k] = process.env[k];
    process.env.INTERNAL_API_KEY = CHAVE_INTERNA;
    process.env.ADMIN_API_KEY = CHAVE_ADMIN;
    const modulo = await Test.createTestingModule({
      controllers: [PdfTemplatesController],
      providers: [
        PdfTemplatesService,
        { provide: PrismaService, useValue: {} },
        { provide: QuotesPdfStorageService, useValue: {} },
        { provide: ConfigService, useValue: { get: (k: string) => process.env[k] } },
        { provide: APP_GUARD, useClass: InternalAuthGuard },
      ],
    }).compile();
    app = modulo.createNestApplication();
    app.setGlobalPrefix("api");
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

  it.each(FAMILIAS_TESTADAS)("%s: 200, text/plain utf-8, attachment, nosniff e corpo aprovado por validateUpload", async (familia) => {
    const { res, corpo } = await baixar(`?familia=${familia}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/^text\/plain;\s*charset=utf-8$/i);
    expect(res.headers.get("content-disposition")).toBe(
      `attachment; filename="template-base-${familia.toLowerCase()}.hbs"`,
    );
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(servicoReal().validateUpload(corpo)).toBe(corpo);
    expect(corpo).toBe(gerarTemplateBase(familia));
  });

  it("sem a chave de admin -> 401", async () => {
    const { res } = await baixar("?familia=PROPOSTA", { interna: CHAVE_INTERNA, admin: null });
    expect(res.status).toBe(401);
  });

  it("sem a chave interna -> 401", async () => {
    const { res } = await baixar("?familia=PROPOSTA", { interna: null, admin: CHAVE_ADMIN });
    expect(res.status).toBe(401);
  });

  it("familia invalida -> 400", async () => {
    const { res } = await baixar("?familia=XYZ");
    expect(res.status).toBe(400);
  });

  it("familia ausente = ORCAMENTO (como as demais rotas)", async () => {
    const { res, corpo } = await baixar("");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="template-base-orcamento.hbs"');
    expect(corpo).toBe(gerarTemplateBase(PdfTemplateFamilia.ORCAMENTO));
  });
});
