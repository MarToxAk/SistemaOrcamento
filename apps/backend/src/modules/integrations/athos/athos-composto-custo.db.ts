/**
 * Leitura e gravacao do recalculo de compostos sobre um PoolClient do chamador,
 * que e quem abre e fecha a transacao. SQL compativel com o PostgreSQL 9.0 do Athos.
 */
import { InternalServerErrorException, Logger } from "@nestjs/common";
import { PoolClient } from "pg";

import {
  caixaParaNovaQuantidade,
  EntradaRecalculo,
  EscritaPlano,
  idsAvaliados,
  LinhaComposicao,
  LinhaProdutoComposto,
  planejarRecalculo,
  PlanoRecalculo,
} from "./athos-composto-custo.util";
import { ComposicaoMudouError } from "./athos-composto-trava";
import { DadosCustoDto, LinhaCusto, NIVEIS_PRECO } from "./athos-produto-custo.util";

const COLUNAS_LEITURA = [
  "idproduto",
  "descricaoproduto",
  "statusproduto",
  "valorcustocaixa",
  "quantidadecaixa",
  "valorcustounitario",
  "custorealcaixa",
  "custorealunitario",
  "imposto",
  "ipi",
  "frete",
  "outroimposto",
  "valorst",
  ...NIVEIS_PRECO.map((n) => `valorvenda${n}`),
  ...NIVEIS_PRECO.map((n) => `margemvenda${n}`),
].join(", ");

/** Unicas colunas que o recalculo grava. Preco de venda fica de fora. */
const COLUNAS_GRAVAVEIS = [
  "valorcustocaixa",
  "valorcustounitario",
  "custorealcaixa",
  "custorealunitario",
  ...NIVEIS_PRECO.map((n) => `margemvenda${n}`),
  ...NIVEIS_PRECO.map((n) => `margemliquidavenda${n}`),
];

export async function carregarComposicao(client: PoolClient): Promise<LinhaComposicao[]> {
  const result = await client.query<LinhaComposicao>(
    "SELECT idprodutocomposto, idprodutomaster, idprodutodetail, quantidade " +
      "FROM produto_composto ORDER BY idprodutocomposto",
  );
  return result.rows;
}

/**
 * "escrita" para as linhas que podem ser gravadas, "leitura" para as que so entram na conta.
 * NOWAIT: linha em uso por outra sessao falha na hora, sem fila e sem deadlock.
 */
export type TravaDeLinha = "escrita" | "leitura";

const CLAUSULA_TRAVA: Record<TravaDeLinha, string> = {
  escrita: " ORDER BY idproduto FOR UPDATE NOWAIT",
  leitura: " ORDER BY idproduto FOR SHARE NOWAIT",
};

/** Trava o produto ate o fim da transacao; false quando ele nao existe. */
export async function travarProduto(client: PoolClient, idproduto: number): Promise<boolean> {
  const result = await client.query(
    "SELECT 1 FROM produto WHERE idproduto = $1 FOR UPDATE NOWAIT",
    [idproduto],
  );
  return result.rows.length > 0;
}

/** Falha quando a composicao gravada ja nao e a lida antes das travas de linha. */
async function conferirComposicao(client: PoolClient, lida: LinhaComposicao[]): Promise<void> {
  // Mesma consulta e mesma ordem: basta comparar as linhas serializadas
  if (JSON.stringify(await carregarComposicao(client)) !== JSON.stringify(lida)) {
    throw new ComposicaoMudouError();
  }
}

/** Linhas de produto por id. Com trava, segura as linhas ate o fim da transacao. */
export async function carregarProdutos(
  client: PoolClient,
  ids: number[],
  trava?: TravaDeLinha,
): Promise<Map<number, LinhaProdutoComposto>> {
  if (ids.length === 0) return new Map();
  const result = await client.query<LinhaProdutoComposto>(
    `SELECT ${COLUNAS_LEITURA} FROM produto WHERE idproduto = ANY($1::int[])` +
      (trava ? CLAUSULA_TRAVA[trava] : ""),
    [ids],
  );
  return new Map(result.rows.map((linha) => [linha.idproduto, linha]));
}

/**
 * colunasOrigem sao os valores da origem ainda nao gravados: o plano e montado antes do UPDATE
 * dela e a resposta mostra o produto como vai ficar.
 */
