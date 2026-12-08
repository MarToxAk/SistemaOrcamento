import * as constantesSql from "./athos-compras.sql";

/** Escrita e DDL proibidos (palavra inteira, sem diferenciar maiusculas). */
const PROIBIDOS_ESCRITA: Array<[string, RegExp]> = [
  ["INSERT", /\bINSERT\b/i],
  ["UPDATE", /\bUPDATE\b/i],
  ["DELETE", /\bDELETE\b/i],
  ["TRUNCATE", /\bTRUNCATE\b/i],
  ["DROP", /\bDROP\b/i],
  ["ALTER", /\bALTER\b/i],
  ["CREATE", /\bCREATE\b/i],
  ["GRANT", /\bGRANT\b/i],
  ["COPY", /\bCOPY\b/i],
  ["CALL", /\bCALL\b/i],
  ["DO", /\bDO\b/i],
  ["nextval", /\bnextval\b/i],
  ["setval", /\bsetval\b/i],
];

/** Recursos inexistentes no PostgreSQL 9.0.5 (producao do Athos). */
const PROIBIDOS_PG90: Array<[string, RegExp]> = [
  ["LATERAL", /\bLATERAL\b/i],
  ["FILTER (", /\bFILTER\s*\(/i],
  ["JSONB", /\bJSONB\b/i],
  ["JSON_", /\bJSON_/i],
  ["->", /->/],
  ["GROUPING SETS", /\bGROUPING\s+SETS\b/i],
  ["ROLLUP", /\bROLLUP\b/i],
  ["CUBE", /\bCUBE\b/i],
  ["WITH ORDINALITY", /\bWITH\s+ORDINALITY\b/i],
  ["ON CONFLICT", /\bON\s+CONFLICT\b/i],
  ["SKIP LOCKED", /\bSKIP\s+LOCKED\b/i],
  ["MATERIALIZED", /\bMATERIALIZED\b/i],
  ["information_schema", /information_schema/i],
  ["pg_sequence_last_value", /pg_sequence_last_value/i],
  ["FETCH FIRST", /\bFETCH\s+FIRST\b/i],
  ["GENERATED", /\bGENERATED\b/i],
];

/** Devolve a lista de violacoes (vazia = SQL limpo): so SELECT/WITH, sem escrita/DDL e sem recursos pos-9.0. */
export function lintarSql(texto: string): string[] {
  const violacoes: string[] = [];
  if (!/^\s*(SELECT|WITH)\b/i.test(texto)) violacoes.push("nao comeca com SELECT/WITH");
  for (const [nome, re] of PROIBIDOS_ESCRITA) if (re.test(texto)) violacoes.push(`escrita/DDL: ${nome}`);
  for (const [nome, re] of PROIBIDOS_PG90) if (re.test(texto)) violacoes.push(`PG 9.0: ${nome}`);
  return violacoes;
}

const constantes: Array<[string, string]> = Object.entries(constantesSql as Record<string, unknown>).filter(
  (par): par is [string, string] => typeof par[1] === "string",
);

describe("athos-compras.sql: lint generico de todas as constantes exportadas", () => {
  it("exporta as 8 constantes SQL_* da fase", () => {
    expect(constantes.map(([nome]) => nome).sort()).toEqual(
      [
        "SQL_FORNECEDORES_BUSCA",
        "SQL_FORNECEDORES_POR_IDS",
        "SQL_FORNECEDORES_QUE_VENDERAM",
        "SQL_PRECOS_VENDA",
        "SQL_PRODUTOS_POR_GTIN",
        "SQL_REFERENCIAS_ENTRADA",
        "SQL_REFERENCIAS_FORNECEDOR",
        "SQL_ULTIMAS_COMPRAS",
      ].sort(),
    );
  });

  it.each(constantes)("%s e SELECT-only, sem escrita/DDL e compativel com PostgreSQL 9.0", (_nome, sql) => {
    expect(lintarSql(sql)).toEqual([]);
  });

  it.each(constantes)("%s usa so parametros $n (nenhum valor embutido de usuario)", (_nome, sql) => {
    expect(sql).toMatch(/\$1\b/);
    // sem interpolacao residual de template e sem ponto e virgula (uma unica instrucao)
    expect(sql).not.toMatch(/\$\{/);
    expect(sql).not.toContain(";");
  });
});

describe("athos-compras.sql: SQL_ULTIMAS_COMPRAS", () => {
  const sql = constantesSql.SQL_ULTIMAS_COMPRAS;

  it("usa row_number() OVER particionado por produto e mantem so rn = 1", () => {
    expect(sql).toMatch(/row_number\(\) OVER \(PARTITION BY ei\.idproduto\s+ORDER BY/);
    expect(sql).toMatch(/u\.rn = 1/);
  });

  it("ordena por emissao, entrada e linha (DESC) e nao usa DISTINCT ON", () => {
    expect(sql).toMatch(/e\.identrada DESC, ei\.identradaitem DESC/);
    expect(sql).not.toMatch(/DISTINCT ON/i);
  });

  it("exclui entradas canceladas e preco nao positivo", () => {
    expect(sql).toContain("COALESCE(e.cancelada, false) = false");
    expect(sql).toContain("ei.valorunitario > 0");
  });

  it("recebe os ids de produto como int[]", () => {
    expect(sql).toContain("ei.idproduto = ANY($1::int[])");
  });
});

describe("athos-compras.sql: auto-teste do lint", () => {
  const ruins: Array<[string, string]> = [
    ["INSERT", "SELECT 1; INSERT INTO t VALUES (1)"],
    ["UPDATE", "SELECT 1 FROM t WHERE x IN (UPDATE t SET a = 1)"],
    ["DELETE", "SELECT 1 FROM t DELETE"],
    ["TRUNCATE", "SELECT 1 TRUNCATE t"],
    ["DROP", "SELECT 1 DROP TABLE t"],
    ["ALTER", "SELECT 1 ALTER TABLE t"],
    ["CREATE", "SELECT 1 CREATE TABLE t"],
    ["GRANT", "SELECT 1 GRANT ALL"],
    ["COPY", "SELECT 1 COPY t"],
    ["CALL", "SELECT 1 CALL p()"],
    ["DO", "SELECT 1 DO $$ BEGIN END $$"],
    ["nextval", "SELECT nextval('s')"],
    ["setval", "SELECT setval('s', 1)"],
    ["LATERAL", "SELECT * FROM a, LATERAL (SELECT 1) b"],
    ["FILTER (", "SELECT count(*) FILTER (WHERE x) FROM t"],
    ["JSONB", "SELECT x::jsonb FROM t"],
    ["JSON_", "SELECT json_agg(x) FROM t"],
    ["->", "SELECT x->'a' FROM t"],
    ["GROUPING SETS", "SELECT a FROM t GROUP BY GROUPING SETS ((a))"],
    ["ROLLUP", "SELECT a FROM t GROUP BY ROLLUP (a)"],
    ["CUBE", "SELECT a FROM t GROUP BY CUBE (a)"],
    ["WITH ORDINALITY", "SELECT * FROM unnest(ARRAY[1]) WITH ORDINALITY"],
    ["ON CONFLICT", "SELECT 1 ON CONFLICT DO NOTHING"],
    ["SKIP LOCKED", "SELECT 1 FROM t FOR UPDATE SKIP LOCKED"],
    ["MATERIALIZED", "SELECT 1 FROM v MATERIALIZED"],
    ["information_schema", "SELECT * FROM information_schema.tables"],
    ["pg_sequence_last_value", "SELECT pg_sequence_last_value('s')"],
    ["FETCH FIRST", "SELECT 1 FROM t FETCH FIRST 1 ROWS ONLY"],
    ["GENERATED", "SELECT 1 GENERATED ALWAYS"],
  ];

  it.each(ruins)("rejeita texto com %s", (_nome, texto) => {
    expect(lintarSql(texto).length).toBeGreaterThan(0);
  });

  it("rejeita texto que nao comeca com SELECT/WITH", () => {
    expect(lintarSql("EXPLAIN SELECT 1")).toContain("nao comeca com SELECT/WITH");
  });

  it("aceita um SELECT limpo e um WITH limpo", () => {
    expect(lintarSql("SELECT a, row_number() OVER (PARTITION BY a ORDER BY b DESC) AS rn FROM t WHERE a = ANY($1::int[])")).toEqual([]);
    expect(lintarSql("  WITH x AS (SELECT 1 AS a) SELECT a FROM x")).toEqual([]);
  });
});
