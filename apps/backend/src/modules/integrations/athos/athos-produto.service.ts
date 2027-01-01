import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { Pool, PoolClient } from "pg";
import { CreateProdutoDto } from "./dto/create-produto.dto";
import { UpdateProdutoDto } from "./dto/update-produto.dto";
import { AthosDefaultsService } from "./athos-defaults.service";
import { FISCAL_FIELDS } from "./athos-defaults.util";
import { validarFkExiste } from "./athos-fk.util";
import {
  CAMPOS_FISCAIS_NOVOS,
  COLUNAS_CONJUNTO,
  escolherConjunto,
  lerPadraoIbsCbs,
  OrigemPadraoFiscal,
  padroesFiscais,
  problemaReducao,
} from "./athos-produto-fiscal.util";
import { problemaIbsCbs } from "./athos-produto-fiscal.db";
import {
  arredondar,
  DadosCustoDto,
  derivarCustosCriacao,
  derivarCustosEdicao,
  LinhaAtual,
  Numerico,
} from "./athos-produto-custo.util";
import { custoUnitarioItem, EntradaPlano, PlanoRecalculo } from "./athos-composto-custo.util";
import {
  caixaDoCompostoParaNovaQuantidade,
  carregarComposicao,
  gravarRecalculo,
  planejarNoBanco,
  registrarEscritas,
} from "./athos-composto-custo.db";
import { comTravaDeCustos } from "./athos-composto-trava";

/**
 * Campos que mudam custo ou margem. Enviar qualquer um (null conta) faz a edicao passar pela
 * trava de custos. O tipo faz o compilador recusar uma chave de DadosCustoDto ausente daqui.
 */
const CHAVES_DE_CUSTO: Record<keyof DadosCustoDto, true> = {
  valorvenda1: true,
  valorvenda2: true,
  valorvenda3: true,
  valorvenda4: true,
  valorvenda5: true,
  valorvenda6: true,
  valorcustocaixa: true,
  quantidadecaixa: true,
  valorcustounitario: true,
  custorealcaixa: true,
  custorealunitario: true,
  margemvenda1: true,
  ipi: true,
};

function mudaCustoOuMargem(dados: DadosCustoDto): boolean {
  return (Object.keys(CHAVES_DE_CUSTO) as (keyof DadosCustoDto)[]).some(
    (chave) => dados[chave] !== undefined,
  );
}

/** Campos conferidos pelas regras de IBS/CBS: enviar qualquer um (null conta) trava a edicao. */
const CAMPOS_REGRA_IBSCBS = [
  "cstibscbs",
  "cclasstribibscbs",
  "utilizareducaoibscbs",
  "porcreducaoibs",
  "porcreducaocbs",
] as const;

type LinhaIbsCbs = {
  cstibscbs?: string | null;
  cclasstribibscbs?: string | null;
  utilizareducaoibscbs?: boolean | null;
  porcreducaoibs?: number | null;
  porcreducaocbs?: number | null;
};

/** Compara custos unitarios como a coluna numeric(9,3) os guardaria. */
function custoDeColuna(valor: Numerico): number | null {
  return valor === null || valor === undefined ? null : arredondar(Number(valor), 3);
}

@Injectable()
export class AthosProdutoService {
  private readonly logger = new Logger(AthosProdutoService.name);
  private _pool: Pool | null = null;

  constructor(private readonly defaultsService: AthosDefaultsService) {}

  private getPool(): Pool {
    if (!this._pool) {
      const cfg = this.getDbConfig();
      this._pool = new Pool({ ...cfg, max: 5, idleTimeoutMillis: 30000, connectionTimeoutMillis: 5000 });
      this._pool.on("error", (err: Error) => this.logger.error(`Athos pool error: ${err.message}`));
    }
    return this._pool;
  }