export async function planejarNoBanco(
  client: PoolClient,
  entrada: Omit<EntradaRecalculo, "produtos"> & {
    travar: boolean;
    colunasOrigem?: Record<string, unknown>;
  },
): Promise<PlanoRecalculo> {
  const { travar, colunasOrigem, ...escopo } = entrada;
  const avaliados = idsAvaliados(escopo);
  if (avaliados.length === 0) return { entradas: [], escritas: [] };

  const avaliado = new Set(avaliados);
  const demais = new Set<number>();
  for (const linha of [...escopo.composicaoAntes, ...escopo.composicaoDepois]) {
    const { idprodutomaster: master, idprodutodetail: detail } = linha;
    if (master !== null && avaliado.has(master) && detail !== null && !avaliado.has(detail)) {
      demais.add(detail);
    }
  }

  let produtos: Map<number, LinhaProdutoComposto>;
  if (travar) {
    // Todos os custos usados na conta ficam parados ate o COMMIT
    produtos = await carregarProdutos(client, avaliados, "escrita");
    for (const [id, linha] of await carregarProdutos(client, [...demais], "leitura")) {
      produtos.set(id, linha);
    }
    await conferirComposicao(client, escopo.composicaoDepois);
  } else {
    produtos = await carregarProdutos(client, [...avaliados, ...demais]);
  }

  const origem = produtos.get(escopo.idprodutoOrigem);
  if (origem && colunasOrigem) {
    produtos.set(escopo.idprodutoOrigem, { ...origem, ...colunasOrigem } as LinhaProdutoComposto);
  }

  return planejarRecalculo({ ...escopo, produtos });
}

/**
 * Novo custo da caixa de um composto consistente quando so a quantidade por caixa muda.
 * Null (sem consultar) quando a edicao envia algum custo ou mantem a quantidade, e tambem para
 * produto sem composicao ou quando o custo deve ficar como esta (base "caixa", divergente,
 * incompleto ou em ciclo). Com travar, segura os componentes e confere a composicao.
 */
export async function caixaDoCompostoParaNovaQuantidade(
  client: PoolClient,
  idproduto: number,
  dto: DadosCustoDto,
  atual: LinhaCusto,
  travar = false,
): Promise<number | null> {
  const quantidadeNova = dto.quantidadecaixa;
  const custos = [
    dto.valorcustocaixa,
    dto.valorcustounitario,
    dto.custorealcaixa,
    dto.custorealunitario,
  ];
  if (
    quantidadeNova == null ||
    Number(quantidadeNova) === Number(atual.quantidadecaixa) ||
    custos.some((valor) => valor != null)
  ) {
    return null;
  }

  const composicao = await carregarComposicao(client);
  const linhas = composicao.filter((linha) => linha.idprodutomaster === idproduto);
  if (linhas.length === 0) return null;

  const ids = new Set([idproduto]);
  for (const { idprodutodetail } of linhas) {
    if (idprodutodetail !== null) ids.add(idprodutodetail);
  }
  const produtos = await carregarProdutos(client, [...ids], travar ? "leitura" : undefined);
  if (travar) await conferirComposicao(client, composicao);
  return caixaParaNovaQuantidade({ idproduto, quantidadeNova, composicao, produtos });
}

function getSistemaUsuarioId(): number {
  const raw = process.env.ATHOS_SISTEMA_USUARIO_ID;
  const id = Number(raw);
  if (!raw || !Number.isInteger(id) || id <= 0) {
    throw new InternalServerErrorException(
      "ATHOS_SISTEMA_USUARIO_ID ausente ou invalido. Defina um inteiro positivo.",
    );
  }
  return id;
}

export async function gravarRecalculo(client: PoolClient, escritas: EscritaPlano[]): Promise<void> {
  if (escritas.length === 0) return;
  const sistemaUsuarioId = getSistemaUsuarioId();

  for (const { idproduto, colunas } of escritas) {
    const clausulas = ["idusuarioalteracao = $1"];
    const params: unknown[] = [sistemaUsuarioId];
    // Os nomes de coluna saem da lista fixa, nunca das chaves recebidas
    for (const coluna of COLUNAS_GRAVAVEIS) {
      if (colunas[coluna] === undefined) continue;
      params.push(colunas[coluna]);
      clausulas.push(`"${coluna}" = $${params.length}`);
    }
    params.push(idproduto);
    await client.query(
      `UPDATE produto SET ${clausulas.join(", ")} WHERE idproduto = $${params.length}`,
      params,
    );
  }
}

/** Uma linha por composto gravado: e o unico registro do custo anterior. */
export function registrarEscritas(logger: Logger, origem: string, plano: PlanoRecalculo): void {
  for (const e of plano.entradas) {
    if (e.status !== "atualizar") continue;
    logger.log(
      `recalculoCompostos ${origem} idproduto=${e.idproduto} ` +
        `base=${e.base} custoAtual=${e.custoAtual} custoNovo=${e.custoNovo}`,
    );
  }
}
