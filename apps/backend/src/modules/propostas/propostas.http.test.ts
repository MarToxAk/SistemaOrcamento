/**
 * Teste HTTP do tracer da Fase 55 (plano 55-06): guards reais (InternalAuthGuard global e AdminAuthGuard via
 * @AdminOnly), ValidationPipe igual ao main.ts, Prisma em memoria e Athos simulado.
 */
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";

import { AthosService } from "../integrations/athos/athos.service";
import { AthosOrcamentoService, OrcamentoAthosError } from "../integrations/athos/athos-orcamento.service";
import { PrismaService } from "../database/prisma.service";
import { PdfTemplatesService } from "../pdf-templates/pdf-templates.service";
import { InternalAuthGuard } from "../security/internal-auth.guard";
import { criarPrismaPropostaFake } from "./__fixtures__/prisma-proposta.fake";
import { PreviewTemplatePropostaDto } from "./dto/propostas.dto";
import { PropostasController } from "./propostas.controller";
import { PropostasPdfService } from "./propostas-pdf.service";
import { PropostasService } from "./propostas.service";

const CHAVE_INTERNA = "chave-interna-teste-55";
const CHAVE_ADMIN = "chave-admin-teste-55";

describe("PropostasController (HTTP, tracer 55-06)", () => {
  let app: INestApplication;
  let base = "";
  const envAnterior: Record<string, string | undefined> = {};
  const obterProdutoProposta = jest.fn();
  const buscarProdutosProposta = jest.fn();
  const buscarClienteParaProposta = jest.fn();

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
    const json = (await res.json()) as Record<string, any>;
    return { status: res.status, json };
  }

  beforeAll(async () => {
    for (const k of ["INTERNAL_API_KEY", "ADMIN_API_KEY"]) envAnterior[k] = process.env[k];
    process.env.INTERNAL_API_KEY = CHAVE_INTERNA;
    process.env.ADMIN_API_KEY = CHAVE_ADMIN;
    const modulo = await Test.createTestingModule({
      controllers: [PropostasController],
      providers: [
        PropostasService,
        { provide: PrismaService, useValue: criarPrismaPropostaFake() },
        { provide: AthosOrcamentoService, useValue: { obterProdutoProposta, buscarProdutosProposta } },
        { provide: AthosService, useValue: { buscarClienteParaProposta } },
        { provide: PropostasPdfService, useValue: { capturarSnapshot: jest.fn(), gerarOficial: jest.fn() } },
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

  beforeEach(() => {
    obterProdutoProposta.mockReset().mockResolvedValue({
      idproduto: 60,
      descricao: "CANETA ESFEROGRAFICA AZUL",
      descricaoCurta: "Caneta azul",
      marca: "BIC",
      referencia: null,
      codigoBarra: null,
      preco: "3.456",
      emPromocao: false,
      estoqueLoja: "10.000",
      estoqueDeposito: "0.000",
      permiteFracionar: true,
      unidade: "UN",
      custoUnitario: "1.000",
    });
  });

  it("so com a chave interna (sem admin) -> 201: a rota esta aberta desde a Fase 56", async () => {
    const r = await chamar("POST", "/propostas", {}, { interna: CHAVE_INTERNA, admin: null });
    expect(r.status).toBe(201);
  });

  it("sem a chave interna -> 401", async () => {
    const r = await chamar("POST", "/propostas", {}, { interna: null, admin: CHAVE_ADMIN });
    expect(r.status).toBe(401);
  });

  it("cria rascunho, adiciona item 3,456 (mantem 3,456; total 6,91) e le o detalhe", async () => {
    const criado = await chamar("POST", "/propostas", {});
    expect(criado.status).toBe(201);
    expect(criado.json).toMatchObject({
      status: "RASCUNHO",
      validadeDias: 1,
      prazoEntregaDias: 15,
      total: "0.00",
      itens: [],
    });
    const id = criado.json.id as string;

    const adicionado = await chamar("POST", `/propostas/${id}/itens`, { idproduto: 60, quantidade: 2 });
    expect(adicionado.status).toBe(201);
    expect(adicionado.json.total).toBe("6.91");
    expect(adicionado.json.itens).toHaveLength(1);
    expect(adicionado.json.itens[0]).toMatchObject({
      sequencia: 1,
      idproduto: 60,
      nomeAthos: "CANETA ESFEROGRAFICA AZUL",
      nome: "CANETA ESFEROGRAFICA AZUL",
      unidade: "UN",
      quantidade: "2.000",
      precoBase: "3.456",
      ajuste: null,
      precoUnitario: "3.456",
      totalLinha: "6.91",
      custoUnitario: "1.000",
      abaixoDoCusto: false,
    });
    expect(adicionado.json.itens[0].margemPercentual).toBe("245.600");
    expect(obterProdutoProposta).toHaveBeenCalledWith(60);

    const lido = await chamar("GET", `/propostas/${id}`);
    expect(lido.status).toBe(200);
    expect(lido.json).toEqual(adicionado.json);
  });

  it("preco final enviado pelo navegador e recusado (whitelist) e nada e gravado", async () => {
    const criado = await chamar("POST", "/propostas", {});
    const r = await chamar("POST", `/propostas/${criado.json.id}/itens`, { idproduto: 60, quantidade: 1, precoUnitario: 0.01 });
    expect(r.status).toBe(400);
    const lido = await chamar("GET", `/propostas/${criado.json.id}`);
    expect(lido.json.itens).toHaveLength(0);
  });

  it("item avulso (so nome, quantidade e unidade): 201 com avulso, semPreco e idproduto nulo; total 0.00; preco final segue recusado", async () => {
    const criado = await chamar("POST", "/propostas", {});
    const id = criado.json.id as string;
    const r = await chamar("POST", `/propostas/${id}/itens`, { nome: "Tatame 1m x 1m 20cm", quantidade: 48, unidade: "un" });
    expect(r.status).toBe(201);
    expect(r.json.total).toBe("0.00");
    expect(r.json.itens[0]).toMatchObject({ avulso: true, semPreco: true, idproduto: null, nomeAthos: null, unidade: "UN", nome: "Tatame 1m x 1m 20cm" });
    expect(obterProdutoProposta).not.toHaveBeenCalled();

    const sem = await chamar("POST", `/propostas/${id}/itens`, { quantidade: 1 });
    expect(sem.status).toBe(422);
    expect(sem.json.codigo).toBe("NOME_OBRIGATORIO");

    const preco = await chamar("POST", `/propostas/${id}/itens`, { nome: "X", quantidade: 1, precoUnitario: 5 });
    expect(preco.status).toBe(400);
    const lido = await chamar("GET", `/propostas/${id}`);
    expect(lido.json.itens).toHaveLength(1);
  });

  it("produto inexistente -> 422 PRODUTO_INEXISTENTE", async () => {
    obterProdutoProposta.mockResolvedValue(null);
    const criado = await chamar("POST", "/propostas", {});
    const r = await chamar("POST", `/propostas/${criado.json.id}/itens`, { idproduto: 999, quantidade: 1 });
    expect(r.status).toBe(422);
    expect(r.json.codigo).toBe("PRODUTO_INEXISTENTE");
  });

  it("rotas estaticas (produtos, assinantes, clientes/:id, listagem) nao sao capturadas por :id", async () => {
    buscarProdutosProposta.mockReset().mockResolvedValue([{ idproduto: 60, descricao: "CANETA", custoUnitario: "1.000" }]);
    buscarClienteParaProposta.mockReset().mockResolvedValue({ idcliente: 5, razaoSocial: "MUNICIPIO DE ILHABELA", endereco: null });

    const produtos = await chamar("GET", "/propostas/produtos?q=caneta&limit=5");
    expect(produtos.status).toBe(200);
    expect(buscarProdutosProposta).toHaveBeenCalledWith("caneta", 5);

    const cliente = await chamar("GET", "/propostas/clientes/5");
    expect(cliente.status).toBe(200);
    expect(cliente.json.razaoSocial).toBe("MUNICIPIO DE ILHABELA");
    buscarClienteParaProposta.mockResolvedValueOnce(null);
    expect((await chamar("GET", "/propostas/clientes/6")).status).toBe(404);

    const assinantes = await chamar("GET", "/propostas/assinantes");
    expect(assinantes.status).toBe(200);
    expect(Array.isArray(assinantes.json)).toBe(true);

    const lista = await chamar("GET", "/propostas?tamanho=5");
    expect(lista.status).toBe(200);
    expect(lista.json).toMatchObject({ pagina: 1, tamanho: 5 });
    expect((await chamar("GET", "/propostas?tamanho=101")).status).toBe(400);
    expect((await chamar("GET", "/propostas?status=INEXISTENTE")).status).toBe(400);

    // Abertas com so a chave interna (Fase 56); sem a interna continuam 401.
    for (const caminho of ["/propostas/produtos?q=x", "/propostas/assinantes", "/propostas/clientes/5", "/propostas"]) {
      expect((await chamar("GET", caminho, undefined, { interna: CHAVE_INTERNA, admin: null })).status).toBe(200);
      expect((await chamar("GET", caminho, undefined, { interna: null, admin: CHAVE_ADMIN })).status).toBe(401);
    }
  });

  it("edita item (ajuste VALOR, nome), aplica margem em todos, remove item e edita cabecalho por HTTP", async () => {
    buscarClienteParaProposta.mockReset().mockResolvedValue({ idcliente: 5, razaoSocial: "MUNICIPIO DE ILHABELA", endereco: null });
    const criado = await chamar("POST", "/propostas", { numeroProcesso: "Pregao 1/2026", validadeDias: 5 });
    expect(criado.json).toMatchObject({ numeroProcesso: "Pregao 1/2026", validadeDias: 5 });
    const id = criado.json.id as string;
    const add = await chamar("POST", `/propostas/${id}/itens`, { idproduto: 60, quantidade: 2 });
    const itemId = add.json.itens[0].id as string;

    const ajustado = await chamar("PATCH", `/propostas/${id}/itens/${itemId}`, { nome: "Caneta azul", ajuste: { tipo: "VALOR", valor: 2.9 } });
    expect(ajustado.status).toBe(200);
    expect(ajustado.json.itens[0]).toMatchObject({ nome: "Caneta azul", precoUnitario: "2.900", totalLinha: "5.80" });

    // Preco final nunca vem do navegador.
    expect((await chamar("PATCH", `/propostas/${id}/itens/${itemId}`, { precoUnitario: 1 })).status).toBe(400);
    expect((await chamar("PATCH", `/propostas/${id}/itens/${itemId}`, { ajuste: { tipo: "PERCENTUAL", valor: 10 } })).status).toBe(400);
    expect((await chamar("PATCH", `/propostas/${id}/itens/${itemId}`, { ajuste: { tipo: "PERCENTUAL", valor: 10.5555 } })).status).toBe(400);
    const intacto = await chamar("GET", `/propostas/${id}`);
    expect(intacto.json.itens[0]).toMatchObject({ precoUnitario: "2.900", ajuste: { tipo: "VALOR", valor: "2.900" } });

    // Custo 1.000 do produto: margem 350 resulta em 4,50; a rota antiga nao existe mais.
    const margem = await chamar("POST", `/propostas/${id}/aplicar-margem`, { margem: 350 });
    expect(margem.status).toBe(201);
    expect(margem.json.itens[0]).toMatchObject({ precoUnitario: "4.500", ajuste: { tipo: "MARGEM", valor: "350.000" } });
    expect(margem.json.pulados).toEqual([]);
    expect((await chamar("POST", `/propostas/${id}/aplicar-percentual`, { percentual: 10 })).status).toBe(404);
    expect((await chamar("POST", `/propostas/${id}/aplicar-margem`, { margem: 1.2345 })).status).toBe(400);
    expect((await chamar("POST", `/propostas/${id}/aplicar-margem`, { margem: "abc" })).status).toBe(400);
    expect((await chamar("POST", `/propostas/${id}/aplicar-margem`, { margem: -100 })).status).toBe(400);

    const cab = await chamar("PATCH", `/propostas/${id}`, { idclienteAthos: 5, observacao: "Entregar no almoxarifado" });
    expect(cab.status).toBe(200);
    expect(cab.json.cliente).toMatchObject({ razaoSocial: "MUNICIPIO DE ILHABELA" });

    const removido = await chamar("DELETE", `/propostas/${id}/itens/${itemId}`);
    expect(removido.status).toBe(200);
    expect(removido.json).toMatchObject({ itens: [], total: "0.00" });
  });

  it("PATCH com ajuste MARGEM 350 sobre custo 15.600 resulta em 70.20 e markup 350.000 (D-31)", async () => {
    obterProdutoProposta.mockResolvedValue({
      idproduto: 61,
      descricao: "PRODUTO COM CUSTO",
      descricaoCurta: null,
      marca: null,
      referencia: null,
      codigoBarra: null,
      preco: "20.000",
      emPromocao: false,
      estoqueLoja: "10.000",
      estoqueDeposito: "0.000",
      permiteFracionar: true,
      unidade: "UN",
      custoUnitario: "15.600",
    });
    const criado = await chamar("POST", "/propostas", {});
    const id = criado.json.id as string;
    const add = await chamar("POST", `/propostas/${id}/itens`, { idproduto: 61, quantidade: 1 });
    const itemId = add.json.itens[0].id as string;

    const r = await chamar("PATCH", `/propostas/${id}/itens/${itemId}`, { ajuste: { tipo: "MARGEM", valor: 350 } });
    expect(r.status).toBe(200);
    expect(r.json.itens[0]).toMatchObject({
      precoUnitario: "70.200",
      totalLinha: "70.20",
      ajuste: { tipo: "MARGEM", valor: "350.000" },
      custoUnitario: "15.600",
      margemPercentual: "350.000",
      abaixoDoCusto: false,
    });
    const lido = await chamar("GET", `/propostas/${id}`);
    expect(lido.json).toEqual(r.json);
  });

  it("produto sem custo (null): custo e margem null, MARGEM responde 422 e o item segue sem ajuste", async () => {
    obterProdutoProposta.mockResolvedValue({
      idproduto: 62,
      descricao: "PRODUTO SEM CUSTO",
      descricaoCurta: null,
      marca: null,
      referencia: null,
      codigoBarra: null,
      preco: "5.000",
      emPromocao: false,
      estoqueLoja: "10.000",
      estoqueDeposito: "0.000",
      permiteFracionar: true,
      unidade: "UN",
      custoUnitario: null,
    });
    const criado = await chamar("POST", "/propostas", {});
    const id = criado.json.id as string;
    const add = await chamar("POST", `/propostas/${id}/itens`, { idproduto: 62, quantidade: 1 });
    expect(add.status).toBe(201);
    expect(add.json.itens[0].custoUnitario).toBeNull();
    expect(add.json.itens[0].margemPercentual).toBeNull();
    const itemId = add.json.itens[0].id as string;

    const r = await chamar("PATCH", `/propostas/${id}/itens/${itemId}`, { ajuste: { tipo: "MARGEM", valor: 10 } });
    expect(r.status).toBe(422);
    expect(r.json.codigo).toBe("VALOR_INVALIDO");
    expect(JSON.stringify(r.json)).toMatch(/custo/i);

    const lido = await chamar("GET", `/propostas/${id}`);
    expect(lido.json.itens[0].ajuste).toBeNull();
  });

  it("PATCH com custoUnitario valido responde 200 com o custo novo; negativo ou com 4 casas responde 400", async () => {
    const criado = await chamar("POST", "/propostas", {});
    const id = criado.json.id as string;
    const add = await chamar("POST", `/propostas/${id}/itens`, { idproduto: 60, quantidade: 1 });
    const itemId = add.json.itens[0].id as string;

    const ok = await chamar("PATCH", `/propostas/${id}/itens/${itemId}`, { custoUnitario: 15.6, unidade: "cx" });
    expect(ok.status).toBe(200);
    expect(ok.json.itens[0]).toMatchObject({ custoUnitario: "15.600", unidade: "CX" });
    expect((await chamar("PATCH", `/propostas/${id}/itens/${itemId}`, { custoUnitario: -1 })).status).toBe(400);
    expect((await chamar("PATCH", `/propostas/${id}/itens/${itemId}`, { custoUnitario: 1.2345 })).status).toBe(400);
    const lido = await chamar("GET", `/propostas/${id}`);
    expect(lido.json.itens[0].custoUnitario).toBe("15.600");
  });

  it("ajuste com tipo desconhecido ou margem -100 e recusado pelo ValidationPipe (400)", async () => {
    const criado = await chamar("POST", "/propostas", {});
    const id = criado.json.id as string;
    const add = await chamar("POST", `/propostas/${id}/itens`, { idproduto: 60, quantidade: 1 });
    const itemId = add.json.itens[0].id as string;
    expect((await chamar("PATCH", `/propostas/${id}/itens/${itemId}`, { ajuste: { tipo: "MARKUP", valor: 10 } })).status).toBe(400);
    expect((await chamar("PATCH", `/propostas/${id}/itens/${itemId}`, { ajuste: { tipo: "MARGEM", valor: -100 } })).status).toBe(400);
  });

  it("proposta inexistente -> 404 PROPOSTA_NAO_ENCONTRADA", async () => {
    const r = await chamar("GET", "/propostas/6f0f3a52-5c6e-4f43-8d3a-0f7a2f5b9c11");
    expect(r.status).toBe(404);
    expect(r.json.codigo).toBe("PROPOSTA_NAO_ENCONTRADA");
  });
});

describe("PropostasController (HTTP): gerar e recuperar (plano 55-17)", () => {
  let app: INestApplication;
  let base = "";
  const envAnterior: Record<string, string | undefined> = {};
  const obterProdutoProposta = jest.fn();
  const buscarClienteParaProposta = jest.fn();
  const exigirEscritaPropostaAtiva = jest.fn();
  const criarOrcamentoProposta = jest.fn();
  const buscarOrcamentoPorRefProposta = jest.fn();
  const capturarSnapshot = jest.fn();
  const gerarOficial = jest.fn();
  const prisma = criarPrismaPropostaFake();
  let propostasService: PropostasService;
  const UUID_INEXISTENTE = "6f0f3a52-5c6e-4f43-8d3a-0f7a2f5b9c11";
  const CORPO_GERAR = { assinanteNome: "Fulano de Tal", confirmar: true };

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
    const json = (await res.json()) as Record<string, any>;
    return { status: res.status, json };
  }

  /** Rascunho com cliente e um item, criado por HTTP; devolve o id. */
  async function propostaPronta(): Promise<string> {
    const criado = await chamar("POST", "/propostas", { idclienteAthos: 5 });
    const id = criado.json.id as string;
    const add = await chamar("POST", `/propostas/${id}/itens`, { idproduto: 60, quantidade: 2 });
    expect(add.status).toBe(201);
    return id;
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
        {
          provide: AthosOrcamentoService,
          useValue: { obterProdutoProposta, exigirEscritaPropostaAtiva, criarOrcamentoProposta, buscarOrcamentoPorRefProposta },
        },
        { provide: AthosService, useValue: { buscarClienteParaProposta } },
        { provide: PropostasPdfService, useValue: { capturarSnapshot, gerarOficial } },
        { provide: PdfTemplatesService, useValue: {} },
        { provide: ConfigService, useValue: { get: (k: string) => process.env[k] } },
        { provide: APP_GUARD, useClass: InternalAuthGuard },
      ],
    }).compile();
    propostasService = modulo.get(PropostasService);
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
    jest.restoreAllMocks();
    for (const m of [exigirEscritaPropostaAtiva, criarOrcamentoProposta, buscarOrcamentoPorRefProposta, capturarSnapshot, gerarOficial]) m.mockReset();
    // A sequence simulada recomeca em cada caso: o primeiro gerar de cada teste recebe o numero 1.
    prisma._sequencia.valor = 0;
    buscarClienteParaProposta.mockReset().mockResolvedValue({ idcliente: 5, razaoSocial: "MUNICIPIO DE TESTE", endereco: null });
    obterProdutoProposta.mockReset().mockResolvedValue({
      idproduto: 60,
      descricao: "CANETA ESFEROGRAFICA AZUL",
      descricaoCurta: "Caneta azul",
      marca: "BIC",
      referencia: null,
      codigoBarra: null,
      preco: "3.500",
      emPromocao: false,
      estoqueLoja: "10.000",
      estoqueDeposito: "0.000",
      permiteFracionar: true,
      unidade: "UN",
      custoUnitario: "1.000",
    });
    capturarSnapshot.mockResolvedValue({
      versao: 1,
      banco: { banco: "Banco Teste", agencia: "0001", conta: "12345-6", titular: "Empresa Teste Ltda", documentoTitular: "00.000.000/0001-00" },
      empresa: { nome: "Empresa Teste Ltda", cnpj: "00.000.000/0001-00", endereco: "Rua Teste, 1" },
      template: { origem: "EMPACOTADO", source: "<html>segredo-do-template</html>" },
    });
    gerarOficial.mockResolvedValue({ objectName: "propostas/teste.pdf" });
    criarOrcamentoProposta.mockResolvedValue({ idorcamento: 555, senhabalcao: 12, data: "2026-11-27", hora: "09:00:00", valorTotal: "7.00", recuperado: false });
  });

  describe("POST :id/gerar", () => {
    it.each([
      ["sem confirmar", { assinanteNome: "Fulano" }],
      ["confirmar false", { assinanteNome: "Fulano", confirmar: false }],
      ["confirmar como texto", { assinanteNome: "Fulano", confirmar: "true" }],
      ["sem assinanteNome", { confirmar: true }],
      ["assinanteNome vazio", { assinanteNome: "", confirmar: true }],
    ])("%s responde 400 e nao chama o servico", async (_nome, corpo) => {
      const gerar = jest.spyOn(propostasService, "gerar");
      const r = await chamar("POST", `/propostas/${UUID_INEXISTENTE}/gerar`, corpo);
      expect(r.status).toBe(400);
      expect(gerar).not.toHaveBeenCalled();
      expect(criarOrcamentoProposta).not.toHaveBeenCalled();
    });

    it("sem a chave interna responde 401 e nao chama o servico; so com a interna segue o fluxo (404 para id inexistente)", async () => {
      const gerar = jest.spyOn(propostasService, "gerar");
      expect((await chamar("POST", `/propostas/${UUID_INEXISTENTE}/gerar`, CORPO_GERAR, { interna: null, admin: CHAVE_ADMIN })).status).toBe(401);
      expect((await chamar("POST", `/propostas/${UUID_INEXISTENTE}/gerar`, CORPO_GERAR, { interna: null, admin: null })).status).toBe(401);
      expect(gerar).not.toHaveBeenCalled();
      expect((await chamar("POST", `/propostas/${UUID_INEXISTENTE}/gerar`, CORPO_GERAR, { interna: CHAVE_INTERNA, admin: null })).status).toBe(404);
      expect(gerar).toHaveBeenCalledTimes(1);
    });

    it("id fora do formato UUID responde 400 e nao chama o servico", async () => {
      const gerar = jest.spyOn(propostasService, "gerar");
      const r = await chamar("POST", "/propostas/nao-e-uuid/gerar", CORPO_GERAR);
      expect(r.status).toBe(400);
      expect(gerar).not.toHaveBeenCalled();
    });

    it("confirmar ausente ou falso responde 400 e a mensagem nao cita o Athos", async () => {
      for (const corpo of [{ assinanteNome: "Fulano" }, { assinanteNome: "Fulano", confirmar: false }]) {
        const r = await chamar("POST", `/propostas/${UUID_INEXISTENTE}/gerar`, corpo);
        expect(r.status).toBe(400);
        const texto = JSON.stringify(r.json);
        expect(texto).toMatch(/confirmar/);
        expect(texto).not.toMatch(/athos/i);
      }
    });

    it("gerar nao exige a flag nem chama o Athos", async () => {
      const id = await propostaPronta();
      // Se o gerar ainda consultasse a flag, este mock derrubaria a chamada com 503.
      exigirEscritaPropostaAtiva.mockImplementation(() => {
        throw new OrcamentoAthosError("ESCRITA_DESABILITADA", "A gravacao de propostas no Athos esta desabilitada.", 503);
      });
      // O item foi adicionado acima (obterProdutoProposta); zera o contador para provar que o gerar nao o usa.
      obterProdutoProposta.mockClear();
      buscarClienteParaProposta.mockClear();

      const r = await chamar("POST", `/propostas/${id}/gerar`, CORPO_GERAR);

      expect(r.status).toBe(201);
      expect(exigirEscritaPropostaAtiva).not.toHaveBeenCalled();
      expect(criarOrcamentoProposta).not.toHaveBeenCalled();
      expect(buscarOrcamentoPorRefProposta).not.toHaveBeenCalled();
      expect(obterProdutoProposta).not.toHaveBeenCalled();
    });

    it("gerar valido responde 201 ENVIADA com P-0001 e o detalhe seguinte nao contem pdfSnapshot", async () => {
      const id = await propostaPronta();

      const r = await chamar("POST", `/propostas/${id}/gerar`, CORPO_GERAR);

      expect(r.status).toBe(201);
      expect(r.json).toMatchObject({ id, status: "ENVIADA", numeroProposta: 1, numeroExibicao: "P-0001", pdfDisponivel: true });
      expect(r.json).not.toHaveProperty("idorcamentoAthos");
      expect(gerarOficial).toHaveBeenCalledTimes(1);
      const linha = prisma._propostas.find((p) => p.id === id)!;
      expect(linha.pdfSnapshot).not.toBeNull();
      expect(linha.idorcamentoAthos ?? null).toBeNull();

      const detalhe = await chamar("GET", `/propostas/${id}`);
      expect(detalhe.status).toBe(200);
      expect(detalhe.json).toMatchObject({ status: "ENVIADA", numeroProposta: 1, numeroExibicao: "P-0001" });
      const texto = JSON.stringify(detalhe.json);
      expect(texto).not.toContain("pdfSnapshot");
      expect(texto).not.toContain("segredo-do-template");
      expect(JSON.stringify(r.json)).not.toContain("pdfSnapshot");
    });
  });

  describe("POST :id/recuperar", () => {
    it("com id valido chama recuperarLancamento e devolve o corpo", async () => {
      const resposta = { id: UUID_INEXISTENTE, status: "RASCUNHO" as const, mensagem: "Nenhum orcamento encontrado." };
      const recuperar = jest.spyOn(propostasService, "recuperarLancamento").mockResolvedValueOnce(resposta);

      const r = await chamar("POST", `/propostas/${UUID_INEXISTENTE}/recuperar`);

      expect(r.status).toBe(201);
      expect(r.json).toEqual(resposta);
      expect(recuperar).toHaveBeenCalledTimes(1);
      expect(recuperar).toHaveBeenCalledWith(UUID_INEXISTENTE);
    });

    it("sem a chave interna responde 401 e nao chama o servico; so com a interna segue o fluxo", async () => {
      const recuperar = jest.spyOn(propostasService, "recuperarLancamento");
      expect((await chamar("POST", `/propostas/${UUID_INEXISTENTE}/recuperar`, undefined, { interna: null, admin: CHAVE_ADMIN })).status).toBe(401);
      expect(recuperar).not.toHaveBeenCalled();
      expect((await chamar("POST", `/propostas/${UUID_INEXISTENTE}/recuperar`, undefined, { interna: CHAVE_INTERNA, admin: null })).status).not.toBe(401);
      expect(recuperar).toHaveBeenCalledTimes(1);
    });

    it("id fora do formato UUID responde 400 e nao chama o servico", async () => {
      const recuperar = jest.spyOn(propostasService, "recuperarLancamento");
      expect((await chamar("POST", "/propostas/nao-e-uuid/recuperar")).status).toBe(400);
      expect(recuperar).not.toHaveBeenCalled();
    });

    it("proposta que nao esta em LANCANDO responde 409 TRANSICAO_INVALIDA pela rota", async () => {
      const id = await propostaPronta();
      const r = await chamar("POST", `/propostas/${id}/recuperar`);
      expect(r.status).toBe(409);
      expect(r.json.codigo).toBe("TRANSICAO_INVALIDA");
    });
  });
});

