/**
 * Servicos de ultimo preco, casamento de NF-e e sugestao de fornecedores (Fase 61, plano 61-12). Prisma em memoria;
 * o AthosComprasService e um stub que expoe SOMENTE metodos de leitura (uma escrita lancaria TypeError) e o
 * NfeItensService e um stub. Nenhum teste acessa banco real, Athos, Chatwoot, SMTP ou SEFAZ.
 */
import { Logger } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { AthosComprasService } from "../integrations/athos/athos-compras.service";
import type {
  FornecedorVendeuAthos,
  PrecoVendaAthos,
  UltimaCompraAthos,
} from "../integrations/athos/athos-compras.service";
import { OrcamentoAthosError } from "../integrations/athos/athos-orcamento.service";
import { NfeItensService } from "../integrations/nfse/nfe-itens.service";
import { criarPrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import type { PrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import { CotacaoCasamentoService } from "./cotacao-casamento.service";
import { CotacaoPrecosService } from "./cotacao-precos.service";
import { CotacaoSugestaoService } from "./cotacao-sugestao.service";
import { CotacaoError } from "./cotacoes.errors";

beforeAll(() => {
  Logger.overrideLogger(false);
});

const GTIN = "7891234567895";
const GTIN_B = "7890000000016";
const CNPJ_A = "11222333000181";
const CNPJ_A_FORMATADO = "11.222.333/0001-81";
const CNPJ_B = "45997418000153";
const UUID_INEXISTENTE = "6f0f3a52-5c6e-4f43-8d3a-0f7a2f5b9c11";

function compraAthos(extra: Partial<UltimaCompraAthos> = {}): UltimaCompraAthos {
  return {
    idproduto: 10,
    valorUnitario: "12.0000",
    unidade: "UN",
    idfornecedor: 5,
    fornecedorNome: "DISTRIBUIDORA ALFA LTDA",
    fornecedorDocumento: CNPJ_A_FORMATADO,
    dataEmissao: "2026-11-10",
    identrada: 900,
    chaveAcesso: null,
    custoCadastrado: "8.5000",
    ...extra,
  };
}

interface AthosStub {
  ultimasCompras: jest.Mock;
  precosVenda: jest.Mock;
  fornecedoresQueVenderam: jest.Mock;
  produtosPorGtin: jest.Mock;
  referenciasDoFornecedor: jest.Mock;
}

function criarAthosStub(): AthosStub {
  // Somente leitura: qualquer outro metodo nao existe e lancaria TypeError.
  return {
    ultimasCompras: jest.fn(async (_ids: number[]) => new Map<number, UltimaCompraAthos>()),
    precosVenda: jest.fn(async (_ids: number[]) => new Map<number, PrecoVendaAthos>()),
    fornecedoresQueVenderam: jest.fn(async (_ids: number[]) => [] as FornecedorVendeuAthos[]),
    produtosPorGtin: jest.fn(async (_g: string[]) => new Map<string, number[]>()),
    referenciasDoFornecedor: jest.fn(async (_d: string, _c: string[]) => new Map<string, number[]>()),
  };
}

const COBERTURA = { totalNfe: 3, completas: 3, comItens: 2, semItens: 1 };

interface Cenario {
  prisma: PrismaCotacaoFake;
  athos: AthosStub;
  nfeItens: { cobertura: jest.Mock; sincronizarPendentes: jest.Mock };
  precos: CotacaoPrecosService;
  casamento: CotacaoCasamentoService;
  sugestao: CotacaoSugestaoService;
}

function montar(): Cenario {
  const prisma = criarPrismaCotacaoFake();
  const athos = criarAthosStub();
  const nfeItens = {
    cobertura: jest.fn(async () => ({ ...COBERTURA })),
    sincronizarPendentes: jest.fn(),
  };
  const p = prisma as unknown as PrismaService;
  const a = athos as unknown as AthosComprasService;
  return {
    prisma,
    athos,
    nfeItens,
    precos: new CotacaoPrecosService(p, a, nfeItens as unknown as NfeItensService),
    casamento: new CotacaoCasamentoService(p, a, nfeItens as unknown as NfeItensService),
    sugestao: new CotacaoSugestaoService(p, a),
  };
}

async function semearCotacao(prisma: PrismaCotacaoFake, numero = 1): Promise<string> {
  const c = await prisma.cotacao.create({ data: { numeroCotacao: numero, status: "ABERTA" } });
  return c.id as string;
}

let seqItem = 0;
async function semearItem(
  prisma: PrismaCotacaoFake,
  cotacaoId: string,
  extra: { nome?: string; unidade?: string | null; idprodutoAthos?: number | null; codigoBarra?: string | null } = {},
): Promise<{ id: string; codigo: string }> {
  seqItem += 1;
  const codigo = `I${String(seqItem).padStart(2, "0")}`;
  const i = await prisma.cotacaoItem.create({
    data: { cotacaoId, codigo, sequencia: seqItem, nome: "Papel Sulfite A4", quantidade: "1.000", unidade: "UN", ...extra },
  });
  return { id: i.id as string, codigo };
}

let seqNota = 0;
async function semearNota(
  prisma: PrismaCotacaoFake,
  extra: {
    emitenteDocumento?: string | null;
    emitenteNome?: string | null;
    dataEmissao?: Date;
    origem?: string;
    xmlCompleto?: boolean;
    canceladaEm?: Date | null;
    numero?: string;
  } = {},
): Promise<number> {
  seqNota += 1;
  const n = await prisma.notaEntrada.create({
    data: {
      tipo: "nfe",
      origem: "sefaz",
      xmlCompleto: true,
      chaveAcesso: `CH${String(seqNota).padStart(42, "0")}`,
      numero: String(1000 + seqNota),
      emitenteDocumento: CNPJ_A,
      emitenteNome: "DISTRIBUIDORA ALFA LTDA",
      dataEmissao: new Date("2026-11-10T15:00:00Z"),
      ...extra,
    },
  });
  return n.id as number;
}

let seqLinha = 0;
async function semearLinha(
  prisma: PrismaCotacaoFake,
  notaId: number,
  extra: {
    cProd?: string;
    xProd?: string;
    gtin?: string | null;
    vUnCom?: string;
    uCom?: string | null;
    idprodutoAthos?: number | null;
    casamento?: string | null;
  } = {},
): Promise<string> {
  seqLinha += 1;
  const l = await prisma.notaEntradaItem.create({
    data: {
      notaEntradaId: notaId,
      nItem: seqLinha,
      cProd: "ABC-1",
      xProd: "PAPEL SULFITE A4 75G",
      qCom: "10.0000",
      vUnCom: "11.0000000000",
      vProd: "110.00",
      uCom: "UN",
      ...extra,
    },
  });
  return l.id as string;
}

async function erroDe(promessa: Promise<unknown>): Promise<CotacaoError> {
  try {
    await promessa;
  } catch (e) {
    return e as CotacaoError;
  }
  throw new Error("esperava um erro");
}

function linhaPorId(prisma: PrismaCotacaoFake, id: string): Record<string, any> {
  return prisma._tabelas.notaEntradaItem.find((l) => l.id === id) as Record<string, any>;
}

// ---------------------------------------------------------------------------

describe("CotacaoPrecosService.ultimosPrecos", () => {
  it("so Athos: ultimo preco, fornecedor, custo cadastrado em rotulo separado e preco de venda", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    const item = await semearItem(c.prisma, cot, { idprodutoAthos: 10 });
    c.athos.ultimasCompras.mockResolvedValue(new Map([[10, compraAthos()]]));
    c.athos.precosVenda.mockResolvedValue(new Map([[10, { preco: "19.9000", emPromocao: true }]]));

    const r = await c.precos.ultimosPrecos(cot);
    expect(r.itens).toHaveLength(1);
    expect(r.itens[0]).toMatchObject({
      itemId: item.id,
      itemCodigo: item.codigo,
      idprodutoAthos: 10,
      semReferencia: false,
      custoCadastrado: "8.5000",
      precoVenda: "19.9000",
      precoVendaEmPromocao: true,
    });
    expect(r.itens[0].ultimo).toMatchObject({
      fonte: "athos",
      preco: "12.0000",
      unidade: "UN",
      dia: "2026-11-10",
      fornecedorNome: "DISTRIBUIDORA ALFA LTDA",
    });
    expect(r.itens[0].nfe).toBeNull();
    // o custo de cadastro nunca vira ultimo preco
    expect(r.itens[0].ultimo?.preco).not.toBe("8.5000");
    expect(r.cobertura.athosIndisponivel).toBe(false);
  });

  it("empate no dia: a NF-e vence e o Athos continua visivel (D-21)", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    await semearItem(c.prisma, cot, { idprodutoAthos: 10 });
    c.athos.ultimasCompras.mockResolvedValue(new Map([[10, compraAthos({ dataEmissao: "2026-11-10", valorUnitario: "12.0000" })]]));
    const nota = await semearNota(c.prisma, { dataEmissao: new Date("2026-11-10T20:00:00Z"), numero: "777" });
    await semearLinha(c.prisma, nota, { idprodutoAthos: 10, casamento: "ean", vUnCom: "11.5000000000" });

    const r = await c.precos.ultimosPrecos(cot);
    expect(r.itens[0].ultimo).toMatchObject({ fonte: "nfe", preco: "11.5000000000", numeroNota: "777", dia: "2026-11-10" });
    expect(r.itens[0].athos).toMatchObject({ preco: "12.0000" });
    expect(r.itens[0].nfe).toMatchObject({ preco: "11.5000000000" });
  });

  it("o dia usa America/Sao_Paulo: 01:00Z de 11/11 ainda e 10/11 e empata com o Athos", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    await semearItem(c.prisma, cot, { idprodutoAthos: 10 });
    c.athos.ultimasCompras.mockResolvedValue(new Map([[10, compraAthos({ dataEmissao: "2026-11-10" })]]));
    const nota = await semearNota(c.prisma, { dataEmissao: new Date("2026-11-11T01:00:00Z") });
    await semearLinha(c.prisma, nota, { idprodutoAthos: 10, vUnCom: "9.0000000000" });
    const r = await c.precos.ultimosPrecos(cot);
    expect(r.itens[0].nfe?.dia).toBe("2026-11-10");
    expect(r.itens[0].ultimo?.fonte).toBe("nfe");
  });

  it("Athos mais recente que a NF-e vence", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    await semearItem(c.prisma, cot, { idprodutoAthos: 10 });
    c.athos.ultimasCompras.mockResolvedValue(new Map([[10, compraAthos({ dataEmissao: "2026-11-20" })]]));
    const nota = await semearNota(c.prisma, { dataEmissao: new Date("2026-11-10T15:00:00Z") });
    await semearLinha(c.prisma, nota, { idprodutoAthos: 10 });
    const r = await c.precos.ultimosPrecos(cot);
    expect(r.itens[0].ultimo?.fonte).toBe("athos");
  });

  it("NF-e mais recente que o Athos vence", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    await semearItem(c.prisma, cot, { idprodutoAthos: 10 });
    c.athos.ultimasCompras.mockResolvedValue(new Map([[10, compraAthos({ dataEmissao: "2026-10-01" })]]));
    const nota = await semearNota(c.prisma);
    await semearLinha(c.prisma, nota, { idprodutoAthos: 10 });
    const r = await c.precos.ultimosPrecos(cot);
    expect(r.itens[0].ultimo?.fonte).toBe("nfe");
  });

  it("com varias linhas de NF-e usa a de dia mais recente", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    await semearItem(c.prisma, cot, { idprodutoAthos: 10 });
    const antiga = await semearNota(c.prisma, { dataEmissao: new Date("2026-09-01T15:00:00Z") });
    const recente = await semearNota(c.prisma, { dataEmissao: new Date("2026-11-01T15:00:00Z") });
    await semearLinha(c.prisma, antiga, { idprodutoAthos: 10, vUnCom: "7.0000000000" });
    await semearLinha(c.prisma, recente, { idprodutoAthos: 10, vUnCom: "8.2500000000" });
    const r = await c.precos.ultimosPrecos(cot);
    expect(r.itens[0].ultimo).toMatchObject({ preco: "8.2500000000", dia: "2026-11-01" });
  });

  it("item avulso com codigo de barras usa a NF-e pelo GTIN, sem consultar o Athos", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    await semearItem(c.prisma, cot, { idprodutoAthos: null, codigoBarra: GTIN });
    const nota = await semearNota(c.prisma);
    await semearLinha(c.prisma, nota, { gtin: GTIN, vUnCom: "5.1234567890" });
    const r = await c.precos.ultimosPrecos(cot);
    expect(r.itens[0].ultimo).toMatchObject({ fonte: "nfe", preco: "5.1234567890" });
    expect(r.itens[0].semReferencia).toBe(false);
    expect(c.athos.ultimasCompras).not.toHaveBeenCalled();
  });

  it("linha confirmada para outro produto nao vale, mesmo com o GTIN igual", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    await semearItem(c.prisma, cot, { idprodutoAthos: 10, codigoBarra: GTIN });
    const nota = await semearNota(c.prisma);
    await semearLinha(c.prisma, nota, { gtin: GTIN, idprodutoAthos: 99, casamento: "memoria" });
    const r = await c.precos.ultimosPrecos(cot);
    expect(r.itens[0].nfe).toBeNull();
    expect(r.itens[0].semReferencia).toBe(true);
  });

  it("item sem fonte: semReferencia true e nenhum ultimo", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    await semearItem(c.prisma, cot, { idprodutoAthos: null, codigoBarra: null });
    const r = await c.precos.ultimosPrecos(cot);
    expect(r.itens[0]).toMatchObject({ ultimo: null, athos: null, nfe: null, semReferencia: true, custoCadastrado: null });
    expect(c.athos.ultimasCompras).not.toHaveBeenCalled();
  });

  it("ignora NF-e de homologacao, cancelada e sem XML completo", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    await semearItem(c.prisma, cot, { idprodutoAthos: 10 });
    const hom = await semearNota(c.prisma, { origem: "sefaz-hom" });
    const cancelada = await semearNota(c.prisma, { canceladaEm: new Date() });
    const resumo = await semearNota(c.prisma, { xmlCompleto: false });
    for (const n of [hom, cancelada, resumo]) await semearLinha(c.prisma, n, { idprodutoAthos: 10 });
    const r = await c.precos.ultimosPrecos(cot);
    expect(r.itens[0].nfe).toBeNull();
    expect(r.itens[0].semReferencia).toBe(true);
  });

  it("alerta so para preco estritamente maior (igual nao alerta) em PENDENTE e ACEITA, nunca em DESCARTADA", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    const item = await semearItem(c.prisma, cot, { idprodutoAthos: 10, unidade: "UN" });
    c.athos.ultimasCompras.mockResolvedValue(new Map([[10, compraAthos({ valorUnitario: "12.0000", unidade: "UN" })]]));
    const forn = async (codigo: string) =>
      (await c.prisma.cotacaoFornecedor.create({ data: { cotacaoId: cot, codigo, nome: `Forn ${codigo}` } })).id as string;
    const f1 = await forn("F01");
    const f2 = await forn("F02");
    const f3 = await forn("F03");
    const f4 = await forn("F04");
    await c.prisma.cotacaoResposta.create({ data: { cotacaoItemId: item.id, cotacaoFornecedorId: f1, precoUnitario: "12.5000", origem: "MANUAL", situacao: "PENDENTE" } });
    await c.prisma.cotacaoResposta.create({ data: { cotacaoItemId: item.id, cotacaoFornecedorId: f2, precoUnitario: "12.0000", origem: "MANUAL", situacao: "PENDENTE" } });
    await c.prisma.cotacaoResposta.create({ data: { cotacaoItemId: item.id, cotacaoFornecedorId: f3, precoUnitario: "13.0000", origem: "MANUAL", situacao: "ACEITA" } });
    await c.prisma.cotacaoResposta.create({ data: { cotacaoItemId: item.id, cotacaoFornecedorId: f4, precoUnitario: "99.0000", origem: "MANUAL", situacao: "DESCARTADA" } });

    const r = await c.precos.ultimosPrecos(cot);
    expect(r.alertas.map((a) => a.fornecedorCodigo).sort()).toEqual(["F01", "F03"]);
    const a1 = r.alertas.find((a) => a.fornecedorCodigo === "F01")!;
    expect(a1).toMatchObject({
      itemCodigo: item.codigo,
      situacao: "PENDENTE",
      precoCotado: "12.5000",
      unidade: "UN",
      ultimoPreco: "12.0000",
      ultimaUnidade: "UN",
      ultimaFonte: "athos",
      ultimaData: "2026-11-10",
      diferencaPercentual: "4.2",
    });
    expect(a1.respostaId).toEqual(expect.any(String));
  });

  it("um preco uma unidade na 4a casa acima ja alerta (sem tolerancia)", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    const item = await semearItem(c.prisma, cot, { idprodutoAthos: 10 });
    c.athos.ultimasCompras.mockResolvedValue(new Map([[10, compraAthos({ valorUnitario: "12.0000" })]]));
    const f = (await c.prisma.cotacaoFornecedor.create({ data: { cotacaoId: cot, codigo: "F01", nome: "X" } })).id as string;
    await c.prisma.cotacaoResposta.create({ data: { cotacaoItemId: item.id, cotacaoFornecedorId: f, precoUnitario: "12.0001", origem: "MANUAL" } });
    const r = await c.precos.ultimosPrecos(cot);
    expect(r.alertas).toHaveLength(1);
  });

  it("unidade diferente mostra o ultimo preco sem alerta", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    const item = await semearItem(c.prisma, cot, { idprodutoAthos: 10, unidade: "CX" });
    c.athos.ultimasCompras.mockResolvedValue(new Map([[10, compraAthos({ valorUnitario: "12.0000", unidade: "UN" })]]));
    const f = (await c.prisma.cotacaoFornecedor.create({ data: { cotacaoId: cot, codigo: "F01", nome: "X" } })).id as string;
    await c.prisma.cotacaoResposta.create({ data: { cotacaoItemId: item.id, cotacaoFornecedorId: f, precoUnitario: "500.0000", origem: "MANUAL" } });
    const r = await c.precos.ultimosPrecos(cot);
    expect(r.alertas).toEqual([]);
    expect(r.itens[0].ultimo).toMatchObject({ preco: "12.0000", unidade: "UN" });
  });

  it("unidade ausente no ultimo preco: sem alerta", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    const item = await semearItem(c.prisma, cot, { idprodutoAthos: 10, unidade: "UN" });
    c.athos.ultimasCompras.mockResolvedValue(new Map([[10, compraAthos({ unidade: null })]]));
    const f = (await c.prisma.cotacaoFornecedor.create({ data: { cotacaoId: cot, codigo: "F01", nome: "X" } })).id as string;
    await c.prisma.cotacaoResposta.create({ data: { cotacaoItemId: item.id, cotacaoFornecedorId: f, precoUnitario: "500.0000", origem: "MANUAL" } });
    expect((await c.precos.ultimosPrecos(cot)).alertas).toEqual([]);
  });

  it("modo Box: sem NF-e na base responde somenteAthos true", async () => {
    const c = montar();
    c.nfeItens.cobertura.mockResolvedValue({ totalNfe: 0, completas: 0, comItens: 0, semItens: 0 });
    const cot = await semearCotacao(c.prisma);
    await semearItem(c.prisma, cot, { idprodutoAthos: 10 });
    c.athos.ultimasCompras.mockResolvedValue(new Map([[10, compraAthos()]]));
    const r = await c.precos.ultimosPrecos(cot);
    expect(r.cobertura).toMatchObject({ somenteAthos: true, athosIndisponivel: false });
    expect(r.itens[0].ultimo?.fonte).toBe("athos");
  });

  it("com NF-e na base somenteAthos e false", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    await semearItem(c.prisma, cot, { idprodutoAthos: 10 });
    const r = await c.precos.ultimosPrecos(cot);
    expect(r.cobertura.somenteAthos).toBe(false);
    expect(r.cobertura.nfe).toEqual(COBERTURA);
  });

  it("Athos fora do ar: a NF-e e os alertas dela ainda respondem com athosIndisponivel", async () => {
    const c = montar();
    c.athos.ultimasCompras.mockRejectedValue(new OrcamentoAthosError("ATHOS_INDISPONIVEL", "fora", 503));
    c.athos.precosVenda.mockRejectedValue(new OrcamentoAthosError("ATHOS_INDISPONIVEL", "fora", 503));
    const cot = await semearCotacao(c.prisma);
    const item = await semearItem(c.prisma, cot, { idprodutoAthos: 10 });
    const nota = await semearNota(c.prisma);
    await semearLinha(c.prisma, nota, { idprodutoAthos: 10, vUnCom: "10.0000000000", uCom: "UN" });
    const f = (await c.prisma.cotacaoFornecedor.create({ data: { cotacaoId: cot, codigo: "F01", nome: "X" } })).id as string;
    await c.prisma.cotacaoResposta.create({ data: { cotacaoItemId: item.id, cotacaoFornecedorId: f, precoUnitario: "11.0000", origem: "MANUAL" } });

    const r = await c.precos.ultimosPrecos(cot);
    expect(r.cobertura.athosIndisponivel).toBe(true);
    expect(r.itens[0].ultimo).toMatchObject({ fonte: "nfe", preco: "10.0000000000" });
    expect(r.itens[0].precoVenda).toBeNull();
    expect(r.alertas).toHaveLength(1);
    expect(r.alertas[0]).toMatchObject({ ultimaFonte: "nfe", diferencaPercentual: "10.0" });
  });

  it("um erro que nao e do Athos propaga", async () => {
    const c = montar();
    c.athos.ultimasCompras.mockRejectedValue(new Error("bug"));
    const cot = await semearCotacao(c.prisma);
    await semearItem(c.prisma, cot, { idprodutoAthos: 10 });
    await expect(c.precos.ultimosPrecos(cot)).rejects.toThrow("bug");
  });

  it("cotacao desconhecida: 404 COTACAO_NAO_ENCONTRADA", async () => {
    const c = montar();
    const e = await erroDe(c.precos.ultimosPrecos(UUID_INEXISTENTE));
    expect(e.getStatus()).toBe(404);
    expect(e.codigo).toBe("COTACAO_NAO_ENCONTRADA");
  });
});

