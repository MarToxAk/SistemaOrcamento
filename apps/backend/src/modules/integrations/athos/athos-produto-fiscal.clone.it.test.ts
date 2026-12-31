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
import { Client, Pool } from "pg";

import { AthosDefaultsService } from "./athos-defaults.service";
import { AthosProdutoService } from "./athos-produto.service";
import { CreateProdutoDto } from "./dto/create-produto.dto";

const rodar = process.env.ATHOS_IT_CLONE === "1" ? describe : describe.skip;

/** NCMs inventados: o teste exige que nenhum produto do clone os use. */
const NCM_DOMINANTE = "99887701";
const NCM_DIVIDIDO = "99887702";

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

    produtos = novoServico();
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
});