describe("PropostasController (HTTP): pdf, previa, duplicar e status (plano 55-13)", () => {
  let app: INestApplication;
  let base = "";
  const envAnterior: Record<string, string | undefined> = {};
  const obterProdutoProposta = jest.fn();
  const buscarClienteParaProposta = jest.fn();
  const capturarSnapshot = jest.fn();
  const gerarOficial = jest.fn();
  const gerarPrevia = jest.fn();
  const gerarPreviaTemplate = jest.fn();
  const baixarOficial = jest.fn();
  const existeOficial = jest.fn();
  const getFamilia = jest.fn();
  const getSource = jest.fn();
  const validadorReal = new PdfTemplatesService({} as unknown as PrismaService);
  const prisma = criarPrismaPropostaFake();
  const UUID_INEXISTENTE = "6f0f3a52-5c6e-4f43-8d3a-0f7a2f5b9c11";
  const SNAPSHOT = {
    versao: 1,
    banco: { bancoNome: "Banco Teste", agencia: "0001", conta: "12345-6", titular: "Empresa Teste Ltda", documentoTitular: "00.000.000/0001-00" },
    empresa: { nome: "Empresa Teste Ltda", cnpj: "00.000.000/0001-00", endereco: "Rua Teste, 1" },
    template: { origem: "EMPACOTADO", source: "<html>segredo-do-template</html>" },
  };

  /** Chamada que devolve o corpo bruto (PDF) em vez de JSON. */
  async function chamarBruto(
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
    const corpoBruto = Buffer.from(await res.arrayBuffer());
    return { status: res.status, headers: res.headers, corpo: corpoBruto };
  }

  async function chamar(
    metodo: string,
    caminho: string,
    corpo?: unknown,
    chaves: { interna?: string | null; admin?: string | null } = { interna: CHAVE_INTERNA, admin: CHAVE_ADMIN },
  ) {
    const r = await chamarBruto(metodo, caminho, corpo, chaves);
    let json: Record<string, any> = {};
    try {
      json = JSON.parse(r.corpo.toString("utf-8"));
    } catch {
      json = {};
    }
    return { status: r.status, json };
  }

  /** Proposta lancada (ENVIADA, numero proprio) com 1 item, semeada direto no Prisma em memoria. */
  async function semearLancada(extra: Record<string, unknown> = {}): Promise<string> {
    const criada: any = await prisma.proposta.create({
      data: {
        status: "ENVIADA",
        idclienteAthos: 5,
        clienteSnapshot: { idcliente: 5, razaoSocial: "MUNICIPIO DE TESTE" },
        totalValor: "7.00",
        idorcamentoAthos: 777 + prisma._propostas.length,
        senhaBalcao: 12,
        athosData: "2026-11-27",
        athosHora: "10:20:30",
        enviadaEm: new Date(),
        pdfObjectName: "propostas/teste.pdf",
        pdfSnapshot: SNAPSHOT,
        ...extra,
      },
    });
    await prisma.propostaItem.create({
      data: {
        propostaId: criada.id,
        sequencia: 1,
        idproduto: 60,
        nomeAthos: "CANETA",
        nome: "Caneta",
        quantidade: "2.000",
        precoBase: "3.500",
        precoUnitario: "3.50",
        totalLinha: "7.00",
        custoUnitario: "1.000",
      },
    });
    return criada.id as string;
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
        { provide: AthosOrcamentoService, useValue: { obterProdutoProposta } },
        { provide: AthosService, useValue: { buscarClienteParaProposta } },
        {
          provide: PropostasPdfService,
          useValue: { capturarSnapshot, gerarOficial, gerarPrevia, gerarPreviaTemplate, baixarOficial, existeOficial },
        },
        // validateUpload REAL (a recusa de source perigoso e comportamento de producao); so a busca no banco e simulada.
        {
          provide: PdfTemplatesService,
          useValue: { validateUpload: (raw: string) => validadorReal.validateUpload(raw), getFamilia, getSource },
        },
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
    for (const m of [capturarSnapshot, gerarOficial, gerarPrevia, gerarPreviaTemplate, baixarOficial, existeOficial, obterProdutoProposta, buscarClienteParaProposta, getFamilia, getSource]) m.mockReset();
    gerarPreviaTemplate.mockResolvedValue(Buffer.from("%PDF-1.7 previa de template"));
    existeOficial.mockResolvedValue(true);
    baixarOficial.mockResolvedValue(Buffer.from("%PDF-1.7 oficial armazenado"));
    gerarPrevia.mockResolvedValue(Buffer.from("%PDF-1.7 previa"));
    gerarOficial.mockResolvedValue({ objectName: "propostas/regerado.pdf" });
  });

  describe("GET :id/pdf", () => {
    it("proposta ENVIADA com arquivo armazenado: 200 application/pdf inline com o nome Proposta-<numero>.pdf e sem regenerar", async () => {
      const id = await semearLancada({ idorcamentoAthos: 4242 });

      const r = await chamarBruto("GET", `/propostas/${id}/pdf`);

      expect(r.status).toBe(200);
      expect(r.headers.get("content-type")).toContain("application/pdf");
      expect(r.headers.get("content-disposition")).toBe('inline; filename="Proposta-4242.pdf"');
      expect(Number(r.headers.get("content-length"))).toBe(r.corpo.length);
      expect(r.corpo.subarray(0, 4).toString()).toBe("%PDF");
      expect(gerarOficial).not.toHaveBeenCalled();
      expect(capturarSnapshot).not.toHaveBeenCalled();
      expect(buscarClienteParaProposta).not.toHaveBeenCalled();
    });

    it("arquivo ausente: regenera so do snapshot gravado e devolve o PDF", async () => {
      const id = await semearLancada({ idorcamentoAthos: 4243 });
      existeOficial.mockResolvedValue(false);
      baixarOficial.mockResolvedValue(Buffer.from("%PDF-1.7 regerado"));

      const r = await chamarBruto("GET", `/propostas/${id}/pdf`);

      expect(r.status).toBe(200);
      expect(r.corpo.toString()).toContain("regerado");
      expect(gerarOficial).toHaveBeenCalledTimes(1);
      expect(gerarOficial.mock.calls[0][1]).toEqual(SNAPSHOT);
      expect(capturarSnapshot).not.toHaveBeenCalled();
      expect(prisma._propostas.find((p) => p.id === id)!.pdfObjectName).toBe("propostas/regerado.pdf");
    });

    it("sem pdfSnapshot: 409 PDF_INDISPONIVEL", async () => {
      const id = await semearLancada({ pdfSnapshot: null, pdfObjectName: null });
      const r = await chamar("GET", `/propostas/${id}/pdf`);
      expect(r.status).toBe(409);
      expect(r.json.codigo).toBe("PDF_INDISPONIVEL");
      expect(gerarOficial).not.toHaveBeenCalled();
    });

    it.each([
      ["RASCUNHO", { status: "RASCUNHO", idorcamentoAthos: null, pdfObjectName: null, pdfSnapshot: null }],
      ["LANCANDO", { status: "LANCANDO", idorcamentoAthos: null, pdfObjectName: null }],
      ["sem idorcamentoAthos", { idorcamentoAthos: null }],
    ])("%s: 409 PDF_INDISPONIVEL", async (_nome, extra) => {
      const id = await semearLancada(extra);
      const r = await chamar("GET", `/propostas/${id}/pdf`);
      expect(r.status).toBe(409);
      expect(r.json.codigo).toBe("PDF_INDISPONIVEL");
    });

    it("inexistente 404, UUID invalido 400, so com a chave interna 200 e sem a interna 401", async () => {
      expect((await chamar("GET", `/propostas/${UUID_INEXISTENTE}/pdf`)).status).toBe(404);
      expect((await chamar("GET", "/propostas/nao-e-uuid/pdf")).status).toBe(400);
      const id = await semearLancada();
      expect((await chamar("GET", `/propostas/${id}/pdf`, undefined, { interna: CHAVE_INTERNA, admin: null })).status).not.toBe(401);
      expect((await chamar("GET", `/propostas/${id}/pdf`, undefined, { interna: null, admin: CHAVE_ADMIN })).status).toBe(401);
    });
  });

  describe("GET :id/previa", () => {
    it.each(["RASCUNHO", "ENVIADA", "CANCELADA"])("%s com itens: 200 application/pdf, nunca gera o oficial nem armazena", async (status) => {
      const id = await semearLancada({ status });

      const r = await chamarBruto("GET", `/propostas/${id}/previa`);

      expect(r.status).toBe(200);
      expect(r.headers.get("content-type")).toContain("application/pdf");
      expect(r.headers.get("content-disposition")).toBe('inline; filename="Previa-Proposta.pdf"');
      expect(r.corpo.subarray(0, 4).toString()).toBe("%PDF");
      expect(gerarPrevia).toHaveBeenCalledTimes(1);
      expect(gerarOficial).not.toHaveBeenCalled();
      expect(baixarOficial).not.toHaveBeenCalled();
    });

    it("sem cliente mas com 1 item: 200", async () => {
      const id = await semearLancada({ status: "RASCUNHO", idclienteAthos: null, clienteSnapshot: null });
      const r = await chamarBruto("GET", `/propostas/${id}/previa`);
      expect(r.status).toBe(200);
      expect(gerarOficial).not.toHaveBeenCalled();
    });

    it("sem itens: 422 SEM_ITENS", async () => {
      const criada: any = await prisma.proposta.create({ data: {} });
      const r = await chamar("GET", `/propostas/${criada.id}/previa`);
      expect(r.status).toBe(422);
      expect(r.json.codigo).toBe("SEM_ITENS");
      expect(gerarPrevia).not.toHaveBeenCalled();
      expect(gerarOficial).not.toHaveBeenCalled();
    });

    it("inexistente 404, UUID invalido 400, so com a chave interna 200 e sem a interna 401", async () => {
      expect((await chamar("GET", `/propostas/${UUID_INEXISTENTE}/previa`)).status).toBe(404);
      expect((await chamar("GET", "/propostas/nao-e-uuid/previa")).status).toBe(400);
      const id = await semearLancada({ status: "RASCUNHO" });
      expect((await chamar("GET", `/propostas/${id}/previa`, undefined, { interna: null, admin: CHAVE_ADMIN })).status).toBe(401);
      expect(gerarPrevia).not.toHaveBeenCalled();
      expect((await chamar("GET", `/propostas/${id}/previa`, undefined, { interna: CHAVE_INTERNA, admin: null })).status).toBe(200);
    });
  });

  describe("POST :id/duplicar", () => {
    it("responde 201 com o detalhe do novo rascunho, sem numero nem PDF, sem tocar no Athos", async () => {
      const id = await semearLancada({ idorcamentoAthos: 5151 });

      const r = await chamar("POST", `/propostas/${id}/duplicar`);

      expect(r.status).toBe(201);
      expect(r.json).toMatchObject({ status: "RASCUNHO", duplicadaDeId: id, idorcamentoAthos: null, pdfDisponivel: false, total: "7.00" });
      expect(r.json.id).not.toBe(id);
      expect(r.json.itens).toHaveLength(1);
      expect(JSON.stringify(r.json)).not.toContain("pdfSnapshot");
      expect(JSON.stringify(r.json)).not.toContain("segredo-do-template");
      expect(obterProdutoProposta).not.toHaveBeenCalled();
      expect(buscarClienteParaProposta).not.toHaveBeenCalled();
      expect(gerarOficial).not.toHaveBeenCalled();
      // O original segue ENVIADA com o numero.
      const original = await chamar("GET", `/propostas/${id}`);
      expect(original.json).toMatchObject({ status: "ENVIADA", idorcamentoAthos: 5151 });
    });

    it("inexistente 404, UUID invalido 400, sem a chave interna 401 e so com a interna 201", async () => {
      expect((await chamar("POST", `/propostas/${UUID_INEXISTENTE}/duplicar`)).status).toBe(404);
      expect((await chamar("POST", "/propostas/nao-e-uuid/duplicar")).status).toBe(400);
      const id = await semearLancada();
      const antes = prisma._propostas.length;
      expect((await chamar("POST", `/propostas/${id}/duplicar`, undefined, { interna: null, admin: CHAVE_ADMIN })).status).toBe(401);
      expect(prisma._propostas.length).toBe(antes);
      expect((await chamar("POST", `/propostas/${id}/duplicar`, undefined, { interna: CHAVE_INTERNA, admin: null })).status).toBe(201);
      expect(prisma._propostas.length).toBe(antes + 1);
    });
  });

  describe("PATCH :id/status", () => {
    it("ENVIADA para FECHADA responde 200", async () => {
      const id = await semearLancada();
      const r = await chamar("PATCH", `/propostas/${id}/status`, { status: "FECHADA" });
      expect(r.status).toBe(200);
      expect(r.json).toEqual({ id, status: "FECHADA" });
    });

    it("cancelar proposta lancada responde 200 com aviso do orcamento aberto no Athos", async () => {
      const id = await semearLancada({ idorcamentoAthos: 6262 });
      const r = await chamar("PATCH", `/propostas/${id}/status`, { status: "CANCELADA" });
      expect(r.status).toBe(200);
      expect(r.json.status).toBe("CANCELADA");
      expect(r.json.aviso).toContain("6262");
    });

    it("transicao invalida responde 409 TRANSICAO_INVALIDA", async () => {
      const id = await semearLancada({ status: "RASCUNHO", idorcamentoAthos: null, pdfObjectName: null, pdfSnapshot: null });
      const r = await chamar("PATCH", `/propostas/${id}/status`, { status: "FECHADA" });
      expect(r.status).toBe(409);
      expect(r.json.codigo).toBe("TRANSICAO_INVALIDA");
    });

    it.each([
      ["ENVIADA", { status: "ENVIADA" }],
      ["RASCUNHO", { status: "RASCUNHO" }],
      ["LANCANDO", { status: "LANCANDO" }],
      ["sem status", {}],
      ["campo extra", { status: "FECHADA", idorcamentoAthos: 1 }],
    ])("status invalido (%s) responde 400 e nada muda", async (_nome, corpo) => {
      const id = await semearLancada();
      const r = await chamar("PATCH", `/propostas/${id}/status`, corpo);
      expect(r.status).toBe(400);
      expect(prisma._propostas.find((p) => p.id === id)!.status).toBe("ENVIADA");
    });

    it("sem a chave interna 401, so com a interna 200 e id fora do formato UUID 400", async () => {
      const id = await semearLancada();
      expect((await chamar("PATCH", `/propostas/${id}/status`, { status: "FECHADA" }, { interna: null, admin: CHAVE_ADMIN })).status).toBe(401);
      expect(prisma._propostas.find((p) => p.id === id)!.status).toBe("ENVIADA");
      expect((await chamar("PATCH", `/propostas/${id}/status`, { status: "FECHADA" }, { interna: CHAVE_INTERNA, admin: null })).status).toBe(200);
      expect(prisma._propostas.find((p) => p.id === id)!.status).toBe("FECHADA");
      expect((await chamar("PATCH", "/propostas/nao-e-uuid/status", { status: "FECHADA" })).status).toBe(400);
    });
  });

  describe("POST templates/preview", () => {
    const SOURCE_VALIDO = "<html><body><h1>Proposta {{numero}}</h1></body></html>";

    it("templateId de template PROPOSTA: 200 application/pdf com getSource e gerarPreviaTemplate; sem oficial nem armazenamento", async () => {
      getFamilia.mockResolvedValue("PROPOSTA");
      getSource.mockResolvedValue(SOURCE_VALIDO);

      const r = await chamarBruto("POST", "/propostas/templates/preview", { templateId: "tpl-proposta-1" });

      expect(r.status).toBe(200);
      expect(r.headers.get("content-type")).toContain("application/pdf");
      expect(r.corpo.subarray(0, 4).toString()).toBe("%PDF");
      expect(getFamilia).toHaveBeenCalledWith("tpl-proposta-1");
      expect(getSource).toHaveBeenCalledWith("tpl-proposta-1");
      expect(gerarPreviaTemplate).toHaveBeenCalledWith(SOURCE_VALIDO);
      expect(gerarOficial).not.toHaveBeenCalled();
      expect(gerarPrevia).not.toHaveBeenCalled();
      expect(baixarOficial).not.toHaveBeenCalled();
    });

    it("templateId de template ORCAMENTO: 400 em portugues e nada e renderizado", async () => {
      getFamilia.mockResolvedValue("ORCAMENTO");

      const r = await chamar("POST", "/propostas/templates/preview", { templateId: "tpl-orcamento-1" });

      expect(r.status).toBe(400);
      expect(JSON.stringify(r.json)).toMatch(/proposta/i);
      expect(getSource).not.toHaveBeenCalled();
      expect(gerarPreviaTemplate).not.toHaveBeenCalled();
      expect(gerarOficial).not.toHaveBeenCalled();
    });

    it("source direto valido: 200 application/pdf renderizado com os dados de exemplo", async () => {
      const r = await chamarBruto("POST", "/propostas/templates/preview", { source: SOURCE_VALIDO });

      expect(r.status).toBe(200);
      expect(r.headers.get("content-type")).toContain("application/pdf");
      expect(gerarPreviaTemplate).toHaveBeenCalledWith(SOURCE_VALIDO);
      expect(getFamilia).not.toHaveBeenCalled();
      expect(gerarOficial).not.toHaveBeenCalled();
    });

    it.each([
      ["script", "<html><script>alert(1)</script></html>"],
      ["handler de evento", '<html><body><img src="x" onerror="alert(1)"></body></html>'],
      ["protocolo javascript", '<a href="javascript:alert(1)">x</a>'],
    ])("source perigoso (%s): 400 e nada e renderizado", async (_nome, source) => {
      const r = await chamar("POST", "/propostas/templates/preview", { source });

      expect(r.status).toBe(400);
      expect(gerarPreviaTemplate).not.toHaveBeenCalled();
      expect(gerarOficial).not.toHaveBeenCalled();
    });

    it("sem source nem templateId: 400", async () => {
      const r = await chamar("POST", "/propostas/templates/preview", {});
      expect(r.status).toBe(400);
      expect(gerarPreviaTemplate).not.toHaveBeenCalled();
    });

    it("source acima do limite do DTO (200000 caracteres) e recusado pela validacao", async () => {
      const dto = plainToInstance(PreviewTemplatePropostaDto, { source: "a".repeat(200_001) });
      expect((await validate(dto)).length).toBeGreaterThan(0);
      expect((await validate(plainToInstance(PreviewTemplatePropostaDto, { source: "a".repeat(200_000) }))).length).toBe(0);
      expect((await validate(plainToInstance(PreviewTemplatePropostaDto, { templateId: "t".repeat(101) }))).length).toBeGreaterThan(0);
    });

    it("corpo enorme pela rede e recusado (400 ou 413) e nunca renderizado", async () => {
      const r = await chamar("POST", "/propostas/templates/preview", { source: "a".repeat(200_001) });
      expect([400, 413]).toContain(r.status);
      expect(gerarPreviaTemplate).not.toHaveBeenCalled();
    });

    it("campo desconhecido e recusado (whitelist): 400", async () => {
      const r = await chamar("POST", "/propostas/templates/preview", { source: SOURCE_VALIDO, proposta: { custo: 1 } });
      expect(r.status).toBe(400);
      expect(gerarPreviaTemplate).not.toHaveBeenCalled();
    });

    it("sem a chave admin 401 e sem a chave interna 401", async () => {
      expect((await chamar("POST", "/propostas/templates/preview", { source: SOURCE_VALIDO }, { interna: CHAVE_INTERNA, admin: null })).status).toBe(401);
      expect((await chamar("POST", "/propostas/templates/preview", { source: SOURCE_VALIDO }, { interna: null, admin: CHAVE_ADMIN })).status).toBe(401);
      expect(gerarPreviaTemplate).not.toHaveBeenCalled();
    });

    it("a rota estatica nao e capturada pelas rotas com :id (nao tenta parsear 'templates' como UUID)", async () => {
      const r = await chamarBruto("POST", "/propostas/templates/preview", { source: SOURCE_VALIDO });
      expect(r.status).not.toBe(404);
      expect(r.status).toBe(200);
    });
  });
});

