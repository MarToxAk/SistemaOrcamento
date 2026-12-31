/**
 * Teste de integracao de CONCORRENCIA contra o CLONE do Athos (container athos-teste).
 *
 * Quick 261231-i56: duas alteracoes simultaneas de composicao ou de custo, em duas conexoes
 * reais, nao podem deixar o custo do composto desatualizado. Somente executa com
 * ATHOS_IT_CLONE=1; sem isso (CI) a suite fica em describe.skip. Trava dupla: so aceita
 * 127.0.0.1:5440, banco "athos". A senha do clone NUNCA fica neste arquivo: vem de
 * ATHOS_PG_PASS na linha de comando.
 *
 * Grava apenas em produtos temporarios criados pelo proprio teste (numeros inventados), apaga o
 * que criou e devolve conf_inicial.datahora.
 *
 * Comando:
 *   ATHOS_IT_CLONE=1 ATHOS_PG_HOST=127.0.0.1 ATHOS_PG_PORT=5440 ATHOS_PG_DB=athos \
 *   ATHOS_PG_USER=postgres ATHOS_PG_PASS=<senha-do-clone> \
 *   npm --prefix apps/backend run test -- athos-composto-concorrencia.clone --runInBand --no-coverage
 */
import { ConflictException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { Client, Pool, PoolClient } from "pg";

import { AthosDefaultsService } from "./athos-defaults.service";
import { AthosProdutoCompostoService } from "./athos-produto-composto.service";
import { AthosProdutoService } from "./athos-produto.service";
import { CreateProdutoDto } from "./dto/create-produto.dto";

const rodar = process.env.ATHOS_IT_CLONE === "1" ? describe : describe.skip;

const PREFIXO_PAUSA = "UPDATE produto SET idusuarioalteracao";
const ESPERA_DA_SEGUNDA_MS = 1500;
const TEMPO_DO_CASO_MS = 30000;

const dormir = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** true se a promessa terminar (bem ou mal) dentro do prazo. */
async function terminaEm(promessa: Promise<unknown>, ms: number): Promise<boolean> {
  let relogio: NodeJS.Timeout | undefined;
  const terminou = await Promise.race([
    promessa.then(
      () => true,
      () => true,
    ),
    new Promise<boolean>((resolve) => {
      relogio = setTimeout(() => resolve(false), ms);
    }),
  ]);
  clearTimeout(relogio);
  return terminou;
}

const situacao = (resultado: PromiseSettledResult<unknown>) =>
  resultado.status === "fulfilled" ? "ok" : String(resultado.reason);

rodar("IT clone athos-teste: concorrencia no recalculo dos compostos", () => {
  let pg: Client;
  let defaults: AthosDefaultsService;
  let preparo: AthosProdutoService;
  let usuarioGuardado: string | undefined;
  let dataHoraOriginal: string | undefined;
  const idsProdutos: number[] = [];
  const pools: Pool[] = [];
  const sessoes: Client[] = [];
  const sufixo = Math.random().toString(36).slice(2, 8).toUpperCase();

  const configuracao = () => ({
    host: process.env.ATHOS_PG_HOST,
    port: Number(process.env.ATHOS_PG_PORT),
    database: process.env.ATHOS_PG_DB,
    user: process.env.ATHOS_PG_USER,
    password: process.env.ATHOS_PG_PASS,
  });

  const poolDe = (servico: unknown): Pool => (servico as { getPool(): Pool }).getPool();

  beforeAll(async () => {
    // Trava dupla ANTES de criar qualquer cliente pg.
    if (
      process.env.ATHOS_PG_HOST !== "127.0.0.1" ||
      process.env.ATHOS_PG_PORT !== "5440" ||
      process.env.ATHOS_PG_DB !== "athos"
    ) {
      throw new Error("IT bloqueado: somente o clone local 127.0.0.1:5440/athos");
    }

    pg = new Client(configuracao());
    await pg.connect();
    await pg.query("SET statement_timeout = 15000");

    const conf = await pg.query<{ datahora: string }>("SELECT datahora::text FROM conf_inicial");
    if (conf.rows.length !== 1) throw new Error("Clone com conf_inicial inesperada");
    dataHoraOriginal = conf.rows[0].datahora;

    const usuario = await pg.query<{ id: number }>(
      "SELECT min(idfuncionariousuario) AS id FROM funcionario_usuario",
    );
    usuarioGuardado = process.env.ATHOS_SISTEMA_USUARIO_ID;
    process.env.ATHOS_SISTEMA_USUARIO_ID = String(usuario.rows[0].id);

    defaults = new AthosDefaultsService();
    preparo = new AthosProdutoService(defaults);
  }, TEMPO_DO_CASO_MS);

  afterEach(async () => {
    jest.restoreAllMocks();
    try {
      for (const sessao of sessoes) await sessao.query("ROLLBACK");
      const travas = await pg.query<{ total: number }>(
        "SELECT count(*)::int AS total FROM pg_locks WHERE locktype = 'advisory'",
      );
      expect(travas.rows[0].total).toBe(0);
    } finally {
      for (const sessao of sessoes.splice(0)) await sessao.end();
      for (const pool of pools.splice(0)) await pool.end();
    }
  }, TEMPO_DO_CASO_MS);

  afterAll(async () => {
    try {
      if (!pg) return;
      await pg.query("DELETE FROM produto_composto WHERE idprodutomaster = ANY($1::int[])", [
        idsProdutos,
      ]);
      await pg.query("DELETE FROM produto WHERE idproduto = ANY($1::int[])", [idsProdutos]);
      if (dataHoraOriginal) {
        await pg.query("UPDATE conf_inicial SET datahora = $1::timestamp", [dataHoraOriginal]);
      }
      const sobras = await pg.query<{ total: number }>(
        `SELECT (SELECT count(*) FROM produto WHERE idproduto = ANY($1::int[]))::int +
                (SELECT count(*) FROM produto_composto WHERE idprodutomaster = ANY($1::int[]))::int
                AS total`,
        [idsProdutos],
      );
      expect(sobras.rows[0].total).toBe(0);
    } finally {
      for (const servico of [defaults, preparo]) {
        await (servico as unknown as { _pool: Pool | null } | undefined)?._pool?.end();
      }
      if (pg) await pg.end();
      if (usuarioGuardado === undefined) delete process.env.ATHOS_SISTEMA_USUARIO_ID;
      else process.env.ATHOS_SISTEMA_USUARIO_ID = usuarioGuardado;
    }
  }, TEMPO_DO_CASO_MS);

  // ---------------------------------------------------------------------------
  // Preparo
  // ---------------------------------------------------------------------------

  async function criar(nome: string, campos: Partial<CreateProdutoDto>) {
    const { idproduto } = await preparo.criarProduto({
      descricaoproduto: `ZZ TESTE CONC ${nome} ${sufixo}`,
      quantidadecaixa: 1,
      ...campos,
    });
    idsProdutos.push(idproduto);
    return idproduto;
  }

  /** Grava a composicao por SQL direto: o preparo nao depende do codigo sob teste. */
  async function compor(master: number, ...itens: number[]) {
    for (const detail of itens) {
      await pg.query(
        "INSERT INTO produto_composto (idprodutomaster, idprodutodetail, quantidade) VALUES ($1, $2, 1)",
        [master, detail],
      );
    }
  }

  async function itens(caso: string) {
    return {
      a: await criar(`${caso} A`, { valorcustocaixa: 1 }),
      b: await criar(`${caso} B`, { valorcustocaixa: 2 }),
      c: await criar(`${caso} C`, { valorcustocaixa: 0.5 }),
    };
  }

  async function criarKit(nome: string, custo: number, ...componentes: number[]) {
    const kit = await criar(nome, { valorcustocaixa: custo, valorvenda1: 20 });
    await compor(kit, ...componentes);
    return kit;
  }

  /** Instancia nova = pool proprio, portanto uma conexao real separada. */
  function novoCompostos() {
    const servico = new AthosProdutoCompostoService();
    pools.push(poolDe(servico));
    return servico;
  }

  function novoProdutos() {
    const servico = new AthosProdutoService(defaults);
    pools.push(poolDe(servico));
    return servico;
  }

  async function novaSessao() {
    const sessao = new Client(configuracao());
    await sessao.connect();
    await sessao.query("SET statement_timeout = 15000");
    sessoes.push(sessao);
    return sessao;
  }

  /**
   * Faz a conexao da instancia parar antes da primeira gravacao de custo em produto, com tudo o
   * que ela ja leu e travou, ate liberar() ser chamado.
   */
  function pausarNaGravacao(servico: unknown) {
    const pool = poolDe(servico);
    const conectar = pool.connect.bind(pool) as () => Promise<PoolClient>;
    let chegou!: () => void;
    let liberar!: () => void;
    const chegada = new Promise<void>((resolve) => (chegou = resolve));
    const liberacao = new Promise<void>((resolve) => (liberar = resolve));
    let pausou = false;

    jest.spyOn(pool, "connect").mockImplementation((async () => {
      const real = await conectar();
      return {
        query: async (sql: string, params?: unknown[]) => {
          if (!pausou && sql.startsWith(PREFIXO_PAUSA)) {
            pausou = true;
            chegou();
            await liberacao;
          }
          return real.query(sql, params);
        },
        release: (erro?: boolean) => real.release(erro),
        end: () => (real as unknown as { end(): Promise<void> }).end(),
      };
    }) as never);

    return { chegada, liberar };
  }

  async function esperarChegada(chegada: Promise<void>, chamada: Promise<unknown>) {
    await Promise.race([
      chegada,
      chamada.then(
        () => {
          throw new Error("a primeira chamada terminou sem chegar na gravacao");
        },
        (erro) => {
          throw erro;
        },
      ),
    ]);
  }

  /** Dispara a primeira, segura na gravacao, dispara a segunda e so entao libera. */
  async function disputar(
    servicoPrimeiro: unknown,
    primeira: () => Promise<unknown>,
    segunda: () => Promise<unknown>,
  ) {
    const pausa = pausarNaGravacao(servicoPrimeiro);
    const chamadas: Promise<unknown>[] = [];
    try {
      chamadas.push(primeira());
      await esperarChegada(pausa.chegada, chamadas[0]);
      chamadas.push(segunda());
      await terminaEm(chamadas[1], ESPERA_DA_SEGUNDA_MS);
    } finally {
      pausa.liberar();
    }
    return Promise.allSettled(chamadas);
  }

  // ---------------------------------------------------------------------------
  // Conferencia no banco
  // ---------------------------------------------------------------------------

  async function linha(idproduto: number) {
    const r = await pg.query<Record<string, string | null>>(
      `SELECT quantidadecaixa, valorcustocaixa, valorcustounitario, custorealunitario,
              valorvenda1, margemvenda1
         FROM produto WHERE idproduto = $1`,
      [idproduto],
    );
    return Object.fromEntries(
      Object.entries(r.rows[0]).map(([coluna, v]) => [coluna, v === null ? null : Number(v)]),
    );
  }

  /** Custo gravado do kit = soma da composicao gravada = esperado, com a margem correspondente. */
  async function conferirKit(kit: number, esperado: number) {
    const soma = await pg.query<{ soma: string }>(
      `SELECT sum(pc.quantidade * p.custorealunitario) AS soma
         FROM produto_composto pc JOIN produto p ON p.idproduto = pc.idprodutodetail
        WHERE pc.idprodutomaster = $1`,
      [kit],
    );
    const gravado = await linha(kit);
    expect({
      soma: Number(soma.rows[0].soma),
      custorealunitario: gravado.custorealunitario,
      valorcustocaixa: gravado.valorcustocaixa,
      margemvenda1: gravado.margemvenda1,
    }).toEqual({
      soma: esperado,
      custorealunitario: esperado,
      valorcustocaixa: esperado,
      margemvenda1: Math.round((20 / esperado - 1) * 100 * 100) / 100,
    });
  }

  async function fotografia(ids: number[]) {
    const produtos = await pg.query(
      "SELECT * FROM produto WHERE idproduto = ANY($1::int[]) ORDER BY idproduto",
      [ids],
    );
    const composicao = await pg.query(
      "SELECT * FROM produto_composto WHERE idprodutomaster = ANY($1::int[]) ORDER BY idprodutocomposto",
      [ids],
    );
    return { produtos: produtos.rows, composicao: composicao.rows };
  }

  // ---------------------------------------------------------------------------
  // Disputas entre duas alteracoes
  // ---------------------------------------------------------------------------

  it(
    "CONC-A: duas mudancas de quantidade em itens diferentes do mesmo kit",
    async () => {
      const { a, b } = await itens("A");
      const kit = await criarKit("A KIT", 3, a, b);
      const primeiro = novoCompostos();
      const segundo = novoCompostos();

      const resultados = await disputar(
        primeiro,
        () => primeiro.atualizarQuantidade(kit, a, { quantidade: 2 }),
        () => segundo.atualizarQuantidade(kit, b, { quantidade: 3 }),
      );

      expect(resultados.map(situacao)).toEqual(["ok", "ok"]);
      await conferirKit(kit, 8);
    },
    TEMPO_DO_CASO_MS,
  );

  it(
    "CONC-B: adicionar um item enquanto o custo dele muda",
    async () => {
      const { a, c } = await itens("B");
      const kit = await criarKit("B KIT", 1, a);
      const primeiro = novoCompostos();
      const segundo = novoProdutos();

      const resultados = await disputar(
        primeiro,
        () => primeiro.adicionarComponente(kit, { idprodutodetail: c, quantidade: 1 }),
        () => segundo.editarProduto(c, { valorcustocaixa: 0.8 }),
      );

      expect(resultados.map(situacao)).toEqual(["ok", "ok"]);
      await conferirKit(kit, 1.8);
    },
    TEMPO_DO_CASO_MS,
  );

  it(
    "CONC-C: duas edicoes do mesmo produto, quantidade por caixa e custo da caixa",
    async () => {
      const p = await criar("C P", { valorcustocaixa: 4, valorvenda1: 20 });
      const primeiro = novoProdutos();
      const segundo = novoProdutos();

      const resultados = await disputar(
        primeiro,
        () => primeiro.editarProduto(p, { quantidadecaixa: 2 }),
        () => segundo.editarProduto(p, { valorcustocaixa: 10 }),
      );

      expect(resultados.map(situacao)).toEqual(["ok", "ok"]);
      expect(await linha(p)).toMatchObject({
        quantidadecaixa: 2,
        valorcustocaixa: 10,
        valorcustounitario: 5,
        custorealunitario: 5,
        margemvenda1: 300,
      });
    },
    TEMPO_DO_CASO_MS,
  );

  it(
    "CONC-D: remover um item enquanto o custo de outro muda",
    async () => {
      const { a, c } = await itens("D");
      const kit = await criarKit("D KIT", 1.5, a, c);
      const primeiro = novoCompostos();
      const segundo = novoProdutos();

      const resultados = await disputar(
        primeiro,
        () => primeiro.removerComponente(kit, c),
        () => segundo.editarProduto(a, { valorcustocaixa: 3 }),
      );

      expect(resultados.map(situacao)).toEqual(["ok", "ok"]);
      await conferirKit(kit, 3);
    },
    TEMPO_DO_CASO_MS,
  );

  it(
    "CONC-E: confirmar um kit divergente enquanto o custo do item muda",
    async () => {
      const { a } = await itens("E");
      const kit = await criarKit("E KIT", 9, a);
      const primeiro = novoCompostos();
      const segundo = novoProdutos();

      const [confirmacao, edicao] = await disputar(
        primeiro,
        () =>
          primeiro.aplicarRecalculoCompostos(kit, {
            confirmacoes: [{ idproduto: kit, custoNovo: 1 }],
          }),
        () => segundo.editarProduto(a, { valorcustocaixa: 3 }),
      );

      expect(situacao(edicao)).toBe("ok");
      if (confirmacao.status === "fulfilled") {
        await conferirKit(kit, 3);
      } else {
        expect(confirmacao.reason).toBeInstanceOf(ConflictException);
        expect(await linha(kit)).toMatchObject({ valorcustocaixa: 9 });
      }
    },
    TEMPO_DO_CASO_MS,
  );

  it(
    "CONC-F: mudar o preco enquanto o custo muda",
    async () => {
      const p = await criar("F P", { valorcustocaixa: 4, valorvenda1: 10 });
      const primeiro = novoProdutos();
      const segundo = novoProdutos();

      const resultados = await disputar(
        primeiro,
        () => primeiro.editarProduto(p, { valorvenda1: 20 }),
        () => segundo.editarProduto(p, { valorcustocaixa: 5 }),
      );

      expect(resultados.map(situacao)).toEqual(["ok", "ok"]);
      expect(await linha(p)).toMatchObject({
        valorcustocaixa: 5,
        custorealunitario: 5,
        valorvenda1: 20,
        margemvenda1: 300,
      });
    },
    TEMPO_DO_CASO_MS,
  );

  it(
    "CONC-G: dois niveis, adicionar no kit de baixo enquanto o custo do item muda",
    async () => {
      const { a, c } = await itens("G");
      const k1 = await criarKit("G K1", 1, a);
      const k2 = await criarKit("G K2", 1, k1);
      const primeiro = novoCompostos();
      const segundo = novoProdutos();

      const resultados = await disputar(
        primeiro,
        () => primeiro.adicionarComponente(k1, { idprodutodetail: c, quantidade: 1 }),
        () => segundo.editarProduto(c, { valorcustocaixa: 0.8 }),
      );

      expect(resultados.map(situacao)).toEqual(["ok", "ok"]);
      await conferirKit(k1, 1.8);
      await conferirKit(k2, 1.8);
    },
    TEMPO_DO_CASO_MS,
  );

  // ---------------------------------------------------------------------------
  // Linha segurada por outra sessao (a tela do Athos, sem a trava consultiva)
  // ---------------------------------------------------------------------------

  async function segurarLinha(idproduto: number) {
    const sessao = await novaSessao();
    await sessao.query("BEGIN");
    await sessao.query("SELECT 1 FROM produto WHERE idproduto = $1 FOR UPDATE", [idproduto]);
    return sessao;
  }

  it(
    "CONC-S1: linha de componente segurada por pouco tempo: a edicao espera e grava",
    async () => {
      const { a, c } = await itens("S1");
      const kit = await criarKit("S1 KIT", 1.5, a, c);
      const sessao = await segurarLinha(c);

      const edicao = novoProdutos().editarProduto(a, { valorcustocaixa: 3 });
      const [resultado] = await Promise.allSettled([
        edicao,
        dormir(400).then(() => sessao.query("COMMIT")),
      ]);

      expect(situacao(resultado)).toBe("ok");
      await conferirKit(kit, 3.5);
    },
    TEMPO_DO_CASO_MS,
  );

  it(
    "CONC-S2: linha de componente segurada ate o fim: 503 e nada gravado",
    async () => {
      const { a, c } = await itens("S2");
      const kit = await criarKit("S2 KIT", 1.5, a, c);
      const antes = await fotografia([a, c, kit]);
      await segurarLinha(c);

      const [resultado] = await Promise.allSettled([
        novoProdutos().editarProduto(a, { valorcustocaixa: 3 }),
      ]);

      expect(resultado.status === "rejected" ? resultado.reason : resultado.value).toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(await fotografia([a, c, kit])).toEqual(antes);
    },
    TEMPO_DO_CASO_MS,
  );

  it(
    "CONC-S3: sessao como uma venda, segurando conf_inicial, nao recebe deadlock",
    async () => {
      const { a, b, c } = await itens("S3");
      const kit = await criarKit("S3 KIT", 1.5, a, c);
      const sessao = await novaSessao();
      const semMudanca = "UPDATE produto SET estoqueloja = estoqueloja WHERE idproduto = $1";
      await sessao.query("BEGIN");
      await sessao.query(semMudanca, [b]); // a rule do produto segura conf_inicial
      const servico = novoProdutos();
      const pausa = pausarNaGravacao(servico);

      const chamadas: Promise<unknown>[] = [];
      try {
        chamadas.push(servico.editarProduto(a, { valorcustocaixa: 3 }));
        await esperarChegada(pausa.chegada, chamadas[0]);
        chamadas.push(sessao.query(semMudanca, [a]).then(() => sessao.query("COMMIT")));
        chamadas[1].catch(() => undefined);
        await dormir(100);
      } finally {
        pausa.liberar();
      }
      const resultados = await Promise.allSettled(chamadas);

      expect(resultados.map(situacao)).toEqual(["ok", "ok"]);
      await conferirKit(kit, 3.5);
    },
    TEMPO_DO_CASO_MS,
  );

  it(
    "CONC-S4: a previa responde enquanto uma gravacao segura as travas",
    async () => {
      const { a, c } = await itens("S4");
      await criarKit("S4 KIT", 1.5, a, c);
      const escritor = novoProdutos();
      const pausa = pausarNaGravacao(escritor);

      const edicao = escritor.editarProduto(a, { valorcustocaixa: 3 });
      try {
        await esperarChegada(pausa.chegada, edicao);
        const previa = novoCompostos().previaRecalculoCompostos(a, { valorcustocaixa: 4 });
        expect(await terminaEm(previa, 3000)).toBe(true);
        expect((await previa).recalculoCompostos).toHaveLength(1);
      } finally {
        pausa.liberar();
        await Promise.allSettled([edicao]);
      }
    },
    TEMPO_DO_CASO_MS,
  );

  it(
    "CONC-S5: erros 409 e 404 nao deixam trava consultiva",
    async () => {
      const { a, b } = await itens("S5");
      const kit = await criarKit("S5 KIT", 1, a);
      const servico = novoCompostos();

      await expect(
        servico.aplicarRecalculoCompostos(kit, {
          confirmacoes: [{ idproduto: kit, custoNovo: 7 }],
        }),
      ).rejects.toThrow(ConflictException);
      await expect(servico.removerComponente(kit, b)).rejects.toThrow(NotFoundException);
      // a conferencia de pg_locks fica no afterEach, antes de encerrar os pools
    },
    TEMPO_DO_CASO_MS,
  );
});
