/**
 * Importar orcamento do Athos em proposta em RASCUNHO (quick 261211-eo9): servico e rota HTTP.
 * Prisma em memoria; o Athos so tem os dois metodos de LEITURA (qualquer outro metodo, inclusive de escrita, nao
 * existe no mock e faria o teste falhar). Nenhum teste toca o Athos real.
 */
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";

import { PrismaService } from "../database/prisma.service";
import { AthosService } from "../integrations/athos/athos.service";
import { AthosOrcamentoService, OrcamentoAthosError } from "../integrations/athos/athos-orcamento.service";
import { PdfTemplatesService } from "../pdf-templates/pdf-templates.service";
import { InternalAuthGuard } from "../security/internal-auth.guard";
import { criarPrismaPropostaFake } from "./__fixtures__/prisma-proposta.fake";
import { PropostasController } from "./propostas.controller";
import { PropostasPdfService } from "./propostas-pdf.service";
import { PropostasService } from "./propostas.service";

type ItemOrc = {
  sequenciaitem: number;
  idproduto: number;
  descricao: string;
  quantidade: string;
  valorUnitario: string;
  desconto: string;
  valorFinal: string;
};

function item(seq: number, idproduto: number, descricao: string, quantidade: string, valorUnitario: string, desconto: string, valorFinal: string): ItemOrc {
  return { sequenciaitem: seq, idproduto, descricao, quantidade, valorUnitario, desconto, valorFinal };
}

function orcamento(extra: Record<string, unknown> = {}) {
  return {
    idorcamento: 123,
    senhabalcao: 4455,
    idcliente: 77 as number | null,
    cancelado: false as boolean | null,
    descontoRS: "0.600",
    itens: [
      item(1, 28528, "CADERNO 96F", "4.000", "1.900", "0.220", "7.380"),
      item(2, 60, "CANETA AZUL", "4.000", "3.300", "0.380", "12.820"),
    ],
    ...extra,
  };
}

const PRODUTO_28528 = {
  idproduto: 28528,
  descricao: "CADERNO UNIVERSITARIO 96 FOLHAS",
  descricaoCurta: "Caderno 96f",
  unidade: "UN",
  permiteFracionar: false,
  preco: "1.900",
  custoUnitario: "1.100",
};
const PRODUTO_60 = {
  idproduto: 60,
  descricao: "CANETA AZUL ESFEROGRAFICA",
  descricaoCurta: null,
  unidade: "UN",
  permiteFracionar: true,
  preco: "3.300",
  custoUnitario: null,
};

function criarContexto() {
  const prisma = criarPrismaPropostaFake();
  const athosOrcamento = { buscarOrcamento: jest.fn(), obterProdutosProposta: jest.fn() };
  const athos = { buscarClienteParaProposta: jest.fn() };
  const propostasPdf = { capturarSnapshot: jest.fn(), gerarOficial: jest.fn() };
  const service = new PropostasService(prisma as any, athosOrcamento as any, athos as any, propostasPdf as any);
  athosOrcamento.buscarOrcamento.mockResolvedValue(orcamento());
  athosOrcamento.obterProdutosProposta.mockResolvedValue([PRODUTO_28528, PRODUTO_60]);
  athos.buscarClienteParaProposta.mockResolvedValue({ idcliente: 77, razaoSocial: "Cliente Setenta e Sete" });
  return { prisma, athosOrcamento, athos, service };
}

type Ctx = ReturnType<typeof criarContexto>;

async function esperarErro(promessa: Promise<unknown>, codigo: string, status: number) {
  try {
    await promessa;
  } catch (err: any) {
    expect(err.codigo).toBe(codigo);
    expect(err.getStatus()).toBe(status);
    return err;
  }
  throw new Error(`esperava erro ${codigo}, mas a chamada resolveu`);
}

async function semearItens(ctx: Ctx, propostaId: string, n: number, sequenciaInicial = 1) {
  for (let i = 0; i < n; i++) {
    await ctx.prisma.propostaItem.create({
      data: {
        propostaId,
        sequencia: sequenciaInicial + i,
        idproduto: 60,
        nomeAthos: "CANETA",
        nome: `Caneta ${i + 1}`,
        unidade: "UN",
        quantidade: "1.000",
        precoBase: "2.000",
        precoUnitario: "2.00",
        totalLinha: "2.00",
        custoUnitario: "1.000",
      },
    });
  }
}

/** Rascunho com 1 item existente (total 2.00). */
async function rascunhoComUmItem(ctx: Ctx, extra: Record<string, unknown> = {}) {
  const criado = await ctx.service.criarRascunho({});
  await semearItens(ctx, criado.id, 1);
  await ctx.prisma.proposta.update({ where: { id: criado.id }, data: { totalValor: "2.00", ...extra } });
  return criado.id;
}