describe("PropostasController (HTTP): acesso (Fase 56)", () => {
  let app: INestApplication;
  let base = "";
  const envAnterior: Record<string, string | undefined> = {};
  // A config bancaria vive em outra tabela; o fake de proposta nao a emula, entao entra um stub minimo.
  const prisma = Object.assign(criarPrismaPropostaFake(), {
    propostaConfig: {
      findUnique: async () => null,
      upsert: async ({ create }: { create: Record<string, unknown> }) => ({ ...create, atualizadoEm: new Date("2026-11-28T10:00:00Z") }),
    },
  });
  const CONFIG_VALIDA = {
    bancoNome: "Banco Exemplo",
    agencia: "1234",
    conta: "98765-4",
    titular: "Empresa Ficticia Ltda",
    documentoTitular: "11.222.333/0001-81",
  };
  const buscarProdutosProposta = jest.fn();

  async function chamar(
    metodo: string,
    caminho: string,
    corpo?: unknown,
    chaves: { interna?: string | null; admin?: string | null } = { interna: CHAVE_INTERNA, admin: null },
  ) {
    const h: Record<string, string> = { "content-type": "application/json" };
    if (chaves.interna) h["x-internal-api-key"] = chaves.interna;
    if (chaves.admin) h["x-admin-api-key"] = chaves.admin;
    const res = await fetch(`${base}/api${caminho}`, {
      method: metodo,
      headers: h,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    let json: any = {};
    try {
      json = await res.json();
    } catch {
      json = {};
    }
    return { status: res.status, json };
  }

  /** Proposta lancada legada (numero do Athos 777, senha do balcao 4321) com 1 item com custo, semeada no fake. */
  async function semear(): Promise<string> {
    const criada: any = await prisma.proposta.create({
      data: {
        status: "ENVIADA",
        idclienteAthos: 5,
        clienteSnapshot: { idcliente: 5, razaoSocial: "MUNICIPIO DE TESTE" },
        totalValor: "7.00",
        idorcamentoAthos: 777,
        senhaBalcao: 4321,
        athosData: "2026-11-27",
        athosHora: "10:20:30",
        enviadaEm: new Date(),
      },
    });
    await prisma.propostaItem.create({
      data: {
        propostaId: criada.id,
        sequencia: 1,
        idproduto: 60,
        nomeAthos: "CANETA",
        nome: "Caneta",
        quantidade: "2.000",
        precoBase: "3.500",
        precoUnitario: "3.50",
        totalLinha: "7.00",
        custoUnitario: "1.000",
      },
    });
    return criada.id as string;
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
        { provide: AthosOrcamentoService, useValue: { obterProdutoProposta: jest.fn(), buscarProdutosProposta } },
        { provide: AthosService, useValue: { buscarClienteParaProposta: jest.fn() } },
        { provide: PropostasPdfService, useValue: { capturarSnapshot: jest.fn(), gerarOficial: jest.fn(), gerarPreviaTemplate: jest.fn() } },
        { provide: PdfTemplatesService, useValue: { validateUpload: (raw: string) => raw, getFamilia: jest.fn(), getSource: jest.fn() } },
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
    buscarProdutosProposta.mockReset().mockResolvedValue([]);
  });

  it("(a) POST /propostas so com a chave interna responde 201; sem a interna 401", async () => {
    expect((await chamar("POST", "/propostas", {})).status).toBe(201);
    expect((await chamar("POST", "/propostas", {}, { interna: null, admin: CHAVE_ADMIN })).status).toBe(401);
    expect((await chamar("POST", "/propostas", {}, { interna: null, admin: null })).status).toBe(401);
  });

  it("(b) GET e PATCH config: sem admin 401, com admin 200", async () => {
    expect((await chamar("GET", "/propostas/config")).status).toBe(401);
    expect((await chamar("GET", "/propostas/config", undefined, { interna: CHAVE_INTERNA, admin: CHAVE_ADMIN })).status).toBe(200);
    expect((await chamar("PATCH", "/propostas/config", CONFIG_VALIDA)).status).toBe(401);
    expect((await chamar("PATCH", "/propostas/config", CONFIG_VALIDA, { interna: CHAVE_INTERNA, admin: CHAVE_ADMIN })).status).toBe(200);
  });

  it("(c) POST templates/preview sem admin responde 401", async () => {
    expect((await chamar("POST", "/propostas/templates/preview", { source: "<html></html>" })).status).toBe(401);
  });

  it("(d) GET assinantes e GET produtos abertas com a chave interna", async () => {
    expect((await chamar("GET", "/propostas/assinantes")).status).toBe(200);
    expect((await chamar("GET", "/propostas/produtos?q=caneta")).status).toBe(200);
    expect((await chamar("GET", "/propostas/assinantes", undefined, { interna: null, admin: CHAVE_ADMIN })).status).toBe(401);
  });

  it("(e) senhaBalcao no detalhe e na lista: null sem admin, 4321 com admin", async () => {
    const id = await semear();

    const semAdmin = await chamar("GET", `/propostas/${id}`);
    expect(semAdmin.status).toBe(200);
    expect(semAdmin.json.senhaBalcao).toBeNull();
    expect(semAdmin.json.idorcamentoAthos).toBe(777);

    const comAdmin = await chamar("GET", `/propostas/${id}`, undefined, { interna: CHAVE_INTERNA, admin: CHAVE_ADMIN });
    expect(comAdmin.status).toBe(200);
    expect(comAdmin.json.senhaBalcao).toBe(4321);

    const listaSem = await chamar("GET", "/propostas?q=777");
    expect(listaSem.status).toBe(200);
    expect(listaSem.json.itens.length).toBeGreaterThan(0);
    for (const linha of listaSem.json.itens) expect(linha.senhaBalcao).toBeNull();
    expect(JSON.stringify(listaSem.json)).not.toContain("4321");

    const listaCom = await chamar("GET", "/propostas?q=777", undefined, { interna: CHAVE_INTERNA, admin: CHAVE_ADMIN });
    expect(listaCom.json.itens.find((l: any) => l.id === id).senhaBalcao).toBe(4321);
  });

  it("(f) custoUnitario e margemPercentual aparecem no detalhe sem chave admin (decisao do usuario)", async () => {
    const id = await semear();
    const r = await chamar("GET", `/propostas/${id}`);
    expect(r.status).toBe(200);
    expect(r.json.itens[0].custoUnitario).toBe("1.000");
    expect(r.json.itens[0].margemPercentual).toBe("250.000");
  });

  it("(g) chave admin invalida conta como sem admin: senhaBalcao null e rotas admin 401", async () => {
    const id = await semear();
    const errada = { interna: CHAVE_INTERNA, admin: "chave-admin-errada" };
    const r = await chamar("GET", `/propostas/${id}`, undefined, errada);
    expect(r.status).toBe(200);
    expect(r.json.senhaBalcao).toBeNull();
    expect((await chamar("GET", "/propostas/config", undefined, errada)).status).toBe(401);
    expect((await chamar("PATCH", "/propostas/config", CONFIG_VALIDA, errada)).status).toBe(401);
    expect((await chamar("POST", "/propostas/templates/preview", { source: "<html></html>" }, errada)).status).toBe(401);
  });
});

describe("PropostasController (HTTP): colar lista (Fase 56, plano 56-07)", () => {
  let app: INestApplication;
  let base = "";
  const envAnterior: Record<string, string | undefined> = {};
  const prisma = criarPrismaPropostaFake();
  const obterProdutoProposta = jest.fn();
  const buscarProdutosProposta = jest.fn();

  async function chamar(
    metodo: string,
    caminho: string,
    corpo?: unknown,
    chaves: { interna?: string | null; admin?: string | null } = { interna: CHAVE_INTERNA, admin: null },
  ) {
    const h: Record<string, string> = { "content-type": "application/json" };
    if (chaves.interna) h["x-internal-api-key"] = chaves.interna;
    if (chaves.admin) h["x-admin-api-key"] = chaves.admin;
    const res = await fetch(`${base}/api${caminho}`, {
      method: metodo,
      headers: h,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    let json: any = {};
    try {
      json = await res.json();
    } catch {
      json = {};
    }
    return { status: res.status, json };
  }

  async function novoRascunho(): Promise<string> {
    const r = await chamar("POST", "/propostas", {});
    expect(r.status).toBe(201);
    return r.json.id as string;
  }

  /** Quantos itens a proposta tem de fato no armazenamento do fake (prova de que nada foi gravado). */
  const itensGravados = (id: string) => prisma._itens.filter((i) => i.propostaId === id).length;

  beforeAll(async () => {
    for (const k of ["INTERNAL_API_KEY", "ADMIN_API_KEY"]) envAnterior[k] = process.env[k];
    process.env.INTERNAL_API_KEY = CHAVE_INTERNA;
    process.env.ADMIN_API_KEY = CHAVE_ADMIN;
    const modulo = await Test.createTestingModule({
      controllers: [PropostasController],
      providers: [
        PropostasService,
        { provide: PrismaService, useValue: prisma },
        { provide: AthosOrcamentoService, useValue: { obterProdutoProposta, buscarProdutosProposta } },
        { provide: AthosService, useValue: { buscarClienteParaProposta: jest.fn() } },
        { provide: PropostasPdfService, useValue: { capturarSnapshot: jest.fn(), gerarOficial: jest.fn() } },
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

  beforeEach(() => {
    obterProdutoProposta.mockReset();
    buscarProdutosProposta.mockReset();
  });

  describe("POST :id/itens/lote", () => {
    it("3 itens respondem 201 com o detalhe: 3 avulsos em ordem, total 0.00, sem chamar o Athos", async () => {
      const id = await novoRascunho();
      const r = await chamar("POST", `/propostas/${id}/itens/lote`, {
        itens: [
          { nome: "Tatame 1m x 1m 20cm", quantidade: 48, unidade: "m2" },
          { nome: "Bola", quantidade: 10 },
          { nome: "Peteca", quantidade: 2.5 },
        ],
      });
      expect(r.status).toBe(201);
      expect(r.json.itens.map((i: any) => i.nome)).toEqual(["Tatame 1m x 1m 20cm", "Bola", "Peteca"]);
      expect(r.json.itens.map((i: any) => i.sequencia)).toEqual([1, 2, 3]);
      expect(r.json.itens.map((i: any) => i.unidade)).toEqual(["M2", "UN", "UN"]);
      expect(r.json.itens.every((i: any) => i.avulso === true && i.semPreco === true && i.idproduto === null)).toBe(true);
      expect(r.json.total).toBe("0.00");
      expect(obterProdutoProposta).not.toHaveBeenCalled();
      expect(itensGravados(id)).toBe(3);
    });

    it("corpo vazio, itens vazio e 201 itens respondem 400 sem gravar", async () => {
      const id = await novoRascunho();
      expect((await chamar("POST", `/propostas/${id}/itens/lote`, {})).status).toBe(400);
      expect((await chamar("POST", `/propostas/${id}/itens/lote`, { itens: [] })).status).toBe(400);
      const demais = Array.from({ length: 201 }, (_, i) => ({ nome: `Item ${i + 1}`, quantidade: 1 }));
      expect((await chamar("POST", `/propostas/${id}/itens/lote`, { itens: demais })).status).toBe(400);
      expect(itensGravados(id)).toBe(0);
    });

    it("200 itens entram (201) e um lote que passaria de 200 responde 422 LIMITE_ITENS sem gravar", async () => {
      const id = await novoRascunho();
      const cheio = Array.from({ length: 200 }, (_, i) => ({ nome: `Item ${i + 1}`, quantidade: 1 }));
      const ok = await chamar("POST", `/propostas/${id}/itens/lote`, { itens: cheio });
      expect(ok.status).toBe(201);
      expect(ok.json.itens).toHaveLength(200);

      const estoura = await chamar("POST", `/propostas/${id}/itens/lote`, { itens: [{ nome: "Mais um", quantidade: 1 }] });
      expect(estoura.status).toBe(422);
      expect(estoura.json.codigo).toBe("LIMITE_ITENS");
      expect(itensGravados(id)).toBe(200);
    });

    it("campo de preco, custo ou idproduto dentro do item e recusado com 400 (whitelist) e nada e gravado", async () => {
      const id = await novoRascunho();
      for (const extra of [{ precoUnitario: 9.9 }, { custoUnitario: 1 }, { idproduto: 60 }]) {
        const r = await chamar("POST", `/propostas/${id}/itens/lote`, {
          itens: [{ nome: "Caneta", quantidade: 1 }, { nome: "Lapis", quantidade: 1, ...extra }],
        });
        expect(r.status).toBe(400);
      }
      expect(itensGravados(id)).toBe(0);
    });

    it("item invalido (nome vazio) responde 400 e nenhum outro item do lote e gravado", async () => {
      const id = await novoRascunho();
      const r = await chamar("POST", `/propostas/${id}/itens/lote`, {
        itens: [{ nome: "Caneta", quantidade: 1 }, { nome: "", quantidade: 1 }],
      });
      expect(r.status).toBe(400);
      expect(itensGravados(id)).toBe(0);
    });

    it("nome so com espacos responde 422 NOME_OBRIGATORIO (servico) e nada e gravado", async () => {
      const id = await novoRascunho();
      const r = await chamar("POST", `/propostas/${id}/itens/lote`, {
        itens: [{ nome: "Caneta", quantidade: 1 }, { nome: "   ", quantidade: 1 }],
      });
      expect(r.status).toBe(422);
      expect(r.json.codigo).toBe("NOME_OBRIGATORIO");
      expect(itensGravados(id)).toBe(0);
    });

    it("id que nao e UUID responde 400; sem a chave interna 401", async () => {
      expect((await chamar("POST", "/propostas/abc/itens/lote", { itens: [{ nome: "A", quantidade: 1 }] })).status).toBe(400);
      const id = await novoRascunho();
      const semChave = await chamar("POST", `/propostas/${id}/itens/lote`, { itens: [{ nome: "A", quantidade: 1 }] }, { interna: null, admin: CHAVE_ADMIN });
      expect(semChave.status).toBe(401);
      expect(itensGravados(id)).toBe(0);
    });
  });

  describe("POST lista/analisar", () => {
    const PEDIDO = [
      "ITEM\tMATERIAL\tUNIDADE\tQUANTIDADE",
      "1\tBola de borracha\tUN\t12",
      "2\tTatame 1m x 1m 20cm\tUN\t48",
      "3\tPiao de madeira\tUN\t1.000",
    ].join("\n");

    it("responde 200 com a previa: validas, invalidas e o cabecalho ignorado; nao grava nada", async () => {
      const total = prisma._itens.length;
      const antes = prisma._propostas.length;
      const r = await chamar("POST", "/propostas/lista/analisar", { texto: PEDIDO });
      expect(r.status).toBe(200);
      expect(r.json.linhas).toHaveLength(4);
      expect(r.json).toMatchObject({ validas: 2, invalidas: 1, ignoradas: 1 });
      expect(r.json.linhas[1]).toMatchObject({ nome: "Bola de borracha", quantidade: "12", unidade: "UN" });
      expect(prisma._itens).toHaveLength(total);
      expect(prisma._propostas).toHaveLength(antes);
      expect(obterProdutoProposta).not.toHaveBeenCalled();
    });

    it("a rota estatica nao e capturada por :id: 200 e nao 400 de UUID invalido", async () => {
      const r = await chamar("POST", "/propostas/lista/analisar", { texto: "Caneta; 3" });
      expect(r.status).toBe(200);
      expect(r.json.validas).toBe(1);
    });

    it("texto vazio responde 200 com lista vazia", async () => {
      const r = await chamar("POST", "/propostas/lista/analisar", { texto: "" });
      expect(r.status).toBe(200);
      expect(r.json).toEqual({ linhas: [], validas: 0, invalidas: 0, ignoradas: 0 });
    });

    it("texto de 20001 caracteres responde 400 sem chamar o servico; 20000 passam", async () => {
      const espia = jest.spyOn(PropostasService.prototype, "analisarLista");
      try {
        const demais = await chamar("POST", "/propostas/lista/analisar", { texto: "a".repeat(20001) });
        expect(demais.status).toBe(400);
        expect(espia).not.toHaveBeenCalled();
        const limite = await chamar("POST", "/propostas/lista/analisar", { texto: "a".repeat(20000) });
        expect(limite.status).toBe(200);
        expect(espia).toHaveBeenCalledTimes(1);
      } finally {
        espia.mockRestore();
      }
    });

    it("corpo sem texto, texto que nao e string e campo extra respondem 400", async () => {
      expect((await chamar("POST", "/propostas/lista/analisar", {})).status).toBe(400);
      expect((await chamar("POST", "/propostas/lista/analisar", { texto: 123 })).status).toBe(400);
      expect((await chamar("POST", "/propostas/lista/analisar", { texto: "a", extra: true })).status).toBe(400);
    });

    it("201 linhas respondem 422 LIMITE_ITENS", async () => {
      const texto = Array.from({ length: 201 }, (_, i) => `I${i}; 1`).join("\n");
      expect(texto.length).toBeLessThanOrEqual(20000);
      const r = await chamar("POST", "/propostas/lista/analisar", { texto });
      expect(r.status).toBe(422);
      expect(r.json.codigo).toBe("LIMITE_ITENS");
    });

    it("sem a chave interna 401; GET na mesma rota nao existe (404)", async () => {
      expect((await chamar("POST", "/propostas/lista/analisar", { texto: "a; 1" }, { interna: null, admin: CHAVE_ADMIN })).status).toBe(401);
      expect((await chamar("GET", "/propostas/lista/analisar")).status).toBe(404);
    });
  });
});

describe("PropostasController (HTTP): lancar no Athos (Fase 56, plano 56-08)", () => {
  let app: INestApplication;
  let base = "";
  const envAnterior: Record<string, string | undefined> = {};
  const exigirEscritaPropostaAtiva = jest.fn();
  const criarOrcamentoProposta = jest.fn();
  const buscarOrcamentoPorRefProposta = jest.fn();
  const prisma = criarPrismaPropostaFake();
  let propostasService: PropostasService;
  const UUID_INEXISTENTE = "6f0f3a52-5c6e-4f43-8d3a-0f7a2f5b9c11";
  const CORPO = { confirmar: true };

  async function chamar(
    metodo: string,
    caminho: string,
    corpo?: unknown,
    chaves: { interna?: string | null; admin?: string | null } = { interna: CHAVE_INTERNA, admin: null },
  ) {
    const h: Record<string, string> = { "content-type": "application/json" };
    if (chaves.interna) h["x-internal-api-key"] = chaves.interna;
    if (chaves.admin) h["x-admin-api-key"] = chaves.admin;
    const res = await fetch(`${base}/api${caminho}`, {
      method: metodo,
      headers: h,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    let json: any = {};
    try {
      json = await res.json();
    } catch {
      json = {};
    }
    return { status: res.status, json };
  }

  /** Proposta ENVIADA numerada (P-0001), cliente 5 e um item do Athos, semeada direto no fake. */
  async function semearEnviada(): Promise<string> {
    const criada: any = await prisma.proposta.create({
      data: {
        status: "ENVIADA",
        idclienteAthos: 5,
        clienteSnapshot: { idcliente: 5, razaoSocial: "MUNICIPIO DE TESTE" },
        totalValor: "7.00",
        numeroProposta: 1,
        enviadaEm: new Date(),
        pdfObjectName: "propostas/P-0001.pdf",
        pdfSnapshot: { versao: 1 },
      },
    });
    await prisma.propostaItem.create({
      data: {
        propostaId: criada.id,
        sequencia: 1,
        idproduto: 60,
        nomeAthos: "CANETA",
        nome: "Caneta",
        quantidade: "2.000",
        precoBase: "3.500",
        precoUnitario: "3.50",
        totalLinha: "7.00",
        custoUnitario: "1.000",
      },
    });
    return criada.id as string;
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
        { provide: AthosOrcamentoService, useValue: { exigirEscritaPropostaAtiva, criarOrcamentoProposta, buscarOrcamentoPorRefProposta } },
        { provide: AthosService, useValue: { buscarClienteParaProposta: jest.fn() } },
        { provide: PropostasPdfService, useValue: { capturarSnapshot: jest.fn(), gerarOficial: jest.fn() } },
        { provide: PdfTemplatesService, useValue: {} },
        { provide: ConfigService, useValue: { get: (k: string) => process.env[k] } },
        { provide: APP_GUARD, useClass: InternalAuthGuard },
      ],
    }).compile();
    propostasService = modulo.get(PropostasService);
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
    jest.restoreAllMocks();
    for (const m of [exigirEscritaPropostaAtiva, criarOrcamentoProposta, buscarOrcamentoPorRefProposta]) m.mockReset();
    criarOrcamentoProposta.mockResolvedValue({ idorcamento: 555, senhabalcao: 4321, data: "2026-11-28", hora: "09:00:00", valorTotal: "7.00", recuperado: false });
  });

  describe("POST :id/lancar-no-athos", () => {
    it.each([
      ["sem confirmar", {}],
      ["confirmar false", { confirmar: false }],
      ["confirmar como texto", { confirmar: "true" }],
      ["campo extra", { confirmar: true, extra: 1 }],
    ])("%s responde 400 e nao chama o servico", async (_nome, corpo) => {
      const lancar = jest.spyOn(propostasService, "lancarNoAthos");
      const r = await chamar("POST", `/propostas/${UUID_INEXISTENTE}/lancar-no-athos`, corpo);
      expect(r.status).toBe(400);
      expect(lancar).not.toHaveBeenCalled();
      expect(criarOrcamentoProposta).not.toHaveBeenCalled();
    });

    it("confirmar ausente: a mensagem explica que cria orcamento real no Athos de producao", async () => {
      const r = await chamar("POST", `/propostas/${UUID_INEXISTENTE}/lancar-no-athos`, {});
      expect(JSON.stringify(r.json)).toMatch(/Athos de producao/);
    });

    it("id fora do formato UUID responde 400 e nao chama o servico", async () => {
      const lancar = jest.spyOn(propostasService, "lancarNoAthos");
      const r = await chamar("POST", "/propostas/nao-e-uuid/lancar-no-athos", CORPO);
      expect(r.status).toBe(400);
      expect(lancar).not.toHaveBeenCalled();
    });

    it("sem a chave interna responde 401 e nao chama o servico", async () => {
      const lancar = jest.spyOn(propostasService, "lancarNoAthos");
      expect((await chamar("POST", `/propostas/${UUID_INEXISTENTE}/lancar-no-athos`, CORPO, { interna: null, admin: CHAVE_ADMIN })).status).toBe(401);
      expect((await chamar("POST", `/propostas/${UUID_INEXISTENTE}/lancar-no-athos`, CORPO, { interna: null, admin: null })).status).toBe(401);
      expect(lancar).not.toHaveBeenCalled();
    });

    it("SEM a chave admin (so a interna) a rota alcanca o servico e lanca: rota aberta por decisao do usuario", async () => {
      const id = await semearEnviada();

      const r = await chamar("POST", `/propostas/${id}/lancar-no-athos`, CORPO, { interna: CHAVE_INTERNA, admin: null });

      expect(r.status).toBe(201);
      expect(criarOrcamentoProposta).toHaveBeenCalledTimes(1);
      expect(r.json).toMatchObject({ id, status: "ENVIADA", idorcamentoAthos: 555, pdfDisponivel: true });
    });

    it("a resposta traz senhaBalcao nula sem chave admin e com valor com chave admin (interceptor do plano 05)", async () => {
      const semAdmin = await semearEnviada();
      const comAdmin = await semearEnviada();

      const a = await chamar("POST", `/propostas/${semAdmin}/lancar-no-athos`, CORPO, { interna: CHAVE_INTERNA, admin: null });
      const b = await chamar("POST", `/propostas/${comAdmin}/lancar-no-athos`, CORPO, { interna: CHAVE_INTERNA, admin: CHAVE_ADMIN });

      expect(a.status).toBe(201);
      expect(a.json.idorcamentoAthos).toBe(555);
      expect(a.json.senhaBalcao).toBeNull();
      expect(b.status).toBe(201);
      expect(b.json.senhaBalcao).toBe(4321);
    });

    it("flag desligada responde 503 ESCRITA_DESABILITADA sem reservar nem chamar o Athos", async () => {
      const id = await semearEnviada();
      exigirEscritaPropostaAtiva.mockImplementation(() => {
        throw new OrcamentoAthosError("ESCRITA_DESABILITADA", "A gravacao de propostas no Athos esta desabilitada.", 503);
      });

      const r = await chamar("POST", `/propostas/${id}/lancar-no-athos`, CORPO);

      expect(r.status).toBe(503);
      expect(r.json.codigo).toBe("ESCRITA_DESABILITADA");
      expect(criarOrcamentoProposta).not.toHaveBeenCalled();
      expect(prisma._propostas.find((p) => p.id === id)!.lancandoAthosEm).toBeNull();
    });

    it("proposta ja lancada responde 409 JA_LANCADA_NO_ATHOS; inexistente responde 404", async () => {
      const id = await semearEnviada();
      expect((await chamar("POST", `/propostas/${id}/lancar-no-athos`, CORPO)).status).toBe(201);

      const segunda = await chamar("POST", `/propostas/${id}/lancar-no-athos`, CORPO);
      expect(segunda.status).toBe(409);
      expect(segunda.json.codigo).toBe("JA_LANCADA_NO_ATHOS");
      expect(criarOrcamentoProposta).toHaveBeenCalledTimes(1);

      expect((await chamar("POST", `/propostas/${UUID_INEXISTENTE}/lancar-no-athos`, CORPO)).status).toBe(404);
    });
  });
});
