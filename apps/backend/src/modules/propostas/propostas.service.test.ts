/**
 * Testes de servico do modulo de propostas (Fase 55, plano 55-06): Prisma em memoria e Athos simulado.
 * Cobrem ajuste por item (D-02, D-02a), aplicar margem em todos, snapshot sem Athos (D-09), bloqueio fora de
 * RASCUNHO (D-08), cabecalho e cliente do Athos (D-14..D-16), listagem e rotas de apoio.
 */
import { Prisma } from "@prisma/client";

import { criarPrismaPropostaFake } from "./__fixtures__/prisma-proposta.fake";
import type { EstadoAssinaturaServidor } from "./propostas-assinatura.util";
import {
  calcularAssinaturaDetalhe,
  MOTIVO_EMITIDA_ANTES_DA_ASSINATURA,
  MOTIVO_PDF_AINDA_NAO_GERADO,
  PropostasService,
} from "./propostas.service";

function produto(o: Record<string, unknown> = {}) {
  return {
    idproduto: 1,
    descricao: "PRODUTO TESTE",
    descricaoCurta: "Curta",
    marca: null,
    referencia: null,
    codigoBarra: null,
    preco: "3.500",
    emPromocao: false,
    estoqueLoja: "10.000",
    estoqueDeposito: "0.000",
    permiteFracionar: true,
    unidade: "UN",
    custoUnitario: "1.000",
    ...o,
  };
}

function criarContexto() {
  const prisma = criarPrismaPropostaFake();
  const athosOrcamento = { obterProdutoProposta: jest.fn(), buscarProdutosProposta: jest.fn() };
  const athos = { buscarClienteParaProposta: jest.fn() };
  const propostasPdf = { capturarSnapshot: jest.fn(), gerarOficial: jest.fn() };
  const service = new PropostasService(prisma as any, athosOrcamento as any, athos as any, propostasPdf as any);
  return { prisma, athosOrcamento, athos, propostasPdf, service };
}

type Ctx = ReturnType<typeof criarContexto>;

/** Cria rascunho e adiciona um produto; devolve o id da proposta e o id do item. */
async function comItem(ctx: Ctx, produtoOverrides: Record<string, unknown> = {}, quantidade = 1) {
  const criado = await ctx.service.criarRascunho({});
  ctx.athosOrcamento.obterProdutoProposta.mockResolvedValueOnce(produto(produtoOverrides));
  const det = await ctx.service.adicionarItem(criado.id, { idproduto: Number(produtoOverrides.idproduto ?? 1), quantidade });
  return { id: criado.id, itemId: det.itens[det.itens.length - 1].id, det };
}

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

/** Semeia direto no fake um item legado da Fase 55 com ajuste PERCENTUAL 10% (nenhum caminho de entrada o cria mais). */
function semearLegado(ctx: Ctx, o: Record<string, unknown> = {}, indice = 0) {
  Object.assign(ctx.prisma._itens[indice], { ajusteTipo: "PERCENTUAL", ajusteValor: "10.000", ...o });
}

describe("PropostasService - ajuste por item", () => {
  it("item legado PERCENTUAL (base 3.500, 10%, preco 3.85) segue lido com o ajuste e o preco gravados", async () => {
    const ctx = criarContexto();
    const { id } = await comItem(ctx, { preco: "3.500" });
    semearLegado(ctx, { precoUnitario: "3.850", totalLinha: "3.85" });
    const det = await ctx.service.obter(id);
    expect(det.itens[0].precoUnitario).toBe("3.850");
    expect(det.itens[0].ajuste).toEqual({ tipo: "PERCENTUAL", valor: "10.000" });
  });

  it("VALOR 2.90 com custo 3.000 resulta em 2.90, abaixo do custo e margem negativa", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx, { preco: "4.000", custoUnitario: "3.000" });
    const det = await ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "VALOR", valor: 2.9 } });
    expect(det.itens[0].precoUnitario).toBe("2.900");
    expect(det.itens[0].abaixoDoCusto).toBe(true);
    expect(det.itens[0].margemPercentual).toBe("-3.333");
  });

  it("VALOR substitui o preco base (D-02a): base 2.000 e base 3.500 com 2.90 resultam em 2.90, nunca 4.90", async () => {
    const ctx = criarContexto();
    const a = await comItem(ctx, { preco: "2.000" });
    const detA = await ctx.service.atualizarItem(a.id, a.itemId, { ajuste: { tipo: "VALOR", valor: 2.9 } });
    expect(detA.itens[0].precoUnitario).toBe("2.900");
    expect(detA.itens[0].precoUnitario).not.toBe("4.900");

    const b = await comItem(ctx, { preco: "3.500" });
    const detB = await ctx.service.atualizarItem(b.id, b.itemId, { ajuste: { tipo: "VALOR", valor: 2.9 } });
    expect(detB.itens[0].precoUnitario).toBe("2.900");
    expect(detB.itens[0].ajuste).toEqual({ tipo: "VALOR", valor: "2.900" });
  });

  it("NENHUM volta ao preco base mantido em 3 casas e limpa o ajuste", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx, { preco: "3.456" });
    await ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "VALOR", valor: 2.5 } });
    const det = await ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "NENHUM" } });
    expect(det.itens[0].precoUnitario).toBe("3.456");
    expect(det.itens[0].ajuste).toBeNull();
    expect(ctx.prisma._itens[0].ajusteTipo).toBeNull();
    expect(ctx.prisma._itens[0].ajusteValor).toBeNull();
  });

  it.each([[10], [0], [-100]])("PERCENTUAL %s no servico responde 422 (removido) e nada e gravado", async (valor) => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx, { preco: "3.500" });
    const antes = JSON.stringify(ctx.prisma._itens[0]);
    const err = await esperarErro(
      ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "PERCENTUAL", valor } as any }),
      "VALOR_INVALIDO",
      422,
    );
    expect(String(err.getResponse().mensagem)).toMatch(/percentual foi removido/i);
    expect(JSON.stringify(ctx.prisma._itens[0])).toBe(antes);
  });

  it("ajuste VALOR sem valor responde 422", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx);
    await esperarErro(ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "VALOR" } }), "VALOR_INVALIDO", 422);
  });

  it("altera nome, descricaoCurta e quantidade sem consultar o Athos (snapshot, D-09)", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx, { preco: "3.500" }, 1);
    expect(ctx.athosOrcamento.obterProdutoProposta).toHaveBeenCalledTimes(1);

    await ctx.service.atualizarItem(id, itemId, { nome: "  Caneta azul  ", descricaoCurta: "Ponta fina" });
    await ctx.service.atualizarItem(id, itemId, { quantidade: 4 });
    const det = await ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "VALOR", valor: 3.85 } });

    expect(ctx.athosOrcamento.obterProdutoProposta).toHaveBeenCalledTimes(1);
    expect(det.itens[0].nome).toBe("Caneta azul");
    expect(det.itens[0].nomeAthos).toBe("PRODUTO TESTE");
    expect(det.itens[0].descricaoCurta).toBe("Ponta fina");
    expect(det.itens[0].quantidade).toBe("4.000");
    expect(det.itens[0].totalLinha).toBe("15.40");
    expect(det.total).toBe("15.40");
  });

  it("descricaoCurta vazia vira null", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx);
    const det = await ctx.service.atualizarItem(id, itemId, { descricaoCurta: "" });
    expect(det.itens[0].descricaoCurta).toBeNull();
  });

  it("quantidade fracionada em produto que nao permite responde 422", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx, { permiteFracionar: false });
    await esperarErro(ctx.service.atualizarItem(id, itemId, { quantidade: 1.5 }), "QUANTIDADE_FRACIONADA", 422);
    const ok = await ctx.service.atualizarItem(id, itemId, { quantidade: 3 });
    expect(ok.itens[0].quantidade).toBe("3.000");
  });

  it("item de outra proposta responde 404", async () => {
    const ctx = criarContexto();
    const a = await comItem(ctx);
    const outra = await ctx.service.criarRascunho({});
    await esperarErro(ctx.service.atualizarItem(outra.id, a.itemId, { nome: "x" }), "PROPOSTA_NAO_ENCONTRADA", 404);
  });
});