  private getDbConfig() {
    const host = process.env.ATHOS_PG_HOST;
    const database = process.env.ATHOS_PG_DB;
    const user = process.env.ATHOS_PG_USER;
    const password = process.env.ATHOS_PG_PASS;
    const port = Number(process.env.ATHOS_PG_PORT ?? "5432");

    if (!host || !database || !user || !password) {
      throw new InternalServerErrorException(
        "Configuracao Athos ausente. Defina ATHOS_PG_HOST, ATHOS_PG_DB, ATHOS_PG_USER e ATHOS_PG_PASS.",
      );
    }

    return { host, database, user, password, port };
  }

  private getSistemaUsuarioId(): number {
    const raw = process.env.ATHOS_SISTEMA_USUARIO_ID;
    const id = Number(raw);
    if (!raw || !Number.isInteger(id) || id <= 0) {
      throw new InternalServerErrorException(
        "ATHOS_SISTEMA_USUARIO_ID ausente ou invalido. Defina um inteiro positivo.",
      );
    }
    return id;
  }

  /**
   * O Athos recusa descricao repetida, mas o banco nao tem indice unico.
   * Comparacao exata como no Athos, incluindo produtos inativos.
   */
  private async validarDescricaoUnica(
    client: PoolClient,
    descricao: string,
    idprodutoIgnorado?: number,
  ): Promise<void> {
    const ignorar = idprodutoIgnorado !== undefined;
    const result = await client.query<{ idproduto: number }>(
      `SELECT idproduto FROM produto WHERE descricaoproduto = $1${ignorar ? " AND idproduto <> $2" : ""} LIMIT 1`,
      ignorar ? [descricao, idprodutoIgnorado] : [descricao],
    );
    if (result.rows.length > 0) {
      throw new ConflictException(
        `Ja existe um produto com esta descricao (idproduto ${result.rows[0].idproduto})`,
      );
    }
  }

