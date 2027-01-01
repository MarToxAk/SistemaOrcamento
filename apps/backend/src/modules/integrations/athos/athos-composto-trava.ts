/**
 * Trava das gravacoes de custo no Athos (quick 261231-i56): trava consultiva, transacao,
 * repeticao e 503. SQL compativel com o PostgreSQL 9.0 do Athos.
 *
 * Todo caminho que grava custo ou composicao passa por aqui, um de cada vez. A trava consultiva
 * serializa apenas quem a pede: a tela do Athos nao a usa, e contra ela valem as travas de linha
 * NOWAIT do chamador mais o limite curto por comando, para o backend desistir antes de o banco
 * escolher a sessao do Athos como vitima de um deadlock (deadlock_timeout de 1s).
 */
import { Logger, ServiceUnavailableException } from "@nestjs/common";
import { PoolClient } from "pg";

/**
 * Chave da trava consultiva (dois int4). Vale para o banco Athos inteiro, ou seja, para todos os
 * processos que apontam para ele (papelaria e Box inclusive). Nao reutilizar em outra trava.
 */
export const CHAVE_TRAVA_CUSTOS = [261231, 1] as const;
export const INTERVALO_TRAVA_MS = 100;
export const ESPERA_MAXIMA_TRAVA_MS = 10000;
/** statement_timeout de cada comando da transacao. */
export const LIMITE_COMANDO_MS = 700;
export const TENTATIVAS = 6;
/** A espera antes de repetir e este valor vezes o numero da tentativa. */
export const RECUO_MS = 100;

export const MENSAGEM_OCUPADO =
  "Athos ocupado: os produtos estao em uso em outra operacao. " +
  "Nada foi gravado, tente novamente em instantes.";

/** lock_not_available (NOWAIT), query_canceled (statement_timeout) e deadlock_detected. */
const CODIGOS_PARA_REPETIR = new Set(["55P03", "57014", "40P01"]);

/** A composicao lida antes das travas de linha nao e a mesma depois delas. */
export class ComposicaoMudouError extends Error {
  constructor() {
    super("A composicao mudou enquanto os produtos eram travados");
    this.name = "ComposicaoMudouError";
  }
}

const dormir = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Encerra a conexao sem esperar: o banco solta a trava consultiva e a transacao junto, e o pool
 * descarta o cliente no release(). PoolClient nao declara end().
 */
function descartar(client: PoolClient, logger: Logger): void {
  const falhou = (err: unknown) => logger.error(`Erro ao encerrar a conexao do Athos: ${err}`);
  try {
    void Promise.resolve((client as unknown as { end(): unknown }).end()).catch(falhou);
  } catch (err) {
    falhou(err);
  }
}

async function obterTrava(client: PoolClient, logger: Logger): Promise<void> {
  const limite = Date.now() + ESPERA_MAXIMA_TRAVA_MS;
  // Sem esperar dentro do banco: quem espera a vez nao segura nada no Athos
  for (;;) {
    const result = await client.query<{ obtida: boolean }>(
      "SELECT pg_try_advisory_lock($1, $2) AS obtida",
      [...CHAVE_TRAVA_CUSTOS],
    );
    if (result.rows[0]?.obtida === true) return;
    if (Date.now() >= limite) {
      logger.warn(`trava de custos ocupada por mais de ${ESPERA_MAXIMA_TRAVA_MS}ms`);
      throw new ServiceUnavailableException(MENSAGEM_OCUPADO);
    }
    await dormir(INTERVALO_TRAVA_MS);
  }
}

async function soltarTrava(client: PoolClient, logger: Logger): Promise<void> {
  try {
    const result = await client.query<{ solta: boolean }>(
      "SELECT pg_advisory_unlock($1, $2) AS solta",
      [...CHAVE_TRAVA_CUSTOS],
    );
    if (result.rows[0]?.solta === true) return;
    logger.error("A trava de custos nao foi solta pelo banco");
  } catch (err) {
    logger.error(`Erro ao soltar a trava de custos: ${err}`);
  }
  descartar(client, logger);
}

/**
 * Executa fn em uma transacao, com a trava consultiva na conexao. fn pode ser chamada mais de
 * uma vez (cada vez em uma transacao nova), entao so pode ter efeito pelo proprio client: logs de
 * sucesso ficam com o chamador, depois do retorno. Outros erros saem como vieram.
 */
export async function comTravaDeCustos<T>(
  client: PoolClient,
  logger: Logger,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  await obterTrava(client, logger);
  try {
    for (let tentativa = 1; ; tentativa++) {
      try {
        await client.query("BEGIN");
        await client.query(`SET LOCAL statement_timeout = ${LIMITE_COMANDO_MS}`);
        const resultado = await fn(client);
        await client.query("COMMIT");
        return resultado;
      } catch (err) {
        try {
          await client.query("ROLLBACK");
        } catch (rbErr) {
          logger.error(`Erro no ROLLBACK: ${rbErr}`);
          descartar(client, logger);
          throw err;
        }
        const codigo = (err as { code?: string }).code;
        const repetir =
          err instanceof ComposicaoMudouError || CODIGOS_PARA_REPETIR.has(codigo ?? "");
        if (!repetir) throw err;
        logger.warn(`trava de custos: tentativa ${tentativa} de ${TENTATIVAS} desfeita: ${err}`);
        if (tentativa === TENTATIVAS) throw new ServiceUnavailableException(MENSAGEM_OCUPADO);
        await dormir(RECUO_MS * tentativa);
      }
    }
  } finally {
    await soltarTrava(client, logger);
  }
}