describe("PropostasService - ajuste MARGEM sobre o custo (D-31)", () => {
  it("350% sobre custo 15.600 resulta em 70.20, ajuste MARGEM persistido e margem 350.000", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx, { preco: "20.000", custoUnitario: "15.600" });
    const det = await ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "MARGEM", valor: 350 } });
    expect(det.itens[0].precoUnitario).toBe("70.200");
    expect(det.itens[0].totalLinha).toBe("70.20");
    expect(det.total).toBe("70.20");
    expect(det.itens[0].ajuste).toEqual({ tipo: "MARGEM", valor: "350.000" });
    expect(det.itens[0].margemPercentual).toBe("350.000");
    expect(det.itens[0].custoUnitario).toBe("15.600");
    expect(det.itens[0].abaixoDoCusto).toBe(false);
    expect(ctx.prisma._itens[0].ajusteTipo).toBe("MARGEM");
  });

  it("quantidade 3 resulta em total 210.60", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx, { preco: "20.000", custoUnitario: "15.600" }, 3);
    const det = await ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "MARGEM", valor: 350 } });
    expect(det.itens[0].totalLinha).toBe("210.60");
    expect(det.total).toBe("210.60");
  });

  it("ceil no milesimo: custo 1.234 a 10% = 1.358; 0% = custo 1.500", async () => {
    const ctx = criarContexto();
    const a = await comItem(ctx, { preco: "9.000", custoUnitario: "1.234" });
    const detA = await ctx.service.atualizarItem(a.id, a.itemId, { ajuste: { tipo: "MARGEM", valor: 10 } });
    expect(detA.itens[0].precoUnitario).toBe("1.358");

    const b = await comItem(ctx, { preco: "9.000", custoUnitario: "1.500" });
    const detB = await ctx.service.atualizarItem(b.id, b.itemId, { ajuste: { tipo: "MARGEM", valor: 0 } });
    expect(detB.itens[0].precoUnitario).toBe("1.500");
    expect(detB.itens[0].margemPercentual).toBe("0.000");
    expect(detB.itens[0].abaixoDoCusto).toBe(false);
  });

  it("margem -10 sobre custo 15.600 resulta em 14.04, abaixo do custo", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx, { preco: "20.000", custoUnitario: "15.600" });
    const det = await ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "MARGEM", valor: -10 } });
    expect(det.itens[0].precoUnitario).toBe("14.040");
    expect(det.itens[0].abaixoDoCusto).toBe(true);
    expect(det.itens[0].margemPercentual).toBe("-10.000");
    expect(det.itens[0].ajuste).toEqual({ tipo: "MARGEM", valor: "-10.000" });
  });

  it("produto sem custo: custo e margem null e MARGEM responde 422 sem gravar", async () => {
    const ctx = criarContexto();
    const { id, itemId, det } = await comItem(ctx, { preco: "3.500", custoUnitario: "0.000" });
    expect(det.itens[0].custoUnitario).toBeNull();
    expect(det.itens[0].margemPercentual).toBeNull();
    expect(det.itens[0].abaixoDoCusto).toBe(false);

    const antes = JSON.stringify(ctx.prisma._itens[0]);
    const err = await esperarErro(
      ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "MARGEM", valor: 10 } }),
      "VALOR_INVALIDO",
      422,
    );
    expect(String(err.getResponse().mensagem)).toMatch(/custo/i);
    expect(JSON.stringify(ctx.prisma._itens[0])).toBe(antes);
  });

  it("produto com custoUnitario null (sem custo no Athos) vira custo null na resposta", async () => {
    const ctx = criarContexto();
    const { det } = await comItem(ctx, { preco: "3.500", custoUnitario: null });
    expect(det.itens[0].custoUnitario).toBeNull();
    expect(det.itens[0].margemPercentual).toBeNull();
  });

  it.each([
    [-100, "margem -100"],
    [10.5555, "margem com 4 casas"],
    [100000.001, "margem acima do teto"],
  ])("margem invalida (%s: %s) responde 422 e nada e gravado", async (valor) => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx, { preco: "20.000", custoUnitario: "15.600" });
    const antes = JSON.stringify(ctx.prisma._itens[0]);
    await esperarErro(ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "MARGEM", valor } }), "VALOR_INVALIDO", 422);
    expect(JSON.stringify(ctx.prisma._itens[0])).toBe(antes);
  });

  it("MARGEM sem valor responde 422", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx, { custoUnitario: "15.600" });
    await esperarErro(ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "MARGEM" } }), "VALOR_INVALIDO", 422);
  });

  it("NENHUM limpa o ajuste MARGEM e volta ao preco base", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx, { preco: "20.000", custoUnitario: "15.600" });
    await ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "MARGEM", valor: 350 } });
    const det = await ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "NENHUM" } });
    expect(det.itens[0].ajuste).toBeNull();
    expect(det.itens[0].precoUnitario).toBe("20.000");
    expect(ctx.prisma._itens[0].ajusteTipo).toBeNull();
  });

  it("editar a quantidade preserva a MARGEM e recalcula o total", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx, { preco: "20.000", custoUnitario: "15.600" });
    await ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "MARGEM", valor: 350 } });
    const det = await ctx.service.atualizarItem(id, itemId, { quantidade: 2 });
    expect(det.itens[0].ajuste).toEqual({ tipo: "MARGEM", valor: "350.000" });
    expect(det.itens[0].precoUnitario).toBe("70.200");
    expect(det.itens[0].totalLinha).toBe("140.40");
    expect(det.total).toBe("140.40");
  });

  it("markup do item sem ajuste: preco 3.500 e custo 1.000 = 250.000", async () => {
    const ctx = criarContexto();
    const { det } = await comItem(ctx, { preco: "3.500", custoUnitario: "1.000" });
    expect(det.itens[0].margemPercentual).toBe("250.000");
  });
});

describe("PropostasService - custo editavel e preco por margem ou digitado (Fase 56)", () => {
  async function avulso(ctx: Ctx, o: { custoUnitario?: number; quantidade?: number } = {}) {
    const criado = await ctx.service.criarRascunho({});
    const det = await ctx.service.adicionarItem(criado.id, { nome: "Tatame", quantidade: o.quantidade ?? 1, custoUnitario: o.custoUnitario });
    return { id: criado.id, itemId: det.itens[0].id };
  }

  it("custo editado com MARGEM 350 de 15,60 para 20,00 muda o preco de 70,20 para 90,00", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx, { preco: "20.000", custoUnitario: "15.600" });
    const a = await ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "MARGEM", valor: 350 } });
    expect(a.itens[0].precoUnitario).toBe("70.200");
    const b = await ctx.service.atualizarItem(id, itemId, { custoUnitario: 20 });
    expect(b.itens[0]).toMatchObject({ precoUnitario: "90.000", custoUnitario: "20.000", ajuste: { tipo: "MARGEM", valor: "350.000" } });
    expect(b.total).toBe("90.00");
  });

  it("custo editado com VALOR 50,00 mantem o preco e muda a margem exibida", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx, { preco: "20.000", custoUnitario: "10.000" });
    const a = await ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "VALOR", valor: 50 } });
    expect(a.itens[0].margemPercentual).toBe("400.000");
    const b = await ctx.service.atualizarItem(id, itemId, { custoUnitario: 25 });
    expect(b.itens[0].precoUnitario).toBe("50.000");
    expect(b.itens[0].margemPercentual).toBe("100.000");
  });

  it("item do Athos sem ajuste mantem o preco do cadastro mesmo com custo editado", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx, { preco: "20.000", custoUnitario: "15.600" });
    const det = await ctx.service.atualizarItem(id, itemId, { custoUnitario: 99 });
    expect(det.itens[0]).toMatchObject({ precoUnitario: "20.000", custoUnitario: "99.000", ajuste: null, abaixoDoCusto: true });
  });

  it("avulso com custo 15,60: MARGEM 350 vira 70,20 e MARGEM 0 vira 15,60 (preco igual ao custo)", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await avulso(ctx, { custoUnitario: 15.6 });
    const a = await ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "MARGEM", valor: 350 } });
    expect(a.itens[0]).toMatchObject({ precoUnitario: "70.200", semPreco: false, avulso: true, margemPercentual: "350.000" });
    expect(a.total).toBe("70.20");
    const b = await ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "MARGEM", valor: 0 } });
    expect(b.itens[0]).toMatchObject({ precoUnitario: "15.600", ajuste: { tipo: "MARGEM", valor: "0.000" }, abaixoDoCusto: false });
  });

  it("avulso com VALOR 12,34 fica 12,34 e deixa de ser semPreco; NENHUM volta a semPreco", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await avulso(ctx, { quantidade: 2 });
    const a = await ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "VALOR", valor: 12.34 } });
    expect(a.itens[0]).toMatchObject({ precoUnitario: "12.340", totalLinha: "24.68", semPreco: false });
    expect(a.total).toBe("24.68");
    const b = await ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "NENHUM" } });
    expect(b.itens[0]).toMatchObject({ precoUnitario: "0.000", totalLinha: "0.00", semPreco: true, ajuste: null });
    expect(b.total).toBe("0.00");
    expect(ctx.prisma._itens[0].ajusteTipo).toBeNull();
  });

  it("avulso sem preco aceita editar quantidade, nome, custo e unidade sem lancar", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await avulso(ctx);
    const det = await ctx.service.atualizarItem(id, itemId, { quantidade: 5, nome: "Tatame 2", custoUnitario: 3, unidade: " m2 " });
    expect(det.itens[0]).toMatchObject({ quantidade: "5.000", nome: "Tatame 2", custoUnitario: "3.000", unidade: "M2", semPreco: true, precoUnitario: "0.000" });
  });

  it("custo zerado e permitido sem ajuste; com MARGEM responde 422 e nada muda", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx, { preco: "20.000", custoUnitario: "15.600" });
    const sem = await ctx.service.atualizarItem(id, itemId, { custoUnitario: 0 });
    expect(sem.itens[0].custoUnitario).toBeNull();
    expect(sem.itens[0].precoUnitario).toBe("20.000");

    await ctx.service.atualizarItem(id, itemId, { custoUnitario: 15.6 });
    await ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "MARGEM", valor: 350 } });
    const antes = JSON.stringify(ctx.prisma._itens[0]);
    await esperarErro(ctx.service.atualizarItem(id, itemId, { custoUnitario: 0 }), "VALOR_INVALIDO", 422);
    expect(JSON.stringify(ctx.prisma._itens[0])).toBe(antes);
  });

  it("unidade vazia ou null limpa; acima de 10 caracteres responde 422", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx);
    const a = await ctx.service.atualizarItem(id, itemId, { unidade: "" });
    expect(a.itens[0].unidade).toBeNull();
    const b = await ctx.service.atualizarItem(id, itemId, { unidade: "cx" });
    expect(b.itens[0].unidade).toBe("CX");
    const c = await ctx.service.atualizarItem(id, itemId, { unidade: null });
    expect(c.itens[0].unidade).toBeNull();
    await esperarErro(ctx.service.atualizarItem(id, itemId, { unidade: "ABCDEFGHIJK" }), "VALOR_INVALIDO", 422);
  });

  describe("item legado PERCENTUAL", () => {
    async function legado(ctx: Ctx) {
      const a = await comItem(ctx, { preco: "3.456" });
      semearLegado(ctx, { precoUnitario: "3.800", totalLinha: "3.80" });
      return a;
    }

    it("editar quantidade, nome e custo mantem o preco 3.80 e recalcula so o total", async () => {
      const ctx = criarContexto();
      const { id, itemId } = await legado(ctx);
      const q = await ctx.service.atualizarItem(id, itemId, { quantidade: 3 });
      expect(q.itens[0]).toMatchObject({ precoUnitario: "3.800", totalLinha: "11.40", ajuste: { tipo: "PERCENTUAL", valor: "10.000" } });
      expect(q.total).toBe("11.40");
      const n = await ctx.service.atualizarItem(id, itemId, { nome: "Outro nome" });
      expect(n.itens[0]).toMatchObject({ precoUnitario: "3.800", nome: "Outro nome" });
      const c = await ctx.service.atualizarItem(id, itemId, { custoUnitario: 2 });
      expect(c.itens[0]).toMatchObject({ precoUnitario: "3.800", custoUnitario: "2.000", totalLinha: "11.40" });
      expect(ctx.prisma._itens[0].ajusteTipo).toBe("PERCENTUAL");
      expect(String(ctx.prisma._itens[0].ajusteValor)).toBe("10.000");
    });

    it("trocar o ajuste por VALOR substitui o legado; NENHUM limpa e volta ao preco base", async () => {
      const ctx = criarContexto();
      const { id, itemId } = await legado(ctx);
      const v = await ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "VALOR", valor: 5 } });
      expect(v.itens[0]).toMatchObject({ precoUnitario: "5.000", ajuste: { tipo: "VALOR", valor: "5.000" } });

      const ctx2 = criarContexto();
      const b = await legado(ctx2);
      const n = await ctx2.service.atualizarItem(b.id, b.itemId, { ajuste: { tipo: "NENHUM" } });
      expect(n.itens[0]).toMatchObject({ precoUnitario: "3.456", ajuste: null });
    });
  });
});