  /**
   * padroesAplicados traz os campos preenchidos por padrao (operacionais, custo minimo e
   * fiscais), sem os custos e margens derivados do custo informado.
   */
  async criarProduto(dto: CreateProdutoDto): Promise<{
    idproduto: number;
    padroesAplicados: Record<string, unknown>;
    origemPadraoFiscal: OrigemPadraoFiscal;
    avisos: string[];
  }> {
    const sistemaUsuarioId = this.getSistemaUsuarioId();
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      // Pre-validacao FK: departamento, grupo, marca (apenas para IDs informados)
      if (dto.iddepartamento !== undefined) {
        await validarFkExiste(client, "produto_departamento", "iddepartamento", dto.iddepartamento, "Departamento");
      }
      if (dto.idgrupo !== undefined) {
        await validarFkExiste(client, "produto_grupo", "idgrupo", dto.idgrupo, "Grupo");
      }
      if (dto.idmarca !== undefined) {
        await validarFkExiste(client, "produto_marca", "idmarca", dto.idmarca, "Marca");
      }

      await this.validarDescricaoUnica(client, dto.descricaoproduto);

      // === Aplicar defaults (D-03..D-13, OBSV-01) ===
      // Moda dos campos avulsos e contagem dos conjuntos fiscais (falha de leitura = 500)
      const fiscalDefaults = await this.defaultsService.getDefaults();

      // Defaults operacionais fixos (D-03..D-07) — mapa proprio da Fase 38 (D-10)
      const OPERATIONAL_DEFAULTS: Partial<CreateProdutoDto> = {
        statusproduto: true,
        vendeproduto: true,
        controlaestoque: true,
        baixarestoque: true,
        estoqueloja: "10",
      };

      // Defaults de custo/caixa — Athos exige esses campos preenchidos.
      // Com algum custo informado, os demais custos e as margens sao derivados dele.
      // Os valores minimos (0.01) valem apenas quando nenhum custo e informado.
      const custosDerivados = derivarCustosCriacao(dto);
      const COST_DEFAULTS: Partial<CreateProdutoDto> = custosDerivados
        ? { quantidadecaixa: 1 }
        : {
            valorcustocaixa: 0.01,
            quantidadecaixa: 1,
            valorcustounitario: 0.01,
            custorealcaixa: 0.01,
            custorealunitario: 0.01,
          };

      // Merge: operador prevalece sempre (D-01/D-02) — undefined OU null dispara default
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const merged: any = { ...dto };
      const appliedDefaults: Record<string, unknown> = {};

      // Aplicar defaults operacionais
      for (const [field, defaultVal] of Object.entries(OPERATIONAL_DEFAULTS)) {
        if (merged[field] == null) {
          merged[field] = defaultVal;
          appliedDefaults[field] = defaultVal;
        }
      }

      // Aplicar defaults de custo/caixa (mesma regra: undefined OU null dispara default)
      for (const [field, defaultVal] of Object.entries(COST_DEFAULTS)) {
        if (merged[field] == null) {
          merged[field] = defaultVal;
          appliedDefaults[field] = defaultVal;
        }
      }

      // Aplicar defaults fiscais — usando FISCAL_FIELDS como fonte unica (D-10)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const fiscalDefaultsMap = fiscalDefaults as any;
      for (const field of FISCAL_FIELDS) {
        const defaultVal = fiscalDefaultsMap[field];
        if (defaultVal !== undefined && merged[field] == null) {
          merged[field] = defaultVal;
          appliedDefaults[field] = defaultVal;
        }
      }

      // Conjunto fiscal escolhido inteiro: o NCM que conta e o enviado, nao o da moda
      const conjunto = escolherConjunto(
        dto,
        dto.ncm,
        fiscalDefaults.gruposFiscais ?? [],
      );
      for (const [field, valor] of Object.entries(conjunto.valores)) {
        if (merged[field] == null) {
          merged[field] = valor;
          appliedDefaults[field] = valor;
        }
      }

      const avisos: string[] = [];
      if (appliedDefaults.ncm !== undefined) {
        avisos.push("NCM nao informado: foi presumido o NCM mais comum da loja, confira.");
      }
      if (conjunto.origem === "geral") {
        avisos.push(
          "Padrao fiscal geral aplicado (sem substituicao tributaria): confira a tributacao do produto.",
        );
      }
      if (conjunto.semReferencia && COLUNAS_CONJUNTO.some((coluna) => merged[coluna] == null)) {
        avisos.push(
          "Nenhum produto ativo tem os valores fiscais enviados: o restante do conjunto fiscal ficou vazio.",
        );
      }

      const demais = padroesFiscais(merged);
      for (const [field, valor] of Object.entries(demais.valores)) {
        if (merged[field] == null) {
          merged[field] = valor;
          appliedDefaults[field] = valor;
        }
      }
      if (demais.semCfopInterestadual) {
        avisos.push("CFOP interestadual ficou vazio: a venda nao usa o CFOP 5102.");
      }

      await this.completarIbsCbs(client, dto, merged, appliedDefaults, avisos);

      // Allowlist ampliada com os campos de default (T-38-01: sem interpolacao de input)
      const optionalFields: (keyof CreateProdutoDto)[] = [
        "descricaocurta",
        "codigobarra1",
        "codigobarra2",
        "referencia",
        "ncm",
        "informacaoadicional",
        "observacao",
        "idunidade",
        "iddepartamento",
        "idgrupo",
        "idmarca",
        "idfornecedor",
        "iddeposito",
        "idunidadetrib",
        "valorvenda1",
        "margemvenda1",
        "valorvenda2",
        "valorvenda3",
        "valorvenda4",
        "valorvenda5",
        "valorvenda6",
        "valorvendapromocao",
        "valorvendaatacado1",
        "valorcustounitario",
        "valorcustocaixa",
        "quantidadecaixa",
        "custorealcaixa",
        "custorealunitario",
        "descontomaximo",
        "tipoproduto",
        "controlaestoque",
        // Novos campos de default operacional (D-03..D-07)
        "statusproduto",
        "vendeproduto",
        "baixarestoque",
        "estoqueloja",
        "estoquedeposito",
        "estoqueminimo",
        // Novos campos fiscais (D-08/D-10 — FISCAL_FIELDS)
        "icms",
        "icmsnfe",
        "tributacao",
        "tributacaonfe",
        "codigocsosn",
        "codigocsosnnfe",
        "origem",
        "origemnfe",
        "tipoitem",
        "piscst",
        "cofinscst",
        "idcfopsaida",
        "cfopsat",
        ...CAMPOS_FISCAIS_NOVOS,
      ];

      // Iterar sobre merged (nao dto) para incluir valores de default aplicados.
      // O Map garante uma unica atribuicao por coluna.
      const valores = new Map<string, unknown>();
      for (const field of optionalFields) {
        // null ou ausente fica fora do INSERT: vale o padrao da coluna
        if (merged[field] !== undefined && merged[field] !== null) {
          valores.set(field, merged[field]);
        }
      }
      // Chaves fixas no util: margemvenda2..6 e margemliquidavendaN nunca vem do chamador
      for (const [coluna, valor] of Object.entries(custosDerivados ?? {})) {
        valores.set(coluna, valor);
      }

      // Construir INSERT dinamicamente com o objeto merged (nao dto original — D-05/Task3)
      // Campos fixos: descricaoproduto ($1), datacadastro (NOW() literal), idusuariocadastro ($2), idusuarioalteracao ($2)
      const columns: string[] = ["descricaoproduto", "datacadastro", "idusuariocadastro", "idusuarioalteracao"];
      const valuePlaceholders: string[] = ["$1", "NOW()", "$2", "$2"];
      const params: unknown[] = [dto.descricaoproduto, sistemaUsuarioId];
      let paramIndex = 3;
      for (const [coluna, valor] of valores) {
        columns.push(coluna);
        valuePlaceholders.push(`$${paramIndex++}`);
        params.push(valor);
      }

      const sql = `INSERT INTO produto (${columns.join(", ")}) VALUES (${valuePlaceholders.join(", ")}) RETURNING idproduto`;
      const result = await client.query<{ idproduto: number }>(sql, params);
      const idproduto = result.rows[0].idproduto;

      this.logger.log(
        `criarProduto descricao="${dto.descricaoproduto}" idproduto=${idproduto} idusuario=${sistemaUsuarioId}`,
      );

      // Log D-12 (OBSV-01): registrar campo->valor de cada default aplicado nesta criacao
      const appliedStr =
        Object.keys(appliedDefaults).length > 0
          ? Object.entries(appliedDefaults)
              .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
              .join(", ")
          : "nenhum default necessario";
      this.logger.log(`criarProduto idproduto=${idproduto} defaults aplicados: ${appliedStr}`);

      if (custosDerivados && Object.keys(custosDerivados).length > 0) {
        const derivadosStr = Object.entries(custosDerivados)
          .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
          .join(", ");
        this.logger.log(`criarProduto idproduto=${idproduto} custos derivados: ${derivadosStr}`);
      }

      return {
        idproduto,
        padroesAplicados: appliedDefaults,
        origemPadraoFiscal: conjunto.origem,
        avisos,
      };
    } catch (err) {
      this.logger.error(`Erro ao criar produto: ${err}`);
      if (
        err instanceof BadRequestException ||
        err instanceof ConflictException ||
        err instanceof UnprocessableEntityException ||
        err instanceof NotFoundException
      ) {
        throw err;
      }
      // FK violation: distinguir FK de usuário do sistema vs FK de input do operador
      if ((err as any).code === "23503") {
        const constraint = (err as any).constraint as string | undefined;
        if (
          constraint === "fk_produto_relations_funciona" ||
          constraint === "fk_produto_funcionar_funciona"
        ) {
          throw new InternalServerErrorException(
            "ATHOS_SISTEMA_USUARIO_ID invalido — usuario nao encontrado em funcionario_usuario",
          );
        }
        // FK de input do operador (idfornecedor, idunidade, etc.) ou constraint ausente -> 422
        throw new UnprocessableEntityException(
          `FK invalida: campo ${constraint ?? "desconhecido"} nao encontrado`,
        );
      }
      throw new InternalServerErrorException("Erro ao criar produto no Athos");
    } finally {
      client.release();
    }
  }

  /**
   * IBS/CBS na criacao. Sem CST nem classificacao enviados, vale o padrao do ambiente, que nunca
   * derruba a criacao: com qualquer problema ele e ignorado por inteiro. Enviado um dos codigos,
   * nada vem do ambiente e o par e conferido. Altera merged, appliedDefaults e avisos.
   */
  private async completarIbsCbs(
    client: PoolClient,
    dto: CreateProdutoDto,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    merged: any,
    appliedDefaults: Record<string, unknown>,
    avisos: string[],
  ): Promise<void> {
    if (dto.cstibscbs == null && dto.cclasstribibscbs == null) {
      await this.aplicarPadraoIbsCbs(client, merged, appliedDefaults, avisos);
    } else {
      const problema = await problemaIbsCbs(client, merged.cstibscbs, merged.cclasstribibscbs);
      if (problema) throw new UnprocessableEntityException(problema);
      if (dto.ibsaliquota == null || dto.cbsaliquota == null) {
        avisos.push("IBS/CBS: as aliquotas nao enviadas ficaram 0.");
      }
    }

    const reducao = problemaReducao(
      merged.utilizareducaoibscbs,
      merged.porcreducaoibs,
      merged.porcreducaocbs,
    );
    if (reducao) throw new UnprocessableEntityException(reducao);
  }

  private async aplicarPadraoIbsCbs(
    client: PoolClient,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    merged: any,
    appliedDefaults: Record<string, unknown>,
    avisos: string[],
  ): Promise<void> {
    const padrao = lerPadraoIbsCbs(process.env);
    if (padrao.estado === "ausente") {
      avisos.push("IBS/CBS sem configuracao: CST, classificacao e aliquotas nao foram preenchidos.");
      return;
    }

    let problema: string | null;
    if (padrao.estado !== "ok") {
      problema =
        padrao.estado === "parcial"
          ? "faltam variaveis (sao as quatro ou nenhuma)"
          : "formato de codigo ou aliquota invalido";
    } else {
      try {
        problema = await problemaIbsCbs(
          client,
          padrao.valores.cstibscbs,
          padrao.valores.cclasstribibscbs,
        );
      } catch (err) {
        this.logger.warn(`Erro ao conferir a configuracao de IBS/CBS: ${err}`);
        problema = "nao foi possivel conferir os codigos no Athos";
      }
    }

    if (padrao.estado !== "ok" || problema) {
      const aviso = `Configuracao padrao de IBS/CBS ignorada: ${problema}.`;
      avisos.push(aviso);
      this.logger.warn(aviso);
      return;
    }
    for (const [field, valor] of Object.entries(padrao.valores)) {
      if (merged[field] == null) {
        merged[field] = valor;
        appliedDefaults[field] = valor;
      }
    }
  }

  /**
   * Regras de IBS/CBS na edicao, sobre o valor final (enviado, senao o gravado), e so para o que
   * a edicao envolve: valores gravados incoerentes nao bloqueiam a edicao de outros campos.
   */
  private async validarIbsCbsEdicao(
    client: PoolClient,
    dto: UpdateProdutoDto,
    atual: LinhaIbsCbs,
  ): Promise<void> {
    const final = <C extends keyof LinhaIbsCbs>(campo: C) =>
      dto[campo] !== undefined ? dto[campo] : atual[campo];

    if (dto.cstibscbs !== undefined || dto.cclasstribibscbs !== undefined) {
      const problema = await problemaIbsCbs(client, final("cstibscbs"), final("cclasstribibscbs"));
      if (problema) throw new UnprocessableEntityException(problema);
    }
    if (
      dto.utilizareducaoibscbs !== undefined ||
      dto.porcreducaoibs !== undefined ||
      dto.porcreducaocbs !== undefined
    ) {
      const problema = problemaReducao(
        final("utilizareducaoibscbs"),
        final("porcreducaoibs"),
        final("porcreducaocbs"),
      );
      if (problema) throw new UnprocessableEntityException(problema);
    }
  }

  /** recalculoCompostos so vem quando a edicao muda o custo unitario do produto. */
  async editarProduto(
    idproduto: number,
    dto: UpdateProdutoDto,
  ): Promise<{ idproduto: number; recalculoCompostos?: EntradaPlano[] }> {
    const sistemaUsuarioId = this.getSistemaUsuarioId();
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      // Custo, margem ou regra de IBS/CBS: le, confere e grava na transacao, um de cada vez
      const travar =
        mudaCustoOuMargem(dto) || CAMPOS_REGRA_IBSCBS.some((campo) => dto[campo] !== undefined);
      const gravar = () => this.gravarEdicao(client, idproduto, dto, sistemaUsuarioId, travar);
      const { nadaAlterado, derivados, plano } = travar
        ? await comTravaDeCustos(client, this.logger, gravar)
        : await gravar();

      if (nadaAlterado) {
        // Apenas idusuarioalteracao — nada a atualizar alem da alteracao registrada
        this.logger.log(
          `editarProduto idproduto=${idproduto} campos=[] idusuario=${sistemaUsuarioId} (nenhum campo alterado)`,
        );
      }
      this.logger.log(
        `editarProduto idproduto=${idproduto} campos=[${Object.keys(dto).join(",")}] ` +
          `derivados=[${derivados.join(",")}] idusuario=${sistemaUsuarioId}`,
      );
      if (!plano) return { idproduto };

      registrarEscritas(this.logger, `editarProduto origem=${idproduto}`, plano);
      return { idproduto, recalculoCompostos: plano.entradas };
    } catch (err) {
      this.logger.error(`Erro ao editar produto: ${err}`);
      if (
        err instanceof BadRequestException ||
        err instanceof ConflictException ||
        err instanceof UnprocessableEntityException ||
        err instanceof NotFoundException ||
        err instanceof ServiceUnavailableException
      ) {
        throw err;
      }
      if ((err as any).code === "23503") {
        const constraint = (err as any).constraint as string | undefined;
        if (
          constraint === "fk_produto_relations_funciona" ||
          constraint === "fk_produto_funcionar_funciona"
        ) {
          throw new InternalServerErrorException(
            "ATHOS_SISTEMA_USUARIO_ID invalido — usuario nao encontrado em funcionario_usuario",
          );
        }
        throw new UnprocessableEntityException(
          `FK invalida: campo ${constraint ?? "desconhecido"} nao encontrado`,
        );
      }
      throw new InternalServerErrorException("Erro ao editar produto no Athos");
    } finally {
      client.release();
    }
  }

  /**
   * Corpo da edicao. Com travar, roda dentro de comTravaDeCustos: o produto e lido ja travado, o
   * recalculo e planejado (travando as linhas usadas) e so entao vem o primeiro UPDATE, que
   * segura conf_inicial ate o COMMIT. Nao registra sucesso: a tentativa ainda pode ser desfeita.
   */
  private async gravarEdicao(
    client: PoolClient,
    idproduto: number,
    dto: UpdateProdutoDto,
    sistemaUsuarioId: number,
    travar: boolean,
  ): Promise<{ nadaAlterado: boolean; derivados: string[]; plano: PlanoRecalculo | null }> {
    // Verificar que o produto existe e ler os valores atuais de custo e preco
    const exists = await client.query<
      LinhaAtual & LinhaIbsCbs & { descricaoproduto?: string | null }
    >(
      "SELECT descricaoproduto, valorcustocaixa, quantidadecaixa, valorcustounitario, " +
        "custorealcaixa, custorealunitario, imposto, ipi, frete, outroimposto, valorst, " +
        "cstibscbs, cclasstribibscbs, utilizareducaoibscbs, porcreducaoibs, porcreducaocbs, " +
        "valorvenda1, valorvenda2, valorvenda3, valorvenda4, valorvenda5, valorvenda6 " +
        "FROM produto WHERE idproduto = $1 LIMIT 1" +
        (travar ? " FOR UPDATE NOWAIT" : ""),
      [idproduto],
    );
    if (exists.rows.length === 0) {
      throw new NotFoundException(`Produto ${idproduto} nao encontrado`);
    }
    const atual = exists.rows[0];

    // Pre-validacao FK: departamento, grupo, marca (apenas para IDs informados)
    if (dto.iddepartamento !== undefined) {
      await validarFkExiste(client, "produto_departamento", "iddepartamento", dto.iddepartamento, "Departamento");
    }
    if (dto.idgrupo !== undefined) {
      await validarFkExiste(client, "produto_grupo", "idgrupo", dto.idgrupo, "Grupo");
    }
    if (dto.idmarca !== undefined) {
      await validarFkExiste(client, "produto_marca", "idmarca", dto.idmarca, "Marca");
    }

    // So ao renomear: produtos que ja compartilham descricao continuam editaveis
    if (dto.descricaoproduto != null && dto.descricaoproduto !== atual.descricaoproduto) {
      await this.validarDescricaoUnica(client, dto.descricaoproduto, idproduto);
    }

    await this.validarIbsCbsEdicao(client, dto, atual);

    // Construir UPDATE dinamicamente
    // O Map garante uma unica atribuicao por coluna (o PostgreSQL rejeita a repetida)
    const valores = new Map<string, unknown>();
    const setClauses: string[] = [];
    const params: unknown[] = [];
    let paramIndex = 1;

    // idusuarioalteracao SEMPRE incluido (Pitfall 2)
    setClauses.push(`idusuarioalteracao = $${paramIndex++}`);
    params.push(sistemaUsuarioId);

    // Allowlist explícita — evita identifier injection mesmo que o ValidationPipe seja contornado
    // Inclui campos da Fase 38: baixarestoque, estoqueloja e todos os 12 campos fiscais.
    // statusproduto/vendeproduto ficam de fora: o endpoint dedicado alterarStatusProduto os gerencia.
    const ALLOWED_UPDATE_FIELDS = new Set([
      "descricaoproduto", "descricaocurta", "codigobarra1", "codigobarra2", "referencia",
      "ncm", "informacaoadicional", "observacao", "idunidade", "iddepartamento", "idgrupo",
      "idmarca", "idfornecedor", "iddeposito", "idunidadetrib", "valorvenda1", "margemvenda1",
      "valorvenda2", "valorvenda3", "valorvenda4",
      "valorvenda5", "valorvenda6", "valorvendapromocao", "valorvendaatacado1",
      "valorcustounitario", "valorcustocaixa", "quantidadecaixa",
      "custorealcaixa", "custorealunitario", "descontomaximo", "tipoproduto", "controlaestoque",
      // Campos operacionais da Fase 38 (sem endpoint dedicado)
      "baixarestoque", "estoqueloja",
      // Campos liberados na quick task 260822-hg9 (segunda camada de estoque + fiscal)
      "estoquedeposito", "estoqueminimo", "cfopsat",
      // Campos fiscais da Fase 38 (D-08/D-10 — FISCAL_FIELDS)
      "icms", "icmsnfe", "tributacao", "tributacaonfe",
      "codigocsosn", "codigocsosnnfe", "origem", "origemnfe",
      "tipoitem", "piscst", "cofinscst", "idcfopsaida",
      // 261231-iuu: sem padrao nem espelho na edicao, grava so o que foi enviado
      ...CAMPOS_FISCAIS_NOVOS,
    ]);
    for (const [key, value] of Object.entries(dto)) {
      if (value !== undefined && ALLOWED_UPDATE_FIELDS.has(key)) {
        valores.set(key, value);
      }
    }
    // So a quantidade por caixa mudou: em composto consistente o custo da caixa acompanha
    const caixaDoComposto = await caixaDoCompostoParaNovaQuantidade(
      client,
      idproduto,
      dto,
      atual,
      travar,
    );
    if (caixaDoComposto !== null) valores.set("valorcustocaixa", caixaDoComposto);

    // Custos e margens dependentes do preco/custo alterado (chaves fixas no util)
    const derivados = derivarCustosEdicao(
      caixaDoComposto === null ? dto : { ...dto, valorcustocaixa: caixaDoComposto },
      atual,
    );
    for (const [coluna, valor] of Object.entries(derivados)) {
      if (!valores.has(coluna)) valores.set(coluna, valor);
    }
    for (const [coluna, valor] of valores) {
      setClauses.push(`"${coluna}" = $${paramIndex++}`);
      params.push(valor);
    }

    // O Athos so recalcula os compostos pela tela dele: aqui, na mesma transacao da edicao
    const custoMudou =
      valores.has("custorealunitario") &&
      custoDeColuna(valores.get("custorealunitario") as Numerico) !==
        custoDeColuna(atual.custorealunitario);

    let plano: PlanoRecalculo | null = null;
    if (custoMudou) {
      const composicao = await carregarComposicao(client);
      const linha = { ...atual, idproduto };
      const colunasOrigem = Object.fromEntries(valores);
      plano = await planejarNoBanco(client, {
        idprodutoOrigem: idproduto,
        avaliarOrigem: false,
        composicaoAntes: composicao,
        composicaoDepois: composicao,
        custoOrigemAnterior: custoUnitarioItem(linha),
        custoOrigemNovo: custoUnitarioItem({ ...linha, ...colunasOrigem }),
        colunasOrigem,
        travar,
      });
    }

    params.push(idproduto);
    await client.query(
      `UPDATE produto SET ${setClauses.join(", ")} WHERE idproduto = $${paramIndex}`,
      params,
    );
    if (plano) await gravarRecalculo(client, plano.escritas);

    return { nadaAlterado: setClauses.length === 1, derivados: Object.keys(derivados), plano };
  }

  async alterarStatusProduto(
    idproduto: number,
    ativo: boolean,
  ): Promise<{ idproduto: number; ativo: boolean }> {
    const sistemaUsuarioId = this.getSistemaUsuarioId();
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const exists = await client.query(
        "SELECT 1 FROM produto WHERE idproduto = $1 LIMIT 1",
        [idproduto],
      );
      if (exists.rows.length === 0) {
        throw new NotFoundException(`Produto ${idproduto} nao encontrado`);
      }

      await client.query(
        "UPDATE produto SET statusproduto = $1, vendeproduto = $1, idusuarioalteracao = $2 WHERE idproduto = $3",
        [ativo, sistemaUsuarioId, idproduto],
      );

      const operacao = ativo ? "reactivate" : "deactivate";
      this.logger.log(`${operacao} idproduto=${idproduto} idusuario=${sistemaUsuarioId}`);

      return { idproduto, ativo };
    } catch (err) {
      this.logger.error(`Erro ao alterar status do produto: ${err}`);
      if (err instanceof NotFoundException) throw err;
      throw new InternalServerErrorException("Erro ao alterar status do produto no Athos");
    } finally {
      client.release();
    }
  }
}
