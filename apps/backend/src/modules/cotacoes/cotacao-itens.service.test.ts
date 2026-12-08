/**
 * Itens da cotacao (Fase 61, plano 61-06): atalho do Athos, itens avulsos, codigos estaveis, regras de quantidade
 * e associacao de produto. Prisma em memoria; o Athos e um stub que expoe SOMENTE metodos de leitura (uma tentativa
 * de escrita lancaria TypeError). Nenhum teste acessa banco real.
 */
import { PrismaService } from "../database/prisma.service";
import { AthosOrcamentoService, OrcamentoAthosError } from "../integrations/athos/athos-orcamento.service";
import type { ProdutoPropostaResultado } from "../integrations/athos/athos-orcamento.service";
import { criarPrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import type { PrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import { CotacaoItensService, interpretarQuantidade } from "./cotacao-itens.service";
import { CotacaoError } from "./cotacoes.errors";

function produto(extra: Partial<ProdutoPropostaResultado> = {}): ProdutoPropostaResultado {
  return {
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
    ...extra,
  };
}

interface Cenario {
  prisma: PrismaCotacaoFake;
  athos: { obterProdutoProposta: jest.Mock; buscarProdutosProposta: jest.Mock };
  service: CotacaoItensService;
}

function montar(): Cenario {
  const prisma = criarPrismaCotacaoFake();
  // Somente leitura: qualquer outro metodo (criarOrcamento etc.) nao existe e lancaria TypeError.
  const athos = {
    obterProdutoProposta: jest.fn<Promise<ProdutoPropostaResultado | null>, [number]>(async () => produto()),
    buscarProdutosProposta: jest.fn<Promise<ProdutoPropostaResultado[]>, [string, number?]>(async () => [produto()]),
  };
  const service = new CotacaoItensService(
    prisma as unknown as PrismaService,
    athos as unknown as AthosOrcamentoService,
  );
  return { prisma, athos, service };
}

async function semearCotacao(prisma: PrismaCotacaoFake, status = "RASCUNHO", numero = 1): Promise<string> {
  const c = await prisma.cotacao.create({ data: { numeroCotacao: numero, status } });
  return c.id as string;
}

async function erroDe(promessa: Promise<unknown>): Promise<CotacaoError> {
  try {
    await promessa;
  } catch (e) {
    expect(e).toBeInstanceOf(CotacaoError);
    return e as CotacaoError;
  }
  throw new Error("esperava um CotacaoError, mas a chamada resolveu");
}

describe("interpretarQuantidade", () => {
  it.each([
    ["10", "10.000"],
    ["2,5", "2.500"],
    ["2.5", "2.500"],
    ["1.234,5", "1234.500"],
    ["1.234.567", "1234567.000"],
    ["0,001", "0.001"],
    ["007", "7.000"],
    ["999999999.999", "999999999.999"],
    [" 3 ", "3.000"],
    [4.25, "4.250"],
  ])("aceita %p e devolve %p", (entrada, esperado) => {
    expect(interpretarQuantidade(entrada)).toBe(esperado);
  });

  it.each(["0", "0,000", "-1", "-2,5", "1,2345", "1.2345", "1.000.000.000", "999999999,9991", "abc", "", "  ", "1,2,3", "1..2", "12a", "1.23.4,5"])(
    "recusa %p com 422 VALOR_INVALIDO",
    (entrada) => {
      let erro: unknown;
      try {
        interpretarQuantidade(entrada);
      } catch (e) {
        erro = e;
      }
      expect(erro).toBeInstanceOf(CotacaoError);
      expect((erro as CotacaoError).codigo).toBe("VALOR_INVALIDO");
      expect((erro as CotacaoError).getStatus()).toBe(422);
    },
  );

  it("recusa valor nao textual e numero nao finito", () => {
    expect(() => interpretarQuantidade(undefined)).toThrow(CotacaoError);
    expect(() => interpretarQuantidade(null)).toThrow(CotacaoError);
    expect(() => interpretarQuantidade(Number.NaN)).toThrow(CotacaoError);
  });

  it("produto sem fracionamento: inteiro passa, fracao e 422 QUANTIDADE_FRACIONADA", () => {
    expect(interpretarQuantidade("3", false)).toBe("3.000");
    expect(interpretarQuantidade("3,000", false)).toBe("3.000");
    let erro: CotacaoError | undefined;
    try {
      interpretarQuantidade("2,5", false);
    } catch (e) {
      erro = e as CotacaoError;
    }
    expect(erro?.codigo).toBe("QUANTIDADE_FRACIONADA");
    expect(erro?.getStatus()).toBe(422);
  });
});

describe("CotacaoItensService.adicionar", () => {
  it("item do Athos: copia nomeAthos, nome, unidade, codigo de barras e fracionamento; quantidade com 3 casas", async () => {
    const { prisma, athos, service } = montar();
    athos.obterProdutoProposta.mockResolvedValue(produto({ unidade: "CX", permiteFracionar: false, codigoBarra: "789" }));
    const id = await semearCotacao(prisma);

    const item = await service.adicionar(id, { idproduto: 10, quantidade: "3" });

    expect(athos.obterProdutoProposta).toHaveBeenCalledWith(10);
    expect(item).toMatchObject({
      codigo: "I01",
      sequencia: 1,
      idprodutoAthos: 10,
      nomeAthos: "CANETA ESFEROGRAFICA AZUL BIC",
      nome: "CANETA ESFEROGRAFICA AZUL BIC",
      unidade: "CX",
      quantidade: "3.000",
      permiteFracionar: false,
      codigoBarra: "789",
      observacao: null,
      avulso: false,
    });
    expect(Object.keys(item).sort()).toEqual(
      ["avulso", "codigo", "codigoBarra", "id", "idprodutoAthos", "nome", "nomeAthos", "observacao", "permiteFracionar", "quantidade", "sequencia", "unidade"],
    );
    expect(prisma._tabelas.cotacaoItem[0].quantidade).toBe("3.000");
  });

  it("produto inexistente ou inativo no Athos: 404 PRODUTO_INEXISTENTE e nada e gravado", async () => {
    const { prisma, athos, service } = montar();
    athos.obterProdutoProposta.mockResolvedValue(null);
    const id = await semearCotacao(prisma);

    const erro = await erroDe(service.adicionar(id, { idproduto: 999, quantidade: "1" }));
    expect(erro.codigo).toBe("PRODUTO_INEXISTENTE");
    expect(erro.getStatus()).toBe(404);
    expect(prisma._tabelas.cotacaoItem).toHaveLength(0);
    expect(prisma._tabelas.cotacao[0].contadorItem).toBe(0);
  });

  it("item avulso: nome aparado, unidade padrao UN, sem Athos, sem idprodutoAthos", async () => {
    const { prisma, athos, service } = montar();
    const id = await semearCotacao(prisma);

    const item = await service.adicionar(id, { nome: "  Papel sulfite A4  ", quantidade: "2,5", observacao: " resma " });

    expect(item).toMatchObject({
      codigo: "I01",
      idprodutoAthos: null,
      nomeAthos: null,
      nome: "Papel sulfite A4",
      unidade: "UN",
      quantidade: "2.500",
      permiteFracionar: true,
      codigoBarra: null,
      observacao: "resma",
      avulso: true,
    });
    expect(athos.obterProdutoProposta).not.toHaveBeenCalled();
  });

  it("avulso com unidade informada: aparada e em maiusculas, ate 10 caracteres", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);
    const item = await service.adicionar(id, { nome: "Fita", unidade: " rolo ", quantidade: "1" });
    expect(item.unidade).toBe("ROLO");
    expect((await erroDe(service.adicionar(id, { nome: "Fita", unidade: "ABCDEFGHIJK", quantidade: "1" }))).codigo).toBe("VALOR_INVALIDO");
  });

  it("exige exatamente um entre idproduto e nome", async () => {
    const { prisma, athos, service } = montar();
    const id = await semearCotacao(prisma);

    expect((await erroDe(service.adicionar(id, { quantidade: "1" }))).codigo).toBe("VALOR_INVALIDO");
    expect((await erroDe(service.adicionar(id, { idproduto: 10, nome: "Caneta", quantidade: "1" }))).codigo).toBe("VALOR_INVALIDO");
    expect((await erroDe(service.adicionar(id, { nome: "   ", quantidade: "1" }))).codigo).toBe("VALOR_INVALIDO");
    expect((await erroDe(service.adicionar(id, { nome: "x".repeat(201), quantidade: "1" }))).codigo).toBe("VALOR_INVALIDO");
    expect(athos.obterProdutoProposta).not.toHaveBeenCalled();
    expect(prisma._tabelas.cotacaoItem).toHaveLength(0);
  });

  it("quantidade e obrigatoria e validada nas duas formas", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);

    for (const quantidade of ["", "abc", "0", "-3", "1,2345"]) {
      expect((await erroDe(service.adicionar(id, { nome: "Item", quantidade }))).codigo).toBe("VALOR_INVALIDO");
      expect((await erroDe(service.adicionar(id, { idproduto: 10, quantidade }))).codigo).toBe("VALOR_INVALIDO");
    }
    expect((await erroDe(service.adicionar(id, { nome: "Item", quantidade: undefined as unknown as string }))).codigo).toBe("VALOR_INVALIDO");
    expect(prisma._tabelas.cotacaoItem).toHaveLength(0);
  });

  it("produto sem fracionamento recusa quantidade nao inteira com 422 QUANTIDADE_FRACIONADA", async () => {
    const { prisma, athos, service } = montar();
    athos.obterProdutoProposta.mockResolvedValue(produto({ permiteFracionar: false }));
    const id = await semearCotacao(prisma);

    const erro = await erroDe(service.adicionar(id, { idproduto: 10, quantidade: "2,5" }));
    expect(erro.codigo).toBe("QUANTIDADE_FRACIONADA");
    expect(erro.getStatus()).toBe(422);
    expect((await service.adicionar(id, { idproduto: 10, quantidade: "2" })).quantidade).toBe("2.000");
  });

  it("codigos I01, I02, I03 em sequencia e o codigo removido nunca volta (apos remover I02 vem I04)", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);

    const a = await service.adicionar(id, { nome: "A", quantidade: "1" });
    const b = await service.adicionar(id, { nome: "B", quantidade: "1" });
    const c = await service.adicionar(id, { nome: "C", quantidade: "1" });
    expect([a.codigo, b.codigo, c.codigo]).toEqual(["I01", "I02", "I03"]);

    await service.remover(id, b.id);
    const d = await service.adicionar(id, { nome: "D", quantidade: "1" });
    expect(d.codigo).toBe("I04");
    expect(d.sequencia).toBe(4);
    expect(prisma._tabelas.cotacaoItem.map((i) => i.codigo)).toEqual(["I01", "I03", "I04"]);
    expect(prisma._tabelas.cotacao[0].contadorItem).toBe(4);
  });

  it("duas adicoes simultaneas recebem codigos distintos", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);

    const [x, y] = await Promise.all([
      service.adicionar(id, { nome: "X", quantidade: "1" }),
      service.adicionar(id, { idproduto: 10, quantidade: "1" }),
    ]);

    expect(new Set([x.codigo, y.codigo])).toEqual(new Set(["I01", "I02"]));
    expect(prisma._tabelas.cotacaoItem).toHaveLength(2);
  });

  it("o 201o item e 422 LIMITE_ITENS; o contador de outra cotacao nao interfere", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);
    const outra = await semearCotacao(prisma, "RASCUNHO", 2);
    for (let i = 1; i <= 200; i++) {
      await prisma.cotacaoItem.create({
        data: { cotacaoId: id, codigo: `I${String(i).padStart(2, "0")}`, sequencia: i, nome: `Item ${i}`, quantidade: "1.000" },
      });
    }
    await prisma.cotacao.update({ where: { id }, data: { contadorItem: 200 } });

    const erro = await erroDe(service.adicionar(id, { nome: "Item 201", quantidade: "1" }));
    expect(erro.codigo).toBe("LIMITE_ITENS");
    expect(erro.getStatus()).toBe(422);
    expect(prisma._tabelas.cotacaoItem).toHaveLength(200);
    expect((await service.adicionar(outra, { nome: "Ok", quantidade: "1" })).codigo).toBe("I01");
  });

  it("so RASCUNHO e ABERTA aceitam alteracao; FECHADA e CANCELADA sao 409 COTACAO_NAO_EDITAVEL em todas as acoes", async () => {
    const { prisma, service } = montar();
    const rascunho = await semearCotacao(prisma, "RASCUNHO", 1);
    const aberta = await semearCotacao(prisma, "ABERTA", 2);
    expect((await service.adicionar(rascunho, { nome: "A", quantidade: "1" })).codigo).toBe("I01");
    expect((await service.adicionar(aberta, { nome: "A", quantidade: "1" })).codigo).toBe("I01");

    for (const [status, numero] of [["FECHADA", 3], ["CANCELADA", 4]] as const) {
      const id = await semearCotacao(prisma, status, numero);
      const item = await prisma.cotacaoItem.create({ data: { cotacaoId: id, codigo: "I01", sequencia: 1, nome: "Item", quantidade: "1.000" } });
      const falhas = [
        service.adicionar(id, { nome: "B", quantidade: "1" }),
        service.atualizar(id, item.id, { nome: "Novo" }),
        service.remover(id, item.id),
        service.associarProduto(id, item.id, 10),
        service.associarProduto(id, item.id, null),
      ];
      for (const f of falhas) {
        const erro = await erroDe(f);
        expect(erro.codigo).toBe("COTACAO_NAO_EDITAVEL");
        expect(erro.getStatus()).toBe(409);
      }
      expect(prisma._tabelas.cotacaoItem.find((i) => i.id === item.id)?.nome).toBe("Item");
    }
  });

  it("cotacao inexistente: 404 COTACAO_NAO_ENCONTRADA", async () => {
    const { service } = montar();
    const erro = await erroDe(service.adicionar("6f0f3a52-5c6e-4f43-8d3a-0f7a2f5b9c11", { nome: "A", quantidade: "1" }));
    expect(erro.codigo).toBe("COTACAO_NAO_ENCONTRADA");
    expect(erro.getStatus()).toBe(404);
  });

  it("erros do Athos propagam sem alteracao", async () => {
    const { prisma, athos, service } = montar();
    const falha = new OrcamentoAthosError("ATHOS_INDISPONIVEL", "Athos fora do ar.", 503);
    athos.obterProdutoProposta.mockRejectedValue(falha);
    const id = await semearCotacao(prisma);
    await expect(service.adicionar(id, { idproduto: 10, quantidade: "1" })).rejects.toBe(falha);
    expect(prisma._tabelas.cotacaoItem).toHaveLength(0);
  });
});