describe("PropostasService - adicionarItem (regras de produto)", () => {
  it("recusa produto sem preco, com preco zero e fracionado em produto inteiro; limite de 200 itens", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});

    ctx.athosOrcamento.obterProdutoProposta.mockResolvedValueOnce(produto({ preco: null }));
    await esperarErro(ctx.service.adicionarItem(criado.id, { idproduto: 1, quantidade: 1 }), "PRECO_INDISPONIVEL", 422);
    ctx.athosOrcamento.obterProdutoProposta.mockResolvedValueOnce(produto({ preco: "0.000" }));
    await esperarErro(ctx.service.adicionarItem(criado.id, { idproduto: 1, quantidade: 1 }), "PRECO_INDISPONIVEL", 422);
    ctx.athosOrcamento.obterProdutoProposta.mockResolvedValueOnce(produto({ permiteFracionar: false }));
    await esperarErro(ctx.service.adicionarItem(criado.id, { idproduto: 1, quantidade: 1.5 }), "QUANTIDADE_FRACIONADA", 422);

    ctx.athosOrcamento.obterProdutoProposta.mockResolvedValue(produto());
    for (let i = 0; i < 200; i++) await ctx.service.adicionarItem(criado.id, { idproduto: 1, quantidade: 1 });
    await esperarErro(ctx.service.adicionarItem(criado.id, { idproduto: 1, quantidade: 1 }), "LIMITE_ITENS", 422);
  }, 60000);
});

describe("PropostasService - item avulso (Fase 56)", () => {
  it("so com nome e quantidade: idproduto e nomeAthos nulos, unidade UN, sem preco, total 0.00 e item do Athos soma normal", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    const det = await ctx.service.adicionarItem(criado.id, { nome: "  Tatame 1m x 1m 20cm  ", quantidade: 48 });
    expect(det.itens[0]).toMatchObject({
      idproduto: null,
      nomeAthos: null,
      nome: "Tatame 1m x 1m 20cm",
      unidade: "UN",
      quantidade: "48.000",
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
    expect(det.total).toBe("0.00");
    expect(ctx.athosOrcamento.obterProdutoProposta).not.toHaveBeenCalled();

    ctx.athosOrcamento.obterProdutoProposta.mockResolvedValueOnce(produto({ idproduto: 2, preco: "2.000" }));
    const com = await ctx.service.adicionarItem(criado.id, { idproduto: 2, quantidade: 3 });
    expect(com.total).toBe("6.00");
    expect(com.itens[1]).toMatchObject({ avulso: false, semPreco: false, sequencia: 2 });
    expect(com.itens[0]).toMatchObject({ avulso: true, semPreco: true, sequencia: 1 });
  });

  it("unidade cx e custo 15.6 gravam CX e 15.600; margem fica nula sem preco", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    const det = await ctx.service.adicionarItem(criado.id, { nome: "Caixa", quantidade: 2, unidade: " cx ", custoUnitario: 15.6 });
    expect(ctx.prisma._itens[0].unidade).toBe("CX");
    expect(String(ctx.prisma._itens[0].custoUnitario)).toBe("15.600");
    expect(det.itens[0].custoUnitario).toBe("15.600");
    expect(det.itens[0].margemPercentual).toBeNull();
    expect(det.itens[0].abaixoDoCusto).toBe(false);
  });

  it("unidade vazia vira UN", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    const det = await ctx.service.adicionarItem(criado.id, { nome: "X", quantidade: 1, unidade: "   " });
    expect(det.itens[0].unidade).toBe("UN");
  });

  it.each([undefined, "", "   "])("nome %j responde 422 NOME_OBRIGATORIO e nada e gravado", async (nome) => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    await esperarErro(ctx.service.adicionarItem(criado.id, { nome, quantidade: 1 }), "NOME_OBRIGATORIO", 422);
    expect(ctx.prisma._itens).toHaveLength(0);
  });

  it("quantidade fora da faixa responde 422 e nada e gravado", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    await esperarErro(ctx.service.adicionarItem(criado.id, { nome: "X", quantidade: 10001 }), "VALOR_INVALIDO", 422);
    expect(ctx.prisma._itens).toHaveLength(0);
  });

  it("o 201o item responde 422 LIMITE_ITENS sem gravar e sem consultar o Athos", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    for (let i = 0; i < 200; i++) await ctx.service.adicionarItem(criado.id, { nome: `Item ${i}`, quantidade: 1 });
    await esperarErro(ctx.service.adicionarItem(criado.id, { nome: "Extra", quantidade: 1 }), "LIMITE_ITENS", 422);
    expect(ctx.prisma._itens).toHaveLength(200);
    expect(ctx.athosOrcamento.obterProdutoProposta).not.toHaveBeenCalled();
  }, 60000);

  it("idproduto junto com nome, unidade ou custo responde 422 VALOR_INVALIDO sem consultar o Athos", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    await esperarErro(ctx.service.adicionarItem(criado.id, { idproduto: 1, nome: "X", quantidade: 1 }), "VALOR_INVALIDO", 422);
    await esperarErro(ctx.service.adicionarItem(criado.id, { idproduto: 1, unidade: "CX", quantidade: 1 }), "VALOR_INVALIDO", 422);
    await esperarErro(ctx.service.adicionarItem(criado.id, { idproduto: 1, custoUnitario: 1, quantidade: 1 }), "VALOR_INVALIDO", 422);
    expect(ctx.athosOrcamento.obterProdutoProposta).not.toHaveBeenCalled();
    expect(ctx.prisma._itens).toHaveLength(0);
  });

  it("duplicar copia o item avulso com idproduto e nomeAthos nulos", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    await ctx.service.adicionarItem(criado.id, { nome: "Tatame", quantidade: 4, unidade: "m2", custoUnitario: 10 });
    const copia = await ctx.service.duplicar(criado.id);
    expect(copia.id).not.toBe(criado.id);
    expect(copia.itens).toHaveLength(1);
    expect(copia.itens[0]).toMatchObject({ idproduto: null, nomeAthos: null, nome: "Tatame", unidade: "M2", avulso: true, semPreco: true });
    expect(ctx.athosOrcamento.obterProdutoProposta).not.toHaveBeenCalled();
  });
});

