/**
 * Associar item avulso a produto do Athos (quick 261130-gzw): regras de estado, produto e fracao, troca e desfazer,
 * corrida com o lancamento no Athos, invariante do PDF emitido e a rota HTTP.
 *
 * Prisma em memoria e Athos/PDF SIMULADOS: nenhum teste acessa banco real nem o Athos de producao.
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
import { montarContextoProposta } from "./propostas-pdf.util";
import type { BancoPdf, EmpresaPdf } from "./propostas-pdf.util";
import { PropostasService, calcularDisponibilidadeLancamento, calcularPodeAssociarProduto } from "./propostas.service";

const DTO_LANCAR = { confirmar: true };
const LANCADO = { idorcamento: 888, senhabalcao: 4321, data: "2026-11-28", hora: "10:20:30", valorTotal: "7.00", recuperado: false };
const ENVIADA_EM = new Date("2026-11-20T13:00:00.000Z");
const UUID_INEXISTENTE = "6f0f3a52-5c6e-4f43-8d3a-0f7a2f5b9c11";

const SNAPSHOT = {
  versao: 1 as const,
  banco: { banco: "Banco Teste", agencia: "0001", conta: "12345-6", titular: "Empresa Teste Ltda", documentoTitular: "00.000.000/0001-00" },
  empresa: { nome: "Empresa Teste Ltda", cnpj: "00.000.000/0001-00", endereco: "Rua Teste, 1" },
  template: { origem: "EMPACOTADO" as const, source: "<html>teste</html>" },
};

const EMPRESA: EmpresaPdf = {
  nome: "Empresa Teste Papelaria Ltda",
  cnpj: "00.000.000/0001-91",
  endereco: "Rua de Teste, 10 - Centro - Cidade Teste/SP",
};
const BANCO: BancoPdf = {
  bancoNome: "Banco de Teste",
  agencia: "1234",
  conta: "56789-0",
  titular: "Empresa Teste Papelaria Ltda",
  documentoTitular: "00000000000191",
};

/** Produto do Athos simulado, com campos sobrescreviveis. */
function produtoAthos(o: Partial<{ idproduto: number; descricao: string; permiteFracionar: boolean; preco: string | null; unidade: string; custoUnitario: string }> = {}) {
  const idproduto = o.idproduto ?? 77;
  return {
    idproduto,
    descricao: o.descricao ?? `PRODUTO ATHOS ${idproduto}`,
    descricaoCurta: null,
    unidade: o.unidade ?? "UN",
    permiteFracionar: o.permiteFracionar ?? true,
    preco: o.preco === undefined ? "9.900" : o.preco,
    custoUnitario: o.custoUnitario ?? "4.000",
  };
}

function criarContexto() {
  const prisma = criarPrismaPropostaFake();
  const athosOrcamento = {
    obterProdutoProposta: jest.fn().mockImplementation(async (id: number) => produtoAthos({ idproduto: id })),
    buscarProdutosProposta: jest.fn(),
    exigirEscritaPropostaAtiva: jest.fn(),
    criarOrcamentoProposta: jest.fn().mockResolvedValue(LANCADO),
    buscarOrcamentoPorRefProposta: jest.fn(),
  };
  const athos = { buscarClienteParaProposta: jest.fn() };
  const propostasPdf = {
    capturarSnapshot: jest.fn().mockResolvedValue(SNAPSHOT),
    gerarOficial: jest.fn().mockResolvedValue({ objectName: "propostas/P-0001.pdf" }),
    existeOficial: jest.fn().mockResolvedValue(true),
    baixarOficial: jest.fn().mockResolvedValue(Buffer.from("pdf")),
  };
  const service = new PropostasService(prisma as any, athosOrcamento as any, athos as any, propostasPdf as any);
  return { prisma, athosOrcamento, athos, propostasPdf, service };
}

type Ctx = ReturnType<typeof criarContexto>;

interface OpcoesItemAvulso {
  idproduto?: number | null;
  quantidade?: string;
}