function estado(ctx: Ctx, id: string) {
  return {
    itens: ctx.prisma._itens.filter((i: any) => i.propostaId === id).length,
    proposta: ctx.prisma._propostas.find((p: any) => p.id === id) as Record<string, any>,
  };
}

describe("PropostasService.importarOrcamentoAthos", () => {
  it("anexa os itens do orcamento com vinculo, quantidade e preco liquido (ajuste VALOR) e soma o total", async () => {
    const ctx = criarContexto();
    const id = await rascunhoComUmItem(ctx);

    const r = await ctx.service.importarOrcamentoAthos(id, { numero: 123 });

    expect(ctx.athosOrcamento.buscarOrcamento).toHaveBeenCalledWith(123);
    expect(r.itens.map((i) => i.sequencia)).toEqual([1, 2, 3]);
    expect(r.itens[0].nome).toBe("Caneta 1");
    expect(r.itens[0].precoUnitario).toBe("2.000");

    const [, caderno, caneta] = r.itens;
    expect(caderno).toMatchObject({
      idproduto: 28528,
      nomeAthos: "CADERNO UNIVERSITARIO 96 FOLHAS",
      nome: "CADERNO UNIVERSITARIO 96 FOLHAS",
      descricaoCurta: "Caderno 96f",
      unidade: "UN",
      permiteFracionar: false,
      precoBase: "1.900",
      custoUnitario: "1.100",
      quantidade: "4.000",
      precoUnitario: "1.845",
      totalLinha: "7.38",
      ajuste: { tipo: "VALOR", valor: "1.845" },
    });
    expect(caneta).toMatchObject({ idproduto: 60, precoUnitario: "3.205", totalLinha: "12.82", custoUnitario: null });
    expect(r.total).toBe("22.20");
    expect(estado(ctx, id).proposta.totalValor).toBe("22.20");
    expect(r.importacao).toEqual({
      idorcamento: 123,
      itensImportados: 2,
      avulsos: [],
      clienteDefinido: true,
      orcamentoCancelado: false,
    });
    expect(ctx.athosOrcamento.obterProdutosProposta).toHaveBeenCalledWith([28528, 60]);
  });

  it("teto no milesimo: final 10.000 / quantidade 3.000 vira 3.334", async () => {
    const ctx = criarContexto();
    ctx.athosOrcamento.buscarOrcamento.mockResolvedValue(
      orcamento({ itens: [item(1, 60, "CANETA", "3.000", "3.340", "0.000", "10.000")] }),
    );
    const id = await rascunhoComUmItem(ctx);
    const r = await ctx.service.importarOrcamentoAthos(id, { numero: 123 });
    expect(r.itens[1]).toMatchObject({ precoUnitario: "3.334", totalLinha: "10.00" });
  });

  it("legado (finais zerados): rateia o desconto do cabecalho", async () => {
    const ctx = criarContexto();
    ctx.athosOrcamento.buscarOrcamento.mockResolvedValue(
      orcamento({
        descontoRS: "2.000",
        itens: [item(1, 28528, "A", "1.000", "10.000", "0.000", "0.000"), item(2, 60, "B", "2.000", "5.000", "0.000", "0.000")],
      }),
    );
    const id = await rascunhoComUmItem(ctx);
    const r = await ctx.service.importarOrcamentoAthos(id, { numero: 123 });
    expect(r.itens.slice(1).map((i) => i.precoUnitario)).toEqual(["9.000", "4.500"]);
  });

  describe("cliente (D-02)", () => {
    it("sem cliente: define idclienteAthos e o snapshot a partir do orcamento", async () => {
      const ctx = criarContexto();
      const id = await rascunhoComUmItem(ctx);
      const r = await ctx.service.importarOrcamentoAthos(id, { numero: 123 });
      expect(ctx.athos.buscarClienteParaProposta).toHaveBeenCalledWith(77);
      expect(r.idclienteAthos).toBe(77);
      expect(r.cliente).toEqual({ idcliente: 77, razaoSocial: "Cliente Setenta e Sete" });
      expect(r.importacao.clienteDefinido).toBe(true);
    });

    it("proposta ja com cliente do Athos: nao toca e nem consulta o cadastro", async () => {
      const ctx = criarContexto();
      const id = await rascunhoComUmItem(ctx, { idclienteAthos: 5, clienteSnapshot: { razaoSocial: "Antigo" } });
      const r = await ctx.service.importarOrcamentoAthos(id, { numero: 123 });
      expect(ctx.athos.buscarClienteParaProposta).not.toHaveBeenCalled();
      expect(r.idclienteAthos).toBe(5);
      expect(r.cliente).toEqual({ razaoSocial: "Antigo" });
      expect(r.importacao.clienteDefinido).toBe(false);
    });

    it("proposta com cliente digitado: nao toca", async () => {
      const ctx = criarContexto();
      const id = await rascunhoComUmItem(ctx, { clienteOverride: { razaoSocial: "Digitado Ltda" } });
      const r = await ctx.service.importarOrcamentoAthos(id, { numero: 123 });
      expect(ctx.athos.buscarClienteParaProposta).not.toHaveBeenCalled();
      expect(r.idclienteAthos).toBeNull();
      expect(r.importacao.clienteDefinido).toBe(false);
    });

    it("orcamento sem cliente: nao define", async () => {
      const ctx = criarContexto();
      ctx.athosOrcamento.buscarOrcamento.mockResolvedValue(orcamento({ idcliente: null }));
      const id = await rascunhoComUmItem(ctx);
      const r = await ctx.service.importarOrcamentoAthos(id, { numero: 123 });
      expect(ctx.athos.buscarClienteParaProposta).not.toHaveBeenCalled();
      expect(r.idclienteAthos).toBeNull();
      expect(r.importacao.clienteDefinido).toBe(false);
    });

    it("cadastro do cliente nao encontrado: nao define e a importacao segue", async () => {
      const ctx = criarContexto();
      ctx.athos.buscarClienteParaProposta.mockResolvedValue(null);
      const id = await rascunhoComUmItem(ctx);
      const r = await ctx.service.importarOrcamentoAthos(id, { numero: 123 });
      expect(r.idclienteAthos).toBeNull();
      expect(r.importacao.clienteDefinido).toBe(false);
      expect(r.itens).toHaveLength(3);
    });
  });

  describe("item avulso de reserva", () => {
    it("produto ausente do cadastro entra como avulso e e listado", async () => {
      const ctx = criarContexto();
      ctx.athosOrcamento.obterProdutosProposta.mockResolvedValue([PRODUTO_60]);
      const id = await rascunhoComUmItem(ctx);
      const r = await ctx.service.importarOrcamentoAthos(id, { numero: 123 });
      expect(r.itens[1]).toMatchObject({
        idproduto: null,
        nomeAthos: null,
        nome: "CADERNO 96F",
        unidade: "UN",
        permiteFracionar: true,
        precoBase: "0.000",
        custoUnitario: null,
        quantidade: "4.000",
        precoUnitario: "1.845",
        ajuste: { tipo: "VALOR", valor: "1.845" },
      });
      expect(r.importacao.avulsos).toEqual([{ sequenciaOrcamento: 1, nome: "CADERNO 96F", motivo: "PRODUTO_INDISPONIVEL" }]);
      expect(r.importacao.itensImportados).toBe(2);
    });

    it("sem descricao usa 'Produto <id>'", async () => {
      const ctx = criarContexto();
      ctx.athosOrcamento.obterProdutosProposta.mockResolvedValue([]);
      ctx.athosOrcamento.buscarOrcamento.mockResolvedValue(
        orcamento({ itens: [item(1, 999, "  ", "1.000", "2.000", "0.000", "2.000")] }),
      );
      const id = await rascunhoComUmItem(ctx);
      const r = await ctx.service.importarOrcamentoAthos(id, { numero: 123 });
      expect(r.itens[1].nome).toBe("Produto 999");
    });

    it("quantidade fracionada em produto que nao fraciona entra como avulso com motivo proprio", async () => {
      const ctx = criarContexto();
      ctx.athosOrcamento.buscarOrcamento.mockResolvedValue(
        orcamento({ itens: [item(1, 28528, "CADERNO 96F", "2.500", "1.900", "0.000", "4.750")] }),
      );
      const id = await rascunhoComUmItem(ctx);
      const r = await ctx.service.importarOrcamentoAthos(id, { numero: 123 });
      expect(r.itens[1]).toMatchObject({ idproduto: null, quantidade: "2.500", precoUnitario: "1.900" });
      expect(r.importacao.avulsos).toEqual([{ sequenciaOrcamento: 1, nome: "CADERNO 96F", motivo: "QUANTIDADE_FRACIONADA" }]);
    });
  });

  describe("recusas atomicas (nada e gravado)", () => {
    async function semMudanca(ctx: Ctx, id: string, antes: { itens: number; total: unknown }) {
      expect(estado(ctx, id).itens).toBe(antes.itens);
      expect(estado(ctx, id).proposta.totalValor).toBe(antes.total);
    }

    it("proposta nao rascunho: 409 e o Athos nem e consultado", async () => {
      const ctx = criarContexto();
      const id = await rascunhoComUmItem(ctx, { status: "ENVIADA" });
      await esperarErro(ctx.service.importarOrcamentoAthos(id, { numero: 123 }), "PROPOSTA_NAO_EDITAVEL", 409);
      expect(ctx.athosOrcamento.buscarOrcamento).not.toHaveBeenCalled();
      await semMudanca(ctx, id, { itens: 1, total: "2.00" });
    });

    it("orcamento inexistente: propaga 404 ORCAMENTO_INEXISTENTE", async () => {
      const ctx = criarContexto();
      ctx.athosOrcamento.buscarOrcamento.mockRejectedValue(
        new OrcamentoAthosError("ORCAMENTO_INEXISTENTE", "Orcamento 123 nao existe no Athos.", 404),
      );
      const id = await rascunhoComUmItem(ctx);
      await esperarErro(ctx.service.importarOrcamentoAthos(id, { numero: 123 }), "ORCAMENTO_INEXISTENTE", 404);
      await semMudanca(ctx, id, { itens: 1, total: "2.00" });
    });

    it("orcamento sem itens: 422 SEM_ITENS", async () => {
      const ctx = criarContexto();
      ctx.athosOrcamento.buscarOrcamento.mockResolvedValue(orcamento({ itens: [] }));
      const id = await rascunhoComUmItem(ctx);
      await esperarErro(ctx.service.importarOrcamentoAthos(id, { numero: 123 }), "SEM_ITENS", 422);
      await semMudanca(ctx, id, { itens: 1, total: "2.00" });
    });

    it("199 existentes + 2 do orcamento: 422 LIMITE_ITENS com as duas contagens e sem ler produtos", async () => {
      const ctx = criarContexto();
      const criado = await ctx.service.criarRascunho({});
      await semearItens(ctx, criado.id, 199);
      const err = await esperarErro(ctx.service.importarOrcamentoAthos(criado.id, { numero: 123 }), "LIMITE_ITENS", 422);
      expect(JSON.stringify(err.getResponse())).toContain("199");
      expect(JSON.stringify(err.getResponse())).toContain("2");
      expect(ctx.athosOrcamento.obterProdutosProposta).not.toHaveBeenCalled();
      expect(estado(ctx, criado.id).itens).toBe(199);
    });

    it("final zerado em orcamento nao legado: 422 VALOR_INVALIDO citando orcamento e item", async () => {
      const ctx = criarContexto();
      ctx.athosOrcamento.buscarOrcamento.mockResolvedValue(
        orcamento({
          itens: [item(1, 60, "A", "1.000", "5.000", "0.000", "5.000"), item(2, 60, "B", "1.000", "5.000", "0.000", "0.000")],
        }),
      );
      const id = await rascunhoComUmItem(ctx);
      const err = await esperarErro(ctx.service.importarOrcamentoAthos(id, { numero: 123 }), "VALOR_INVALIDO", 422);
      const msg = JSON.stringify(err.getResponse());
      expect(msg).toContain("123");
      expect(msg).toContain("Item 2");
      await semMudanca(ctx, id, { itens: 1, total: "2.00" });
    });

    it("total de linha acima do limite: 422 VALOR_INVALIDO", async () => {
      const ctx = criarContexto();
      ctx.athosOrcamento.buscarOrcamento.mockResolvedValue(
        orcamento({ itens: [item(1, 60, "A", "10.000", "999999.999", "0.000", "9999999.990")] }),
      );
      const id = await rascunhoComUmItem(ctx);
      await esperarErro(ctx.service.importarOrcamentoAthos(id, { numero: 123 }), "VALOR_INVALIDO", 422);
      await semMudanca(ctx, id, { itens: 1, total: "2.00" });
    });

    it("quantidade fora da faixa: 422 VALOR_INVALIDO", async () => {
      const ctx = criarContexto();
      ctx.athosOrcamento.buscarOrcamento.mockResolvedValue(
        orcamento({ itens: [item(1, 60, "A", "20000.000", "1.000", "0.000", "20000.000")] }),
      );
      const id = await rascunhoComUmItem(ctx);
      await esperarErro(ctx.service.importarOrcamentoAthos(id, { numero: 123 }), "VALOR_INVALIDO", 422);
      await semMudanca(ctx, id, { itens: 1, total: "2.00" });
    });
  });

  it("orcamento cancelado: importa e sinaliza orcamentoCancelado", async () => {
    const ctx = criarContexto();
    ctx.athosOrcamento.buscarOrcamento.mockResolvedValue(orcamento({ cancelado: true }));
    const id = await rascunhoComUmItem(ctx);
    const r = await ctx.service.importarOrcamentoAthos(id, { numero: 123 });
    expect(r.importacao.orcamentoCancelado).toBe(true);
    expect(r.itens).toHaveLength(3);
  });

  it("nao expoe a senha do balcao nem totais do Athos no resumo", async () => {
    const ctx = criarContexto();
    const id = await rascunhoComUmItem(ctx);
    const r = await ctx.service.importarOrcamentoAthos(id, { numero: 123 });
    expect(Object.keys(r.importacao).sort()).toEqual(
      ["avulsos", "clienteDefinido", "idorcamento", "itensImportados", "orcamentoCancelado"],
    );
  });
});

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

