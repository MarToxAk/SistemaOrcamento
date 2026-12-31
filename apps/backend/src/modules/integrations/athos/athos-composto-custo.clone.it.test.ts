/**
 * Teste de integracao de ESCRITA contra o CLONE do Athos (container athos-teste).
 *
 * Quick 261231-eto: recalculo de custo dos produtos compostos com o SQL real.
 * Somente executa com ATHOS_IT_CLONE=1; sem isso (CI) a suite fica
 * em describe.skip. Trava dupla: so aceita 127.0.0.1:5440, banco "athos". A senha do clone
 * NUNCA fica neste arquivo: vem de ATHOS_PG_PASS na linha de comando.
 *
 * Grava apenas em produtos temporarios criados pelo proprio teste, apaga pelo id as linhas que
 * criou e devolve conf_inicial.datahora (as rules de produto a atualizam a cada gravacao).
 *
 * Comando:
 *   ATHOS_IT_CLONE=1 ATHOS_PG_HOST=127.0.0.1 ATHOS_PG_PORT=5440 ATHOS_PG_DB=athos \
 *   ATHOS_PG_USER=postgres ATHOS_PG_PASS=<senha-do-clone> \
 *   npm --prefix apps/backend run test -- athos-composto-custo.clone --no-coverage
 */
import { ConflictException, UnprocessableEntityException } from "@nestjs/common";
import { Client, Pool } from "pg";

import { AthosDefaultsService } from "./athos-defaults.service";
import { AthosProdutoCompostoService } from "./athos-produto-composto.service";
import { AthosProdutoService } from "./athos-produto.service";
import { CreateProdutoDto } from "./dto/create-produto.dto";

const rodar = process.env.ATHOS_IT_CLONE === "1" ? describe : describe.skip;

