import { ServiceUnavailableException } from "@nestjs/common";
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

// pg mockado: nenhum teste fala com o Athos real (Fase 59, plano 03).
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

/** Construcoes que nao existem no PostgreSQL 9.0.5 do Athos de producao (verificacao estatica). */
const CONSTRUCOES_PROIBIDAS = /\bFILTER\s*\(|\bLATERAL\b|\bjsonb\b|DISTINCT\s+ON|pg_sequence_last_value/i;
const VERBOS_DE_ESCRITA = /\b(INSERT|UPDATE|DELETE|TRUNCATE|DROP|ALTER|CREATE|GRANT)\b/i;
/** D-18: nenhum predicado sobre a coluna modelo. */
const PREDICADO_MODELO = /n\.modelo\s*(=|<>|!=|IN)/i;
const MSG = "Athos indisponível para consultar as notas dos títulos.";
/** Chave de 44 digitos cujo nNF (posicoes 26-34) e 000041769. */
const CHAVE_41769 = "3526116239192700015755001" + "000041769" + "1123456780";

describe("AthosService - leitores de notas por titulo (Fase 59, somente leitura)", () => {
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
    (service as any).logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
  });

  function makeClient() {
    const pool = pgMock.Pool.mock.results[0]?.value ?? new pgMock.Pool();
    const client = { query: jest.fn(), release: jest.fn() };
    pool.connect = jest.fn().mockResolvedValue(client);
    return { client, pool };
  }

  describe("S1 buscarSituacaoNotasTitulos", () => {
    it("sanitiza ids, usa ANY($1), contagens correlacionadas e nenhum predicado de modelo", async () => {
      const { client } = makeClient();
      client.query.mockResolvedValueOnce({ rows: [] });

      await service.buscarSituacaoNotasTitulos([5, 5, -1, 7]);

      expect(client.query).toHaveBeenCalledTimes(1);
      const [sql, params] = client.query.mock.calls[0];
      expect(params).toEqual([[5, 7]]);
      expect(sql).toContain("cr.idcontareceber = ANY($1)");
      expect(sql).toContain("COALESCE(cr.lotenfse, false) AS lotenfse");
      expect(sql).toContain("TRIM(cr.statusconta) AS statusconta");
      expect(sql).toContain("venda_nota vn JOIN nota n ON n.idnota = vn.idnota");
      expect(sql).toContain("vn.idvenda = cr.idvenda");
      expect(sql).toContain("n.nfechaveacesso IS NOT NULL");
      expect(sql).toMatch(/COALESCE\(n\.cancelada, false\) = false[\s\S]*AS nfe_ativas/);
      expect(sql).toMatch(/COALESCE\(n\.cancelada, false\) = true[\s\S]*AS nfe_canceladas/);
      expect(sql).not.toMatch(PREDICADO_MODELO);
      expect(client.release).toHaveBeenCalledTimes(1);
    });

    it("mapeia contagens, valor, status, cliente nulo e lotenfse", async () => {
      const { client } = makeClient();
      client.query.mockResolvedValueOnce({
        rows: [
          {
            idcontareceber: "5",
            idcliente: "9",
            statusconta: " avc ",
            valor: "10.50",
            lotenfse: "t",
            nfe_ativas: "2",
            nfe_canceladas: "0",
          },
          {
            idcontareceber: 7,
            idcliente: null,
            statusconta: null,
            valor: null,
            lotenfse: false,
            nfe_ativas: "0",
            nfe_canceladas: "3",
          },
        ],
      });

      const rows = await service.buscarSituacaoNotasTitulos([5, 7]);

      expect(rows).toEqual([
        { idcontareceber: 5, idcliente: 9, statusconta: "AVC", valor: 10.5, lotenfse: true, nfeAtivas: 2, nfeCanceladas: 0 },
        { idcontareceber: 7, idcliente: null, statusconta: null, valor: null, lotenfse: false, nfeAtivas: 0, nfeCanceladas: 3 },
      ]);
    });

    it("ids vazios apos sanear -> [] sem conectar", async () => {
      const { pool } = makeClient();
      expect(await service.buscarSituacaoNotasTitulos([0, -2, 1.5, 2147483648])).toEqual([]);
      expect(pool.connect).not.toHaveBeenCalled();
    });

    it("erro -> ServiceUnavailableException e release uma vez", async () => {
      const { client } = makeClient();
      client.query.mockRejectedValueOnce(new Error("boom"));
      const p = service.buscarSituacaoNotasTitulos([1]);
      await expect(p).rejects.toBeInstanceOf(ServiceUnavailableException);
      await expect(p).rejects.toThrow(MSG);
      expect(client.release).toHaveBeenCalledTimes(1);
    });
  });

  describe("S2 buscarNfesDosTitulos", () => {
    it("SQL: joins, to_char, totalvalornota, tem_xml, ordem, sem DISTINCT e sem predicado de modelo", async () => {
      const { client } = makeClient();
      client.query.mockResolvedValueOnce({ rows: [] });

      await service.buscarNfesDosTitulos([5, 7]);

      const [sql, params] = client.query.mock.calls[0];
      expect(params).toEqual([[5, 7]]);
      expect(sql).toContain("JOIN venda_nota vn ON vn.idvenda = cr.idvenda");
      expect(sql).toContain("JOIN nota n ON n.idnota = vn.idnota");
      expect(sql).toContain("n.nfechaveacesso IS NOT NULL");
      expect(sql).toContain("n.modelo");
      expect(sql).not.toMatch(PREDICADO_MODELO);
      expect(sql).toContain("to_char(n.dataemissao, 'YYYY-MM-DD') AS dataemissao");
      expect(sql).toContain("n.totalvalornota AS valor");
      expect(sql).toContain("(n.xml IS NOT NULL) AS tem_xml");
      expect(sql).toContain("COALESCE(n.cancelada, false) AS cancelada");
      expect(sql).toContain("ORDER BY cr.idcontareceber, n.dataemissao DESC NULLS LAST, n.idnota DESC");
      expect(sql).not.toMatch(/DISTINCT/i);
      expect(sql).not.toMatch(/n\.xml\s+AS|n\.xml,/);
    });

    it("mapeia modelo, numero, chave, cancelada e deduplica (titulo, idnota)", async () => {
      const { client } = makeClient();
      client.query.mockResolvedValueOnce({
        rows: [
          {
            idcontareceber: "5", idnota: "100", modelo: 55, numero: " 123 ", serie: "1",
            chave: CHAVE_41769, dataemissao: "2026-01-02", valor: "10.5", cancelada: "t", tem_xml: true,
          },
          {
            idcontareceber: "5", idnota: "100", modelo: 55, numero: " 123 ", serie: "1",
            chave: CHAVE_41769, dataemissao: "2026-01-02", valor: "10.5", cancelada: "t", tem_xml: true,
          },
          {
            idcontareceber: "5", idnota: "101", modelo: "65", numero: null, serie: null,
            chave: CHAVE_41769, dataemissao: null, valor: null, cancelada: false, tem_xml: "f",
          },
          {
            idcontareceber: 7, idnota: 102, modelo: null, numero: "9", serie: 2,
            chave: "   ", dataemissao: "2026-02-03", valor: 0, cancelada: false, tem_xml: false,
          },
        ],
      });

      const rows = await service.buscarNfesDosTitulos([5, 7]);

      expect(rows).toHaveLength(3);
      expect(rows[0]).toEqual({
        idcontareceber: 5, idnota: 100, modelo: 55, numero: "123", serie: 1, chave: CHAVE_41769,
        dataemissao: "2026-01-02", valor: 10.5, cancelada: true, temXml: true,
      });
      expect(rows[1]).toEqual({
        idcontareceber: 5, idnota: 101, modelo: 65, numero: "41769", serie: null, chave: CHAVE_41769,
        dataemissao: null, valor: null, cancelada: false, temXml: false,
      });
      expect(rows[2]).toMatchObject({ idcontareceber: 7, idnota: 102, modelo: null, chave: null, valor: 0 });
    });

    it("ids vazios -> [] sem conectar; erro -> ServiceUnavailableException com release", async () => {
      const { client, pool } = makeClient();
      expect(await service.buscarNfesDosTitulos([])).toEqual([]);
      expect(pool.connect).not.toHaveBeenCalled();
      client.query.mockRejectedValueOnce(new Error("boom"));
      await expect(service.buscarNfesDosTitulos([1])).rejects.toThrow(MSG);
      expect(client.release).toHaveBeenCalledTimes(1);
    });
  });

  describe("S3 buscarTitulosAbertosSemNfeAtiva", () => {
    it("SQL: abertos AVC/VEN, valor >= 0, sem lote, NOT EXISTS de nota ativa, ordem e LIMIT $1", async () => {
      const { client } = makeClient();
      client.query.mockResolvedValueOnce({ rows: [] });

      await service.buscarTitulosAbertosSemNfeAtiva(5001);

      const [sql, params] = client.query.mock.calls[0];
      expect(params).toEqual([5001]);
      expect(sql).toContain("TRIM(cr.statusconta) IN ('AVC', 'VEN')");
      expect(sql).toContain("COALESCE(cr.valor, 0) >= 0");
      expect(sql).toContain("COALESCE(cr.lotenfse, false) = false");
      expect(sql).toMatch(/NOT EXISTS \(\s*SELECT 1\s+FROM venda_nota vn\s+JOIN nota n/);
      expect(sql).toContain("COALESCE(n.cancelada, false) = false");
      expect(sql).toContain("n.nfechaveacesso IS NOT NULL");
      expect(sql).toContain("cr.idcliente IS NOT NULL");
      expect(sql).toContain("ORDER BY cr.idcontareceber");
      expect(sql).toContain("LIMIT $1");
      expect(sql).not.toMatch(PREDICADO_MODELO);
    });

    it.each([
      [0, 1],
      [-3, 1],
      [2.7, 2],
      [10000, 5001],
      [5001, 5001],
    ])("limite %p vira %p", async (entrada, esperado) => {
      const { client } = makeClient();
      client.query.mockResolvedValueOnce({ rows: [] });
      await service.buscarTitulosAbertosSemNfeAtiva(entrada);
      expect(client.query.mock.calls[0][1]).toEqual([esperado]);
    });

    it("mapeia linhas para numeros; erro -> ServiceUnavailableException", async () => {
      const { client } = makeClient();
      client.query.mockResolvedValueOnce({ rows: [{ idcontareceber: "3", idcliente: "8" }] });
      expect(await service.buscarTitulosAbertosSemNfeAtiva(10)).toEqual([{ idcontareceber: 3, idcliente: 8 }]);
      client.query.mockRejectedValueOnce(new Error("boom"));
      await expect(service.buscarTitulosAbertosSemNfeAtiva(10)).rejects.toThrow(MSG);
      expect(client.release).toHaveBeenCalledTimes(2);
    });
  });

  it("S4 verificacao estatica: sem escrita nem construcao PG10+ nos tres leitores", async () => {
    const { client } = makeClient();
    client.query.mockResolvedValue({ rows: [] });
    await service.buscarSituacaoNotasTitulos([1]);
    await service.buscarNfesDosTitulos([1]);
    await service.buscarTitulosAbertosSemNfeAtiva(10);
    expect(client.query).toHaveBeenCalledTimes(3);
    for (const [sql] of client.query.mock.calls) {
      expect(sql).not.toMatch(VERBOS_DE_ESCRITA);
      expect(sql).not.toMatch(CONSTRUCOES_PROIBIDAS);
      expect(sql).not.toMatch(/DISTINCT\s+ON/i);
    }
  });
});
