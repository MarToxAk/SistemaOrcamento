/**
 * Rotas de preco, casamento de NF-e e sugestao de fornecedores (Fase 61, plano 61-12) sobre HTTP real: guards
 * reais (InternalAuthGuard global e AdminAuthGuard via @AdminOnly), ValidationPipe igual ao main.ts, Prisma em
 * memoria e stubs de Athos e NfeItens que expoem SOMENTE metodos de leitura. Nenhum acesso a banco, Athos,
 * Chatwoot, SMTP ou SEFAZ reais.
 */
import { INestApplication, Logger, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";

import { PrismaService } from "../database/prisma.service";
import { AthosComprasService } from "../integrations/athos/athos-compras.service";
import type { FornecedorVendeuAthos, UltimaCompraAthos } from "../integrations/athos/athos-compras.service";
import { OrcamentoAthosError } from "../integrations/athos/athos-orcamento.service";
import { NfeItensService } from "../integrations/nfse/nfe-itens.service";
import { InternalAuthGuard } from "../security/internal-auth.guard";
import { criarPrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import type { PrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import { CotacaoCasamentoService } from "./cotacao-casamento.service";
import { CotacaoPrecosController } from "./cotacao-precos.controller";
import { CotacaoPrecosService } from "./cotacao-precos.service";
import { CotacaoSugestaoService } from "./cotacao-sugestao.service";

const CHAVE_INTERNA = "chave-interna-teste-61-12";
const CHAVE_ADMIN = "chave-admin-teste-61-12";
const UUID_INEXISTENTE = "6f0f3a52-5c6e-4f43-8d3a-0f7a2f5b9c11";
const GTIN = "7891234567895";
const CNPJ_A = "11222333000181";
const CNPJ_B = "45997418000153";

function compra(extra: Partial<UltimaCompraAthos> = {}): UltimaCompraAthos {
  return {
    idproduto: 10,
    valorUnitario: "12.0000",
    unidade: "UN",
    idfornecedor: 5,
    fornecedorNome: "DISTRIBUIDORA ALFA LTDA",
    fornecedorDocumento: "11.222.333/0001-81",
    dataEmissao: "2026-11-10",
    identrada: 900,
    chaveAcesso: null,
    custoCadastrado: "8.5000",
    ...extra,
  };
}

describe("CotacaoPrecosController (HTTP, plano 61-12)", () => {
  let app: INestApplication;
  let base = "";
  let prisma: PrismaCotacaoFake;
  const athos = {
    ultimasCompras: jest.fn(async (_ids: number[]) => new Map<number, UltimaCompraAthos>()),
    precosVenda: jest.fn(async (_ids: number[]) => new Map<number, { preco: string | null; emPromocao: boolean }>()),
    fornecedoresQueVenderam: jest.fn(async (_ids: number[]) => [] as FornecedorVendeuAthos[]),
    produtosPorGtin: jest.fn(async (_g: string[]) => new Map<string, number[]>()),
    referenciasDoFornecedor: jest.fn(async (_d: string, _c: string[]) => new Map<string, number[]>()),
  };
  const nfeItens = {
    sincronizarPendentes: jest.fn(async (_o?: { limite?: number }) => ({
      notasProcessadas: 2,
      itensCriados: 5,
      notasSemItens: 0,
      notasInvalidas: 0,
      restantes: 0,
    })),
    cobertura: jest.fn(async () => ({ totalNfe: 3, completas: 3, comItens: 3, semItens: 0 })),
  };
  const envAnterior: Record<string, string | undefined> = {};
  let seq = 0;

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

  async function semearCotacao(): Promise<string> {
    seq += 1;
    return (await prisma.cotacao.create({ data: { numeroCotacao: seq, status: "ABERTA" } })).id as string;
  }

  async function semearItem(cotacaoId: string, extra: Record<string, unknown> = {}): Promise<string> {
    seq += 1;
    const i = await prisma.cotacaoItem.create({
      data: {
        cotacaoId,
        codigo: `I${String(seq).padStart(2, "0")}`,
        sequencia: seq,
        nome: "Papel Sulfite A4 75g",
        quantidade: "1.000",
        unidade: "UN",
        idprodutoAthos: 10,
        ...extra,
      },
    });
    return i.id as string;
  }

  async function semearNota(extra: Record<string, unknown> = {}): Promise<number> {
    seq += 1;
    return (
      await prisma.notaEntrada.create({
        data: {
          tipo: "nfe",
          origem: "sefaz",
          xmlCompleto: true,
          chaveAcesso: `CH${String(seq).padStart(42, "0")}`,
          numero: String(500 + seq),
          emitenteDocumento: CNPJ_A,
          emitenteNome: "DISTRIBUIDORA ALFA LTDA",
          dataEmissao: new Date("2026-11-10T15:00:00Z"),
          ...extra,
        },
      })
    ).id as number;
  }

  async function semearLinha(notaId: number, extra: Record<string, unknown> = {}): Promise<string> {
    seq += 1;
    return (
      await prisma.notaEntradaItem.create({
        data: {
          notaEntradaId: notaId,
          nItem: seq,
          cProd: "K1",
          xProd: "PAPEL SULFITE A4 75G",
          qCom: "10.0000",
          vUnCom: "11.5000000000",
          vProd: "115.00",
          uCom: "UN",
          ...extra,
        },
      })
    ).id as string;
  }

  beforeAll(async () => {
    Logger.overrideLogger(false);
    for (const k of ["INTERNAL_API_KEY", "ADMIN_API_KEY"]) envAnterior[k] = process.env[k];
    process.env.INTERNAL_API_KEY = CHAVE_INTERNA;
    process.env.ADMIN_API_KEY = CHAVE_ADMIN;
    prisma = criarPrismaCotacaoFake();
    const modulo = await Test.createTestingModule({
      controllers: [CotacaoPrecosController],
      providers: [
        CotacaoCasamentoService,
        CotacaoPrecosService,
        CotacaoSugestaoService,
        { provide: PrismaService, useValue: prisma },
        { provide: AthosComprasService, useValue: athos },
        { provide: NfeItensService, useValue: nfeItens },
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
    for (const tabela of Object.values(prisma._tabelas)) tabela.length = 0;
    for (const fn of [...Object.values(athos), ...Object.values(nfeItens)]) fn.mockClear();
    athos.ultimasCompras.mockImplementation(async () => new Map());
    athos.precosVenda.mockImplementation(async () => new Map());
    athos.fornecedoresQueVenderam.mockImplementation(async () => []);
    athos.produtosPorGtin.mockImplementation(async () => new Map());
    athos.referenciasDoFornecedor.mockImplementation(async () => new Map());
  });

  it("todas as cinco rotas exigem a chave de admin (401 so com a chave interna)", async () => {
    const cot = await semearCotacao();
    const item = await semearItem(cot);
    const so = { interna: CHAVE_INTERNA, admin: null };
    const rotas: Array<[string, string, unknown?]> = [
      ["GET", `/cotacoes/${cot}/ultimos-precos`],
      ["GET", `/cotacoes/${cot}/sugestoes-fornecedores`],
      ["GET", `/cotacoes/${cot}/itens/${item}/candidatos-nfe`],
      ["POST", `/cotacoes/${cot}/itens/${item}/vincular-nfe`, { notaEntradaItemId: UUID_INEXISTENTE }],
      ["POST", `/cotacoes/nfe-itens/sincronizar`, {}],
    ];
    for (const [metodo, caminho, corpo] of rotas) {
      const r = await chamar(metodo, caminho, corpo, so);
      expect([metodo, caminho, r.status]).toEqual([metodo, caminho, 401]);
    }
    expect(nfeItens.sincronizarPendentes).not.toHaveBeenCalled();
  });

  it("jornada: ultimos-precos mostra a NF-e vencendo o empate e alerta so para preco acima", async () => {
    const cot = await semearCotacao();
    const item = await semearItem(cot);
    athos.ultimasCompras.mockResolvedValue(new Map([[10, compra({ dataEmissao: "2026-11-10", valorUnitario: "12.0000" })]]));
    athos.precosVenda.mockResolvedValue(new Map([[10, { preco: "19.9000", emPromocao: false }]]));
    const nota = await semearNota({ dataEmissao: new Date("2026-11-10T18:00:00Z"), numero: "4321" });
    await semearLinha(nota, { idprodutoAthos: 10, casamento: "ean", vUnCom: "11.5000000000" });
    const f1 = (await prisma.cotacaoFornecedor.create({ data: { cotacaoId: cot, codigo: "F01", nome: "Forn Um" } })).id as string;
    const f2 = (await prisma.cotacaoFornecedor.create({ data: { cotacaoId: cot, codigo: "F02", nome: "Forn Dois" } })).id as string;
    await prisma.cotacaoResposta.create({ data: { cotacaoItemId: item, cotacaoFornecedorId: f1, precoUnitario: "12.5000", origem: "MANUAL", situacao: "PENDENTE" } });
    await prisma.cotacaoResposta.create({ data: { cotacaoItemId: item, cotacaoFornecedorId: f2, precoUnitario: "11.5000", origem: "MANUAL", situacao: "ACEITA" } });

    const r = await chamar("GET", `/cotacoes/${cot}/ultimos-precos`);
    expect(r.status).toBe(200);
    expect(r.json.itens[0]).toMatchObject({
      itemId: item,
      semReferencia: false,
      custoCadastrado: "8.5000",
      precoVenda: "19.9000",
    });
    expect(r.json.itens[0].ultimo).toMatchObject({ fonte: "nfe", preco: "11.5000000000", numeroNota: "4321" });
    expect(r.json.itens[0].athos.preco).toBe("12.0000");
    expect(r.json.alertas).toHaveLength(1);
    expect(r.json.alertas[0]).toMatchObject({
      fornecedorCodigo: "F01",
      situacao: "PENDENTE",
      precoCotado: "12.5000",
      ultimoPreco: "11.5000000000",
      ultimaFonte: "nfe",
      diferencaPercentual: "8.7",
    });
    expect(r.json.cobertura).toMatchObject({ somenteAthos: false, athosIndisponivel: false, nfe: { totalNfe: 3 } });
    // nenhum dado sensivel da nota alem do numero
    expect(r.texto).not.toContain("CH000");
  });

  it("candidatos, depois vincular, depois ultimos-precos com a linha confirmada", async () => {
    const cot = await semearCotacao();
    const item = await semearItem(cot);
    athos.ultimasCompras.mockResolvedValue(new Map([[10, compra({ dataEmissao: "2026-09-01" })]]));
    const nota = await semearNota({ dataEmissao: new Date("2026-11-20T15:00:00Z") });
    const l1 = await semearLinha(nota, { cProd: "K1", vUnCom: "9.0000000000" });
    const l2 = await semearLinha(nota, { cProd: "K1", xProd: "PAPEL SULFITE A4 75G REPOSICAO" });
    await semearLinha(nota, { cProd: "Z9", xProd: "CANETA AZUL" });

    const antes = await chamar("GET", `/cotacoes/${cot}/ultimos-precos`);
    expect(antes.json.itens[0].ultimo.fonte).toBe("athos");
    expect(antes.json.itens[0].nfe).toBeNull();

    const c = await chamar("GET", `/cotacoes/${cot}/itens/${item}/candidatos-nfe`);
    expect(c.status).toBe(200);
    expect(c.json.candidatos.map((x: any) => x.notaEntradaItemId).sort()).toEqual([l1, l2].sort());
    expect(c.json.candidatos[0]).toMatchObject({ cProd: "K1", emitenteDocumento: CNPJ_A, dataEmissao: "2026-11-20" });

    const v = await chamar("POST", `/cotacoes/${cot}/itens/${item}/vincular-nfe`, { notaEntradaItemId: l1 });
    expect(v.status).toBe(201);
    expect(v.json).toEqual({ aplicadas: 2 });
    expect(prisma._tabelas.produtoFornecedorReferencia).toHaveLength(1);

    const depois = await chamar("GET", `/cotacoes/${cot}/ultimos-precos`);
    expect(depois.json.itens[0].ultimo).toMatchObject({ fonte: "nfe", dia: "2026-11-20" });
    const cand2 = await chamar("GET", `/cotacoes/${cot}/itens/${item}/candidatos-nfe`);
    expect(cand2.json.candidatos).toEqual([]);
  });

  it("sugestoes-fornecedores ordena por itens cobertos e junta Athos e NF-e do mesmo documento", async () => {
    const cot = await semearCotacao();
    await semearItem(cot, { idprodutoAthos: 10 });
    await semearItem(cot, { idprodutoAthos: null, codigoBarra: GTIN });
    athos.fornecedoresQueVenderam.mockResolvedValue([
      { idfornecedor: 5, nome: "ALFA", documento: "11.222.333/0001-81", email: null, telefone: null, compras: 2, ultimaCompra: "2026-10-01", idsProduto: [10] },
      { idfornecedor: 6, nome: "BETA", documento: CNPJ_B, email: null, telefone: null, compras: 9, ultimaCompra: "2026-11-25", idsProduto: [10] },
    ]);
    const nota = await semearNota({ emitenteDocumento: CNPJ_A });
    await semearLinha(nota, { gtin: GTIN });
    await prisma.cotacaoFornecedor.create({ data: { cotacaoId: cot, codigo: "F01", nome: "Beta", documento: CNPJ_B } });

    const r = await chamar("GET", `/cotacoes/${cot}/sugestoes-fornecedores`);
    expect(r.status).toBe(200);
    expect(r.json.totalItens).toBe(2);
    expect(r.json.fornecedores.map((f: any) => f.documento)).toEqual([CNPJ_A, CNPJ_B]);
    expect(r.json.fornecedores[0]).toMatchObject({ fontes: ["athos", "nfe"], itensCobertos: 2, jaNaCotacao: false, origem: "athos", idfornecedorAthos: 5 });
    expect(r.json.fornecedores[1]).toMatchObject({ fontes: ["athos"], itensCobertos: 1, jaNaCotacao: true });
  });

  it("sincronizar: le itens, casa por GTIN e devolve a cobertura", async () => {
    const nota = await semearNota();
    const linha = await semearLinha(nota, { gtin: GTIN, cProd: "Q1" });
    athos.produtosPorGtin.mockResolvedValue(new Map([[GTIN, [42]]]));
    const r = await chamar("POST", "/cotacoes/nfe-itens/sincronizar", {});
    expect(r.status).toBe(201);
    expect(r.json.itens).toEqual({ notasProcessadas: 2, itensCriados: 5, notasSemItens: 0, notasInvalidas: 0, restantes: 0 });
    expect(r.json.casamento).toMatchObject({ avaliadas: 1, porEan: 1, athosIndisponivel: false });
    expect(r.json.cobertura).toEqual({ totalNfe: 3, completas: 3, comItens: 3, semItens: 0 });
    expect(nfeItens.sincronizarPendentes).toHaveBeenCalledWith({ limite: 200 });
    expect(prisma._tabelas.notaEntradaItem.find((l) => l.id === linha)).toMatchObject({ idprodutoAthos: 42, casamento: "ean" });
  });

  it("sincronizar com o Athos fora do ar ainda responde e marca athosIndisponivel", async () => {
    const nota = await semearNota();
    const linha = await semearLinha(nota, { gtin: GTIN, cProd: "Q1" });
    athos.produtosPorGtin.mockRejectedValue(new OrcamentoAthosError("ATHOS_INDISPONIVEL", "fora", 503));
    const r = await chamar("POST", "/cotacoes/nfe-itens/sincronizar", {});
    expect(r.status).toBe(201);
    expect(r.json.casamento.athosIndisponivel).toBe(true);
    expect(r.json.itens.itensCriados).toBe(5);
    expect(prisma._tabelas.notaEntradaItem.find((l) => l.id === linha)).toMatchObject({ idprodutoAthos: null, casamento: null });
  });

  it("sincronizar aceita corpo vazio e reprocessar boolean; recusa reprocessar de outro tipo", async () => {
    const nota = await semearNota();
    const linha = await semearLinha(nota, { gtin: GTIN, cProd: "Q1", casamento: "nenhum" });
    expect((await chamar("POST", "/cotacoes/nfe-itens/sincronizar", {})).json.casamento.avaliadas).toBe(0);
    athos.produtosPorGtin.mockResolvedValue(new Map([[GTIN, [42]]]));
    const r = await chamar("POST", "/cotacoes/nfe-itens/sincronizar", { reprocessar: true });
    expect(r.status).toBe(201);
    expect(r.json.casamento.porEan).toBe(1);
    expect(prisma._tabelas.notaEntradaItem.find((l) => l.id === linha)).toMatchObject({ casamento: "ean" });
    expect((await chamar("POST", "/cotacoes/nfe-itens/sincronizar", { reprocessar: "sim" })).status).toBe(400);
    expect((await chamar("POST", "/cotacoes/nfe-itens/sincronizar", { outro: 1 })).status).toBe(400);
  });

  it("a rota estatica nfe-itens/sincronizar nao e tomada por :id (nao vira 400 de UUID)", async () => {
    const r = await chamar("POST", "/cotacoes/nfe-itens/sincronizar", {});
    expect(r.status).toBe(201);
  });

  it("ids malformados: 400 em todas as rotas com :id e :itemId", async () => {
    const cot = await semearCotacao();
    const item = await semearItem(cot);
    for (const caminho of [
      "/cotacoes/xyz/ultimos-precos",
      "/cotacoes/xyz/sugestoes-fornecedores",
      `/cotacoes/xyz/itens/${item}/candidatos-nfe`,
      `/cotacoes/${cot}/itens/xyz/candidatos-nfe`,
    ]) {
      expect([caminho, (await chamar("GET", caminho)).status]).toEqual([caminho, 400]);
    }
    expect((await chamar("POST", `/cotacoes/${cot}/itens/xyz/vincular-nfe`, { notaEntradaItemId: UUID_INEXISTENTE })).status).toBe(400);
  });

  it("vincular-nfe valida o corpo: id ausente, malformado, numerico ou com campo extra e 400", async () => {
    const cot = await semearCotacao();
    const item = await semearItem(cot);
    const caminho = `/cotacoes/${cot}/itens/${item}/vincular-nfe`;
    for (const corpo of [{}, { notaEntradaItemId: "abc" }, { notaEntradaItemId: 0 }, { notaEntradaItemId: 2147483648 }, { notaEntradaItemId: UUID_INEXISTENTE, extra: 1 }]) {
      expect([JSON.stringify(corpo), (await chamar("POST", caminho, corpo)).status]).toEqual([JSON.stringify(corpo), 400]);
    }
    expect(prisma._tabelas.produtoFornecedorReferencia).toHaveLength(0);
  });

  it("cotacao, item ou linha desconhecidos: 404 com codigo legivel", async () => {
    const cot = await semearCotacao();
    const item = await semearItem(cot);
    const a = await chamar("GET", `/cotacoes/${UUID_INEXISTENTE}/ultimos-precos`);
    expect(a.status).toBe(404);
    expect(a.json.codigo).toBe("COTACAO_NAO_ENCONTRADA");
    expect((await chamar("GET", `/cotacoes/${UUID_INEXISTENTE}/sugestoes-fornecedores`)).status).toBe(404);
    const b = await chamar("GET", `/cotacoes/${cot}/itens/${UUID_INEXISTENTE}/candidatos-nfe`);
    expect(b.status).toBe(404);
    expect(b.json.codigo).toBe("ITEM_NAO_ENCONTRADO");
    const c = await chamar("POST", `/cotacoes/${cot}/itens/${item}/vincular-nfe`, { notaEntradaItemId: UUID_INEXISTENTE });
    expect(c.status).toBe(404);
  });

  it("item de outra cotacao e 404 e nada e gravado", async () => {
    const cotA = await semearCotacao();
    const cotB = await semearCotacao();
    const itemB = await semearItem(cotB);
    const nota = await semearNota();
    const linha = await semearLinha(nota);
    const r = await chamar("POST", `/cotacoes/${cotA}/itens/${itemB}/vincular-nfe`, { notaEntradaItemId: linha });
    expect(r.status).toBe(404);
    expect(r.json.codigo).toBe("ITEM_NAO_ENCONTRADO");
    expect(prisma._tabelas.produtoFornecedorReferencia).toHaveLength(0);
  });

  it("item sem produto do Athos nao pode ser vinculado nem ter candidatos: 422", async () => {
    const cot = await semearCotacao();
    const avulso = await semearItem(cot, { idprodutoAthos: null });
    const nota = await semearNota();
    const linha = await semearLinha(nota);
    const a = await chamar("GET", `/cotacoes/${cot}/itens/${avulso}/candidatos-nfe`);
    expect(a.status).toBe(422);
    expect(a.json.codigo).toBe("VALOR_INVALIDO");
    const b = await chamar("POST", `/cotacoes/${cot}/itens/${avulso}/vincular-nfe`, { notaEntradaItemId: linha });
    expect(b.status).toBe(422);
    expect(prisma._tabelas.produtoFornecedorReferencia).toHaveLength(0);
  });

  it("ultimos-precos com o Athos fora do ar responde 200 com a NF-e e athosIndisponivel", async () => {
    const cot = await semearCotacao();
    await semearItem(cot);
    athos.ultimasCompras.mockRejectedValue(new OrcamentoAthosError("ATHOS_INDISPONIVEL", "fora", 503));
    athos.precosVenda.mockRejectedValue(new OrcamentoAthosError("ATHOS_INDISPONIVEL", "fora", 503));
    const nota = await semearNota();
    await semearLinha(nota, { idprodutoAthos: 10, casamento: "ean" });
    const r = await chamar("GET", `/cotacoes/${cot}/ultimos-precos`);
    expect(r.status).toBe(200);
    expect(r.json.cobertura.athosIndisponivel).toBe(true);
    expect(r.json.itens[0].ultimo.fonte).toBe("nfe");
  });

  it("loja sem NF-e (Box): ultimos-precos responde somenteAthos com o Athos", async () => {
    nfeItens.cobertura.mockResolvedValueOnce({ totalNfe: 0, completas: 0, comItens: 0, semItens: 0 });
    const cot = await semearCotacao();
    await semearItem(cot);
    athos.ultimasCompras.mockResolvedValue(new Map([[10, compra()]]));
    const r = await chamar("GET", `/cotacoes/${cot}/ultimos-precos`);
    expect(r.status).toBe(200);
    expect(r.json.cobertura).toMatchObject({ somenteAthos: true, athosIndisponivel: false });
    expect(r.json.itens[0].ultimo.fonte).toBe("athos");
  });
});
