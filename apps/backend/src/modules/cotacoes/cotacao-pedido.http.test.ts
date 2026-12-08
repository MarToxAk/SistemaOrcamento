/**
 * Comparacao e pedidos de compra da Fase 61 (plano 61-10): HTTP admin-only com guards reais, ValidationPipe igual
 * ao main.ts, Prisma em memoria e um ConfigService com EMPRESA_*. O fake nao trava linhas: o `$transaction` abaixo
 * serializa as transacoes (fila unica), que e o efeito do `UPDATE` de trava na linha da Cotacao em Postgres real.
 */
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";

import { PrismaService } from "../database/prisma.service";
import { InternalAuthGuard } from "../security/internal-auth.guard";
import { criarPrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import { CotacaoComparacaoService } from "./cotacao-comparacao.service";
import { CotacaoPedidoController } from "./cotacao-pedido.controller";
import { CotacaoPedidoPdfService } from "./cotacao-pedido-pdf.service";
import { PedidoCompraService } from "./pedido-compra.service";

const CHAVE_INTERNA = "chave-interna-teste-61-10";
const CHAVE_ADMIN = "chave-admin-teste-61-10";

const EMPRESA: Record<string, string> = {
  EMPRESA_NOME: "Papelaria Exemplo Ltda",
  EMPRESA_CNPJ: "11.222.333/0001-81",
  EMPRESA_ENDERECO: "Rua das Flores, 10 - Centro",
  EMPRESA_TELEFONES: "(12) 3333-4444",
  EMPRESA_EMAIL: "compras@exemplo.test",
  EMPRESA_LOGO_URL: "https://exemplo.test/logo.png",
};

const PROIBIDOS = ["prazo", "prazodias", "pagamento", "entrega", "condicoes", "condicao", "vencimento", "frete"];

function chavesRecursivas(valor: unknown, acc: string[] = []): string[] {
  if (Array.isArray(valor)) valor.forEach((v) => chavesRecursivas(v, acc));
  else if (valor !== null && typeof valor === "object") {
    for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
      acc.push(k);
      chavesRecursivas(v, acc);
    }
  }
  return acc;
}

