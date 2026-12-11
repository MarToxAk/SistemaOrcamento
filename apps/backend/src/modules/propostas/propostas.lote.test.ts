/**
 * Testes de servico do "Colar lista" (Fase 56, plano 56-07): lote de itens avulsos em transacao unica e analise
 * (previa) do texto colado. Prisma em memoria e Athos simulado: nenhum teste toca o Athos.
 */
import { criarPrismaPropostaFake } from "./__fixtures__/prisma-proposta.fake";
import { analisarListaProposta } from "./propostas-lista.util";
import { PropostasService } from "./propostas.service";

function criarContexto() {
  const prisma = criarPrismaPropostaFake();
  const athosOrcamento = { obterProdutoProposta: jest.fn(), buscarProdutosProposta: jest.fn() };
  const athos = { buscarClienteParaProposta: jest.fn(), buscarClienteDetalhe: jest.fn() };
  const propostasPdf = { capturarSnapshot: jest.fn(), gerarOficial: jest.fn() };
  const transacao = jest.spyOn(prisma, "$transaction");
  const consultaBruta = jest.spyOn(prisma, "$queryRaw");
  const service = new PropostasService(prisma as any, athosOrcamento as any, athos as any, propostasPdf as any);
  return { prisma, athosOrcamento, athos, propostasPdf, service, transacao, consultaBruta };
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

/** Semeia direto no fake `n` itens do Athos (idproduto 60) em uma proposta, a partir da sequencia indicada. */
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

describe("PropostasService - adicionarItensEmLote (Fase 56)", () => {
  it("lote de 3 itens entra na ordem, com sequencias consecutivas, UN padrao, sem preco e total 0.00", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    const det = await ctx.service.adicionarItensEmLote(criado.id, {
      itens: [
        { nome: "Tatame 1m x 1m 20cm", quantidade: 48, unidade: " m2 " },
        { nome: "  Bola de borracha  ", quantidade: 10 },
        { nome: "Peteca", quantidade: 2.5 },
      ],
    });

    expect(det.itens.map((i) => i.nome)).toEqual(["Tatame 1m x 1m 20cm", "Bola de borracha", "Peteca"]);
    expect(det.itens.map((i) => i.sequencia)).toEqual([1, 2, 3]);
    expect(det.itens.map((i) => i.unidade)).toEqual(["M2", "UN", "UN"]);
    expect(det.itens.map((i) => i.quantidade)).toEqual(["48.000", "10.000", "2.500"]);
    for (const item of det.itens) {
      expect(item).toMatchObject({
        idproduto: null,
        nomeAthos: null,
        precoBase: "0.000",
        precoUnitario: "0.000",
        totalLinha: "0.00",
        custoUnitario: null,
        margemPercentual: null,
        abaixoDoCusto: false,
        avulso: true,
        semPreco: true,
        permiteFracionar: true,
        ajuste: null,
      });
    }
    expect(det.total).toBe("0.00");
    expect(ctx.prisma._itens).toHaveLength(3);
    expect(ctx.transacao).toHaveBeenCalledTimes(1);
  });

  it("anexado a uma proposta com itens do Athos continua a sequencia do maior e soma so os itens com preco", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    await semearItens(ctx, criado.id, 1, 7);
    ctx.prisma._propostas[0].totalValor = "2.00";

    const det = await ctx.service.adicionarItensEmLote(criado.id, {
      itens: [
        { nome: "Item A", quantidade: 1 },
        { nome: "Item B", quantidade: 3 },
      ],
    });

    expect(det.itens.map((i) => [i.sequencia, i.avulso])).toEqual([
      [7, false],
      [8, true],
      [9, true],
    ]);
    expect(det.total).toBe("2.00");
  });

  it("lote que estoura 200 itens (199 existentes + 2) responde 422 LIMITE_ITENS e nada e gravado", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    await semearItens(ctx, criado.id, 199);
    ctx.transacao.mockClear();

    const err = await esperarErro(
      ctx.service.adicionarItensEmLote(criado.id, {
        itens: [
          { nome: "A", quantidade: 1 },
          { nome: "B", quantidade: 1 },
        ],
      }),
      "LIMITE_ITENS",
      422,
    );
    expect(err.getResponse().mensagem).toContain("ja tem 199");
    expect(err.getResponse().mensagem).toContain("colagem traz 2");
    expect(ctx.prisma._itens).toHaveLength(199);
    expect(ctx.transacao).not.toHaveBeenCalled();
  });

  it("nome em branco no meio do lote responde 422 NOME_OBRIGATORIO citando a posicao e nada e gravado", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    const err = await esperarErro(
      ctx.service.adicionarItensEmLote(criado.id, {
        itens: [
          { nome: "Primeiro", quantidade: 1 },
          { nome: "   ", quantidade: 1 },
          { nome: "Terceiro", quantidade: 1 },
        ],
      }),
      "NOME_OBRIGATORIO",
      422,
    );
    expect(err.getResponse().mensagem).toContain("posicao 2");
    expect(ctx.prisma._itens).toHaveLength(0);
    expect(ctx.transacao).not.toHaveBeenCalled();
  });

  it("quantidade fora da faixa no meio do lote responde 422 e nada e gravado", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    const err = await esperarErro(
      ctx.service.adicionarItensEmLote(criado.id, {
        itens: [
          { nome: "Primeiro", quantidade: 1 },
          { nome: "Segundo", quantidade: 10001 },
        ],
      }),
      "VALOR_INVALIDO",
      422,
    );
    expect(err.getResponse().mensagem).toContain("Item 2");
    expect(ctx.prisma._itens).toHaveLength(0);
    expect(ctx.transacao).not.toHaveBeenCalled();
  });

  it("lote vazio responde 422 e nao grava", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    await esperarErro(ctx.service.adicionarItensEmLote(criado.id, { itens: [] }), "VALOR_INVALIDO", 422);
    expect(ctx.transacao).not.toHaveBeenCalled();
  });

  it("lote com exatamente 200 itens entra, em uma unica transacao", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    const itens = Array.from({ length: 200 }, (_, i) => ({ nome: `Item ${i + 1}`, quantidade: 1 }));
    const det = await ctx.service.adicionarItensEmLote(criado.id, { itens });
    expect(det.itens).toHaveLength(200);
    expect(det.itens[0].sequencia).toBe(1);
    expect(det.itens[199]).toMatchObject({ sequencia: 200, nome: "Item 200" });
    expect(ctx.transacao).toHaveBeenCalledTimes(1);
  });

  it("proposta fora de RASCUNHO responde 409 PROPOSTA_NAO_EDITAVEL e nao grava", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    ctx.prisma._propostas[0].status = "ENVIADA";
    await esperarErro(ctx.service.adicionarItensEmLote(criado.id, { itens: [{ nome: "A", quantidade: 1 }] }), "PROPOSTA_NAO_EDITAVEL", 409);
    expect(ctx.prisma._itens).toHaveLength(0);
    expect(ctx.transacao).not.toHaveBeenCalled();
  });

  it("proposta inexistente responde 404", async () => {
    const ctx = criarContexto();
    await esperarErro(
      ctx.service.adicionarItensEmLote("00000000-0000-4000-8000-000000000000", { itens: [{ nome: "A", quantidade: 1 }] }),
      "PROPOSTA_NAO_ENCONTRADA",
      404,
    );
  });

  it("o Athos nunca e consultado", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    await ctx.service.adicionarItensEmLote(criado.id, { itens: [{ nome: "A", quantidade: 1 }, { nome: "B", quantidade: 2 }] });
    expect(ctx.athosOrcamento.obterProdutoProposta).not.toHaveBeenCalled();
    expect(ctx.athosOrcamento.buscarProdutosProposta).not.toHaveBeenCalled();
    expect(ctx.athos.buscarClienteParaProposta).not.toHaveBeenCalled();
    expect(ctx.athos.buscarClienteDetalhe).not.toHaveBeenCalled();
  });
});

