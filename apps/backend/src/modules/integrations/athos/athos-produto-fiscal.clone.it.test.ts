/**
 * Teste de integracao de ESCRITA contra o CLONE do Athos (container athos-teste).
 *
 * Quick 261231-iuu: campos fiscais do produto com o SQL real.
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
 *   npm --prefix apps/backend run test -- athos-produto-fiscal.clone --runInBand --no-coverage
 */
import { UnprocessableEntityException } from "@nestjs/common";
import { Client, Pool } from "pg";

import { AthosDefaultsService } from "./athos-defaults.service";
import { AthosService } from "./athos.service";
import { AthosProdutoService } from "./athos-produto.service";
import { CreateProdutoDto } from "./dto/create-produto.dto";

const rodar = process.env.ATHOS_IT_CLONE === "1" ? describe : describe.skip;

/** NCMs inventados: o teste exige que nenhum produto do clone os use. */
const NCM_DOMINANTE = "99887701";
const NCM_DIVIDIDO = "99887702";

/** Aliquotas inventadas, so para conferir a gravacao. */
const ALIQUOTA_IBS_DE_TESTE = 1.5;
const ALIQUOTA_CBS_DE_TESTE = 2.5;

const VARIAVEIS_IBSCBS = [
  "ATHOS_PADRAO_IBSCBS_CST",
  "ATHOS_PADRAO_IBSCBS_CCLASSTRIB",
  "ATHOS_PADRAO_IBS_ALIQUOTA",
  "ATHOS_PADRAO_CBS_ALIQUOTA",
] as const;

/** Colunas que o gatilho e a propria edicao mudam em qualquer gravacao. */
const COLUNAS_DE_AUDITORIA = ["idusuarioalteracao", "ultimaalteracao", "sincronizado"];

type Codigo = { cst: string; cclasstrib: string };

const COM_SUBSTITUICAO = {
  icms: "FF",
  icmsnfe: "FF",
  tributacao: "60",
  tributacaonfe: "60",
  codigocsosn: "500",
  codigocsosnnfe: "500",
  idcfopsaida: "5405",
  cfopsat: "5405",
};

const GERAL = {
  icms: "FF",
  icmsnfe: "FF",
  tributacao: "00",
  tributacaonfe: "00",
  codigocsosn: "102",
  codigocsosnnfe: "102",
  idcfopsaida: "5102",
  cfopsat: "5102",
};

