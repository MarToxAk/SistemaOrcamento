import { Test, TestingModule } from "@nestjs/testing";
import {
  ConflictException,
  InternalServerErrorException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { AthosProdutoService } from "./athos-produto.service";
import { AthosDefaultsService } from "./athos-defaults.service";
import {
  casoDoDocumento,
  clienteFalso,
  comTravaFalsa,
  componente,
  escritasEmProduto,
  ITEM,
  KIT,
  KIT_SUPERIOR,
  produtoComCusto,
} from "./__fixtures__/composto.fixtures";

// Mock do módulo pg — deve vir antes dos imports do serviço
jest.mock("pg", () => {
  const mClient = {
    query: jest.fn(),
    release: jest.fn(),
  };
  const mPool = {
    connect: jest.fn().mockResolvedValue(mClient),
    on: jest.fn(),
  };
  return { Pool: jest.fn(() => mPool) };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const pgMock = require("pg");

describe("AthosProdutoService", () => {
  let service: AthosProdutoService;
  let mockDefaultsService: { getDefaults: jest.Mock };

  beforeAll(() => {
    process.env.ATHOS_PG_HOST = "localhost";
    process.env.ATHOS_PG_DB = "athos";
    process.env.ATHOS_PG_USER = "user";
    process.env.ATHOS_PG_PASS = "pass";
    process.env.ATHOS_PG_PORT = "5432";
    process.env.ATHOS_SISTEMA_USUARIO_ID = "1";
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    for (const variavel of [
      "ATHOS_PADRAO_IBSCBS_CST",
      "ATHOS_PADRAO_IBSCBS_CCLASSTRIB",
      "ATHOS_PADRAO_IBS_ALIQUOTA",
      "ATHOS_PADRAO_CBS_ALIQUOTA",
    ]) {
      delete process.env[variavel];
    }
    mockDefaultsService = {
      getDefaults: jest.fn().mockResolvedValue({}),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AthosProdutoService,
        { provide: AthosDefaultsService, useValue: mockDefaultsService },
      ],
    }).compile();
    service = module.get<AthosProdutoService>(AthosProdutoService);
  });

  afterEach(() => jest.clearAllMocks());

  /**
   * Helper: extrai o valor parametrizado de uma coluna no INSERT dinamico.
   * Usa a posicao da coluna na lista para encontrar o placeholder $N e
   * retorna o valor correspondente no array de params.
   * Retorna `undefined` se a coluna nao estiver presente no INSERT.
   */
  function getInsertColValue(insertSql: string, insertParams: unknown[], col: string): unknown {
    const parts = String(insertSql).split("VALUES");
    const colsContent = parts[0].match(/\(([^)]+)\)/)![1];

    // Extrai o conteudo dos VALUES removendo os parenteses externos
    const valuesPart = parts[1].split("RETURNING")[0].trim();
    const valuesContent = valuesPart.slice(1, -1);

    const cols = colsContent.split(", ");
    const vals = valuesContent.split(", ");

    const idx = cols.indexOf(col);
    if (idx === -1) return undefined;

    const ph = vals[idx];
    const m = ph.match(/^\$(\d+)$/);
    if (!m) return ph; // literal como NOW()

    return insertParams[parseInt(m[1]) - 1];
  }

  describe("criarProduto", () => {
    it("deve retornar idproduto do RETURNING quando DTO valido", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);

      // Sem FK opcionais informados: apenas o INSERT
      client.query
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rows: [{ idproduto: 42 }] });

      const result = await service.criarProduto({ descricaoproduto: "Papel A4" });

      expect(result).toEqual({
        idproduto: 42,
        padroesAplicados: expect.any(Object),
        origemPadraoFiscal: "geral",
        avisos: expect.any(Array),
      });
      expect(client.release).toHaveBeenCalled();
    });

    it("deve gerar idproduto via RETURNING (idproduto nao enviado no payload)", async () => {
      // CPROD-02: idproduto nao deve aparecer na lista de colunas do INSERT
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);

      client.query
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rows: [{ idproduto: 99 }] });

      await service.criarProduto({ descricaoproduto: "Papel A4" });

      // Inspecionar todas as SQLs emitidas
      const allSqls: string[] = client.query.mock.calls.map(([sql]: [string]) => String(sql));
      const insertSql = allSqls.find((sql) => sql.toUpperCase().includes("INSERT INTO"));
      expect(insertSql).toBeDefined();
      // A coluna idproduto NAO deve aparecer na lista de colunas (antes dos VALUES)
      // mas DEVE aparecer no RETURNING
      const colonasPart = insertSql!.split("VALUES")[0];
      expect(colonasPart).not.toMatch(/\bidproduto\b/i);
      expect(insertSql).toMatch(/RETURNING idproduto/i);
    });

    it("deve lancar UnprocessableEntityException (422) quando FK invalida", async () => {
      // CPROD-04: pre-query FK retorna rows vazio -> 422
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);

      // Pre-query FK departamento retorna vazio
      client.query.mockResolvedValueOnce({ rows: [] });

      await expect(
        service.criarProduto({ descricaoproduto: "X", iddepartamento: 9999 }),
      ).rejects.toThrow("Departamento com id 9999 nao encontrado no Athos");

      expect(client.release).toHaveBeenCalled();
    });

    it("INSERT com idfornecedor invalido (23503) retorna 422 com campo FK na mensagem", async () => {
      // CPROD-04, Q3: catch de 23503 com constraint != FK de usuario -> 422
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);

      const fkError = Object.assign(new Error("violacao FK"), {
        code: "23503",
        constraint: "fk_produto_fornecedo_forneced",
      });
      client.query
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockRejectedValue(fkError);

      let caughtError: Error | undefined;
      try {
        await service.criarProduto({ descricaoproduto: "X", idfornecedor: 9999 });
      } catch (err) {
        caughtError = err as Error;
      }

      expect(caughtError).toBeInstanceOf(UnprocessableEntityException);
      expect(caughtError?.message).toContain("fk_produto_fornecedo_forneced");
      expect(client.release).toHaveBeenCalled();
    });

    it("23503 da FK de usuario do sistema retorna 500 de configuracao", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);

      const fkError = Object.assign(new Error("violacao FK usuario"), {
        code: "23503",
        constraint: "fk_produto_relations_funciona",
      });
      client.query
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockRejectedValue(fkError);

      let caughtError: Error | undefined;
      try {
        await service.criarProduto({ descricaoproduto: "X" });
      } catch (err) {
        caughtError = err as Error;
      }

      expect(caughtError).toBeInstanceOf(InternalServerErrorException);
      expect(caughtError?.message).toContain("ATHOS_SISTEMA_USUARIO_ID");
    });

    it("nunca emite DELETE ou DISABLE TRIGGER ou LOCK TABLE", async () => {
      // CPROD-03, DPROD-03, SPROD-01
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);

      client.query
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rows: [{ idproduto: 1 }] });

      await service.criarProduto({ descricaoproduto: "Papel A4" });

      const allSqls: string[] = client.query.mock.calls.map(([sql]: [string]) => String(sql).toUpperCase());
      expect(allSqls.every((sql) => !sql.includes("DELETE"))).toBe(true);
      expect(allSqls.every((sql) => !sql.includes("DISABLE TRIGGER"))).toBe(true);
      expect(allSqls.every((sql) => !sql.includes("LOCK TABLE"))).toBe(true);
    });

    it("escreve apenas na tabela produto (e pre-queries de FK)", async () => {
      // SPROD-01: INSERT/UPDATE apenas em produto; pre-queries em produto_departamento/grupo/marca
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);

      // Pre-queries FK para iddepartamento, idgrupo, idmarca + INSERT
      client.query
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // FK departamento
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // FK grupo
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // FK marca
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rows: [{ idproduto: 55 }] }); // INSERT

      await service.criarProduto({
        descricaoproduto: "Papel A4",
        iddepartamento: 1,
        idgrupo: 2,
        idmarca: 3,
      });

      const allSqls: string[] = client.query.mock.calls.map(([sql]: [string]) => String(sql).toUpperCase());
      // Queries de write (INSERT/UPDATE) devem ter apenas tabela produto
      const writeSqls = allSqls.filter((sql) => sql.includes("INSERT") || sql.includes("UPDATE"));
      expect(writeSqls.length).toBeGreaterThan(0);
      writeSqls.forEach((sql) => {
        expect(sql).toMatch(/\bPRODUTO\b/);
      });
      // Pre-queries de SELECT devem consultar apenas produto_departamento, produto_grupo, produto_marca
      const selectSqls = allSqls.filter((sql) => sql.startsWith("SELECT"));
      selectSqls.forEach((sql) => {
        const allowedTables = ["PRODUTO_DEPARTAMENTO", "PRODUTO_GRUPO", "PRODUTO_MARCA", "PRODUTO"];
        const hasAllowedTable = allowedTables.some((t) => sql.includes(t));
        expect(hasAllowedTable).toBe(true);
      });
    });

    it("deve lancar erro quando pool.connect falha", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      pool.connect = jest.fn().mockRejectedValue(new Error("connection refused"));

      await expect(
        service.criarProduto({ descricaoproduto: "Papel A4" }),
      ).rejects.toThrow("connection refused");
    });

    // === NOVOS CASOS — Task 1 TDD RED (DOPR/DFIS/OVRD/OBSV) ===

    it("DOPR-01: criarProduto sem statusproduto/vendeproduto -> INSERT inclui ambos = true", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      mockDefaultsService.getDefaults.mockResolvedValueOnce({});
      client.query
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rows: [{ idproduto: 42 }] });

      await service.criarProduto({ descricaoproduto: "Papel A4" });

      const insertCall = client.query.mock.calls.find(([sql]: [string]) =>
        String(sql).toUpperCase().includes("INSERT INTO"),
      );
      expect(insertCall).toBeDefined();
      const insertSql = String(insertCall[0]);
      const insertParams = insertCall[1] as unknown[];

      expect(getInsertColValue(insertSql, insertParams, "statusproduto")).toBe(true);
      expect(getInsertColValue(insertSql, insertParams, "vendeproduto")).toBe(true);
    });

    it("DOPR-02: criarProduto sem controlaestoque/baixarestoque/estoqueloja -> INSERT inclui os 3 defaults", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      mockDefaultsService.getDefaults.mockResolvedValueOnce({});
      client.query
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rows: [{ idproduto: 42 }] });

      await service.criarProduto({ descricaoproduto: "Papel A4" });

      const insertCall = client.query.mock.calls.find(([sql]: [string]) =>
        String(sql).toUpperCase().includes("INSERT INTO"),
      );
      expect(insertCall).toBeDefined();
      const insertSql = String(insertCall[0]);
      const insertParams = insertCall[1] as unknown[];

      expect(getInsertColValue(insertSql, insertParams, "controlaestoque")).toBe(true);
      expect(getInsertColValue(insertSql, insertParams, "baixarestoque")).toBe(true);
      expect(getInsertColValue(insertSql, insertParams, "estoqueloja")).toBe("10");
    });

    it("DFIS-aplicado: getDefaults retorna moda fiscal -> campos fiscais entram no INSERT", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      mockDefaultsService.getDefaults.mockResolvedValueOnce({ piscst: "Z1", tipoitem: "Z9" });
      client.query
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rows: [{ idproduto: 42 }] });

      await service.criarProduto({ descricaoproduto: "Papel A4" });

      const insertCall = client.query.mock.calls.find(([sql]: [string]) =>
        String(sql).toUpperCase().includes("INSERT INTO"),
      );
      expect(insertCall).toBeDefined();
      const insertSql = String(insertCall[0]);
      const insertParams = insertCall[1] as unknown[];

      expect(getInsertColValue(insertSql, insertParams, "piscst")).toBe("Z1");
      expect(getInsertColValue(insertSql, insertParams, "tipoitem")).toBe("Z9");
      expect(getInsertColValue(insertSql, insertParams, "icms")).toBe("FF");
      expect(getInsertColValue(insertSql, insertParams, "tributacao")).toBe("00");
    });

    it("DFIS-omitido: getDefaults retorna {} -> coluna fiscal ausente do INSERT", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      mockDefaultsService.getDefaults.mockResolvedValueOnce({});
      client.query
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rows: [{ idproduto: 42 }] });

      await service.criarProduto({ descricaoproduto: "Papel A4" });

      const insertCall = client.query.mock.calls.find(([sql]: [string]) =>
        String(sql).toUpperCase().includes("INSERT INTO"),
      );
      expect(insertCall).toBeDefined();
      const insertSql = String(insertCall[0]);
      const insertParams = insertCall[1] as unknown[];

      // O conjunto geral entra mesmo sem moda; campo fiscal sem moda nao aparece no INSERT
      expect(getInsertColValue(insertSql, insertParams, "icms")).toBe("FF");
      for (const coluna of ["piscst", "tipoitem", "ncm"]) {
        expect(getInsertColValue(insertSql, insertParams, coluna)).toBeUndefined();
      }
    });

    it("D-13: getDefaults retorna {} -> criarProduto resolve normalmente sem lancar excecao", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      mockDefaultsService.getDefaults.mockResolvedValueOnce({});
      client.query
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rows: [{ idproduto: 42 }] });

      const result = await service.criarProduto({ descricaoproduto: "Papel A4" });

      expect(result).toEqual({
        idproduto: 42,
        padroesAplicados: expect.any(Object),
        origemPadraoFiscal: "geral",
        avisos: expect.any(Array),
      });
    });

    it("OVRD-01/03: statusproduto=false no DTO -> INSERT grava false, nunca o default true", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      mockDefaultsService.getDefaults.mockResolvedValueOnce({});
      client.query
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rows: [{ idproduto: 42 }] });

      // Operador envia statusproduto=false explicitamente — deve prevalecer sobre o default true
      await service.criarProduto({ descricaoproduto: "Papel A4", statusproduto: false });

      const insertCall = client.query.mock.calls.find(([sql]: [string]) =>
        String(sql).toUpperCase().includes("INSERT INTO"),
      );
      expect(insertCall).toBeDefined();
      const insertSql = String(insertCall[0]);
      const insertParams = insertCall[1] as unknown[];

      expect(getInsertColValue(insertSql, insertParams, "statusproduto")).toBe(false);
    });

    it("OVRD-falsy: controlaestoque=false no DTO -> INSERT grava false, nao o default true", async () => {
      // Garante que == null (nao === undefined) e usado — false nao deve ser sobrescrito pelo default true
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      mockDefaultsService.getDefaults.mockResolvedValueOnce({});
      client.query
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rows: [{ idproduto: 42 }] });

      await service.criarProduto({ descricaoproduto: "Papel A4", controlaestoque: false });

      const insertCall = client.query.mock.calls.find(([sql]: [string]) =>
        String(sql).toUpperCase().includes("INSERT INTO"),
      );
      expect(insertCall).toBeDefined();
      const insertSql = String(insertCall[0]);
      const insertParams = insertCall[1] as unknown[];

      expect(getInsertColValue(insertSql, insertParams, "controlaestoque")).toBe(false);
    });

    it("OVRD-falsy: baixarestoque=false no DTO -> INSERT grava false, nao o default true", async () => {
      // Garante que == null e usado — false nao deve ser sobrescrito pelo default true
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      mockDefaultsService.getDefaults.mockResolvedValueOnce({});
      client.query
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rows: [{ idproduto: 42 }] });

      await service.criarProduto({ descricaoproduto: "Papel A4", baixarestoque: false });

      const insertCall = client.query.mock.calls.find(([sql]: [string]) =>
        String(sql).toUpperCase().includes("INSERT INTO"),
      );
      expect(insertCall).toBeDefined();
      const insertSql = String(insertCall[0]);
      const insertParams = insertCall[1] as unknown[];

      expect(getInsertColValue(insertSql, insertParams, "baixarestoque")).toBe(false);
    });

    it("OVRD-falsy: estoqueloja='0' no DTO -> INSERT grava '0', nao o default '10'", async () => {
      // Garante que == null e usado — string '0' (truthy=false, mas != null) nao deve ser sobrescrita
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      mockDefaultsService.getDefaults.mockResolvedValueOnce({});
      client.query
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rows: [{ idproduto: 42 }] });

      await service.criarProduto({ descricaoproduto: "Papel A4", estoqueloja: "0" });

      const insertCall = client.query.mock.calls.find(([sql]: [string]) =>
        String(sql).toUpperCase().includes("INSERT INTO"),
      );
      expect(insertCall).toBeDefined();
      const insertSql = String(insertCall[0]);
      const insertParams = insertCall[1] as unknown[];

      expect(getInsertColValue(insertSql, insertParams, "estoqueloja")).toBe("0");
    });

    it("OBSV-01a: log contem os campos de default aplicados na criacao", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      mockDefaultsService.getDefaults.mockResolvedValueOnce({});
      client.query
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rows: [{ idproduto: 42 }] });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const logSpy = jest.spyOn((service as any)["logger"], "log").mockImplementation(() => {});

      await service.criarProduto({ descricaoproduto: "Papel A4" });

      // Deve haver uma chamada de log contendo "statusproduto" (default aplicado)
      const logCalls: string[] = logSpy.mock.calls.map((args) => String(args[0]));
      const defaultsLogCall = logCalls.find((msg) => msg.includes("defaults aplicados"));
      expect(defaultsLogCall).toBeDefined();
      expect(defaultsLogCall).toContain("statusproduto");
    });

    it("OBSV-01b: log diz 'nenhum default necessario' quando DTO ja preenche todos os campos de default", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      // Motor sem moda fiscal — sem defaults fiscais a aplicar
      mockDefaultsService.getDefaults.mockResolvedValueOnce({});
      client.query
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rows: [{ idproduto: 42 }] });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const logSpy = jest.spyOn((service as any)["logger"], "log").mockImplementation(() => {});

      // DTO preenche todos os campos de OPERATIONAL_DEFAULTS e COST_DEFAULTS — nenhum default deve ser aplicado
      await service.criarProduto({
        descricaoproduto: "Papel A4",
        statusproduto: true,
        vendeproduto: true,
        controlaestoque: true,
        baixarestoque: true,
        estoqueloja: "10",
        valorcustocaixa: 5,
        quantidadecaixa: 10,
        valorcustounitario: 0.5,
        custorealcaixa: 5,
        custorealunitario: 0.5,
        icms: "FF",
        icmsnfe: "FF",
        tributacao: "00",
        tributacaonfe: "00",
        codigocsosn: "102",
        codigocsosnnfe: "102",
        idcfopsaida: "5102",
        cfopsat: "5102",
        piscstnfe: "99",
        cofinscstnfe: "99",
        pisaliquota: 0,
        pisaliquotanfe: 0,
        cofinsaliquota: 0,
        cofinsaliquotanfe: 0,
        ncmtipo: 0,
        idcfopsaidaiterestadual: "6102",
        tributacaonfesimples: "00",
        tributacaonfelucro: "00",
        utilizareducaoibscbs: false,
        porcreducaoibs: 0,
        porcreducaocbs: 0,
        ipi: 0,
      });

      const logCalls: string[] = logSpy.mock.calls.map((args) => String(args[0]));
      const defaultsLogCall = logCalls.find((msg) => msg.includes("defaults aplicados") || msg.includes("nenhum default"));
      expect(defaultsLogCall).toBeDefined();
      expect(defaultsLogCall).toContain("nenhum default necessario");
    });

    it("HG9-T1: criarProduto com iddeposito -> INSERT inclui a coluna iddeposito com o valor enviado", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      mockDefaultsService.getDefaults.mockResolvedValueOnce({});
      client.query
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rows: [{ idproduto: 42 }] });

      await service.criarProduto({ descricaoproduto: "Papel A4", iddeposito: 1 });

      const insertCall = client.query.mock.calls.find(([sql]: [string]) =>
        String(sql).toUpperCase().includes("INSERT INTO"),
      );
      expect(insertCall).toBeDefined();
      const insertSql = String(insertCall[0]);
      const insertParams = insertCall[1] as unknown[];

      expect(getInsertColValue(insertSql, insertParams, "iddeposito")).toBe(1);
    });

    // === Custos e margens derivados do custo informado (261231-e27) ===

    async function criarECapturar(dto: Parameters<AthosProdutoService["criarProduto"]>[0]) {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      client.query
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rows: [{ idproduto: 42 }] }); // INSERT

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const logSpy = jest.spyOn((service as any)["logger"], "log").mockImplementation(() => {});

      await service.criarProduto(dto);

      const insertCall = client.query.mock.calls.find(([sql]: [string]) =>
        String(sql).toUpperCase().includes("INSERT INTO"),
      );
      expect(insertCall).toBeDefined();
      const sql = String(insertCall[0]);
      const params = insertCall[1] as unknown[];
      return {
        col: (name: string) => getInsertColValue(sql, params, name),
        columns: sql.split("VALUES")[0].match(/\(([^)]+)\)/)![1].split(", "),
        logs: logSpy.mock.calls.map((args) => String(args[0])),
      };
    }

    it("CUSTO-01: caixa 78, quantidade 5 e preco 70.2 -> custos 15.6 e margens calculadas", async () => {
      const { col, logs } = await criarECapturar({
        descricaoproduto: "Papel A4",
        valorcustocaixa: 78,
        quantidadecaixa: 5,
        valorvenda1: 70.2,
      });

      expect(col("valorcustocaixa")).toBe(78);
      expect(col("valorcustounitario")).toBe(15.6);
      expect(col("custorealcaixa")).toBe(78);
      expect(col("custorealunitario")).toBe(15.6);
      expect(col("margemvenda1")).toBe(350);
      expect(col("margemliquidavenda1")).toBe(0.78);

      expect(logs.find((msg) => msg.includes("defaults aplicados"))).not.toContain("custo");
      expect(logs.find((msg) => msg.includes("custos derivados"))).toContain("custorealunitario=15.6");
    });

    it("CUSTO-02: margem usa o custo unitario sem arredondamento", async () => {
      const { col } = await criarECapturar({
        descricaoproduto: "Papel A4",
        valorcustocaixa: 1,
        quantidadecaixa: 3,
        valorvenda1: 1,
      });

      expect(col("custorealunitario")).toBe(0.333);
      expect(col("margemvenda1")).toBe(200);
      expect(col("margemliquidavenda1")).toBe(0.67);
    });

    it("CUSTO-03: so valorcustounitario -> deriva caixa e custos reais", async () => {
      const { col } = await criarECapturar({
        descricaoproduto: "Papel A4",
        valorcustounitario: 2.5,
        quantidadecaixa: 4,
      });

      expect(col("valorcustocaixa")).toBe(10);
      expect(col("custorealcaixa")).toBe(10);
      expect(col("custorealunitario")).toBe(2.5);
    });

    it("CUSTO-04: sem quantidade -> quantidadecaixa 1 registrada como default", async () => {
      const { col, logs } = await criarECapturar({ descricaoproduto: "Papel A4", valorcustocaixa: 12 });

      expect(col("quantidadecaixa")).toBe(1);
      expect(col("valorcustounitario")).toBe(12);
      expect(col("custorealunitario")).toBe(12);
      expect(logs.find((msg) => msg.includes("defaults aplicados"))).toContain("quantidadecaixa=1");
    });

    it("CUSTO-05: custorealunitario explicito prevalece e define o custo real da caixa", async () => {
      const { col } = await criarECapturar({
        descricaoproduto: "Papel A4",
        valorcustocaixa: 78,
        quantidadecaixa: 5,
        custorealunitario: 20,
      });

      expect(col("custorealunitario")).toBe(20);
      expect(col("custorealcaixa")).toBe(100);
      expect(col("valorcustounitario")).toBe(15.6);
    });

    it("CUSTO-06: so custorealunitario -> deriva os demais custos", async () => {
      const { col } = await criarECapturar({
        descricaoproduto: "Papel A4",
        custorealunitario: 4,
        quantidadecaixa: 2,
      });

      expect(col("custorealcaixa")).toBe(8);
      expect(col("valorcustocaixa")).toBe(8);
      expect(col("valorcustounitario")).toBe(4);
    });

    it("CUSTO-07: sem nenhum custo -> custos 0.01 e nenhuma coluna de margem", async () => {
      const { col, columns } = await criarECapturar({ descricaoproduto: "Papel A4", valorvenda1: 10 });

      expect(col("valorcustocaixa")).toBe(0.01);
      expect(col("valorcustounitario")).toBe(0.01);
      expect(col("custorealcaixa")).toBe(0.01);
      expect(col("custorealunitario")).toBe(0.01);
      expect(col("quantidadecaixa")).toBe(1);
      expect(columns.filter((c) => c.startsWith("margem"))).toEqual([]);
    });

    it("CUSTO-08: margemvenda1 explicita prevalece e cada coluna aparece uma vez", async () => {
      const { col, columns } = await criarECapturar({
        descricaoproduto: "Papel A4",
        valorcustocaixa: 10,
        valorvenda1: 20,
        valorvenda2: 30,
        margemvenda1: 99,
      });

      expect(col("margemvenda1")).toBe(99);
      expect(columns.filter((c) => c === "margemvenda1")).toHaveLength(1);
      expect(col("margemvenda2")).toBe(200);
      expect(col("margemliquidavenda1")).toBe(0.5);
      expect(col("margemliquidavenda2")).toBe(0.67);
      for (const n of [3, 4, 5, 6]) {
        expect(columns).not.toContain(`margemvenda${n}`);
        expect(columns).not.toContain(`margemliquidavenda${n}`);
      }
    });

    it("DUP-C1: criar com descricao existente -> 409 sem INSERT", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      client.query.mockResolvedValueOnce({ rows: [{ idproduto: 123 }] });
      const descricao = "Papel A4 'Branco'";

      const promessa = service.criarProduto({ descricaoproduto: descricao });

      await expect(promessa).rejects.toBeInstanceOf(ConflictException);
      await expect(promessa).rejects.toThrow("Ja existe um produto com esta descricao (idproduto 123)");
      expect(client.query).toHaveBeenCalledTimes(1);
      const [sql, params] = client.query.mock.calls[0];
      expect(String(sql)).toBe("SELECT idproduto FROM produto WHERE descricaoproduto = $1 LIMIT 1");
      expect(params).toEqual([descricao]);
      expect(client.release).toHaveBeenCalled();
    });
  });

  describe("criarProduto: conjunto fiscal (261231-iuu)", () => {
    const st = {
      icms: "FF",
      icmsnfe: "FF",
      tributacao: "60",
      tributacaonfe: "60",
      codigocsosn: "500",
      codigocsosnnfe: "500",
      idcfopsaida: "5405",
      cfopsat: "5405",
    };

    async function criar(
      dto: Parameters<AthosProdutoService["criarProduto"]>[0],
      defaults: Record<string, unknown> = {},
    ) {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      mockDefaultsService.getDefaults.mockResolvedValueOnce(defaults);
      client.query.mockImplementation(async (sql: string) =>
        sql.startsWith("INSERT INTO produto") ? { rows: [{ idproduto: 42 }] } : { rows: [] },
      );

      const resposta = await service.criarProduto(dto);

      const [sql, params] = client.query.mock.calls.find(([texto]: [string]) =>
        String(texto).startsWith("INSERT INTO produto"),
      )!;
      return {
        resposta,
        col: (nome: string) => getInsertColValue(String(sql), params as unknown[], nome),
      };
    }

    const colunasDoConjunto = Object.keys(st);

    it("sem dado fiscal grava o conjunto geral e avisa", async () => {
      const { col, resposta } = await criar({ descricaoproduto: "Papel A4" }, { ncm: "99000009" });

      expect(colunasDoConjunto.map(col)).toEqual(["FF", "FF", "00", "00", "102", "102", "5102", "5102"]);
      expect(resposta.origemPadraoFiscal).toBe("geral");
      expect(resposta.padroesAplicados).toMatchObject({ codigocsosn: "102", ncm: "99000009" });
      expect(resposta.avisos).toEqual(
        expect.arrayContaining([
          expect.stringContaining("NCM nao informado"),
          expect.stringContaining("Padrao fiscal geral"),
        ]),
      );
    });

    it("NCM enviado com conjunto dominante usa o conjunto do NCM", async () => {
      const gruposFiscais = [{ ...st, ncm: "99000001", total: 5 }];

      const { col, resposta } = await criar(
        { descricaoproduto: "Papel A4", ncm: "99000001" },
        { gruposFiscais },
      );

      expect(colunasDoConjunto.map(col)).toEqual(Object.values(st));
      expect(resposta.origemPadraoFiscal).toBe("ncm");
      expect(resposta.avisos.join(" ")).not.toMatch(/NCM nao informado|Padrao fiscal geral/);
    });

    it("o NCM da moda da loja nao escolhe o conjunto", async () => {
      const gruposFiscais = [{ ...st, ncm: "99000001", total: 5 }];

      const { col, resposta } = await criar(
        { descricaoproduto: "Papel A4" },
        { ncm: "99000001", gruposFiscais },
      );

      expect(col("codigocsosn")).toBe("102");
      expect(resposta.origemPadraoFiscal).toBe("geral");
    });

    it("so CSOSN 500 sem referencia nao grava CFOP 5102 nem tributacao 00", async () => {
      const { col, resposta } = await criar({ descricaoproduto: "Papel A4", codigocsosn: "500" });

      expect(col("codigocsosn")).toBe("500");
      expect(col("codigocsosnnfe")).toBe("500");
      for (const coluna of ["icms", "tributacao", "tributacaonfe", "idcfopsaida", "cfopsat"]) {
        expect(col(coluna)).toBeUndefined();
      }
      expect(resposta.origemPadraoFiscal).toBe("enviado");
      expect(resposta.avisos.join(" ")).toContain("conjunto fiscal ficou vazio");
    });

    it("null conta como ausente e o INSERT nao leva coluna null", async () => {
      const { col } = await criar({
        descricaoproduto: "Papel A4",
        codigocsosn: null as unknown as string,
        referencia: null as unknown as string,
      });

      expect(col("codigocsosn")).toBe("102");
      expect(col("referencia")).toBeUndefined();
    });
  });

  describe("editarProduto", () => {
    it("edita precos parciais gerando UPDATE correto (EPROD-01)", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(comTravaFalsa(client));

      client.query.mockImplementation(async (sql: string) =>
        sql.startsWith("SELECT descricaoproduto, valorcustocaixa")
          ? { rows: [{ "?column?": 1 }] }
          : { rows: [], rowCount: 1 },
      );

      await service.editarProduto(7, { valorvenda1: 9.9, valorvendapromocao: 8.5 });

      const allCalls = client.query.mock.calls;
      const updateCall = allCalls.find(([sql]: [string]) =>
        String(sql).startsWith("UPDATE produto SET"),
      );
      expect(updateCall).toBeDefined();
      const updateSql = String(updateCall![0]);
      expect(updateSql).toMatch(/"valorvenda1"/);
      expect(updateSql).toMatch(/"valorvendapromocao"/);
    });

    it("edita campos de cadastro parciais (EPROD-02)", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);

      client.query
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rowCount: 1 });

      await service.editarProduto(10, { descricaoproduto: "Novo", ncm: "48025590" });

      const allCalls = client.query.mock.calls;
      const updateCall = allCalls.find(([sql]: [string]) =>
        String(sql).toUpperCase().includes("UPDATE"),
      );
      expect(updateCall).toBeDefined();
      const updateSql = String(updateCall![0]);
      expect(updateSql).toMatch(/"descricaoproduto"/);
      expect(updateSql).toMatch(/"ncm"/);
    });

    it("inclui idusuarioalteracao no SET sempre — com campo e com DTO vazio (EPROD-03)", async () => {
      // Caso A: DTO com um campo
      {
        const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
        const client = { query: jest.fn(), release: jest.fn() };
        pool.connect = jest.fn().mockResolvedValue(client);

        client.query
          .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
          .mockResolvedValueOnce({ rowCount: 1 });

        await service.editarProduto(5, { referencia: "REF1" });

        const allCalls = client.query.mock.calls;
        const updateCall = allCalls.find(([sql]: [string]) =>
          String(sql).toUpperCase().includes("UPDATE"),
        );
        expect(updateCall).toBeDefined();
        const updateSql = String(updateCall![0]);
        const updateParams = updateCall![1] as unknown[];
        expect(updateSql).toMatch(/idusuarioalteracao/);
        expect(updateParams).toContain(1); // ATHOS_SISTEMA_USUARIO_ID = "1"
      }

      // Caso B: DTO vazio — idusuarioalteracao ainda deve estar no SET
      {
        const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
        const client = { query: jest.fn(), release: jest.fn() };
        pool.connect = jest.fn().mockResolvedValue(client);

        client.query
          .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
          .mockResolvedValueOnce({ rowCount: 1 });

        await service.editarProduto(5, {});

        const allCalls = client.query.mock.calls;
        const updateCall = allCalls.find(([sql]: [string]) =>
          String(sql).toUpperCase().includes("UPDATE"),
        );
        expect(updateCall).toBeDefined();
        const updateSql = String(updateCall![0]);
        const updateParams = updateCall![1] as unknown[];
        expect(updateSql).toMatch(/idusuarioalteracao/);
        expect(updateParams).toContain(1);
      }
    });

    it("nunca envia dataultimaalteracao nem horaultimaalteracao (EPROD-03)", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);

      client.query
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rowCount: 1 });

      await service.editarProduto(3, { descricaoproduto: "Teste" });

      const allCalls = client.query.mock.calls;
      const updateCall = allCalls.find(([sql]: [string]) =>
        String(sql).toUpperCase().includes("UPDATE"),
      );
      expect(updateCall).toBeDefined();
      const updateSql = String(updateCall![0]);
      expect(updateSql).not.toMatch(/dataultimaalteracao/i);
      expect(updateSql).not.toMatch(/horaultimaalteracao/i);
    });

    it("produto inexistente lanca NotFoundException (404) e nao emite UPDATE", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);

      // SELECT 1 retorna rows vazio → produto não encontrado
      client.query.mockResolvedValueOnce({ rows: [] });

      await expect(
        service.editarProduto(999, { descricaoproduto: "X" }),
      ).rejects.toThrow("Produto 999 nao encontrado");

      expect(client.release).toHaveBeenCalled();

      // Nenhum UPDATE deve ter sido emitido
      const allCalls = client.query.mock.calls;
      const updateCalls = allCalls.filter(([sql]: [string]) =>
        String(sql).toUpperCase().includes("UPDATE"),
      );
      expect(updateCalls).toHaveLength(0);
    });

    it("escreve apenas na tabela produto — UPDATE com alvo produto literal (EPROD-04)", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);

      client.query
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rowCount: 1 });

      await service.editarProduto(1, { descricaoproduto: "Check" });

      const allCalls = client.query.mock.calls;
      // Queries de write (UPDATE) devem ter alvo apenas produto
      const writeCalls = allCalls.filter(([sql]: [string]) =>
        String(sql).toUpperCase().includes("UPDATE"),
      );
      expect(writeCalls.length).toBeGreaterThan(0);
      writeCalls.forEach(([sql]: [string]) => {
        expect(String(sql).toUpperCase()).toMatch(/UPDATE PRODUTO SET/);
      });
      // Nenhuma query deve conter DELETE
      const allSqls = allCalls.map(([sql]: [string]) => String(sql).toUpperCase());
      expect(allSqls.every((sql) => !sql.includes("DELETE"))).toBe(true);
    });

    it("OVRD-02/D-11: editarProduto nunca chama getDefaults (defaults exclusivos de criacao)", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);

      client.query
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
        .mockResolvedValueOnce({ rows: [] }) // descricao livre
        .mockResolvedValueOnce({ rowCount: 1 });

      await service.editarProduto(7, { descricaoproduto: "Teste" });

      // editarProduto nao deve chamar getDefaults em nenhuma hipotese (D-11)
      expect(mockDefaultsService.getDefaults).toHaveBeenCalledTimes(0);
    });

    it("WR-02/EDIT-FISCAL: campo fiscal icms enviado pelo operador e gravado no UPDATE", async () => {
      // Verifica que editarProduto inclui campos fiscais da Fase 38 no SET do UPDATE
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);

      client.query
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
        .mockResolvedValueOnce({ rowCount: 1 });

      await service.editarProduto(8, { icms: "NORMAL" });

      const allCalls = client.query.mock.calls;
      const updateCall = allCalls.find(([sql]: [string]) =>
        String(sql).toUpperCase().includes("UPDATE"),
      );
      expect(updateCall).toBeDefined();
      const updateSql = String(updateCall![0]);
      const updateParams = updateCall![1] as unknown[];
      expect(updateSql).toMatch(/"icms"/);
      expect(updateParams).toContain("NORMAL");
      // Garantia de que getDefaults nunca foi chamado (D-11 permanece satisfeito)
      expect(mockDefaultsService.getDefaults).toHaveBeenCalledTimes(0);
    });

    it("WR-02/EDIT-ESTOQUE: campos baixarestoque e estoqueloja enviados pelo operador sao gravados no UPDATE", async () => {
      // Verifica que editarProduto inclui campos operacionais de estoque da Fase 38
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);

      client.query
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
        .mockResolvedValueOnce({ rowCount: 1 });

      await service.editarProduto(9, { baixarestoque: false, estoqueloja: "5" });

      const allCalls = client.query.mock.calls;
      const updateCall = allCalls.find(([sql]: [string]) =>
        String(sql).toUpperCase().includes("UPDATE"),
      );
      expect(updateCall).toBeDefined();
      const updateSql = String(updateCall![0]);
      const updateParams = updateCall![1] as unknown[];
      expect(updateSql).toMatch(/"baixarestoque"/);
      expect(updateSql).toMatch(/"estoqueloja"/);
      expect(updateParams).toContain(false);
      expect(updateParams).toContain("5");
      // D-11: editarProduto nunca chama getDefaults
      expect(mockDefaultsService.getDefaults).toHaveBeenCalledTimes(0);
    });

    it("HG9-T1: campo iddeposito enviado pelo operador e gravado no UPDATE (EPROD-01)", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);

      client.query
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
        .mockResolvedValueOnce({ rowCount: 1 });

      await service.editarProduto(11, { iddeposito: 2 });

      const allCalls = client.query.mock.calls;
      const updateCall = allCalls.find(([sql]: [string]) =>
        String(sql).toUpperCase().includes("UPDATE"),
      );
      expect(updateCall).toBeDefined();
      const updateSql = String(updateCall![0]);
      const updateParams = updateCall![1] as unknown[];
      expect(updateSql).toMatch(/"iddeposito"/);
      expect(updateParams).toContain(2);
    });

    it("HG9-T2: os seis campos liberados (iddeposito, estoquedeposito, cfopsat, idunidadetrib, margemvenda1, estoqueminimo) sao gravados juntos no UPDATE", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(comTravaFalsa(client));

      client.query.mockImplementation(async (sql: string) =>
        sql.startsWith("SELECT descricaoproduto, valorcustocaixa")
          ? { rows: [{ "?column?": 1 }] }
          : { rows: [], rowCount: 1 },
      );

      await service.editarProduto(12, {
        iddeposito: 1,
        estoquedeposito: "5",
        cfopsat: "5102",
        idunidadetrib: 2,
        margemvenda1: 30,
        estoqueminimo: "2",
      });

      const allCalls = client.query.mock.calls;
      const updateCall = allCalls.find(([sql]: [string]) =>
        String(sql).startsWith("UPDATE produto SET"),
      );
      expect(updateCall).toBeDefined();
      const updateSql = String(updateCall![0]);
      const updateParams = updateCall![1] as unknown[];

      expect(updateSql).toMatch(/"iddeposito"/);
      expect(updateSql).toMatch(/"estoquedeposito"/);
      expect(updateSql).toMatch(/"cfopsat"/);
      expect(updateSql).toMatch(/"idunidadetrib"/);
      expect(updateSql).toMatch(/"margemvenda1"/);
      expect(updateSql).toMatch(/"estoqueminimo"/);

      expect(updateParams).toContain(1);
      expect(updateParams).toContain("5");
      expect(updateParams).toContain("5102");
      expect(updateParams).toContain(2);
      expect(updateParams).toContain(30);
      expect(updateParams).toContain("2");
    });

    it("HG9-T2: chave arbitraria fora da allowlist e ignorada no UPDATE (regressao de superficie)", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);

      client.query
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
        .mockResolvedValueOnce({ rowCount: 1 });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await service.editarProduto(13, { chaveArbitrariaNaoPermitida: "hack" } as any);

      const allCalls = client.query.mock.calls;
      const updateCall = allCalls.find(([sql]: [string]) =>
        String(sql).toUpperCase().includes("UPDATE"),
      );
      expect(updateCall).toBeDefined();
      const updateSql = String(updateCall![0]);
      const updateParams = updateCall![1] as unknown[];

      expect(updateSql).not.toMatch(/chaveArbitrariaNaoPermitida/i);
      expect(updateParams).not.toContain("hack");
    });

    // === Recalculo de custos e margens na edicao (261231-e27) ===

    const linhaProduto = {
      descricaoproduto: "Papel A4",
      valorcustocaixa: "78.000",
      quantidadecaixa: "5.000",
      valorcustounitario: "15.600",
      custorealcaixa: "78.000",
      custorealunitario: "15.600",
      imposto: null,
      ipi: "0.00",
      frete: null,
      outroimposto: null,
      valorst: null,
      valorvenda1: "70.200",
      valorvenda2: "21.060",
      valorvenda3: "22.620",
      valorvenda4: null,
      valorvenda5: "0.000",
      valorvenda6: null,
    };

    // Preco: BEGIN, SELECT, UPDATE, COMMIT (4). Custo: mais a composicao (5). So cadastro: 2
    async function editarECapturar(
      dto: Parameters<AthosProdutoService["editarProduto"]>[1],
      chamadas = 4,
    ) {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(comTravaFalsa(client));
      client.query.mockImplementation(async (sql: string) =>
        sql.startsWith("SELECT descricaoproduto, valorcustocaixa")
          ? { rows: [linhaProduto] }
          : { rows: [] },
      );

      await service.editarProduto(7, dto);

      expect(client.query).toHaveBeenCalledTimes(chamadas);
      const [selectSql] = client.query.mock.calls.find(([texto]: [string]) =>
        String(texto).startsWith("SELECT descricaoproduto, valorcustocaixa"),
      )!;
      const [sql, params] = client.query.mock.calls.find(([texto]: [string]) =>
        String(texto).startsWith("UPDATE produto SET"),
      )!;
      return { selectSql: String(selectSql), sql: String(sql), params: params as unknown[] };
    }

    it("CUSTO-E1: so o preco -> UPDATE com as margens do nivel 1 e sem colunas de custo", async () => {
      const { selectSql, sql, params } = await editarECapturar({ valorvenda1: 78 });

      expect(selectSql).toMatch(/SELECT .*valorcustocaixa.*valorvenda6 FROM produto/);
      expect(sql).toBe(
        'UPDATE produto SET idusuarioalteracao = $1, "valorvenda1" = $2, "margemvenda1" = $3, ' +
          '"margemliquidavenda1" = $4 WHERE idproduto = $5',
      );
      expect(params).toEqual([1, 78, 400, 0.8, 7]);
    });

    it("CUSTO-E2: custo da caixa -> UPDATE com custos derivados e margens", async () => {
      const { sql, params } = await editarECapturar({ valorcustocaixa: 100 }, 5);

      expect(sql).toBe(
        'UPDATE produto SET idusuarioalteracao = $1, "valorcustocaixa" = $2, "valorcustounitario" = $3, ' +
          '"custorealcaixa" = $4, "custorealunitario" = $5, "margemvenda1" = $6, "margemliquidavenda1" = $7, ' +
          '"margemvenda2" = $8, "margemliquidavenda2" = $9, "margemvenda3" = $10, ' +
          '"margemliquidavenda3" = $11 WHERE idproduto = $12',
      );
      expect(params).toEqual([1, 100, 20, 100, 20, 251, 0.72, 5.3, 0.05, 13.1, 0.12, 7]);
    });

    it("CUSTO-E3: margemvenda1 explicita com mudanca de custo aparece uma unica vez", async () => {
      const { sql, params } = await editarECapturar({ valorcustocaixa: 100, margemvenda1: 99 }, 5);

      expect(sql.match(/"margemvenda1"/g)).toHaveLength(1);
      expect(params).toContain(99);
      expect(params).not.toContain(251);
    });

    it("CUSTO-E4: edicao apenas descritiva nao escreve custo nem margem", async () => {
      const { sql, params } = await editarECapturar({ ncm: "48025590", observacao: "x" }, 2);

      expect(sql).not.toMatch(/custo|margem/i);
      expect(params).toEqual([1, "48025590", "x", 7]);
    });

    // === Descricao repetida (261231-e27) ===

    function prepararClient(...resultados: unknown[]) {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      for (const resultado of resultados) client.query.mockResolvedValueOnce(resultado);
      return client;
    }

    const sqlsDe = (client: { query: jest.Mock }) =>
      client.query.mock.calls.map(([sql]: [string]) => String(sql));

    it("DUP-E1: renomear para a descricao de outro produto -> 409 sem UPDATE", async () => {
      const client = prepararClient({ rows: [linhaProduto] }, { rows: [{ idproduto: 321 }] });

      const promessa = service.editarProduto(7, { descricaoproduto: "Caneta Azul" });

      await expect(promessa).rejects.toBeInstanceOf(ConflictException);
      await expect(promessa).rejects.toThrow("idproduto 321");
      expect(client.query).toHaveBeenCalledTimes(2);
      const [sql, params] = client.query.mock.calls[1];
      expect(String(sql)).toBe(
        "SELECT idproduto FROM produto WHERE descricaoproduto = $1 AND idproduto <> $2 LIMIT 1",
      );
      expect(params).toEqual(["Caneta Azul", 7]);
      expect(sqlsDe(client).some((q) => q.startsWith("UPDATE"))).toBe(false);
      expect(client.release).toHaveBeenCalled();
    });

    it("DUP-E2: reenviar a descricao atual nao consulta duplicidade", async () => {
      const client = prepararClient({ rows: [linhaProduto] }, { rowCount: 1 });

      await service.editarProduto(7, { descricaoproduto: "Papel A4" });

      expect(client.query).toHaveBeenCalledTimes(2);
      expect(sqlsDe(client)[1]).toMatch(/^UPDATE produto SET/);
    });

    it("DUP-E3: descricao nova e livre -> consulta e grava", async () => {
      const client = prepararClient({ rows: [linhaProduto] }, { rows: [] }, { rowCount: 1 });

      await service.editarProduto(7, { descricaoproduto: "Papel A3" });

      expect(client.query).toHaveBeenCalledTimes(3);
      expect(sqlsDe(client)[1]).toMatch(/descricaoproduto = \$1 AND idproduto <> \$2/);
      expect(sqlsDe(client)[2]).toMatch(/^UPDATE produto SET/);
    });

    it("DUP-E4: edicao sem descricao nao consulta duplicidade", async () => {
      const client = prepararClient({ rows: [linhaProduto] }, { rowCount: 1 });

      await service.editarProduto(7, { observacao: "x" });

      expect(client.query).toHaveBeenCalledTimes(2);
    });
  });

  describe("editarProduto: recalculo dos compostos (261231-eto)", () => {
    function prepararCaso(falharEm?: (sql: string, params: unknown[]) => unknown) {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = clienteFalso({ ...casoDoDocumento(), falharEm });
      pool.connect = jest.fn().mockResolvedValue(client);
      return client;
    }

    const sqls = (client: ReturnType<typeof clienteFalso>) => client.chamadas.map((c) => c.sql);

    it("ETO-E1: custo do item 3 -> 4 regrava os dois niveis, de baixo para cima", async () => {
      const client = prepararCaso();

      const resposta = await service.editarProduto(ITEM, { valorcustocaixa: 4 });

      const [item, kit, superior] = escritasEmProduto(client);
      expect(item.idproduto).toBe(ITEM);
      expect(kit.idproduto).toBe(KIT);
      expect(kit.colunas).toMatchObject({
        idusuarioalteracao: 1,
        valorcustocaixa: 8,
        custorealunitario: 8,
        margemvenda1: 275,
        margemliquidavenda1: 0.73,
      });
      expect(superior.idproduto).toBe(KIT_SUPERIOR);
      expect(superior.colunas).toMatchObject({ valorcustocaixa: 8.457, margemvenda1: 491.23 });
      expect(resposta).toEqual({
        idproduto: ITEM,
        recalculoCompostos: [
          expect.objectContaining({ idproduto: KIT, status: "atualizar", custoAtual: 6, custoNovo: 8 }),
          expect.objectContaining({
            idproduto: KIT_SUPERIOR,
            status: "atualizar",
            custoAtual: 6.457,
            custoNovo: 8.457,
          }),
        ],
      });
    });

    it("ETO-E2: o recalculo nunca escreve preco de venda", async () => {
      const client = prepararCaso();

      await service.editarProduto(ITEM, { valorcustocaixa: 4 });

      const recalculos = escritasEmProduto(client).slice(1);
      expect(recalculos).toHaveLength(2);
      for (const { sql } of recalculos) expect(sql).not.toMatch(/valorvenda/);
    });

    it("ETO-E3: transacao unica, com travamento dos compostos em ordem de idproduto", async () => {
      const client = prepararCaso();

      await service.editarProduto(ITEM, { valorcustocaixa: 4 });

      const textos = sqls(client);
      const primeiroUpdate = textos.findIndex((s) => s.startsWith("UPDATE produto SET"));
      expect(textos.indexOf("BEGIN")).toBeGreaterThanOrEqual(0);
      expect(textos.indexOf("BEGIN")).toBeLessThan(primeiroUpdate);
      expect(textos[textos.length - 1]).toBe("COMMIT");
      const trava = client.chamadas.find((c) =>
        c.sql.endsWith("ORDER BY idproduto FOR UPDATE NOWAIT"),
      )!;
      expect(trava.sql).toMatch(/ORDER BY idproduto FOR UPDATE NOWAIT$/);
      expect(trava.params[0]).toEqual([KIT, KIT_SUPERIOR]);
    });

    it("ETO-E4: falha ao gravar um composto desfaz a edicao", async () => {
      const client = prepararCaso((sql, params) =>
        sql.startsWith("UPDATE produto SET") && params[params.length - 1] === KIT
          ? new Error("falha simulada")
          : null,
      );

      await expect(service.editarProduto(ITEM, { valorcustocaixa: 4 })).rejects.toThrow(
        InternalServerErrorException,
      );

      expect(sqls(client)).toContain("ROLLBACK");
      expect(sqls(client)).not.toContain("COMMIT");
    });

    it("ETO-E5: edicao que nao muda o custo unitario nao consulta nada a mais", async () => {
      const client = prepararCaso();

      const resposta = await service.editarProduto(ITEM, { valorcustocaixa: 3 });

      expect(client.chamadas).toHaveLength(4);
      expect(sqls(client)[0]).toBe("BEGIN");
      expect(sqls(client)[2]).toMatch(/^UPDATE produto SET/);
      expect(sqls(client)[3]).toBe("COMMIT");
      expect(resposta).toEqual({ idproduto: ITEM });
    });
  });

  describe("editarProduto: so a quantidade por caixa (261231-eto)", () => {
    // 10 = 1 x 2 (soma 0.5), caixa com 10; 20 = 10 x 1
    function prepararCaixa(custoGravado: number) {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const unidade = custoGravado / 10;
      const client = clienteFalso({
        produtos: [
          produtoComCusto(1, 0.25),
          produtoComCusto(10, custoGravado, {}, 10),
          produtoComCusto(20, unidade),
        ],
        composicao: [componente(10, 1, 2), componente(20, 10, 1)],
      });
      pool.connect = jest.fn().mockResolvedValue(client);
      return client;
    }

    it("ETO-Q1: composto consistente reescala a caixa e nao mexe acima", async () => {
      const client = prepararCaixa(5);

      const resposta = await service.editarProduto(10, { quantidadecaixa: 20 });

      const [escrita, ...acima] = escritasEmProduto(client);
      expect(escrita.colunas).toMatchObject({
        quantidadecaixa: 20,
        valorcustocaixa: 10,
        valorcustounitario: 0.5,
        custorealcaixa: 10,
        custorealunitario: 0.5,
      });
      expect(acima).toEqual([]);
      expect(resposta).toEqual({ idproduto: 10 });
      expect(client.chamadas[0].sql).toBe("BEGIN");
      expect(client.chamadas[client.chamadas.length - 1].sql).toBe("COMMIT");
    });

    it("ETO-Q2: composto divergente mantem o custo da caixa e propaga o novo unitario", async () => {
      const client = prepararCaixa(8);

      const resposta = await service.editarProduto(10, { quantidadecaixa: 20 });

      const [escrita, acima] = escritasEmProduto(client);
      expect(escrita.colunas).not.toHaveProperty("valorcustocaixa");
      expect(escrita.colunas).toMatchObject({ custorealunitario: 0.4 });
      expect(acima).toMatchObject({ idproduto: 20, colunas: { valorcustocaixa: 0.4 } });
      expect(resposta.recalculoCompostos).toHaveLength(1);
    });

    it("ETO-Q3: produto sem composicao nao tem o custo da caixa reescalado", async () => {
      const client = prepararCaixa(5);

      await service.editarProduto(1, { quantidadecaixa: 2 });

      const [escrita] = escritasEmProduto(client);
      expect(escrita.colunas).not.toHaveProperty("valorcustocaixa");
      expect(client.chamadas[2].sql).toMatch(/FROM produto_composto ORDER BY/);
    });

    it("ETO-Q4: quantidade enviada junto com um custo nao consulta a composicao antes", async () => {
      const client = prepararCaixa(5);

      await service.editarProduto(10, { quantidadecaixa: 20, valorcustocaixa: 5 });

      expect(client.chamadas[3].sql).toMatch(/ORDER BY idproduto FOR UPDATE NOWAIT$/);
      expect(escritasEmProduto(client)[0].colunas).toMatchObject({ valorcustocaixa: 5 });
    });
  });

  describe("editarProduto: quantidadecaixa em composto (261231-eto)", () => {
    // 10 = 1 x 1 (soma 1.480); 20 = 10 x 1
    function preparar(quantidade: number) {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = clienteFalso({
        produtos: [
          produtoComCusto(1, 1.48),
          produtoComCusto(10, 1.48, {}, quantidade),
          produtoComCusto(20, Number((1.48 / quantidade).toFixed(3))),
        ],
        composicao: [componente(10, 1, 1), componente(20, 10, 1)],
      });
      pool.connect = jest.fn().mockResolvedValue(client);
      return client;
    }

    it("ETO-Q5: de 1 para 4 e base unidade: caixa 5.920, unitario 1.480, nada acima", async () => {
      const client = preparar(1);

      const resposta = await service.editarProduto(10, { quantidadecaixa: 4 });

      const escritas = escritasEmProduto(client);
      expect(escritas).toHaveLength(1);
      expect(escritas[0].colunas).toMatchObject({
        quantidadecaixa: 4,
        valorcustocaixa: 5.92,
        valorcustounitario: 1.48,
        custorealunitario: 1.48,
      });
      expect(resposta).toEqual({ idproduto: 10 });
    });

    it("ETO-Q6: folha que rende N envia valorcustocaixa junto: unitario 0.37", async () => {
      const client = preparar(1);

      await service.editarProduto(10, { quantidadecaixa: 4, valorcustocaixa: 1.48 });

      const [folha, acima] = escritasEmProduto(client);
      expect(folha.colunas).toMatchObject({ valorcustocaixa: 1.48, custorealunitario: 0.37 });
      expect(acima).toMatchObject({ idproduto: 20, colunas: { valorcustocaixa: 0.37 } });
    });

    it("ETO-Q7: na base caixa, mudar a quantidade mantem a caixa e muda o unitario", async () => {
      const client = preparar(4);

      await service.editarProduto(10, { quantidadecaixa: 5 });

      const [folha, acima] = escritasEmProduto(client);
      expect(folha.colunas).not.toHaveProperty("valorcustocaixa");
      expect(folha.colunas).toMatchObject({ custorealunitario: 0.296 });
      expect(acima).toMatchObject({ idproduto: 20, colunas: { valorcustocaixa: 0.296 } });
    });
  });

  describe("campos fiscais novos e IBS/CBS (261231-iuu)", () => {
    // Codigos e aliquotas inventados: o mock responde a consulta das tabelas
    const CST_DE_TESTE = "999";
    const CLASSE_DE_TESTE = "999999";
    const ALIQUOTA_IBS_DE_TESTE = 1.5;
    const ALIQUOTA_CBS_DE_TESTE = 2;
    const TODOS_EXISTEM = { cst_existe: true, classe_existe: true, classe_nota: true };
    const CONSULTA = /EXISTS .*FROM cst_ibscbs/;

    type Consulta = Record<string, boolean> | Error;

    function preparar(consulta: Consulta = TODOS_EXISTEM, linha: Record<string, unknown> = {}) {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(comTravaFalsa(client));
      client.query.mockImplementation(async (sql: string) => {
        if (CONSULTA.test(sql)) {
          if (consulta instanceof Error) throw consulta;
          return { rows: [consulta] };
        }
        if (sql.startsWith("INSERT INTO produto")) return { rows: [{ idproduto: 42 }] };
        if (sql.startsWith("SELECT descricaoproduto, valorcustocaixa")) return { rows: [linha] };
        return { rows: [] };
      });
      const textos = () => client.query.mock.calls.map(([sql]: [string]) => String(sql));
      const escrita = (inicio: string) =>
        client.query.mock.calls.find(([sql]: [string]) => String(sql).startsWith(inicio));
      return { client, textos, escrita };
    }

    async function criar(campos: Record<string, unknown> = {}, consulta?: Consulta) {
      const cenario = preparar(consulta);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const avisar = jest.spyOn((service as any)["logger"], "warn").mockImplementation(() => {});
      const resposta = await service.criarProduto({ descricaoproduto: "Papel A4", ...campos });
      const [sql, params] = cenario.escrita("INSERT INTO produto")!;
      return {
        ...cenario,
        resposta,
        avisar,
        col: (nome: string) => getInsertColValue(String(sql), params as unknown[], nome),
      };
    }

    function configurar(parcial: Record<string, string> = {}) {
      Object.assign(process.env, {
        ATHOS_PADRAO_IBSCBS_CST: CST_DE_TESTE,
        ATHOS_PADRAO_IBSCBS_CCLASSTRIB: CLASSE_DE_TESTE,
        ATHOS_PADRAO_IBS_ALIQUOTA: String(ALIQUOTA_IBS_DE_TESTE),
        ATHOS_PADRAO_CBS_ALIQUOTA: String(ALIQUOTA_CBS_DE_TESTE),
        ...parcial,
      });
    }

    const IBSCBS = ["cstibscbs", "cclasstribibscbs", "ibsaliquota", "cbsaliquota"];

    it("aplica os padroes da secao 3.2 e os registra", async () => {
      mockDefaultsService.getDefaults.mockResolvedValueOnce({ piscst: "91", cofinscst: "92" });

      const { col, resposta } = await criar();

      const esperados = {
        piscstnfe: "91",
        cofinscstnfe: "92",
        pisaliquota: 0,
        pisaliquotanfe: 0,
        cofinsaliquota: 0,
        cofinsaliquotanfe: 0,
        ncmtipo: 0,
        idcfopsaidaiterestadual: "6102",
        tributacaonfesimples: "00",
        tributacaonfelucro: "00",
        utilizareducaoibscbs: false,
        porcreducaoibs: 0,
        porcreducaocbs: 0,
      };
      for (const [campo, valor] of Object.entries(esperados)) expect(col(campo)).toBe(valor);
      expect(resposta.padroesAplicados).toMatchObject(esperados);
      for (const campo of ["cest", "ncmex", "ipicst", "ipisaida", "cfoptroca", ...IBSCBS]) {
        expect(col(campo)).toBeUndefined();
      }
    });

    it("espelhos usam o piscst, cofinscst e tributacaonfe enviados", async () => {
      mockDefaultsService.getDefaults.mockResolvedValueOnce({ piscst: "91", cofinscst: "92" });

      const { col } = await criar({ piscst: "81", cofinscst: "82", tributacaonfe: "90" });

      expect(col("piscstnfe")).toBe("81");
      expect(col("cofinscstnfe")).toBe("82");
      expect(col("tributacaonfesimples")).toBe("90");
      expect(col("tributacaonfelucro")).toBe("90");
    });

    it("venda sem CFOP 5102 deixa o interestadual vazio e avisa", async () => {
      const { col, resposta } = await criar({ idcfopsaida: "5405" });

      expect(col("idcfopsaidaiterestadual")).toBeUndefined();
      expect(resposta.avisos.join(" ")).toContain("CFOP interestadual");
    });

    it("grava os campos novos enviados", async () => {
      const enviados = {
        cest: "9999999",
        ncmex: "99",
        cfoptroca: "1999",
        ipicst: "99",
        ipisaida: 1.5,
        codigoenquadramentoipi: "999",
        codigobeneficiofiscal: "TESTE1",
        codigobeneficiofiscalnfe: "TESTE2",
        pisaliquota: 1.5,
        idcfopsaidaiterestadual: "6999",
      };

      const { col, resposta } = await criar(enviados);

      for (const [campo, valor] of Object.entries(enviados)) expect(col(campo)).toBe(valor);
      expect(resposta.padroesAplicados).not.toHaveProperty("pisaliquota");
    });

    it("configuracao ausente: nada de IBS/CBS, aviso e nenhuma consulta", async () => {
      const { col, resposta, textos, avisar } = await criar();

      for (const campo of IBSCBS) expect(col(campo)).toBeUndefined();
      expect(resposta.avisos).toContainEqual(expect.stringContaining("IBS/CBS sem configuracao"));
      expect(textos().some((sql) => CONSULTA.test(sql))).toBe(false);
      expect(avisar).not.toHaveBeenCalled();
    });

    it.each([
      ["parcial", { ATHOS_PADRAO_CBS_ALIQUOTA: "" }, TODOS_EXISTEM],
      ["com formato invalido", { ATHOS_PADRAO_IBSCBS_CST: "9" }, TODOS_EXISTEM],
      ["com aliquota invalida", { ATHOS_PADRAO_IBS_ALIQUOTA: "1,5" }, TODOS_EXISTEM],
      ["com CST desconhecido", {}, { ...TODOS_EXISTEM, cst_existe: false }],
      ["com classificacao desconhecida", {}, { ...TODOS_EXISTEM, classe_existe: false }],
      ["de outro CST", { ATHOS_PADRAO_IBSCBS_CCLASSTRIB: "888888" }, TODOS_EXISTEM],
      ["sem NF-e nem NFC-e", {}, { ...TODOS_EXISTEM, classe_nota: false }],
      ["com a consulta falhando", {}, new Error("sem permissao")],
    ] as [string, Record<string, string>, Consulta][])(
      "configuracao %s: ignora tudo, avisa e cria",
      async (_nome, parcial, consulta) => {
        configurar(parcial);

        const { col, resposta, avisar } = await criar({}, consulta);

        expect(resposta.idproduto).toBe(42);
        for (const campo of IBSCBS) expect(col(campo)).toBeUndefined();
        expect(resposta.avisos).toContainEqual(expect.stringContaining("IBS/CBS ignorada"));
        expect(avisar).toHaveBeenCalled();
      },
    );

    it("configuracao completa e valida preenche as quatro colunas", async () => {
      configurar();

      const { col, resposta } = await criar();

      expect(IBSCBS.map(col)).toEqual([
        CST_DE_TESTE,
        CLASSE_DE_TESTE,
        ALIQUOTA_IBS_DE_TESTE,
        ALIQUOTA_CBS_DE_TESTE,
      ]);
      expect(resposta.padroesAplicados).toMatchObject({ cstibscbs: CST_DE_TESTE });
      expect(resposta.avisos.join(" ")).not.toContain("IBS/CBS");
    });

    it("configuracao completa nao troca a aliquota enviada", async () => {
      configurar();

      const { col } = await criar({ ibsaliquota: 0 });

      expect(col("ibsaliquota")).toBe(0);
      expect(col("cbsaliquota")).toBe(ALIQUOTA_CBS_DE_TESTE);
    });

    it("com CST e classificacao enviados nada vem da configuracao; sem aliquotas avisa", async () => {
      configurar({ ATHOS_PADRAO_IBSCBS_CCLASSTRIB: "999998" });

      const { col, resposta } = await criar({
        cstibscbs: CST_DE_TESTE,
        cclasstribibscbs: CLASSE_DE_TESTE,
        ibsaliquota: 3,
      });

      expect(col("cclasstribibscbs")).toBe(CLASSE_DE_TESTE);
      expect(col("ibsaliquota")).toBe(3);
      expect(col("cbsaliquota")).toBeUndefined();
      expect(resposta.avisos).toContainEqual(expect.stringContaining("aliquotas"));
    });

    it.each([
      ["so o CST", { cstibscbs: CST_DE_TESTE }, TODOS_EXISTEM, "juntos"],
      ["so a classificacao", { cclasstribibscbs: CLASSE_DE_TESTE }, TODOS_EXISTEM, "juntos"],
      [
        "CST desconhecido",
        { cstibscbs: CST_DE_TESTE, cclasstribibscbs: CLASSE_DE_TESTE },
        { ...TODOS_EXISTEM, cst_existe: false },
        "CST IBS/CBS 999 nao existe",
      ],
      [
        "classificacao desconhecida",
        { cstibscbs: CST_DE_TESTE, cclasstribibscbs: CLASSE_DE_TESTE },
        { ...TODOS_EXISTEM, classe_existe: false },
        "999999 nao existe",
      ],
      [
        "classificacao de outro CST",
        { cstibscbs: CST_DE_TESTE, cclasstribibscbs: "888888" },
        TODOS_EXISTEM,
        "nao pertence",
      ],
      [
        "classificacao sem NF-e nem NFC-e",
        { cstibscbs: CST_DE_TESTE, cclasstribibscbs: CLASSE_DE_TESTE },
        { ...TODOS_EXISTEM, classe_nota: false },
        "NF-e",
      ],
      ["reducao sem utilizar", { porcreducaoibs: 10 }, TODOS_EXISTEM, "utilizareducaoibscbs"],
    ] as [string, Record<string, unknown>, Consulta, string][])(
      "criar com %s: 422 sem INSERT",
      async (_nome, campos, consulta, mensagem) => {
        configurar();
        const { textos } = preparar(consulta);

        const promessa = service.criarProduto({ descricaoproduto: "Papel A4", ...campos });

        await expect(promessa).rejects.toBeInstanceOf(UnprocessableEntityException);
        await expect(promessa).rejects.toThrow(mensagem);
        expect(textos().some((sql) => sql.startsWith("INSERT"))).toBe(false);
      },
    );

    const linha = {
      descricaoproduto: "Papel A4",
      cstibscbs: CST_DE_TESTE,
      cclasstribibscbs: CLASSE_DE_TESTE,
      utilizareducaoibscbs: true,
      porcreducaoibs: 10,
      porcreducaocbs: 0,
    };
    const inconsistente = { ...linha, cclasstribibscbs: "", utilizareducaoibscbs: false };

    it.each([
      ["so o CST sobre um produto sem classificacao", { cstibscbs: CST_DE_TESTE }, inconsistente],
      ["limpar so o CST", { cstibscbs: null }, linha],
      ["limpar so a classificacao", { cclasstribibscbs: null }, linha],
      ["classificacao de outro CST", { cclasstribibscbs: "888888" }, linha],
      ["desligar a reducao com percentual gravado", { utilizareducaoibscbs: false }, linha],
      ["percentual sem a reducao ligada", { porcreducaocbs: 5 }, inconsistente],
    ] as [string, Record<string, unknown>, Record<string, unknown>][])(
      "editar com %s: 422 sob a trava e sem UPDATE",
      async (_nome, campos, atual) => {
        const { textos } = preparar(TODOS_EXISTEM, atual);

        await expect(service.editarProduto(7, campos)).rejects.toBeInstanceOf(
          UnprocessableEntityException,
        );

        expect(textos().some((sql) => sql.startsWith("UPDATE"))).toBe(false);
        expect(textos()).toContain("BEGIN");
        expect(textos()).toContain("ROLLBACK");
      },
    );

    it.each([
      ["cstibscbs e classificacao", { cstibscbs: "888", cclasstribibscbs: "888888" }],
      ["limpar os dois com null", { cstibscbs: null, cclasstribibscbs: null }],
      ["utilizareducaoibscbs", { utilizareducaoibscbs: true }],
      ["porcreducaoibs sobre a reducao ja ligada", { porcreducaoibs: 20 }],
      ["porcreducaocbs sobre a reducao ja ligada", { porcreducaocbs: 20 }],
    ] as [string, Record<string, unknown>][])(
      "editar %s grava so o enviado, sob a trava",
      async (_nome, campos) => {
        const { textos, escrita } = preparar(TODOS_EXISTEM, linha);

        await service.editarProduto(7, campos);

        const [sql, params] = escrita("UPDATE produto SET")!;
        const colunas = [...String(sql).matchAll(/"(\w+)" = /g)].map(([, nome]) => nome);
        expect(colunas).toEqual(Object.keys(campos));
        expect(params).toEqual([1, ...Object.values(campos), 7]);
        expect(textos()).toContain("BEGIN");
        expect(textos()).toContain("COMMIT");
        expect(textos().find((s) => s.startsWith("SELECT descricaoproduto"))).toContain(
          "FOR UPDATE NOWAIT",
        );
      },
    );

    it("edicao de outro campo nao aplica padrao nem bloqueia valores gravados incoerentes", async () => {
      const { textos, escrita } = preparar({ ...TODOS_EXISTEM, cst_existe: false }, inconsistente);
      configurar();

      await service.editarProduto(7, { cest: "9999999", tributacaonfe: "90" });

      const [sql, params] = escrita("UPDATE produto SET")!;
      expect(String(sql)).toBe(
        'UPDATE produto SET idusuarioalteracao = $1, "cest" = $2, "tributacaonfe" = $3 WHERE idproduto = $4',
      );
      expect(params).toEqual([1, "9999999", "90", 7]);
      expect(textos()).not.toContain("BEGIN");
      expect(textos().some((s) => CONSULTA.test(s))).toBe(false);
      expect(mockDefaultsService.getDefaults).not.toHaveBeenCalled();
    });
  });

  describe("ipi no custo (261231-iuu)", () => {
    function prepararCaso(ipiDoItem: string | null = null) {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const caso = casoDoDocumento();
      if (ipiDoItem !== null) {
        const item = caso.produtos.find((p) => p.idproduto === ITEM)!;
        Object.assign(item, { ipi: ipiDoItem, custorealcaixa: "3.300", custorealunitario: "3.300" });
      }
      const client = clienteFalso(caso);
      pool.connect = jest.fn().mockResolvedValue(client);
      return client;
    }

    it("criacao grava ipi 0 por padrao e o enviado entra no custo", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      client.query.mockImplementation(async (sql: string) =>
        sql.startsWith("INSERT INTO produto") ? { rows: [{ idproduto: 42 }] } : { rows: [] },
      );
      const inserido = () => {
        const [sql, params] = client.query.mock.calls
          .filter(([texto]: [string]) => String(texto).startsWith("INSERT INTO produto"))
          .pop()!;
        return (nome: string) => getInsertColValue(String(sql), params as unknown[], nome);
      };

      await service.criarProduto({ descricaoproduto: "Sem ipi", valorcustocaixa: 100 });
      expect(inserido()("ipi")).toBe(0);
      expect(inserido()("custorealcaixa")).toBe(100);

      await service.criarProduto({ descricaoproduto: "Com ipi", valorcustocaixa: 100, ipi: 10 });
      expect(inserido()("ipi")).toBe(10);
      expect(inserido()("custorealcaixa")).toBe(110);
      expect(inserido()("custorealunitario")).toBe(110);
    });

    it("so o ipi passa pela trava e recalcula os dois niveis na mesma transacao", async () => {
      const client = prepararCaso();

      const resposta = await service.editarProduto(ITEM, { ipi: 10 });

      const [item, kit, superior] = escritasEmProduto(client);
      expect(item.colunas).toEqual({
        idusuarioalteracao: 1,
        ipi: 10,
        custorealcaixa: 3.3,
        custorealunitario: 3.3,
      });
      expect(kit).toMatchObject({ idproduto: KIT, colunas: { valorcustocaixa: 6.6 } });
      expect(superior).toMatchObject({ idproduto: KIT_SUPERIOR, colunas: { valorcustocaixa: 7.057 } });
      expect(client.travas.map((c) => c.sql).join(" ")).toContain("pg_try_advisory_lock");
      expect(client.chamadas[0].sql).toBe("BEGIN");
      expect(client.chamadas[client.chamadas.length - 1].sql).toBe("COMMIT");
      expect(resposta.recalculoCompostos).toHaveLength(2);
    });

    it("ipi null tira o ipi do custo e os compostos voltam", async () => {
      // Kit consistente com o item ja com ipi: 2 x 3.3
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = clienteFalso({
        produtos: [
          produtoComCusto(ITEM, 3, {
            ipi: "10.00",
            custorealcaixa: "3.300",
            custorealunitario: "3.300",
          }),
          produtoComCusto(KIT, 6.6),
        ],
        composicao: [componente(KIT, ITEM, 2)],
      });
      pool.connect = jest.fn().mockResolvedValue(client);

      await service.editarProduto(ITEM, { ipi: null as unknown as number });

      const [item, kit] = escritasEmProduto(client);
      expect(item.colunas).toMatchObject({ ipi: null, custorealcaixa: 3, custorealunitario: 3 });
      expect(kit).toMatchObject({ idproduto: KIT, colunas: { valorcustocaixa: 6 } });
    });

    it("reenviar o ipi que ja explica o custo nao consulta a composicao", async () => {
      const client = prepararCaso("10.00");

      await service.editarProduto(ITEM, { ipi: 10 });

      expect(escritasEmProduto(client)).toHaveLength(1);
      expect(client.chamadas.some((c) => c.sql.includes("FROM produto_composto"))).toBe(false);
    });
  });

  describe("alterarStatusProduto", () => {
    it("deactivate seta statusproduto e vendeproduto false (DPROD-01)", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);

      // [0] SELECT 1 (existência) → produto existe
      // [1] UPDATE → rowCount: 1
      client.query
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
        .mockResolvedValueOnce({ rowCount: 1 });

      const result = await service.alterarStatusProduto(7, false);

      expect(result).toEqual({ idproduto: 7, ativo: false });

      // Inspecionar o UPDATE: SQL deve conter statusproduto = $1 e vendeproduto = $1
      const allCalls = client.query.mock.calls;
      const updateCall = allCalls.find(([sql]: [string]) =>
        String(sql).toUpperCase().includes("UPDATE"),
      );
      expect(updateCall).toBeDefined();
      const updateSql = String(updateCall![0]);
      const updateParams = updateCall![1] as unknown[];
      expect(updateSql).toMatch(/statusproduto = \$1/);
      expect(updateSql).toMatch(/vendeproduto = \$1/);
      // params[0] === false (ativo)
      expect(updateParams[0]).toBe(false);
    });

    it("reactivate seta statusproduto e vendeproduto true (DPROD-02)", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);

      client.query
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
        .mockResolvedValueOnce({ rowCount: 1 });

      const result = await service.alterarStatusProduto(7, true);

      expect(result).toEqual({ idproduto: 7, ativo: true });

      const allCalls = client.query.mock.calls;
      const updateCall = allCalls.find(([sql]: [string]) =>
        String(sql).toUpperCase().includes("UPDATE"),
      );
      expect(updateCall).toBeDefined();
      const updateParams = updateCall![1] as unknown[];
      // params[0] === true (ativo)
      expect(updateParams[0]).toBe(true);
    });

    it("produto inexistente lanca NotFoundException (404) e nao emite UPDATE", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);

      // SELECT 1 retorna rows vazio → produto não encontrado
      client.query.mockResolvedValueOnce({ rows: [] });

      await expect(
        service.alterarStatusProduto(999, false),
      ).rejects.toThrow("Produto 999 nao encontrado");

      // client.release deve ser chamado mesmo na exceção
      expect(client.release).toHaveBeenCalled();

      // Nenhum UPDATE deve ter sido emitido
      const allCalls = client.query.mock.calls;
      const updateCalls = allCalls.filter(([sql]: [string]) =>
        String(sql).toUpperCase().includes("UPDATE"),
      );
      expect(updateCalls).toHaveLength(0);
    });

    it("nunca emite DELETE apos deactivate e reactivate (DPROD-03)", async () => {
      // Executar deactivate
      {
        const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
        const client = { query: jest.fn(), release: jest.fn() };
        pool.connect = jest.fn().mockResolvedValue(client);

        client.query
          .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
          .mockResolvedValueOnce({ rowCount: 1 });

        await service.alterarStatusProduto(7, false);

        const allSqls = client.query.mock.calls.map(([sql]: [string]) => String(sql).toUpperCase());
        expect(allSqls.every((sql) => !sql.includes("DELETE"))).toBe(true);
      }

      // Executar reactivate
      {
        const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
        const client = { query: jest.fn(), release: jest.fn() };
        pool.connect = jest.fn().mockResolvedValue(client);

        client.query
          .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
          .mockResolvedValueOnce({ rowCount: 1 });

        await service.alterarStatusProduto(7, true);

        const allSqls = client.query.mock.calls.map(([sql]: [string]) => String(sql).toUpperCase());
        expect(allSqls.every((sql) => !sql.includes("DELETE"))).toBe(true);
      }
    });

    it("escreve apenas na tabela produto (SPROD-01)", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);

      client.query
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
        .mockResolvedValueOnce({ rowCount: 1 });

      await service.alterarStatusProduto(5, false);

      const allCalls = client.query.mock.calls;
      // O único write (UPDATE) deve ter alvo produto
      const writeCalls = allCalls.filter(([sql]: [string]) =>
        String(sql).toUpperCase().includes("UPDATE"),
      );
      expect(writeCalls.length).toBe(1);
      writeCalls.forEach(([sql]: [string]) => {
        expect(String(sql).toUpperCase()).toMatch(/UPDATE PRODUTO SET/);
      });
    });
  });
});
