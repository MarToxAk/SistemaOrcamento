/**
 * Tracer da Fase 61 (plano 61-17): requisicao HTTP admin-only ate a sequence do Postgres (emulada), com guards
 * reais (InternalAuthGuard global e AdminAuthGuard via @AdminOnly), ValidationPipe igual ao main.ts e Prisma em memoria.
 */
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";

import { PrismaService } from "../database/prisma.service";
import { InternalAuthGuard } from "../security/internal-auth.guard";
import { criarPrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import type { PrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import { CotacoesController } from "./cotacoes.controller";
import { CotacoesService } from "./cotacoes.service";

const CHAVE_INTERNA = "chave-interna-teste-61";
const CHAVE_ADMIN = "chave-admin-teste-61";
const TOKEN_FORNECEDOR = "tok-secreto-do-link-fornecedor-123456";

describe("CotacoesController (HTTP, tracer 61-17)", () => {
  let app: INestApplication;
  let base = "";
  let prisma: PrismaCotacaoFake;
  const envAnterior: Record<string, string | undefined> = {};

  async function chamar(
    metodo: string,
    caminho: string,
    corpo?: unknown,
    chaves: { interna?: string | null; admin?: string | null } = { interna: CHAVE_INTERNA, admin: CHAVE_ADMIN },
  ) {
    const h: Record<string, string> = { "content-type": "application/json" };
    if (chaves.interna) h["x-internal-api-key"] = chaves.interna;
    if (chaves.admin) h["x-admin-api-key"] = chaves.admin;
    const res = await fetch(`${base}/api${caminho}`, {
      method: metodo,
      headers: h,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const texto = await res.text();
    return { status: res.status, texto, json: JSON.parse(texto) as Record<string, any> };
  }

  beforeAll(async () => {
    for (const k of ["INTERNAL_API_KEY", "ADMIN_API_KEY"]) envAnterior[k] = process.env[k];
    process.env.INTERNAL_API_KEY = CHAVE_INTERNA;
    process.env.ADMIN_API_KEY = CHAVE_ADMIN;
    prisma = criarPrismaCotacaoFake();
    const modulo = await Test.createTestingModule({
      controllers: [CotacoesController],
      providers: [
        CotacoesService,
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

  it("so com a chave interna (sem admin) -> 401", async () => {
    const r = await chamar("POST", "/cotacoes", {}, { interna: CHAVE_INTERNA, admin: null });
    expect(r.status).toBe(401);
    const lista = await chamar("GET", "/cotacoes", undefined, { interna: CHAVE_INTERNA, admin: null });
    expect(lista.status).toBe(401);
    expect(prisma._tabelas.cotacao).toHaveLength(0);
  });

  it("com as duas chaves cria C-0001 e depois C-0002 em RASCUNHO", async () => {
    const a = await chamar("POST", "/cotacoes", { titulo: "  Papel A4 de dezembro  " });
    expect(a.status).toBe(201);
    expect(a.json).toMatchObject({ numero: "C-0001", numeroCotacao: 1, status: "RASCUNHO", titulo: "Papel A4 de dezembro" });
    const b = await chamar("POST", "/cotacoes", {});
    expect(b.status).toBe(201);
    expect(b.json).toMatchObject({ numero: "C-0002", numeroCotacao: 2, status: "RASCUNHO", titulo: null });
    expect(prisma._sequencias.Cotacao_numeroCotacao_seq).toBe(2);
  });

  it("lista mais recentes primeiro; q aceita C-0002 e titulo; status filtra", async () => {
    const todas = await chamar("GET", "/cotacoes");
    expect(todas.status).toBe(200);
    expect(todas.json.total).toBe(2);
    expect(todas.json.itens.map((i: any) => i.numero)).toEqual(["C-0002", "C-0001"]);
    expect(todas.json.itens[0]).toMatchObject({ totalItens: 0, totalFornecedores: 0, status: "RASCUNHO" });
    expect(todas.json).toMatchObject({ pagina: 1, tamanho: 20 });

    const porNumero = await chamar("GET", "/cotacoes?q=c-0002");
    expect(porNumero.json.itens.map((i: any) => i.numero)).toEqual(["C-0002"]);

    const porTitulo = await chamar("GET", "/cotacoes?q=PAPEL");
    expect(porTitulo.json.itens.map((i: any) => i.numero)).toEqual(["C-0001"]);

    const abertas = await chamar("GET", "/cotacoes?status=ABERTA");
    expect(abertas.status).toBe(200);
    expect(abertas.json.itens).toEqual([]);
    expect(abertas.json.total).toBe(0);

    const statusInvalido = await chamar("GET", "/cotacoes?status=XPTO");
    expect(statusInvalido.status).toBe(400);
  });

  it("detalhe traz itens [] e fornecedores []; com fornecedor semeado nao vaza o linkToken", async () => {
    const id = prisma._tabelas.cotacao.find((c) => c.numeroCotacao === 1)!.id as string;
    const vazio = await chamar("GET", `/cotacoes/${id}`);
    expect(vazio.status).toBe(200);
    expect(vazio.json).toMatchObject({ numero: "C-0001", itens: [], fornecedores: [] });

    await prisma.cotacaoFornecedor.create({
      data: { cotacaoId: id, codigo: "F01", nome: "Papelaria Exemplo", linkToken: TOKEN_FORNECEDOR },
    });
    await prisma.cotacaoItem.create({
      data: { cotacaoId: id, codigo: "I01", sequencia: 1, nome: "Papel A4", quantidade: "2.5" },
    });
    const r = await chamar("GET", `/cotacoes/${id}`);
    expect(r.status).toBe(200);
    expect(r.json.fornecedores).toHaveLength(1);
    expect(r.json.fornecedores[0]).not.toHaveProperty("linkToken");
    expect(r.json.fornecedores[0]).toMatchObject({ codigo: "F01", linkAtivo: true, linkExpiraEm: null });
    expect(r.json.itens[0]).toMatchObject({ codigo: "I01", quantidade: "2.500" });
    expect(r.texto).not.toContain(TOKEN_FORNECEDOR);

    const lista = await chamar("GET", "/cotacoes");
    expect(lista.texto).not.toContain(TOKEN_FORNECEDOR);
    expect(lista.json.itens.find((i: any) => i.numero === "C-0001")).toMatchObject({ totalItens: 1, totalFornecedores: 1 });
  });

  it("id malformado -> 400; uuid desconhecido -> 404 COTACAO_NAO_ENCONTRADA", async () => {
    const ruim = await chamar("GET", "/cotacoes/nao-e-uuid");
    expect(ruim.status).toBe(400);
    const ausente = await chamar("GET", "/cotacoes/6f1c1e2a-7b7e-4f5b-9a55-0d6f0d6f0d6f");
    expect(ausente.status).toBe(404);
    expect(ausente.json).toMatchObject({ codigo: "COTACAO_NAO_ENCONTRADA" });
  });

  it("titulo com 121 caracteres -> 400 e nada e criado", async () => {
    const antes = prisma._tabelas.cotacao.length;
    const r = await chamar("POST", "/cotacoes", { titulo: "x".repeat(121) });
    expect(r.status).toBe(400);
    expect(prisma._tabelas.cotacao).toHaveLength(antes);
  });
});