describe("PropostasService - aplicarMargemEmTodos (Fase 56)", () => {
  /** Tres itens: custos 15,60 / 10,00 / sem custo. */
  async function tres(ctx: Ctx) {
    const a = await comItem(ctx, { idproduto: 1, preco: "20.000", custoUnitario: "15.600" });
    ctx.athosOrcamento.obterProdutoProposta.mockResolvedValueOnce(produto({ idproduto: 2, preco: "12.000", custoUnitario: "10.000" }));
    await ctx.service.adicionarItem(a.id, { idproduto: 2, quantidade: 1 });
    ctx.athosOrcamento.obterProdutoProposta.mockResolvedValueOnce(produto({ idproduto: 3, preco: "7.000", custoUnitario: "0.000" }));
    await ctx.service.adicionarItem(a.id, { idproduto: 3, quantidade: 2 });
    return a;
  }

  it("margem 350 em tres itens: 70,20 / 45,00 / o sem custo fica como estava e vem em pulados; uma unica transacao", async () => {
    const ctx = criarContexto();
    const a = await tres(ctx);
    const espiao = jest.spyOn(ctx.prisma, "$transaction");
    const det = await ctx.service.aplicarMargemEmTodos(a.id, { margem: 350 });
    expect(espiao).toHaveBeenCalledTimes(1);
    expect(det.itens.map((i) => i.precoUnitario)).toEqual(["70.200", "45.000", "7.000"]);
    expect(det.itens[0].ajuste).toEqual({ tipo: "MARGEM", valor: "350.000" });
    expect(det.itens[1].ajuste).toEqual({ tipo: "MARGEM", valor: "350.000" });
    expect(det.itens[2].ajuste).toBeNull();
    expect(det.pulados).toEqual([{ id: det.itens[2].id, sequencia: 3, nome: "PRODUTO TESTE" }]);
    // total = 70,20 + 45,00 + 2 x 7,00 (o pulado entra com o preco que ja tinha)
    expect(det.total).toBe("129.20");
    expect(ctx.prisma._itens[2].ajusteTipo).toBeNull();
    expect(ctx.prisma._itens[2].precoUnitario).toBe("7.000");
  });

  it("margem 0 deixa preco = custo (15,60) sem limpar o ajuste", async () => {
    const ctx = criarContexto();
    const a = await comItem(ctx, { preco: "20.000", custoUnitario: "15.600" });
    const det = await ctx.service.aplicarMargemEmTodos(a.id, { margem: 0 });
    expect(det.itens[0]).toMatchObject({ precoUnitario: "15.600", ajuste: { tipo: "MARGEM", valor: "0.000" }, abaixoDoCusto: false });
    expect(ctx.prisma._itens[0].ajusteTipo).toBe("MARGEM");
    expect(det.pulados).toEqual([]);
  });

  it("margem negativa -50 e aceita (7,80) e -100 e recusada 422 sem gravar", async () => {
    const ctx = criarContexto();
    const a = await comItem(ctx, { preco: "20.000", custoUnitario: "15.600" });
    const det = await ctx.service.aplicarMargemEmTodos(a.id, { margem: -50 });
    expect(det.itens[0]).toMatchObject({ precoUnitario: "7.800", abaixoDoCusto: true });
    const antes = JSON.stringify(ctx.prisma._itens);
    await esperarErro(ctx.service.aplicarMargemEmTodos(a.id, { margem: -100 }), "VALOR_INVALIDO", 422);
    await esperarErro(ctx.service.aplicarMargemEmTodos(a.id, { margem: 10.5555 }), "VALOR_INVALIDO", 422);
    expect(JSON.stringify(ctx.prisma._itens)).toBe(antes);
  });

  it("substitui ajuste VALOR e PERCENTUAL legado dos itens com custo", async () => {
    const ctx = criarContexto();
    const a = await comItem(ctx, { preco: "20.000", custoUnitario: "10.000" });
    await ctx.service.atualizarItem(a.id, a.itemId, { ajuste: { tipo: "VALOR", valor: 1.5 } });
    const v = await ctx.service.aplicarMargemEmTodos(a.id, { margem: 100 });
    expect(v.itens[0]).toMatchObject({ precoUnitario: "20.000", ajuste: { tipo: "MARGEM", valor: "100.000" } });

    semearLegado(ctx, { precoUnitario: "22.000", totalLinha: "22.00" });
    const l = await ctx.service.aplicarMargemEmTodos(a.id, { margem: 50 });
    expect(l.itens[0]).toMatchObject({ precoUnitario: "15.000", ajuste: { tipo: "MARGEM", valor: "50.000" } });
    expect(ctx.prisma._itens[0].ajusteTipo).toBe("MARGEM");
  });

  it("aplica em item avulso com custo e pula o avulso sem custo", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    await ctx.service.adicionarItem(criado.id, { nome: "Com custo", quantidade: 1, custoUnitario: 15.6 });
    await ctx.service.adicionarItem(criado.id, { nome: "Sem custo", quantidade: 1 });
    const det = await ctx.service.aplicarMargemEmTodos(criado.id, { margem: 350 });
    expect(det.itens[0]).toMatchObject({ precoUnitario: "70.200", semPreco: false });
    expect(det.itens[1]).toMatchObject({ precoUnitario: "0.000", semPreco: true });
    expect(det.pulados).toEqual([{ id: det.itens[1].id, sequencia: 2, nome: "Sem custo" }]);
    expect(det.total).toBe("70.20");
  });

  it("todos os itens sem custo: todos em pulados e nada alem do que ja estava", async () => {
    const ctx = criarContexto();
    const a = await comItem(ctx, { preco: "3.500", custoUnitario: "0.000" });
    const antes = JSON.stringify(ctx.prisma._itens);
    const det = await ctx.service.aplicarMargemEmTodos(a.id, { margem: 200 });
    expect(det.pulados).toHaveLength(1);
    expect(JSON.stringify(ctx.prisma._itens)).toBe(antes);
    expect(det.total).toBe("3.50");
  });

  it("proposta fora de RASCUNHO responde 409 PROPOSTA_NAO_EDITAVEL", async () => {
    const ctx = criarContexto();
    const a = await comItem(ctx, { custoUnitario: "5.000" });
    ctx.prisma._propostas[0].status = "ENVIADA";
    await esperarErro(ctx.service.aplicarMargemEmTodos(a.id, { margem: 10 }), "PROPOSTA_NAO_EDITAVEL", 409);
  });

  it("o servico nao tem mais aplicarPercentualEmTodos", () => {
    const ctx = criarContexto();
    expect((ctx.service as any).aplicarPercentualEmTodos).toBeUndefined();
  });
});

describe("PropostasService - removerItem", () => {
  it("renumera a sequencia 1..n e recalcula o total", async () => {
    const ctx = criarContexto();
    const a = await comItem(ctx, { idproduto: 1, preco: "1.000" });
    ctx.athosOrcamento.obterProdutoProposta.mockResolvedValueOnce(produto({ idproduto: 2, preco: "2.000" }));
    const d2 = await ctx.service.adicionarItem(a.id, { idproduto: 2, quantidade: 1 });
    ctx.athosOrcamento.obterProdutoProposta.mockResolvedValueOnce(produto({ idproduto: 3, preco: "4.000" }));
    await ctx.service.adicionarItem(a.id, { idproduto: 3, quantidade: 1 });

    const meio = d2.itens[1].id;
    const det = await ctx.service.removerItem(a.id, meio);
    expect(det.itens.map((i) => [i.sequencia, i.idproduto])).toEqual([
      [1, 1],
      [2, 3],
    ]);
    expect(det.total).toBe("5.00");
  });

  it("remover o ultimo item zera o total e item de outra proposta responde 404", async () => {
    const ctx = criarContexto();
    const a = await comItem(ctx);
    const outra = await ctx.service.criarRascunho({});
    await esperarErro(ctx.service.removerItem(outra.id, a.itemId), "PROPOSTA_NAO_ENCONTRADA", 404);
    const det = await ctx.service.removerItem(a.id, a.itemId);
    expect(det.itens).toHaveLength(0);
    expect(det.total).toBe("0.00");
  });
});

