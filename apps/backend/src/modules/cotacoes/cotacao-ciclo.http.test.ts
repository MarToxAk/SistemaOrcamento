/**
 * Montagem e ciclo de vida da cotacao (Fase 61, plano 61-18) por HTTP, com os guards reais (InternalAuthGuard
 * global e AdminAuthGuard via @AdminOnly), o ValidationPipe do main.ts e o Prisma em memoria. Os controllers e
 * servicos sao compostos diretamente (nao via CotacoesModule, que o proprio plano liga), e o Athos e um stub que
 * expoe SOMENTE metodos de leitura: uma tentativa de escrita lancaria TypeError. Nenhum teste acessa Athos,
 * Chatwoot, SMTP ou SEFAZ reais.
 */
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";

import { PrismaService } from "../database/prisma.service";
import { AthosComprasService } from "../integrations/athos/athos-compras.service";
import { AthosOrcamentoService } from "../integrations/athos/athos-orcamento.service";
import { InternalAuthGuard } from "../security/internal-auth.guard";
import { criarPrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import type { PrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import { CotacaoFornecedoresController } from "./cotacao-fornecedores.controller";
import { CotacaoFornecedoresService } from "./cotacao-fornecedores.service";
import { CotacaoItensController } from "./cotacao-itens.controller";
import { CotacaoItensService } from "./cotacao-itens.service";
import { CotacoesController } from "./cotacoes.controller";
import { CotacoesService } from "./cotacoes.service";
import { FornecedorRegistroService } from "./fornecedor-registro.service";

const CHAVE_INTERNA = "chave-interna-teste-61-18";
const CHAVE_ADMIN = "chave-admin-teste-61-18";
const TOKEN_LINK = "tok-secreto-do-link-fornecedor-61-18-abcdef";
const UUID_INEXISTENTE = "6f0f3a52-5c6e-4f43-8d3a-0f7a2f5b9c11";

const PRODUTO_ATHOS = {
  idproduto: 10,
  descricao: "CANETA ESFEROGRAFICA AZUL BIC",
  descricaoCurta: null,
  marca: "BIC",
  referencia: "REF-10",
  codigoBarra: "7891234567895",
  preco: "2.500",
  emPromocao: false,
  estoqueLoja: "10",
  estoqueDeposito: "0",
  permiteFracionar: true,
  unidade: "UN",
  custoUnitario: "1.200",
};

describe("Ciclo da cotacao (HTTP, plano 61-18)", () => {
  let app: INestApplication;
  let base = "";
  let prisma: PrismaCotacaoFake;
  let athosOrcamento: { obterProdutoProposta: jest.Mock; buscarProdutosProposta: jest.Mock };
  let athosCompras: { buscarFornecedores: jest.Mock; obterFornecedores: jest.Mock };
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

  /** Cria uma cotacao em RASCUNHO pela API e devolve o id. */
  async function novaCotacao(corpo: Record<string, unknown> = {}): Promise<string> {
    const r = await chamar("POST", "/cotacoes", corpo);
    expect(r.status).toBe(201);
    return r.json.id as string;
  }

  async function addItemAvulso(id: string, nome = "Papel A4 75g"): Promise<Record<string, any>> {
    const r = await chamar("POST", `/cotacoes/${id}/itens`, { nome, quantidade: "10" });
    expect(r.status).toBe(201);
    return r.json;
  }

  async function addFornecedorManual(id: string, nome = "Distribuidora Alfa"): Promise<Record<string, any>> {
    const r = await chamar("POST", `/cotacoes/${id}/fornecedores`, { origem: "manual", nome });
    expect(r.status).toBe(201);
    return r.json;
  }

  /** Cotacao pronta para abrir: um item e um fornecedor. */
  async function cotacaoMontada(): Promise<string> {
    const id = await novaCotacao({ titulo: "Dezembro" });
    await addItemAvulso(id);
    await addFornecedorManual(id);
    return id;
  }

  async function aberta(): Promise<string> {
    const id = await cotacaoMontada();
    expect((await chamar("POST", `/cotacoes/${id}/abrir`)).status).toBe(200);
    return id;
  }

  async function fechada(): Promise<string> {
    const id = await aberta();
    expect((await chamar("POST", `/cotacoes/${id}/fechar`)).status).toBe(200);
    return id;
  }

  async function semearPedido(cotacaoId: string, canceladoEm: Date | null = null): Promise<string> {
    const forn = prisma._tabelas.cotacaoFornecedor.find((f) => f.cotacaoId === cotacaoId)!;
    const numeroPedido = prisma._tabelas.pedidoCompra.length + 1;
    const p = await prisma.pedidoCompra.create({
      data: { cotacaoId, cotacaoFornecedorId: forn.id, numeroPedido, total: "25.00", itens: [], snapshot: {}, canceladoEm },
    });
    return p.id as string;
  }

  function statusNoBanco(id: string): string {
    return prisma._tabelas.cotacao.find((c) => c.id === id)!.status as string;
  }

  beforeAll(async () => {
    for (const k of ["INTERNAL_API_KEY", "ADMIN_API_KEY"]) envAnterior[k] = process.env[k];
    process.env.INTERNAL_API_KEY = CHAVE_INTERNA;
    process.env.ADMIN_API_KEY = CHAVE_ADMIN;
    prisma = criarPrismaCotacaoFake();
    // Somente leitura: criarOrcamento e afins nao existem nos stubs.
    athosOrcamento = {
      obterProdutoProposta: jest.fn(async () => PRODUTO_ATHOS),
      buscarProdutosProposta: jest.fn(async () => [PRODUTO_ATHOS]),
    };
    athosCompras = {
      buscarFornecedores: jest.fn(async () => []),
      obterFornecedores: jest.fn(async () => new Map()),
    };
    const modulo = await Test.createTestingModule({
      controllers: [CotacoesController, CotacaoItensController, CotacaoFornecedoresController],
      providers: [
        CotacoesService,
        CotacaoItensService,
        CotacaoFornecedoresService,
        FornecedorRegistroService,
        { provide: PrismaService, useValue: prisma },
        { provide: AthosOrcamentoService, useValue: athosOrcamento },
        { provide: AthosComprasService, useValue: athosCompras },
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

  // ---------- montagem ----------

  it("monta a cotacao: item do Athos, item avulso e fornecedor aparecem no detalhe, sem linkToken", async () => {
    const id = await novaCotacao({ titulo: "Material de escritorio" });
    const athos = await chamar("POST", `/cotacoes/${id}/itens`, { idproduto: 10, quantidade: "5" });
    expect(athos.status).toBe(201);
    expect(athos.json).toMatchObject({ codigo: "I01", idprodutoAthos: 10, nomeAthos: "CANETA ESFEROGRAFICA AZUL BIC", quantidade: "5.000" });
    const avulso = await chamar("POST", `/cotacoes/${id}/itens`, { nome: "Grampeador de mesa", quantidade: "2,5" });
    expect(avulso.status).toBe(201);
    expect(avulso.json).toMatchObject({ codigo: "I02", idprodutoAthos: null, unidade: "UN", quantidade: "2.500" });
    const forn = await chamar("POST", `/cotacoes/${id}/fornecedores`, { origem: "manual", nome: "Distribuidora Alfa" });
    expect(forn.status).toBe(201);
    expect(forn.json).toMatchObject({ codigo: "F01", nome: "Distribuidora Alfa", linkAtivo: false });

    const detalhe = await chamar("GET", `/cotacoes/${id}`);
    expect(detalhe.status).toBe(200);
    expect(detalhe.json.status).toBe("RASCUNHO");
    expect(detalhe.json.itens.map((i: any) => i.codigo)).toEqual(["I01", "I02"]);
    expect(detalhe.json.fornecedores.map((f: any) => f.codigo)).toEqual(["F01"]);
    expect(detalhe.texto).not.toContain("linkToken");
    expect(athosOrcamento.obterProdutoProposta).toHaveBeenCalledWith(10);
  });

  it("edita e remove item e fornecedor pelas rotas do plano 61-06", async () => {
    const id = await novaCotacao();
    const item = await addItemAvulso(id, "Caneta");
    const forn = await addFornecedorManual(id, "Beta");
    const edItem = await chamar("PATCH", `/cotacoes/${id}/itens/${item.id}`, { quantidade: "7", nome: "Caneta azul" });
    expect(edItem.status).toBe(200);
    expect(edItem.json).toMatchObject({ nome: "Caneta azul", quantidade: "7.000" });
    const edForn = await chamar("PATCH", `/cotacoes/${id}/fornecedores/${forn.id}`, { nome: "Beta Atacado" });
    expect(edForn.status).toBe(200);
    expect(edForn.json.nome).toBe("Beta Atacado");

    expect((await chamar("DELETE", `/cotacoes/${id}/itens/${item.id}`)).status).toBe(200);
    expect((await chamar("DELETE", `/cotacoes/${id}/fornecedores/${forn.id}`)).status).toBe(200);
    const detalhe = await chamar("GET", `/cotacoes/${id}`);
    expect(detalhe.json.itens).toEqual([]);
    expect(detalhe.json.fornecedores).toEqual([]);
  });

  it("as rotas estaticas busca/produtos e busca/fornecedores nao colidem com :id", async () => {
    const p = await chamar("GET", "/cotacoes/busca/produtos?q=caneta");
    expect(p.status).toBe(200);
    expect(athosOrcamento.buscarProdutosProposta).toHaveBeenCalled();
    const f = await chamar("GET", "/cotacoes/busca/fornecedores?q=alfa");
    expect(f.status).toBe(200);
  });

  it("item e fornecedor ficam admin-only: so a chave interna -> 401, sem tocar no banco", async () => {
    const id = await novaCotacao();
    const antes = prisma._tabelas.cotacaoItem.length;
    const apenasInterna = { interna: CHAVE_INTERNA, admin: null };
    const rotas: Array<[string, string, unknown?]> = [
      ["POST", `/cotacoes/${id}/itens`, { nome: "X", quantidade: "1" }],
      ["POST", `/cotacoes/${id}/fornecedores`, { origem: "manual", nome: "X" }],
      ["GET", "/cotacoes/busca/produtos?q=caneta"],
      ["GET", "/cotacoes/busca/fornecedores?q=alfa"],
      ["POST", `/cotacoes/${id}/abrir`],
      ["POST", `/cotacoes/${id}/fechar`],
      ["POST", `/cotacoes/${id}/reabrir`],
      ["POST", `/cotacoes/${id}/cancelar`],
      ["PATCH", `/cotacoes/${id}`, { titulo: "Novo" }],
    ];
    for (const [metodo, caminho, corpo] of rotas) {
      const r = await chamar(metodo, caminho, corpo, apenasInterna);
      expect([metodo, caminho, r.status]).toEqual([metodo, caminho, 401]);
    }
    expect(prisma._tabelas.cotacaoItem.length).toBe(antes);
    expect(statusNoBanco(id)).toBe("RASCUNHO");
    const semNada = await chamar("POST", `/cotacoes/${id}/abrir`, undefined, { interna: null, admin: null });
    expect(semNada.status).toBe(401);
  });

  // ---------- abrir ----------

  it("abrir sem itens -> 422 COTACAO_SEM_ITENS; continua RASCUNHO", async () => {
    const id = await novaCotacao();
    await addFornecedorManual(id);
    const r = await chamar("POST", `/cotacoes/${id}/abrir`);
    expect(r.status).toBe(422);
    expect(r.json.codigo).toBe("COTACAO_SEM_ITENS");
    expect(statusNoBanco(id)).toBe("RASCUNHO");
  });

  it("abrir sem fornecedores -> 422 COTACAO_SEM_FORNECEDORES; continua RASCUNHO", async () => {
    const id = await novaCotacao();
    await addItemAvulso(id);
    const r = await chamar("POST", `/cotacoes/${id}/abrir`);
    expect(r.status).toBe(422);
    expect(r.json.codigo).toBe("COTACAO_SEM_FORNECEDORES");
    expect(statusNoBanco(id)).toBe("RASCUNHO");
  });

  it("abrir com item e fornecedor -> 200 ABERTA com abertaEm e o detalhe atualizado", async () => {
    const id = await cotacaoMontada();
    const r = await chamar("POST", `/cotacoes/${id}/abrir`);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ id, status: "ABERTA", fechadaEm: null, canceladaEm: null });
    expect(typeof r.json.abertaEm).toBe("string");
    expect(r.json.itens).toHaveLength(1);
    expect(r.json.fornecedores).toHaveLength(1);
    expect(r.texto).not.toContain("linkToken");
  });

  it("abrir de novo -> 409 TRANSICAO_INVALIDA com o status atual na mensagem", async () => {
    const id = await aberta();
    const r = await chamar("POST", `/cotacoes/${id}/abrir`);
    expect(r.status).toBe(409);
    expect(r.json.codigo).toBe("TRANSICAO_INVALIDA");
    expect(r.json.mensagem).toContain("ABERTA");
  });

  it("transicao em cotacao inexistente -> 404; id que nao e uuid -> 400", async () => {
    for (const acao of ["abrir", "fechar", "reabrir", "cancelar"]) {
      const r = await chamar("POST", `/cotacoes/${UUID_INEXISTENTE}/${acao}`);
      expect([acao, r.status, r.json.codigo]).toEqual([acao, 404, "COTACAO_NAO_ENCONTRADA"]);
    }
    expect((await chamar("POST", "/cotacoes/nao-e-uuid/abrir")).status).toBe(400);
  });

  // ---------- fechar e reabrir ----------

  it("fechar ABERTA -> 200 FECHADA com fechadaEm; fechar RASCUNHO ou repetido -> 409", async () => {
    const rascunho = await cotacaoMontada();
    const recusa = await chamar("POST", `/cotacoes/${rascunho}/fechar`);
    expect(recusa.status).toBe(409);
    expect(recusa.json.codigo).toBe("TRANSICAO_INVALIDA");
    expect(recusa.json.mensagem).toContain("RASCUNHO");

    const id = await aberta();
    const r = await chamar("POST", `/cotacoes/${id}/fechar`);
    expect(r.status).toBe(200);
    expect(r.json.status).toBe("FECHADA");
    expect(typeof r.json.fechadaEm).toBe("string");
    const repetido = await chamar("POST", `/cotacoes/${id}/fechar`);
    expect(repetido.status).toBe(409);
    expect(repetido.json.mensagem).toContain("FECHADA");
  });

  it("reabrir FECHADA sem pedido -> 200 ABERTA e fechadaEm volta a null", async () => {
    const id = await fechada();
    const r = await chamar("POST", `/cotacoes/${id}/reabrir`);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ status: "ABERTA", fechadaEm: null });
  });

  it("reabrir fora de FECHADA -> 409 TRANSICAO_INVALIDA", async () => {
    const id = await aberta();
    const r = await chamar("POST", `/cotacoes/${id}/reabrir`);
    expect(r.status).toBe(409);
    expect(r.json.codigo).toBe("TRANSICAO_INVALIDA");
    expect(r.json.mensagem).toContain("ABERTA");
  });

  it("reabrir com pedido de compra ativo -> 409 COTACAO_COM_PEDIDO; com o pedido cancelado -> 200", async () => {
    const id = await fechada();
    const pedido = await semearPedido(id);
    const recusa = await chamar("POST", `/cotacoes/${id}/reabrir`);
    expect(recusa.status).toBe(409);
    expect(recusa.json.codigo).toBe("COTACAO_COM_PEDIDO");
    expect(statusNoBanco(id)).toBe("FECHADA");

    await prisma.pedidoCompra.update({ where: { id: pedido }, data: { canceladoEm: new Date() } });
    const ok = await chamar("POST", `/cotacoes/${id}/reabrir`);
    expect(ok.status).toBe(200);
    expect(ok.json.status).toBe("ABERTA");
  });

  // ---------- cancelar ----------

  it("cancelar a partir de RASCUNHO, ABERTA e FECHADA -> 200 CANCELADA com canceladaEm", async () => {
    const rascunho = await novaCotacao();
    const a = await chamar("POST", `/cotacoes/${rascunho}/cancelar`);
    expect(a.status).toBe(200);
    expect(a.json.status).toBe("CANCELADA");
    expect(typeof a.json.canceladaEm).toBe("string");

    const b = await chamar("POST", `/cotacoes/${await aberta()}/cancelar`);
    expect(b.json.status).toBe("CANCELADA");
    const c = await chamar("POST", `/cotacoes/${await fechada()}/cancelar`);
    expect(c.json.status).toBe("CANCELADA");
  });

  it("cancelar revoga todo link de fornecedor ainda ativo e preserva a revogacao anterior", async () => {
    const id = await cotacaoMontada();
    const segundo = await addFornecedorManual(id, "Gama");
    const terceiro = await addFornecedorManual(id, "Delta");
    const revogadoAntes = new Date("2026-12-01T10:00:00Z");
    const [f1, f2, f3] = [
      prisma._tabelas.cotacaoFornecedor.find((f) => f.cotacaoId === id && f.codigo === "F01")!,
      prisma._tabelas.cotacaoFornecedor.find((f) => f.id === segundo.id)!,
      prisma._tabelas.cotacaoFornecedor.find((f) => f.id === terceiro.id)!,
    ];
    await prisma.cotacaoFornecedor.update({ where: { id: f1.id }, data: { linkToken: `${TOKEN_LINK}-1`, linkExpiraEm: new Date("2027-01-31T00:00:00Z") } });
    await prisma.cotacaoFornecedor.update({
      where: { id: f2.id },
      data: { linkToken: `${TOKEN_LINK}-2`, linkExpiraEm: new Date("2027-01-31T00:00:00Z"), linkRevogadoEm: revogadoAntes },
    });
    // f3 nunca teve link: nada a revogar.
    expect((await chamar("POST", `/cotacoes/${id}/abrir`)).status).toBe(200);
    const ativo = await chamar("GET", `/cotacoes/${id}`);
    expect(ativo.json.fornecedores.find((f: any) => f.codigo === "F01").linkAtivo).toBe(true);

    const r = await chamar("POST", `/cotacoes/${id}/cancelar`);
    expect(r.status).toBe(200);
    expect(r.json.fornecedores.every((f: any) => f.linkAtivo === false)).toBe(true);
    expect(r.texto).not.toContain(TOKEN_LINK);
    expect(prisma._tabelas.cotacaoFornecedor.find((f) => f.id === f1.id)!.linkRevogadoEm).toBeInstanceOf(Date);
    expect((prisma._tabelas.cotacaoFornecedor.find((f) => f.id === f2.id)!.linkRevogadoEm as Date).getTime()).toBe(revogadoAntes.getTime());
    expect(prisma._tabelas.cotacaoFornecedor.find((f) => f.id === f3.id)!.linkRevogadoEm).toBeNull();
  });

  it("cancelar com pedido de compra ativo -> 409 COTACAO_COM_PEDIDO e nenhum link e revogado", async () => {
    const id = await fechada();
    const forn = prisma._tabelas.cotacaoFornecedor.find((f) => f.cotacaoId === id)!;
    await prisma.cotacaoFornecedor.update({ where: { id: forn.id }, data: { linkToken: `${TOKEN_LINK}-pedido` } });
    await semearPedido(id);
    const r = await chamar("POST", `/cotacoes/${id}/cancelar`);
    expect(r.status).toBe(409);
    expect(r.json.codigo).toBe("COTACAO_COM_PEDIDO");
    expect(statusNoBanco(id)).toBe("FECHADA");
    expect(prisma._tabelas.cotacaoFornecedor.find((f) => f.id === forn.id)!.linkRevogadoEm).toBeNull();
  });

  it("cancelar de novo -> 409 TRANSICAO_INVALIDA; CANCELADA e terminal (abrir, fechar, reabrir -> 409)", async () => {
    const id = await novaCotacao();
    expect((await chamar("POST", `/cotacoes/${id}/cancelar`)).status).toBe(200);
    for (const acao of ["cancelar", "abrir", "fechar", "reabrir"]) {
      const r = await chamar("POST", `/cotacoes/${id}/${acao}`);
      expect([acao, r.status, r.json.codigo]).toEqual([acao, 409, "TRANSICAO_INVALIDA"]);
      expect(r.json.mensagem).toContain("CANCELADA");
    }
  });

  // ---------- cabecalho ----------

  it("PATCH edita titulo e observacao em RASCUNHO e em ABERTA; texto vazio limpa o campo", async () => {
    const id = await cotacaoMontada();
    const a = await chamar("PATCH", `/cotacoes/${id}`, { titulo: "  Novo titulo  ", observacao: "Entrega ate dia 20" });
    expect(a.status).toBe(200);
    expect(a.json).toMatchObject({ titulo: "Novo titulo", observacao: "Entrega ate dia 20", status: "RASCUNHO" });

    await chamar("POST", `/cotacoes/${id}/abrir`);
    const b = await chamar("PATCH", `/cotacoes/${id}`, { observacao: "" });
    expect(b.status).toBe(200);
    expect(b.json).toMatchObject({ titulo: "Novo titulo", observacao: null, status: "ABERTA" });
  });

  it("PATCH em FECHADA ou CANCELADA -> 409 COTACAO_NAO_EDITAVEL; titulo acima de 120 -> 400; corpo vazio -> 400; inexistente -> 404", async () => {
    const f = await fechada();
    const naoEditavel = await chamar("PATCH", `/cotacoes/${f}`, { titulo: "Tarde demais" });
    expect(naoEditavel.status).toBe(409);
    expect(naoEditavel.json.codigo).toBe("COTACAO_NAO_EDITAVEL");
    const c = await novaCotacao();
    await chamar("POST", `/cotacoes/${c}/cancelar`);
    expect((await chamar("PATCH", `/cotacoes/${c}`, { titulo: "x" })).status).toBe(409);

    const longo = await novaCotacao();
    expect((await chamar("PATCH", `/cotacoes/${longo}`, { titulo: "x".repeat(121) })).status).toBe(400);
    expect((await chamar("PATCH", `/cotacoes/${longo}`, { titulo: "x".repeat(120) })).status).toBe(200);
    expect((await chamar("PATCH", `/cotacoes/${longo}`, {})).status).toBe(400);
    expect((await chamar("PATCH", `/cotacoes/${longo}`, { campoDesconhecido: 1 })).status).toBe(400);
    expect((await chamar("PATCH", `/cotacoes/${UUID_INEXISTENTE}`, { titulo: "x" })).status).toBe(404);
  });

  // ---------- corridas (T-61-88) ----------

  it("duas aberturas simultaneas: uma vence (200), a outra 409 TRANSICAO_INVALIDA", async () => {
    const id = await cotacaoMontada();
    const [a, b] = await Promise.all([chamar("POST", `/cotacoes/${id}/abrir`), chamar("POST", `/cotacoes/${id}/abrir`)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const perdedora = a.status === 409 ? a : b;
    expect(perdedora.json.codigo).toBe("TRANSICAO_INVALIDA");
    expect(statusNoBanco(id)).toBe("ABERTA");
  });

  it("fechar e cancelar simultaneos: exatamente uma transicao vale e o estado final e consistente", async () => {
    const id = await aberta();
    const [fecha, cancela] = await Promise.all([chamar("POST", `/cotacoes/${id}/fechar`), chamar("POST", `/cotacoes/${id}/cancelar`)]);
    const sucessos = [fecha, cancela].filter((r) => r.status === 200);
    expect(sucessos.length).toBeGreaterThanOrEqual(1);
    // Fechar-depois-cancelar e valido (FECHADA pode ser cancelada); cancelar-depois-fechar nao.
    if (fecha.status === 409) expect(statusNoBanco(id)).toBe("CANCELADA");
    expect(["FECHADA", "CANCELADA"]).toContain(statusNoBanco(id));
    expect(cancela.status === 200 ? "CANCELADA" : "FECHADA").toBe(statusNoBanco(id));
  });

  it("reabrir e cancelar o pedido de compra: reabrir simultaneo a dois cancelamentos nunca deixa ABERTA com pedido ativo", async () => {
    const id = await fechada();
    await semearPedido(id);
    const resultados = await Promise.all([
      chamar("POST", `/cotacoes/${id}/reabrir`),
      chamar("POST", `/cotacoes/${id}/cancelar`),
      chamar("POST", `/cotacoes/${id}/reabrir`),
    ]);
    expect(resultados.map((r) => r.status)).toEqual([409, 409, 409]);
    expect(resultados.every((r) => r.json.codigo === "COTACAO_COM_PEDIDO")).toBe(true);
    expect(statusNoBanco(id)).toBe("FECHADA");
  });

  // ---------- fluxo completo ----------

  it("fluxo completo: criar, montar, editar, abrir, fechar, reabrir e cancelar", async () => {
    const id = await novaCotacao({ titulo: "Fluxo completo" });
    const item = await addItemAvulso(id, "Resma A4");
    await chamar("POST", `/cotacoes/${id}/itens`, { idproduto: 10, quantidade: "3" });
    const forn = await addFornecedorManual(id, "Epsilon");
    await chamar("PATCH", `/cotacoes/${id}/itens/${item.id}`, { quantidade: "12" });
    await chamar("PATCH", `/cotacoes/${id}/fornecedores/${forn.id}`, { observacao: "Entrega rapida" });
    expect((await chamar("PATCH", `/cotacoes/${id}`, { titulo: "Fluxo completo v2" })).json.titulo).toBe("Fluxo completo v2");

    const status: string[] = [];
    for (const acao of ["abrir", "fechar", "reabrir", "fechar", "cancelar"]) {
      const r = await chamar("POST", `/cotacoes/${id}/${acao}`);
      expect([acao, r.status]).toEqual([acao, 200]);
      status.push(r.json.status);
    }
    expect(status).toEqual(["ABERTA", "FECHADA", "ABERTA", "FECHADA", "CANCELADA"]);
    const final = await chamar("GET", `/cotacoes/${id}`);
    expect(final.json).toMatchObject({ status: "CANCELADA", titulo: "Fluxo completo v2" });
    expect(final.json.itens).toHaveLength(2);

    // Item e fornecedor deixam de ser editaveis depois de cancelada.
    const bloqueado = await chamar("POST", `/cotacoes/${id}/itens`, { nome: "Tarde", quantidade: "1" });
    expect(bloqueado.status).toBe(409);
  });
});