describe("CotacaoItensService.atualizar e remover", () => {
  it("altera nome, unidade, quantidade e observacao; nomeAthos e idprodutoAthos ficam intactos e o Athos nao e chamado", async () => {
    const { prisma, athos, service } = montar();
    const id = await semearCotacao(prisma);
    const item = await service.adicionar(id, { idproduto: 10, quantidade: "1" });
    athos.obterProdutoProposta.mockClear();

    const novo = await service.atualizar(id, item.id, { nome: "  Caneta azul (marca preferida)  ", unidade: "cx", quantidade: "12,5", observacao: "urgente" });

    expect(novo).toMatchObject({
      nome: "Caneta azul (marca preferida)",
      unidade: "CX",
      quantidade: "12.500",
      observacao: "urgente",
      nomeAthos: "CANETA ESFEROGRAFICA AZUL BIC",
      idprodutoAthos: 10,
      codigoBarra: "7891234567895",
      codigo: "I01",
    });
    expect(athos.obterProdutoProposta).not.toHaveBeenCalled();
    expect(athos.buscarProdutosProposta).not.toHaveBeenCalled();
  });

  it("campos ausentes ficam como estavam e observacao vazia limpa o campo", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);
    const item = await service.adicionar(id, { nome: "Fita", quantidade: "5", observacao: "x" });

    const so = await service.atualizar(id, item.id, { quantidade: "6" });
    expect(so).toMatchObject({ nome: "Fita", unidade: "UN", quantidade: "6.000", observacao: "x" });
    expect((await service.atualizar(id, item.id, { observacao: "  " })).observacao).toBeNull();
  });

  it("recusa corpo vazio e valores invalidos com 422 VALOR_INVALIDO", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);
    const item = await service.adicionar(id, { nome: "Fita", quantidade: "5" });

    for (const dto of [{}, { nome: " " }, { nome: "x".repeat(201) }, { unidade: "" }, { unidade: "ABCDEFGHIJK" }, { quantidade: "0" }, { quantidade: "abc" }, { observacao: "o".repeat(501) }]) {
      expect((await erroDe(service.atualizar(id, item.id, dto))).codigo).toBe("VALOR_INVALIDO");
    }
    expect(prisma._tabelas.cotacaoItem[0]).toMatchObject({ nome: "Fita", quantidade: "5.000" });
  });

  it("item de produto sem fracionamento nao aceita quantidade fracionada ao editar", async () => {
    const { prisma, athos, service } = montar();
    athos.obterProdutoProposta.mockResolvedValue(produto({ permiteFracionar: false }));
    const id = await semearCotacao(prisma);
    const item = await service.adicionar(id, { idproduto: 10, quantidade: "2" });

    expect((await erroDe(service.atualizar(id, item.id, { quantidade: "1,5" }))).codigo).toBe("QUANTIDADE_FRACIONADA");
    expect((await service.atualizar(id, item.id, { quantidade: "4" })).quantidade).toBe("4.000");
  });

  it("item de outra cotacao e 404 ITEM_NAO_ENCONTRADO em atualizar, remover e associar", async () => {
    const { prisma, service } = montar();
    const a = await semearCotacao(prisma, "RASCUNHO", 1);
    const b = await semearCotacao(prisma, "RASCUNHO", 2);
    const itemDeB = await service.adicionar(b, { nome: "De B", quantidade: "1" });

    for (const f of [
      service.atualizar(a, itemDeB.id, { nome: "Invasao" }),
      service.remover(a, itemDeB.id),
      service.associarProduto(a, itemDeB.id, 10),
      service.atualizar(a, "6f0f3a52-5c6e-4f43-8d3a-0f7a2f5b9c11", { nome: "x" }),
    ]) {
      const erro = await erroDe(f);
      expect(erro.codigo).toBe("ITEM_NAO_ENCONTRADO");
      expect(erro.getStatus()).toBe(404);
    }
    expect(prisma._tabelas.cotacaoItem[0].nome).toBe("De B");
  });

  it("remover apaga o item e as respostas dele em cascata", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);
    const item = await service.adicionar(id, { nome: "A", quantidade: "1" });
    const forn = await prisma.cotacaoFornecedor.create({ data: { cotacaoId: id, codigo: "F01", nome: "Forn" } });
    await prisma.cotacaoResposta.create({ data: { cotacaoItemId: item.id, cotacaoFornecedorId: forn.id, precoUnitario: "1.5000", origem: "MANUAL" } });

    expect(await service.remover(id, item.id)).toEqual({ removido: true, codigo: "I01" });
    expect(prisma._tabelas.cotacaoItem).toHaveLength(0);
    expect(prisma._tabelas.cotacaoResposta).toHaveLength(0);
    expect(prisma._tabelas.cotacaoFornecedor).toHaveLength(1);
  });
});