describe("PropostasController (HTTP): POST :id/importar-orcamento", () => {
  const CHAVE_INTERNA = "chave-interna-teste-importar";
  const CHAVE_ADMIN = "chave-admin-teste-importar";
  let app: INestApplication;
  let base = "";
  const prisma = criarPrismaPropostaFake();
  const athosOrcamento = { buscarOrcamento: jest.fn(), obterProdutosProposta: jest.fn() };
  const athos = { buscarClienteParaProposta: jest.fn() };
  const envAnterior: Record<string, string | undefined> = {};

  async function importar(caminhoId: string, corpo: unknown, chave: string | null = CHAVE_INTERNA) {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (chave) headers["x-internal-api-key"] = chave;
    const res = await fetch(`${base}/api/propostas/${caminhoId}/importar-orcamento`, {
      method: "POST",
      headers,
      body: JSON.stringify(corpo),
    });
    const json = (await res.json()) as Record<string, any>;
    return { status: res.status, json };
  }

  async function semearRascunho(): Promise<string> {
    const criada: any = await prisma.proposta.create({ data: { status: "RASCUNHO" } });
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
        { provide: AthosOrcamentoService, useValue: athosOrcamento },
        { provide: AthosService, useValue: athos },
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

  beforeEach(() => {
    athosOrcamento.buscarOrcamento.mockReset().mockResolvedValue(orcamento());
    athosOrcamento.obterProdutosProposta.mockReset().mockResolvedValue([PRODUTO_28528, PRODUTO_60]);
    athos.buscarClienteParaProposta.mockReset().mockResolvedValue({ idcliente: 77, razaoSocial: "Cliente" });
  });

  afterAll(async () => {
    if (app) await app.close();
    for (const [k, v] of Object.entries(envAnterior)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("{ numero: 123 }: 200 com itens, total e importacao", async () => {
    const id = await semearRascunho();
    const r = await importar(id, { numero: 123 });
    expect(r.status).toBe(200);
    expect(r.json.itens).toHaveLength(2);
    expect(r.json.total).toBe("20.20");
    expect(r.json.importacao).toMatchObject({ idorcamento: 123, itensImportados: 2 });
  });

  it.each([
    ["numero como texto", { numero: "123" }],
    ["numero zero", { numero: 0 }],
    ["numero fracionado", { numero: 1.5 }],
    ["corpo vazio", {}],
    ["campo extra", { numero: 123, outro: 1 }],
    ["acima de int4", { numero: 2147483648 }],
  ])("corpo invalido (%s): 400 e o Athos nao e consultado", async (_nome, corpo) => {
    const id = await semearRascunho();
    const r = await importar(id, corpo);
    expect(r.status).toBe(400);
    expect(athosOrcamento.buscarOrcamento).not.toHaveBeenCalled();
  });

  it("sem a chave interna: 401", async () => {
    const id = await semearRascunho();
    const r = await importar(id, { numero: 123 }, null);
    expect(r.status).toBe(401);
    expect(athosOrcamento.buscarOrcamento).not.toHaveBeenCalled();
  });

  it("id fora do formato UUID: 400", async () => {
    const r = await importar("nao-e-um-uuid", { numero: 123 });
    expect(r.status).toBe(400);
  });

  it("orcamento inexistente no Athos: 404 com o corpo { statusCode, codigo, mensagem }", async () => {
    athosOrcamento.buscarOrcamento.mockRejectedValue(
      new OrcamentoAthosError("ORCAMENTO_INEXISTENTE", "Orcamento 123 nao existe no Athos.", 404),
    );
    const id = await semearRascunho();
    const r = await importar(id, { numero: 123 });
    expect(r.status).toBe(404);
    expect(r.json.codigo).toBe("ORCAMENTO_INEXISTENTE");
  });
});
