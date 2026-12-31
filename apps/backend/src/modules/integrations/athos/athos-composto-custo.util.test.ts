/**
 * Regras do recalculo de custo dos compostos (quick 261231-eto). Sem banco.
 */
import {
  casoDoDocumento,
  componente,
  ITEM,
  KIT,
  KIT_SUPERIOR,
  LinhaComposicaoFixture,
  LinhaProdutoFixture,
  produtoComCusto,
  produtoRow,
} from "./__fixtures__/composto.fixtures";
import {
  caixaParaNovaQuantidade,
  custoUnitarioItem,
  EntradaRecalculo,
  LinhaProdutoComposto,
  planejarRecalculo,
  PlanoRecalculo,
} from "./athos-composto-custo.util";

const mapa = (produtos: LinhaProdutoFixture[]) =>
  new Map(produtos.map((p) => [p.idproduto, p as unknown as LinhaProdutoComposto]));

/** Por padrao: composicao inalterada e a origem mudou de custo (nao e avaliada). */
function planejar(
  produtos: LinhaProdutoFixture[],
  composicao: LinhaComposicaoFixture[],
  opcoes: Partial<EntradaRecalculo> & { idprodutoOrigem: number },
): PlanoRecalculo {
  return planejarRecalculo({
    avaliarOrigem: false,
    composicaoAntes: composicao,
    composicaoDepois: composicao,
    produtos: mapa(produtos),
    ...opcoes,
  });
}

const mudou = (idprodutoOrigem: number, de: number, para: number) => ({
  idprodutoOrigem,
  custoOrigemAnterior: de,
  custoOrigemNovo: para,
});

const entrada = (plano: PlanoRecalculo, id: number) => {
  const encontrada = plano.entradas.find((e) => e.idproduto === id);
  if (!encontrada) throw new Error(`sem entrada para ${id}`);
  return encontrada;
};

const gravados = (plano: PlanoRecalculo) => plano.escritas.map((e) => e.idproduto);

const colunas = (plano: PlanoRecalculo, id: number) =>
  plano.escritas.find((e) => e.idproduto === id)?.colunas;