rodar("IT clone athos-teste: campos fiscais do produto", () => {
  let pg: Client;
  let usuarioGuardado: string | undefined;
  let dataHoraOriginal: string | undefined;
  const servicos: unknown[] = [];
  const idsProdutos: number[] = [];
  const idsComposicao: number[] = [];
  const sufixo = Math.random().toString(36).slice(2, 8).toUpperCase();
  let sequencia = 0;
  let produtos: AthosProdutoService;
  let consultas: AthosService;
  const ambienteGuardado = new Map<string, string | undefined>();
  /** Codigos validos de dois CSTs diferentes e um sem NF-e nem NFC-e, lidos do clone. */
  let valido: Codigo;
  let outroValido: Codigo;
  let semNota: Codigo;

  /** Instancia nova: o cache de defaults comeca vazio. */
  function novoServico(): AthosProdutoService {
    const defaults = new AthosDefaultsService();
    const servico = new AthosProdutoService(defaults);
    servicos.push(defaults, servico);
    return servico;
  }

  const descricao = () => `ZZ TESTE FISCAL ${++sequencia} ${sufixo}`;

  async function criar(campos: Partial<CreateProdutoDto> = {}, servico = produtos) {
    const resposta = await servico.criarProduto({ descricaoproduto: descricao(), ...campos });
    idsProdutos.push(resposta.idproduto);
    return resposta;
  }

  async function linha(idproduto: number): Promise<Record<string, unknown>> {
    const r = await pg.query("SELECT * FROM produto WHERE idproduto = $1", [idproduto]);
    return r.rows[0];
  }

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

    const usados = await pg.query<{ total: number }>(
      "SELECT count(*)::int AS total FROM produto WHERE ncm IN ($1, $2)",
      [NCM_DOMINANTE, NCM_DIVIDIDO],
    );
    if (usados.rows[0].total !== 0) throw new Error("NCMs inventados ja existem no clone");

    const usuario = await pg.query<{ id: number }>(
      "SELECT min(idfuncionariousuario) AS id FROM funcionario_usuario",
    );
    usuarioGuardado = process.env.ATHOS_SISTEMA_USUARIO_ID;
    process.env.ATHOS_SISTEMA_USUARIO_ID = String(usuario.rows[0].id);

    const codigos = async (nota: boolean) => {
      const r = await pg.query<Codigo>(
        `SELECT substr(t.cclasstrib, 1, 3) AS cst, t.cclasstrib FROM ibscbs_cclasstrib t
          WHERE (coalesce(t.nfe, false) OR coalesce(t.nfce, false)) = $1
            AND EXISTS (SELECT 1 FROM cst_ibscbs c WHERE c.cst = substr(t.cclasstrib, 1, 3))
          ORDER BY t.cclasstrib`,
        [nota],
      );
      return r.rows;
    };
    const comNota = await codigos(true);
    valido = comNota[0];
    outroValido = comNota.find((c) => c.cst !== valido.cst)!;
    semNota = (await codigos(false))[0];
    if (!valido || !outroValido || !semNota) throw new Error("Clone sem codigos IBS/CBS suficientes");

    for (const variavel of VARIAVEIS_IBSCBS) {
      ambienteGuardado.set(variavel, process.env[variavel]);
      delete process.env[variavel];
    }

    produtos = novoServico();
    consultas = new AthosService({} as never);
    servicos.push(consultas);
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
        `SELECT (SELECT count(*) FROM produto
                  WHERE idproduto = ANY($1::int[]) OR descricaoproduto LIKE $3)::int +
                (SELECT count(*) FROM produto_composto
                  WHERE idprodutocomposto = ANY($2::int[]) OR idprodutomaster = ANY($1::int[]))::int
                AS total`,
        [idsProdutos, idsComposicao, `ZZ TESTE FISCAL %${sufixo}`],
      );
      expect(sobras.rows[0].total).toBe(0);
    } finally {
      for (const [variavel, valor] of ambienteGuardado) {
        if (valor === undefined) delete process.env[variavel];
        else process.env[variavel] = valor;
      }
      for (const servico of servicos) {
        await (servico as { _pool: Pool | null })._pool?.end();
      }
      if (pg) await pg.end();
      if (usuarioGuardado === undefined) delete process.env.ATHOS_SISTEMA_USUARIO_ID;
      else process.env.ATHOS_SISTEMA_USUARIO_ID = usuarioGuardado;
    }
  }, 30000);

  describe("conjunto fiscal na criacao", () => {
    it("A3: sem dado fiscal grava o conjunto geral e devolve os avisos", async () => {
      const resposta = await criar();

      expect(await linha(resposta.idproduto)).toMatchObject(GERAL);
      expect(resposta.origemPadraoFiscal).toBe("geral");
      expect(resposta.padroesAplicados).toMatchObject(GERAL);
      expect(resposta.avisos).toEqual(
        expect.arrayContaining([
          expect.stringContaining("NCM nao informado"),
          expect.stringContaining("Padrao fiscal geral"),
        ]),
      );
    });

    it("A4: NCM com conjunto dominante usa esse conjunto; NCM dividido usa o geral", async () => {
      const preparo = async (ncm: string, conjunto: typeof GERAL, total: number) => {
        for (let i = 0; i < total; i++) await criar({ ncm, ...conjunto });
      };
      await preparo(NCM_DOMINANTE, COM_SUBSTITUICAO, 5);
      await preparo(NCM_DIVIDIDO, COM_SUBSTITUICAO, 3);
      await preparo(NCM_DIVIDIDO, GERAL, 2);
      const semCache = novoServico();

      const dominante = await criar({ ncm: NCM_DOMINANTE }, semCache);
      const dividido = await criar({ ncm: NCM_DIVIDIDO }, semCache);

      expect(await linha(dominante.idproduto)).toMatchObject(COM_SUBSTITUICAO);
      expect(dominante.origemPadraoFiscal).toBe("ncm");
      expect(await linha(dividido.idproduto)).toMatchObject(GERAL);
      expect(dividido.origemPadraoFiscal).toBe("geral");
    }, 30000);

    it("A5: so CSOSN 500 nunca grava tributacao 00 nem CFOP 5102", async () => {
      const resposta = await criar({ codigocsosn: "500" });

      const gravada = await linha(resposta.idproduto);
      expect(gravada).toMatchObject({ codigocsosn: "500", codigocsosnnfe: "500" });
      for (const coluna of ["tributacao", "tributacaonfe"]) expect(gravada[coluna]).not.toBe("00");
      for (const coluna of ["idcfopsaida", "cfopsat"]) expect(gravada[coluna]).not.toBe("5102");
      expect(resposta.origemPadraoFiscal).toBe("enviado");
    });
  });

  const numeros = (gravada: Record<string, unknown>, esperado: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(esperado).map(([coluna, valor]) => [
        coluna,
        typeof valor === "number" && gravada[coluna] !== null ? Number(gravada[coluna]) : gravada[coluna],
      ]),
    );

  describe("campos novos", () => {
    const criacao = () => ({
      cstibscbs: valido.cst,
      cclasstribibscbs: valido.cclasstrib,
      ibsaliquota: ALIQUOTA_IBS_DE_TESTE,
      cbsaliquota: ALIQUOTA_CBS_DE_TESTE,
      utilizareducaoibscbs: true,
      porcreducaoibs: 10,
      porcreducaocbs: 20,
      cest: "9999999",
      ncmex: "99",
      ncmtipo: 1,
      idcfopsaidaiterestadual: "6999",
      cfoptroca: "1999",
      piscstnfe: "99",
      cofinscstnfe: "98",
      pisaliquota: 1.111,
      pisaliquotanfe: 2.222,
      cofinsaliquota: 3.333,
      cofinsaliquotanfe: 4.444,
      ipi: 7.25,
      ipicst: "99",
      ipisaida: 5.555,
      codigoenquadramentoipi: "999",
      codigobeneficiofiscal: "TESTE0001",
      codigobeneficiofiscalnfe: "TESTE0002",
      tributacaonfesimples: "90",
      tributacaonfelucro: "91",
    });
    const edicao = () => ({
      cstibscbs: outroValido.cst,
      cclasstribibscbs: outroValido.cclasstrib,
      ibsaliquota: ALIQUOTA_CBS_DE_TESTE,
      cbsaliquota: ALIQUOTA_IBS_DE_TESTE,
      utilizareducaoibscbs: true,
      porcreducaoibs: 30,
      porcreducaocbs: 40,
      cest: "8888888",
      ncmex: "88",
      ncmtipo: 2,
      idcfopsaidaiterestadual: "6998",
      cfoptroca: "1998",
      piscstnfe: "97",
      cofinscstnfe: "96",
      pisaliquota: 6.111,
      pisaliquotanfe: 7.222,
      cofinsaliquota: 8.333,
      cofinsaliquotanfe: 9.444,
      ipi: 8.5,
      ipicst: "98",
      ipisaida: 1.555,
      codigoenquadramentoipi: "998",
      codigobeneficiofiscal: "TESTE0003",
      codigobeneficiofiscalnfe: "TESTE0004",
      tributacaonfesimples: "92",
      tributacaonfelucro: "93",
    });

    async function conferir(idproduto: number, esperado: Record<string, unknown>) {
      expect(numeros(await linha(idproduto), esperado)).toEqual(esperado);
      const lida = (await consultas.buscarProdutoPorId(idproduto)) as unknown as Record<string, unknown>;
      expect(numeros(lida, esperado)).toEqual(esperado);
    }

    it("A1: criar e editar gravam cada campo novo, lido tambem pela consulta", async () => {
      const { idproduto } = await criar(criacao());
      await conferir(idproduto, criacao());

      await produtos.editarProduto(idproduto, edicao());
      await conferir(idproduto, edicao());
    });

    it("A2: CST ou classificacao invalidos dao 422 e nao gravam nada", async () => {
      const inexistente = `${valido.cst}999`;
      const r = await pg.query("SELECT 1 FROM ibscbs_cclasstrib WHERE cclasstrib = $1", [inexistente]);
      expect(r.rows).toHaveLength(0);
      const invalidos: Partial<CreateProdutoDto>[] = [
        { cstibscbs: valido.cst, cclasstribibscbs: inexistente },
        { cstibscbs: valido.cst, cclasstribibscbs: outroValido.cclasstrib },
        { cstibscbs: valido.cst },
        { cstibscbs: semNota.cst, cclasstribibscbs: semNota.cclasstrib },
      ];
      const { idproduto } = await criar();
      const antes = await linha(idproduto);

      for (const campos of invalidos) {
        const nome = descricao();
        await expect(
          produtos.criarProduto({ descricaoproduto: nome, ...campos }),
        ).rejects.toThrow(UnprocessableEntityException);
        const criados = await pg.query("SELECT 1 FROM produto WHERE descricaoproduto = $1", [nome]);
        expect(criados.rows).toHaveLength(0);

        await expect(produtos.editarProduto(idproduto, campos)).rejects.toThrow(
          UnprocessableEntityException,
        );
      }

      expect(await linha(idproduto)).toEqual(antes);
    });

    it("A6: editar um campo nao muda nenhuma outra coluna", async () => {
      const { idproduto } = await criar(criacao());
      const semAuditoria = async () => {
        const gravada = await linha(idproduto);
        for (const coluna of COLUNAS_DE_AUDITORIA) delete gravada[coluna];
        return gravada;
      };

      for (const [coluna, valor] of [
        ["cest", "7777777"],
        ["porcreducaoibs", 50],
      ] as const) {
        const antes = await semAuditoria();

        await produtos.editarProduto(idproduto, { [coluna]: valor });

        expect(await semAuditoria()).toEqual({ ...antes, [coluna]: valor });
      }
    });

    it("A8: configuracao ausente, parcial, invalida e completa", async () => {
      const vazio = { cstibscbs: null, cclasstribibscbs: null, ibsaliquota: 0, cbsaliquota: 0 };
      const completa = {
        ATHOS_PADRAO_IBSCBS_CST: valido.cst,
        ATHOS_PADRAO_IBSCBS_CCLASSTRIB: valido.cclasstrib,
        ATHOS_PADRAO_IBS_ALIQUOTA: String(ALIQUOTA_IBS_DE_TESTE),
        ATHOS_PADRAO_CBS_ALIQUOTA: String(ALIQUOTA_CBS_DE_TESTE),
      };
      const casos: [Record<string, string>, Record<string, unknown>, string | null][] = [
        [{}, vazio, "IBS/CBS sem configuracao"],
        [{ ATHOS_PADRAO_IBSCBS_CST: valido.cst }, vazio, "IBS/CBS ignorada"],
        [{ ...completa, ATHOS_PADRAO_IBSCBS_CCLASSTRIB: outroValido.cclasstrib }, vazio, "IBS/CBS ignorada"],
        [
          completa,
          {
            cstibscbs: valido.cst,
            cclasstribibscbs: valido.cclasstrib,
            ibsaliquota: ALIQUOTA_IBS_DE_TESTE,
            cbsaliquota: ALIQUOTA_CBS_DE_TESTE,
          },
          null,
        ],
      ];

      try {
        for (const [ambiente, esperado, aviso] of casos) {
          for (const variavel of VARIAVEIS_IBSCBS) delete process.env[variavel];
          Object.assign(process.env, ambiente);

          const resposta = await criar();

          expect(numeros(await linha(resposta.idproduto), esperado)).toEqual(esperado);
          const sobreIbs = resposta.avisos.filter((a) => a.includes("IBS/CBS"));
          expect(sobreIbs).toEqual(aviso ? [expect.stringContaining(aviso)] : []);
        }
      } finally {
        for (const variavel of VARIAVEIS_IBSCBS) delete process.env[variavel];
      }
    });

    it("lookup: so classificacoes com NF-e ou NFC-e e os CSTs delas", async () => {
      const { classificacoes, csts } = await consultas.buscarIbsCbs();

      expect(classificacoes.every((c) => c.nfe || c.nfce)).toBe(true);
      expect(classificacoes).toContainEqual(expect.objectContaining(valido));
      expect(classificacoes.map((c) => c.cclasstrib)).not.toContain(semNota.cclasstrib);
      expect(new Set(csts.map((c) => c.cst)).size).toBe(csts.length);
      expect(csts.map((c) => c.cst).sort()).toEqual([...new Set(classificacoes.map((c) => c.cst))].sort());
    });
  });

  describe("ipi no custo", () => {
    const custos = async (idproduto: number) => {
      const gravada = await linha(idproduto);
      return Object.fromEntries(
        [
          "ipi",
          "valorcustocaixa",
          "valorcustounitario",
          "custorealcaixa",
          "custorealunitario",
          "margemvenda1",
        ].map((coluna) => [coluna, gravada[coluna] === null ? null : Number(gravada[coluna])]),
      );
    };

    it("A7: criar com ipi grava custos e margens, inclusive a partir do custo real", async () => {
      const doCustoDeTabela = await criar({
        valorcustocaixa: 100,
        quantidadecaixa: 10,
        ipi: 10,
        valorvenda1: 22,
      });
      const doCustoReal = await criar({ custorealcaixa: 110, quantidadecaixa: 10, ipi: 10 });

      expect(await custos(doCustoDeTabela.idproduto)).toEqual({
        ipi: 10,
        valorcustocaixa: 100,
        valorcustounitario: 10,
        custorealcaixa: 110,
        custorealunitario: 11,
        margemvenda1: 100,
      });
      expect(await custos(doCustoReal.idproduto)).toMatchObject({
        valorcustocaixa: 100,
        valorcustounitario: 10,
        custorealcaixa: 110,
        custorealunitario: 11,
      });
    });

    it("A7: editar o ipi do item atualiza custo, margem e o composto acima", async () => {
      const item = await criar({ valorcustocaixa: 100, valorvenda1: 220 });
      const kit = await criar({ valorcustocaixa: 200, valorvenda1: 440 });
      const composicao = await pg.query<{ idprodutocomposto: number }>(
        `INSERT INTO produto_composto (idprodutomaster, idprodutodetail, quantidade)
         VALUES ($1, $2, 2) RETURNING idprodutocomposto`,
        [kit.idproduto, item.idproduto],
      );
      idsComposicao.push(composicao.rows[0].idprodutocomposto);

      const comIpi = await produtos.editarProduto(item.idproduto, { ipi: 10 });

      expect(comIpi.recalculoCompostos).toEqual([
        expect.objectContaining({ idproduto: kit.idproduto, status: "atualizar" }),
      ]);
      expect(await custos(item.idproduto)).toMatchObject({
        ipi: 10,
        valorcustocaixa: 100,
        custorealcaixa: 110,
        custorealunitario: 110,
        margemvenda1: 100,
      });
      expect(await custos(kit.idproduto)).toMatchObject({
        valorcustocaixa: 220,
        custorealunitario: 220,
        margemvenda1: 100,
      });

      await produtos.editarProduto(item.idproduto, { ipi: null as unknown as number });

      expect(await custos(item.idproduto)).toMatchObject({
        ipi: null,
        custorealunitario: 100,
        margemvenda1: 120,
      });
      expect(await custos(kit.idproduto)).toMatchObject({
        valorcustocaixa: 200,
        custorealunitario: 200,
        margemvenda1: 120,
      });
    });
  });
});