describe("PropostasService - atualizarCabecalho", () => {
  const clienteAthos = {
    idcliente: 77,
    tipoPessoa: "juridico",
    razaoSocial: "MUNICIPIO DE ILHABELA",
    nomeFantasia: "Prefeitura de Ilhabela",
    documento: "46639345000130",
    endereco: { logradouro: "Av. Princesa Isabel", numero: "1", complemento: null, bairro: "Perequê", cidade: "Ilhabela", uf: "SP", cep: "11630000" },
    email: null,
    telefone: null,
  };

  it("com idclienteAthos busca o cliente e grava o snapshot", async () => {
    const ctx = criarContexto();
    const p = await ctx.service.criarRascunho({});
    ctx.athos.buscarClienteParaProposta.mockResolvedValueOnce(clienteAthos);
    const det = await ctx.service.atualizarCabecalho(p.id, { idclienteAthos: 77 });
    expect(ctx.athos.buscarClienteParaProposta).toHaveBeenCalledWith(77);
    expect(det.idclienteAthos).toBe(77);
    expect(det.cliente).toMatchObject({ razaoSocial: "MUNICIPIO DE ILHABELA", documento: "46639345000130" });
    expect((det.cliente as any).endereco.cidade).toBe("Ilhabela");
  });

  it("cliente inexistente responde 422 CLIENTE_INEXISTENTE e nada muda", async () => {
    const ctx = criarContexto();
    const p = await ctx.service.criarRascunho({ numeroProcesso: "P-1" });
    ctx.athos.buscarClienteParaProposta.mockResolvedValueOnce(null);
    await esperarErro(
      ctx.service.atualizarCabecalho(p.id, { idclienteAthos: 999999, numeroProcesso: "P-2" }),
      "CLIENTE_INEXISTENTE",
      422,
    );
    const det = await ctx.service.obter(p.id);
    expect(det.idclienteAthos).toBeNull();
    expect(det.numeroProcesso).toBe("P-1");
  });

  it("idclienteAthos nulo limpa cliente e snapshot (Prisma.DbNull)", async () => {
    const ctx = criarContexto();
    const p = await ctx.service.criarRascunho({});
    ctx.athos.buscarClienteParaProposta.mockResolvedValueOnce(clienteAthos);
    await ctx.service.atualizarCabecalho(p.id, { idclienteAthos: 77 });
    const espiao = jest.spyOn(ctx.prisma.proposta, "updateMany");
    const det = await ctx.service.atualizarCabecalho(p.id, { idclienteAthos: null });
    expect(espiao.mock.calls[0][0].data).toMatchObject({ idclienteAthos: null, clienteSnapshot: Prisma.DbNull });
    expect(det.idclienteAthos).toBeNull();
    expect(det.cliente).toBeNull();
  });

  it("grava dados de orgao, validade, prazo, observacao e sobrescritas; texto vazio vira null", async () => {
    const ctx = criarContexto();
    const p = await ctx.service.criarRascunho({});
    const det = await ctx.service.atualizarCabecalho(p.id, {
      numeroProcesso: " Pregao 12/2026 ",
      setorResponsavel: "Compras",
      contatoEmail: "compras@ilhabela.sp.gov.br",
      contatoTelefone: "(12) 3896-0000",
      validadeDias: 30,
      prazoEntregaDias: 10,
      observacao: "Entrega no almoxarifado",
      clienteOverride: { razaoSocial: " Prefeitura Municipal ", cidade: "Ilhabela", uf: "" },
    });
    expect(det).toMatchObject({
      numeroProcesso: "Pregao 12/2026",
      setorResponsavel: "Compras",
      contatoEmail: "compras@ilhabela.sp.gov.br",
      contatoTelefone: "(12) 3896-0000",
      validadeDias: 30,
      prazoEntregaDias: 10,
      observacao: "Entrega no almoxarifado",
      clienteOverride: { razaoSocial: "Prefeitura Municipal", cidade: "Ilhabela" },
    });

    const limpo = await ctx.service.atualizarCabecalho(p.id, { numeroProcesso: "", observacao: "  ", clienteOverride: null });
    expect(limpo.numeroProcesso).toBeNull();
    expect(limpo.observacao).toBeNull();
    expect(limpo.clienteOverride).toBeNull();
    expect(limpo.setorResponsavel).toBe("Compras");
  });

  it("validade e prazo fora de 1 a 365 e e-mail invalido respondem 422", async () => {
    const ctx = criarContexto();
    const p = await ctx.service.criarRascunho({});
    await esperarErro(ctx.service.atualizarCabecalho(p.id, { validadeDias: 0 }), "VALOR_INVALIDO", 422);
    await esperarErro(ctx.service.atualizarCabecalho(p.id, { prazoEntregaDias: 366 }), "VALOR_INVALIDO", 422);
    await esperarErro(ctx.service.atualizarCabecalho(p.id, { contatoEmail: "sem-arroba" }), "VALOR_INVALIDO", 422);
  });
});

describe("PropostasService - bloqueio de edicao fora de RASCUNHO (D-08, T-55-22)", () => {
  it.each(["ENVIADA", "FECHADA", "CANCELADA", "LANCANDO"])("%s responde 409 PROPOSTA_NAO_EDITAVEL em toda edicao", async (status) => {
    const ctx = criarContexto();
    const a = await comItem(ctx);
    ctx.prisma._propostas[0].status = status;
    const antes = JSON.stringify(ctx.prisma._itens);

    const err = await esperarErro(ctx.service.atualizarItem(a.id, a.itemId, { nome: "x" }), "PROPOSTA_NAO_EDITAVEL", 409);
    expect(err.getResponse().mensagem).toMatch(/duplique/i);
    await esperarErro(ctx.service.removerItem(a.id, a.itemId), "PROPOSTA_NAO_EDITAVEL", 409);
    await esperarErro(ctx.service.aplicarMargemEmTodos(a.id, { margem: 5 }), "PROPOSTA_NAO_EDITAVEL", 409);
    await esperarErro(ctx.service.atualizarCabecalho(a.id, { observacao: "x" }), "PROPOSTA_NAO_EDITAVEL", 409);
    await esperarErro(ctx.service.adicionarItem(a.id, { idproduto: 1, quantidade: 1 }), "PROPOSTA_NAO_EDITAVEL", 409);
    expect(JSON.stringify(ctx.prisma._itens)).toBe(antes);
  });
});