/** Item avulso (idproduto null) de 2 x 5,00 com ajuste de valor e custo 1,000, ou item do Athos quando `idproduto` vem. */
async function semearItem(ctx: Ctx, propostaId: string, sequencia: number, o: OpcoesItemAvulso = {}) {
  const idproduto = o.idproduto === undefined ? null : o.idproduto;
  const criado = await ctx.prisma.propostaItem.create({
    data: {
      propostaId,
      sequencia,
      idproduto,
      nomeAthos: idproduto === null ? null : `PRODUTO ${idproduto}`,
      nome: idproduto === null ? `Avulso ${sequencia}` : `Produto ${sequencia}`,
      descricaoCurta: "x",
      unidade: "CX",
      quantidade: o.quantidade ?? "2.000",
      precoBase: "0.000",
      ajusteTipo: "VALOR",
      ajusteValor: "5.00",
      precoUnitario: "5.00",
      totalLinha: "10.00",
      custoUnitario: "1.000",
    },
  });
  return criado as any;
}

interface OpcoesProposta {
  status?: string;
  cliente?: boolean;
  idorcamentoAthos?: number | null;
  lancandoAthosEm?: Date | null;
  itens?: OpcoesItemAvulso[];
}

/** Proposta semeada direto no estado desejado, com PDF emitido e snapshot quando ENVIADA. */
async function semearProposta(ctx: Ctx, o: OpcoesProposta = {}) {
  const { status = "ENVIADA", cliente = true, itens = [{}] } = o;
  const emitida = status !== "RASCUNHO";
  const total = (itens.length * 10).toFixed(2);
  const criada: any = await ctx.prisma.proposta.create({
    data: {
      status,
      idclienteAthos: cliente ? 5 : null,
      clienteSnapshot: cliente ? { idcliente: 5, razaoSocial: "MUNICIPIO DE TESTE" } : null,
      clienteOverride: cliente ? null : { razaoSocial: "ORGAO DIGITADO" },
      assinanteNome: "Fulano de Tal",
      assinanteCargo: "Diretor",
      totalValor: total,
      numeroProposta: emitida ? 1 : null,
      enviadaEm: emitida ? ENVIADA_EM : null,
      pdfSnapshot: emitida ? SNAPSHOT : null,
      pdfObjectName: emitida ? "propostas/P-0001.pdf" : null,
      pdfGeradoEm: emitida ? ENVIADA_EM : null,
      pdfAssinado: false,
      idorcamentoAthos: o.idorcamentoAthos ?? null,
      lancandoAthosEm: o.lancandoAthosEm ?? null,
    },
  });
  const itensCriados: any[] = [];
  for (let n = 0; n < itens.length; n += 1) itensCriados.push(await semearItem(ctx, criada.id, n + 1, itens[n]));
  return { id: criada.id as string, itens: itensCriados };
}

const linha = (ctx: Ctx, id: string) => ctx.prisma._propostas.find((p) => p.id === id)!;
const linhaItem = (ctx: Ctx, itemId: string) => ctx.prisma._itens.find((i) => i.id === itemId)!;
const clonar = <T,>(v: T): T => ({ ...(v as any) }) as T;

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

afterEach(() => {
  jest.restoreAllMocks();
});

const CAMPOS_DO_ITEM_INTOCADOS = [
  "nome",
  "descricaoCurta",
  "unidade",
  "quantidade",
  "precoBase",
  "ajuste",
  "precoUnitario",
  "totalLinha",
  "custoUnitario",
  "sequencia",
  "id",
] as const;

