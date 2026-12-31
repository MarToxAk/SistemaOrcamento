import {
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { Pool, PoolClient } from "pg";
import { validarFkExiste } from "./athos-fk.util";
import {
  BaseSoma,
  custoUnitarioItem,
  EntradaPlano,
  LinhaComposicao,
  LinhaProdutoComposto,
  PlanoRecalculo,
} from "./athos-composto-custo.util";
import { arredondar, derivarCustosEdicao } from "./athos-produto-custo.util";
import {
  caixaDoCompostoParaNovaQuantidade,
  carregarComposicao,
  carregarProdutos,
  gravarRecalculo,
  planejarNoBanco,
  registrarEscritas,
  travarProduto,
} from "./athos-composto-custo.db";
import { comTravaDeCustos } from "./athos-composto-trava";
import { CreateProdutoCompostoDto } from "./dto/create-produto-composto.dto";
import { UpdateProdutoCompostoDto } from "./dto/update-produto-composto.dto";
import {
  AplicarRecalculoCompostosDto,
  EscolhaRecalculoDto,
  PreviaRecalculoCompostosDto,
} from "./dto/recalculo-compostos.dto";

const CAMPOS_CUSTO = [
  "valorcustocaixa",
  "quantidadecaixa",
  "valorcustounitario",
  "custorealcaixa",
  "custorealunitario",
] as const;

/** custoNovo confirmado pode diferir do calculado no maximo por arredondamento. */
const TOLERANCIA_CONFIRMACAO = 0.0005;

/** Separa os compostos confirmados e as bases escolhidas; recusa id repetido. */
function separarEscolhas(escolhas: EscolhaRecalculoDto[] = []) {
  const confirmados = new Set(escolhas.map((e) => e.idproduto));
  if (confirmados.size !== escolhas.length) {
    throw new UnprocessableEntityException("idproduto repetido nas confirmacoes");
  }
  const bases = new Map<number, BaseSoma>();
  for (const { idproduto, base } of escolhas) {
    if (base != null) bases.set(idproduto, base);
  }
  return { confirmados, bases };
}

export interface RecalculoCompostos {
  idproduto: number;
  recalculoCompostos: EntradaPlano[];
}

interface ComposicaoItem {
  idprodutocomposto: number;
  idprodutodetail: number;
  descricaoproduto: string | null; // null para linhas orfas (detail deletado do produto)
  statusproduto: boolean | null; // null para linhas orfas; false = inativo (D-04: nao filtrado)
  quantidade: string; // pg retorna DOMAIN/NUMERIC como string; INTEGER como number — retornamos o que o pg retorna
}

@Injectable()
export class AthosProdutoCompostoService {
  private readonly logger = new Logger(AthosProdutoCompostoService.name);
  private _pool: Pool | null = null;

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

  /**
   * Mapeia erros do driver pg para exceções HTTP adequadas.
   * Re-lança HttpException já lançadas pelos guardas de aplicação sem alterar.
   * Sempre lança — nunca retorna.
   *
   * Codes mapeados (camada defensiva — spikes provaram que UNIQUE/CHECK nao existem):
   *   42501 -> 500 acionável (GRANT de escrita ausente em produto_composto/sequence)
   *   22003 -> 422 (overflow numeric(9,3) — caminho real de quantidade fora de domínio)
   *   23503 -> 422 (FK violation)
   *   23505 -> 409 (unique violation — defensivo)
   *   23514 -> 422 (check violation — defensivo)
   *   default -> 500 genérico
   */
  private mapPgWriteError(err: unknown): never {
    // Re-lançar exceções HTTP já lançadas pelos guardas (preserva 404/409/422)
    if (err instanceof HttpException) {
      throw err;
    }

    this.logger.error(`Erro pg em produto_composto: ${err}`);

    const code = (err as { code?: string }).code;
    switch (code) {
      case "42501":
        throw new InternalServerErrorException(
          "Permissao de escrita ausente em produto_composto ou na sequence associada. " +
          "Solicite ao DBA o GRANT: " +
          "GRANT INSERT, UPDATE, DELETE ON TABLE produto_composto TO <usuario>; " +
          "GRANT USAGE, SELECT ON SEQUENCE produto_composto_idprodutocomposto_seq TO <usuario>;",
        );
      case "22003":
        throw new UnprocessableEntityException(
          "Valor de quantidade fora do dominio numeric(9,3). " +
          "Use um valor entre 0.001 e 999999.999 com no maximo 3 casas decimais.",
        );
      case "23503":
        throw new UnprocessableEntityException("FK invalida em produto_composto");
      case "23505":
        throw new ConflictException("Par (idprodutomaster, idprodutodetail) ja existe em produto_composto");
      case "23514":
        throw new UnprocessableEntityException("Violacao de CHECK constraint em produto_composto");
      default:
        throw new InternalServerErrorException(
          "Erro interno ao operar em produto_composto no Athos",
        );
    }
  }

  /**
   * Planeja o recalculo do master e de tudo acima dele apos uma mudanca de composicao, dentro
   * da transacao do chamador. Quem grava e o chamador, com plano.escritas.
   */
  private async planejarAposComposicao(
    client: PoolClient,
    idprodutomaster: number,
    composicaoAntes: LinhaComposicao[],
  ): Promise<PlanoRecalculo> {
    return planejarNoBanco(client, {
      idprodutoOrigem: idprodutomaster,
      avaliarOrigem: true,
      composicaoAntes,
      composicaoDepois: await carregarComposicao(client),
      travar: true,
    });
  }

  async listarPorMaster(idprodutomaster: number): Promise<ComposicaoItem[]> {
    const client: PoolClient = await this.getPool().connect();
    try {
      // Passo 1: verificar existencia do produto master (D-03 — 404 se ausente)
      // idprodutomaster NUNCA interpolado na string SQL: usa $1 parametrizado (T-39-03-01)
      const masterCheck = await client.query(
        `SELECT 1 FROM produto WHERE idproduto = $1 LIMIT 1`,
        [idprodutomaster],
      );
      if (masterCheck.rows.length === 0) {
        throw new NotFoundException(`Produto ${idprodutomaster} nao encontrado no Athos`);
      }

      // Passo 2: buscar lista plana de componentes enriquecida (D-02)
      // LEFT JOIN (nao INNER) para expor linhas orfas com descricaoproduto/statusproduto null
      // e incluir todos os detail inativos sem filtro (D-04)
      const result = await client.query<ComposicaoItem>(
        `SELECT
           pc.idprodutocomposto,
           pc.idprodutodetail,
           p.descricaoproduto,
           p.statusproduto,
           pc.quantidade
         FROM produto_composto pc
         LEFT JOIN produto p ON p.idproduto = pc.idprodutodetail
         WHERE pc.idprodutomaster = $1
         ORDER BY pc.idprodutocomposto`,
        [idprodutomaster],
      );

      this.logger.log(
        `listarPorMaster idprodutomaster=${idprodutomaster} count=${result.rows.length}`,
      );

      return result.rows;
    } catch (err) {
      if (err instanceof NotFoundException) throw err;
      this.logger.error(`Erro ao listar composicao: ${err}`);
      throw new InternalServerErrorException("Erro ao listar composicao do produto no Athos");
    } finally {
      client.release();
    }
  }

  /**
   * Adiciona um componente (detail) ao kit (master) em produto_composto.
   *
   * Sequência, dentro de comTravaDeCustos (uma transacao por tentativa):
   *   1. Auto-referência: master == detail -> 422 (antes de tocar o banco)
   *   2. Travar o produto master
   *   3. validarFkExiste master em produto -> 422
   *   4. validarFkExiste detail em produto -> 422
   *   5. detail inativo (statusproduto=false) -> 422
   *   6. par (master,detail) já existente -> 409 (SELECT antes do INSERT — ÚNICA proteção, spike b)
   *   7. Contar componentes do master (ehPrimeiro = count == 0)
   *   8. INSERT INTO produto_composto (idprodutomaster, idprodutodetail, quantidade)
   *      VALUES ($1,$2,$3) RETURNING idprodutocomposto
   *   9. Planejar o recalculo do master e dos compostos acima (trava as linhas usadas)
   *  10. Se ehPrimeiro: UPDATE produto SET usaprodutocomposto = true WHERE idproduto = $1
   *  11. Gravar o recalculo; retornar { idprodutocomposto, recalculoCompostos }
   *
   * O primeiro UPDATE em produto segura conf_inicial ate o COMMIT, por isso vem depois de todas
   * as travas. Em qualquer erro: ROLLBACK (no helper) + mapPgWriteError (sempre lança).
   */
  async adicionarComponente(
    idprodutomaster: number,
    dto: CreateProdutoCompostoDto,
  ): Promise<{ idprodutocomposto: number; recalculoCompostos: EntradaPlano[] }> {
    // 1. Guarda de auto-referência — sem tocar o banco
    if (idprodutomaster === dto.idprodutodetail) {
      throw new UnprocessableEntityException(
        "Um produto nao pode ser componente de si mesmo (idprodutomaster === idprodutodetail)",
      );
    }

    const client: PoolClient = await this.getPool().connect();
    try {
      const gravar = async () => {
        await travarProduto(client, idprodutomaster);

        // Validar existência do master em produto
        await validarFkExiste(client, "produto", "idproduto", idprodutomaster, "Produto master");

        // Validar existência do detail em produto (sem FK no banco — spike b)
        await validarFkExiste(client, "produto", "idproduto", dto.idprodutodetail, "Produto detail");

        // Verificar se detail está ativo
        const detalheStatus = await client.query<{ statusproduto: boolean }>(
          `SELECT statusproduto FROM produto WHERE idproduto = $1`,
          [dto.idprodutodetail],
        );
        if (detalheStatus.rows[0]?.statusproduto === false) {
          throw new UnprocessableEntityException(
            `Produto detail ${dto.idprodutodetail} esta inativo (statusproduto=false) e nao pode compor um kit`,
          );
        }

        // Pre-checagem de duplicata (NUNCA remover — nao ha UNIQUE no banco, spike b)
        const duplicata = await client.query(
          `SELECT 1 FROM produto_composto WHERE idprodutomaster = $1 AND idprodutodetail = $2 LIMIT 1`,
          [idprodutomaster, dto.idprodutodetail],
        );
        if (duplicata.rows.length > 0) {
          throw new ConflictException(
            `Par (idprodutomaster=${idprodutomaster}, idprodutodetail=${dto.idprodutodetail}) ja existe em produto_composto`,
          );
        }

        // Contar componentes atuais do master (para decidir flag usaprodutocomposto)
        const countResult = await client.query<{ total: number }>(
          `SELECT count(*)::int AS total FROM produto_composto WHERE idprodutomaster = $1`,
          [idprodutomaster],
        );
        const ehPrimeiro = (countResult.rows[0]?.total ?? 0) === 0;
        const composicaoAntes = await carregarComposicao(client);

        // INSERT com colunas literais fixas + parametros $1,$2,$3 (T-40-01 anti-injection)
        // PK serial via RETURNING — NUNCA MAX+1 (decisao 2026-06-29)
        const insertResult = await client.query<{ idprodutocomposto: number }>(
          `INSERT INTO produto_composto (idprodutomaster, idprodutodetail, quantidade)
           VALUES ($1, $2, $3)
           RETURNING idprodutocomposto`,
          [idprodutomaster, dto.idprodutodetail, dto.quantidade],
        );
        const idprodutocomposto = insertResult.rows[0].idprodutocomposto;

        const plano = await this.planejarAposComposicao(client, idprodutomaster, composicaoAntes);

        // Se primeiro componente, ativar flag usaprodutocomposto no master (COMP-05)
        // dentro da MESMA transacao (T-40-04 atomicidade)
        if (ehPrimeiro) {
          await client.query(
            `UPDATE produto SET usaprodutocomposto = true WHERE idproduto = $1`,
            [idprodutomaster],
          );
        }
        await gravarRecalculo(client, plano.escritas);

        return { idprodutocomposto, ehPrimeiro, plano };
      };

      const { idprodutocomposto, ehPrimeiro, plano } = await comTravaDeCustos(
        client,
        this.logger,
        gravar,
      );

      registrarEscritas(this.logger, `adicionarComponente origem=${idprodutomaster}`, plano);
      this.logger.log(
        `adicionarComponente idprodutomaster=${idprodutomaster} idprodutodetail=${dto.idprodutodetail} ` +
        `idprodutocomposto=${idprodutocomposto} ehPrimeiro=${ehPrimeiro}`,
      );

      return { idprodutocomposto, recalculoCompostos: plano.entradas };
    } catch (err) {
      this.mapPgWriteError(err); // sempre lança
      throw err; // unreachable — satisfaz TypeScript
    } finally {
      client.release();
    }
  }

  /**
   * Atualiza a quantidade de um componente existente em produto_composto.
   *
   * Fluxo, dentro de comTravaDeCustos (uma transacao por tentativa):
   *   1. Travar o produto master
   *   2. SELECT idprodutocomposto WHERE (master, detail) — 404 se par inexistente
   *   3. UPDATE produto_composto SET quantidade=$1 WHERE idprodutomaster=$2 AND idprodutodetail=$3
   *   4. Recalcular o custo do master e dos compostos acima
   *   5. Retorna { idprodutocomposto, recalculoCompostos }
   *
   * Em qualquer erro: ROLLBACK (no helper) + mapPgWriteError (incluindo 22003 -> 422).
   * Valores sempre via parâmetros $N — nunca interpolados na string SQL (T-40-06).
   */
  async atualizarQuantidade(
    idprodutomaster: number,
    idprodutodetail: number,
    dto: UpdateProdutoCompostoDto,
  ): Promise<{ idprodutocomposto: number; recalculoCompostos: EntradaPlano[] }> {
    const client: PoolClient = await this.getPool().connect();
    try {
      const { idprodutocomposto, plano } = await comTravaDeCustos(client, this.logger, async () => {
        await travarProduto(client, idprodutomaster);

        // 1. Verificar existência do par (master, detail) em produto_composto
        const parCheck = await client.query<{ idprodutocomposto: number }>(
          `SELECT idprodutocomposto FROM produto_composto WHERE idprodutomaster = $1 AND idprodutodetail = $2 LIMIT 1`,
          [idprodutomaster, idprodutodetail],
        );
        if (parCheck.rows.length === 0) {
          throw new NotFoundException(
            `Par (idprodutomaster=${idprodutomaster}, idprodutodetail=${idprodutodetail}) nao encontrado em produto_composto`,
          );
        }
        const composicaoAntes = await carregarComposicao(client);

        // 2. Atualizar a quantidade — todos os valores via parâmetros $N (T-40-06)
        await client.query(
          `UPDATE produto_composto SET quantidade = $1 WHERE idprodutomaster = $2 AND idprodutodetail = $3`,
          [dto.quantidade, idprodutomaster, idprodutodetail],
        );

        const plano = await this.planejarAposComposicao(client, idprodutomaster, composicaoAntes);
        await gravarRecalculo(client, plano.escritas);

        return { idprodutocomposto: parCheck.rows[0].idprodutocomposto, plano };
      });

      // Logs somente depois do COMMIT: uma tentativa desfeita nao aparece como gravada
      registrarEscritas(this.logger, `atualizarQuantidade origem=${idprodutomaster}`, plano);
      this.logger.log(
        `atualizarQuantidade idprodutomaster=${idprodutomaster} idprodutodetail=${idprodutodetail} ` +
        `idprodutocomposto=${idprodutocomposto} quantidade=${dto.quantidade}`,
      );

      return { idprodutocomposto, recalculoCompostos: plano.entradas };
    } catch (err) {
      this.mapPgWriteError(err); // re-lança HttpException ou mapeia pg -> HTTP; sempre lança
      throw err; // unreachable — satisfaz TypeScript
    } finally {
      client.release();
    }
  }

  /**
   * Remove fisicamente um componente de produto_composto.
   *
   * Fluxo, dentro de comTravaDeCustos (uma transacao por tentativa — T-40-08 atomicidade):
   *   1. Travar o produto master
   *   2. SELECT 1 WHERE (master, detail) — 404 se par inexistente
   *   3. DELETE FROM produto_composto WHERE (master, detail) — DELETE FÍSICO (não soft-delete)
   *   4. SELECT count(*)::int AS total FROM produto_composto WHERE idprodutomaster = $1
   *   5. Planejar o recalculo (sem efeito se a composicao esvaziou)
   *   6. Se total === 0: UPDATE produto SET usaprodutocomposto = false WHERE idproduto = $1 (COMP-05)
   *   7. Gravar o recalculo; retorna { removed: true, recalculoCompostos }
   *
   * Em qualquer erro: ROLLBACK (no helper) + mapPgWriteError.
   * Valores sempre via parâmetros $N (T-40-06).
   */
  async removerComponente(
    idprodutomaster: number,
    idprodutodetail: number,
  ): Promise<{ removed: true; recalculoCompostos: EntradaPlano[] }> {
    const client: PoolClient = await this.getPool().connect();
    try {
      const { flagDesligado, plano } = await comTravaDeCustos(client, this.logger, async () => {
        await travarProduto(client, idprodutomaster);

        // Verificar existência do par (master, detail) antes do DELETE
        const parCheck = await client.query(
          `SELECT 1 FROM produto_composto WHERE idprodutomaster = $1 AND idprodutodetail = $2 LIMIT 1`,
          [idprodutomaster, idprodutodetail],
        );
        if (parCheck.rows.length === 0) {
          throw new NotFoundException(
            `Par (idprodutomaster=${idprodutomaster}, idprodutodetail=${idprodutodetail}) nao encontrado em produto_composto`,
          );
        }

        const composicaoAntes = await carregarComposicao(client);

        // DELETE FÍSICO do par (produto_composto é tabela de composição — não usa soft-delete)
        await client.query(
          `DELETE FROM produto_composto WHERE idprodutomaster = $1 AND idprodutodetail = $2`,
          [idprodutomaster, idprodutodetail],
        );

        // Contar componentes restantes APÓS o DELETE (na mesma transação)
        const countResult = await client.query<{ total: number }>(
          `SELECT count(*)::int AS total FROM produto_composto WHERE idprodutomaster = $1`,
          [idprodutomaster],
        );
        const flagDesligado = (countResult.rows[0]?.total ?? 0) === 0;

        const plano = await this.planejarAposComposicao(client, idprodutomaster, composicaoAntes);

        // Se nenhum componente restou, desligar flag usaprodutocomposto no master (COMP-05)
        // Feito SOMENTE quando total === 0 e dentro da mesma transação (T-40-08)
        if (flagDesligado) {
          await client.query(
            `UPDATE produto SET usaprodutocomposto = false WHERE idproduto = $1`,
            [idprodutomaster],
          );
        }
        await gravarRecalculo(client, plano.escritas);

        return { flagDesligado, plano };
      });

      registrarEscritas(this.logger, `removerComponente origem=${idprodutomaster}`, plano);
      this.logger.log(
        `removerComponente idprodutomaster=${idprodutomaster} idprodutodetail=${idprodutodetail} ` +
        `flagDesligado=${flagDesligado}`,
      );

      return { removed: true, recalculoCompostos: plano.entradas };
    } catch (err) {
      this.mapPgWriteError(err); // sempre lança
      throw err; // unreachable — satisfaz TypeScript
    } finally {
      client.release();
    }
  }

  /**
   * Simula o recalculo dos compostos sem gravar nada (somente SELECT, sem transacao).
   *
   *   - com campos de custo: simula a edicao do produto e avalia os compostos acima
   *   - com composicao: simula a nova composicao e avalia o produto e os de cima
   *   - sem nenhum: avalia o produto (se for composto) e os de cima como estao
   */
  async previaRecalculoCompostos(
    idproduto: number,
    dto: PreviaRecalculoCompostosDto,
  ): Promise<RecalculoCompostos> {
    const campos = Object.fromEntries(
      CAMPOS_CUSTO.filter((campo) => dto[campo] != null).map((campo) => [campo, dto[campo]!]),
    );
    const simulaCusto = Object.keys(campos).length > 0;
    if (simulaCusto && dto.composicao) {
      throw new UnprocessableEntityException(
        "Simule o custo ou a composicao, um de cada vez",
      );
    }
    if (dto.composicao?.some((item) => item.idprodutodetail === idproduto)) {
      throw new UnprocessableEntityException("Um produto nao pode ser componente de si mesmo");
    }
    const { confirmados, bases } = separarEscolhas(dto.confirmar);

    const client: PoolClient = await this.getPool().connect();
    try {
      const atual = (await carregarProdutos(client, [idproduto])).get(idproduto);
      if (!atual) {
        throw new NotFoundException(`Produto ${idproduto} nao encontrado no Athos`);
      }

      const composicaoAntes = await carregarComposicao(client);
      const composicaoDepois = dto.composicao
        ? [
            ...composicaoAntes.filter((linha) => linha.idprodutomaster !== idproduto),
            ...dto.composicao.map((item, indice) => ({
              idprodutocomposto: -(indice + 1),
              idprodutomaster: idproduto,
              idprodutodetail: item.idprodutodetail,
              quantidade: arredondar(item.quantidade, 3),
            })),
          ]
        : composicaoAntes;

      const plano = await planejarNoBanco(client, {
        idprodutoOrigem: idproduto,
        avaliarOrigem: !simulaCusto,
        composicaoAntes,
        composicaoDepois,
        ...(simulaCusto ? await this.custosDaOrigem(client, atual, campos) : {}),
        confirmados,
        bases,
        travar: false,
      });

      const foraDoCalculo = [...confirmados].find(
        (id) => !plano.entradas.some((entrada) => entrada.idproduto === id),
      );
      if (foraDoCalculo !== undefined) {
        throw new UnprocessableEntityException(
          `Produto ${foraDoCalculo} nao faz parte deste recalculo`,
        );
      }

      return { idproduto, recalculoCompostos: plano.entradas };
    } catch (err) {
      this.mapPgWriteError(err); // sempre lanca
      throw err; // unreachable — satisfaz TypeScript
    } finally {
      client.release();
    }
  }

  /** Custo unitario do produto antes e depois de uma edicao simulada, como editarProduto faria. */
  private async custosDaOrigem(
    client: PoolClient,
    atual: LinhaProdutoComposto,
    campos: Partial<Record<(typeof CAMPOS_CUSTO)[number], number>>,
  ) {
    const caixa = await caixaDoCompostoParaNovaQuantidade(client, atual.idproduto, campos, atual);
    const enviados = caixa === null ? campos : { ...campos, valorcustocaixa: caixa };
    const depois = { ...atual, ...enviados, ...derivarCustosEdicao(enviados, atual) };
    return {
      custoOrigemAnterior: custoUnitarioItem(atual),
      custoOrigemNovo: custoUnitarioItem(depois),
    };
  }

  /**
   * Grava o recalculo com os compostos confirmados (inclusive divergentes) e os consistentes
   * acima deles. Trabalha sobre a composicao atual; nao ha simulacao.
   *
   * Cada confirmacao traz o custoNovo da previa e, se preciso, a base: sem base dedutivel nem
   * informada, 422; se o calculado para a base mudou, 409. Em ambos nada e gravado.
   */
  async aplicarRecalculoCompostos(
    idproduto: number,
    dto: AplicarRecalculoCompostosDto,
  ): Promise<RecalculoCompostos> {
    const { confirmados, bases } = separarEscolhas(dto.confirmacoes);

    const client: PoolClient = await this.getPool().connect();
    try {
      const plano = await comTravaDeCustos(client, this.logger, async () => {
        if (!(await travarProduto(client, idproduto))) {
          throw new NotFoundException(`Produto ${idproduto} nao encontrado no Athos`);
        }

        const composicao = await carregarComposicao(client);
        const plano = await planejarNoBanco(client, {
          idprodutoOrigem: idproduto,
          avaliarOrigem: true,
          composicaoAntes: composicao,
          composicaoDepois: composicao,
          confirmados,
          bases,
          travar: true,
        });

        for (const { idproduto: id, custoNovo } of dto.confirmacoes) {
          const entrada = plano.entradas.find((e) => e.idproduto === id);
          if (!entrada) {
            throw new UnprocessableEntityException(
              `Produto ${id} nao e um composto igual ou acima do produto ${idproduto}`,
            );
          }
          if (entrada.status === "ciclo" || entrada.status === "incompleto") {
            throw new UnprocessableEntityException(
              `Produto ${id} nao pode ser recalculado (status ${entrada.status})`,
            );
          }
          if (entrada.base === null || entrada.custoNovo === null) {
            throw new UnprocessableEntityException(
              `Informe a base do produto ${id}: nao da para deduzir do custo gravado se a soma ` +
                "dos itens e de uma unidade ou da caixa",
            );
          }
          if (Math.abs(entrada.custoNovo - custoNovo) > TOLERANCIA_CONFIRMACAO) {
            throw new ConflictException(
              `O custo do produto ${id} mudou desde a previa: calculado ${entrada.custoNovo}, ` +
                `confirmado ${custoNovo}`,
            );
          }
        }

        await gravarRecalculo(client, plano.escritas);
        return plano;
      });
      registrarEscritas(this.logger, `aplicarRecalculoCompostos origem=${idproduto}`, plano);

      return { idproduto, recalculoCompostos: plano.entradas };
    } catch (err) {
      this.mapPgWriteError(err); // sempre lanca
      throw err; // unreachable — satisfaz TypeScript
    } finally {
      client.release();
    }
  }
}
