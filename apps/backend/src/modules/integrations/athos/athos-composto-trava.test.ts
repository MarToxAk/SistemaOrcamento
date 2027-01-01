/**
 * Trava das gravacoes de custo (quick 261231-i56): o helper isolado e quais caminhos dos
 * servicos passam por ele. A disputa real entre duas conexoes esta em
 * athos-composto-concorrencia.clone.it.test.ts.
 */
import { Logger, ServiceUnavailableException } from "@nestjs/common";
import { PoolClient } from "pg";

import {
  ComposicaoMudouError,
  comTravaDeCustos,
  MENSAGEM_OCUPADO,
  TENTATIVAS,
} from "./athos-composto-trava";
import { AthosProdutoCompostoService } from "./athos-produto-composto.service";
import { AthosProdutoService } from "./athos-produto.service";
import {
  casoDoDocumento,
  clienteFalso,
  ClienteFalso,
  componente,
  escritasEmProduto,
  ITEM,
  ITEM_AVULSO,
  KIT,
  KIT_SUPERIOR,
  produtoComCusto,
} from "./__fixtures__/composto.fixtures";

jest.mock("pg", () => {
  const mPool = { connect: jest.fn(), on: jest.fn() };
  return { Pool: jest.fn(() => mPool) };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const pgMock = require("pg");

const erroPg = (code: string) => Object.assign(new Error(`erro pg ${code}`), { code });

beforeEach(() => {
  jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("comTravaDeCustos", () => {
  function clienteDaTrava(
    opcoes: {
      obtida?: () => boolean;
      solta?: boolean;
      falharEm?: (sql: string) => Error | null;
    } = {},
  ) {
    const chamadas: { sql: string; params?: unknown[] }[] = [];
    const fake = {
      async query(sql: string, params?: unknown[]) {
        chamadas.push({ sql, params });
        const erro = opcoes.falharEm?.(sql);
        if (erro) throw erro;
        if (sql.includes("pg_try_advisory_lock")) {
          return { rows: [{ obtida: opcoes.obtida ? opcoes.obtida() : true }] };
        }
        if (sql.includes("pg_advisory_unlock")) return { rows: [{ solta: opcoes.solta ?? true }] };
        return { rows: [] };
      },
      end: jest.fn().mockResolvedValue(undefined),
    };
    const logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
    const executar = <T>(fn: () => Promise<T>) =>
      comTravaDeCustos(fake as unknown as PoolClient, logger as unknown as Logger, fn);
    /** Comandos na ordem, com nomes curtos para os da trava. */
    const ordem = () =>
      chamadas.map(({ sql }) => {
        if (sql.includes("pg_try_advisory_lock")) return "lock";
        if (sql.includes("pg_advisory_unlock")) return "unlock";
        return sql;
      });
    return { fake, chamadas, logger, executar, ordem };
  }

  const SET_LOCAL = "SET LOCAL statement_timeout = 700";

  it("sucesso: trava, BEGIN, limite, fn, COMMIT e solta", async () => {
    const { fake, chamadas, executar, ordem } = clienteDaTrava();

    const resultado = await executar(async () => {
      await fake.query("fn");
      return 42;
    });

    expect(resultado).toBe(42);
    expect(ordem()).toEqual(["lock", "BEGIN", SET_LOCAL, "fn", "COMMIT", "unlock"]);
    expect(chamadas[0].params).toEqual([261231, 1]);
    expect(chamadas[chamadas.length - 1].params).toEqual([261231, 1]);
    expect(fake.end).not.toHaveBeenCalled();
  });

  it("trava ocupada e consultada de novo ate ficar livre", async () => {
    let consultas = 0;
    const { executar, ordem } = clienteDaTrava({ obtida: () => ++consultas === 3 });

    await executar(async () => null);

    expect(ordem().slice(0, 4)).toEqual(["lock", "lock", "lock", "BEGIN"]);
  });

  it.each([
    ["55P03", () => erroPg("55P03")],
    ["57014", () => erroPg("57014")],
    ["40P01", () => erroPg("40P01")],
    ["composicao mudou", () => new ComposicaoMudouError()],
  ])("%s: desfaz e roda a operacao de novo", async (_nome, erro) => {
    const { logger, executar, ordem } = clienteDaTrava();
    const fn = jest.fn().mockRejectedValueOnce(erro()).mockResolvedValue("feito");

    await expect(executar(fn)).resolves.toBe("feito");

    expect(fn).toHaveBeenCalledTimes(2);
    expect(ordem()).toEqual([
      "lock",
      "BEGIN",
      SET_LOCAL,
      "ROLLBACK",
      "BEGIN",
      SET_LOCAL,
      "COMMIT",
      "unlock",
    ]);
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it("tentativas esgotadas: 503, sem COMMIT e com a trava solta", async () => {
    jest.useFakeTimers();
    const { executar, ordem } = clienteDaTrava();
    const fn = jest.fn().mockRejectedValue(erroPg("55P03"));

    const esperado = expect(executar(fn)).rejects.toThrow(
      new ServiceUnavailableException(MENSAGEM_OCUPADO),
    );
    await jest.advanceTimersByTimeAsync(5000);
    await esperado;

    expect(fn).toHaveBeenCalledTimes(TENTATIVAS);
    expect(ordem()).not.toContain("COMMIT");
    expect(ordem()[ordem().length - 1]).toBe("unlock");
  });

  it("espera pela trava esgotada: 503 sem transacao e sem soltar o que nao obteve", async () => {
    jest.useFakeTimers();
    const { executar, ordem } = clienteDaTrava({ obtida: () => false });
    const fn = jest.fn();

    const esperado = expect(executar(fn)).rejects.toThrow(ServiceUnavailableException);
    await jest.advanceTimersByTimeAsync(11000);
    await esperado;

    expect(fn).not.toHaveBeenCalled();
    expect(new Set(ordem())).toEqual(new Set(["lock"]));
  });

  it("outro erro: uma tentativa, o mesmo erro, ROLLBACK e trava solta", async () => {
    const { executar, ordem } = clienteDaTrava();
    const erro = erroPg("23505");
    const fn = jest.fn().mockRejectedValue(erro);

    await expect(executar(fn)).rejects.toBe(erro);

    expect(fn).toHaveBeenCalledTimes(1);
    expect(ordem()).toEqual(["lock", "BEGIN", SET_LOCAL, "ROLLBACK", "unlock"]);
  });

  const unlockQuebrado = (sql: string) =>
    sql.includes("pg_advisory_unlock") ? new Error("conexao perdida") : null;

  it.each([
    ["falha", { falharEm: unlockQuebrado }],
    ["devolve false", { solta: false }],
  ])("unlock que %s: encerra a conexao e mantem o resultado", async (_nome, opcoes) => {
    const { fake, executar } = clienteDaTrava(opcoes);

    await expect(executar(async () => "feito")).resolves.toBe("feito");

    expect(fake.end).toHaveBeenCalledTimes(1);
  });

  it("unlock que falha nao esconde o erro da operacao", async () => {
    const { fake, executar } = clienteDaTrava({ falharEm: unlockQuebrado });
    const erro = new Error("erro da operacao");

    await expect(executar(() => Promise.reject(erro))).rejects.toBe(erro);

    expect(fake.end).toHaveBeenCalledTimes(1);
  });

  it("ROLLBACK que falha: encerra a conexao, nao repete e devolve o erro original", async () => {
    const { fake, executar } = clienteDaTrava({
      falharEm: (sql) => (sql === "ROLLBACK" ? new Error("conexao perdida") : null),
    });
    const erro = erroPg("55P03");
    const fn = jest.fn().mockRejectedValue(erro);

    await expect(executar(fn)).rejects.toBe(erro);

    expect(fn).toHaveBeenCalledTimes(1);
    expect(fake.end).toHaveBeenCalled();
  });
});

describe("caminhos que gravam custo e a trava", () => {
  let produtos: AthosProdutoService;
  let compostos: AthosProdutoCompostoService;

  beforeAll(() => {
    process.env.ATHOS_PG_HOST = "localhost";
    process.env.ATHOS_PG_DB = "athos";
    process.env.ATHOS_PG_USER = "user";
    process.env.ATHOS_PG_PASS = "pass";
    process.env.ATHOS_PG_PORT = "5432";
    process.env.ATHOS_SISTEMA_USUARIO_ID = "1";
  });

  beforeEach(() => {
    produtos = new AthosProdutoService({ getDefaults: jest.fn() } as never);
    compostos = new AthosProdutoCompostoService();
  });

  function conectar(client: ClienteFalso) {
    const pool = pgMock.Pool.mock.results[0]?.value ?? new pgMock.Pool();
    pool.connect.mockResolvedValue(client);
    return client;
  }

  const sqls = (client: ClienteFalso) => client.chamadas.map((c) => c.sql);
  const posicoes = (client: ClienteFalso, teste: (sql: string) => boolean) =>
    sqls(client).flatMap((sql, i) => (teste(sql) ? [i] : []));
  const atualizaProduto = (sql: string) => sql.startsWith("UPDATE produto SET");

  it("edicao de custo: origem travada primeiro, compostos FOR UPDATE, demais FOR SHARE", async () => {
    const client = conectar(clienteFalso(casoDoDocumento()));

    await produtos.editarProduto(ITEM, { valorcustocaixa: 4 });

    expect(sqls(client)[0]).toBe("BEGIN");
    expect(sqls(client)[1]).toMatch(/^SELECT descricaoproduto.* LIMIT 1 FOR UPDATE NOWAIT$/);
    const escrita = client.chamadas.find((c) =>
      c.sql.endsWith("ORDER BY idproduto FOR UPDATE NOWAIT"),
    )!;
    const leitura = client.chamadas.find((c) =>
      c.sql.endsWith("ORDER BY idproduto FOR SHARE NOWAIT"),
    )!;
    expect(escrita.params[0]).toEqual([KIT, KIT_SUPERIOR]);
    expect(leitura.params[0]).toEqual([ITEM, ITEM_AVULSO]);
    const travas = posicoes(client, (sql) => / FOR (UPDATE|SHARE) NOWAIT$/.test(sql));
    expect(Math.max(...travas)).toBeLessThan(posicoes(client, atualizaProduto)[0]);
  });

  it("primeiro componente: a flag do master so e gravada depois de todas as travas", async () => {
    const client = conectar(
      clienteFalso({
        produtos: [produtoComCusto(1, 2), produtoComCusto(10, 2), produtoComCusto(20, 2)],
        composicao: [componente(20, 10, 1)],
      }),
    );

    await compostos.adicionarComponente(10, { idprodutodetail: 1, quantidade: 3 });

    const travas = posicoes(client, (sql) => / FOR (UPDATE|SHARE) NOWAIT$/.test(sql));
    const primeiroUpdate = posicoes(client, atualizaProduto)[0];
    expect(sqls(client)[primeiroUpdate]).toMatch(/usaprodutocomposto = true/);
    expect(Math.max(...travas)).toBeLessThan(primeiroUpdate);
  });

  it("so a quantidade por caixa: os componentes sao travados em modo leitura", async () => {
    const client = conectar(
      clienteFalso({
        produtos: [produtoComCusto(1, 0.5), produtoComCusto(10, 1, {}, 2)],
        composicao: [componente(10, 1, 1)],
      }),
    );

    await produtos.editarProduto(10, { quantidadecaixa: 4 });

    const leitura = client.chamadas.find((c) =>
      c.sql.endsWith("ORDER BY idproduto FOR SHARE NOWAIT"),
    )!;
    expect(leitura.params[0]).toEqual([10, 1]);
  });

  it("composicao diferente na releitura: repete sem ter gravado nada na primeira vez", async () => {
    const client = clienteFalso(casoDoDocumento());
    const original = client.query.bind(client);
    let leituras = 0;
    client.query = async (sql: string, params: unknown[] = []) => {
      const resposta = await original(sql, params);
      if (!sql.startsWith("SELECT idprodutocomposto, idprodutomaster") || ++leituras !== 2) {
        return resposta;
      }
      const rows = [...(resposta.rows as unknown[]), componente(KIT, ITEM_AVULSO, 1)];
      return { rows, rowCount: rows.length };
    };
    conectar(client);

    await produtos.editarProduto(ITEM, { valorcustocaixa: 4 });

    const textos = sqls(client);
    expect(textos.filter((s) => s === "BEGIN")).toHaveLength(2);
    expect(textos.filter((s) => s === "ROLLBACK")).toHaveLength(1);
    expect(textos.filter((s) => s === "COMMIT")).toHaveLength(1);
    expect(posicoes(client, atualizaProduto)[0]).toBeGreaterThan(textos.indexOf("ROLLBACK"));
    expect(escritasEmProduto(client).map((e) => e.idproduto)).toEqual([ITEM, KIT, KIT_SUPERIOR]);
  });

  it("repeticao depois de gravar em parte registra cada composto uma unica vez", async () => {
    let falhas = 0;
    const client = conectar(
      clienteFalso({
        ...casoDoDocumento(),
        falharEm: (sql, params) =>
          atualizaProduto(sql) && params[params.length - 1] === KIT_SUPERIOR && falhas++ === 0
            ? erroPg("55P03")
            : null,
      }),
    );

    await produtos.editarProduto(ITEM, { valorcustocaixa: 4 });

    expect(sqls(client).filter((s) => s === "ROLLBACK")).toHaveLength(1);
    const linhas = (Logger.prototype.log as jest.Mock).mock.calls
      .map(([texto]) => String(texto))
      .filter((texto) => texto.startsWith("recalculoCompostos"));
    expect(linhas).toHaveLength(2);
    expect(linhas[0]).toContain(`idproduto=${KIT} `);
    expect(linhas[1]).toContain(`idproduto=${KIT_SUPERIOR} `);
  });

  it("a previa so faz SELECT, sem trava de linha e sem trava consultiva", async () => {
    const client = conectar(clienteFalso(casoDoDocumento()));

    await compostos.previaRecalculoCompostos(ITEM, { valorcustocaixa: 4 });

    expect(client.chamadas.length).toBeGreaterThan(0);
    for (const sql of sqls(client)) {
      expect(sql).toMatch(/^SELECT /);
      expect(sql).not.toMatch(/FOR (UPDATE|SHARE)/);
    }
    expect(client.travas).toEqual([]);
  });

  it.each([
    "valorvenda1",
    "valorvenda2",
    "valorvenda3",
    "valorvenda4",
    "valorvenda5",
    "valorvenda6",
    "valorcustocaixa",
    "quantidadecaixa",
    "valorcustounitario",
    "custorealcaixa",
    "custorealunitario",
    "margemvenda1",
  ])("editar %s passa pela trava", async (campo) => {
    const client = conectar(clienteFalso(casoDoDocumento()));

    await produtos.editarProduto(ITEM, { [campo]: 5 });

    expect(client.travas[0].sql).toContain("pg_try_advisory_lock");
    expect(sqls(client)[0]).toBe("BEGIN");
  });

  it("edicao so de cadastro nao usa trava nem transacao", async () => {
    const client = conectar(clienteFalso(casoDoDocumento()));

    await produtos.editarProduto(ITEM, { observacao: "x", valorvendapromocao: 5 });

    expect(client.travas).toEqual([]);
    expect(sqls(client)).not.toContain("BEGIN");
    expect(sqls(client).some((s) => s.includes("FOR UPDATE"))).toBe(false);
    expect(posicoes(client, atualizaProduto)).toHaveLength(1);
  });

  it.each<[string, () => Promise<unknown>]>([
    ["editarProduto", () => produtos.editarProduto(ITEM, { valorcustocaixa: 4 })],
    [
      "adicionarComponente",
      () => compostos.adicionarComponente(KIT, { idprodutodetail: ITEM_AVULSO, quantidade: 1 }),
    ],
    ["atualizarQuantidade", () => compostos.atualizarQuantidade(KIT, ITEM, { quantidade: 3 })],
    ["removerComponente", () => compostos.removerComponente(KIT, ITEM)],
    [
      "aplicarRecalculoCompostos",
      () =>
        compostos.aplicarRecalculoCompostos(KIT, {
          confirmacoes: [{ idproduto: KIT, custoNovo: 6 }],
        }),
    ],
  ])("%s: linha sempre ocupada responde 503 sem gravar em produto", async (_nome, chamar) => {
    jest.useFakeTimers();
    const client = conectar(
      clienteFalso({
        ...casoDoDocumento(),
        falharEm: (sql) => (sql.endsWith("FOR UPDATE NOWAIT") ? erroPg("55P03") : null),
      }),
    );

    const esperado = expect(chamar()).rejects.toThrow(ServiceUnavailableException);
    await jest.advanceTimersByTimeAsync(5000);
    await esperado;

    expect(sqls(client).filter((s) => s === "BEGIN")).toHaveLength(TENTATIVAS);
    expect(posicoes(client, atualizaProduto)).toEqual([]);
    expect(sqls(client)).not.toContain("COMMIT");
  });
});