describe("PropostasService.associarProdutoAoItem - associar", () => {
  it("teste 1: em RASCUNHO grava so idproduto, nomeAthos e permiteFracionar; o resto do item e o total ficam", async () => {
    const ctx = criarContexto();
    const { id, itens } = await semearProposta(ctx, { status: "RASCUNHO" });
    const antes = await ctx.service.obter(id);

    const depois = await ctx.service.associarProdutoAoItem(id, itens[0].id, { idproduto: 77 });

    expect(ctx.athosOrcamento.obterProdutoProposta).toHaveBeenCalledTimes(1);
    expect(ctx.athosOrcamento.obterProdutoProposta).toHaveBeenCalledWith(77);
    expect(depois.itens[0]).toMatchObject({ idproduto: 77, avulso: false, nomeAthos: "PRODUTO ATHOS 77", permiteFracionar: true });
    for (const campo of CAMPOS_DO_ITEM_INTOCADOS) expect(depois.itens[0][campo]).toEqual(antes.itens[0][campo]);
    expect(depois.itens[0].precoUnitario).toBe("5.000");
    expect(depois.itens[0].totalLinha).toBe("10.00");
    expect(depois.total).toBe(antes.total);
    expect(depois.status).toBe("RASCUNHO");
  });

  it("teste 2: em ENVIADA nenhuma coluna do documento emitido muda e nenhum PDF e gerado", async () => {
    const ctx = criarContexto();
    const { id, itens } = await semearProposta(ctx, { itens: [{}, { idproduto: 3 }] });
    const propostaAntes = clonar(linha(ctx, id));
    const outroAntes = clonar(linhaItem(ctx, itens[1].id));
    const itemAntes = clonar(linhaItem(ctx, itens[0].id));

    await ctx.service.associarProdutoAoItem(id, itens[0].id, { idproduto: 77 });

    expect(linha(ctx, id)).toEqual(propostaAntes);
    expect(linhaItem(ctx, itens[1].id)).toEqual(outroAntes);
    const itemDepois = linhaItem(ctx, itens[0].id);
    const { idproduto, nomeAthos, permiteFracionar, atualizadoEm, ...restoDepois } = itemDepois;
    const { idproduto: _i, nomeAthos: _n, permiteFracionar: _p, atualizadoEm: _a, ...restoAntes } = itemAntes;
    expect(restoDepois).toEqual(restoAntes);
    expect({ idproduto, nomeAthos, permiteFracionar }).toEqual({ idproduto: 77, nomeAthos: "PRODUTO ATHOS 77", permiteFracionar: true });
    expect(ctx.propostasPdf.capturarSnapshot).not.toHaveBeenCalled();
    expect(ctx.propostasPdf.gerarOficial).not.toHaveBeenCalled();
  });

  it("teste 3: ao associar todos os avulsos o lancamento no Athos deixa de listar as linhas; desfazer traz o motivo de volta", async () => {
    const ctx = criarContexto();
    const { id, itens } = await semearProposta(ctx, { itens: [{}, {}] });

    const antes = await ctx.service.obter(id);
    expect(antes.lancarNoAthos.disponivel).toBe(false);
    expect(antes.lancarNoAthos.motivos.join(" ")).toContain("Itens sem cadastro no Athos (linhas 1, 2)");

    await ctx.service.associarProdutoAoItem(id, itens[0].id, { idproduto: 77 });
    const meio = await ctx.service.associarProdutoAoItem(id, itens[1].id, { idproduto: 88 });

    expect(meio.lancarNoAthos).toEqual({ disponivel: true, motivos: [] });
    const cru: any = ctx.prisma._propostas.find((p) => p.id === id);
    expect(calcularDisponibilidadeLancamento({ ...cru, itens: ctx.prisma._itens.filter((i) => i.propostaId === id) })).toEqual({
      disponivel: true,
      motivos: [],
    });

    const depois = await ctx.service.associarProdutoAoItem(id, itens[1].id, { idproduto: null });
    expect(depois.lancarNoAthos.disponivel).toBe(false);
    expect(depois.lancarNoAthos.motivos.join(" ")).toContain("Itens sem cadastro no Athos (linhas 2)");
  });

  it("teste 4: troca o produto e desfaz em ENVIADA; desfazer nao consulta o Athos", async () => {
    const ctx = criarContexto();
    ctx.athosOrcamento.obterProdutoProposta.mockImplementation(async (n: number) =>
      produtoAthos({ idproduto: n, permiteFracionar: n !== 88 }),
    );
    const { id, itens } = await semearProposta(ctx);

    const a = await ctx.service.associarProdutoAoItem(id, itens[0].id, { idproduto: 77 });
    expect(a.itens[0]).toMatchObject({ idproduto: 77, nomeAthos: "PRODUTO ATHOS 77", permiteFracionar: true, avulso: false });

    const b = await ctx.service.associarProdutoAoItem(id, itens[0].id, { idproduto: 88 });
    expect(b.itens[0]).toMatchObject({ idproduto: 88, nomeAthos: "PRODUTO ATHOS 88", permiteFracionar: false, avulso: false });
    expect(ctx.athosOrcamento.obterProdutoProposta).toHaveBeenCalledTimes(2);

    const c = await ctx.service.associarProdutoAoItem(id, itens[0].id, { idproduto: null });
    expect(c.itens[0]).toMatchObject({ idproduto: null, nomeAthos: null, permiteFracionar: true, avulso: true });
    expect(ctx.athosOrcamento.obterProdutoProposta).toHaveBeenCalledTimes(2);
  });

  it("teste 5: produto sem preco de venda no Athos pode ser associado e o preco da proposta fica", async () => {
    const ctx = criarContexto();
    ctx.athosOrcamento.obterProdutoProposta.mockResolvedValue(produtoAthos({ idproduto: 55, preco: null }));
    const { id, itens } = await semearProposta(ctx);

    const depois = await ctx.service.associarProdutoAoItem(id, itens[0].id, { idproduto: 55 });

    expect(depois.itens[0]).toMatchObject({ idproduto: 55, precoUnitario: "5.000", precoBase: "0.000", totalLinha: "10.00" });
  });

  it("teste 6: produto sem fracao recusa quantidade fracionada (422) e aceita a inteira", async () => {
    const ctx = criarContexto();
    ctx.athosOrcamento.obterProdutoProposta.mockResolvedValue(produtoAthos({ idproduto: 66, permiteFracionar: false }));
    const fracionado = await semearProposta(ctx, { itens: [{ quantidade: "1.500" }] });
    const itemAntes = clonar(linhaItem(ctx, fracionado.itens[0].id));

    await esperarErro(ctx.service.associarProdutoAoItem(fracionado.id, fracionado.itens[0].id, { idproduto: 66 }), "QUANTIDADE_FRACIONADA", 422);
    expect(linhaItem(ctx, fracionado.itens[0].id)).toEqual(itemAntes);

    const inteiro = await semearProposta(ctx, { itens: [{ quantidade: "2.000" }] });
    const depois = await ctx.service.associarProdutoAoItem(inteiro.id, inteiro.itens[0].id, { idproduto: 66 });
    expect(depois.itens[0]).toMatchObject({ idproduto: 66, permiteFracionar: false });
  });
});

