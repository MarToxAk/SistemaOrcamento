import { Test, TestingModule } from "@nestjs/testing";
import {
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
  UnprocessableEntityException,
  ValidationPipe,
} from "@nestjs/common";
import { AthosProdutoCompostoService } from "./athos-produto-composto.service";
import { AthosProdutoService } from "./athos-produto.service";
import {
  AplicarRecalculoCompostosDto,
  PreviaRecalculoCompostosDto,
} from "./dto/recalculo-compostos.dto";
import {
  casoDoDocumento,
  clienteFalso,
  componente,
  comTravaFalsa,
  escritasEmProduto,
  ITEM,
  ITEM_AVULSO,
  KIT,
  KIT_SUPERIOR,
  produtoComCusto,
  produtoRow,
} from "./__fixtures__/composto.fixtures";

// Mock do módulo pg — deve vir antes dos imports do serviço
jest.mock("pg", () => {
  const mClient = { query: jest.fn(), release: jest.fn() };
  const mPool = { connect: jest.fn().mockResolvedValue(mClient), on: jest.fn() };
  return { Pool: jest.fn(() => mPool) };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const pgMock = require("pg");

describe("AthosProdutoCompostoService", () => {
  let service: AthosProdutoCompostoService;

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
    const module: TestingModule = await Test.createTestingModule({
      providers: [AthosProdutoCompostoService],
    }).compile();
    service = module.get<AthosProdutoCompostoService>(AthosProdutoCompostoService);
  });

  afterEach(() => jest.clearAllMocks());

  // ---------------------------------------------------------------------------
  // listarPorMaster
  // ---------------------------------------------------------------------------

  describe("listarPorMaster", () => {
    it("COMP-01-404: lanca NotFoundException quando idprodutomaster nao existe", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      // master check returns empty
      client.query.mockResolvedValueOnce({ rows: [] });

      await expect(service.listarPorMaster(999)).rejects.toThrow(NotFoundException);
      expect(client.release).toHaveBeenCalled();
    });

    it("COMP-01-empty: retorna [] quando master existe mas nao tem componentes", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      client.query
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // master exists
        .mockResolvedValueOnce({ rows: [] }); // no components

      const result = await service.listarPorMaster(42);
      expect(result).toEqual([]);
    });

    it("COMP-01-list: retorna lista enriquecida ordenada por idprodutocomposto", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      const mockRow = {
        idprodutocomposto: 1,
        idprodutodetail: 10,
        descricaoproduto: "Papel A4",
        statusproduto: true,
        quantidade: "5",
      };
      client.query
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
        .mockResolvedValueOnce({ rows: [mockRow] });

      const result = await service.listarPorMaster(42);
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject(mockRow);
    });

    it("COMP-01-inactive: inclui componentes com statusproduto=false (D-04)", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      client.query
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
        .mockResolvedValueOnce({
          rows: [
            {
              idprodutocomposto: 2,
              idprodutodetail: 20,
              statusproduto: false,
              descricaoproduto: "Produto Inativo",
              quantidade: "3",
            },
          ],
        });

      const result = await service.listarPorMaster(42);
      expect(result).toHaveLength(1);
      expect(result[0].statusproduto).toBe(false);
    });

    it("COMP-01-leftjoin: SQL usa LEFT JOIN (nao INNER JOIN)", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = { query: jest.fn(), release: jest.fn() };
      pool.connect = jest.fn().mockResolvedValue(client);
      client.query
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
        .mockResolvedValueOnce({ rows: [] });

      await service.listarPorMaster(42);

      const sqls: string[] = client.query.mock.calls.map(([sql]: [string]) =>
        String(sql).toUpperCase(),
      );
      const joinSql = sqls.find((s) => s.includes("LEFT JOIN"));
      expect(joinSql).toBeDefined();
    });

    it("propaga erro quando pool.connect falha", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      pool.connect = jest.fn().mockRejectedValue(new Error("connection refused"));

      await expect(service.listarPorMaster(1)).rejects.toThrow();
    });
  });

  // ---------------------------------------------------------------------------
  // adicionarComponente
  // ---------------------------------------------------------------------------

  /**
   * Helper: cria um novo client mock e conecta ao pool.
   * Retorna o client para que os testes sequenciem os mockResolvedValueOnce.
   */
  function makeClient() {
    const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
    const client = { query: jest.fn(), release: jest.fn() };
    pool.connect = jest.fn().mockResolvedValue(comTravaFalsa(client));
    return client;
  }

  /**
   * Sequencia os mocks para o caminho de sucesso completo.
   *
   * Ordem das queries em adicionarComponente:
   *   1. BEGIN
   *   2. validarFkExiste master  (SELECT 1 FROM "produto" WHERE "idproduto" = $1)
   *   3. validarFkExiste detail  (SELECT 1 FROM "produto" WHERE "idproduto" = $1)
   *   4. SELECT statusproduto    (status do detail)
   *   5. SELECT duplicata        (produto_composto WHERE master+detail)
   *   6. SELECT count total      (componentes do master)
   *   7. SELECT composicao       (antes da escrita)
   *   8. INSERT RETURNING        (nova linha produto_composto)
   *   9. UPDATE flag             (apenas se ehPrimeiro)
   *  10. SELECT composicao       (depois da escrita; vazia: nada a recalcular)
   *  11. COMMIT
   */
  function setupSuccessPath(
    client: { query: jest.Mock; release: jest.Mock },
    opts: { total: number; idprodutocomposto?: number },
  ) {
    const id = opts.idprodutocomposto ?? 7;
    const total = opts.total;

    client.query
      .mockResolvedValueOnce({ rows: [] }) // 1. BEGIN
      .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // 2. validarFkExiste master
      .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // 3. validarFkExiste detail
      .mockResolvedValueOnce({ rows: [{ statusproduto: true }] }) // 4. SELECT statusproduto
      .mockResolvedValueOnce({ rows: [] }) // 5. SELECT duplicata (nao existe)
      .mockResolvedValueOnce({ rows: [{ total }] }) // 6. SELECT count
      .mockResolvedValueOnce({ rows: [] }) // 7. SELECT composicao antes
      .mockResolvedValueOnce({ rows: [{ idprodutocomposto: id }] }) // 8. INSERT RETURNING
      .mockResolvedValue({ rows: [] }); // flag (se primeiro), composicao depois e COMMIT
  }

  describe("adicionarComponente", () => {
    // ------------------------------------------------------------------
    // Cenario: sucesso primeiro componente (ehPrimeiro = true)
    // ------------------------------------------------------------------
    it("COMP-02-success-primeiro: retorna { idprodutocomposto } e dispara UPDATE usaprodutocomposto=true", async () => {
      const client = makeClient();
      setupSuccessPath(client, { total: 0, idprodutocomposto: 7 });

      const result = await service.adicionarComponente(42, {
        idprodutodetail: 10,
        quantidade: 2,
      });

      expect(result).toEqual({ idprodutocomposto: 7, recalculoCompostos: [] });

      // Verificar que alguma query chamada contem "usaprodutocomposto"
      const allSqls: string[] = client.query.mock.calls.map(([sql]: [string]) => String(sql));
      const flagQuery = allSqls.find((s) => s.includes("usaprodutocomposto"));
      expect(flagQuery).toBeDefined();

      expect(client.release).toHaveBeenCalled();
    });

    // ------------------------------------------------------------------
    // Cenario: sucesso N-esimo componente (ehPrimeiro = false)
    // ------------------------------------------------------------------
    it("COMP-02-success-nesimo: retorna { idprodutocomposto } sem disparar UPDATE de flag", async () => {
      const client = makeClient();

      // Para N-esimo: total = 2, sem UPDATE de flag
      client.query
        .mockResolvedValueOnce({ rows: [] }) // BEGIN
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // validarFkExiste master
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // validarFkExiste detail
        .mockResolvedValueOnce({ rows: [{ statusproduto: true }] }) // statusproduto
        .mockResolvedValueOnce({ rows: [] }) // duplicata
        .mockResolvedValueOnce({ rows: [{ total: 2 }] }) // count (N-esimo)
        .mockResolvedValueOnce({ rows: [] }) // composicao antes
        .mockResolvedValueOnce({ rows: [{ idprodutocomposto: 99 }] }) // INSERT RETURNING
        .mockResolvedValueOnce({ rows: [] }) // composicao depois (sem UPDATE de flag)
        .mockResolvedValueOnce({ rows: [] }); // COMMIT

      const result = await service.adicionarComponente(42, {
        idprodutodetail: 10,
        quantidade: 1.5,
      });

      expect(result).toEqual({ idprodutocomposto: 99, recalculoCompostos: [] });

      // Verificar que NENHUMA query contem "usaprodutocomposto"
      const allSqls: string[] = client.query.mock.calls.map(([sql]: [string]) => String(sql));
      const flagQuery = allSqls.find((s) => s.includes("usaprodutocomposto"));
      expect(flagQuery).toBeUndefined();

      expect(client.release).toHaveBeenCalled();
    });

    // ------------------------------------------------------------------
    // INSERT usa RETURNING e nao usa MAX
    // ------------------------------------------------------------------
    it("COMP-06-returning: SQL do INSERT contem RETURNING e nao contem MAX(", async () => {
      const client = makeClient();
      setupSuccessPath(client, { total: 0, idprodutocomposto: 5 });

      await service.adicionarComponente(42, { idprodutodetail: 11, quantidade: 1 });

      const allSqls: string[] = client.query.mock.calls.map(([sql]: [string]) => String(sql));
      const insertSql = allSqls.find((s) => s.toUpperCase().includes("INSERT"));
      expect(insertSql).toBeDefined();
      expect(insertSql!.toUpperCase()).toContain("RETURNING");
      expect(insertSql!.toUpperCase()).not.toContain("MAX(");
    });

    // ------------------------------------------------------------------
    // Guarda: auto-referencia (master == detail)
    // ------------------------------------------------------------------
    it("COMP-02-autoref: rejeita com UnprocessableEntityException sem tocar INSERT", async () => {
      const client = makeClient();
      // Nenhuma query deve ser chamada (guarda antes do BEGIN)

      await expect(
        service.adicionarComponente(42, { idprodutodetail: 42, quantidade: 1 }),
      ).rejects.toThrow(UnprocessableEntityException);

      // Nenhum INSERT chamado
      const allSqls: string[] = client.query.mock.calls.map(([sql]: [string]) => String(sql));
      const insertSql = allSqls.find((s) => s.toUpperCase().includes("INSERT"));
      expect(insertSql).toBeUndefined();
    });

    // ------------------------------------------------------------------
    // Guarda: master inexistente
    // ------------------------------------------------------------------
    it("COMP-02-master-nao-encontrado: rejeita com UnprocessableEntityException", async () => {
      const client = makeClient();
      client.query
        .mockResolvedValueOnce({ rows: [] }) // BEGIN
        .mockResolvedValueOnce({ rows: [] }) // validarFkExiste master -> NOT FOUND
        .mockResolvedValueOnce({ rows: [] }); // ROLLBACK

      await expect(
        service.adicionarComponente(999, { idprodutodetail: 10, quantidade: 1 }),
      ).rejects.toThrow(UnprocessableEntityException);

      // ROLLBACK deve ter sido chamado
      const allSqls: string[] = client.query.mock.calls.map(([sql]: [string]) => String(sql));
      expect(allSqls.some((s) => s === "ROLLBACK")).toBe(true);
      expect(client.release).toHaveBeenCalled();
    });

    // ------------------------------------------------------------------
    // Guarda: detail inexistente
    // ------------------------------------------------------------------
    it("COMP-02-detail-nao-encontrado: rejeita com UnprocessableEntityException", async () => {
      const client = makeClient();
      client.query
        .mockResolvedValueOnce({ rows: [] }) // BEGIN
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // validarFkExiste master -> OK
        .mockResolvedValueOnce({ rows: [] }) // validarFkExiste detail -> NOT FOUND
        .mockResolvedValueOnce({ rows: [] }); // ROLLBACK

      await expect(
        service.adicionarComponente(42, { idprodutodetail: 999, quantidade: 1 }),
      ).rejects.toThrow(UnprocessableEntityException);

      const allSqls: string[] = client.query.mock.calls.map(([sql]: [string]) => String(sql));
      expect(allSqls.some((s) => s === "ROLLBACK")).toBe(true);
      expect(client.release).toHaveBeenCalled();
    });

    // ------------------------------------------------------------------
    // Guarda: detail inativo (statusproduto=false)
    // ------------------------------------------------------------------
    it("COMP-02-detail-inativo: rejeita com UnprocessableEntityException quando statusproduto=false", async () => {
      const client = makeClient();
      client.query
        .mockResolvedValueOnce({ rows: [] }) // BEGIN
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // validarFkExiste master
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // validarFkExiste detail
        .mockResolvedValueOnce({ rows: [{ statusproduto: false }] }) // statusproduto=false -> INATIVO
        .mockResolvedValueOnce({ rows: [] }); // ROLLBACK

      await expect(
        service.adicionarComponente(42, { idprodutodetail: 20, quantidade: 1 }),
      ).rejects.toThrow(UnprocessableEntityException);

      const allSqls: string[] = client.query.mock.calls.map(([sql]: [string]) => String(sql));
      expect(allSqls.some((s) => s === "ROLLBACK")).toBe(true);
      expect(client.release).toHaveBeenCalled();
    });

    // ------------------------------------------------------------------
    // Guarda: par duplicado (SELECT duplicata retorna linha)
    // ------------------------------------------------------------------
    it("COMP-02-duplicata: rejeita com ConflictException quando par ja existe", async () => {
      const client = makeClient();
      client.query
        .mockResolvedValueOnce({ rows: [] }) // BEGIN
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // validarFkExiste master
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // validarFkExiste detail
        .mockResolvedValueOnce({ rows: [{ statusproduto: true }] }) // statusproduto
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // duplicata EXISTE -> conflict
        .mockResolvedValueOnce({ rows: [] }); // ROLLBACK

      await expect(
        service.adicionarComponente(42, { idprodutodetail: 10, quantidade: 1 }),
      ).rejects.toThrow(ConflictException);

      const allSqls: string[] = client.query.mock.calls.map(([sql]: [string]) => String(sql));
      expect(allSqls.some((s) => s === "ROLLBACK")).toBe(true);
      expect(client.release).toHaveBeenCalled();
    });

    // ------------------------------------------------------------------
    // ROLLBACK chamado em todos os caminhos de erro
    // ------------------------------------------------------------------
    it("garante client.release chamado mesmo em erro de conexao (pool.connect falha)", async () => {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      pool.connect = jest.fn().mockRejectedValue(new Error("connection refused"));

      // Sem client -> nao tem release para checar, mas o service nao deve travar
      await expect(
        service.adicionarComponente(42, { idprodutodetail: 10, quantidade: 1 }),
      ).rejects.toThrow();
    });

    // ------------------------------------------------------------------
    // Mapeamento de erro pg: 42501 -> 500 InternalServerErrorException
    // ------------------------------------------------------------------
    it("COMP-06-42501: mapeia pg 42501 para InternalServerErrorException (500) com mensagem de GRANT", async () => {
      const client = makeClient();
      const pgError = Object.assign(new Error("permission denied"), { code: "42501" });

      client.query
        .mockResolvedValueOnce({ rows: [] }) // BEGIN
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // validarFkExiste master
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // validarFkExiste detail
        .mockResolvedValueOnce({ rows: [{ statusproduto: true }] }) // statusproduto
        .mockResolvedValueOnce({ rows: [] }) // duplicata
        .mockResolvedValueOnce({ rows: [{ total: 0 }] }) // count
        .mockResolvedValueOnce({ rows: [] }) // composicao antes
        .mockRejectedValueOnce(pgError) // INSERT -> 42501
        .mockResolvedValueOnce({ rows: [] }); // ROLLBACK

      await expect(
        service.adicionarComponente(42, { idprodutodetail: 10, quantidade: 1 }),
      ).rejects.toThrow(InternalServerErrorException);

      expect(client.release).toHaveBeenCalled();
    });

    it("COMP-06-42501-mensagem: mensagem de 42501 menciona GRANT", async () => {
      const client = makeClient();
      const pgError = Object.assign(new Error("permission denied"), { code: "42501" });

      client.query
        .mockResolvedValueOnce({ rows: [] }) // BEGIN
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // validarFkExiste master
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // validarFkExiste detail
        .mockResolvedValueOnce({ rows: [{ statusproduto: true }] }) // statusproduto
        .mockResolvedValueOnce({ rows: [] }) // duplicata
        .mockResolvedValueOnce({ rows: [{ total: 0 }] }) // count
        .mockResolvedValueOnce({ rows: [] }) // composicao antes
        .mockRejectedValueOnce(pgError) // INSERT -> 42501
        .mockResolvedValueOnce({ rows: [] }); // ROLLBACK

      let thrownError: InternalServerErrorException | null = null;
      try {
        await service.adicionarComponente(42, { idprodutodetail: 10, quantidade: 1 });
      } catch (e) {
        thrownError = e as InternalServerErrorException;
      }

      expect(thrownError).toBeInstanceOf(InternalServerErrorException);
      // Mensagem deve orientar operador sobre o GRANT
      const msg = thrownError!.message;
      expect(msg.toLowerCase()).toContain("grant");
    });

    // ------------------------------------------------------------------
    // Mapeamento de erro pg: 22003 -> 422 UnprocessableEntityException
    // ------------------------------------------------------------------
    it("COMP-06-22003: mapeia pg 22003 para UnprocessableEntityException (overflow numeric)", async () => {
      const client = makeClient();
      const pgError = Object.assign(new Error("numeric field overflow"), { code: "22003" });

      client.query
        .mockResolvedValueOnce({ rows: [] }) // BEGIN
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // validarFkExiste master
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // validarFkExiste detail
        .mockResolvedValueOnce({ rows: [{ statusproduto: true }] }) // statusproduto
        .mockResolvedValueOnce({ rows: [] }) // duplicata
        .mockResolvedValueOnce({ rows: [{ total: 0 }] }) // count
        .mockResolvedValueOnce({ rows: [] }) // composicao antes
        .mockRejectedValueOnce(pgError) // INSERT -> 22003
        .mockResolvedValueOnce({ rows: [] }); // ROLLBACK

      await expect(
        service.adicionarComponente(42, { idprodutodetail: 10, quantidade: 9999999.999 }),
      ).rejects.toThrow(UnprocessableEntityException);

      expect(client.release).toHaveBeenCalled();
    });

    // ------------------------------------------------------------------
    // Mapeamento de erro pg: 23505 -> 409 ConflictException (defensivo)
    // ------------------------------------------------------------------
    it("COMP-06-23505: mapeia pg 23505 para ConflictException (409) (defensivo)", async () => {
      const client = makeClient();
      const pgError = Object.assign(new Error("duplicate key value"), { code: "23505" });

      client.query
        .mockResolvedValueOnce({ rows: [] }) // BEGIN
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // validarFkExiste master
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // validarFkExiste detail
        .mockResolvedValueOnce({ rows: [{ statusproduto: true }] }) // statusproduto
        .mockResolvedValueOnce({ rows: [] }) // duplicata
        .mockResolvedValueOnce({ rows: [{ total: 0 }] }) // count
        .mockResolvedValueOnce({ rows: [] }) // composicao antes
        .mockRejectedValueOnce(pgError) // INSERT -> 23505 (defensivo)
        .mockResolvedValueOnce({ rows: [] }); // ROLLBACK

      await expect(
        service.adicionarComponente(42, { idprodutodetail: 10, quantidade: 1 }),
      ).rejects.toThrow(ConflictException);

      expect(client.release).toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // atualizarQuantidade (PATCH)
  // ---------------------------------------------------------------------------

  describe("atualizarQuantidade", () => {
    /**
     * Ordem das queries em atualizarQuantidade:
     *   1. BEGIN
     *   2. SELECT idprodutocomposto FROM produto_composto WHERE idprodutomaster=$1 AND idprodutodetail=$2 LIMIT 1
     *   3. SELECT composicao (antes)
     *   4. UPDATE produto_composto SET quantidade=$1 WHERE idprodutomaster=$2 AND idprodutodetail=$3
     *   5. SELECT composicao (depois; vazia: nada a recalcular)
     *   6. COMMIT
     */

    it("COMP-03-success: retorna { idprodutocomposto } quando par existe e UPDATE ok", async () => {
      const client = makeClient();
      client.query
        .mockResolvedValueOnce({ rows: [] }) // 1. BEGIN
        .mockResolvedValueOnce({ rows: [{ idprodutocomposto: 7 }] }) // 2. SELECT par
        .mockResolvedValueOnce({ rows: [] }) // 3. composicao antes
        .mockResolvedValueOnce({ rows: [] }) // 4. UPDATE
        .mockResolvedValueOnce({ rows: [] }) // 5. composicao depois
        .mockResolvedValueOnce({ rows: [] }); // 6. COMMIT

      const result = await service.atualizarQuantidade(42, 10, { quantidade: 3.5 });

      expect(result).toEqual({ idprodutocomposto: 7, recalculoCompostos: [] });
      expect(client.release).toHaveBeenCalled();
    });

    it("COMP-03-404: lanca NotFoundException quando par (master, detail) nao existe", async () => {
      const client = makeClient();
      client.query
        .mockResolvedValueOnce({ rows: [] }) // 1. BEGIN
        .mockResolvedValueOnce({ rows: [] }) // 2. SELECT par -> vazio -> 404
        .mockResolvedValueOnce({ rows: [] }); // 3. ROLLBACK

      await expect(service.atualizarQuantidade(42, 999, { quantidade: 1 })).rejects.toThrow(NotFoundException);
      expect(client.release).toHaveBeenCalled();
    });

    it("COMP-03-422: mapeia pg 22003 para UnprocessableEntityException (quantidade fora do dominio)", async () => {
      const client = makeClient();
      const pgError = Object.assign(new Error("numeric field overflow"), { code: "22003" });

      client.query
        .mockResolvedValueOnce({ rows: [] }) // 1. BEGIN
        .mockResolvedValueOnce({ rows: [{ idprodutocomposto: 7 }] }) // 2. SELECT par
        .mockResolvedValueOnce({ rows: [] }) // 3. composicao antes
        .mockRejectedValueOnce(pgError) // 4. UPDATE -> 22003 (overflow)
        .mockResolvedValueOnce({ rows: [] }); // 5. ROLLBACK

      await expect(service.atualizarQuantidade(42, 10, { quantidade: 9999999.999 }))
        .rejects.toThrow(UnprocessableEntityException);

      expect(client.release).toHaveBeenCalled();
    });

    it("COMP-03-release: chama client.release em todos os caminhos", async () => {
      const client = makeClient();
      // Caminho de sucesso
      client.query
        .mockResolvedValueOnce({ rows: [] }) // BEGIN
        .mockResolvedValueOnce({ rows: [{ idprodutocomposto: 1 }] })
        .mockResolvedValue({ rows: [] });

      await service.atualizarQuantidade(1, 2, { quantidade: 1 });
      expect(client.release).toHaveBeenCalledTimes(1);
    });
  });

  // ---------------------------------------------------------------------------
  // removerComponente (DELETE)
  // ---------------------------------------------------------------------------

  describe("removerComponente", () => {
    /**
     * Ordem das queries em removerComponente:
     *   1. BEGIN
     *   2. SELECT 1 FROM produto_composto WHERE idprodutomaster=$1 AND idprodutodetail=$2 LIMIT 1
     *   3. SELECT composicao (antes)
     *   4. DELETE FROM produto_composto WHERE idprodutomaster=$1 AND idprodutodetail=$2
     *   5. SELECT count(*)::int AS total FROM produto_composto WHERE idprodutomaster=$1
     *   6. UPDATE produto SET usaprodutocomposto=false WHERE idproduto=$1  (apenas se total === 0)
     *   7. SELECT composicao (depois; vazia: nada a recalcular)
     *   8. COMMIT
     */

    it("COMP-04-05-ultimo: deleta fisicamente e desliga flag quando ultimo componente (total=0)", async () => {
      const client = makeClient();
      client.query
        .mockResolvedValueOnce({ rows: [] }) // 1. BEGIN
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // 2. SELECT par -> existe
        .mockResolvedValueOnce({ rows: [] }) // 3. composicao antes
        .mockResolvedValueOnce({ rows: [] }) // 4. DELETE
        .mockResolvedValueOnce({ rows: [{ total: 0 }] }) // 5. count -> 0 (ultimo)
        .mockResolvedValueOnce({ rows: [] }) // 6. UPDATE usaprodutocomposto=false
        .mockResolvedValueOnce({ rows: [] }) // 7. composicao depois
        .mockResolvedValueOnce({ rows: [] }); // 8. COMMIT

      const result = await service.removerComponente(42, 10);

      expect(result).toEqual({ removed: true, recalculoCompostos: [] });

      // Assertar que DELETE FROM produto_composto foi chamado (fisico)
      const allSqls: string[] = client.query.mock.calls.map(([sql]: [string]) => String(sql));
      const deleteSql = allSqls.find((s) => s.toUpperCase().includes("DELETE FROM"));
      expect(deleteSql).toBeDefined();
      expect(deleteSql!.toUpperCase()).toContain("PRODUTO_COMPOSTO");

      // Assertar que UPDATE de flag foi chamado com usaprodutocomposto = false
      // O valor false é literal SQL (não parâmetro): "SET usaprodutocomposto = false"
      const flagSql = allSqls.find((s) => s.includes("usaprodutocomposto"));
      expect(flagSql).toBeDefined();
      // SQL deve conter o campo e o valor literal false
      expect(flagSql!).toContain("usaprodutocomposto");
      expect(flagSql!).toContain("false");

      expect(client.release).toHaveBeenCalled();
    });

    it("COMP-04-nao-ultimo: deleta fisicamente e NAO desliga flag quando ainda restam componentes", async () => {
      const client = makeClient();
      client.query
        .mockResolvedValueOnce({ rows: [] }) // 1. BEGIN
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // 2. SELECT par -> existe
        .mockResolvedValueOnce({ rows: [] }) // 3. composicao antes
        .mockResolvedValueOnce({ rows: [] }) // 4. DELETE
        .mockResolvedValueOnce({ rows: [{ total: 3 }] }) // 5. count -> 3 (nao ultimo)
        .mockResolvedValueOnce({ rows: [] }) // 6. composicao depois (sem UPDATE de flag)
        .mockResolvedValueOnce({ rows: [] }); // 7. COMMIT

      const result = await service.removerComponente(42, 10);

      expect(result).toEqual({ removed: true, recalculoCompostos: [] });

      // Assertar que DELETE FROM produto_composto foi chamado
      const allSqls: string[] = client.query.mock.calls.map(([sql]: [string]) => String(sql));
      const deleteSql = allSqls.find((s) => s.toUpperCase().includes("DELETE FROM"));
      expect(deleteSql).toBeDefined();

      // Assertar que NENHUMA query chamada contem "usaprodutocomposto" (flag nao alterado)
      const flagSql = allSqls.find((s) => s.includes("usaprodutocomposto"));
      expect(flagSql).toBeUndefined();

      expect(client.release).toHaveBeenCalled();
    });

    it("COMP-04-404: lanca NotFoundException quando par nao existe + garante ROLLBACK e release", async () => {
      const client = makeClient();
      client.query
        .mockResolvedValueOnce({ rows: [] }) // 1. BEGIN
        .mockResolvedValueOnce({ rows: [] }) // 2. SELECT par -> vazio -> 404
        .mockResolvedValueOnce({ rows: [] }); // 3. ROLLBACK

      await expect(service.removerComponente(42, 999)).rejects.toThrow(NotFoundException);

      // Assertar que ROLLBACK foi chamado
      const allSqls: string[] = client.query.mock.calls.map(([sql]: [string]) => String(sql));
      expect(allSqls.some((s) => s === "ROLLBACK")).toBe(true);

      expect(client.release).toHaveBeenCalled();
    });

    it("COMP-04-delete-fisico: DELETE usa DELETE FROM (nao soft-delete em produto_composto)", async () => {
      const client = makeClient();
      client.query
        .mockResolvedValueOnce({ rows: [] }) // BEGIN
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // SELECT par
        .mockResolvedValueOnce({ rows: [] }) // composicao antes
        .mockResolvedValueOnce({ rows: [] }) // DELETE
        .mockResolvedValueOnce({ rows: [{ total: 1 }] }) // count -> nao ultimo
        .mockResolvedValueOnce({ rows: [] }) // composicao depois
        .mockResolvedValueOnce({ rows: [] }); // COMMIT

      await service.removerComponente(42, 10);

      const allSqls: string[] = client.query.mock.calls.map(([sql]: [string]) => String(sql));

      // DELETE FROM produto_composto presente
      const deleteSql = allSqls.find((s) => s.toUpperCase().includes("DELETE FROM"));
      expect(deleteSql).toBeDefined();
      expect(deleteSql!.toLowerCase()).toContain("produto_composto");

      // Nenhum UPDATE soft-delete em produto_composto (sem SET status / SET ativo)
      const softDeleteSql = allSqls.find(
        (s) =>
          s.toLowerCase().includes("produto_composto") &&
          s.toUpperCase().includes("UPDATE") &&
          (s.toLowerCase().includes("status") || s.toLowerCase().includes("ativo")),
      );
      expect(softDeleteSql).toBeUndefined();
    });

    it("COMP-04-release: chama client.release em todos os caminhos (sucesso)", async () => {
      const client = makeClient();
      client.query
        .mockResolvedValueOnce({ rows: [] }) // BEGIN
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }) // SELECT par
        .mockResolvedValueOnce({ rows: [] }) // composicao antes
        .mockResolvedValueOnce({ rows: [] }) // DELETE
        .mockResolvedValueOnce({ rows: [{ total: 2 }] }) // count
        .mockResolvedValueOnce({ rows: [] }) // composicao depois
        .mockResolvedValueOnce({ rows: [] }); // COMMIT

      await service.removerComponente(42, 10);
      expect(client.release).toHaveBeenCalledTimes(1);
    });
  });

  // ---------------------------------------------------------------------------
  // Recalculo dos compostos nas mudancas de composicao (261231-eto)
  // ---------------------------------------------------------------------------

  describe("recalculo dos compostos (261231-eto)", () => {
    function prepararCaso(falharEm?: (sql: string, params: unknown[]) => unknown) {
      const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
      const client = clienteFalso({ ...casoDoDocumento(), falharEm });
      pool.connect = jest.fn().mockResolvedValue(client);
      return client;
    }

    const sqls = (client: ReturnType<typeof clienteFalso>) => client.chamadas.map((c) => c.sql);

    const custos = (client: ReturnType<typeof clienteFalso>) =>
      escritasEmProduto(client).map((e) => [e.idproduto, e.colunas.valorcustocaixa]);

    it("ETO-C1: mudar a quantidade regrava o composto e o de cima, na mesma transacao", async () => {
      const client = prepararCaso();

      const resposta = await service.atualizarQuantidade(KIT, ITEM, { quantidade: 3 });

      expect(custos(client)).toEqual([
        [KIT, 9],
        [KIT_SUPERIOR, 9.457],
      ]);
      expect(resposta).toMatchObject({
        recalculoCompostos: [
          { idproduto: KIT, status: "atualizar" },
          { idproduto: KIT_SUPERIOR, status: "atualizar" },
        ],
      });
      expect(sqls(client)[0]).toBe("BEGIN");
      expect(sqls(client)[sqls(client).length - 1]).toBe("COMMIT");
    });

    it("ETO-C2: adicionar componente recalcula o master e o que esta acima", async () => {
      const client = prepararCaso();

      await service.adicionarComponente(KIT, { idprodutodetail: ITEM_AVULSO, quantidade: 1 });

      expect(custos(client)).toEqual([
        [KIT, 6.457],
        [KIT_SUPERIOR, 6.914],
      ]);
    });

    it("ETO-C3: remover um componente que nao e o ultimo recalcula o master", async () => {
      const client = prepararCaso();

      await service.removerComponente(KIT_SUPERIOR, ITEM_AVULSO);

      expect(custos(client)).toEqual([[KIT_SUPERIOR, 6]]);
    });

    it("ETO-C4: remover o ultimo componente nao escreve custo, nem acima", async () => {
      const client = prepararCaso();

      const resposta = await service.removerComponente(KIT, ITEM);

      expect(resposta).toEqual({ removed: true, recalculoCompostos: [] });
      expect(sqls(client).filter((s) => s.startsWith("UPDATE produto SET"))).toEqual([
        "UPDATE produto SET usaprodutocomposto = false WHERE idproduto = $1",
      ]);
    });

    it.each([
      ["adicionar", () => service.adicionarComponente(KIT, { idprodutodetail: ITEM_AVULSO, quantidade: 1 })],
      ["mudar quantidade", () => service.atualizarQuantidade(KIT, ITEM, { quantidade: 3 })],
      ["remover", () => service.removerComponente(KIT_SUPERIOR, ITEM_AVULSO)],
    ])("ETO-C5 (%s): falha ao gravar um composto desfaz a composicao", async (_caso, operar) => {
      const client = prepararCaso((sql) =>
        sql.startsWith("UPDATE produto SET idusuarioalteracao") ? new Error("falha simulada") : null,
      );

      await expect(operar()).rejects.toThrow(InternalServerErrorException);

      expect(sqls(client)).toContain("ROLLBACK");
      expect(sqls(client)).not.toContain("COMMIT");
    });
  });

  // ---------------------------------------------------------------------------
  // Previa e confirmacao do recalculo (261231-eto)
  // ---------------------------------------------------------------------------

  type Dados = ReturnType<typeof casoDoDocumento>;

  function prepararDados(dados: Dados) {
    const pool = pgMock.Pool.mock.results[0]?.value ?? new (pgMock.Pool)();
    const client = clienteFalso(dados);
    pool.connect = jest.fn().mockResolvedValue(client);
    return client;
  }

  /** Caso do documento, com linhas de produto substituidas. */
  function casoCom(...substitutos: Dados["produtos"]): Dados {
    const caso = casoDoDocumento();
    caso.produtos = caso.produtos.map(
      (p) => substitutos.find((s) => s.idproduto === p.idproduto) ?? p,
    );
    return caso;
  }

  /** 90002 gravado em 7 para soma 6 (divergente); 90003 consistente com o 7 gravado. */
  const casoDivergente = () =>
    casoCom(produtoComCusto(KIT, 7), produtoComCusto(KIT_SUPERIOR, 7.457));

  const semEscrita = (client: ReturnType<typeof clienteFalso>) =>
    expect(client.chamadas.filter((c) => c.sql.startsWith("UPDATE"))).toEqual([]);

  const resumo = (entradas: { idproduto: number; status: string; custoNovo: number | null }[]) =>
    entradas.map((e) => [e.idproduto, e.status, e.custoNovo]);

  describe("previaRecalculoCompostos", () => {
    it("ETO-P1: corpo vazio avalia o produto e o que esta acima, so com SELECT", async () => {
      const client = prepararDados(casoDivergente());

      const previa = await service.previaRecalculoCompostos(KIT, {});

      expect(previa.idproduto).toBe(KIT);
      expect(previa.recalculoCompostos[0]).toMatchObject({
        idproduto: KIT,
        status: "sem_mudanca",
        divergente: true,
        custoAtual: 7,
        custoNovo: 6,
        diferenca: -1,
      });
      expect(previa.recalculoCompostos.map((e) => e.idproduto)).toEqual([KIT, KIT_SUPERIOR]);
      for (const { sql } of client.chamadas) {
        expect(sql).toMatch(/^SELECT /);
        expect(sql).not.toContain("FOR UPDATE");
      }
    });

    it("ETO-P2: custo novo do item mostra os dois niveis sem gravar", async () => {
      const client = prepararDados(casoDoDocumento());

      const previa = await service.previaRecalculoCompostos(ITEM, { valorcustocaixa: 4 });

      expect(resumo(previa.recalculoCompostos)).toEqual([
        [KIT, "atualizar", 8],
        [KIT_SUPERIOR, "atualizar", 8.457],
      ]);
      expect(previa.recalculoCompostos[0].precos).toEqual([
        { nivel: 1, preco: 30, margemAtual: 400, margemNova: 275 },
      ]);
      semEscrita(client);
    });

    it("ETO-P3: com campo de custo, so os compostos acima sao avaliados", async () => {
      prepararDados(casoDoDocumento());

      const previa = await service.previaRecalculoCompostos(KIT, { valorcustocaixa: 7 });

      expect(resumo(previa.recalculoCompostos)).toEqual([[KIT_SUPERIOR, "atualizar", 7.457]]);
    });

    it("ETO-P4: composicao simulada avalia o produto e o que esta acima", async () => {
      const client = prepararDados(casoDoDocumento());

      const previa = await service.previaRecalculoCompostos(KIT, {
        composicao: [{ idprodutodetail: ITEM, quantidade: 3 }],
      });

      expect(resumo(previa.recalculoCompostos)).toEqual([
        [KIT, "atualizar", 9],
        [KIT_SUPERIOR, "atualizar", 9.457],
      ]);
      semEscrita(client);
    });

    it("ETO-P5: confirmar mostra o resultado de confirmar o composto divergente", async () => {
      prepararDados(casoDivergente());

      const previa = await service.previaRecalculoCompostos(KIT, {
        confirmar: [{ idproduto: KIT }],
      });

      expect(resumo(previa.recalculoCompostos)).toEqual([
        [KIT, "atualizar", 6],
        [KIT_SUPERIOR, "atualizar", 6.457],
      ]);
    });

    it("ETO-P6: so a quantidade por caixa mostra o mesmo resultado da edicao", async () => {
      // Composto divergente: a edicao mantem a caixa e o unitario cai pela metade
      const dados = () => ({
        produtos: [
          produtoComCusto(1, 0.25),
          produtoComCusto(10, 8, {}, 10),
          produtoComCusto(20, 0.8),
        ],
        composicao: [componente(10, 1, 2), componente(20, 10, 1)],
      });
      prepararDados(dados());
      const previa = await service.previaRecalculoCompostos(10, { quantidadecaixa: 20 });
      prepararDados(dados());
      const edicao = await new AthosProdutoService({} as never).editarProduto(10, {
        quantidadecaixa: 20,
      });

      expect(resumo(previa.recalculoCompostos)).toEqual([[20, "atualizar", 0.4]]);
      expect(previa.recalculoCompostos).toEqual(edicao.recalculoCompostos);
    });

    it.each([
      [
        "custo e composicao juntos",
        KIT,
        { valorcustocaixa: 4, composicao: [{ idprodutodetail: ITEM, quantidade: 1 }] },
        UnprocessableEntityException,
      ],
      [
        "componente simulado igual ao produto",
        KIT,
        { composicao: [{ idprodutodetail: KIT, quantidade: 1 }] },
        UnprocessableEntityException,
      ],
      [
        "confirmar fora do calculo",
        KIT,
        { confirmar: [{ idproduto: ITEM }] },
        UnprocessableEntityException,
      ],
      ["produto inexistente", 12345, {}, NotFoundException],
    ])("ETO-P7 (%s): recusa sem gravar", async (_caso, idproduto, dto, erro) => {
      const client = prepararDados(casoDoDocumento());

      await expect(service.previaRecalculoCompostos(idproduto, dto)).rejects.toThrow(erro);
      semEscrita(client);
    });
  });

  describe("aplicarRecalculoCompostos", () => {
    it("ETO-A1: confirmado grava mesmo sem mudar a soma, e propaga para cima", async () => {
      const client = prepararDados(casoDivergente());

      const resposta = await service.aplicarRecalculoCompostos(KIT, {
        confirmacoes: [{ idproduto: KIT, custoNovo: 6 }],
      });

      expect(
        escritasEmProduto(client).map((e) => [e.idproduto, e.colunas.valorcustocaixa]),
      ).toEqual([
        [KIT, 6],
        [KIT_SUPERIOR, 6.457],
      ]);
      expect(resposta.idproduto).toBe(KIT);
      expect(resposta.recalculoCompostos.map((e) => e.status)).toEqual(["atualizar", "atualizar"]);
      expect(client.chamadas[0].sql).toBe("BEGIN");
      expect(client.chamadas[client.chamadas.length - 1].sql).toBe("COMMIT");
      expect(client.chamadas.some((c) => c.sql.endsWith("ORDER BY idproduto FOR UPDATE NOWAIT"))).toBe(true);
    });

    it("ETO-A2: custoNovo desatualizado -> 409, ROLLBACK e nada gravado", async () => {
      const client = prepararDados(casoDivergente());

      const promessa = service.aplicarRecalculoCompostos(KIT, {
        confirmacoes: [{ idproduto: KIT, custoNovo: 6.001 }],
      });

      await expect(promessa).rejects.toThrow(ConflictException);
      await expect(promessa).rejects.toThrow("6");
      expect(client.chamadas.map((c) => c.sql)).toContain("ROLLBACK");
      semEscrita(client);
    });

    const comCiclo = (): Dados => {
      const caso = casoDoDocumento();
      caso.composicao.push(componente(KIT, KIT_SUPERIOR, 1));
      return caso;
    };

    it.each([
      ["id abaixo do produto", casoDivergente, KIT, [[ITEM, 3]]],
      ["produto nao composto", casoDoDocumento, ITEM, [[ITEM_AVULSO, 1]]],
      ["o proprio item, sem composicao", casoDoDocumento, ITEM, [[ITEM, 3]]],
      ["composto em ciclo", comCiclo, KIT, [[KIT, 6]]],
      ["composto incompleto", () => casoCom(produtoRow(ITEM)), KIT, [[KIT, 6]]],
      ["id repetido", casoDivergente, KIT, [[KIT, 6], [KIT, 6]]],
    ])("ETO-A3 (%s): 422 sem gravar", async (_caso, dados, idproduto, confirmacoes) => {
      const client = prepararDados(dados());

      await expect(
        service.aplicarRecalculoCompostos(idproduto, {
          confirmacoes: confirmacoes.map(([id, custoNovo]) => ({ idproduto: id, custoNovo })),
        }),
      ).rejects.toThrow(UnprocessableEntityException);
      semEscrita(client);
    });

    it("ETO-A4: produto inexistente -> 404 sem gravar", async () => {
      const client = prepararDados(casoDoDocumento());

      await expect(
        service.aplicarRecalculoCompostos(12345, {
          confirmacoes: [{ idproduto: KIT, custoNovo: 6 }],
        }),
      ).rejects.toThrow(NotFoundException);
      semEscrita(client);
    });
  });

  describe("base da soma: unidade ou caixa", () => {
    // 90013: gravado 167.000 com 5 por caixa, soma 32.400: nenhuma base explica
    const PACOTE = 90013;
    const FOLHA = 90015;
    const semBase = (): Dados => ({
      produtos: [produtoComCusto(FOLHA, 0.324), produtoComCusto(PACOTE, 167, {}, 5)],
      composicao: [componente(PACOTE, FOLHA, 100)],
    });

    const confirmar = (custoNovo: number, base?: "unidade" | "caixa") =>
      service.aplicarRecalculoCompostos(PACOTE, {
        confirmacoes: [{ idproduto: PACOTE, custoNovo, ...(base ? { base } : {}) }],
      });

    it("ETO-B1: a previa sem base dedutivel mostra os dois valores", async () => {
      prepararDados(semBase());

      const previa = await service.previaRecalculoCompostos(PACOTE, {});

      expect(previa.recalculoCompostos[0]).toMatchObject({
        base: null,
        custoNovo: null,
        custoNovoPorBase: { unidade: 162, caixa: 32.4 },
        divergente: true,
      });
    });

    it.each([
      ["unidade", 162],
      ["caixa", 32.4],
    ] as const)("ETO-B2: a previa com base %s mostra %s e nao grava", async (base, custoNovo) => {
      const client = prepararDados(semBase());

      const previa = await service.previaRecalculoCompostos(PACOTE, {
        confirmar: [{ idproduto: PACOTE, base }],
      });

      expect(previa.recalculoCompostos[0]).toMatchObject({ status: "atualizar", base, custoNovo });
      semEscrita(client);
    });

    it("ETO-B3: confirmar sem base quando nao ha deducao -> 422 sem gravar", async () => {
      const client = prepararDados(semBase());

      const promessa = confirmar(162);

      await expect(promessa).rejects.toThrow(UnprocessableEntityException);
      await expect(promessa).rejects.toThrow("base");
      expect(client.chamadas.map((c) => c.sql)).toContain("ROLLBACK");
      semEscrita(client);
    });

    it("ETO-B4: custoNovo que nao bate com a base escolhida -> 409 sem gravar", async () => {
      const client = prepararDados(semBase());

      await expect(confirmar(162, "caixa")).rejects.toThrow(ConflictException);
      semEscrita(client);
    });

    it.each([
      ["unidade", 162, 32.4],
      ["caixa", 32.4, 6.48],
    ] as const)("ETO-B5: confirmar na base %s grava caixa %s", async (base, caixa, unitario) => {
      const client = prepararDados(semBase());

      await confirmar(caixa, base);

      expect(escritasEmProduto(client)).toEqual([
        expect.objectContaining({
          idproduto: PACOTE,
          colunas: expect.objectContaining({
            valorcustocaixa: caixa,
            custorealunitario: unitario,
          }),
        }),
      ]);
    });

    it("ETO-B6: id repetido em confirmar -> 422 sem gravar", async () => {
      const client = prepararDados(semBase());

      await expect(
        service.previaRecalculoCompostos(PACOTE, {
          confirmar: [
            { idproduto: PACOTE, base: "unidade" },
            { idproduto: PACOTE, base: "caixa" },
          ],
        }),
      ).rejects.toThrow(UnprocessableEntityException);
      semEscrita(client);
    });
  });

  describe("DTOs do recalculo", () => {
    // Mesmas opcoes do ValidationPipe global (main.ts)
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    const validar = (metatype: new () => object, body: unknown) =>
      pipe.transform(body, { type: "body", metatype });

    it("aceita a previa vazia, com custo ou com composicao, e a confirmacao", async () => {
      await expect(validar(PreviaRecalculoCompostosDto, {})).resolves.toEqual({});
      await expect(
        validar(PreviaRecalculoCompostosDto, {
          valorcustocaixa: "4",
          composicao: [{ idprodutodetail: 1, quantidade: 2 }],
          confirmar: [{ idproduto: 10, base: "caixa" }],
        }),
      ).resolves.toMatchObject({ valorcustocaixa: 4, confirmar: [{ idproduto: 10, base: "caixa" }] });
      await expect(
        validar(AplicarRecalculoCompostosDto, {
          confirmacoes: [{ idproduto: 1, custoNovo: 2, base: "unidade" }],
        }),
      ).resolves.toBeDefined();
    });

    it.each([
      ["campo desconhecido", PreviaRecalculoCompostosDto, { valorvenda1: 10 }],
      ["custo negativo", PreviaRecalculoCompostosDto, { custorealunitario: -1 }],
      ["componente invalido", PreviaRecalculoCompostosDto, { composicao: [{ quantidade: 1 }] }],
      ["confirmar nao inteiro", PreviaRecalculoCompostosDto, { confirmar: [{ idproduto: 1.5 }] }],
      ["confirmar sem objeto", PreviaRecalculoCompostosDto, { confirmar: [1] }],
      [
        "base invalida na previa",
        PreviaRecalculoCompostosDto,
        { confirmar: [{ idproduto: 1, base: "peca" }] },
      ],
      [
        "base invalida na confirmacao",
        AplicarRecalculoCompostosDto,
        { confirmacoes: [{ idproduto: 1, custoNovo: 1, base: "peca" }] },
      ],
      ["sem confirmacoes", AplicarRecalculoCompostosDto, {}],
      ["confirmacoes vazias", AplicarRecalculoCompostosDto, { confirmacoes: [] }],
      ["confirmacao sem custoNovo", AplicarRecalculoCompostosDto, { confirmacoes: [{ idproduto: 1 }] }],
      [
        "campo extra na confirmacao",
        AplicarRecalculoCompostosDto,
        { confirmacoes: [{ idproduto: 1, custoNovo: 1, valorvenda1: 2 }] },
      ],
    ])("recusa %s", async (_caso, metatype, body) => {
      await expect(validar(metatype, body)).rejects.toThrow();
    });
  });
});