describe("CotacaoItensService.associarProduto", () => {
  it("copia idprodutoAthos, nomeAthos, codigo de barras e fracionamento, mantem o nome do operador e preenche a unidade vazia", async () => {
    const { prisma, athos, service } = montar();
    athos.obterProdutoProposta.mockResolvedValue(produto({ idproduto: 77, descricao: "FITA ADESIVA 12MM", unidade: "RL", codigoBarra: "123", permiteFracionar: false }));
    const id = await semearCotacao(prisma);
    const item = await service.adicionar(id, { nome: "Fita do jeito do operador", quantidade: "3" });
    await prisma.cotacaoItem.update({ where: { id: item.id }, data: { unidade: null } });

    const novo = await service.associarProduto(id, item.id, 77);

    expect(novo).toMatchObject({
      idprodutoAthos: 77,
      nomeAthos: "FITA ADESIVA 12MM",
      nome: "Fita do jeito do operador",
      unidade: "RL",
      codigoBarra: "123",
      permiteFracionar: false,
      quantidade: "3.000",
      avulso: false,
    });
  });

  it("nao sobrescreve a unidade ja preenchida pelo operador", async () => {
    const { prisma, athos, service } = montar();
    athos.obterProdutoProposta.mockResolvedValue(produto({ unidade: "CX" }));
    const id = await semearCotacao(prisma);
    const item = await service.adicionar(id, { nome: "Caneta", unidade: "pct", quantidade: "1" });

    expect((await service.associarProduto(id, item.id, 10)).unidade).toBe("PCT");
  });

  it("associarProduto(null) limpa idprodutoAthos, nomeAthos e codigo de barras e mantem o nome", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);
    const item = await service.adicionar(id, { idproduto: 10, quantidade: "1" });
    await service.atualizar(id, item.id, { nome: "Nome do operador" });

    const novo = await service.associarProduto(id, item.id, null);
    expect(novo).toMatchObject({ idprodutoAthos: null, nomeAthos: null, codigoBarra: null, nome: "Nome do operador", avulso: true });
  });

  it("produto inexistente: 404 PRODUTO_INEXISTENTE e o item nao muda", async () => {
    const { prisma, athos, service } = montar();
    const id = await semearCotacao(prisma);
    const item = await service.adicionar(id, { nome: "Caneta", quantidade: "1" });
    athos.obterProdutoProposta.mockResolvedValue(null);

    expect((await erroDe(service.associarProduto(id, item.id, 5))).codigo).toBe("PRODUTO_INEXISTENTE");
    expect(prisma._tabelas.cotacaoItem[0]).toMatchObject({ idprodutoAthos: null, nomeAthos: null });
  });

  it("quantidade fracionada ja digitada impede associar a produto sem fracionamento", async () => {
    const { prisma, athos, service } = montar();
    const id = await semearCotacao(prisma);
    const item = await service.adicionar(id, { nome: "Fita", quantidade: "1,5" });
    athos.obterProdutoProposta.mockResolvedValue(produto({ permiteFracionar: false }));

    expect((await erroDe(service.associarProduto(id, item.id, 10))).codigo).toBe("QUANTIDADE_FRACIONADA");
    expect(prisma._tabelas.cotacaoItem[0].idprodutoAthos).toBeNull();
  });
});