describe("PropostasService.associarProdutoAoItem - recusas e corrida", () => {
  it.each(["FECHADA", "CANCELADA", "LANCANDO"])("teste 7: %s responde 409 TRANSICAO_INVALIDA sem consultar o Athos nem gravar", async (status) => {
    const ctx = criarContexto();
    const { id, itens } = await semearProposta(ctx, { status });
    const itemAntes = clonar(linhaItem(ctx, itens[0].id));

    await esperarErro(ctx.service.associarProdutoAoItem(id, itens[0].id, { idproduto: 77 }), "TRANSICAO_INVALIDA", 409);

    expect(ctx.athosOrcamento.obterProdutoProposta).not.toHaveBeenCalled();
    expect(linhaItem(ctx, itens[0].id)).toEqual(itemAntes);
  });

  it("teste 7: ja lancada no Athos responde 409 JA_LANCADA_NO_ATHOS citando o orcamento", async () => {
    const ctx = criarContexto();
    const { id, itens } = await semearProposta(ctx, { idorcamentoAthos: 999 });
    const itemAntes = clonar(linhaItem(ctx, itens[0].id));

    const err = await esperarErro(ctx.service.associarProdutoAoItem(id, itens[0].id, { idproduto: 77 }), "JA_LANCADA_NO_ATHOS", 409);

    expect(String(err.getResponse().mensagem)).toContain("999");
    expect(ctx.athosOrcamento.obterProdutoProposta).not.toHaveBeenCalled();
    expect(linhaItem(ctx, itens[0].id)).toEqual(itemAntes);
  });

  it("teste 7: lancamento em andamento responde 409 LANCAMENTO_EM_ANDAMENTO, tambem para desfazer", async () => {
    const ctx = criarContexto();
    const { id, itens } = await semearProposta(ctx, { lancandoAthosEm: new Date() });
    const itemAntes = clonar(linhaItem(ctx, itens[0].id));

    await esperarErro(ctx.service.associarProdutoAoItem(id, itens[0].id, { idproduto: 77 }), "LANCAMENTO_EM_ANDAMENTO", 409);
    await esperarErro(ctx.service.associarProdutoAoItem(id, itens[0].id, { idproduto: null }), "LANCAMENTO_EM_ANDAMENTO", 409);

    expect(ctx.athosOrcamento.obterProdutoProposta).not.toHaveBeenCalled();
    expect(linhaItem(ctx, itens[0].id)).toEqual(itemAntes);
  });

  it("teste 7: produto inexistente ou inativo responde 422 PRODUTO_INEXISTENTE e nada muda", async () => {
    const ctx = criarContexto();
    ctx.athosOrcamento.obterProdutoProposta.mockResolvedValue(null);
    const { id, itens } = await semearProposta(ctx);
    const itemAntes = clonar(linhaItem(ctx, itens[0].id));

    await esperarErro(ctx.service.associarProdutoAoItem(id, itens[0].id, { idproduto: 12345 }), "PRODUTO_INEXISTENTE", 422);

    expect(linhaItem(ctx, itens[0].id)).toEqual(itemAntes);
  });

  it("teste 7: item inexistente, item de outra proposta e proposta inexistente respondem 404", async () => {
    const ctx = criarContexto();
    const a = await semearProposta(ctx);
    const b = await semearProposta(ctx);
    const itemDeB = clonar(linhaItem(ctx, b.itens[0].id));

    await esperarErro(ctx.service.associarProdutoAoItem(a.id, UUID_INEXISTENTE, { idproduto: 77 }), "PROPOSTA_NAO_ENCONTRADA", 404);
    await esperarErro(ctx.service.associarProdutoAoItem(a.id, b.itens[0].id, { idproduto: 77 }), "PROPOSTA_NAO_ENCONTRADA", 404);
    await esperarErro(ctx.service.associarProdutoAoItem(UUID_INEXISTENTE, a.itens[0].id, { idproduto: 77 }), "PROPOSTA_NAO_ENCONTRADA", 404);

    expect(linhaItem(ctx, b.itens[0].id)).toEqual(itemDeB);
    expect(ctx.athosOrcamento.obterProdutoProposta).not.toHaveBeenCalled();
  });

  it("teste 8: reserva do lancamento entre a leitura e a trava responde 409 TRANSICAO_INVALIDA e o item fica", async () => {
    const ctx = criarContexto();
    const { id, itens } = await semearProposta(ctx);
    const itemAntes = clonar(linhaItem(ctx, itens[0].id));
    ctx.athosOrcamento.obterProdutoProposta.mockImplementation(async (n: number) => {
      linha(ctx, id).lancandoAthosEm = new Date();
      return produtoAthos({ idproduto: n });
    });

    await esperarErro(ctx.service.associarProdutoAoItem(id, itens[0].id, { idproduto: 77 }), "TRANSICAO_INVALIDA", 409);

    expect(linhaItem(ctx, itens[0].id)).toEqual(itemAntes);
  });
});