describe("PropostasService - listar", () => {
  async function semear(ctx: Ctx) {
    const base = Date.parse("2026-11-01T12:00:00Z");
    const dados = [
      { status: "RASCUNHO", razao: "Prefeitura de Ilhabela", orc: null, min: 1 },
      { status: "ENVIADA", razao: "Camara Municipal", orc: 5001, min: 2 },
      { status: "ENVIADA", razao: "PREFEITURA DE UBATUBA", orc: 5002, min: 3 },
      { status: "FECHADA", razao: null, orc: 5003, min: 4 },
    ];
    for (const d of dados) {
      await ctx.prisma.proposta.create({
        data: {
          status: d.status,
          idorcamentoAthos: d.orc,
          clienteSnapshot: d.razao ? { razaoSocial: d.razao, nomeFantasia: null } : Prisma.DbNull,
          totalValor: "10.00",
          atualizadoEm: new Date(base + d.min * 60000),
        },
      });
    }
  }

  it("sem filtro devolve paginado ordenado por atualizadoEm decrescente", async () => {
    const ctx = criarContexto();
    await semear(ctx);
    const r = (await ctx.service.listar({})) as any;
    expect(r).toMatchObject({ total: 4, pagina: 1, tamanho: 20 });
    expect(r.itens.map((i: any) => i.status)).toEqual(["FECHADA", "ENVIADA", "ENVIADA", "RASCUNHO"]);
    expect(r.itens[0]).not.toHaveProperty("custoUnitario");

    const p2 = (await ctx.service.listar({ pagina: 2, tamanho: 3 })) as any;
    expect(p2.itens).toHaveLength(1);
    expect(p2).toMatchObject({ total: 4, pagina: 2, tamanho: 3 });
  });

  it("filtra por status", async () => {
    const ctx = criarContexto();
    await semear(ctx);
    const espiao = jest.spyOn(ctx.prisma.proposta, "findMany");
    const r = (await ctx.service.listar({ status: "ENVIADA" as any })) as any;
    expect(r.total).toBe(2);
    expect(espiao.mock.calls[0][0]!.where).toMatchObject({ status: "ENVIADA" });
  });

  it("q numerico filtra por idorcamentoAthos (e pelo numero proprio, ver abaixo)", async () => {
    const ctx = criarContexto();
    await semear(ctx);
    const r = (await ctx.service.listar({ q: "5002" })) as any;
    expect(r.total).toBe(1);
    expect(r.itens[0].idorcamentoAthos).toBe(5002);
  });

  describe("busca por numero proprio, numero do Athos e cliente digitado (Fase 56)", () => {
    /** Uma emitida nova (P-0001), uma legada com idorcamentoAthos 1, uma legada 777, um rascunho e uma com cliente digitado. */
    async function semearNumeracao(ctx: Ctx) {
      const base = Date.parse("2026-11-10T12:00:00Z");
      const nova = await ctx.prisma.proposta.create({
        data: { status: "ENVIADA", numeroProposta: 1, clienteSnapshot: { razaoSocial: "Prefeitura Nova" }, totalValor: "10.00", atualizadoEm: new Date(base + 1 * 60000) },
      });
      const legadaUm = await ctx.prisma.proposta.create({
        data: { status: "ENVIADA", idorcamentoAthos: 1, clienteSnapshot: { razaoSocial: "Legada Um" }, totalValor: "10.00", atualizadoEm: new Date(base + 2 * 60000) },
      });
      const legada777 = await ctx.prisma.proposta.create({
        data: { status: "FECHADA", idorcamentoAthos: 777, clienteSnapshot: { razaoSocial: "Legada 777" }, totalValor: "10.00", atualizadoEm: new Date(base + 3 * 60000) },
      });
      const rascunho = await ctx.prisma.proposta.create({
        data: { status: "RASCUNHO", totalValor: "0.00", atualizadoEm: new Date(base + 4 * 60000) },
      });
      const digitada = await ctx.prisma.proposta.create({
        data: {
          status: "ENVIADA",
          numeroProposta: 2,
          clienteSnapshot: Prisma.DbNull,
          clienteOverride: { razaoSocial: "Escola Municipal Digitada" },
          totalValor: "10.00",
          atualizadoEm: new Date(base + 5 * 60000),
        },
      });
      return { nova: nova.id, legadaUm: legadaUm.id, legada777: legada777.id, rascunho: rascunho.id, digitada: digitada.id };
    }

    it('"P-0001" acha so a de numero proprio 1 e NAO a legada com idorcamentoAthos 1', async () => {
      const ctx = criarContexto();
      const ids = await semearNumeracao(ctx);
      const r = (await ctx.service.listar({ q: "P-0001" })) as any;
      expect(r.itens.map((i: any) => i.id)).toEqual([ids.nova]);
      expect(r.total).toBe(1);
      expect(r.itens[0]).toMatchObject({ numeroProposta: 1, numeroExibicao: "P-0001" });
    });

    it('"1" acha a de numero proprio 1 E a de idorcamentoAthos 1', async () => {
      const ctx = criarContexto();
      const ids = await semearNumeracao(ctx);
      const r = (await ctx.service.listar({ q: "1" })) as any;
      expect(r.itens.map((i: any) => i.id).sort()).toEqual([ids.nova, ids.legadaUm].sort());
      expect(r.total).toBe(2);
    });

    it('"p-1" sem diferenciar maiuscula acha o numero proprio 1', async () => {
      const ctx = criarContexto();
      const ids = await semearNumeracao(ctx);
      const r = (await ctx.service.listar({ q: "p-1" })) as any;
      expect(r.itens.map((i: any) => i.id)).toEqual([ids.nova]);
    });

    it('"777" acha a legada pelo numero do Athos', async () => {
      const ctx = criarContexto();
      const ids = await semearNumeracao(ctx);
      const r = (await ctx.service.listar({ q: "777" })) as any;
      expect(r.itens.map((i: any) => i.id)).toEqual([ids.legada777]);
    });

    it.each(["P-", "P-abc"])('"%s" cai na busca por nome sem erro', async (q) => {
      const ctx = criarContexto();
      await semearNumeracao(ctx);
      const bruto = jest.spyOn(ctx.prisma, "$queryRaw");
      const r = (await ctx.service.listar({ q })) as any;
      expect(r.total).toBe(0);
      expect(bruto).toHaveBeenCalledTimes(1);
    });

    it("nome digitado acha proposta que so tem clienteOverride.razaoSocial", async () => {
      const ctx = criarContexto();
      const ids = await semearNumeracao(ctx);
      const r = (await ctx.service.listar({ q: "escola" })) as any;
      expect(r.itens.map((i: any) => i.id)).toEqual([ids.digitada]);
      expect(r.itens[0].clienteNome).toBe("Escola Municipal Digitada");
    });

    it("clienteNome usa o override quando preenchido, senao o snapshot", async () => {
      const ctx = criarContexto();
      await ctx.prisma.proposta.create({
        data: {
          status: "ENVIADA",
          clienteSnapshot: { razaoSocial: "Razao do Athos", nomeFantasia: "Fantasia" },
          clienteOverride: { razaoSocial: "Razao Digitada" },
          totalValor: "1.00",
          atualizadoEm: new Date("2026-11-10T12:01:00Z"),
        },
      });
      await ctx.prisma.proposta.create({
        data: {
          status: "ENVIADA",
          clienteSnapshot: { razaoSocial: "Razao do Athos" },
          clienteOverride: { razaoSocial: "   " },
          totalValor: "1.00",
          atualizadoEm: new Date("2026-11-10T12:02:00Z"),
        },
      });
      await ctx.prisma.proposta.create({
        data: { status: "ENVIADA", clienteSnapshot: { razaoSocial: null, nomeFantasia: "So Fantasia" }, totalValor: "1.00", atualizadoEm: new Date("2026-11-10T12:03:00Z") },
      });
      const r = (await ctx.service.listar({})) as any;
      expect(r.itens.map((i: any) => i.clienteNome)).toEqual(["So Fantasia", "Razao do Athos", "Razao Digitada"]);
    });

    it('numeroExibicao e "P-0001" para emitida nova, "777" para legada e null para rascunho', async () => {
      const ctx = criarContexto();
      const ids = await semearNumeracao(ctx);
      const r = (await ctx.service.listar({})) as any;
      const por = (id: string) => r.itens.find((i: any) => i.id === id);
      expect(por(ids.nova).numeroExibicao).toBe("P-0001");
      expect(por(ids.legada777)).toMatchObject({ numeroExibicao: "777", idorcamentoAthos: 777, numeroProposta: null });
      expect(por(ids.rascunho).numeroExibicao).toBeNull();
      expect(por(ids.digitada).numeroExibicao).toBe("P-0002");
    });

    it("busca combina com filtro de status e com paginacao", async () => {
      const ctx = criarContexto();
      const ids = await semearNumeracao(ctx);
      const filtrada = (await ctx.service.listar({ q: "1", status: "FECHADA" as any })) as any;
      expect(filtrada.total).toBe(0);
      const enviadas = (await ctx.service.listar({ q: "1", status: "ENVIADA" as any, tamanho: 1, pagina: 2 })) as any;
      expect(enviadas).toMatchObject({ total: 2, pagina: 2, tamanho: 1 });
      expect(enviadas.itens).toHaveLength(1);
      expect([ids.nova, ids.legadaUm]).toContain(enviadas.itens[0].id);
    });
  });

  it("q texto filtra por razaoSocial ou nomeFantasia do snapshot sem diferenciar maiusculas", async () => {
    const ctx = criarContexto();
    await semear(ctx);
    const bruto = jest.spyOn(ctx.prisma, "$queryRaw");
    const espiao = jest.spyOn(ctx.prisma.proposta, "findMany");
    const r = (await ctx.service.listar({ q: "prefeitura" })) as any;
    expect(r.total).toBe(2);
    expect(r.itens.map((i: any) => i.clienteNome).sort()).toEqual(["PREFEITURA DE UBATUBA", "Prefeitura de Ilhabela"]);

    // Busca parametrizada com ILIKE (o filtro JSON do Prisma 5 nao tem modo insensitive).
    const sql = bruto.mock.calls[0][0] as any;
    expect(sql.strings.join("?")).toMatch(/ILIKE \?.*ILIKE \?.*ILIKE \?/);
    expect(sql.strings.join("?")).toContain(`"clienteOverride"->>'razaoSocial'`);
    expect(sql.values).toEqual(["%prefeitura%", "%prefeitura%", "%prefeitura%"]);
    expect(espiao.mock.calls[0][0]!.where).toMatchObject({ id: { in: expect.any(Array) } });
  });

  it("q texto escapa coringas do LIKE e nao interpola o texto no SQL", async () => {
    const ctx = criarContexto();
    await semear(ctx);
    const bruto = jest.spyOn(ctx.prisma, "$queryRaw");
    const r = (await ctx.service.listar({ q: "100%_x'; DROP TABLE" })) as any;
    expect(r.total).toBe(0);
    const sql = bruto.mock.calls[0][0] as any;
    expect(sql.values[0]).toBe("%100\\%\\_x'; DROP TABLE%");
    expect(sql.strings.join("?")).not.toContain("DROP");
  });

  it("tamanho maximo 100", async () => {
    const ctx = criarContexto();
    await semear(ctx);
    const r = (await ctx.service.listar({ tamanho: 500 })) as any;
    expect(r.tamanho).toBe(100);
  });
});