describe("CotacaoItensService.buscarProdutos", () => {
  it("devolve apenas os campos de busca com preco de venda e sem custo", async () => {
    const { athos, service } = montar();
    athos.buscarProdutosProposta.mockResolvedValue([produto({ custoUnitario: "9.999", marca: "SECRETA", estoqueLoja: "55" })]);

    const lista = await service.buscarProdutos("caneta", 5);

    expect(athos.buscarProdutosProposta).toHaveBeenCalledWith("caneta", 5);
    expect(lista).toEqual([
      { idproduto: 10, descricao: "CANETA ESFEROGRAFICA AZUL BIC", referencia: "REF-10", codigoBarra: "7891234567895", unidade: "UN", permiteFracionar: true, preco: "2.500" },
    ]);
    expect(JSON.stringify(lista)).not.toContain("9.999");
  });

  it("erros do Athos propagam sem alteracao", async () => {
    const { athos, service } = montar();
    const falha = new OrcamentoAthosError("VALOR_INVALIDO", "Informe o texto de busca (q).", 400);
    athos.buscarProdutosProposta.mockRejectedValue(falha);
    await expect(service.buscarProdutos("")).rejects.toBe(falha);
  });
});

describe("garantia de somente leitura (COT-12, T-61-23)", () => {
  it("o stub do Athos so expoe leitura e nenhum fluxo de item o chama para escrever", async () => {
    const { prisma, athos, service } = montar();
    expect(Object.keys(athos).sort()).toEqual(["buscarProdutosProposta", "obterProdutoProposta"]);
    expect((athos as Record<string, unknown>).criarOrcamento).toBeUndefined();

    const id = await semearCotacao(prisma);
    const item = await service.adicionar(id, { idproduto: 10, quantidade: "2" });
    await service.atualizar(id, item.id, { nome: "Outro nome" });
    await service.associarProduto(id, item.id, 10);
    await service.associarProduto(id, item.id, null);
    await service.remover(id, item.id);
    await service.buscarProdutos("caneta");

    const chamadas = [...athos.obterProdutoProposta.mock.calls, ...athos.buscarProdutosProposta.mock.calls];
    expect(chamadas.length).toBeGreaterThan(0);
  });
});
