/**
 * DELETE /api/propostas/:id por HTTP: chave interna (InternalAuthGuard real), ParseUUIDPipe, corpo de erro
 * { statusCode, codigo, mensagem } e exclusao efetiva. Prisma em memoria e Athos/PDF simulados: nenhum acesso real.
 */
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";

import { PrismaService } from "../database/prisma.service";
import { AthosService } from "../integrations/athos/athos.service";
import { AthosOrcamentoService } from "../integrations/athos/athos-orcamento.service";
import { PdfTemplatesService } from "../pdf-templates/pdf-templates.service";
import { InternalAuthGuard } from "../security/internal-auth.guard";
import { criarPrismaPropostaFake } from "./__fixtures__/prisma-proposta.fake";
import { PropostasController } from "./propostas.controller";
import { PropostasPdfService } from "./propostas-pdf.service";
import { PropostasService } from "./propostas.service";

const CHAVE_INTERNA = "chave-interna-teste-excluir";
const CHAVE_ADMIN = "chave-admin-teste-excluir";
const UUID_INEXISTENTE = "6f0f3a52-5c6e-4f43-8d3a-0f7a2f5b9c11";

describe("PropostasController (HTTP): DELETE :id", () => {
  let app: INestApplication;
  let base = "";
  const prisma = criarPrismaPropostaFake();
  const envAnterior: Record<string, string | undefined> = {};

  async function excluir(caminhoId: string, chave: string | null = CHAVE_INTERNA) {
    const headers: Record<string, string> = {};
    if (chave) headers["x-internal-api-key"] = chave;
    const res = await fetch(`${base}/api/propostas/${caminhoId}`, { method: "DELETE", headers });
    const json = (await res.json()) as Record<string, any>;
    return { status: res.status, json };
  }

  async function semear(dados: Record<string, unknown>): Promise<string> {
    const criada: any = await prisma.proposta.create({ data: dados });
    return criada.id;
  }

  beforeAll(async () => {
    for (const k of ["INTERNAL_API_KEY", "ADMIN_API_KEY"]) envAnterior[k] = process.env[k];
    process.env.INTERNAL_API_KEY = CHAVE_INTERNA;
    process.env.ADMIN_API_KEY = CHAVE_ADMIN;
    const modulo = await Test.createTestingModule({
      controllers: [PropostasController],
      providers: [
        PropostasService,
        { provide: PrismaService, useValue: prisma },
        { provide: AthosOrcamentoService, useValue: {} },
        { provide: AthosService, useValue: {} },
        { provide: PropostasPdfService, useValue: {} },
        { provide: PdfTemplatesService, useValue: {} },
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

  it.each(["RASCUNHO", "CANCELADA"])("exclui %s: 200 { id, excluida: true } e a proposta some", async (status) => {
    const id = await semear({ status });
    const r = await excluir(id);
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ id, excluida: true });
    expect(await prisma.proposta.findUnique({ where: { id } })).toBeNull();
  });

  it.each(["ENVIADA", "FECHADA", "LANCANDO"])("recusa %s: 409 EXCLUSAO_NAO_PERMITIDA e a proposta fica", async (status) => {
    const id = await semear({ status });
    const r = await excluir(id);
    expect(r.status).toBe(409);
    expect(r.json.codigo).toBe("EXCLUSAO_NAO_PERMITIDA");
    expect(typeof r.json.mensagem).toBe("string");
    expect(await prisma.proposta.findUnique({ where: { id } })).not.toBeNull();
  });

  it("recusa cancelada com PDF assinado: 409 EXCLUSAO_NAO_PERMITIDA e a proposta fica", async () => {
    const id = await semear({ status: "CANCELADA", pdfAssinado: true });
    const r = await excluir(id);
    expect(r.status).toBe(409);
    expect(r.json.codigo).toBe("EXCLUSAO_NAO_PERMITIDA");
    expect(await prisma.proposta.findUnique({ where: { id } })).not.toBeNull();
  });

  it("recusa com lancamento no Athos em andamento: 409 LANCAMENTO_EM_ANDAMENTO e a proposta fica", async () => {
    const id = await semear({ status: "CANCELADA", lancandoAthosEm: new Date() });
    const r = await excluir(id);
    expect(r.status).toBe(409);
    expect(r.json.codigo).toBe("LANCAMENTO_EM_ANDAMENTO");
    expect(await prisma.proposta.findUnique({ where: { id } })).not.toBeNull();
  });

  it("id fora do formato UUID: 400 pelo ParseUUIDPipe", async () => {
    const r = await excluir("nao-e-um-uuid");
    expect(r.status).toBe(400);
  });

  it("sem a chave interna: 401 e a proposta fica", async () => {
    const id = await semear({ status: "RASCUNHO" });
    const r = await excluir(id, null);
    expect(r.status).toBe(401);
    expect(await prisma.proposta.findUnique({ where: { id } })).not.toBeNull();
  });

  it("proposta inexistente: 404 PROPOSTA_NAO_ENCONTRADA", async () => {
    const r = await excluir(UUID_INEXISTENTE);
    expect(r.status).toBe(404);
    expect(r.json.codigo).toBe("PROPOSTA_NAO_ENCONTRADA");
  });
});