describe("PropostasService.associarProdutoAoItem - PDF emitido", () => {
  it("teste 9: o contexto do PDF regenerado so muda o Codigo do item associado e o arquivo guardado continua sendo servido", async () => {
    const ctx = criarContexto();
    const { id, itens } = await semearProposta(ctx, { itens: [{}, { idproduto: 3 }] });
    const contexto = async () =>
      montarContextoProposta({ proposta: await ctx.service.obterParaPdf(id), empresa: EMPRESA, banco: BANCO, previa: false });

    const antes = await contexto();
    await ctx.service.associarProdutoAoItem(id, itens[0].id, { idproduto: 77 });
    const depois = await contexto();

    expect(antes.itens[0].codigo).toBe("");
    expect(depois.itens[0].codigo).toBe("77");
    expect(depois.itens[1].codigo).toBe(antes.itens[1].codigo);
    const normalizado = { ...depois, itens: depois.itens.map((i, n) => (n === 0 ? { ...i, codigo: "" } : i)) };
    expect(normalizado).toEqual(antes);
    expect(depois.numero).toBe("P-0001");

    const pdf = await ctx.service.obterPdf(id);
    expect(pdf.buffer.toString()).toBe("pdf");
    expect(pdf.nomeArquivo).toBe("Proposta-P-0001.pdf");
    expect(ctx.propostasPdf.gerarOficial).not.toHaveBeenCalled();
    expect(ctx.propostasPdf.capturarSnapshot).not.toHaveBeenCalled();
  });
});

