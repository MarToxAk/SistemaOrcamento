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

// pg mockado: nenhum teste fala com o Athos real (Fase 59, plano 01).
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
const CONSTRUCOES_PROIBIDAS = /\bFILTER\b|\bLATERAL\b|\bjsonb\b|DISTINCT\s+ON|pg_sequence_last_value/i;
const VERBOS_DE_ESCRITA = /\b(INSERT|UPDATE|DELETE|TRUNCATE|DROP|ALTER|CREATE|GRANT)\b/i;
/** D-18: nenhum predicado sobre a coluna modelo. */
const PREDICADO_MODELO = /n\.modelo\s*(=|<>|!=|IN)/i;
/** Chave de 44 digitos cujo nNF (posicoes 26-34) e 000041769. */
const CHAVE_41769 = "3526116239192700015755001" + "000041769" + "1123456780";

describe("AthosService.listarNfesEmitidas / buscarNfesParaDownload (Fase 59, somente leitura)", () => {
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

  it("N1. uma consulta, params [501], sem XML no SELECT, sem predicado de modelo, sem escrita nem construcao PG10+", async () => {
    const { client } = makeClient();
    client.query.mockResolvedValueOnce({ rows: [] });

    await service.listarNfesEmitidas({ limite: 501 });

    expect(client.query).toHaveBeenCalledTimes(1);
    const [sql, params] = client.query.mock.calls[0];
    expect(params).toEqual([501]);
    expect(sql).not.toMatch(PREDICADO_MODELO);
    expect(sql).toContain("n.modelo");
    expect(sql).toContain("n.nfechaveacesso IS NOT NULL");
    expect(sql).toContain("COALESCE(n.cancelada, false) AS cancelada");
    expect(sql).toContain("to_char(n.dataemissao, 'YYYY-MM-DD') AS dataemissao");
    expect(sql).toContain("n.totalvalornota AS valor");
    expect(sql).toContain("(n.xml IS NOT NULL) AS tem_xml");
    expect(sql).toContain("ORDER BY n.dataemissao DESC NULLS LAST, n.idnota DESC");
    expect(sql).toContain("LIMIT $1");
    const colunas = sql.slice(sql.indexOf("SELECT"), sql.indexOf("FROM"));
    expect(colunas.replace("(n.xml IS NOT NULL)", "")).not.toMatch(/n\.xml/);
    expect(sql).not.toMatch(VERBOS_DE_ESCRITA);
    expect(sql).not.toMatch(CONSTRUCOES_PROIBIDAS);
  });

  it("N2. filtros viram placeholders numerados na ordem idcliente, de, ate, limite; cliente e uniao com titulos", async () => {
    const { client } = makeClient();
    client.query.mockResolvedValue({ rows: [] });

    await service.listarNfesEmitidas({ limite: 501, idcliente: 12, de: "2026-11-01", ate: "2026-11-30" });

    const [sql, params] = client.query.mock.calls[0];
    expect(sql).toContain("n.idcliente = $1 OR EXISTS");
    expect(sql).toContain("venda_nota");
    expect(sql).toContain("conta_receber");
    expect(sql).toContain("cr.idcliente = $1");
    expect(sql).toContain("(n.idcliente IS DISTINCT FROM $1) AS vinculada_por_titulo");
    expect(sql).toContain("n.dataemissao >= $2::date");
    expect(sql).toContain("n.dataemissao <= $3::date");
    expect(sql).toContain("LIMIT $4");
    expect(params).toEqual([12, "2026-11-01", "2026-11-30", 501]);
    expect(sql).not.toMatch(PREDICADO_MODELO);
    expect(sql).not.toMatch(VERBOS_DE_ESCRITA);
    expect(sql).not.toMatch(CONSTRUCOES_PROIBIDAS);

    await service.listarNfesEmitidas({ limite: 501 });
    const [sql2] = client.query.mock.calls[1];
    const where = sql2.slice(sql2.indexOf("WHERE"), sql2.indexOf("ORDER BY"));
    expect(where.match(/\bAND\b/gi)).toBeNull();
    expect(where).toContain("n.nfechaveacesso IS NOT NULL");
  });

  it("N2b. sem cliente: constante false e sem EXISTS; numero exato com e sem cliente na ordem idcliente, numero, de, ate, limite", async () => {
    const { client } = makeClient();
    client.query.mockResolvedValue({ rows: [] });

    await service.listarNfesEmitidas({ limite: 501 });
    const [sql0] = client.query.mock.calls[0];
    expect(sql0).toContain("false AS vinculada_por_titulo");
    expect(sql0).not.toContain("EXISTS");
    expect(sql0).not.toContain("IS DISTINCT FROM");

    await service.listarNfesEmitidas({ limite: 501, numero: "45545" });
    const [sql1, params1] = client.query.mock.calls[1];
    expect(sql1).toContain("n.numero = $1");
    expect(sql1).not.toContain("EXISTS");
    expect(sql1).toContain("LIMIT $2");
    expect(params1).toEqual(["45545", 501]);

    await service.listarNfesEmitidas({ limite: 501, idcliente: 12, numero: "45545" });
    const [sql2, params2] = client.query.mock.calls[2];
    expect(sql2).toContain("n.idcliente = $1 OR EXISTS");
    expect(sql2).toContain("n.numero = $2");
    expect(sql2).toContain("LIMIT $3");
    expect(params2).toEqual([12, "45545", 501]);

    await service.listarNfesEmitidas({
      limite: 501,
      idcliente: 12,
      numero: "45545",
      de: "2026-11-01",
      ate: "2026-11-30",
    });
    const [sql3, params3] = client.query.mock.calls[3];
    expect(sql3).toContain("n.dataemissao >= $3::date");
    expect(sql3).toContain("n.dataemissao <= $4::date");
    expect(sql3).toContain("LIMIT $5");
    expect(params3).toEqual([12, "45545", "2026-11-01", "2026-11-30", 501]);
  });

  it("N2c. D-18: nenhuma combinacao de opcoes gera predicado sobre modelo e o select ainda traz n.modelo", async () => {
    const { client } = makeClient();
    client.query.mockResolvedValue({ rows: [] });
    const combinacoes = [
      { limite: 501 },
      { limite: 501, idcliente: 12 },
      { limite: 501, numero: "45545" },
      { limite: 501, idcliente: 12, numero: "45545" },
      { limite: 501, idcliente: 12, numero: "45545", de: "2026-11-01", ate: "2026-11-30" },
    ];
    for (const opts of combinacoes) await service.listarNfesEmitidas(opts);
    expect(client.query).toHaveBeenCalledTimes(combinacoes.length);
    for (const [sql] of client.query.mock.calls) {
      expect(sql).not.toMatch(PREDICADO_MODELO);
      expect(sql.slice(sql.indexOf("SELECT"), sql.indexOf("FROM nota"))).toContain("n.modelo");
    }
  });

  it("N3. mapeia numero, serie, modelo, valor, cancelada, tem_xml, data e chave", async () => {
    const { client } = makeClient();
    client.query.mockResolvedValueOnce({
      rows: [
        {
          idnota: 701,
          modelo: 55,
          numero: " 45533 ",
          serie: 1,
          idcliente: 12,
          dataemissao: "2026-11-03",
          valor: "853.280",
          cancelada: true,
          tem_xml: true,
          chave: " 3526110000 ",
          vinculada_por_titulo: true,
        },
        {
          idnota: 702,
          modelo: "65",
          numero: null,
          serie: null,
          idcliente: null,
          dataemissao: new Date("2026-11-04T00:00:00.000Z"),
          valor: null,
          cancelada: "t",
          tem_xml: false,
          chave: "   ",
          vinculada_por_titulo: "t",
        },
        {
          idnota: 703,
          modelo: null,
          numero: "   ",
          serie: 2,
          idcliente: 5,
          dataemissao: null,
          valor: "10",
          cancelada: null,
          tem_xml: true,
          chave: "35261",
          vinculada_por_titulo: null,
        },
        {
          idnota: 704,
          modelo: "abc",
          numero: "9",
          serie: 1,
          idcliente: 5,
          dataemissao: "2026-11-05",
          valor: "1.5",
          cancelada: false,
          tem_xml: true,
          chave: "35262",
        },
        {
          idnota: 705,
          modelo: 55,
          numero: null,
          serie: 1,
          idcliente: 5,
          dataemissao: "2026-11-06",
          valor: "2",
          cancelada: true,
          tem_xml: false,
          chave: CHAVE_41769,
        },
        {
          idnota: 706,
          modelo: 55,
          numero: "77",
          serie: 1,
          idcliente: 5,
          dataemissao: "2026-11-06",
          valor: "3",
          cancelada: false,
          tem_xml: true,
          chave: CHAVE_41769,
        },
      ],
    });

    const r = await service.listarNfesEmitidas({ limite: 501 });

    expect(r).toEqual([
      {
        idnota: 701,
        modelo: 55,
        numero: "45533",
        serie: 1,
        idcliente: 12,
        dataemissao: "2026-11-03",
        valor: 853.28,
        cancelada: true,
        temXml: true,
        chave: "3526110000",
        vinculadaPorTitulo: true,
      },
      {
        idnota: 702,
        modelo: 65,
        numero: null,
        serie: null,
        idcliente: null,
        dataemissao: "2026-11-04",
        valor: null,
        cancelada: true,
        temXml: false,
        chave: null,
        vinculadaPorTitulo: true,
      },
      {
        idnota: 703,
        modelo: null,
        numero: null,
        serie: 2,
        idcliente: 5,
        dataemissao: null,
        valor: 10,
        cancelada: false,
        temXml: true,
        chave: "35261",
        vinculadaPorTitulo: false,
      },
      {
        idnota: 704,
        modelo: null,
        numero: "9",
        serie: 1,
        idcliente: 5,
        dataemissao: "2026-11-05",
        valor: 1.5,
        cancelada: false,
        temXml: true,
        chave: "35262",
        vinculadaPorTitulo: false,
      },
      {
        idnota: 705,
        modelo: 55,
        numero: "41769",
        serie: 1,
        idcliente: 5,
        dataemissao: "2026-11-06",
        valor: 2,
        cancelada: true,
        temXml: false,
        chave: CHAVE_41769,
        vinculadaPorTitulo: false,
      },
      {
        idnota: 706,
        modelo: 55,
        numero: "77",
        serie: 1,
        idcliente: 5,
        dataemissao: "2026-11-06",
        valor: 3,
        cancelada: false,
        temXml: true,
        chave: CHAVE_41769,
        vinculadaPorTitulo: false,
      },
    ]);
  });

  it("N4. erro na query: ServiceUnavailableException e client.release chamado uma vez", async () => {
    const { client } = makeClient();
    client.query.mockRejectedValueOnce(new Error("conexao recusada"));

    await expect(service.listarNfesEmitidas({ limite: 501 })).rejects.toThrow(
      new ServiceUnavailableException("Athos indisponível para consultar as NF-e."),
    );

    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it("N5. buscarNfesParaDownload saneia ids, sem predicado de modelo, mapeia e libera o client", async () => {
    const { client, pool } = makeClient();
    client.query.mockResolvedValueOnce({
      rows: [
        { idnota: 5, numero: " 45533 ", chave: "35abc", xml: "<nfeProc/>", cancelada: false },
        { idnota: 7, numero: null, chave: "35def", xml: null, cancelada: true },
      ],
    });

    const r = await service.buscarNfesParaDownload([5, 5, -1, 2.5, 7, 2147483648]);

    const [sql, params] = client.query.mock.calls[0];
    expect(params).toEqual([[5, 7]]);
    expect(sql).toContain("n.idnota = ANY($1)");
    expect(sql).toContain("n.nfechaveacesso IS NOT NULL");
    expect(sql).not.toMatch(PREDICADO_MODELO);
    expect(sql).not.toMatch(VERBOS_DE_ESCRITA);
    expect(sql).not.toMatch(CONSTRUCOES_PROIBIDAS);
    expect(r).toEqual([
      { idnota: 5, numero: "45533", chave: "35abc", xml: "<nfeProc/>", cancelada: false },
      { idnota: 7, numero: null, chave: "35def", xml: null, cancelada: true },
    ]);
    expect(client.release).toHaveBeenCalledTimes(1);

    // ids que saneiam para nada: [] sem conectar.
    pool.connect.mockClear();
    await expect(service.buscarNfesParaDownload([0, -3, 2.5, 2147483648])).resolves.toEqual([]);
    await expect(service.buscarNfesParaDownload([])).resolves.toEqual([]);
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it("N5b. buscarNfesParaDownload: erro vira ServiceUnavailableException com release", async () => {
    const { client } = makeClient();
    client.query.mockRejectedValueOnce(new Error("fora"));

    await expect(service.buscarNfesParaDownload([5])).rejects.toBeInstanceOf(ServiceUnavailableException);

    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it("T1. buscarTitulosDasNotas: ids saneados, SQL somente leitura, mapeia numeros e libera o client", async () => {
    const { client, pool } = makeClient();
    client.query.mockResolvedValueOnce({
      rows: [
        { idnota: "701", idcontareceber: "1363", idcliente: "55" },
        { idnota: 701, idcontareceber: 1364, idcliente: null },
        { idnota: 702, idcontareceber: 1400, idcliente: 12 },
      ],
    });

    const r = await service.buscarTitulosDasNotas([701, 702, 701, -1, 2.5]);

    const [sql, params] = client.query.mock.calls[0];
    expect(params).toEqual([[701, 702]]);
    expect(sql).toContain("SELECT DISTINCT vn.idnota, cr.idcontareceber, cr.idcliente");
    expect(sql).toContain("FROM venda_nota vn");
    expect(sql).toContain("JOIN conta_receber cr ON cr.idvenda = vn.idvenda");
    expect(sql).toContain("vn.idnota = ANY($1)");
    expect(sql).toContain("ORDER BY vn.idnota, cr.idcontareceber");
    expect(sql).not.toMatch(PREDICADO_MODELO);
    expect(sql).not.toMatch(VERBOS_DE_ESCRITA);
    expect(sql).not.toMatch(CONSTRUCOES_PROIBIDAS);
    expect(r).toEqual([
      { idnota: 701, idcontareceber: 1363, idcliente: 55 },
      { idnota: 701, idcontareceber: 1364, idcliente: null },
      { idnota: 702, idcontareceber: 1400, idcliente: 12 },
    ]);
    expect(client.release).toHaveBeenCalledTimes(1);

    pool.connect.mockClear();
    await expect(service.buscarTitulosDasNotas([0, -3, 2.5, 2147483648])).resolves.toEqual([]);
    await expect(service.buscarTitulosDasNotas([])).resolves.toEqual([]);
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it("T1b. buscarTitulosDasNotas: erro vira ServiceUnavailableException com release", async () => {
    const { client } = makeClient();
    client.query.mockRejectedValueOnce(new Error("fora"));

    await expect(service.buscarTitulosDasNotas([5])).rejects.toBeInstanceOf(ServiceUnavailableException);

    expect(client.release).toHaveBeenCalledTimes(1);
  });
});