describe("Comparacao e pedidos de compra (HTTP, plano 61-10)", () => {
  let app: INestApplication;
  let base = "";
  let fake: ReturnType<typeof criarPrismaCotacaoFake>;
  let pedidosService: PedidoCompraService;
  let configEmpresa: Record<string, string>;
  // Servico do PDF substituido (plano 61-19): nenhum Chromium nem bucket neste teste.
  const pdfStub = { gerarEArmazenar: jest.fn(), obterPdf: jest.fn() };
  const envAnterior: Record<string, string | undefined> = {};
  let cotacaoId = "";
  const itemId: Record<string, string> = {};
  const fornecedorId: Record<string, string> = {};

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
    return { status: res.status, json: JSON.parse(texto) as any };
  }

  async function semear(opts: { status?: string; respostas?: boolean } = {}) {
    for (const k of Object.keys(fake._tabelas)) fake._tabelas[k].length = 0;
    for (const k of Object.keys(fake._sequencias)) fake._sequencias[k] = 0;
    const cot = await fake.cotacao.create({
      data: { numeroCotacao: 7, status: opts.status ?? "ABERTA", contadorItem: 3, contadorFornecedor: 2 },
    });
    cotacaoId = cot.id;
    const defs: Array<[string, string, string | null, string, string]> = [
      ["I01", "Papel sulfite A4 500fls", "RESMA", "10.000", "Papel A4"],
      ["I02", "Caneta esferografica azul", "UN", "100.000", "CANETA AZUL"],
      ["I03", "Grampo 26/6", "CX", "2.500", "GRAMPO"],
    ];
    for (const [i, [codigo, nome, unidade, quantidade, nomeAthos]] of defs.entries()) {
      const r = await fake.cotacaoItem.create({
        data: { cotacaoId, codigo, sequencia: i + 1, nome, unidade, quantidade, nomeAthos },
      });
      itemId[codigo] = r.id;
    }
    const forn: Array<[string, string, string | null]> = [
      ["F01", "Alfa Papeis", "12345678000199"],
      ["F02", "Beta Distribuidora", null],
    ];
    for (const [codigo, nome, documento] of forn) {
      const r = await fake.cotacaoFornecedor.create({ data: { cotacaoId, codigo, nome, documento } });
      fornecedorId[codigo] = r.id;
    }
    if (opts.respostas === false) return;
    await resposta("I01", "F01", "25.0000");
    await resposta("I02", "F01", "1.2000", { prazoDias: 3 });
    await resposta("I01", "F02", "24.0000");
    await resposta("I02", "F02", "1.2000", { prazoDias: 5 });
    await resposta("I03", "F02", "4.0000");
  }

  async function resposta(item: string, forn: string, preco: string, extra: Record<string, unknown> = {}) {
    return fake.cotacaoResposta.create({
      data: {
        cotacaoItemId: itemId[item],
        cotacaoFornecedorId: fornecedorId[forn],
        precoUnitario: preco,
        situacao: "ACEITA",
        origem: "manual",
        ...extra,
      },
    });
  }

  beforeAll(async () => {
    for (const k of ["INTERNAL_API_KEY", "ADMIN_API_KEY"]) envAnterior[k] = process.env[k];
    process.env.INTERNAL_API_KEY = CHAVE_INTERNA;
    process.env.ADMIN_API_KEY = CHAVE_ADMIN;
    fake = criarPrismaCotacaoFake();
    let fila: Promise<unknown> = Promise.resolve();
    // A leitura dos pedidos ativos cede o event loop (como uma ida ao banco), para que sem a trava duas geracoes
    // simultaneas leiam o mesmo estado e o teste de concorrencia de fato falhe.
    const tx = {
      ...fake,
      pedidoCompra: {
        ...fake.pedidoCompra,
        findMany: async (args: unknown) => {
          const linhas = await fake.pedidoCompra.findMany(args);
          await new Promise((resolver) => setTimeout(resolver, 30));
          return linhas;
        },
      },
    };
    const prisma = {
      ...fake,
      $transaction: (op: (tx: unknown) => Promise<unknown>) => {
        const execucao = fila.then(() => op(tx));
        fila = execucao.catch(() => undefined);
        return execucao;
      },
    };
    configEmpresa = { ...EMPRESA };
    const modulo = await Test.createTestingModule({
      controllers: [CotacaoPedidoController],
      providers: [
        CotacaoComparacaoService,
        PedidoCompraService,
        { provide: CotacaoPedidoPdfService, useValue: pdfStub },
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: { get: (k: string) => (k.startsWith("EMPRESA_") ? configEmpresa[k] : process.env[k]) } },
        { provide: APP_GUARD, useClass: InternalAuthGuard },
      ],
    }).compile();
    pedidosService = modulo.get(PedidoCompraService);
    app = modulo.createNestApplication();
    app.setGlobalPrefix("api");
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    await app.listen(0, "127.0.0.1");
    base = (await app.getUrl()).replace("[::1]", "127.0.0.1");
  });

  beforeEach(async () => {
    pdfStub.gerarEArmazenar.mockReset().mockResolvedValue({ armazenado: true });
    pdfStub.obterPdf.mockReset().mockResolvedValue(Buffer.from("%PDF-1.4 stub"));
    configEmpresa = { ...EMPRESA };
    await semear();
  });

  afterAll(async () => {
    if (app) await app.close();
    for (const [k, v] of Object.entries(envAnterior)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("so com a chave interna (sem admin) todas as rotas respondem 401", async () => {
    const so = { interna: CHAVE_INTERNA, admin: null };
    const alvo = fake._tabelas.pedidoCompra;
    const id = cotacaoId;
    expect((await chamar("GET", `/cotacoes/${id}/comparacao`, undefined, so)).status).toBe(401);
    expect((await chamar("GET", `/cotacoes/${id}/pedidos`, undefined, so)).status).toBe(401);
    expect((await chamar("POST", `/cotacoes/${id}/pedidos`, { modo: "otimizada" }, so)).status).toBe(401);
    expect((await chamar("POST", `/cotacoes/pedidos/${id}/cancelar`, undefined, so)).status).toBe(401);
    expect((await chamar("GET", `/cotacoes/pedidos/${id}/pdf`, undefined, so)).status).toBe(401);
    expect(pdfStub.obterPdf).not.toHaveBeenCalled();
    expect(alvo).toHaveLength(0);
  });

  it("comparacao usa so respostas ACEITA e conta as PENDENTE", async () => {
    await resposta("I03", "F01", "0.0100", { situacao: "PENDENTE" });
    await fake.cotacaoResposta.updateMany({ where: { cotacaoItemId: itemId.I01, cotacaoFornecedorId: fornecedorId.F01 }, data: { situacao: "DESCARTADA" } });
    const r = await chamar("GET", `/cotacoes/${cotacaoId}/comparacao`);
    expect(r.status).toBe(200);
    expect(r.json.cotacao).toMatchObject({ id: cotacaoId, numero: "C-0007", status: "ABERTA" });
    expect(r.json.pendentes).toBe(1);
    const i01 = r.json.comparacao.itens.find((i: any) => i.codigo === "I01");
    expect(i01.ofertas.map((o: any) => o.fornecedorCodigo)).toEqual(["F02"]);
    const i03 = r.json.comparacao.itens.find((i: any) => i.codigo === "I03");
    expect(i03.ofertas).toHaveLength(1);
    expect(i03.ofertas[0].precoUnitario).toBe("4.00");
  });

  it("comparacao: cobertura, comparabilidade, vencedor por item e total otimizado", async () => {
    const r = await chamar("GET", `/cotacoes/${cotacaoId}/comparacao`);
    const { fornecedores, itens, otimizada } = r.json.comparacao;
    expect(fornecedores[0]).toMatchObject({ codigo: "F01", itensCotados: 2, totalItens: 3, cobertura: "parcial", comparavel: false, total: "370.00" });
    expect(fornecedores[1]).toMatchObject({ codigo: "F02", itensCotados: 3, cobertura: "completa", comparavel: true, maisBarato: true, total: "370.00" });
    expect(itens.map((i: any) => [i.codigo, i.melhorFornecedorCodigo])).toEqual([
      ["I01", "F02"],
      ["I02", "F01"],
      ["I03", "F02"],
    ]);
    expect(itens[1].empate).toBe(true);
    expect(otimizada).toMatchObject({ total: "370.00", totalCentavos: "37000", itensSemOferta: [] });
    expect(typeof otimizada.totalCentavos).toBe("string");
  });

  it("comparacao: cotacao inexistente 404 e id que nao e UUID 400", async () => {
    const nao = await chamar("GET", "/cotacoes/00000000-0000-4000-8000-000000000000/comparacao");
    expect(nao.status).toBe(404);
    expect(nao.json.codigo).toBe("COTACAO_NAO_ENCONTRADA");
    expect((await chamar("GET", "/cotacoes/abc/comparacao")).status).toBe(400);
  });

  it("otimizada: um pedido por fornecedor vencedor, PC-0001 e PC-0002 da sequence, totais exatos", async () => {
    const r = await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    expect(r.status).toBe(201);
    expect(r.json.pedidos.map((p: any) => [p.numero, p.fornecedorCodigo, p.total, p.totalItens])).toEqual([
      ["PC-0001", "F01", "120.00", 1],
      ["PC-0002", "F02", "250.00", 2],
    ]);
    expect(r.json.itensSemOferta).toEqual([]);
    expect(r.json.jaEmPedido).toEqual([]);
    expect(fake._sequencias.PedidoCompra_numeroPedido_seq).toBe(2);
    expect(fake._tabelas.pedidoCompra).toHaveLength(2);
    // nada alem do Sistema: o Athos nao tem delegate no fake e o servico nao o conhece
    expect(fake._tabelas.pedidoCompra.every((p) => p.canceladoEm === null)).toBe(true);
  });

  it("linhas gravadas: nome e unidade do item da cotacao, preco da resposta aceita, quantidade e total em centavos", async () => {
    await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    const f02 = fake._tabelas.pedidoCompra.find((p) => p.cotacaoFornecedorId === fornecedorId.F02)!;
    expect(f02.total).toBe("250.00");
    expect(f02.itens).toEqual([
      { itemCodigo: "I01", nome: "Papel sulfite A4 500fls", unidade: "RESMA", quantidade: "10.000", precoUnitario: "24.00", totalCentavos: "24000" },
      { itemCodigo: "I03", nome: "Grampo 26/6", unidade: "CX", quantidade: "2.500", precoUnitario: "4.00", totalCentavos: "1000" },
    ]);
    const f01 = fake._tabelas.pedidoCompra.find((p) => p.cotacaoFornecedorId === fornecedorId.F01)!;
    expect(f01.itens[0]).toMatchObject({ itemCodigo: "I02", quantidade: "100.000", precoUnitario: "1.20", totalCentavos: "12000" });
  });

  it("snapshot: dados da loja do EMPRESA_*, fornecedor e numeracao, regeneravel", async () => {
    await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    const f01 = fake._tabelas.pedidoCompra.find((p) => p.cotacaoFornecedorId === fornecedorId.F01)!;
    expect(f01.snapshot).toMatchObject({
      versao: 1,
      numero: "PC-0001",
      cotacaoNumero: "C-0007",
      loja: {
        nome: "Papelaria Exemplo Ltda",
        cnpj: "11.222.333/0001-81",
        endereco: "Rua das Flores, 10 - Centro",
        telefones: "(12) 3333-4444",
        email: "compras@exemplo.test",
        logoUrl: "https://exemplo.test/logo.png",
      },
      fornecedor: { codigo: "F01", nome: "Alfa Papeis", documento: "12345678000199" },
    });
    expect(Number.isNaN(Date.parse(f01.snapshot.geradoEm))).toBe(false);
    const f02 = fake._tabelas.pedidoCompra.find((p) => p.cotacaoFornecedorId === fornecedorId.F02)!;
    expect(f02.snapshot.fornecedor.documento).toBe("");
    // a quantidade e o preco do documento vem do que foi gravado, nao da cotacao viva
    await fake.cotacaoItem.update({ where: { id: itemId.I01 }, data: { nome: "Outro nome", quantidade: "99.000" } });
    const detalhe = await pedidosService.obter(f02.id);
    expect(detalhe.itens[0]).toMatchObject({ nome: "Papel sulfite A4 500fls", quantidade: "10.000" });
  });

  it("variaveis EMPRESA_* ausentes viram texto vazio no snapshot", async () => {
    configEmpresa = { EMPRESA_NOME: "So Nome" };
    await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    const loja = fake._tabelas.pedidoCompra[0].snapshot.loja;
    expect(loja).toEqual({ nome: "So Nome", cnpj: "", endereco: "", telefones: "", email: "", logoUrl: "" });
  });

  it("D-18: o JSON gravado nao tem campo de pagamento, entrega nem prazo, nem essas palavras", async () => {
    await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    expect(fake._tabelas.pedidoCompra.length).toBeGreaterThan(0);
    for (const p of fake._tabelas.pedidoCompra) {
      const chaves = chavesRecursivas({ itens: p.itens, snapshot: p.snapshot }).map((k) => k.toLowerCase());
      for (const proibido of PROIBIDOS) expect(chaves).not.toContain(proibido);
      const texto = JSON.stringify({ itens: p.itens, snapshot: p.snapshot }).toLowerCase();
      for (const palavra of ["pagamento", "prazo", "entrega"]) expect(texto).not.toContain(palavra);
    }
  });

  it("modo otimizada pula itens sem oferta e informa em itensSemOferta", async () => {
    await fake.cotacaoResposta.deleteMany({ where: { cotacaoItemId: itemId.I03 } });
    const r = await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    expect(r.status).toBe(201);
    expect(r.json.itensSemOferta).toEqual(["I03"]);
    expect(r.json.pedidos.map((p: any) => [p.fornecedorCodigo, p.total])).toEqual([
      ["F01", "120.00"],
      ["F02", "240.00"],
    ]);
  });

  it("geracao dupla: a segunda informa jaEmPedido, nao cria pedido e nao queima numero", async () => {
    await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    const segunda = await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    expect(segunda.status).toBe(201);
    expect(segunda.json.pedidos).toEqual([]);
    expect(segunda.json.jaEmPedido).toEqual(["I01", "I02", "I03"]);
    expect(fake._tabelas.pedidoCompra).toHaveLength(2);
    expect(fake._sequencias.PedidoCompra_numeroPedido_seq).toBe(2);
  });

  it("modo manual: a escolha do operador vence o mais barato (F01 leva o I01 a 25.00)", async () => {
    const r = await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, {
      modo: "manual",
      escolhas: [
        { itemCodigo: "I01", fornecedorCodigo: "F01" },
        { itemCodigo: "i02", fornecedorCodigo: "f01" },
      ],
    });
    expect(r.status).toBe(201);
    expect(r.json.pedidos).toHaveLength(1);
    expect(r.json.pedidos[0]).toMatchObject({ numero: "PC-0001", fornecedorCodigo: "F01", total: "370.00", totalItens: 2 });
    expect(fake._tabelas.pedidoCompra[0].itens.map((l: any) => [l.itemCodigo, l.precoUnitario])).toEqual([
      ["I01", "25.00"],
      ["I02", "1.20"],
    ]);
  });

  it("manual parcial e depois otimizada: so os itens restantes, os ja pedidos aparecem em jaEmPedido", async () => {
    await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "manual", escolhas: [{ itemCodigo: "I01", fornecedorCodigo: "F01" }] });
    const r = await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    expect(r.json.jaEmPedido).toEqual(["I01"]);
    expect(r.json.pedidos.map((p: any) => [p.numero, p.fornecedorCodigo, p.total])).toEqual([
      ["PC-0002", "F01", "120.00"],
      ["PC-0003", "F02", "10.00"],
    ]);
  });

  it("manual: fornecedor sem preco ACEITA para o item, codigo desconhecido ou item repetido e 422 ESCOLHA_INVALIDA", async () => {
    await resposta("I03", "F01", "3.0000", { situacao: "PENDENTE" }).catch(() => undefined);
    const casos = [
      [{ itemCodigo: "I03", fornecedorCodigo: "F01" }], // F01 nao cotou o I03
      [{ itemCodigo: "I09", fornecedorCodigo: "F01" }], // item desconhecido
      [{ itemCodigo: "I01", fornecedorCodigo: "F09" }], // fornecedor desconhecido
      [
        { itemCodigo: "I01", fornecedorCodigo: "F01" },
        { itemCodigo: "I01", fornecedorCodigo: "F02" },
      ], // item repetido
    ];
    for (const escolhas of casos) {
      const r = await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "manual", escolhas });
      expect(r.status).toBe(422);
      expect(r.json.codigo).toBe("ESCOLHA_INVALIDA");
    }
    expect(fake._tabelas.pedidoCompra).toHaveLength(0);
    expect(fake._sequencias.PedidoCompra_numeroPedido_seq).toBe(0);
  });

  it("manual: item que ja esta em pedido ativo e 409 ITEM_JA_NO_PEDIDO com os codigos", async () => {
    await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "manual", escolhas: [{ itemCodigo: "I01", fornecedorCodigo: "F02" }] });
    const r = await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, {
      modo: "manual",
      escolhas: [
        { itemCodigo: "I01", fornecedorCodigo: "F01" },
        { itemCodigo: "I02", fornecedorCodigo: "F01" },
      ],
    });
    expect(r.status).toBe(409);
    expect(r.json.codigo).toBe("ITEM_JA_NO_PEDIDO");
    expect(r.json.mensagem).toContain("I01");
    expect(r.json.mensagem).not.toContain("I02");
    expect(fake._tabelas.pedidoCompra).toHaveLength(1);
    expect(fake._sequencias.PedidoCompra_numeroPedido_seq).toBe(1);
  });

  it("sem nenhuma resposta ACEITA: 422 SEM_RESPOSTAS_ACEITAS", async () => {
    await semear({ respostas: false });
    await resposta("I01", "F01", "9.0000", { situacao: "PENDENTE" });
    const r = await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    expect(r.status).toBe(422);
    expect(r.json.codigo).toBe("SEM_RESPOSTAS_ACEITAS");
  });

  it("so gera com a cotacao ABERTA ou FECHADA (409 COTACAO_NAO_EDITAVEL nas demais)", async () => {
    for (const status of ["RASCUNHO", "CANCELADA"]) {
      await semear({ status });
      const r = await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
      expect(r.status).toBe(409);
      expect(r.json.codigo).toBe("COTACAO_NAO_EDITAVEL");
      expect(fake._tabelas.pedidoCompra).toHaveLength(0);
      expect(fake._sequencias.PedidoCompra_numeroPedido_seq).toBe(0);
    }
    await semear({ status: "FECHADA" });
    const fechada = await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    expect(fechada.status).toBe(201);
    expect(fechada.json.pedidos).toHaveLength(2);
  });

  it("cotacao inexistente: 404 ao gerar e ao listar", async () => {
    const id = "00000000-0000-4000-8000-000000000000";
    expect((await chamar("POST", `/cotacoes/${id}/pedidos`, { modo: "otimizada" })).status).toBe(404);
    expect((await chamar("GET", `/cotacoes/${id}/pedidos`)).status).toBe(404);
  });

  it("lista os pedidos com o formato esperado", async () => {
    await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    const r = await chamar("GET", `/cotacoes/${cotacaoId}/pedidos`);
    expect(r.status).toBe(200);
    expect(r.json).toHaveLength(2);
    expect(r.json[0]).toEqual({
      id: expect.any(String),
      numero: "PC-0001",
      fornecedorCodigo: "F01",
      fornecedorNome: "Alfa Papeis",
      total: "120.00",
      totalItens: 1,
      canceladoEm: null,
      temPdf: false,
      criadoEm: expect.any(String),
    });
  });

  it("cancelar: libera os itens para novo pedido; cancelar de novo e 409 TRANSICAO_INVALIDA", async () => {
    const gerado = await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    const f02 = gerado.json.pedidos[1];
    const c1 = await chamar("POST", `/cotacoes/pedidos/${f02.id}/cancelar`);
    expect(c1.status).toBe(200);
    expect(c1.json).toMatchObject({ id: f02.id, numero: "PC-0002" });
    expect(c1.json.canceladoEm).not.toBeNull();
    const c2 = await chamar("POST", `/cotacoes/pedidos/${f02.id}/cancelar`);
    expect(c2.status).toBe(409);
    expect(c2.json.codigo).toBe("TRANSICAO_INVALIDA");

    const novo = await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    expect(novo.json.jaEmPedido).toEqual(["I02"]);
    expect(novo.json.pedidos.map((p: any) => [p.numero, p.fornecedorCodigo, p.total])).toEqual([["PC-0003", "F02", "250.00"]]);
  });

  it("cancelar pedido inexistente: 404 PEDIDO_NAO_ENCONTRADO", async () => {
    const r = await chamar("POST", "/cotacoes/pedidos/00000000-0000-4000-8000-000000000000/cancelar");
    expect(r.status).toBe(404);
    expect(r.json.codigo).toBe("PEDIDO_NAO_ENCONTRADO");
  });

  it("corpo invalido: modo desconhecido, escolhas no modo otimizada, manual sem escolhas, codigo mal formado, campo extra", async () => {
    const url = `/cotacoes/${cotacaoId}/pedidos`;
    expect((await chamar("POST", url, { modo: "barata" })).status).toBe(400);
    expect((await chamar("POST", url, {})).status).toBe(400);
    expect((await chamar("POST", url, { modo: "otimizada", escolhas: [{ itemCodigo: "I01", fornecedorCodigo: "F01" }] })).status).toBe(400);
    expect((await chamar("POST", url, { modo: "manual" })).status).toBe(400);
    expect((await chamar("POST", url, { modo: "manual", escolhas: [] })).status).toBe(400);
    expect((await chamar("POST", url, { modo: "manual", escolhas: [{ itemCodigo: "X1", fornecedorCodigo: "F01" }] })).status).toBe(400);
    expect((await chamar("POST", url, { modo: "otimizada", total: "1.00" })).status).toBe(400);
    const demais = Array.from({ length: 201 }, () => ({ itemCodigo: "I01", fornecedorCodigo: "F01" }));
    expect((await chamar("POST", url, { modo: "manual", escolhas: demais })).status).toBe(400);
    expect(fake._tabelas.pedidoCompra).toHaveLength(0);
  });

  it("geracoes simultaneas (Promise.all): exatamente um conjunto de pedidos, a outra ve os itens como ja pedidos", async () => {
    const [a, b] = await Promise.all([
      chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" }),
      chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" }),
    ]);
    expect([a.status, b.status]).toEqual([201, 201]);
    const criados = a.json.pedidos.length + b.json.pedidos.length;
    expect(criados).toBe(2);
    expect(fake._tabelas.pedidoCompra).toHaveLength(2);
    const quemPulou = a.json.pedidos.length === 0 ? a : b;
    expect(quemPulou.json.jaEmPedido).toEqual(["I01", "I02", "I03"]);
    const numeros = fake._tabelas.pedidoCompra.map((p) => p.numeroPedido).sort();
    expect(numeros).toEqual([1, 2]);
    // cada item em no maximo um pedido ativo
    const codigos = fake._tabelas.pedidoCompra.flatMap((p) => p.itens.map((l: any) => l.itemCodigo));
    expect(new Set(codigos).size).toBe(codigos.length);
  });

  it("obterParaEnvio: dados formatados em pt-BR; pedido cancelado e 409", async () => {
    await resposta("I01", "F01", "1234.5678").catch(() => undefined);
    await fake.cotacaoResposta.updateMany({
      where: { cotacaoItemId: itemId.I01, cotacaoFornecedorId: fornecedorId.F01 },
      data: { precoUnitario: "1234.5678" },
    });
    const gerado = await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, {
      modo: "manual",
      escolhas: [
        { itemCodigo: "I01", fornecedorCodigo: "F01" },
        { itemCodigo: "I02", fornecedorCodigo: "F01" },
      ],
    });
    const id = gerado.json.pedidos[0].id as string;
    const envio = await pedidosService.obterParaEnvio(id);
    expect(envio).toMatchObject({
      id,
      numero: "PC-0001",
      cotacaoId,
      fornecedorId: fornecedorId.F01,
      fornecedorNome: "Alfa Papeis",
      lojaNome: "Papelaria Exemplo Ltda",
    });
    // 10 x 1234.5678 = 12345.678 -> 12345.68 ; 100 x 1.20 = 120.00 ; total 12465.68
    expect(envio.itens).toEqual([
      { nome: "Papel sulfite A4 500fls", quantidade: "10", unidade: "RESMA", precoUnitario: "R$ 1.234,5678", total: "R$ 12.345,68" },
      { nome: "Caneta esferografica azul", quantidade: "100", unidade: "UN", precoUnitario: "R$ 1,20", total: "R$ 120,00" },
    ]);
    expect(envio.total).toBe("R$ 12.465,68");
    await chamar("POST", `/cotacoes/pedidos/${id}/cancelar`);
    await expect(pedidosService.obterParaEnvio(id)).rejects.toMatchObject({ status: 409 });
  });

  it("obterParaEnvio: quantidade fracionada em pt-BR (2,5) e pedido inexistente 404", async () => {
    await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    const f02 = fake._tabelas.pedidoCompra.find((p) => p.cotacaoFornecedorId === fornecedorId.F02)!;
    const envio = await pedidosService.obterParaEnvio(f02.id);
    expect(envio.itens[1]).toMatchObject({ nome: "Grampo 26/6", quantidade: "2,5", total: "R$ 10,00" });
    await expect(pedidosService.obterParaEnvio("00000000-0000-4000-8000-000000000000")).rejects.toMatchObject({ status: 404 });
  });

  async function baixarPdf(caminho: string, chaves: { interna?: string; admin?: string } = { interna: CHAVE_INTERNA, admin: CHAVE_ADMIN }) {
    const h: Record<string, string> = {};
    if (chaves.interna) h["x-internal-api-key"] = chaves.interna;
    if (chaves.admin) h["x-admin-api-key"] = chaves.admin;
    const res = await fetch(`${base}/api${caminho}`, { headers: h });
    return { status: res.status, headers: res.headers, corpo: Buffer.from(await res.arrayBuffer()) };
  }

  async function esperarChamadas(n: number) {
    for (let i = 0; i < 100 && pdfStub.gerarEArmazenar.mock.calls.length < n; i++) {
      await new Promise((resolver) => setTimeout(resolver, 10));
    }
  }

  it("PDF: GET /cotacoes/pedidos/:pedidoId/pdf responde application/pdf como anexo PC-0001.pdf", async () => {
    const gerado = await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    const id = gerado.json.pedidos[0].id as string;
    const r = await baixarPdf(`/cotacoes/pedidos/${id}/pdf`);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("application/pdf");
    expect(r.headers.get("content-disposition")).toBe('attachment; filename="PC-0001.pdf"');
    expect(r.corpo.subarray(0, 4).toString("latin1")).toBe("%PDF");
    expect(pdfStub.obterPdf).toHaveBeenCalledWith(id);
  });

  it("PDF: pedido cancelado ainda baixa; desconhecido e 404 PEDIDO_NAO_ENCONTRADO; id invalido e 400", async () => {
    const gerado = await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    const id = gerado.json.pedidos[1].id as string;
    await chamar("POST", `/cotacoes/pedidos/${id}/cancelar`);
    const cancelado = await baixarPdf(`/cotacoes/pedidos/${id}/pdf`);
    expect(cancelado.status).toBe(200);
    expect(cancelado.headers.get("content-disposition")).toBe('attachment; filename="PC-0002.pdf"');

    const nao = await baixarPdf("/cotacoes/pedidos/00000000-0000-4000-8000-000000000000/pdf");
    expect(nao.status).toBe(404);
    expect(JSON.parse(nao.corpo.toString()).codigo).toBe("PEDIDO_NAO_ENCONTRADO");
    expect((await baixarPdf("/cotacoes/pedidos/abc/pdf")).status).toBe(400);
  });

  it("PDF: sem a chave admin o download responde 401 mesmo com a chave interna", async () => {
    const gerado = await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    const id = gerado.json.pedidos[0].id as string;
    expect((await baixarPdf(`/cotacoes/pedidos/${id}/pdf`, { interna: CHAVE_INTERNA })).status).toBe(401);
  });

  it("gerar chama gerarEArmazenar para cada pedido criado, depois do commit", async () => {
    const r = await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    expect(r.status).toBe(201);
    await esperarChamadas(2);
    expect(pdfStub.gerarEArmazenar.mock.calls.map((c) => c[0])).toEqual(r.json.pedidos.map((p: any) => p.id));
    // os pedidos ja estavam gravados quando o PDF foi pedido
    expect(fake._tabelas.pedidoCompra).toHaveLength(2);
  });

  it("falha do PDF (rejeicao ou excecao) nunca derruba a geracao: pedidos devolvidos e gravados", async () => {
    pdfStub.gerarEArmazenar.mockRejectedValue(new Error("chromium caiu"));
    const r = await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    expect(r.status).toBe(201);
    expect(r.json.pedidos).toHaveLength(2);
    await esperarChamadas(2); // a falha do primeiro nao impede o segundo
    expect(pdfStub.gerarEArmazenar).toHaveBeenCalledTimes(2);
    expect(fake._tabelas.pedidoCompra).toHaveLength(2);
  });

  it("geracao rejeitada (sem respostas aceitas) nao pede PDF nenhum", async () => {
    await semear({ respostas: false });
    const r = await chamar("POST", `/cotacoes/${cotacaoId}/pedidos`, { modo: "otimizada" });
    expect(r.status).toBe(422);
    expect(pdfStub.gerarEArmazenar).not.toHaveBeenCalled();
  });
});