// ---------------------------------------------------------------------------

describe("CotacaoCasamentoService.casarPendentes", () => {
  it("GTIN com exatamente um produto: casa por ean", async () => {
    const c = montar();
    const nota = await semearNota(c.prisma);
    const id = await semearLinha(c.prisma, nota, { gtin: GTIN });
    c.athos.produtosPorGtin.mockResolvedValue(new Map([[GTIN, [42]]]));
    const r = await c.casamento.casarPendentes();
    expect(r).toMatchObject({ avaliadas: 1, porEan: 1, semCasamento: 0, athosIndisponivel: false });
    expect(linhaPorId(c.prisma, id)).toMatchObject({ idprodutoAthos: 42, casamento: "ean" });
    expect(c.athos.produtosPorGtin).toHaveBeenCalledTimes(1);
  });

  it("GTIN ambiguo nunca casa, nem pela memoria", async () => {
    const c = montar();
    const nota = await semearNota(c.prisma);
    const id = await semearLinha(c.prisma, nota, { gtin: GTIN, cProd: "K1" });
    await c.prisma.produtoFornecedorReferencia.create({ data: { documento: CNPJ_A, codigoFornecedor: "K1", idprodutoAthos: 5 } });
    c.athos.produtosPorGtin.mockResolvedValue(new Map([[GTIN, [42, 43]]]));
    const r = await c.casamento.casarPendentes();
    expect(r).toMatchObject({ ambiguas: 1, porEan: 0, porMemoria: 0 });
    expect(linhaPorId(c.prisma, id)).toMatchObject({ idprodutoAthos: null, casamento: "ambiguo" });
  });

  it("a memoria deste sistema casa e vence a referencia do Athos", async () => {
    const c = montar();
    const nota = await semearNota(c.prisma);
    const id = await semearLinha(c.prisma, nota, { gtin: null, cProd: "K1" });
    await c.prisma.produtoFornecedorReferencia.create({ data: { documento: CNPJ_A, codigoFornecedor: "K1", idprodutoAthos: 5 } });
    c.athos.referenciasDoFornecedor.mockResolvedValue(new Map([["K1", [77]]]));
    const r = await c.casamento.casarPendentes();
    expect(r.porMemoria).toBe(1);
    expect(linhaPorId(c.prisma, id)).toMatchObject({ idprodutoAthos: 5, casamento: "memoria" });
  });

  it("referencia do Athos com um unico produto casa por referencia", async () => {
    const c = montar();
    const nota = await semearNota(c.prisma);
    const id = await semearLinha(c.prisma, nota, { cProd: "K9" });
    c.athos.referenciasDoFornecedor.mockResolvedValue(new Map([["K9", [77]]]));
    const r = await c.casamento.casarPendentes();
    expect(r.porReferencia).toBe(1);
    expect(linhaPorId(c.prisma, id)).toMatchObject({ idprodutoAthos: 77, casamento: "referencia" });
    expect(c.athos.referenciasDoFornecedor).toHaveBeenCalledWith(CNPJ_A, ["K9"]);
  });

  it("referencia com dois produtos fica ambigua e sem produto", async () => {
    const c = montar();
    const nota = await semearNota(c.prisma);
    const id = await semearLinha(c.prisma, nota, { cProd: "K9" });
    c.athos.referenciasDoFornecedor.mockResolvedValue(new Map([["K9", [77, 78]]]));
    const r = await c.casamento.casarPendentes();
    expect(r.ambiguas).toBe(1);
    expect(linhaPorId(c.prisma, id)).toMatchObject({ idprodutoAthos: null, casamento: "ambiguo" });
  });

  it("nunca casa pelo nome: descricao igual ao nome do item, sem GTIN nem codigo, fica sem casamento", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    await semearItem(c.prisma, cot, { nome: "PAPEL SULFITE A4 75G", idprodutoAthos: 10 });
    const nota = await semearNota(c.prisma);
    const id = await semearLinha(c.prisma, nota, { xProd: "PAPEL SULFITE A4 75G", gtin: null });
    const r = await c.casamento.casarPendentes();
    expect(r).toMatchObject({ semCasamento: 1, porEan: 0, porMemoria: 0, porReferencia: 0 });
    expect(linhaPorId(c.prisma, id)).toMatchObject({ idprodutoAthos: null, casamento: "nenhum" });
  });

  it("linha sem casamento nao e reavaliada, a menos que reprocessar seja pedido", async () => {
    const c = montar();
    const nota = await semearNota(c.prisma);
    const id = await semearLinha(c.prisma, nota, { gtin: GTIN });
    expect((await c.casamento.casarPendentes()).semCasamento).toBe(1);
    c.athos.produtosPorGtin.mockResolvedValue(new Map([[GTIN, [42]]]));
    expect((await c.casamento.casarPendentes()).avaliadas).toBe(0);
    const r = await c.casamento.casarPendentes({ reprocessar: true });
    expect(r.porEan).toBe(1);
    expect(linhaPorId(c.prisma, id)).toMatchObject({ idprodutoAthos: 42, casamento: "ean" });
  });

  it("linhas ja casadas e notas de homologacao nao sao tocadas", async () => {
    const c = montar();
    const nota = await semearNota(c.prisma);
    const hom = await semearNota(c.prisma, { origem: "sefaz-hom" });
    const casada = await semearLinha(c.prisma, nota, { gtin: GTIN, idprodutoAthos: 1, casamento: "memoria" });
    const emHom = await semearLinha(c.prisma, hom, { gtin: GTIN });
    c.athos.produtosPorGtin.mockResolvedValue(new Map([[GTIN, [42]]]));
    const r = await c.casamento.casarPendentes();
    expect(r.avaliadas).toBe(0);
    expect(linhaPorId(c.prisma, casada)).toMatchObject({ idprodutoAthos: 1, casamento: "memoria" });
    expect(linhaPorId(c.prisma, emHom)).toMatchObject({ idprodutoAthos: null, casamento: null });
  });

  it("Athos fora do ar: so a memoria casa e as demais linhas continuam pendentes", async () => {
    const c = montar();
    const nota = await semearNota(c.prisma);
    const comMemoria = await semearLinha(c.prisma, nota, { cProd: "K1" });
    const semMemoria = await semearLinha(c.prisma, nota, { cProd: "K2", gtin: GTIN });
    await c.prisma.produtoFornecedorReferencia.create({ data: { documento: CNPJ_A, codigoFornecedor: "K1", idprodutoAthos: 5 } });
    c.athos.produtosPorGtin.mockRejectedValue(new OrcamentoAthosError("ATHOS_INDISPONIVEL", "fora", 503));
    const r = await c.casamento.casarPendentes();
    expect(r.athosIndisponivel).toBe(true);
    expect(r.porMemoria).toBe(1);
    expect(linhaPorId(c.prisma, comMemoria)).toMatchObject({ idprodutoAthos: 5, casamento: "memoria" });
    expect(linhaPorId(c.prisma, semMemoria)).toMatchObject({ idprodutoAthos: null, casamento: null });
  });

  it("no maximo 40 fornecedores por rodada; a linha do 41o fica pendente em vez de virar nenhum", async () => {
    const c = montar();
    for (let i = 0; i < 41; i += 1) {
      const doc = `${String(i + 1).padStart(12, "0")}00`;
      const nota = await semearNota(c.prisma, { emitenteDocumento: doc });
      await semearLinha(c.prisma, nota, { cProd: "X" });
    }
    const r = await c.casamento.casarPendentes();
    expect(c.athos.referenciasDoFornecedor).toHaveBeenCalledTimes(40);
    expect(r.avaliadas).toBe(41);
    expect(r.semCasamento).toBe(40);
    const pendentes = c.prisma._tabelas.notaEntradaItem.filter((l) => l.casamento === null);
    expect(pendentes).toHaveLength(1);
  });

  it("o limite de linhas por rodada vale (1 a 500)", async () => {
    const c = montar();
    const nota = await semearNota(c.prisma);
    for (let i = 0; i < 5; i += 1) await semearLinha(c.prisma, nota, { cProd: `Z${i}` });
    const r = await c.casamento.casarPendentes({ limite: 2 });
    expect(r.avaliadas).toBe(2);
    const zero = await c.casamento.casarPendentes({ limite: 0 });
    expect(zero.avaliadas).toBe(1);
  });

  it("sem linhas pendentes nao consulta o Athos", async () => {
    const c = montar();
    const r = await c.casamento.casarPendentes();
    expect(r).toEqual({ avaliadas: 0, porEan: 0, porMemoria: 0, porReferencia: 0, ambiguas: 0, semCasamento: 0, athosIndisponivel: false });
    expect(c.athos.produtosPorGtin).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------

describe("CotacaoCasamentoService.candidatos e vincular", () => {
  async function cenarioCandidatos() {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    const item = await semearItem(c.prisma, cot, { nome: "Papel Sulfite A4 75g", idprodutoAthos: 10 });
    return { c, cot, item };
  }

  it("lista linhas sem produto cuja descricao tem todas as palavras, mais recentes primeiro, sem a chave de acesso", async () => {
    const { c, cot, item } = await cenarioCandidatos();
    const velha = await semearNota(c.prisma, { dataEmissao: new Date("2026-08-01T15:00:00Z") });
    const nova = await semearNota(c.prisma, { dataEmissao: new Date("2026-11-01T15:00:00Z") });
    const idVelha = await semearLinha(c.prisma, velha, { xProd: "RESMA PAPEL SULFITE A4 75G 500FL" });
    const idNova = await semearLinha(c.prisma, nova, { xProd: "papel sulfite a4 75g report" });
    await semearLinha(c.prisma, nova, { xProd: "CANETA AZUL" });
    await semearLinha(c.prisma, nova, { xProd: "PAPEL SULFITE A4 75G", idprodutoAthos: 3, casamento: "ean" });

    const r = await c.casamento.candidatos(cot, item.id);
    expect(r.palavras).toEqual(["papel", "sulfite", "75g"]);
    expect(r.candidatos.map((x) => x.notaEntradaItemId)).toEqual([idNova, idVelha]);
    expect(r.candidatos[0]).toMatchObject({
      emitenteNome: "DISTRIBUIDORA ALFA LTDA",
      emitenteDocumento: CNPJ_A,
      cProd: "ABC-1",
      uCom: "UN",
      dataEmissao: "2026-11-01",
    });
    expect(JSON.stringify(r)).not.toMatch(/CH0{3}/);
  });

  it("limita a 20 candidatos e ignora homologacao e notas canceladas", async () => {
    const { c, cot, item } = await cenarioCandidatos();
    const nota = await semearNota(c.prisma);
    for (let i = 0; i < 25; i += 1) await semearLinha(c.prisma, nota, { xProd: `PAPEL SULFITE A4 75G LOTE ${i}` });
    const hom = await semearNota(c.prisma, { origem: "sefaz-hom" });
    const canc = await semearNota(c.prisma, { canceladaEm: new Date() });
    await semearLinha(c.prisma, hom, { xProd: "PAPEL SULFITE A4 75G HOM" });
    await semearLinha(c.prisma, canc, { xProd: "PAPEL SULFITE A4 75G CANC" });
    const r = await c.casamento.candidatos(cot, item.id);
    expect(r.candidatos).toHaveLength(20);
    expect(r.candidatos.every((x) => !/HOM|CANC/.test(x.xProd))).toBe(true);
  });

  it("item sem produto do Athos: 422 VALOR_INVALIDO pedindo a associacao", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    const avulso = await semearItem(c.prisma, cot, { idprodutoAthos: null });
    const e = await erroDe(c.casamento.candidatos(cot, avulso.id));
    expect(e.getStatus()).toBe(422);
    expect(e.codigo).toBe("VALOR_INVALIDO");
    expect(e.message).toBeDefined();
    const e2 = await erroDe(c.casamento.vincular(cot, avulso.id, UUID_INEXISTENTE));
    expect(e2.getStatus()).toBe(422);
  });

  it("item de outra cotacao e 404 ITEM_NAO_ENCONTRADO; cotacao desconhecida e 404", async () => {
    const c = montar();
    const cotA = await semearCotacao(c.prisma, 1);
    const cotB = await semearCotacao(c.prisma, 2);
    const itemB = await semearItem(c.prisma, cotB, { idprodutoAthos: 10 });
    const e = await erroDe(c.casamento.candidatos(cotA, itemB.id));
    expect(e.getStatus()).toBe(404);
    expect(e.codigo).toBe("ITEM_NAO_ENCONTRADO");
    const e2 = await erroDe(c.casamento.vincular(cotA, itemB.id, UUID_INEXISTENTE));
    expect(e2.codigo).toBe("ITEM_NAO_ENCONTRADO");
    const e3 = await erroDe(c.casamento.candidatos(UUID_INEXISTENTE, itemB.id));
    expect(e3.codigo).toBe("COTACAO_NAO_ENCONTRADA");
  });

  it("vincular grava a memoria e aplica a todas as linhas sem produto do mesmo fornecedor e codigo", async () => {
    const { c, cot, item } = await cenarioCandidatos();
    const n1 = await semearNota(c.prisma, { emitenteDocumento: CNPJ_A });
    const n2 = await semearNota(c.prisma, { emitenteDocumento: CNPJ_A_FORMATADO });
    const outro = await semearNota(c.prisma, { emitenteDocumento: CNPJ_B });
    const l1 = await semearLinha(c.prisma, n1, { cProd: "K1" });
    const l2 = await semearLinha(c.prisma, n2, { cProd: "K1", casamento: "nenhum" });
    const l3 = await semearLinha(c.prisma, n1, { cProd: "K1", idprodutoAthos: 99, casamento: "ean" });
    const l4 = await semearLinha(c.prisma, n1, { cProd: "K2" });
    const l5 = await semearLinha(c.prisma, outro, { cProd: "K1" });

    const r = await c.casamento.vincular(cot, item.id, l1);
    expect(r).toEqual({ aplicadas: 2 });
    expect(linhaPorId(c.prisma, l1)).toMatchObject({ idprodutoAthos: 10, casamento: "memoria" });
    expect(linhaPorId(c.prisma, l2)).toMatchObject({ idprodutoAthos: 10, casamento: "memoria" });
    expect(linhaPorId(c.prisma, l3)).toMatchObject({ idprodutoAthos: 99, casamento: "ean" });
    expect(linhaPorId(c.prisma, l4)).toMatchObject({ idprodutoAthos: null });
    expect(linhaPorId(c.prisma, l5)).toMatchObject({ idprodutoAthos: null });
    expect(c.prisma._tabelas.produtoFornecedorReferencia).toHaveLength(1);
    expect(c.prisma._tabelas.produtoFornecedorReferencia[0]).toMatchObject({
      documento: CNPJ_A,
      codigoFornecedor: "K1",
      idprodutoAthos: 10,
    });
  });

  it("confirmar de novo reaproveita a memoria (upsert) e nao duplica", async () => {
    const { c, cot, item } = await cenarioCandidatos();
    const nota = await semearNota(c.prisma);
    const l1 = await semearLinha(c.prisma, nota, { cProd: "K1" });
    await c.casamento.vincular(cot, item.id, l1);
    const outroItem = await semearItem(c.prisma, cot, { nome: "Outro", idprodutoAthos: 11 });
    await c.casamento.vincular(cot, outroItem.id, l1);
    expect(c.prisma._tabelas.produtoFornecedorReferencia).toHaveLength(1);
    expect(c.prisma._tabelas.produtoFornecedorReferencia[0]).toMatchObject({ idprodutoAthos: 11 });
  });

  it("a memoria confirmada passa a casar linhas novas na proxima rodada", async () => {
    const { c, cot, item } = await cenarioCandidatos();
    const nota = await semearNota(c.prisma);
    const l1 = await semearLinha(c.prisma, nota, { cProd: "K1" });
    await c.casamento.vincular(cot, item.id, l1);
    const nova = await semearNota(c.prisma);
    const l2 = await semearLinha(c.prisma, nova, { cProd: "K1" });
    const r = await c.casamento.casarPendentes();
    expect(r.porMemoria).toBe(1);
    expect(linhaPorId(c.prisma, l2)).toMatchObject({ idprodutoAthos: 10, casamento: "memoria" });
  });

  it("linha inexistente ou de homologacao: 404; emitente sem documento valido: 422", async () => {
    const { c, cot, item } = await cenarioCandidatos();
    const e = await erroDe(c.casamento.vincular(cot, item.id, UUID_INEXISTENTE));
    expect(e.getStatus()).toBe(404);
    const hom = await semearNota(c.prisma, { origem: "sefaz-hom" });
    const lh = await semearLinha(c.prisma, hom, {});
    expect((await erroDe(c.casamento.vincular(cot, item.id, lh))).getStatus()).toBe(404);
    const semDoc = await semearNota(c.prisma, { emitenteDocumento: null });
    const ls = await semearLinha(c.prisma, semDoc, {});
    const e2 = await erroDe(c.casamento.vincular(cot, item.id, ls));
    expect(e2.getStatus()).toBe(422);
    expect(c.prisma._tabelas.produtoFornecedorReferencia).toHaveLength(0);
  });

  it("o stub do Athos nao tem metodo de escrita e nenhum metodo de leitura e chamado ao vincular", async () => {
    const { c, cot, item } = await cenarioCandidatos();
    const nota = await semearNota(c.prisma);
    const l1 = await semearLinha(c.prisma, nota, { cProd: "K1" });
    await c.casamento.vincular(cot, item.id, l1);
    for (const nome of Object.keys(c.athos)) expect((c.athos as unknown as Record<string, jest.Mock>)[nome]).not.toHaveBeenCalled();
    expect(Object.keys(c.athos).some((k) => /criar|escrever|gravar|atualizar|inserir|update|insert/i.test(k))).toBe(false);
  });
});

// ---------------------------------------------------------------------------

describe("CotacaoSugestaoService.sugerir", () => {
  function vendeu(extra: Partial<FornecedorVendeuAthos> = {}): FornecedorVendeuAthos {
    return {
      idfornecedor: 5,
      nome: "DISTRIBUIDORA ALFA LTDA",
      documento: CNPJ_A_FORMATADO,
      email: "vendas@alfa.exemplo",
      telefone: "12 99999-0000",
      compras: 3,
      ultimaCompra: "2026-10-01",
      idsProduto: [10],
      ...extra,
    };
  }

  it("une Athos e NF-e pelo documento, ordena por itens cobertos e marca quem ja esta na cotacao", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    const i1 = await semearItem(c.prisma, cot, { idprodutoAthos: 10 });
    const i2 = await semearItem(c.prisma, cot, { idprodutoAthos: null, codigoBarra: GTIN });
    await semearItem(c.prisma, cot, { idprodutoAthos: null, codigoBarra: null });
    c.athos.fornecedoresQueVenderam.mockResolvedValue([
      vendeu(),
      vendeu({ idfornecedor: 6, nome: "BETA PAPEIS", documento: CNPJ_B, idsProduto: [10], compras: 1, ultimaCompra: "2026-11-30" }),
    ]);
    const nota = await semearNota(c.prisma, { emitenteDocumento: CNPJ_A, dataEmissao: new Date("2026-11-05T15:00:00Z") });
    await semearLinha(c.prisma, nota, { gtin: GTIN });
    await c.prisma.cotacaoFornecedor.create({ data: { cotacaoId: cot, codigo: "F01", nome: "Beta", documento: CNPJ_B } });
    await c.prisma.fornecedorRegistro.create({
      data: { documento: CNPJ_A, nome: "Alfa", whatsapp: "5512999990000", email: "contato@alfa.exemplo", origem: "athos" },
    });

    const r = await c.sugestao.sugerir(cot);
    expect(r.totalItens).toBe(3);
    expect(r.athosIndisponivel).toBe(false);
    expect(r.fornecedores.map((f) => f.documento)).toEqual([CNPJ_A, CNPJ_B]);
    const alfa = r.fornecedores[0];
    expect(alfa).toMatchObject({
      fontes: ["athos", "nfe"],
      itens: [i1.codigo, i2.codigo],
      itensCobertos: 2,
      totalItens: 3,
      ultimaCompra: "2026-11-05",
      idfornecedorAthos: 5,
      jaNaCotacao: false,
      origem: "registro",
      whatsapp: "5512999990000",
      email: "contato@alfa.exemplo",
    });
    expect(alfa.registroId).toEqual(expect.any(String));
    const beta = r.fornecedores[1];
    expect(beta).toMatchObject({ jaNaCotacao: true, origem: "athos", idfornecedorAthos: 6, registroId: null, whatsapp: null });
  });

  it("emitente que so aparece na NF-e vem com origem sefaz, documento e nome", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    await semearItem(c.prisma, cot, { idprodutoAthos: 10 });
    const nota = await semearNota(c.prisma, { emitenteDocumento: CNPJ_B, emitenteNome: "BETA PAPEIS LTDA" });
    await semearLinha(c.prisma, nota, { idprodutoAthos: 10, casamento: "ean" });
    const r = await c.sugestao.sugerir(cot);
    expect(r.fornecedores).toHaveLength(1);
    expect(r.fornecedores[0]).toMatchObject({
      origem: "sefaz",
      documento: CNPJ_B,
      nome: "BETA PAPEIS LTDA",
      idfornecedorAthos: null,
      fontes: ["nfe"],
      compras: 1,
    });
  });

  it("Athos fora do ar: segue com o lado NF-e e athosIndisponivel", async () => {
    const c = montar();
    c.athos.fornecedoresQueVenderam.mockRejectedValue(new OrcamentoAthosError("ATHOS_INDISPONIVEL", "fora", 503));
    const cot = await semearCotacao(c.prisma);
    await semearItem(c.prisma, cot, { idprodutoAthos: 10 });
    const nota = await semearNota(c.prisma);
    await semearLinha(c.prisma, nota, { idprodutoAthos: 10, casamento: "ean" });
    const r = await c.sugestao.sugerir(cot);
    expect(r.athosIndisponivel).toBe(true);
    expect(r.fornecedores).toHaveLength(1);
    expect(r.fornecedores[0].fontes).toEqual(["nfe"]);
  });

  it("fornecedor do Athos sem documento nunca e unido por nome ao da NF-e", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    await semearItem(c.prisma, cot, { idprodutoAthos: 10 });
    c.athos.fornecedoresQueVenderam.mockResolvedValue([vendeu({ idfornecedor: 9, documento: null, nome: "MESMO NOME LTDA" })]);
    const nota = await semearNota(c.prisma, { emitenteNome: "MESMO NOME LTDA" });
    await semearLinha(c.prisma, nota, { idprodutoAthos: 10, casamento: "ean" });
    const r = await c.sugestao.sugerir(cot);
    expect(r.fornecedores).toHaveLength(2);
    expect(r.fornecedores.find((f) => f.idfornecedorAthos === 9)?.fontes).toEqual(["athos"]);
  });

  it("cotacao sem itens: lista vazia sem consultar o Athos; cotacao desconhecida e 404", async () => {
    const c = montar();
    const cot = await semearCotacao(c.prisma);
    const r = await c.sugestao.sugerir(cot);
    expect(r.fornecedores).toEqual([]);
    expect(c.athos.fornecedoresQueVenderam).not.toHaveBeenCalled();
    expect((await erroDe(c.sugestao.sugerir(UUID_INEXISTENTE))).getStatus()).toBe(404);
  });
});