describe("PropostasService - assinantes e apoio", () => {
  it("listarAssinantesRecentes devolve trios distintos do mais recente ao mais antigo, ate 10", async () => {
    const ctx = criarContexto();
    const base = Date.parse("2026-11-01T12:00:00Z");
    for (let i = 1; i <= 14; i++) {
      await ctx.prisma.proposta.create({
        data: {
          assinanteNome: `Assinante ${i % 12}`,
          assinanteCargo: "Diretor",
          assinanteCpf: `0000000000${i % 12}`,
          atualizadoEm: new Date(base + i * 60000),
        },
      });
    }
    await ctx.prisma.proposta.create({ data: { atualizadoEm: new Date(base + 99 * 60000) } });
    const r = (await ctx.service.listarAssinantesRecentes()) as any[];
    expect(r).toHaveLength(10);
    expect(r[0]).toEqual({ nome: "Assinante 2", cargo: "Diretor", cpf: "00000000002" });
    expect(new Set(r.map((a) => `${a.nome}|${a.cargo}|${a.cpf}`)).size).toBe(10);
  });

  it("buscarProdutos delega a buscarProdutosProposta", async () => {
    const ctx = criarContexto();
    ctx.athosOrcamento.buscarProdutosProposta.mockResolvedValueOnce([produto()]);
    const r = await ctx.service.buscarProdutos("caneta", 5);
    expect(ctx.athosOrcamento.buscarProdutosProposta).toHaveBeenCalledWith("caneta", 5);
    expect(r).toEqual([produto()]);
  });

  it("buscarCliente delega a buscarClienteParaProposta e responde 404 quando null", async () => {
    const ctx = criarContexto();
    ctx.athos.buscarClienteParaProposta.mockResolvedValueOnce({ idcliente: 5, razaoSocial: "X" });
    expect(await ctx.service.buscarCliente(5)).toMatchObject({ razaoSocial: "X" });
    ctx.athos.buscarClienteParaProposta.mockResolvedValueOnce(null);
    await esperarErro(ctx.service.buscarCliente(6), "CLIENTE_INEXISTENTE", 404);
  });
});

describe("calcularAssinaturaDetalhe - tabela de motivos calculada na leitura (Fase 57, D-02, D-07, D-08, D-14)", () => {
  const DESLIGADA: EstadoAssinaturaServidor = { ativa: false, assinavel: false, motivo: "Assinatura digital desligada no servidor.", avisoCertificado: null };
  const SEM_CERT: EstadoAssinaturaServidor = { ativa: true, assinavel: false, motivo: "Certificado A1 nao configurado no servidor.", avisoCertificado: null };
  const INVALIDA: EstadoAssinaturaServidor = { ativa: true, assinavel: false, motivo: "Nao foi possivel assinar: certificado A1 vencido.", avisoCertificado: null };
  const PRONTA: EstadoAssinaturaServidor = { ativa: true, assinavel: true, motivo: null, avisoCertificado: null };
  const PRONTA_VENCENDO: EstadoAssinaturaServidor = { ativa: true, assinavel: true, motivo: null, avisoCertificado: "Certificado A1 vence em 12 dia(s)." };

  const RASCUNHO = { status: "RASCUNHO", numeroProposta: null, pdfObjectName: null, pdfAssinado: false };
  const EMITIDA_SEM_PDF = { status: "ENVIADA", numeroProposta: 1, pdfObjectName: null, pdfAssinado: false };
  const EMITIDA_NAO_ASSINADA = { status: "ENVIADA", numeroProposta: 1, pdfObjectName: "propostas/1.pdf", pdfAssinado: false };
  const EMITIDA_ASSINADA = { status: "ENVIADA", numeroProposta: 1, pdfObjectName: "propostas/1.pdf", pdfAssinado: true };

  it("textos fixos exatos", () => {
    expect(MOTIVO_PDF_AINDA_NAO_GERADO).toBe("O PDF assinado ainda nao foi gerado; ao baixar, o sistema tenta gerar e assinar de novo.");
    expect(MOTIVO_EMITIDA_ANTES_DA_ASSINATURA).toBe("Proposta emitida antes da assinatura digital; o arquivo guardado nao e reescrito.");
  });

  const casos: Array<[string, Parameters<typeof calcularAssinaturaDetalhe>[0], EstadoAssinaturaServidor | null, boolean, string | null, string | null]> = [
    ["arquivo assinado: sem motivo, mesmo com servidor desligado", EMITIDA_ASSINADA, DESLIGADA, true, null, null],
    ["arquivo assinado e certificado vencendo: so o aviso", EMITIDA_ASSINADA, PRONTA_VENCENDO, true, null, "Certificado A1 vence em 12 dia(s)."],
    ["sem estado (indisponivel): nunca gera motivo", EMITIDA_NAO_ASSINADA, null, false, null, null],
    ["rascunho com assinatura desligada: sem aviso antecipado", RASCUNHO, DESLIGADA, false, null, null],
    ["rascunho com assinatura pronta: sem motivo", RASCUNHO, PRONTA, false, null, null],
    ["rascunho ativo sem certificado: aviso antecipado", RASCUNHO, SEM_CERT, false, SEM_CERT.motivo, null],
    ["rascunho ativo com certificado invalido: aviso antecipado", RASCUNHO, INVALIDA, false, INVALIDA.motivo, null],
    ["emitida sem PDF guardado e ativa e assinavel (D-08): tenta de novo ao baixar", EMITIDA_SEM_PDF, PRONTA, false, MOTIVO_PDF_AINDA_NAO_GERADO, null],
    ["emitida sem PDF guardado e certificado vencendo: frase D-08 mais aviso", EMITIDA_SEM_PDF, PRONTA_VENCENDO, false, MOTIVO_PDF_AINDA_NAO_GERADO, "Certificado A1 vence em 12 dia(s)."],
    ["emitida sem PDF guardado e certificado invalido: motivo do servidor", EMITIDA_SEM_PDF, INVALIDA, false, INVALIDA.motivo, null],
    ["emitida sem PDF guardado e ativa sem certificado: motivo do servidor", EMITIDA_SEM_PDF, SEM_CERT, false, SEM_CERT.motivo, null],
    ["emitida sem PDF guardado e desligada: sem motivo", EMITIDA_SEM_PDF, DESLIGADA, false, null, null],
    ["arquivo nao assinado e servidor desligado (D-02)", EMITIDA_NAO_ASSINADA, DESLIGADA, false, "Assinatura digital desligada no servidor.", null],
    ["arquivo nao assinado e ativa sem certificado (D-02)", EMITIDA_NAO_ASSINADA, SEM_CERT, false, "Certificado A1 nao configurado no servidor.", null],
    ["arquivo nao assinado e certificado invalido", EMITIDA_NAO_ASSINADA, INVALIDA, false, "Nao foi possivel assinar: certificado A1 vencido.", null],
    ["arquivo nao assinado com servidor pronto: emitida antes da assinatura (D-07)", EMITIDA_NAO_ASSINADA, PRONTA, false, MOTIVO_EMITIDA_ANTES_DA_ASSINATURA, null],
    ["arquivo nao assinado, pronto e vencendo: D-07 mais aviso (D-09)", EMITIDA_NAO_ASSINADA, PRONTA_VENCENDO, false, MOTIVO_EMITIDA_ANTES_DA_ASSINATURA, "Certificado A1 vence em 12 dia(s)."],
    ["proposta legada (so idorcamentoAthos) com arquivo nao assinado conta como emitida", { status: "ENVIADA", numeroProposta: null, idorcamentoAthos: 777, pdfObjectName: "p.pdf", pdfAssinado: false }, PRONTA, false, MOTIVO_EMITIDA_ANTES_DA_ASSINATURA, null],
    ["status LANCANDO nao conta como emitida", { status: "LANCANDO", numeroProposta: null, pdfObjectName: null, pdfAssinado: false }, PRONTA, false, null, null],
  ];

  it.each(casos)("%s", (_nome, proposta, estado, assinado, motivo, aviso) => {
    expect(calcularAssinaturaDetalhe(proposta, estado)).toEqual({ assinado, motivo, avisoCertificado: aviso });
  });

  it("avisoCertificado so aparece com a assinatura ativa", () => {
    const estranho: EstadoAssinaturaServidor = { ativa: false, assinavel: false, motivo: "x", avisoCertificado: "Certificado A1 vence em 3 dia(s)." };
    expect(calcularAssinaturaDetalhe(EMITIDA_NAO_ASSINADA, estranho).avisoCertificado).toBeNull();
  });
});

