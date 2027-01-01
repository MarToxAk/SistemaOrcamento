/**
 * Dados e cliente pg falso para os testes do recalculo de compostos (quick 261231-eto).
 * Numericos como string, do jeito que o pg devolve. Nao depende do jest.
 */

export type LinhaProdutoFixture = Record<string, string | number | boolean | null> & {
  idproduto: number;
};

export type LinhaComposicaoFixture = {
  idprodutocomposto: number;
  idprodutomaster: number | null;
  idprodutodetail: number | null;
  quantidade: string | null;
};

export const ITEM = 90001;
export const KIT = 90002;
export const KIT_SUPERIOR = 90003;
export const ITEM_AVULSO = 99001;

export function produtoRow(
  idproduto: number,
  campos: Record<string, string | number | boolean | null> = {},
): LinhaProdutoFixture {
  return {
    idproduto,
    descricaoproduto: `Produto ${idproduto}`,
    statusproduto: true,
    valorcustocaixa: null,
    quantidadecaixa: "1.000",
    valorcustounitario: null,
    custorealcaixa: null,
    custorealunitario: null,
    imposto: null,
    ipi: null,
    frete: null,
    outroimposto: null,
    valorst: null,
    valorvenda1: null,
    valorvenda2: null,
    valorvenda3: null,
    valorvenda4: null,
    valorvenda5: null,
    valorvenda6: null,
    margemvenda1: null,
    margemvenda2: null,
    margemvenda3: null,
    margemvenda4: null,
    margemvenda5: null,
    margemvenda6: null,
    ...campos,
  };
}

/** Produto sem impostos: custo da caixa igual ao custo real, unitario = caixa / quantidade. */
export function produtoComCusto(
  idproduto: number,
  caixa: number,
  campos: Record<string, string | number | boolean | null> = {},
  quantidade = 1,
): LinhaProdutoFixture {
  const unitario = (caixa / quantidade).toFixed(3);
  return produtoRow(idproduto, {
    valorcustocaixa: caixa.toFixed(3),
    quantidadecaixa: quantidade.toFixed(3),
    valorcustounitario: unitario,
    custorealcaixa: caixa.toFixed(3),
    custorealunitario: unitario,
    ...campos,
  });
}

let proximoId = 1000;

export function componente(
  master: number | null,
  detail: number | null,
  quantidade: number | null = 1,
): LinhaComposicaoFixture {
  return {
    idprodutocomposto: proximoId++,
    idprodutomaster: master,
    idprodutodetail: detail,
    quantidade: quantidade === null ? null : quantidade.toFixed(3),
  };
}

/**
 * Codigos e valores inventados: 90001 (custo 3) -> 90002 = 90001 x 2 (6.000) -> 90003 = 90002 x 1
 * + avulso de 0.457 (6.457). A composicao do 90003 e sintetica, so para o teste.
 */
export function casoDoDocumento(): {
  produtos: LinhaProdutoFixture[];
  composicao: LinhaComposicaoFixture[];
} {
  return {
    produtos: [
      produtoComCusto(ITEM, 3),
      produtoComCusto(KIT, 6, {
        valorvenda1: "30.000",
        margemvenda1: "400.00",
        margemliquidavenda1: "0.80",
      }),
      produtoComCusto(KIT_SUPERIOR, 6.457, {
        valorvenda1: "50.000",
        margemvenda1: "674.35",
        margemliquidavenda1: "0.87",
      }),
      produtoComCusto(ITEM_AVULSO, 0.457),
    ],
    composicao: [
      componente(KIT, ITEM, 2),
      componente(KIT_SUPERIOR, KIT, 1),
      componente(KIT_SUPERIOR, ITEM_AVULSO, 1),
    ],
  };
}

export type ChamadaPg = { sql: string; params: unknown[] };

/**
 * Comandos da trava de custos (athos-composto-trava): trava consultiva obtida e solta na hora e
 * SET LOCAL aceito. Null para qualquer outro comando.
 */
function respostaDaTrava(sql: string): { rows: unknown[]; rowCount: number } | null {
  if (sql.includes("pg_try_advisory_lock")) return { rows: [{ obtida: true }], rowCount: 1 };
  if (sql.includes("pg_advisory_unlock")) return { rows: [{ solta: true }], rowCount: 1 };
  if (sql.startsWith("SET LOCAL")) return { rows: [], rowCount: 0 };
  return null;
}

/**
 * Envolve um cliente de jest.fn: responde a trava de custos e a trava do produto e repassa o
 * resto, para as respostas em sequencia (mockResolvedValueOnce) nao mudarem de posicao.
 */
