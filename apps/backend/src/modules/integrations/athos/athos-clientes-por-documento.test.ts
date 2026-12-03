import { Test, TestingModule } from "@nestjs/testing";
import { AthosService } from "./athos.service";
import { PrismaService } from "../../database/prisma.service";

const mockPrismaService = {
  orcamentoItemCorrecao: {
    findMany: jest.fn().mockResolvedValue([]),
    upsert: jest.fn(),
    delete: jest.fn(),
  },
} as unknown as PrismaService;

// Mock do modulo pg: deve vir antes dos imports do servico
jest.mock("pg", () => {
  const mClient = {
    query: jest.fn(),
    release: jest.fn(),
    end: jest.fn().mockResolvedValue(undefined),
  };
  const mPool = {
    connect: jest.fn().mockResolvedValue(mClient),
    on: jest.fn(),
  };
  return { Pool: jest.fn(() => mPool), Client: jest.fn(() => mClient) };
});

jest.mock("node:fs/promises", () => ({
  mkdir: jest.fn(),
  writeFile: jest.fn(),
  unlink: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const pgMock = require("pg");

/**
 * Lista PERMITIDA de funcoes/operadores que o SQL desta fase pode usar contra o Athos
 * (PostgreSQL 9.0.5). Funcao nova no SQL faz o teste falhar ate entrar aqui e no SUMMARY
 * do plano 60-04 (secao "Funcoes e operadores SQL usados no Athos").
 */
export const FUNCOES_PERMITIDAS = ["COALESCE", "TRIM", "REGEXP_REPLACE", "ANY", "IN"];
/** Casts permitidos (::tipo). */
export const CASTS_PERMITIDOS = ["text"];
/** Construcoes posteriores ao PostgreSQL 9.0 (ou fora do que o plano permite). */
export const CONSTRUCOES_PROIBIDAS: Array<[string, RegExp]> = [
  ["FILTER (WHERE", /\bFILTER\s*\(\s*WHERE\b/i],
  ["LATERAL", /\bLATERAL\b/i],
  ["GROUPING SETS", /\bGROUPING\s+SETS\b/i],
  ["pg_sequence", /\bpg_sequence/i],
  ["ON CONFLICT", /\bON\s+CONFLICT\b/i],
  ["SKIP LOCKED", /\bSKIP\s+LOCKED\b/i],
  ["WITH ORDINALITY", /\bWITH\s+ORDINALITY\b/i],
  ["FETCH FIRST", /\bFETCH\s+FIRST\b/i],
  ["jsonb", /\bjsonb\b/i],
  ["to_jsonb", /\bto_jsonb\b/i],
  ["operadores de seta de json", /->>?|#>>?/],
];

/** Devolve a lista de violacoes de compatibilidade 9.0 / somente leitura para um texto SQL. */
export function violacoesDeCompatibilidade(sql: string): string[] {
  const violacoes: string[] = [];
  const texto = sql.trim();
  if (!/^SELECT\b/i.test(texto)) violacoes.push("nao comeca com SELECT");
  if (/\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE)\b/i.test(texto)) {
    violacoes.push("contem comando de escrita");
  }
  for (const [nome, regex] of CONSTRUCOES_PROIBIDAS) {
    if (regex.test(texto)) violacoes.push(`construcao proibida: ${nome}`);
  }
  // Remove literais de texto antes de procurar funcoes (ex.: '[^0-9]')
  const semLiterais = texto.replace(/'(?:[^']|'')*'/g, "''");
  for (const match of semLiterais.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
    const nome = match[1].toUpperCase();
    if (!FUNCOES_PERMITIDAS.includes(nome)) violacoes.push(`funcao fora da lista permitida: ${nome}`);
  }
  for (const match of semLiterais.matchAll(/::\s*([A-Za-z_][A-Za-z0-9_]*)/g)) {
    if (!CASTS_PERMITIDOS.includes(match[1].toLowerCase())) violacoes.push(`cast fora da lista: ${match[1]}`);
  }
  return violacoes;
}

describe("verificacao estatica de compatibilidade PostgreSQL 9.0 (helper)", () => {
  it("aceita SQL com as funcoes permitidas", () => {
    const sql = `SELECT COALESCE(a, 'x') || b::text, REGEXP_REPLACE(c, '[^0-9]', '', 'g') FROM t WHERE x = ANY($1) AND TRIM(y) IN ('AVC', 'VEN')`;
    expect(violacoesDeCompatibilidade(sql)).toEqual([]);
  });

  it("falha ao incluir funcao fora da lista (to_char)", () => {
    expect(violacoesDeCompatibilidade("SELECT to_char(a, 'YYYY') FROM t").join("|")).toContain("TO_CHAR");
  });

  it("falha ao incluir LATERAL, FILTER, ON CONFLICT e escrita", () => {
    expect(violacoesDeCompatibilidade("SELECT 1 FROM a, LATERAL (SELECT 1) b").join("|")).toContain("LATERAL");
    expect(violacoesDeCompatibilidade("SELECT count(*) FILTER (WHERE a) FROM t").join("|")).toContain("FILTER");
    expect(violacoesDeCompatibilidade("INSERT INTO t VALUES (1) ON CONFLICT DO NOTHING").length).toBeGreaterThan(0);
  });
});

describe("AthosService - buscarClientesPorDocumentos e SQL do vinculo (Fase 60)", () => {
  let service: AthosService;

  beforeAll(() => {
    process.env.ATHOS_PG_HOST = "localhost";
    process.env.ATHOS_PG_DB = "athos";
    process.env.ATHOS_PG_USER = "user";
    process.env.ATHOS_PG_PASS = "pass";
    process.env.ATHOS_PG_PORT = "5432";
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [AthosService, { provide: PrismaService, useValue: mockPrismaService }],
    }).compile();
    service = module.get<AthosService>(AthosService);
  });

  afterEach(() => jest.clearAllMocks());

  function makeClient() {
    const pool = pgMock.Pool.mock.results[0]?.value ?? new pgMock.Pool();
    const client = { query: jest.fn(), release: jest.fn() };
    pool.connect = jest.fn().mockResolvedValue(client);
    return client;
  }

  it("consulta so os documentos validos (11/14 digitos, sem repeticao) e mapeia o documento que casou", async () => {
    const client = makeClient();
    client.query.mockResolvedValueOnce({
      rows: [
        { idcliente: 7, cpf_digitos: "", cnpj_digitos: "12345678000190" },
        { idcliente: 9, cpf_digitos: "52998224725", cnpj_digitos: "" },
      ],
    });

    const result = await service.buscarClientesPorDocumentos([
      "12.345.678/0001-90",
      "123",
      "529.982.247-25",
      "12345678000190",
    ]);

    expect(result).toEqual([
      { documento: "12345678000190", idcliente: 7 },
      { documento: "52998224725", idcliente: 9 },
    ]);
    expect(client.query).toHaveBeenCalledTimes(1);
    const [sql, params] = client.query.mock.calls[0];
    expect(params).toEqual([["12345678000190", "52998224725"]]);
    expect(sql).toContain("= ANY($1)");
    expect(sql).toContain("REGEXP_REPLACE");
    expect(String(sql).trim()).toMatch(/^SELECT\b/i);
    expect(sql).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/i);
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it("varios clientes com o mesmo documento devolvem varias linhas", async () => {
    const client = makeClient();
    client.query.mockResolvedValueOnce({
      rows: [
        { idcliente: 7, cpf_digitos: "", cnpj_digitos: "12345678000190" },
        { idcliente: 8, cpf_digitos: "", cnpj_digitos: "12345678000190" },
      ],
    });
    const result = await service.buscarClientesPorDocumentos(["12345678000190"]);
    expect(result).toEqual([
      { documento: "12345678000190", idcliente: 7 },
      { documento: "12345678000190", idcliente: 8 },
    ]);
  });

  it("lista vazia ou sem documento valido nao consulta o Athos", async () => {
    const client = makeClient();
    expect(await service.buscarClientesPorDocumentos([])).toEqual([]);
    expect(await service.buscarClientesPorDocumentos(["", "123", "abc", "1234567890123"])).toEqual([]);
    expect(client.query).not.toHaveBeenCalled();
  });

  it("limita a 500 documentos por consulta", async () => {
    const client = makeClient();
    client.query.mockResolvedValueOnce({ rows: [] });
    const docs = Array.from({ length: 600 }, (_, i) => String(10000000000 + i));
    await service.buscarClientesPorDocumentos(docs);
    const params = client.query.mock.calls[0][1] as string[][];
    expect(params[0]).toHaveLength(500);
  });

  it("erro do Athos propaga e o cliente do pool e liberado", async () => {
    const client = makeClient();
    client.query.mockRejectedValueOnce(new Error("conexao recusada"));
    await expect(service.buscarClientesPorDocumentos(["12345678000190"])).rejects.toThrow("conexao recusada");
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it("as tres consultas do vinculo sao SELECT somente leitura compativeis com PostgreSQL 9.0", async () => {
    const capturados: Array<[string, string]> = [];

    const c1 = makeClient();
    c1.query.mockResolvedValueOnce({ rows: [] });
    await service.buscarClientesPorDocumentos(["12345678000190"]);
    capturados.push(["buscarClientesPorDocumentos", String(c1.query.mock.calls[0][0])]);

    const c2 = makeClient();
    c2.query.mockResolvedValueOnce({ rows: [] });
    await service.buscarTitulosClienteContasReceber(5);
    capturados.push(["buscarTitulosClienteContasReceber", String(c2.query.mock.calls[0][0])]);

    const c3 = makeClient();
    c3.query.mockResolvedValueOnce({ rows: [] });
    await service.buscarNomesClientes([5]);
    capturados.push(["buscarNomesClientes", String(c3.query.mock.calls[0][0])]);

    expect(capturados).toHaveLength(3);
    for (const [metodo, sql] of capturados) {
      expect({ metodo, violacoes: violacoesDeCompatibilidade(sql) }).toEqual({ metodo, violacoes: [] });
    }
  });
});