describe("PropostasService.obter e listar - assinatura digital (Fase 57, D-10, D-14)", () => {
  const PRONTA: EstadoAssinaturaServidor = { ativa: true, assinavel: true, motivo: null, avisoCertificado: null };

  /** Semeia direto no fake uma proposta emitida pelo gerar local (numero proprio, PDF guardado). */
  async function semearEmitida(ctx: Ctx, o: { pdfAssinado?: boolean; pdfObjectName?: string | null } = {}) {
    const criada: any = await ctx.prisma.proposta.create({
      data: {
        status: "ENVIADA",
        numeroProposta: 1,
        idclienteAthos: null,
        clienteOverride: { razaoSocial: "ORGAO DIGITADO" },
        totalValor: "7.00",
        enviadaEm: new Date("2026-11-28T10:00:00Z"),
        pdfObjectName: o.pdfObjectName === undefined ? "propostas/P-0001.pdf" : o.pdfObjectName,
        pdfSnapshot: { versao: 1, banco: {}, empresa: {}, template: { origem: "EMPACOTADO", source: "<html></html>" } },
        pdfAssinado: o.pdfAssinado ?? false,
      },
    });
    return criada.id as string;
  }

  it("proposta assinada: pdfAssinado e assinatura.assinado true, sem motivo", async () => {
    const ctx = criarContexto();
    (ctx.propostasPdf as any).estadoAssinatura = jest.fn().mockReturnValue(PRONTA);
    const id = await semearEmitida(ctx, { pdfAssinado: true });

    const det = await ctx.service.obter(id);

    expect(det.pdfAssinado).toBe(true);
    expect(det.assinatura).toEqual({ assinado: true, motivo: null, avisoCertificado: null });
  });

  it("arquivo sem assinatura com servidor pronto: motivo 'emitida antes da assinatura' (D-07)", async () => {
    const ctx = criarContexto();
    (ctx.propostasPdf as any).estadoAssinatura = jest.fn().mockReturnValue(PRONTA);
    const id = await semearEmitida(ctx, { pdfAssinado: false });

    const det = await ctx.service.obter(id);

    expect(det.pdfAssinado).toBe(false);
    expect(det.assinatura).toEqual({
      assinado: false,
      motivo: "Proposta emitida antes da assinatura digital; o arquivo guardado nao e reescrito.",
      avisoCertificado: null,
    });
  });

  it("o motivo acompanha o servidor a cada leitura (nada e guardado): liga a flag e o motivo muda", async () => {
    const ctx = criarContexto();
    const estado = jest.fn().mockReturnValue({ ativa: false, assinavel: false, motivo: "Assinatura digital desligada no servidor.", avisoCertificado: null });
    (ctx.propostasPdf as any).estadoAssinatura = estado;
    const id = await semearEmitida(ctx, { pdfAssinado: false });

    expect((await ctx.service.obter(id)).assinatura.motivo).toBe("Assinatura digital desligada no servidor.");
    estado.mockReturnValue(PRONTA);
    expect((await ctx.service.obter(id)).assinatura.motivo).toBe(MOTIVO_EMITIDA_ANTES_DA_ASSINATURA);
  });

  it("certificado perto do vencimento: avisoCertificado traz a frase do servidor (D-09)", async () => {
    const ctx = criarContexto();
    (ctx.propostasPdf as any).estadoAssinatura = jest.fn().mockReturnValue({ ...PRONTA, avisoCertificado: "Certificado A1 vence em 12 dia(s)." });
    const id = await semearEmitida(ctx, { pdfAssinado: true });

    const det = await ctx.service.obter(id);

    expect(det.assinatura.avisoCertificado).toBe("Certificado A1 vence em 12 dia(s).");
  });

  it("estadoAssinatura ausente no mock: o detalhe resolve com motivo e aviso nulos", async () => {
    const ctx = criarContexto();
    expect((ctx.propostasPdf as any).estadoAssinatura).toBeUndefined();
    const id = await semearEmitida(ctx, { pdfAssinado: false });

    const det = await ctx.service.obter(id);

    expect(det.assinatura).toEqual({ assinado: false, motivo: null, avisoCertificado: null });
  });

  it("estadoAssinatura lanca: o detalhe resolve com motivo e aviso nulos", async () => {
    const ctx = criarContexto();
    (ctx.propostasPdf as any).estadoAssinatura = jest.fn().mockImplementation(() => {
      throw new Error("falha de configuracao -----BEGIN " + "PRIVATE KEY-----");
    });
    const id = await semearEmitida(ctx, { pdfAssinado: false });

    const det = await ctx.service.obter(id);

    expect(det.assinatura).toEqual({ assinado: false, motivo: null, avisoCertificado: null });
    expect(JSON.stringify(det)).not.toContain("PRIVATE KEY");
  });

  it("o detalhe serializado nao contem marcador PEM nem pdfSnapshot", async () => {
    const ctx = criarContexto();
    (ctx.propostasPdf as any).estadoAssinatura = jest.fn().mockReturnValue({
      ativa: true,
      assinavel: false,
      motivo: "Nao foi possivel assinar: certificado A1 vencido.",
      avisoCertificado: null,
    });
    const id = await semearEmitida(ctx, { pdfAssinado: false });

    const texto = JSON.stringify(await ctx.service.obter(id));

    expect(texto).not.toMatch(/-----BEGIN/);
    expect(texto).not.toContain("pdfSnapshot");
  });

  it("rascunho novo nao consulta o estado da assinatura e traz assinatura sem motivo", async () => {
    const ctx = criarContexto();
    const estado = jest.fn().mockReturnValue(PRONTA);
    (ctx.propostasPdf as any).estadoAssinatura = estado;

    const rascunho = await ctx.service.criarRascunho({});

    expect(rascunho.pdfAssinado).toBe(false);
    expect(rascunho.assinatura).toEqual({ assinado: false, motivo: null, avisoCertificado: null });
    expect(estado).not.toHaveBeenCalled();
  });

  it("listar traz pdfAssinado de cada linha e nao consulta o estado da assinatura", async () => {
    const ctx = criarContexto();
    const estado = jest.fn().mockReturnValue(PRONTA);
    (ctx.propostasPdf as any).estadoAssinatura = estado;
    const assinada = await semearEmitida(ctx, { pdfAssinado: true });
    const antiga = await semearEmitida(ctx, { pdfAssinado: false });

    const lista = await ctx.service.listar({} as any);

    const porId = new Map(lista.itens.map((i) => [i.id, i]));
    expect(porId.get(assinada)?.pdfAssinado).toBe(true);
    expect(porId.get(antiga)?.pdfAssinado).toBe(false);
    expect(estado).not.toHaveBeenCalled();
  });
});

describe("PropostasService - preco unitario final com 3 casas (D-01, D-02a, D-03a)", () => {
  it("base do Athos 3.456 x 2 mantem o preco em milesimos e arredonda so o total da linha (6.912 -> 6.91)", async () => {
    const ctx = criarContexto();
    const { id, det } = await comItem(ctx, { preco: "3.456" }, 2);
    expect(det.itens[0].precoUnitario).toBe("3.456");
    expect(det.itens[0].totalLinha).toBe("6.91");
    const obtido = await ctx.service.obter(id);
    expect(obtido.itens[0].precoUnitario).toBe("3.456");
    expect(obtido.total).toBe("6.91");
  });

  it("ajuste VALOR 0.125 com quantidade 3 guarda 0.125 e a linha vale 0.38 (0.375 half-up)", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx, { preco: "3.500" }, 3);
    const det = await ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "VALOR", valor: 0.125 } });
    expect(det.itens[0].precoUnitario).toBe("0.125");
    expect(det.itens[0].ajuste).toEqual({ tipo: "VALOR", valor: "0.125" });
    expect(det.itens[0].totalLinha).toBe("0.38");
    expect(det.total).toBe("0.38");
  });

  it("duas linhas de 0.125 x 1 valem 0.13 cada e o total e a soma das linhas arredondadas (0.26, nao 0.25)", async () => {
    const ctx = criarContexto();
    const criado = await ctx.service.criarRascunho({});
    const ids: string[] = [];
    for (const idproduto of [1, 2]) {
      ctx.athosOrcamento.obterProdutoProposta.mockResolvedValueOnce(produto({ idproduto, preco: "3.500" }));
      const det = await ctx.service.adicionarItem(criado.id, { idproduto, quantidade: 1 });
      ids.push(det.itens[det.itens.length - 1].id);
    }
    for (const itemId of ids) {
      await ctx.service.atualizarItem(criado.id, itemId, { ajuste: { tipo: "VALOR", valor: 0.125 } });
    }
    const det = await ctx.service.obter(criado.id);
    expect(det.itens.map((i) => i.precoUnitario)).toEqual(["0.125", "0.125"]);
    expect(det.itens.map((i) => i.totalLinha)).toEqual(["0.13", "0.13"]);
    expect(det.total).toBe("0.26");
  });

  it("MARGEM 10% sobre custo 1.234 vira 1.358 (ceil no milesimo, sem arredondar ao centavo)", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx, { preco: "5.000", custoUnitario: "1.234" });
    const det = await ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "MARGEM", valor: 10 } });
    expect(det.itens[0].precoUnitario).toBe("1.358");
  });

  it("ajuste VALOR com 4 casas (0.1255) responde VALOR_INVALIDO 422 e nao altera o item nem o total", async () => {
    const ctx = criarContexto();
    const { id, itemId } = await comItem(ctx, { preco: "3.456" }, 2);
    const antes = { ...ctx.prisma._itens[0] };
    await esperarErro(ctx.service.atualizarItem(id, itemId, { ajuste: { tipo: "VALOR", valor: 0.1255 } }), "VALOR_INVALIDO", 422);
    expect(ctx.prisma._itens[0].precoUnitario).toBe(antes.precoUnitario);
    expect(ctx.prisma._itens[0].totalLinha).toBe(antes.totalLinha);
    expect(ctx.prisma._itens[0].ajusteTipo ?? null).toBe(antes.ajusteTipo ?? null);
    const det = await ctx.service.obter(id);
    expect(det.itens[0].precoUnitario).toBe("3.456");
    expect(det.total).toBe("6.91");
  });
});