export function comTravaFalsa<A extends unknown[]>(client: {
  query: (...args: A) => unknown;
  release: () => unknown;
}) {
  return {
    async query(...args: A) {
      const sql = String(args[0]);
      if (sql === "SELECT 1 FROM produto WHERE idproduto = $1 FOR UPDATE NOWAIT") {
        return { rows: [{ "?column?": 1 }], rowCount: 1 };
      }
      return respostaDaTrava(sql) ?? client.query(...args);
    },
    release: () => client.release(),
    async end() {},
  };
}

/**
 * Cliente pg falso: responde pelo texto do SQL e registra todas as chamadas.
 * As escritas em produto_composto alteram a composicao em memoria, para que a
 * leitura "depois" de um endpoint de composicao enxergue a mudanca.
 */
export function clienteFalso(dados: {
  produtos: LinhaProdutoFixture[];
  composicao: LinhaComposicaoFixture[];
  falharEm?: (sql: string, params: unknown[]) => unknown;
}) {
  const chamadas: ChamadaPg[] = [];
  /** Comandos da trava de custos, fora de chamadas. */
  const travas: ChamadaPg[] = [];
  let composicao = dados.composicao.map((linha) => ({ ...linha }));
  const porId = new Map(dados.produtos.map((p) => [p.idproduto, p]));

  const doPar = (master: unknown, detail: unknown) => (linha: LinhaComposicaoFixture) =>
    linha.idprodutomaster === master && linha.idprodutodetail === detail;

  function responder(sql: string, params: unknown[]): unknown[] {
    if (sql.startsWith("SELECT idprodutocomposto, idprodutomaster")) {
      return composicao.map((linha) => ({ ...linha }));
    }
    if (sql.includes("idproduto = ANY")) {
      const ids = params[0] as number[];
      return dados.produtos.filter((p) => ids.includes(p.idproduto)).map((p) => ({ ...p }));
    }
    if (sql.startsWith("SELECT descricaoproduto, valorcustocaixa")) {
      const produto = porId.get(params[0] as number);
      return produto ? [{ ...produto }] : [];
    }
    if (/^SELECT \* FROM produto WHERE idproduto = \$1/.test(sql)) {
      const produto = porId.get(params[0] as number);
      return produto ? [{ ...produto }] : [];
    }
    if (/^SELECT 1 FROM "?produto"? WHERE/.test(sql)) {
      return porId.has(params[0] as number) ? [{ "?column?": 1 }] : [];
    }
    if (sql.startsWith("SELECT statusproduto FROM produto")) {
      const produto = porId.get(params[0] as number);
      return produto ? [{ statusproduto: produto.statusproduto }] : [];
    }
    if (/^SELECT (1|idprodutocomposto) FROM produto_composto/.test(sql)) {
      return composicao.filter(doPar(params[0], params[1])).slice(0, 1);
    }
    if (sql.startsWith("SELECT count(*)")) {
      return [{ total: composicao.filter((l) => l.idprodutomaster === params[0]).length }];
    }
    if (sql.startsWith("INSERT INTO produto_composto")) {
      const nova = componente(params[0] as number, params[1] as number, Number(params[2]));
      composicao.push(nova);
      return [{ idprodutocomposto: nova.idprodutocomposto }];
    }
    if (sql.startsWith("UPDATE produto_composto SET quantidade")) {
      for (const linha of composicao.filter(doPar(params[1], params[2]))) {
        linha.quantidade = Number(params[0]).toFixed(3);
      }
      return [];
    }
    if (sql.startsWith("DELETE FROM produto_composto")) {
      composicao = composicao.filter((linha) => !doPar(params[0], params[1])(linha));
      return [];
    }
    return [];
  }

  const client = {
    chamadas,
    travas,
    async query(sql: string, params: unknown[] = []) {
      const texto = sql.replace(/\s+/g, " ").trim();
      const daTrava = respostaDaTrava(texto);
      (daTrava ? travas : chamadas).push({ sql: texto, params });
      const erro = dados.falharEm?.(texto, params);
      if (erro) throw erro;
      if (daTrava) return daTrava;
      const rows = responder(texto, params);
      return { rows, rowCount: rows.length };
    },
    release() {},
  };
  return client;
}

export type ClienteFalso = ReturnType<typeof clienteFalso>;

/** Escritas em produto (gravacoes de custo), com as colunas e valores de cada uma. */
export function escritasEmProduto(client: ClienteFalso) {
  return client.chamadas
    .filter((c) => c.sql.startsWith("UPDATE produto SET"))
    .map((c) => {
      const colunas: Record<string, unknown> = {};
      for (const [, nome, indice] of c.sql.matchAll(/"?(\w+)"? = \$(\d+)/g)) {
        colunas[nome] = c.params[Number(indice) - 1];
      }
      const { idproduto, ...resto } = colunas;
      return { idproduto: idproduto as number, colunas: resto, sql: c.sql };
    });
}