describe("planejarRecalculo", () => {
  describe("niveis", () => {
    it("dois niveis (caso do documento): 8.000 e 8.457, de baixo para cima", () => {
      const { produtos, composicao } = casoDoDocumento();

      const plano = planejar(produtos, composicao, mudou(ITEM, 3, 4));

      expect(plano.entradas.map((e) => [e.idproduto, e.status, e.custoNovo])).toEqual([
        [KIT, "atualizar", 8],
        [KIT_SUPERIOR, "atualizar", 8.457],
      ]);
      expect(gravados(plano)).toEqual([KIT, KIT_SUPERIOR]);
      expect(entrada(plano, KIT)).toMatchObject({
        custoAtual: 6,
        diferenca: 2,
        somaAnterior: 6,
        custoUnitarioAtual: 6,
        custoUnitarioNovo: 8,
        divergente: false,
        precos: [{ nivel: 1, preco: 30, margemAtual: 400, margemNova: 275 }],
        itens: [{ idproduto: ITEM, quantidade: 2, custoUnitario: 4, subtotal: 8 }],
        itensSemCusto: [],
        aguardando: [],
      });
      expect(colunas(plano, KIT_SUPERIOR)).toMatchObject({
        valorcustocaixa: 8.457,
        margemvenda1: 491.23,
      });
    });

    it("a ordem segue a composicao, nao o idproduto", () => {
      // O composto de baixo tem o maior id
      const produtos = [produtoComCusto(1, 1), produtoComCusto(900, 1), produtoComCusto(2, 1)];
      const composicao = [componente(2, 900), componente(900, 1)];

      const plano = planejar(produtos, composicao, mudou(1, 1, 5));

      expect(gravados(plano)).toEqual([900, 2]);
      expect(entrada(plano, 2).custoNovo).toBe(5);
    });

    it("diamante: o composto do topo aparece uma vez, com os dois custos novos", () => {
      const produtos = [
        produtoComCusto(1, 1),
        produtoComCusto(10, 1),
        produtoComCusto(20, 2),
        produtoComCusto(5, 3),
      ];
      const composicao = [
        componente(5, 10),
        componente(5, 20),
        componente(10, 1, 1),
        componente(20, 1, 2),
      ];

      const plano = planejar(produtos, composicao, mudou(1, 1, 2));

      expect(plano.entradas.map((e) => e.idproduto)).toEqual([10, 20, 5]);
      expect(entrada(plano, 5)).toMatchObject({ status: "atualizar", custoNovo: 6 });
    });

    it("linhas repetidas do mesmo par sao somadas", () => {
      const produtos = [produtoComCusto(1, 1), produtoComCusto(10, 3)];
      const composicao = [componente(10, 1, 1), componente(10, 1, 2)];

      const plano = planejar(produtos, composicao, mudou(1, 1, 2));

      expect(entrada(plano, 10)).toMatchObject({ somaAnterior: 3, custoNovo: 6 });
      expect(entrada(plano, 10).itens).toHaveLength(2);
    });

    it("linha sem master e ignorada", () => {
      const produtos = [produtoComCusto(1, 1), produtoComCusto(10, 1)];
      const composicao = [componente(10, 1), componente(null, 1)];

      const plano = planejar(produtos, composicao, mudou(1, 1, 2));

      expect(plano.entradas.map((e) => e.idproduto)).toEqual([10]);
    });
  });

  describe("quantidadecaixa", () => {
    it("o custo da caixa e a soma x quantidadecaixa", () => {
      const produtos = [produtoComCusto(1, 0.25), produtoComCusto(10, 5, {}, 10)];
      const composicao = [componente(10, 1, 2)];

      const plano = planejar(produtos, composicao, mudou(1, 0.25, 0.3));

      expect(colunas(plano, 10)).toMatchObject({
        valorcustocaixa: 6,
        valorcustounitario: 0.6,
        custorealcaixa: 6,
        custorealunitario: 0.6,
      });
      expect(entrada(plano, 10)).toMatchObject({
        quantidadecaixa: 10,
        custoAtual: 5,
        custoNovo: 6,
        custoUnitarioNovo: 0.6,
      });
    });

    it("o composto acima recebe o custo real unitario, com os impostos do de baixo", () => {
      const produtos = [
        produtoComCusto(1, 0.25),
        produtoComCusto(10, 5, { ipi: "10.00", custorealcaixa: "5.500", custorealunitario: "0.550" }, 10),
        produtoComCusto(20, 0.55),
      ];
      const composicao = [componente(10, 1, 2), componente(20, 10, 1)];

      const plano = planejar(produtos, composicao, mudou(1, 0.25, 0.3));

      expect(colunas(plano, 10)).toMatchObject({
        valorcustocaixa: 6,
        custorealcaixa: 6.6,
        custorealunitario: 0.66,
      });
      expect(entrada(plano, 20)).toMatchObject({ status: "atualizar", custoNovo: 0.66 });
    });
  });

  describe("custo divergente", () => {
    const produtos = [
      produtoComCusto(1, 0.45),
      produtoComCusto(2, 0.21),
      produtoComCusto(10, 1.25, { valorvenda1: "4.000", margemvenda1: "220.00" }),
    ];
    const composicao = [componente(10, 1), componente(10, 2)];

    it("mostra a diferenca e nao grava", () => {
      const plano = planejar(produtos, composicao, mudou(1, 0.45, 0.52));

      expect(entrada(plano, 10)).toMatchObject({
        status: "divergente",
        divergente: true,
        custoAtual: 1.25,
        custoNovo: 0.73,
        diferenca: -0.52,
        somaAnterior: 0.66,
        precos: [{ nivel: 1, preco: 4, margemAtual: 220, margemNova: 447.95 }],
      });
      expect(plano.escritas).toEqual([]);
    });

    it("grava quando confirmado", () => {
      const plano = planejar(produtos, composicao, {
        ...mudou(1, 0.45, 0.52),
        confirmados: new Set([10]),
      });

      expect(entrada(plano, 10)).toMatchObject({ status: "atualizar", divergente: true });
      expect(colunas(plano, 10)).toMatchObject({ valorcustocaixa: 0.73 });
    });

    it("com a soma inalterada fica sem_mudanca, sinalizando a divergencia", () => {
      const plano = planejar(produtos, composicao, { idprodutoOrigem: 10, avaliarOrigem: true });

      expect(entrada(plano, 10)).toMatchObject({
        status: "sem_mudanca",
        divergente: true,
        custoNovo: 0.66,
      });
      expect(plano.escritas).toEqual([]);
    });

    it.each([
      ["1.001", false, "atualizar"],
      ["0.999", false, "atualizar"],
      ["1.002", true, "divergente"],
      ["0.998", true, "divergente"],
    ])("gravado %s para soma 1.000 -> divergente %s", (gravado, divergente, status) => {
      const linhas = [produtoComCusto(1, 1), produtoComCusto(10, 1, { valorcustocaixa: gravado })];

      const plano = planejar(linhas, [componente(10, 1)], mudou(1, 1, 2));

      expect(entrada(plano, 10)).toMatchObject({ divergente, status });
    });

    it("composto sem custo gravado e divergente", () => {
      const linhas = [produtoComCusto(1, 1), produtoRow(10)];

      const plano = planejar(linhas, [componente(10, 1)], mudou(1, 1, 2));

      expect(entrada(plano, 10)).toMatchObject({
        status: "divergente",
        custoAtual: null,
        diferenca: null,
      });
    });

    it("cadeia parcial: o de cima espera o divergente de baixo", () => {
      const linhas = [produtoComCusto(1, 1), produtoComCusto(10, 9), produtoComCusto(20, 9)];
      const cadeia = [componente(10, 1), componente(20, 10)];

      const plano = planejar(linhas, cadeia, mudou(1, 1, 2));

      expect(entrada(plano, 10).status).toBe("divergente");
      expect(entrada(plano, 20)).toMatchObject({ status: "sem_mudanca", aguardando: [10] });
      expect(plano.escritas).toEqual([]);

      const confirmado = planejar(linhas, cadeia, {
        ...mudou(1, 1, 2),
        confirmados: new Set([10]),
      });

      expect(gravados(confirmado)).toEqual([10, 20]);
      expect(entrada(confirmado, 20)).toMatchObject({ custoNovo: 2, aguardando: [] });
    });

    it("aguardando sobe por todos os niveis", () => {
      const linhas = [
        produtoComCusto(1, 1),
        produtoComCusto(10, 9),
        produtoComCusto(20, 9),
        produtoComCusto(30, 9),
      ];
      const cadeia = [componente(10, 1), componente(20, 10), componente(30, 20)];

      const plano = planejar(linhas, cadeia, mudou(1, 1, 2));

      expect(entrada(plano, 30).aguardando).toEqual([10]);
    });
  });

  describe("ciclo", () => {
    // 10 e 20 compoem um ao outro; 30 esta acima do ciclo
    const produtos = [
      produtoComCusto(1, 1),
      produtoComCusto(10, 4),
      produtoComCusto(20, 4),
      produtoComCusto(30, 5),
    ];
    const composicao = [
      componente(10, 1),
      componente(10, 20),
      componente(20, 10),
      componente(30, 10),
      componente(30, 1),
    ];

    it("termina e nunca grava o ciclo, mesmo confirmado", () => {
      const plano = planejar(produtos, composicao, {
        ...mudou(1, 1, 2),
        confirmados: new Set([10, 20]),
      });

      for (const id of [10, 20]) {
        expect(entrada(plano, id)).toMatchObject({
          status: "ciclo",
          divergente: false,
          somaAnterior: null,
          custoNovo: null,
          custoUnitarioNovo: null,
          diferenca: null,
        });
      }
      expect(gravados(plano)).toEqual([30]);
    });

    it("acima do ciclo usa o custo gravado do membro e o lista em aguardando", () => {
      const plano = planejar(produtos, composicao, mudou(1, 1, 2));

      expect(entrada(plano, 30)).toMatchObject({ status: "atualizar", custoNovo: 6 });
      expect(entrada(plano, 30).aguardando).toEqual([10, 20]);
    });

    it("origem dentro do ciclo: nada e gravado nela e ela nao e listada em aguardando", () => {
      const plano = planejar(produtos, composicao, mudou(10, 4, 7));

      expect(entrada(plano, 10).status).toBe("ciclo");
      expect(entrada(plano, 20)).toMatchObject({ status: "ciclo", aguardando: [] });
      expect(gravados(plano)).not.toContain(10);
      expect(gravados(plano)).not.toContain(20);
    });

    it("auto-referencia e ciclo", () => {
      const linhas = [produtoComCusto(1, 1), produtoComCusto(10, 2)];

      const plano = planejar(linhas, [componente(10, 10), componente(10, 1)], mudou(1, 1, 2));

      expect(entrada(plano, 10).status).toBe("ciclo");
      expect(plano.escritas).toEqual([]);
    });
  });

  describe("incompleto", () => {
    const composicao = [componente(10, 1), componente(10, 2)];
    const base = [produtoComCusto(1, 1), produtoComCusto(10, 3)];

    it.each([
      ["componente sem custo", [...base, produtoRow(2)], composicao],
      ["componente com custo zero", [...base, produtoComCusto(2, 0)], composicao],
      ["produto inexistente", base, composicao],
      [
        "quantidade nula",
        [...base, produtoComCusto(2, 2)],
        [componente(10, 1), componente(10, 2, null)],
      ],
    ])("%s: nao grava", (_caso, produtos, linhas) => {
      const plano = planejar(produtos, linhas, {
        ...mudou(1, 1, 2),
        confirmados: new Set([10]),
      });

      expect(entrada(plano, 10)).toMatchObject({
        status: "incompleto",
        motivo: "item_sem_custo",
        custoNovo: null,
        custoUnitarioNovo: null,
        diferenca: null,
        itensSemCusto: [2],
      });
      expect(plano.escritas).toEqual([]);
    });

    it("sem custorealunitario, o custo do componente sai da caixa", () => {
      const semUnitario = produtoRow(2, { valorcustocaixa: "10.000", quantidadecaixa: "4.000" });

      const plano = planejar([...base, semUnitario], composicao, mudou(1, 0.5, 1));

      expect(custoUnitarioItem(semUnitario as unknown as LinhaProdutoComposto)).toBe(2.5);
      expect(entrada(plano, 10)).toMatchObject({ somaAnterior: 3, custoNovo: 3.5 });
    });

    it("valor que nao cabe em numeric(9,3) e fora_do_limite", () => {
      const produtos = [produtoComCusto(1, 1), produtoComCusto(10, 2)];

      const plano = planejar(produtos, [componente(10, 1, 2)], mudou(1, 1, 600000));

      expect(entrada(plano, 10)).toMatchObject({
        status: "incompleto",
        motivo: "fora_do_limite",
        custoNovo: null,
      });
      expect(plano.escritas).toEqual([]);
    });
  });

  describe("mudanca de composicao", () => {
    const produtos = [produtoComCusto(1, 2), produtoComCusto(10, 2), produtoComCusto(20, 2)];
    const acima = componente(20, 10);

    it("primeiro componente adicionado e divergente", () => {
      const plano = planejar(produtos, [], {
        idprodutoOrigem: 10,
        avaliarOrigem: true,
        composicaoAntes: [acima],
        composicaoDepois: [acima, componente(10, 1)],
      });

      expect(entrada(plano, 10)).toMatchObject({ status: "divergente", somaAnterior: null });
      expect(plano.escritas).toEqual([]);
    });

    it("composicao esvaziada nao recalcula nada", () => {
      const plano = planejar(produtos, [], {
        idprodutoOrigem: 10,
        avaliarOrigem: true,
        composicaoAntes: [acima, componente(10, 1)],
        composicaoDepois: [acima],
      });

      expect(plano).toEqual({ entradas: [], escritas: [] });
    });

    it("composto inativo entra no recalculo com ativo false", () => {
      const linhas = [produtoComCusto(1, 2), produtoComCusto(10, 2, { statusproduto: false })];

      const plano = planejar(linhas, [componente(10, 1)], mudou(1, 2, 3));

      expect(entrada(plano, 10)).toMatchObject({ ativo: false, status: "atualizar" });
    });
  });

  it("nenhuma escrita tem coluna de preco de venda", () => {
    const precos = Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`valorvenda${n}`, "10.000"]));
    const produtos = [produtoComCusto(1, 1), produtoComCusto(10, 1, precos)];

    const plano = planejar(produtos, [componente(10, 1)], mudou(1, 1, 2));

    const chaves = plano.escritas.flatMap((e) => Object.keys(e.colunas));
    expect(chaves).toContain("margemvenda6");
    expect(chaves.filter((c) => c.startsWith("valorvenda"))).toEqual([]);
  });
});

describe("caixaParaNovaQuantidade", () => {
  const item = produtoComCusto(1, 0.25);
  const composicao = [componente(10, 1, 2)];
  const caixa = (produtos: LinhaProdutoFixture[], linhas = composicao) =>
    caixaParaNovaQuantidade({
      idproduto: 10,
      quantidadeNova: 20,
      composicao: linhas,
      produtos: mapa(produtos),
    });

  it("composto consistente: soma x nova quantidade", () => {
    expect(caixa([item, produtoComCusto(10, 5, {}, 10)])).toBe(10);
  });

  it.each([
    ["divergente", [item, produtoComCusto(10, 8, {}, 10)], composicao],
    ["incompleto", [produtoRow(1), produtoComCusto(10, 5, {}, 10)], composicao],
    ["sem composicao", [item, produtoComCusto(10, 5, {}, 10)], []],
    ["em ciclo", [item, produtoComCusto(10, 5, {}, 10)], [componente(10, 10)]],
  ])("composto %s: mantem o custo", (_caso, produtos, linhas) => {
    expect(caixa(produtos, linhas)).toBeNull();
  });
});