rodar("IT clone athos-teste: recalculo de custo dos compostos", () => {
  let pg: Client;
  let defaults: AthosDefaultsService;
  let produtos: AthosProdutoService;
  let compostos: AthosProdutoCompostoService;
  let usuarioGuardado: string | undefined;
  let dataHoraOriginal: string | undefined;
  const idsProdutos: number[] = [];
  const idsComposicao: number[] = [];
  const sufixo = Math.random().toString(36).slice(2, 8).toUpperCase();

  // Base unidade: item -> kitB (10 por caixa) -> kitA
  let item = 0;
  let avulso = 0;
  let kitB = 0;
  let kitA = 0;
  // Base caixa: peca e insumo -> kitC (uma folha que rende 4)
  let peca = 0;
  let insumo = 0;
  let kitC = 0;

  beforeAll(async () => {
    // Trava dupla ANTES de criar qualquer cliente pg.
    if (
      process.env.ATHOS_PG_HOST !== "127.0.0.1" ||
      process.env.ATHOS_PG_PORT !== "5440" ||
      process.env.ATHOS_PG_DB !== "athos"
    ) {
      throw new Error("IT bloqueado: somente o clone local 127.0.0.1:5440/athos");
    }

    pg = new Client({
      host: process.env.ATHOS_PG_HOST,
      port: Number(process.env.ATHOS_PG_PORT),
      database: process.env.ATHOS_PG_DB,
      user: process.env.ATHOS_PG_USER,
      password: process.env.ATHOS_PG_PASS,
    });
    await pg.connect();

    const conf = await pg.query<{ datahora: string }>("SELECT datahora::text FROM conf_inicial");
    if (conf.rows.length !== 1) throw new Error("Clone com conf_inicial inesperada");
    dataHoraOriginal = conf.rows[0].datahora;

    const usuario = await pg.query<{ id: number }>(
      "SELECT min(idfuncionariousuario) AS id FROM funcionario_usuario",
    );
    usuarioGuardado = process.env.ATHOS_SISTEMA_USUARIO_ID;
    process.env.ATHOS_SISTEMA_USUARIO_ID = String(usuario.rows[0].id);

    defaults = new AthosDefaultsService();
    produtos = new AthosProdutoService(defaults);
    compostos = new AthosProdutoCompostoService();

    const criar = async (nome: string, campos: Partial<CreateProdutoDto>) => {
      const { idproduto } = await produtos.criarProduto({
        descricaoproduto: `ZZ TESTE IT ${nome} ${sufixo}`,
        ...campos,
      });
      idsProdutos.push(idproduto);
      return idproduto;
    };
    item = await criar("ITEM", { valorcustocaixa: 3, quantidadecaixa: 1 });
    avulso = await criar("AVULSO", { valorcustocaixa: 0.457, quantidadecaixa: 1 });
    kitB = await criar("KIT B", { quantidadecaixa: 10, valorvenda1: 30 });
    kitA = await criar("KIT A", { valorvenda1: 50 });
    peca = await criar("PECA", { valorcustocaixa: 0.22, quantidadecaixa: 1 });
    insumo = await criar("INSUMO", { valorcustocaixa: 0.6, quantidadecaixa: 1 });
    kitC = await criar("KIT C", { quantidadecaixa: 4, valorvenda1: 1.6 });
  }, 30000);

  afterAll(async () => {
    try {
      if (!pg) return;
      for (const id of idsComposicao) {
        await pg.query("DELETE FROM produto_composto WHERE idprodutocomposto = $1", [id]);
      }
      for (const id of idsProdutos) {
        await pg.query("DELETE FROM produto WHERE idproduto = $1", [id]);
      }
      if (dataHoraOriginal) {
        await pg.query("UPDATE conf_inicial SET datahora = $1::timestamp", [dataHoraOriginal]);
      }
      const sobras = await pg.query<{ total: number }>(
        `SELECT (SELECT count(*) FROM produto WHERE idproduto = ANY($1::int[]))::int +
                (SELECT count(*) FROM produto_composto
                  WHERE idprodutocomposto = ANY($2::int[]) OR idprodutomaster = ANY($1::int[]))::int
                AS total`,
        [idsProdutos, idsComposicao],
      );
      expect(sobras.rows[0].total).toBe(0);
    } finally {
      for (const servico of [defaults, produtos, compostos]) {
        await (servico as unknown as { _pool: Pool | null } | undefined)?._pool?.end();
      }
      if (pg) await pg.end();
      if (usuarioGuardado === undefined) delete process.env.ATHOS_SISTEMA_USUARIO_ID;
      else process.env.ATHOS_SISTEMA_USUARIO_ID = usuarioGuardado;
    }
  }, 30000);

  async function custo(idproduto: number) {
    const r = await pg.query<Record<string, string | null>>(
      `SELECT valorcustocaixa, valorcustounitario, custorealcaixa, custorealunitario,
              valorvenda1, margemvenda1
         FROM produto WHERE idproduto = $1`,
      [idproduto],
    );
    return Object.fromEntries(
      Object.entries(r.rows[0]).map(([coluna, v]) => [coluna, v === null ? null : Number(v)]),
    );
  }

  async function fotografia() {
    const p = await pg.query("SELECT * FROM produto WHERE idproduto = ANY($1::int[]) ORDER BY idproduto", [
      idsProdutos,
    ]);
    const c = await pg.query(
      "SELECT * FROM produto_composto WHERE idprodutomaster = ANY($1::int[]) ORDER BY idprodutocomposto",
      [idsProdutos],
    );
    return { produtos: p.rows, composicao: c.rows };
  }

  async function adicionar(master: number, detail: number, quantidade: number) {
    const r = await compostos.adicionarComponente(master, { idprodutodetail: detail, quantidade });
    idsComposicao.push(r.idprodutocomposto);
    return r;
  }

  const confirmar = (idproduto: number, custoNovo: number, base?: "unidade" | "caixa") =>
    compostos.aplicarRecalculoCompostos(idproduto, {
      confirmacoes: [{ idproduto, custoNovo, ...(base ? { base } : {}) }],
    });

  it("primeiro componente sem base dedutivel nao grava; a base e exigida na confirmacao", async () => {
    const antes = await custo(kitB);

    const adicao = await adicionar(kitB, item, 2);

    expect(adicao.recalculoCompostos).toEqual([
      expect.objectContaining({
        idproduto: kitB,
        status: "divergente",
        base: null,
        custoNovo: null,
        custoNovoPorBase: { unidade: 60, caixa: 6 },
      }),
    ]);
    expect(await custo(kitB)).toEqual(antes);

    const fotoAntes = await fotografia();
    await expect(confirmar(kitB, 60)).rejects.toThrow(UnprocessableEntityException);
    await expect(confirmar(kitB, 60, "caixa")).rejects.toThrow(ConflictException);
    expect(await fotografia()).toEqual(fotoAntes);

    await confirmar(kitB, 60, "unidade");

    expect(await custo(kitB)).toMatchObject({
      valorcustocaixa: 60,
      valorcustounitario: 6,
      custorealcaixa: 60,
      custorealunitario: 6,
      valorvenda1: 30,
      margemvenda1: 400,
    });
  });

  it("segundo nivel: kit com o kit de baixo e um avulso", async () => {
    await adicionar(kitA, kitB, 1);
    await adicionar(kitA, avulso, 1);

    await confirmar(kitA, 6.457);

    expect(await custo(kitA)).toMatchObject({ valorcustocaixa: 6.457, valorvenda1: 50 });
  });

  it("a previa nao altera nenhuma linha", async () => {
    const antes = await fotografia();

    const previa = await compostos.previaRecalculoCompostos(item, { valorcustocaixa: 4 });

    expect(previa.recalculoCompostos.map((e) => [e.idproduto, e.status, e.base, e.custoNovo])).toEqual([
      [kitB, "atualizar", "unidade", 80],
      [kitA, "atualizar", "unidade", 8.457],
    ]);
    expect(await fotografia()).toEqual(antes);
  });

  it("editar o custo do item regrava os dois niveis sem mudar precos", async () => {
    const resposta = await produtos.editarProduto(item, { valorcustocaixa: 4 });

    expect(resposta.recalculoCompostos).toHaveLength(2);
    expect(await custo(kitB)).toMatchObject({
      valorcustocaixa: 80,
      custorealunitario: 8,
      valorvenda1: 30,
      margemvenda1: 275,
    });
    expect(await custo(kitA)).toMatchObject({
      valorcustocaixa: 8.457,
      custorealunitario: 8.457,
      valorvenda1: 50,
      margemvenda1: 491.23,
    });
  });

  it("custo definido de proposito no composto nao e sobrescrito", async () => {
    await produtos.editarProduto(kitA, { valorcustocaixa: 20 });

    const resposta = await produtos.editarProduto(item, { valorcustocaixa: 5 });

    expect(await custo(kitB)).toMatchObject({ valorcustocaixa: 100 });
    expect(await custo(kitA)).toMatchObject({ valorcustocaixa: 20 });
    expect(resposta.recalculoCompostos).toContainEqual(
      expect.objectContaining({ idproduto: kitA, status: "divergente", custoNovo: 10.457 }),
    );
  });

  it("confirmacao desatualizada da 409 sem gravar; com o valor certo grava", async () => {
    const antes = await fotografia();

    await expect(confirmar(kitA, 8.457)).rejects.toThrow(ConflictException);
    expect(await fotografia()).toEqual(antes);

    await confirmar(kitA, 10.457);

    expect(await custo(kitA)).toMatchObject({ valorcustocaixa: 10.457, valorvenda1: 50 });
  });

  it("remover o avulso recalcula o kit de cima", async () => {
    const resposta = await compostos.removerComponente(kitA, avulso);

    expect(resposta.recalculoCompostos).toEqual([
      expect.objectContaining({ idproduto: kitA, status: "atualizar", custoNovo: 10 }),
    ]);
    expect(await custo(kitA)).toMatchObject({ valorcustocaixa: 10 });
  });

  it("base caixa: a soma e o custo da caixa, na confirmacao e na mudanca do item", async () => {
    await adicionar(kitC, peca, 4);
    await adicionar(kitC, insumo, 1);

    await confirmar(kitC, 1.48, "caixa");

    expect(await custo(kitC)).toMatchObject({
      valorcustocaixa: 1.48,
      valorcustounitario: 0.37,
      custorealunitario: 0.37,
      valorvenda1: 1.6,
    });

    const resposta = await produtos.editarProduto(peca, { valorcustocaixa: 0.25 });

    expect(resposta.recalculoCompostos).toEqual([
      expect.objectContaining({ idproduto: kitC, status: "atualizar", base: "caixa", custoNovo: 1.6 }),
    ]);
    expect(await custo(kitC)).toMatchObject({
      valorcustocaixa: 1.6,
      valorcustounitario: 0.4,
      custorealunitario: 0.4,
      valorvenda1: 1.6,
      margemvenda1: 300,
    });
  });

  it("base caixa: mudar so a quantidade mantem a caixa e muda o unitario", async () => {
    await produtos.editarProduto(kitC, { quantidadecaixa: 5 });

    expect(await custo(kitC)).toMatchObject({
      valorcustocaixa: 1.6,
      custorealunitario: 0.32,
      valorvenda1: 1.6,
    });
  });
});