describe("calcularPodeAssociarProduto e podeAssociarProduto no detalhe", () => {
  it("teste 10: so RASCUNHO e ENVIADA sem orcamento e sem reserva", async () => {
    const ctx = criarContexto();
    const casos: Array<[OpcoesProposta, boolean]> = [
      [{ status: "RASCUNHO" }, true],
      [{ status: "ENVIADA" }, true],
      [{ status: "FECHADA" }, false],
      [{ status: "CANCELADA" }, false],
      [{ status: "LANCANDO" }, false],
      [{ status: "ENVIADA", idorcamentoAthos: 999 }, false],
      [{ status: "ENVIADA", lancandoAthosEm: new Date() }, false],
    ];
    for (const [opcoes, esperado] of casos) {
      const { id } = await semearProposta(ctx, opcoes);
      expect((await ctx.service.obter(id)).podeAssociarProduto).toBe(esperado);
      expect(calcularPodeAssociarProduto(linha(ctx, id) as any)).toBe(esperado);
    }
    expect(calcularPodeAssociarProduto({ status: "ENVIADA" })).toBe(true);
    expect(calcularPodeAssociarProduto({ status: "ENVIADA", idorcamentoAthos: null, lancandoAthosEm: null })).toBe(true);
  });
});

describe("PropostasService.lancarNoAthos - releitura apos a reserva", () => {
  /** No instante da reserva, aplica `mudanca` ao item semeado e delega ao updateMany real. */
  function mudarNaReserva(ctx: Ctx, itemId: string, mudanca: (item: any) => void) {
    const original = ctx.prisma.proposta.updateMany.bind(ctx.prisma.proposta);
    jest.spyOn(ctx.prisma.proposta, "updateMany").mockImplementation(async (args: any) => {
      if (args?.data?.lancandoAthosEm instanceof Date) mudanca(linhaItem(ctx, itemId));
      return original(args);
    });
  }

  it("teste 11: associacao confirmada entre a primeira leitura e a reserva e a que chega ao Athos", async () => {
    const ctx = criarContexto();
    const { id, itens } = await semearProposta(ctx, { itens: [{ idproduto: 3 }] });
    mudarNaReserva(ctx, itens[0].id, (item) => {
      item.idproduto = 77;
    });

    await ctx.service.lancarNoAthos(id, DTO_LANCAR);

    expect(ctx.athosOrcamento.criarOrcamentoProposta).toHaveBeenCalledTimes(1);
    expect(ctx.athosOrcamento.criarOrcamentoProposta.mock.calls[0][0].itens[0].idproduto).toBe(77);
    expect(linha(ctx, id).idorcamentoAthos).toBe(888);
  });

  it("teste 12: desfazer confirmado na janela barra o lancamento (422), nao chama o Athos e libera a reserva", async () => {
    const ctx = criarContexto();
    const { id, itens } = await semearProposta(ctx, { itens: [{ idproduto: 3 }] });
    mudarNaReserva(ctx, itens[0].id, (item) => {
      item.idproduto = null;
    });

    await esperarErro(ctx.service.lancarNoAthos(id, DTO_LANCAR), "LANCAR_INDISPONIVEL", 422);

    expect(ctx.athosOrcamento.criarOrcamentoProposta).not.toHaveBeenCalled();
    expect(linha(ctx, id).lancandoAthosEm).toBeNull();
    expect(linha(ctx, id).idorcamentoAthos).toBeNull();
  });
});