// ---------------------------------------------------------------------------

describe("privacidade dos logs", () => {
  it("nenhum log contem nome, documento ou telefone de fornecedor", async () => {
    const mensagens: string[] = [];
    const espioes = (["log", "warn", "error", "debug", "verbose"] as const).map((m) =>
      jest.spyOn(Logger.prototype, m).mockImplementation((...args: unknown[]) => {
        mensagens.push(String(args[0]));
      }),
    );
    try {
      const c = montar();
      const cot = await semearCotacao(c.prisma);
      const item = await semearItem(c.prisma, cot, { idprodutoAthos: 10, nome: "Papel Sulfite A4 75g" });
      c.athos.ultimasCompras.mockResolvedValue(new Map([[10, compraAthos()]]));
      c.athos.fornecedoresQueVenderam.mockResolvedValue([
        { idfornecedor: 5, nome: "DISTRIBUIDORA ALFA LTDA", documento: CNPJ_A_FORMATADO, email: "vendas@alfa.exemplo", telefone: "12 99999-0000", compras: 1, ultimaCompra: "2026-10-01", idsProduto: [10] },
      ]);
      const nota = await semearNota(c.prisma);
      const linha = await semearLinha(c.prisma, nota, { cProd: "K1", xProd: "PAPEL SULFITE A4 75G" });
      await c.precos.ultimosPrecos(cot);
      await c.sugestao.sugerir(cot);
      await c.casamento.casarPendentes();
      await c.casamento.candidatos(cot, item.id);
      await c.casamento.vincular(cot, item.id, linha);
      c.athos.produtosPorGtin.mockRejectedValue(new OrcamentoAthosError("ATHOS_INDISPONIVEL", "DISTRIBUIDORA ALFA LTDA", 503));
      const outra = await semearNota(c.prisma);
      await semearLinha(c.prisma, outra, { gtin: GTIN_B });
      await c.casamento.casarPendentes();
    } finally {
      for (const e of espioes) e.mockRestore();
    }
    const tudo = mensagens.join("\n");
    expect(mensagens.length).toBeGreaterThan(0);
    for (const proibido of ["DISTRIBUIDORA", "ALFA", CNPJ_A, CNPJ_A_FORMATADO, "99999", "vendas@alfa"]) {
      expect(tudo).not.toContain(proibido);
    }
  });
});