describe("PropostasService - analisarLista (Fase 56)", () => {
  const PEDIDO = [
    "ITEM\tMATERIAL\tUNIDADE\tQUANTIDADE",
    "1\tBola de borracha\tUN\t12",
    "2\tTatame 1m x 1m 20cm\tUN\t48",
    "3\tPiao de madeira\tUN\t1.000",
    "4\tMassa de modelar\tCX\t2,5",
  ].join("\n");

  it("devolve a previa do pedido real: validas, invalidas (milhar ambiguo) e o cabecalho ignorado", () => {
    const ctx = criarContexto();
    const analise = ctx.service.analisarLista({ texto: PEDIDO });
    expect(analise.linhas).toHaveLength(5);
    expect(analise.validas).toBe(3);
    expect(analise.invalidas).toBe(1);
    expect(analise.ignoradas).toBe(1);
    expect(analise.linhas[0].ignorada).toBe(true);
    expect(analise.linhas[3].erro).toContain("milhar");
    expect(analise.linhas[4]).toMatchObject({ nome: "Massa de modelar", quantidade: "2.5", unidade: "CX" });
  });

  it("texto vazio devolve lista vazia, sem erro", () => {
    const ctx = criarContexto();
    expect(ctx.service.analisarLista({ texto: "" })).toEqual({ linhas: [], validas: 0, invalidas: 0, ignoradas: 0 });
  });

  it("201 linhas nao vazias respondem 422 LIMITE_ITENS; 200 passam", () => {
    const ctx = criarContexto();
    const texto = (n: number) => Array.from({ length: n }, (_, i) => `Item ${i + 1}; 1`).join("\n");
    expect(ctx.service.analisarLista({ texto: texto(200) }).validas).toBe(200);
    try {
      ctx.service.analisarLista({ texto: texto(201) });
      throw new Error("esperava LIMITE_ITENS");
    } catch (err: any) {
      expect(err.codigo).toBe("LIMITE_ITENS");
      expect(err.getStatus()).toBe(422);
      expect(err.getResponse().mensagem).toContain("200 linhas");
      expect(err.getResponse().mensagem).toContain("201");
    }
  });

  it("nao persiste nada: sem transacao, sem consulta bruta, sem itens, sem Athos", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    const antes = JSON.stringify([ctx.prisma._propostas, ctx.prisma._itens]);
    ctx.transacao.mockClear();
    ctx.consultaBruta.mockClear();

    ctx.service.analisarLista({ texto: PEDIDO });

    expect(JSON.stringify([ctx.prisma._propostas, ctx.prisma._itens])).toBe(antes);
    expect(ctx.prisma._itens).toHaveLength(0);
    expect(ctx.transacao).not.toHaveBeenCalled();
    expect(ctx.consultaBruta).not.toHaveBeenCalled();
    expect(ctx.athosOrcamento.obterProdutoProposta).not.toHaveBeenCalled();
    expect(ctx.athosOrcamento.buscarProdutosProposta).not.toHaveBeenCalled();
    expect(ctx.athos.buscarClienteParaProposta).not.toHaveBeenCalled();
    expect(criado.id).toBeDefined();
  });

  it("round trip: as linhas validas da analise viram o corpo do lote e o lote cria exatamente essas linhas", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    const analise = ctx.service.analisarLista({ texto: PEDIDO });
    const validas = analise.linhas.filter((l) => !l.erro && !l.ignorada);
    expect(validas).toHaveLength(analise.validas);

    const itens = validas.map((l) => ({ nome: l.nome as string, quantidade: Number(l.quantidade), unidade: l.unidade }));
    const det = await ctx.service.adicionarItensEmLote(criado.id, { itens });

    expect(det.itens).toHaveLength(analise.validas);
    expect(det.itens.map((i) => [i.nome, i.quantidade, i.unidade])).toEqual([
      ["Bola de borracha", "12.000", "UN"],
      ["Tatame 1m x 1m 20cm", "48.000", "UN"],
      ["Massa de modelar", "2.500", "CX"],
    ]);
    expect(analisarListaProposta(PEDIDO).validas).toBe(det.itens.length);
  });
});