describe("PropostasController (HTTP): PATCH :id/itens/:itemId/produto", () => {
  const CHAVE_INTERNA = "chave-interna-teste-vincular";
  const CHAVE_ADMIN = "chave-admin-teste-vincular";
  let app: INestApplication;
  let base = "";
  const ctx = criarContexto();
  const envAnterior: Record<string, string | undefined> = {};

  async function patch(propostaId: string, itemId: string, corpo: unknown, chave: string | null = CHAVE_INTERNA) {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (chave) headers["x-internal-api-key"] = chave;
    const res = await fetch(`${base}/api/propostas/${propostaId}/itens/${itemId}/produto`, {
      method: "PATCH",
      headers,
      body: JSON.stringify(corpo),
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
        { provide: PrismaService, useValue: ctx.prisma },
        { provide: AthosOrcamentoService, useValue: { obterProdutoProposta: ctx.athosOrcamento.obterProdutoProposta } },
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

  it("associa em proposta ENVIADA: 200 com o item associado e podeAssociarProduto true", async () => {
    const { id, itens } = await semearProposta(ctx);
    const r = await patch(id, itens[0].id, { idproduto: 77 });
    expect(r.status).toBe(200);
    expect(r.json.itens[0]).toMatchObject({ idproduto: 77, avulso: false });
    expect(r.json.podeAssociarProduto).toBe(true);
  });

  it("idproduto null desfaz: 200 e o item volta a ser avulso", async () => {
    const { id, itens } = await semearProposta(ctx, { itens: [{ idproduto: 3 }] });
    const r = await patch(id, itens[0].id, { idproduto: null });
    expect(r.status).toBe(200);
    expect(r.json.itens[0]).toMatchObject({ idproduto: null, avulso: true, nomeAthos: null });
  });

  it.each([
    ["corpo vazio", {}],
    ["idproduto texto", { idproduto: "7" }],
    ["idproduto zero", { idproduto: 0 }],
    ["idproduto fracionado", { idproduto: 1.5 }],
    ["idproduto acima do int4", { idproduto: 2147483648 }],
    ["campo extra", { idproduto: 5, nome: "x" }],
  ])("corpo invalido (%s): 400 e o item nao muda", async (_nome, corpo) => {
    const { id, itens } = await semearProposta(ctx);
    const itemAntes = clonar(linhaItem(ctx, itens[0].id));
    const r = await patch(id, itens[0].id, corpo);
    expect(r.status).toBe(400);
    expect(linhaItem(ctx, itens[0].id)).toEqual(itemAntes);
  });

  it("itemId fora do formato UUID: 400", async () => {
    const { id } = await semearProposta(ctx);
    const r = await patch(id, "nao-e-uuid", { idproduto: 77 });
    expect(r.status).toBe(400);
  });

  it("sem a chave interna: 401 e o item nao muda", async () => {
    const { id, itens } = await semearProposta(ctx);
    const itemAntes = clonar(linhaItem(ctx, itens[0].id));
    const r = await patch(id, itens[0].id, { idproduto: 77 }, null);
    expect(r.status).toBe(401);
    expect(linhaItem(ctx, itens[0].id)).toEqual(itemAntes);
  });

  it("proposta FECHADA: 409 TRANSICAO_INVALIDA com mensagem em texto", async () => {
    const { id, itens } = await semearProposta(ctx, { status: "FECHADA" });
    const r = await patch(id, itens[0].id, { idproduto: 77 });
    expect(r.status).toBe(409);
    expect(r.json.codigo).toBe("TRANSICAO_INVALIDA");
    expect(typeof r.json.mensagem).toBe("string");
  });
});
