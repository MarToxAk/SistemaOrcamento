import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { Client, Pool, PoolClient } from "pg";
import {
  buildContaPagarInsertParts,
  buildContaPagarUpdateParts,
  mapContaPagarRow,
  resolveContaPagarIdColumn,
} from "./athos-conta-pagar.util";
import { numeroDaChave } from "./athos-nfe-chave.util";
import { cooCandidatos, ehVerdadeiroAthos, parseValorMonetario } from "./athos-cupom-sorteio.util";
import { buildContaPagarAnexoPaths, hasSmbMountPath } from "./athos-anexo.util";
import { getSmbDebugInfo, isSmbEnabled, smbUnlinkContaPagarFile, smbWriteContaPagarFile } from "./athos-smb.util";
import { CreateContaPagarDto } from "./dto/create-conta-pagar.dto";
import { UpdateContaPagarDto } from "./dto/update-conta-pagar.dto";
import { PrismaService } from "../../database/prisma.service";
import { consultarIbsCbs, LookupIbsCbs } from "./athos-produto-fiscal.db";

type Row = Record<string, unknown>;
type AthosAttachmentFile = { originalname: string; buffer: Buffer; mimetype: string; size: number };

const DEFAULT_ATHOS_ANEXO_IDCLIENTEHISTORICO = 0;

function isSafeIdentifier(value: string) {
  return /^[a-z_][a-z0-9_]*$/i.test(value);
}

async function getTableColumns(client: Pick<Client, "query">, tableName: string) {
  const result = await client.query(
    `
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = $1
    `,
    [tableName],
  );

  return result.rows.map((row: any) => String(row.column_name).toLowerCase());
}

async function findExistingTable(client: Pick<Client, "query">, tableCandidates: string[]) {
  for (const tableName of tableCandidates) {
    const columns = await getTableColumns(client, tableName);
    if (columns.length > 0) {
      return { tableName, columns: new Set(columns) };
    }
  }

  return null;
}

async function allocateNextContaPagarId(client: PoolClient, tableName: string, idColumn: string) {
  // Usa a MESMA sequence que o Athos usa para alocar o id (nextval), evitando que
  // a alocacao manual via MAX+1 colida com inserts feitos pela tela do Athos.
  const seqResult = await client.query<{ seq: string | null }>(
    `SELECT pg_get_serial_sequence($1, $2) AS seq`,
    [tableName, idColumn],
  );
  const sequence = seqResult.rows[0]?.seq ?? null;

  if (sequence) {
    // Serializa contra inserts concorrentes (tela do Athos) durante o resync + alocacao.
    await client.query(`LOCK TABLE "${tableName}" IN EXCLUSIVE MODE`);
    // Ressincroniza a sequence com o MAX(id) real (mesmo setval manual usado hoje, automatizado
    // a cada insert) e aloca o proximo id via nextval — o mesmo contador que o Athos usa.
    // is_called via EXISTS trata tabela vazia sem erro de "out of bounds".
    await client.query(
      `SELECT setval(
         $1,
         GREATEST(COALESCE((SELECT MAX(CAST("${idColumn}" AS INTEGER)) FROM "${tableName}"), 1), 1),
         (SELECT EXISTS (SELECT 1 FROM "${tableName}"))
       )`,
      [sequence],
    );
    const next = await client.query<{ next_id: string }>(`SELECT nextval($1) AS next_id`, [sequence]);
    return Number(next.rows[0].next_id);
  }

  // Fallback (tabela sem sequence): mantem o MAX+1 com lock exclusivo.
  await client.query(`LOCK TABLE "${tableName}" IN EXCLUSIVE MODE`);
  const result = await client.query<{ next_id: number }>(
    `SELECT COALESCE(MAX(CAST("${idColumn}" AS INTEGER)), 0) + 1 AS next_id FROM "${tableName}"`,
  );

  return Number(result.rows[0]?.next_id ?? 1);
}

function pickString(row: Row, keys: string[]) {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return "";
}

function pickNumber(row: Row, keys: string[], fallback = 0) {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "number") {
      return Number.isFinite(value) ? value : fallback;
    }
    if (typeof value === "string" && value.trim() !== "") {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return fallback;
}

// O Athos as vezes grava orcamentovalorfinalitem como 0 antes de recalcular o item
// (ex: orcamento recem-criado). Nesse caso o total calculado e mais confiavel que o zero
// armazenado, evitando que o item aparente sem valor ao apresentar/enviar o orcamento.
export function resolveItemTotal(totalArmazenado: number, totalCalculado: number) {
  return totalArmazenado === 0 && totalCalculado !== 0 ? totalCalculado : totalArmazenado;
}

/** Cliente lido para a proposta comercial (Fase 55, D-14, D-25). Dado ausente = null, nunca preenchimento inventado. */
export interface ClientePropostaDetalhe {
  idcliente: number;
  tipoPessoa: "fisico" | "juridico";
  /** Juridico: razaosocial real (mesmo com nomefantasia); fisico: o nome. */
  razaoSocial: string | null;
  nomeFantasia: string | null;
  /** Somente digitos (CPF ou CNPJ). */
  documento: string | null;
  endereco: {
    logradouro: string | null;
    numero: string | null;
    complemento: string | null;
    bairro: string | null;
    cidade: string | null;
    uf: string | null;
    cep: string | null;
  } | null;
  email: string | null;
  telefone: string | null;
}

/** NF-e/NFC-e emitida lida da tabela nota do Athos (Fase 59). `modelo` e o inteiro gravado (55, 65, ...). */
export interface NfeEmitidaAthos {
  idnota: number;
  modelo: number | null;
  numero: string | null;
  serie: number | null;
  idcliente: number | null;
  /** AAAA-MM-DD. */
  dataemissao: string | null;
  valor: number | null;
  cancelada: boolean;
  temXml: boolean;
  chave: string | null;
  vinculadaPorTitulo: boolean;
}

export type ItemCorrecao = { valorItem: number; valorDesconto: number; valorFinalItem: number };

export type ItemPricingBruto = {
  valorItem: number;
  descontoItem: number;
  descontoOrcamento: number;
  quantidade: number;
};

// Como o Athos grava preco e desconto do item (verificado no clone athos-teste, 25.833
// orcamentos; para id >= 21000 vale `valor - descontors == soma(orcamentovalorfinalitem)`):
// - valordesconto e o TOTAL da LINHA (nao o desconto por unidade) e so REGISTRA o preco
//   digitado no Balcao: nunca e subtraido do final armazenado. Ex. 25822: qtd 13, valoritem
//   1,00, valordesconto 13,00, final 13,00 (preco de tabela 2,00). Ex. 25877: qtd 200,
//   valoritem 0,65, valordesconto 60,00, final 130,00 (preco de tabela 0,95).
// - orcamentodesconto e o rateio do desconto geral da compra, por item (ex. #21718), e o
//   valoritem vem BRUTO nesse caso.
// - O final armazenado e qtd x valoritem - orcamentodesconto.
// Por isso: preco original = valoritem + valordesconto / quantidade e desconto da linha =
// valordesconto + orcamentodesconto, o que reconcilia com o final em todos os casos
// (qtd x original - desconto = final). Somar o TOTAL da linha ao unitario (comportamento
// antigo) gerava 60,65 por unidade no 25877. Aumento de preco (valoritem acima da tabela)
// chega com os dois descontos zerados e nunca vira desconto.
export function resolveItemPricing(bruto: ItemPricingBruto): { valorOriginal: number; desconto: number } {
  const quantidadeValida = Number.isFinite(bruto.quantidade) && bruto.quantidade > 0;
  // valordesconto e o total da linha: dilui por unidade antes de somar ao preco unitario.
  const descontoPorUnidade = quantidadeValida ? bruto.descontoItem / bruto.quantidade : 0;
  const valorOriginal = Number((bruto.valorItem + descontoPorUnidade).toFixed(9));
  const desconto = Number((bruto.descontoItem + bruto.descontoOrcamento).toFixed(3));
  return { valorOriginal, desconto };
}

// Alguns orcamentos sao lancados no balcao do Athos com erro de digitacao (ex: preco
// errado no PDV) e o Athos e a fonte de dados de producao do PDV — nao pode ser
// corrigido diretamente no banco dele. OrcamentoItemCorrecao guarda a correcao no
// nosso banco e essa funcao a aplica por cima dos valores lidos do Athos.
export function applyItemCorrecao(
  valores: { valor: number; desconto: number; total: number },
  correcao?: ItemCorrecao,
) {
  if (!correcao) {
    return valores;
  }
  return { valor: correcao.valorItem, desconto: correcao.valorDesconto, total: correcao.valorFinalItem };
}

function pickDateISO(row: Row, keys: string[]) {
  for (const key of keys) {
    const value = row[key];
    if (value instanceof Date) {
      return value.toISOString().slice(0, 10);
    }
    if (typeof value === "string" && value.trim()) {
      const parsed = new Date(value);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed.toISOString().slice(0, 10);
      }
    }
  }
  return new Date().toISOString().slice(0, 10);
}

function pickDateTimeISO(row: Row, keys: string[]) {
  for (const key of keys) {
    const value = row[key];
    if (value instanceof Date) {
      return value.toISOString();
    }
    if (typeof value === "string" && value.trim()) {
      const parsed = new Date(value);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed.toISOString();
      }
      return value.trim();
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      const parsed = new Date(value);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed.toISOString();
      }
    }
  }
  return null;
}

function pickIntFromUnknown(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.trunc(value);
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) {
      return Math.trunc(parsed);
    }
  }

  return null;
}

function pickNumberFromUnknown(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return null;
}

function pickBooleanFromUnknown(value: unknown) {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return value !== 0;
  }

  if (typeof value === "string" && value.trim()) {
    const normalized = value.trim().toLowerCase();
    if (["1", "true", "t", "sim", "s", "yes", "y"].includes(normalized)) {
      return true;
    }
    if (["0", "false", "f", "nao", "n", "no"].includes(normalized)) {
      return false;
    }
  }

  return null;
}

type LivroRegistroOption = {
  idlivroregistro: number;
  idcontacorrente: number | null;
  descricao: string;
  acesso: string;
  conciliacaobancaria: boolean | null;
};

async function loadLivroRegistroOptions(client: Pick<Client, "query">, filterIdContaCorrente?: number) {
  const livroRegistroTable = await findExistingTable(client, ["livro_registro", "livroregistro"]);

  if (!livroRegistroTable || !isSafeIdentifier(livroRegistroTable.tableName)) {
    return [] as LivroRegistroOption[];
  }

  const idLivroRegistroColumn = ["idlivroregistro", "id_livro_registro", "id"].find(
    (column) => livroRegistroTable.columns.has(column) && isSafeIdentifier(column),
  );
  const idContaCorrenteColumn = ["idcontacorrente", "id_conta_corrente"].find(
    (column) => livroRegistroTable.columns.has(column) && isSafeIdentifier(column),
  );
  const descricaoColumn = ["descricao", "descricao_livro"].find(
    (column) => livroRegistroTable.columns.has(column) && isSafeIdentifier(column),
  );
  const acessoColumn = ["acesso"].find((column) => livroRegistroTable.columns.has(column) && isSafeIdentifier(column));
  const conciliacaoColumn = ["conciliacaobancaria", "conciliacao_bancaria"].find(
    (column) => livroRegistroTable.columns.has(column) && isSafeIdentifier(column),
  );

  if (!idLivroRegistroColumn) {
    return [] as LivroRegistroOption[];
  }

  const selectedColumns = [
    `CAST("${idLivroRegistroColumn}" AS INTEGER) AS "idlivroregistro"`,
    idContaCorrenteColumn
      ? `CAST("${idContaCorrenteColumn}" AS INTEGER) AS "idcontacorrente"`
      : `NULL::INTEGER AS "idcontacorrente"`,
    descricaoColumn ? `COALESCE(CAST("${descricaoColumn}" AS TEXT), '') AS "descricao"` : `'' AS "descricao"`,
    acessoColumn ? `COALESCE(CAST("${acessoColumn}" AS TEXT), '') AS "acesso"` : `'' AS "acesso"`,
    conciliacaoColumn
      ? `CAST("${conciliacaoColumn}" AS BOOLEAN) AS "conciliacaobancaria"`
      : `NULL::BOOLEAN AS "conciliacaobancaria"`,
  ];

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (Number.isInteger(filterIdContaCorrente) && Number(filterIdContaCorrente) > 0 && idContaCorrenteColumn) {
    params.push(Number(filterIdContaCorrente));
    conditions.push(`CAST("${idContaCorrenteColumn}" AS INTEGER) = $${params.length}`);
  }

  if (conciliacaoColumn) {
    conditions.push(`("${conciliacaoColumn}" IS NULL OR "${conciliacaoColumn}" = true)`);
  }

  const whereClause = conditions.length > 0 ? ` WHERE ${conditions.join(" AND ")}` : "";
  const query = `
    SELECT ${selectedColumns.join(", ")}
    FROM "${livroRegistroTable.tableName}"${whereClause}
    ORDER BY "idlivroregistro" ASC
  `;

  const result = await client.query<Row>(query, params);

  return (result.rows as Row[])
    .map((row) => {
      const idlivroregistro = pickIntFromUnknown(row.idlivroregistro);
      if (!idlivroregistro || idlivroregistro <= 0) {
        return null;
      }

      return {
        idlivroregistro,
        idcontacorrente: pickIntFromUnknown(row.idcontacorrente),
        descricao: String(row.descricao ?? "").trim(),
        acesso: String(row.acesso ?? "").trim(),
        conciliacaobancaria: pickBooleanFromUnknown(row.conciliacaobancaria),
      } as LivroRegistroOption;
    })
    .filter((item): item is LivroRegistroOption => item !== null);
}

async function resolveLivroRegistroIdForLiquidacao(
  client: Pick<Client, "query">,
  dto: UpdateContaPagarDto,
  contaAtualizada: Record<string, unknown>,
) {
  const requestedLivroRegistroId = pickIntFromUnknown((dto as Record<string, unknown>).idlivroregistro);
  const origemPagamentoIds = [
    pickIntFromUnknown((dto as Record<string, unknown>).idorigempagamento),
    pickIntFromUnknown(contaAtualizada.idorigempagamento),
  ].filter((value): value is number => typeof value === "number" && Number.isInteger(value) && value > 0);

  if (requestedLivroRegistroId && requestedLivroRegistroId > 0) {
    const todosLivros = await loadLivroRegistroOptions(client);
    const escolhido = todosLivros.find((item) => item.idlivroregistro === requestedLivroRegistroId);
    if (!escolhido) {
      throw new BadRequestException(`idlivroregistro ${requestedLivroRegistroId} nao encontrado no Athos`);
    }
    return escolhido.idlivroregistro;
  }

  for (const origemPagamentoId of origemPagamentoIds) {
    const livrosDaConta = await loadLivroRegistroOptions(client, origemPagamentoId);
    if (livrosDaConta.length === 1) {
      return livrosDaConta[0].idlivroregistro;
    }
    if (livrosDaConta.length > 1) {
      throw new BadRequestException(
        `Multiplos bancos encontrados para a conta ${origemPagamentoId}. Informe idlivroregistro ao liquidar o pagamento.`,
      );
    }
  }

  const livrosDisponiveis = await loadLivroRegistroOptions(client);
  if (livrosDisponiveis.length === 0) {
    throw new NotFoundException("Tabela livro_registro nao encontrada ou sem registros para liquidacao");
  }

  if (livrosDisponiveis.length > 1) {
    throw new BadRequestException("Existe mais de um banco no Athos. Informe idlivroregistro ao liquidar o pagamento.");
  }

  return livrosDisponiveis[0].idlivroregistro;
}

function parseDateFilter(value: string, fieldName: string, endOfDay = false) {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new BadRequestException(`Parametro ${fieldName} invalido: valor vazio`);
  }

  const dateOnlyPattern = /^\d{4}-\d{2}-\d{2}$/;
  const normalized = dateOnlyPattern.test(trimmed)
    ? `${trimmed}${endOfDay ? "T23:59:59.999Z" : "T00:00:00.000Z"}`
    : trimmed;

  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException(`Parametro ${fieldName} invalido: use formato de data valido (ex: YYYY-MM-DD)`);
  }

  return parsed;
}

async function loadItems(
  client: Pick<Client, "query">,
  idOrcamento: string,
  correcoes: Map<string, ItemCorrecao> = new Map(),
) {
  const candidates = ["orcamento_item", "orcamentoitem"];

  for (const tableName of candidates) {
    const columnsResult = await client.query(
      `
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1
      `,
      [tableName],
    );

    if (columnsResult.rows.length === 0) {
      continue;
    }

    const columns = new Set(columnsResult.rows.map((r: any) => String(r.column_name).toLowerCase()));
    const quoteIdColumn = ["idorcamento", "orcamentoid", "id_orcamento"].find((name) => columns.has(name));
    if (!quoteIdColumn) {
      continue;
    }

    const orderColumns = ["sequenciaitem", "sequencia", "ordem", "idorcamentoitem", "iditem", "id"]
      .filter((name) => columns.has(name))
      .map((name) => `COALESCE("${name}", 0)`);
    const orderBy = orderColumns.length > 0 ? ` ORDER BY ${orderColumns.join(", ")}` : "";

    const itemsResult = await client.query(
      `
      SELECT *
      FROM "${tableName}"
      WHERE CAST("${quoteIdColumn}" AS TEXT) = $1${orderBy}
      `,
      [idOrcamento],
    );

    const rows = itemsResult.rows as Row[];

    const productTable = await findExistingTable(client, ["produto", "produtos"]);
    const productIdOnItem = ["idproduto", "produtoid", "id_produto"].find((name) => columns.has(name));
    const productIdOnProduct = productTable
      ? ["idproduto", "produtoid", "id_produto", "id"].find((name) => productTable.columns.has(name))
      : undefined;

    let productsById = new Map<string, Row>();

    if (productTable && productIdOnItem && productIdOnProduct && isSafeIdentifier(productTable.tableName)) {
      const productIds = rows
        .map((row) => row[productIdOnItem])
        .filter((value) => value !== null && value !== undefined)
        .map((value) => String(value));

      if (productIds.length > 0 && isSafeIdentifier(productIdOnProduct)) {
        const productsResult = await client.query(
          `
          SELECT *
          FROM "${productTable.tableName}"
          WHERE CAST("${productIdOnProduct}" AS TEXT) = ANY($1::text[])
          `,
          [Array.from(new Set(productIds))],
        );

        productsById = new Map((productsResult.rows as Row[]).map((row) => [String(row[productIdOnProduct]), row]));
      }
    }

    const itemIdColumn = ["iditemorcamento", "idorcamentoitem", "iditem", "id"].find((name) => columns.has(name));

    return rows.map((row: Row) => {
      const produto = productIdOnItem ? productsById.get(String(row[productIdOnItem])) : undefined;
      const quantidade = pickNumber(row, ["quantidadeitem", "quantidade", "qtd"], 0);
      const valorItemBruto = pickNumber(row, ["valoritem", "valor", "valorunitario", "vlrunitario"], 0);
      const descontoItem = pickNumber(row, ["valordesconto", "desconto", "vlrdesconto"], 0);
      const descontoOrcamento = pickNumber(row, ["orcamentodesconto"], 0);
      const { valorOriginal: valor, desconto } = resolveItemPricing({
        valorItem: valorItemBruto,
        descontoItem,
        descontoOrcamento,
        quantidade,
      });
      // D-04: desconto maior que a linha nunca gera total negativo (o aviso fica no Quote, onde ha logger).
      const totalCalculado = Number(Math.max(0, quantidade * valor - desconto).toFixed(3));
      const totalArmazenado = pickNumber(row, ["orcamentovalorfinalitem", "valortotal", "total"], totalCalculado);
      const totalResolvido = resolveItemTotal(totalArmazenado, totalCalculado);

      const itemId = itemIdColumn ? row[itemIdColumn] : undefined;
      const correcao = itemId !== undefined && itemId !== null ? correcoes.get(String(itemId)) : undefined;
      const { valor: valorFinal, desconto: descontoFinal, total } = applyItemCorrecao(
        { valor, desconto, total: totalResolvido },
        correcao,
      );

      return {
        descricao:
          pickString(produto ?? {}, ["descricaoproduto", "descricao", "descricaocurta", "nomeproduto", "produto"]) ||
          pickString(row, ["descricaoproduto", "descricao", "descricaocurta", "nomeproduto", "produto"]),
        quantidade,
        valor: valorFinal,
        desconto: descontoFinal,
        total,
        corrigido: Boolean(correcao),
        produto: produto ?? null,
        itemRaw: row,
      };
    });
  }

  return [];
}

async function loadFuncionario(client: Pick<Client, "query">, quote: Row) {
  const funcionarioId = [quote.idvendedor, quote.idfuncionariousuario, quote.idusuario].find(
    (value) => value !== null && value !== undefined,
  );

  if (funcionarioId === undefined) {
    return null;
  }

  const funcionarioTable = await findExistingTable(client, [
    "funcionario",
    "funcionariousuario",
    "funcionario_usuario",
    "usuario",
    "vendedor",
  ]);

  if (!funcionarioTable || !isSafeIdentifier(funcionarioTable.tableName)) {
    return null;
  }

  const funcionarioIdColumn = ["idfuncionario", "idfuncionariousuario", "idusuario", "idvendedor", "id"].find((name) =>
    funcionarioTable.columns.has(name),
  );

  if (!funcionarioIdColumn || !isSafeIdentifier(funcionarioIdColumn)) {
    return null;
  }

  const result = await client.query(
    `
    SELECT *
    FROM "${funcionarioTable.tableName}"
    WHERE CAST("${funcionarioIdColumn}" AS TEXT) = $1
    LIMIT 1
    `,
    [String(funcionarioId)],
  );

  if (result.rows.length === 0) {
    return null;
  }

  return result.rows[0] as Row;
}

async function loadCarimbos(client: Pick<Client, "query">, idOrcamento: string) {
  const carimboTable = await findExistingTable(client, [
    "orcamento_carimbo",
    "orcamentocarimbo",
    "carimbo_orcamento",
    "orcamento_item_carimbo",
  ]);

  if (!carimboTable || !isSafeIdentifier(carimboTable.tableName)) {
    return [];
  }

  const quoteIdColumn = ["idorcamento", "orcamentoid", "id_orcamento"].find((name) => carimboTable.columns.has(name));
  if (!quoteIdColumn || !isSafeIdentifier(quoteIdColumn)) {
    return [];
  }

  const orderColumns = ["numero", "idcarimbo", "id", "sequencia"].filter((name) => carimboTable.columns.has(name)).map(
    (name) => `COALESCE(${name}, 0)`,
  );
  const orderBy = orderColumns.length > 0 ? ` ORDER BY ${orderColumns.join(", ")}` : "";

  const result = await client.query(
    `
    SELECT *
    FROM "${carimboTable.tableName}"
    WHERE CAST("${quoteIdColumn}" AS TEXT) = $1${orderBy}
    `,
    [idOrcamento],
  );

  return (result.rows as Row[]).map((row) => ({
    numero: pickNumber(row, ["numero", "nro", "ordem"], 0),
    carimbo: pickString(row, ["carimbo", "tipo", "tipocarimbo", "nome"]),
    dimensoes: pickString(row, ["dimensoes", "dimensao", "medidas"]),
    descricao: pickString(row, ["descricao", "observacao", "obs"]),
    carimboRaw: row,
  }));
}

@Injectable()
export class AthosService {
  private readonly logger = new Logger(AthosService.name);

  private _pool: Pool | null = null;

  constructor(private readonly prisma: PrismaService) {}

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

  async testarConexao() {
    const { host, database, user, password, port } = this.getDbConfig();
    const client = new Client({ host, database, user, password, port, connectionTimeoutMillis: 5000 });

    try {
      await client.query("SELECT 1");
      return { ok: true, host, port, database, user, message: "Conexao com Athos estabelecida com sucesso." };
    } catch (error) {
      const message = error instanceof Error ? error.message : "erro desconhecido";
      this.logger.error(`Falha na conexao Athos (${host}:${port}/${database}): ${message}`);
      throw new InternalServerErrorException(`Falha na conexao Athos: ${message}`);
    } finally {
      await client.end().catch(() => undefined);
    }
  }

  async buscarOrcamentoPorNumero(numero: string) {
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();

    try {

      const columnsResult = await client.query(
        `
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'orcamento'
        `,
      );

      const available = new Set(columnsResult.rows.map((row: any) => String(row.column_name).toLowerCase()));
      const identifierColumn = ["numero", "idorcamento", "codorcamento", "orcamento", "codigo"].find((name) =>
        available.has(name),
      );

      if (!identifierColumn) {
        throw new InternalServerErrorException(
          "Tabela orcamento sem coluna identificadora conhecida (numero/idorcamento/codorcamento).",
        );
      }
      this.logger.log(`[Athos] buscarOrcamentoPorNumero: numero="${numero}" identifierColumn="${identifierColumn}"`);

      const query = `
        SELECT *
        FROM "orcamento"
        WHERE CAST("${identifierColumn}" AS TEXT) = $1
        ORDER BY "${identifierColumn}" DESC
        LIMIT 1
      `;

      const result = await client.query(query, [numero]);

      if (result.rows.length === 0) {
        throw new NotFoundException("Orcamento nao encontrado no Athos");
      }

      const quote = result.rows[0] as Row;
      const idOrcamento = String(quote.idorcamento ?? quote.numero ?? numero);
      const correcoes = await this.carregarCorrecoes(idOrcamento);
      const itens = await loadItems(client, idOrcamento, correcoes);
      const funcionario = await loadFuncionario(client, quote);
      const carimbos = await loadCarimbos(client, idOrcamento);

      const totaisValor = pickNumber(quote, ["valor"]);
      const totaisDescontoRs = pickNumber(quote, ["descontors"]);
      const totaisAcrescimo = pickNumber(quote, ["valoracrescimo"]);

      const mapped = {
        numero: String(quote.numero ?? quote.idorcamento ?? numero),
        data: pickDateISO(quote, ["dataorcamento", "data", "createdat", "created_at"]),
        idcliente: pickNumber(quote, ["idcliente", "clienteid", "codcliente", "cliente_id"]) || undefined,
        cliente: pickString(quote, ["cliente", "nomecliente", "razaosocial", "nome"]),
        telefone: pickString(quote, ["telefone", "fone", "celular", "whatsapp"]),
        email: pickString(quote, ["email", "clienteemail"]),
        vendedor: pickString(quote, ["vendedor", "nomevendedor", "funcionario", "usuario"]),
        validade: pickString(quote, ["validade", "diasvalidade", "validadeproposta"]),
        prazoEntrega: pickDateISO(quote, ["prazoentrega", "dataentrega", "entrega"]),
        condPagamento: pickString(quote, ["condicaopagamento", "condpagamento", "pagamento"]),
        observacoes: pickString(quote, ["observacoes", "obs", "observacao"]),
        itens: itens.map((item) => ({
          descricao: item.descricao,
          quantidade: item.quantidade,
          valor: item.valor,
          desconto: item.desconto,
          total: item.total,
          corrigido: item.corrigido,
        })),
        itensDetalhados: itens,
        carimbos: carimbos.map((item) => ({
          numero: item.numero,
          carimbo: item.carimbo,
          dimensoes: item.dimensoes,
          descricao: item.descricao,
        })),
        carimbosDetalhados: carimbos,
        funcionario,
        // Cabecalho do Athos. `desconto` do cabecalho e PERCENTUAL (por isso descontoPercentual);
        // `descontors` e o desconto em R$. `valor` e BRUTO no padrao de rateio (ex. 25952: 583,00
        // com descontors 58,30) e ja LIQUIDO no padrao de preco informado no Balcao (ex. 25822: 13,00).
        totais: {
          valor: totaisValor,
          descontors: totaisDescontoRs,
          descontoPercentual: pickNumber(quote, ["desconto"]),
          valoracrescimo: totaisAcrescimo,
          liquido: Number((totaisValor - totaisDescontoRs + totaisAcrescimo).toFixed(2)),
        },
        athosRaw: quote,
      };

      return { rawRows: result.rows, mapped };
    } catch (error) {
      this.logger.error(`Erro ao buscar orçamento no Athos: ${error}`);
      if (error instanceof NotFoundException || error instanceof InternalServerErrorException) {
        throw error;
      }
      throw new InternalServerErrorException("Erro ao buscar orcamento no Athos");
    } finally {
      client.release();
    }
  }

  private async carregarCorrecoes(idOrcamento: string): Promise<Map<string, ItemCorrecao>> {
    const registros = await this.prisma.orcamentoItemCorrecao.findMany({ where: { idOrcamento } });
    return new Map(
      registros.map((registro) => [
        registro.idItemOrcamento,
        {
          valorItem: Number(registro.valorItem),
          valorDesconto: Number(registro.valorDesconto),
          valorFinalItem: Number(registro.valorFinalItem),
        },
      ]),
    );
  }

  // Registra (ou substitui) a correcao manual de um item de orcamento lido do Athos.
  // Nao altera o banco do Athos — apenas os valores retornados por buscarOrcamentoPorNumero.
  async registrarCorrecaoItem(params: {
    idOrcamento: string;
    idItemOrcamento: string;
    valorItem: number;
    valorDesconto: number;
    valorFinalItem: number;
    motivo?: string;
    criadoPor?: string;
  }) {
    if (!params.idOrcamento || !params.idItemOrcamento) {
      throw new BadRequestException("idOrcamento e idItemOrcamento sao obrigatorios");
    }
    return this.prisma.orcamentoItemCorrecao.upsert({
      where: {
        idOrcamento_idItemOrcamento: {
          idOrcamento: params.idOrcamento,
          idItemOrcamento: params.idItemOrcamento,
        },
      },
      update: {
        valorItem: params.valorItem,
        valorDesconto: params.valorDesconto,
        valorFinalItem: params.valorFinalItem,
        motivo: params.motivo,
        criadoPor: params.criadoPor,
      },
      create: {
        idOrcamento: params.idOrcamento,
        idItemOrcamento: params.idItemOrcamento,
        valorItem: params.valorItem,
        valorDesconto: params.valorDesconto,
        valorFinalItem: params.valorFinalItem,
        motivo: params.motivo,
        criadoPor: params.criadoPor,
      },
    });
  }

  async listarCorrecoes(idOrcamento?: string) {
    return this.prisma.orcamentoItemCorrecao.findMany({
      where: idOrcamento ? { idOrcamento } : undefined,
      orderBy: { createdAt: "desc" },
    });
  }

  async removerCorrecaoItem(id: string) {
    try {
      await this.prisma.orcamentoItemCorrecao.delete({ where: { id } });
    } catch {
      throw new NotFoundException("Correcao nao encontrada");
    }
  }

  async listarContasPagar(dataInicio?: string, dataFinal?: string, statusconta?: string) {
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();

    try {

      const candidates = [
        "conta_pagar",
        "contaspagar",
        "contas_pagar",
        "contaspagar",
        "conta_pagar_fornecedor",
        "conta_pagar_receber",
        "contasapagar",
        "contas_a_pagar",
      ];

      const table = await findExistingTable(client, candidates);

      if (!table || !isSafeIdentifier(table.tableName)) {
        throw new NotFoundException("Tabela de contas a pagar nao encontrada no Athos");
      }

      const dateCandidates = [
        "datavencimento",
        "data_vencimento",
        "vencimento",
        "dtvenc",
        "dt_vencimento",
        "dataemissao",
        "data_emissao",
        "data",
        "datalancamento",
        "datalanc",
        "dt_emissao",
      ];

      const dateColumn = dateCandidates.find((c) => table.columns.has(c) && isSafeIdentifier(c));

      if (!dateColumn) {
        throw new InternalServerErrorException("Nao foi possivel identificar coluna de data de vencimento para filtrar");
      }

      let start: Date | null = null;
      let end: Date | null = null;

      if (typeof dataInicio === "string" && dataInicio.trim()) {
        start = parseDateFilter(dataInicio, "dataInicio", false);
      }

      if (typeof dataFinal === "string" && dataFinal.trim()) {
        end = parseDateFilter(dataFinal, "dataFinal", true);
      }

      if (!start && !end) {
        const now = new Date();
        start = new Date(now);
        start.setDate(now.getDate() - 30);
        end = new Date(now);
        end.setDate(now.getDate() + 30);
      }

      if (start && end && start.getTime() > end.getTime()) {
        throw new BadRequestException("Parametro dataInicio nao pode ser maior que dataFinal");
      }

      const conditions = [`${dateColumn} IS NOT NULL`];
      const params: string[] = [];

      if (start) {
        params.push(start.toISOString());
        conditions.push(`CAST(${dateColumn} AS timestamp) >= $${params.length}`);
      }

      if (end) {
        params.push(end.toISOString());
        conditions.push(`CAST(${dateColumn} AS timestamp) <= $${params.length}`);
      }

      if (typeof statusconta === "string" && statusconta.trim()) {
        params.push(statusconta.trim().toUpperCase());
        conditions.push(`statusconta = $${params.length}`);
      }

      const query = `SELECT * FROM "${table.tableName}" WHERE ${conditions.join(" AND ")} ORDER BY CAST("${dateColumn}" AS timestamp) DESC`;

      const result = await client.query(query, params);

      return (result.rows as Row[]).map((row) => mapContaPagarRow(row));
    } catch (error) {
      this.logger.error(`Erro ao listar contas a pagar no Athos: ${error}`);
      if (error instanceof BadRequestException || error instanceof NotFoundException || error instanceof InternalServerErrorException) {
        throw error;
      }
      throw new InternalServerErrorException("Erro ao listar contas a pagar no Athos");
    } finally {
      client.release();
    }
  }

  async listarLivrosRegistro(idContaCorrente?: number): Promise<LivroRegistroOption[]> {
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();

    try {
      const normalizedIdContaCorrente =
        typeof idContaCorrente === "number" && Number.isInteger(idContaCorrente) && idContaCorrente > 0
          ? idContaCorrente
          : undefined;

      const livros = await loadLivroRegistroOptions(client, normalizedIdContaCorrente);
      if (livros.length === 0) {
        throw new NotFoundException("Nenhum banco encontrado em livro_registro no Athos");
      }

      return livros;
    } catch (error) {
      this.logger.error(`Erro ao listar livro_registro no Athos: ${error}`);
      if (error instanceof BadRequestException || error instanceof NotFoundException || error instanceof InternalServerErrorException) {
        throw error;
      }
      throw new InternalServerErrorException("Erro ao listar livro_registro no Athos");
    } finally {
      client.release();
    }
  }

  async verificarPagamentoPorOrcamento(
    orcamentoId: string,
    vendaId?: number | string | null,
  ): Promise<{ paid: boolean; idVenda: number | string | null; valor: number }> {
    this.logger.log(`Verificando pagamento para orcamento ${orcamentoId} vendaId=${vendaId ?? "n/a"}`);

    const pool = this.getPool();
    let client: PoolClient | null = null;

    try {
      client = await pool.connect();

      const VENDA_TABLES = ["venda", "vendas", "orcamento_venda", "movimento_venda"];
      const FIN_TABLES = ["financeiro", "conta_receber", "contasreceber", "parcela_receber", "receber"];
      const SITUACAO_COLS = ["situacaovenda", "situacao", "statuspagamento", "status", "statussituacao"];
      const PAGO_KEYWORDS = ["PAGO", "QUITADO", "RECEBIDO", "LIQUIDADO", "FINALIZADO"];
      const VENDA_ID_COLS = ["idvenda", "vendaid", "id_venda", "id"];
      const ORC_ID_COLS = ["idorcamento", "orcamentoid", "id_orcamento", "codorcamento"];

      const vendaTable = await findExistingTable(client, VENDA_TABLES);
      if (!vendaTable || !isSafeIdentifier(vendaTable.tableName)) {
        this.logger.warn(`Tabela de venda nao encontrada no Athos para orcamento ${orcamentoId}`);
        return { paid: false, idVenda: vendaId ?? null, valor: 0 };
      }

      let vendaRow: Row | null = null;

      // Busca direta por vendaId quando fornecido
      if (vendaId != null && Number.isFinite(Number(vendaId))) {
        const vendaIdCol = VENDA_ID_COLS.find((c) => vendaTable.columns.has(c) && isSafeIdentifier(c));
        if (vendaIdCol) {
          const res = await client.query(
            `SELECT * FROM "${vendaTable.tableName}" WHERE CAST("${vendaIdCol}" AS TEXT) = $1 LIMIT 1`,
            [String(vendaId)],
          );
          if (res.rows.length > 0) {
            vendaRow = res.rows[0] as Row;
          }
        }
      }

      // Fallback: busca por orcamentoId
      if (!vendaRow) {
        const orcCol = ORC_ID_COLS.find((c) => vendaTable.columns.has(c) && isSafeIdentifier(c));
        if (!orcCol) {
          this.logger.warn(`Tabela ${vendaTable.tableName} sem coluna de ligacao ao orcamento`);
          return { paid: false, idVenda: vendaId ?? null, valor: 0 };
        }
        const res = await client.query(
          `SELECT * FROM "${vendaTable.tableName}" WHERE CAST("${orcCol}" AS TEXT) = $1 ORDER BY CTID DESC LIMIT 1`,
          [orcamentoId],
        );
        if (res.rows.length > 0) {
          vendaRow = res.rows[0] as Row;
        }
      }

      if (!vendaRow) {
        this.logger.log(`Nenhuma venda encontrada para orcamento ${orcamentoId}`);
        return { paid: false, idVenda: vendaId ?? null, valor: 0 };
      }

      // Extrair idVenda da row
      const resolvedIdVenda =
        (() => {
          for (const col of VENDA_ID_COLS) {
            const v = vendaRow![col];
            if (v != null) return typeof v === "number" ? v : Number.isFinite(Number(v)) ? Number(v) : String(v);
          }
          return null;
        })() ?? vendaId ?? null;

      // Verificar situacao
      const situacaoCol = SITUACAO_COLS.find((c) => vendaRow![c] != null);
      const situacaoRaw = situacaoCol ? String(vendaRow![situacaoCol] ?? "").toUpperCase() : "";
      const paid = PAGO_KEYWORDS.some((kw) => situacaoRaw.includes(kw));

      this.logger.log(
        `Venda ${resolvedIdVenda} — situacao="${situacaoRaw}" paid=${paid} orcamento=${orcamentoId}`,
      );

      // Tentar buscar valor pago na tabela financeira
      let valor = 0;
      if (resolvedIdVenda != null) {
        try {
          const finTable = await findExistingTable(client, FIN_TABLES);
          if (finTable && isSafeIdentifier(finTable.tableName)) {
            const finVendaCol = VENDA_ID_COLS.find((c) => finTable.columns.has(c) && isSafeIdentifier(c));
            if (finVendaCol) {
              const finRes = await client.query(
                `SELECT * FROM "${finTable.tableName}" WHERE CAST("${finVendaCol}" AS TEXT) = $1`,
                [String(resolvedIdVenda)],
              );
              valor = (finRes.rows as Row[]).reduce(
                (acc, r) => acc + pickNumber(r, ["valorpago", "valor_pago", "valorquitado", "totalrecebido"], 0),
                0,
              );
            }
          }
        } catch (finErr) {
          this.logger.warn(`Falha ao buscar valor financeiro para venda ${resolvedIdVenda}: ${finErr}`);
        }
      }

      // Fallback: valor da venda
      if (valor === 0) {
        valor = pickNumber(vendaRow, ["valortotal", "valor", "totalvenda", "valorvenda"], 0);
      }

      return { paid, idVenda: resolvedIdVenda, valor };
    } catch (err) {
      this.logger.warn(
        `Falha ao verificar pagamento Athos para orcamento ${orcamentoId}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return { paid: false, idVenda: vendaId ?? null, valor: 0 };
    } finally {
      client?.release();
    }
  }

  async buscarClientePorId(clienteId: string | number): Promise<{
    id: string;
    name: string;
    type: "juridico" | "fisico";
    documento: string | null;
    endereco?: { logradouro: string; numero: string; bairro: string; cep: string; codigoMunicipio: string; uf: string } | null;
  } | null> {
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {

      // Busca endereço na tabela cliente_endereco (isolado para não quebrar o restante)
      // Colunas reais: logradouro, numero, bairro, cep, codigocidade, uf, tipologradouro
      let enderecoData: { logradouro: string; numero: string; bairro: string; cep: string; codigoMunicipio: string; uf: string } | null = null;
      try {
        const enderecoResult = await client.query(
          `SELECT tipologradouro, logradouro, numero, bairro, cep, codigocidade, uf
           FROM cliente_endereco WHERE idcliente = $1 ORDER BY idenderecocliente LIMIT 1`,
          [clienteId],
        );
        const enderecoRow = enderecoResult.rows[0] as Row | undefined;
        if (enderecoRow && pickString(enderecoRow, ["logradouro"])) {
          const tipo      = pickString(enderecoRow, ["tipologradouro"]);
          const logradouro = pickString(enderecoRow, ["logradouro"]);
          enderecoData = {
            logradouro:      tipo ? `${tipo} ${logradouro}` : logradouro,
            numero:          pickString(enderecoRow, ["numero"]) || "S/N",
            bairro:          pickString(enderecoRow, ["bairro"]) || "Centro",
            cep:             pickString(enderecoRow, ["cep"]).replace(/\D/g, ""),
            codigoMunicipio: pickString(enderecoRow, ["codigocidade"]) || "3520400",
            uf:              pickString(enderecoRow, ["uf"]) || "SP",
          };
        }
      } catch (err) {
        this.logger.warn(`cliente_endereco não encontrado para cliente ${clienteId}: ${err instanceof Error ? err.message : String(err)}`);
      }

      // Pessoa jurídica: nome + CNPJ
      const juridicoResult = await client.query(
        `SELECT nomefantasia, razaosocial, cnpj FROM cliente_juridico WHERE idcliente = $1 LIMIT 1`,
        [clienteId],
      );
      if (juridicoResult.rows.length > 0) {
        const row = juridicoResult.rows[0] as Row;
        const name = pickString(row, ["nomefantasia", "razaosocial"]);
        const documento = pickString(row, ["cnpj"]).replace(/\D/g, "") || null;
        if (name) return { id: String(clienteId), name, type: "juridico", documento, endereco: enderecoData };
      }

      // Pessoa física: nome + CPF
      const fisicoResult = await client.query(
        `SELECT nome, cpf FROM cliente_fisico WHERE idcliente = $1 LIMIT 1`,
        [clienteId],
      );
      if (fisicoResult.rows.length > 0) {
        const row = fisicoResult.rows[0] as Row;
        const name = pickString(row, ["nome", "nomecliente"]);
        const documento = pickString(row, ["cpf"]).replace(/\D/g, "") || null;
        if (name) return { id: String(clienteId), name, type: "fisico", documento, endereco: enderecoData };
      }

      return null;
    } catch (err) {
      this.logger.warn(`Falha ao buscar cliente ${clienteId} no Athos: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    } finally {
      client.release();
    }
  }

  async buscarDadosClienteContasReceber(idcliente: number): Promise<{
    idcliente: number;
    nome_cliente: string;
    telefone_completo: string | null;
    emailcliente: string | null;
    emailcobrancacliente: string | null;
    limitecredito: number;
    bloqueaprazo: string | null;
  } | null> {
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const result = await client.query(
        `SELECT c.idcliente,
          COALESCE(cf.nome, cj.nomefantasia, cj.razaosocial, 'Cliente #' || c.idcliente::text) AS nome_cliente,
          c.dddtelefoneempresa || c.telefoneempresa AS telefone_completo,
          c.emailcliente, c.emailcobrancacliente, c.limitecredito, c.bloqueaprazo
        FROM cliente c
        LEFT JOIN cliente_fisico cf ON cf.idcliente = c.idcliente
        LEFT JOIN cliente_juridico cj ON cj.idcliente = c.idcliente
        WHERE c.idcliente = $1`,
        [idcliente],
      );
      if (result.rows.length === 0) return null;
      const row = result.rows[0] as Row;
      return {
        idcliente: Number(row["idcliente"]),
        nome_cliente: pickString(row, ["nome_cliente"]) || `Cliente #${idcliente}`,
        telefone_completo: pickString(row, ["telefone_completo"]) || null,
        emailcliente: pickString(row, ["emailcliente"]) || null,
        emailcobrancacliente: pickString(row, ["emailcobrancacliente"]) || null,
        limitecredito: Number(row["limitecredito"]) || 0,
        bloqueaprazo: pickString(row, ["bloqueaprazo"]) || null,
      };
    } catch (err) {
      this.logger.warn(`Falha ao buscar dados cadastrais do cliente ${idcliente} no Athos: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    } finally {
      client.release();
    }
  }

  /** Resolve o nome de cada cliente em UMA unica consulta em lote (sem N+1). */
  async buscarNomesClientes(idclientes: number[]): Promise<Array<{ idcliente: number; nome_cliente: string }>> {
    const idsSanitizados = idclientes.filter((n) => Number.isInteger(n) && n > 0);
    if (idsSanitizados.length === 0) return [];

    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const result = await client.query(
        `SELECT c.idcliente,
          COALESCE(cf.nome, cj.nomefantasia, cj.razaosocial, 'Cliente #' || c.idcliente::text) AS nome_cliente
        FROM cliente c
        LEFT JOIN cliente_fisico cf ON cf.idcliente = c.idcliente
        LEFT JOIN cliente_juridico cj ON cj.idcliente = c.idcliente
        WHERE c.idcliente = ANY($1)`,
        [idsSanitizados],
      );
      return result.rows.map((row: Row) => {
        const idcliente = Number(row["idcliente"]);
        return {
          idcliente,
          nome_cliente: pickString(row, ["nome_cliente"]) || `Cliente #${idcliente}`,
        };
      });
    } catch (err) {
      this.logger.warn(`Falha ao buscar nomes em lote no Athos: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    } finally {
      client.release();
    }
  }

  /**
   * Fase 60 (somente leitura): resolve clientes do Athos por CPF/CNPJ em UMA consulta em lote.
   * Os documentos entram so como parametro $1 (= ANY), ja normalizados para 11/14 digitos; nunca
   * sao concatenados no SQL. Diferente de buscarNomesClientes, o erro PROPAGA: o chamador precisa
   * distinguir "sem cliente" de "Athos fora do ar". SQL compativel com PostgreSQL 9.0.5.
   */
  async buscarClientesPorDocumentos(
    documentos: string[],
  ): Promise<Array<{ documento: string; idcliente: number }>> {
    const validos: string[] = [];
    const vistos = new Set<string>();
    for (const bruto of documentos) {
      const digitos = String(bruto ?? "").replace(/\D/g, "");
      if (digitos.length !== 11 && digitos.length !== 14) continue;
      if (vistos.has(digitos)) continue;
      vistos.add(digitos);
      validos.push(digitos);
      if (validos.length >= 500) break;
    }
    if (validos.length === 0) return [];

    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const result = await client.query(
        `SELECT c.idcliente,
          REGEXP_REPLACE(COALESCE(cf.cpf, ''), '[^0-9]', '', 'g') AS cpf_digitos,
          REGEXP_REPLACE(COALESCE(cj.cnpj, ''), '[^0-9]', '', 'g') AS cnpj_digitos
        FROM cliente c
        LEFT JOIN cliente_fisico cf ON cf.idcliente = c.idcliente
        LEFT JOIN cliente_juridico cj ON cj.idcliente = c.idcliente
        WHERE REGEXP_REPLACE(COALESCE(cf.cpf, ''), '[^0-9]', '', 'g') = ANY($1)
           OR REGEXP_REPLACE(COALESCE(cj.cnpj, ''), '[^0-9]', '', 'g') = ANY($1)`,
        [validos],
      );
      const saida: Array<{ documento: string; idcliente: number }> = [];
      for (const row of result.rows as Row[]) {
        const idcliente = Number(row["idcliente"]);
        if (!Number.isInteger(idcliente) || idcliente <= 0) continue;
        const cpf = String(row["cpf_digitos"] ?? "");
        const cnpj = String(row["cnpj_digitos"] ?? "");
        const casados = new Set<string>();
        if (vistos.has(cpf)) casados.add(cpf);
        if (vistos.has(cnpj)) casados.add(cnpj);
        for (const documento of casados) saida.push({ documento, idcliente });
      }
      return saida;
    } finally {
      client.release();
    }
  }

  async buscarRelacaoOrcamentoVenda(idorcamento: number): Promise<{ idvenda: number | null }> {
    this.logger.log(`buscarRelacaoOrcamentoVenda: idorcamento=${idorcamento}`);
    const pool = this.getPool();
    let client: PoolClient | null = null;
    try {
      client = await pool.connect();
      const result = await client.query(
        'SELECT idvenda FROM relacao_orcamento_venda WHERE idorcamento = $1 ORDER BY idrelataocaorcamentovenda DESC LIMIT 1',
        [idorcamento],
      );
      if (result.rows.length === 0) {
        this.logger.log(`buscarRelacaoOrcamentoVenda: nenhuma venda encontrada para idorcamento=${idorcamento}`);
        return { idvenda: null };
      }
      const raw = result.rows[0].idvenda;
      const idvenda = typeof raw === 'number' && Number.isFinite(raw)
        ? raw
        : Number.isFinite(Number(raw)) ? Number(raw) : null;
      this.logger.log(`buscarRelacaoOrcamentoVenda: idorcamento=${idorcamento} -> idvenda=${idvenda}`);
      return { idvenda };
    } catch (error) {
      this.logger.warn(
        `buscarRelacaoOrcamentoVenda: erro para idorcamento=${idorcamento}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { idvenda: null };
    } finally {
      client?.release();
    }
  }

  /**
   * Cliente para a proposta comercial (Fase 55, D-14, D-25): razao social real, endereco por campo e contato.
   * Campo ausente ou em branco vira null; NUNCA aplica os valores de preenchimento de buscarClientes
   * (Centro, S/N, SP, 3520400). SELECT unico, parametrizado e somente leitura (PostgreSQL 9.0.5: sem LATERAL).
   */
  async buscarClienteParaProposta(idcliente: number): Promise<ClientePropostaDetalhe | null> {
    if (!Number.isSafeInteger(idcliente) || idcliente < 1 || idcliente > 2147483647) return null;
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const result = await client.query(
        `SELECT c.idcliente,
          cf.nome AS nome_fisico,
          cj.nomefantasia,
          cj.razaosocial,
          cf.cpf,
          cj.cnpj,
          ce.tipologradouro,
          ce.logradouro,
          ce.numero AS end_numero,
          ce.complemento,
          ce.bairro,
          ce.cidade,
          ce.uf,
          ce.cep,
          c.emailcliente,
          c.dddtelefoneempresa,
          c.telefoneempresa
        FROM cliente c
        LEFT JOIN cliente_fisico cf ON cf.idcliente = c.idcliente
        LEFT JOIN cliente_juridico cj ON cj.idcliente = c.idcliente
        LEFT JOIN (
          SELECT DISTINCT ON (idcliente)
            idcliente, tipologradouro, logradouro, numero, complemento, bairro, cidade, uf, cep
          FROM cliente_endereco
          WHERE idcliente = $1
          ORDER BY idcliente, idenderecocliente
        ) ce ON ce.idcliente = c.idcliente
        WHERE c.idcliente = $1`,
        [idcliente],
      );
      const row = result.rows[0] as Row | undefined;
      if (!row) return null;

      const texto = (chave: string): string | null => {
        const v = row[chave];
        if (v === null || v === undefined) return null;
        const t = String(v).trim();
        return t === "" ? null : t;
      };
      const digitos = (chave: string): string | null => {
        const t = texto(chave);
        const d = t ? t.replace(/\D/g, "") : "";
        return d === "" ? null : d;
      };

      const nomeFisico = texto("nome_fisico");
      const isFisico = nomeFisico !== null;
      const tipoLogradouro = texto("tipologradouro");
      const logradouroBruto = texto("logradouro");
      const logradouro = logradouroBruto
        ? tipoLogradouro
          ? `${tipoLogradouro} ${logradouroBruto}`
          : logradouroBruto
        : null;
      const endereco = {
        logradouro,
        numero: texto("end_numero"),
        complemento: texto("complemento"),
        bairro: texto("bairro"),
        cidade: texto("cidade"),
        uf: texto("uf"),
        cep: digitos("cep"),
      };
      const temEndereco = Object.values(endereco).some((v) => v !== null);

      const ddd = digitos("dddtelefoneempresa");
      const numeroTelefone = texto("telefoneempresa");
      const telefone = numeroTelefone ? (ddd ? `${ddd}${numeroTelefone}` : numeroTelefone) : null;

      return {
        idcliente: Number(row["idcliente"]),
        tipoPessoa: isFisico ? "fisico" : "juridico",
        razaoSocial: isFisico ? nomeFisico : texto("razaosocial"),
        nomeFantasia: isFisico ? null : texto("nomefantasia"),
        documento: isFisico ? digitos("cpf") : digitos("cnpj"),
        endereco: temEndereco ? endereco : null,
        email: texto("emailcliente"),
        telefone,
      };
    } catch (err) {
      this.logger.warn(
        `Falha ao buscar cliente ${idcliente} para proposta no Athos: ${err instanceof Error ? err.message : String(err)}`,
      );
      throw new InternalServerErrorException("Erro ao buscar cliente no Athos. Tente novamente.");
    } finally {
      client.release();
    }
  }

  async buscarClientes(params: {
    nome?: string;
    documento?: string;
    idcliente?: number | string;
    page?: number;
    take?: number;
  }): Promise<{
    total: number;
    page: number;
    take: number;
    items: Array<{
      idcliente: number;
      tipoPessoa: "fisico" | "juridico";
      nome: string;
      /** Razao social real (juridico) ou o proprio nome (fisico); aditivo, nao substitui nome (Fase 55, D-25). */
      razaoSocial: string | null;
      documento: string | null;
      endereco: {
        logradouro: string;
        numero: string;
        bairro: string;
        cep: string;
        codigoMunicipio: string;
        uf: string;
      } | null;
    }>;
  }> {
    const take = Math.min(Math.max(1, Number(params.take ?? 20) || 20), 50);
    const page = Math.max(1, Number(params.page ?? 1) || 1);
    const offset = (page - 1) * take;

    const nomeFilter = params.nome?.trim();
    const documentoFilter = params.documento?.replace(/\D/g, "") || undefined;
    const idclienteFilter = params.idcliente != null ? Number(params.idcliente) : undefined;

    const hasFiltro =
      (nomeFilter && nomeFilter.length >= 3) ||
      (documentoFilter && documentoFilter.length > 0) ||
      (idclienteFilter != null && Number.isFinite(idclienteFilter) && idclienteFilter > 0);

    if (!hasFiltro) {
      throw new BadRequestException(
        "Informe ao menos um filtro: nome (min 3 caracteres), documento (CPF/CNPJ) ou idcliente.",
      );
    }

    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const conditions: string[] = [];
      const qParams: (string | number)[] = [];
      let idx = 1;

      if (idclienteFilter != null && Number.isFinite(idclienteFilter) && idclienteFilter > 0) {
        conditions.push(`c.idcliente = $${idx++}`);
        qParams.push(idclienteFilter);
      } else {
        if (documentoFilter) {
          conditions.push(
            `(REGEXP_REPLACE(COALESCE(cf.cpf, ''), '[^0-9]', '', 'g') = $${idx} OR REGEXP_REPLACE(COALESCE(cj.cnpj, ''), '[^0-9]', '', 'g') = $${idx})`,
          );
          qParams.push(documentoFilter);
          idx++;
        }
        if (nomeFilter && nomeFilter.length >= 3) {
          conditions.push(
            `(cf.nome ILIKE $${idx} OR cj.nomefantasia ILIKE $${idx} OR cj.razaosocial ILIKE $${idx})`,
          );
          qParams.push(`%${nomeFilter}%`);
          idx++;
        }
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
      const baseJoins = `
        FROM cliente c
        LEFT JOIN cliente_fisico cf ON cf.idcliente = c.idcliente
        LEFT JOIN cliente_juridico cj ON cj.idcliente = c.idcliente
        LEFT JOIN (
          SELECT DISTINCT ON (idcliente)
            idcliente, tipologradouro, logradouro, numero, bairro, cep, codigocidade, uf
          FROM cliente_endereco
          ORDER BY idcliente, idenderecocliente
        ) ce ON ce.idcliente = c.idcliente
        ${whereClause}
      `;

      const countResult = await client.query(`SELECT COUNT(*) AS total ${baseJoins}`, qParams);
      const total = Number(countResult.rows[0]?.total ?? 0);

      const dataResult = await client.query(
        `SELECT
          c.idcliente,
          cf.nome AS nome_fisico,
          cj.nomefantasia,
          cj.razaosocial,
          cf.cpf,
          cj.cnpj,
          ce.tipologradouro,
          ce.logradouro,
          ce.numero AS end_numero,
          ce.bairro,
          ce.cep,
          ce.codigocidade,
          ce.uf
        ${baseJoins}
        ORDER BY c.idcliente
        LIMIT $${idx} OFFSET $${idx + 1}`,
        [...qParams, take, offset],
      );

      const items = (dataResult.rows as Row[]).map((row) => {
        const isFisico = !!pickString(row, ["nome_fisico"]);
        const nome = isFisico
          ? pickString(row, ["nome_fisico"])
          : pickString(row, ["nomefantasia", "razaosocial"]);
        const documento = isFisico
          ? pickString(row, ["cpf"]).replace(/\D/g, "") || null
          : pickString(row, ["cnpj"]).replace(/\D/g, "") || null;

        let endereco: {
          logradouro: string;
          numero: string;
          bairro: string;
          cep: string;
          codigoMunicipio: string;
          uf: string;
        } | null = null;
        const logradouro = pickString(row, ["logradouro"]);
        if (logradouro) {
          const tipo = pickString(row, ["tipologradouro"]);
          endereco = {
            logradouro: tipo ? `${tipo} ${logradouro}` : logradouro,
            numero: pickString(row, ["end_numero"]) || "S/N",
            bairro: pickString(row, ["bairro"]) || "Centro",
            cep: pickString(row, ["cep"]).replace(/\D/g, ""),
            codigoMunicipio: pickString(row, ["codigocidade"]) || "3520400",
            uf: pickString(row, ["uf"]) || "SP",
          };
        }

        return {
          idcliente: Number(row["idcliente"]),
          tipoPessoa: (isFisico ? "fisico" : "juridico") as "fisico" | "juridico",
          nome,
          razaoSocial: (isFisico ? pickString(row, ["nome_fisico"]) : pickString(row, ["razaosocial"])) || null,
          documento,
          endereco,
        };
      });

      this.logger.log(
        `[Athos-busca] nome="${nomeFilter ?? ""}" doc="${documentoFilter ?? ""}" idcliente=${idclienteFilter ?? ""} → ${total} resultado(s) page=${page} take=${take}`,
      );
      return { total, page, take, items };
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      this.logger.warn(
        `Falha ao buscar clientes no Athos: ${err instanceof Error ? err.message : String(err)}`,
      );
      throw new InternalServerErrorException("Erro ao buscar clientes no Athos. Tente novamente.");
    } finally {
      client.release();
    }
  }

  async buscarVendaCaixa(idvenda: number): Promise<{ numeroordem: string | null; isCaixa: boolean }> {
    const pool = this.getPool();
    const client = await pool.connect();
    try {
      const result = await client.query<{ numeroordem: string | null; idcaixamovimento: number | null }>(
        "SELECT numeroordem, idcaixamovimento FROM venda WHERE idvenda = $1 LIMIT 1",
        [idvenda],
      );
      const row = result.rows[0];
      if (!row) return { numeroordem: null, isCaixa: false };
      return {
        numeroordem: row.numeroordem?.trim() || String(idvenda),
        isCaixa: row.idcaixamovimento != null,
      };
    } catch (err) {
      this.logger.warn(`buscarVendaCaixa idvenda=${idvenda}: ${err instanceof Error ? err.message : String(err)}`);
      return { numeroordem: null, isCaixa: false };
    } finally {
      client.release();
    }
  }

  async criarContaPagar(dto: CreateContaPagarDto): Promise<{ idcontapagar: number }> {
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      await client.query("BEGIN");
      const candidates = [
        "conta_pagar",
        "contaspagar",
        "contas_pagar",
        "contasapagar",
        "conta_pagar_fornecedor",
      ];
      const table = await findExistingTable(client, candidates);
      if (!table || !isSafeIdentifier(table.tableName)) {
        throw new NotFoundException("Tabela de contas a pagar nao encontrada");
      }

      const idColumn = resolveContaPagarIdColumn(table.columns);
      if (!idColumn) {
        throw new InternalServerErrorException("Tabela de contas a pagar sem coluna identificadora reconhecida");
      }

      const { insertColumns, valueExpressions, params } = buildContaPagarInsertParts(
        table.columns,
        dto as unknown as Record<string, unknown>,
      );
      if (insertColumns.length === 0) {
        throw new BadRequestException("Nenhum campo valido informado para criar conta a pagar");
      }

      const nextId = await allocateNextContaPagarId(client, table.tableName, idColumn);
      const insertColumnsWithId = [`"${idColumn}"`, ...insertColumns];
      const valueExpressionsWithId = [
        "$1",
        ...valueExpressions.map((expression) => expression.replace(/\$(\d+)/g, (_, index) => `$${Number(index) + 1}`)),
      ];
      const paramsWithId = [nextId, ...params];

      const result = await client.query<{ idcontapagar: number }>(
        `INSERT INTO "${table.tableName}" (${insertColumnsWithId.join(", ")})
         VALUES (${valueExpressionsWithId.join(", ")})
         RETURNING "${idColumn}" as "idcontapagar"`,
        paramsWithId,
      );
      await client.query("COMMIT");
      const idcontapagar = result.rows[0].idcontapagar;
      this.logger.log(`[Athos] conta_pagar criada: idcontapagar=${idcontapagar}`);
      return { idcontapagar };
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // noop
      }
      this.logger.error(`Erro ao criar conta a pagar no Athos: ${error}`);
      if (error instanceof BadRequestException || error instanceof InternalServerErrorException || error instanceof NotFoundException) throw error;
      throw new InternalServerErrorException("Erro ao criar conta a pagar no Athos");
    } finally {
      client.release();
    }
  }

  async updateContaPagar(idcontapagar: number, dto: UpdateContaPagarDto) {
    if (!Number.isInteger(idcontapagar) || idcontapagar <= 0) {
      throw new BadRequestException("idcontapagar invalido");
    }

    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      await client.query("BEGIN");

      const candidates = [
        "conta_pagar",
        "contaspagar",
        "contas_pagar",
        "contasapagar",
        "conta_pagar_fornecedor",
      ];
      const table = await findExistingTable(client, candidates);
      if (!table || !isSafeIdentifier(table.tableName)) {
        throw new NotFoundException("Tabela de contas a pagar nao encontrada");
      }

      const idColumn = resolveContaPagarIdColumn(table.columns);
      if (!idColumn) {
        throw new InternalServerErrorException("Tabela de contas a pagar sem coluna identificadora reconhecida");
      }

      const { assignments, params } = buildContaPagarUpdateParts(
        table.columns,
        dto as unknown as Record<string, unknown>,
      );
      if (assignments.length === 0) {
        throw new BadRequestException("Nenhum campo valido informado para atualizacao");
      }

      params.push(String(idcontapagar));
      const result = await client.query<Row>(
        `UPDATE "${table.tableName}"
            SET ${assignments.join(", ")}
          WHERE CAST("${idColumn}" AS TEXT) = $${params.length}
          RETURNING *`,
        params,
      );

      if (result.rows.length === 0) {
        throw new NotFoundException("Conta a pagar nao encontrada no Athos");
      }

      const contaAtualizada = mapContaPagarRow(result.rows[0]);
      const statusAtualizado = String(contaAtualizada.statusconta ?? "").toUpperCase();

      if (statusAtualizado === "PAG") {
        const idFuncionario = pickIntFromUnknown(dto.idfuncionario ?? contaAtualizada.idfuncionario);
        const valorSaida = pickNumberFromUnknown(dto.valorpago ?? contaAtualizada.valorpago ?? contaAtualizada.valorconta);

        if (!idFuncionario || idFuncionario <= 0) {
          throw new BadRequestException("idfuncionario obrigatorio para liquidacao de pagamento");
        }

        if (valorSaida === null || valorSaida <= 0) {
          throw new BadRequestException("valorpago ou valorconta obrigatorio para liquidacao de pagamento");
        }

        const livroTable = await findExistingTable(client, ["livro_registro_io", "livroregistroio"]);
        if (!livroTable || !isSafeIdentifier(livroTable.tableName)) {
          throw new NotFoundException("Tabela livro_registro_io nao encontrada");
        }

        const livroIdContaPagarColumn = ["idcontapagar", "id_contapagar"].find(
          (column) => livroTable.columns.has(column) && isSafeIdentifier(column),
        );
        const livroIdLivroRegistroColumn = ["idlivroregistro", "id_livro_registro"].find(
          (column) => livroTable.columns.has(column) && isSafeIdentifier(column),
        );
        const livroIdFuncionarioColumn = ["idfuncionario", "id_funcionario"].find(
          (column) => livroTable.columns.has(column) && isSafeIdentifier(column),
        );
        const livroValorSaidaColumn = ["valorsaida", "valor_saida"].find(
          (column) => livroTable.columns.has(column) && isSafeIdentifier(column),
        );
        const livroDataDocumentoColumn = ["datadocumento", "data_documento"].find(
          (column) => livroTable.columns.has(column) && isSafeIdentifier(column),
        );
        const livroDataLancamentoColumn = ["datalancamento", "data_lancamento"].find(
          (column) => livroTable.columns.has(column) && isSafeIdentifier(column),
        );
        const livroHoraLancamentoColumn = ["horalancamento", "hora_lancamento"].find(
          (column) => livroTable.columns.has(column) && isSafeIdentifier(column),
        );
        const livroDescricaoColumn = ["descricao"].find(
          (column) => livroTable.columns.has(column) && isSafeIdentifier(column),
        );
        const livroNumeroDocumentoColumn = ["numerodocumento", "numero_documento", "numerodoc"].find(
          (column) => livroTable.columns.has(column) && isSafeIdentifier(column),
        );
        const livroTipoPagamentoColumn = ["tipopagamento", "tipo_pagamento"].find(
          (column) => livroTable.columns.has(column) && isSafeIdentifier(column),
        );
        const livroObservacaoColumn = ["observacao"].find(
          (column) => livroTable.columns.has(column) && isSafeIdentifier(column),
        );
        const livroIdOrigemLancamentoColumn = ["idorigemlancamento", "id_origem_lancamento"].find(
          (column) => livroTable.columns.has(column) && isSafeIdentifier(column),
        );
        const livroIdRevendaColumn = ["idrevenda", "id_revenda"].find(
          (column) => livroTable.columns.has(column) && isSafeIdentifier(column),
        );
        const livroSincronizadoColumn = ["sincronizado"].find(
          (column) => livroTable.columns.has(column) && isSafeIdentifier(column),
        );
        const livroTransferenciaColumn = ["transferencia"].find(
          (column) => livroTable.columns.has(column) && isSafeIdentifier(column),
        );
        const livroHistoryCodeColumn = ["history_code"].find(
          (column) => livroTable.columns.has(column) && isSafeIdentifier(column),
        );
        const livroTransactionIdColumn = ["transaction_id"].find(
          (column) => livroTable.columns.has(column) && isSafeIdentifier(column),
        );

        if (!livroIdContaPagarColumn || !livroIdFuncionarioColumn || !livroValorSaidaColumn) {
          throw new InternalServerErrorException("Tabela livro_registro_io sem colunas obrigatorias para liquidacao");
        }

        const livroColumns = [`"${livroIdContaPagarColumn}"`, `"${livroIdFuncionarioColumn}"`, `"${livroValorSaidaColumn}"`];
        const livroValues = [`$1`, `$2`, `$3`];
        const livroParams: unknown[] = [idcontapagar, idFuncionario, valorSaida];

        if (livroIdLivroRegistroColumn) {
          const livroRegistroSelecionado = await resolveLivroRegistroIdForLiquidacao(client, dto, contaAtualizada);
          livroColumns.push(`"${livroIdLivroRegistroColumn}"`);
          livroValues.push(`$${livroParams.length + 1}`);
          livroParams.push(livroRegistroSelecionado);
        }

        const dataPagamento = String(contaAtualizada.datapagamento ?? "").trim();
        if (livroDataDocumentoColumn && dataPagamento) {
          livroColumns.push(`"${livroDataDocumentoColumn}"`);
          livroValues.push(`CAST($${livroParams.length + 1} AS date)`);
          livroParams.push(dataPagamento);
        }

        if (livroDataLancamentoColumn && dataPagamento) {
          livroColumns.push(`"${livroDataLancamentoColumn}"`);
          livroValues.push(`CAST($${livroParams.length + 1} AS date)`);
          livroParams.push(dataPagamento);
        }

        if (livroHoraLancamentoColumn) {
          const horaAtual = new Date().toTimeString().slice(0, 8);
          livroColumns.push(`"${livroHoraLancamentoColumn}"`);
          livroValues.push(`CAST($${livroParams.length + 1} AS time)`);
          livroParams.push(horaAtual);
        }

        if (livroDescricaoColumn) {
          livroColumns.push(`"${livroDescricaoColumn}"`);
          livroValues.push(`$${livroParams.length + 1}`);
          livroParams.push("Baixa automatica via PATCH Athos");
        }

        if (livroObservacaoColumn) {
          livroColumns.push(`"${livroObservacaoColumn}"`);
          livroValues.push(`$${livroParams.length + 1}`);
          livroParams.push(String(contaAtualizada.observacao ?? "").trim() || "Pagamento liquidado automaticamente");
        }

        if (livroNumeroDocumentoColumn) {
          livroColumns.push(`"${livroNumeroDocumentoColumn}"`);
          livroValues.push(`$${livroParams.length + 1}`);
          livroParams.push("DINHEIRO");
        }

        if (livroTipoPagamentoColumn) {
          livroColumns.push(`"${livroTipoPagamentoColumn}"`);
          livroValues.push(`$${livroParams.length + 1}`);
          livroParams.push("Dinheiro");
        }

        if (livroIdOrigemLancamentoColumn) {
          livroColumns.push(`"${livroIdOrigemLancamentoColumn}"`);
          livroValues.push(`$${livroParams.length + 1}`);
          livroParams.push(11305);
        }

        if (livroIdRevendaColumn) {
          livroColumns.push(`"${livroIdRevendaColumn}"`);
          livroValues.push(`$${livroParams.length + 1}`);
          livroParams.push(null);
        }

        if (livroSincronizadoColumn) {
          livroColumns.push(`"${livroSincronizadoColumn}"`);
          livroValues.push(`$${livroParams.length + 1}`);
          livroParams.push(false);
        }

        if (livroTransferenciaColumn) {
          livroColumns.push(`"${livroTransferenciaColumn}"`);
          livroValues.push(`$${livroParams.length + 1}`);
          livroParams.push(false);
        }

        if (livroHistoryCodeColumn) {
          livroColumns.push(`"${livroHistoryCodeColumn}"`);
          livroValues.push(`$${livroParams.length + 1}`);
          livroParams.push(null);
        }

        if (livroTransactionIdColumn) {
          livroColumns.push(`"${livroTransactionIdColumn}"`);
          livroValues.push(`$${livroParams.length + 1}`);
          livroParams.push(null);
        }

        await client.query(
          `INSERT INTO "${livroTable.tableName}" (${livroColumns.join(", ")}) VALUES (${livroValues.join(", ")})`,
          livroParams,
        );
      }

      await client.query("COMMIT");

      return contaAtualizada;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // noop
      }
      this.logger.error(`Erro ao atualizar conta a pagar no Athos: ${error}`);
      if (error instanceof BadRequestException || error instanceof InternalServerErrorException || error instanceof NotFoundException) throw error;
      throw new InternalServerErrorException("Erro ao atualizar conta a pagar no Athos");
    } finally {
      client.release();
    }
  }

  async anexarContaPagar(input: {
    idcontapagar: number;
    file: AthosAttachmentFile;
    idfuncionario?: number;
  }): Promise<{ idanexo: number; idcontapagar: number; arquivo: string; caminhoanexo: string }> {
    const { idcontapagar, file, idfuncionario } = input;

    if (!Number.isInteger(idcontapagar) || idcontapagar <= 0) {
      throw new BadRequestException("idcontapagar invalido");
    }

    if (!file?.buffer || !file.originalname) {
      throw new BadRequestException("Arquivo obrigatorio");
    }

    const pool = this.getPool();
    let client: PoolClient | null = null;
    let writtenFilePath: string | null = null;
    let writtenViaSMB = false;
    let storageMode = "unknown";
    let writeFullPath = "";
    let dbFullPath = "";
    let fileName = "";

    try {
      client = await pool.connect();

      const contaPagarTable = await findExistingTable(client, [
        "conta_pagar",
        "contaspagar",
        "contas_pagar",
        "contasapagar",
        "conta_pagar_fornecedor",
      ]);

      if (!contaPagarTable || !isSafeIdentifier(contaPagarTable.tableName)) {
        throw new NotFoundException("Tabela de contas a pagar nao encontrada");
      }

      const contaPagarIdColumn = ["idcontapagar", "id_contapagar", "id"].find(
        (column) => contaPagarTable.columns.has(column) && isSafeIdentifier(column),
      );

      if (!contaPagarIdColumn) {
        throw new InternalServerErrorException("Tabela de contas a pagar sem coluna identificadora reconhecida");
      }

      const contaPagarResult = await client.query(
        `SELECT 1 FROM "${contaPagarTable.tableName}" WHERE CAST("${contaPagarIdColumn}" AS TEXT) = $1 LIMIT 1`,
        [String(idcontapagar)],
      );

      if (contaPagarResult.rows.length === 0) {
        throw new NotFoundException("Conta a pagar nao encontrada no Athos");
      }

      const anexoTable = await findExistingTable(client, ["anexo", "anexos"]);
      if (!anexoTable || !isSafeIdentifier(anexoTable.tableName)) {
        throw new NotFoundException("Tabela de anexos nao encontrada no Athos");
      }

      const idAnexoColumn = ["idanexo", "id_anexo", "id"].find(
        (column) => anexoTable.columns.has(column) && isSafeIdentifier(column),
      );
      const caminhoColumn = ["caminhoanexo", "caminho_anexo", "caminho"].find(
        (column) => anexoTable.columns.has(column) && isSafeIdentifier(column),
      );
      const arquivoColumn = ["arquivo", "nomearquivo", "nome_arquivo"].find(
        (column) => anexoTable.columns.has(column) && isSafeIdentifier(column),
      );
      const funcionarioColumn = ["idfuncionario", "id_funcionario"].find(
        (column) => anexoTable.columns.has(column) && isSafeIdentifier(column),
      );
      const clienteHistoricoColumn = ["idclientehistorico", "id_clientehistorico", "idcliente_historico"].find(
        (column) => anexoTable.columns.has(column) && isSafeIdentifier(column),
      );
      const contaPagarColumn = ["idcontapagar", "id_contapagar"].find(
        (column) => anexoTable.columns.has(column) && isSafeIdentifier(column),
      );

      if (!idAnexoColumn || !caminhoColumn || !arquivoColumn || !funcionarioColumn || !clienteHistoricoColumn || !contaPagarColumn) {
        throw new InternalServerErrorException("Tabela de anexos sem colunas obrigatorias para upload");
      }

      const { writeDirectoryPath, writeFullPath: computedWriteFullPath, dbFullPath: computedDbFullPath, fileName: computedFileName } =
        buildContaPagarAnexoPaths(idcontapagar, file.originalname);

      writeFullPath = computedWriteFullPath;
      dbFullPath = computedDbFullPath;
      fileName = computedFileName;
      storageMode = !hasSmbMountPath() && isSmbEnabled() ? "smb2" : hasSmbMountPath() ? "mount" : "local";

      if (!hasSmbMountPath() && isSmbEnabled()) {
        await smbWriteContaPagarFile(idcontapagar, fileName, file.buffer);
        writtenFilePath = fileName;
        writtenViaSMB = true;
      } else {
        await mkdir(writeDirectoryPath, { recursive: true });
        await writeFile(writeFullPath, file.buffer);
        writtenFilePath = writeFullPath;
      }

      this.logger.log(
        `[Athos] anexarContaPagar: idcontapagar=${idcontapagar} arquivo=${fileName} modo=${storageMode} writePath=${writeFullPath} dbPath=${dbFullPath}`,
      );

      const result = await client.query<{ idanexo: number }>(
        `INSERT INTO "${anexoTable.tableName}"
           ("${funcionarioColumn}", "${caminhoColumn}", "${arquivoColumn}", "${clienteHistoricoColumn}", "${contaPagarColumn}")
         VALUES ($1, $2, $3, $4, $5)
         RETURNING "${idAnexoColumn}" as "idanexo"`,
        [
          idfuncionario ?? 1,
          dbFullPath,  // UNC path para o Athos ERP abrir no Windows
          fileName,
          DEFAULT_ATHOS_ANEXO_IDCLIENTEHISTORICO,
          idcontapagar,
        ],
      );

      return {
        idanexo: Number(result.rows[0].idanexo),
        idcontapagar,
        arquivo: fileName,
        caminhoanexo: dbFullPath,  // UNC retornado na resposta
      };
    } catch (error) {
      if (writtenFilePath) {
        if (writtenViaSMB) {
          await smbUnlinkContaPagarFile(idcontapagar, writtenFilePath).catch(() => undefined);
        } else {
          await unlink(writtenFilePath).catch(() => undefined);
        }
      }

      const smbDetails = getSmbDebugInfo();
      this.logger.error(
        `Erro ao anexar conta a pagar no Athos: modo=${storageMode} idcontapagar=${idcontapagar} arquivo=${fileName || "<nao-gerado>"} writePath=${writeFullPath || "<nao-definido>"} dbPath=${dbFullPath || "<nao-definido>"} smbShare=${smbDetails.share} smbDomain=${smbDetails.domain} smbUser=${smbDetails.userMasked} causa=${String(error)}`,
      );
      if (
        error instanceof BadRequestException ||
        error instanceof InternalServerErrorException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }
      throw new InternalServerErrorException("Erro ao anexar conta a pagar no Athos");
    } finally {
      client?.release();
    }
  }

  /**
   * Agregados fiscais do dashboard de Contas a Receber (D-02, D-07, D-09).
   *
   * Os campos `aging`, `a_vencer`, `total_recebido_mes` e `taxa_inadimplencia`
   * sao SEMPRE calculados sobre TODA a carteira em aberto
   * (`statusconta IN ('AVC','VEN')`), independentemente do `statusFiltro`
   * recebido — sao a foto fiscal completa da carteira, nao uma visao filtrada
   * como a consulta principal de `clientes` (que respeita `statusFiltro` e tem
   * limite de 100 linhas).
   *
   * `taxa_inadimplencia` vem de dois `COUNT(DISTINCT ...)` sem limite — nunca
   * do array `clientes`, que e limitado a 100 linhas (decisao D-08 de
   * 2026-05-21 registrada em STATE.md).
   */
  async buscarDashboardContasReceber(statusFiltro?: string): Promise<{
    summary: {
      total_a_receber: number;
      total_atrasado: number;
      total_clientes_devedores: number;
      total_recebido_mes: number;
      taxa_inadimplencia: number;
      aging: {
        d1_30: number;
        d31_60: number;
        d61_90: number;
        d90_mais: number;
      };
      a_vencer: {
        d7: number;
        d15: number;
        d30: number;
      };
    };
    clientes: Array<{
      idcliente: number;
      nome_cliente: string;
      telefone_completo: string | null;
      emailcliente: string | null;
      emailcobrancacliente: string | null;
      limitecredito: number;
      bloqueaprazo: string | null;
      total_devido: number;
      total_atrasado: number;
      titulos_pendentes: number;
      maior_atraso_dias: number | null;
      total_pago: number | null;
    }>;
  }> {
    this.logger.log("buscarDashboardContasReceber: iniciando consulta agregada de contas a receber");
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const result = await client.query(`
        SELECT
            c.idcliente,
            COALESCE(cf.nome, cj.nomefantasia, cj.razaosocial, 'Cliente #' || c.idcliente::text) AS nome_cliente,
            c.dddtelefoneempresa || c.telefoneempresa AS telefone_completo,
            c.emailcliente,
            c.emailcobrancacliente,
            c.limitecredito,
            c.bloqueaprazo,
            SUM(cr.valor) AS total_devido,
            SUM(CASE WHEN TRIM(cr.statusconta) = 'VEN' THEN cr.valor ELSE 0 END) AS total_atrasado,
            COUNT(cr.idcontareceber) AS titulos_pendentes,
            MAX(CASE WHEN TRIM(cr.statusconta) = 'VEN' THEN CURRENT_DATE - cr.datavencimento::date END) AS maior_atraso_dias
        FROM cliente c
        INNER JOIN conta_receber cr ON c.idcliente = cr.idcliente
        LEFT JOIN cliente_fisico cf ON cf.idcliente = c.idcliente
        LEFT JOIN cliente_juridico cj ON cj.idcliente = c.idcliente
        WHERE TRIM(cr.statusconta) = ANY($1)
        GROUP BY c.idcliente, cf.nome, cj.nomefantasia, cj.razaosocial,
                 c.dddtelefoneempresa, c.telefoneempresa, c.emailcliente,
                 c.emailcobrancacliente, c.limitecredito, c.bloqueaprazo
        ORDER BY total_atrasado DESC NULLS LAST, total_devido DESC
        LIMIT 100
      `, [statusFiltro ? [statusFiltro] : ["AVC", "VEN"]]);

      const clientes = (result.rows as Row[]).map((row) => {
        const telefone = row["telefone_completo"];
        const telefoneFull =
          typeof telefone === "string" && telefone.trim() ? telefone.trim() : null;

        const email = row["emailcliente"];
        const emailcobranca = row["emailcobrancacliente"];
        const bloqueaprazo = row["bloqueaprazo"];

        return {
          idcliente: Number(row["idcliente"]),
          nome_cliente: typeof row["nome_cliente"] === "string" ? row["nome_cliente"] : String(row["idcliente"]),
          telefone_completo: telefoneFull,
          emailcliente: typeof email === "string" && email.trim() ? email.trim() : null,
          emailcobrancacliente:
            typeof emailcobranca === "string" && emailcobranca.trim() ? emailcobranca.trim() : null,
          limitecredito: Number(row["limitecredito"] ?? 0),
          bloqueaprazo: typeof bloqueaprazo === "string" && bloqueaprazo.trim() ? bloqueaprazo.trim() : null,
          total_devido: Number(row["total_devido"] ?? 0),
          total_atrasado: Number(row["total_atrasado"] ?? 0),
          titulos_pendentes: Number(row["titulos_pendentes"] ?? 0),
          maior_atraso_dias:
            row["maior_atraso_dias"] != null ? Number(row["maior_atraso_dias"]) : null,
          // Preenchido pela 4a consulta (total pago historico); null = nao calculado.
          total_pago: null as number | null,
        };
      });

      const summaryLegado = {
        total_a_receber: clientes.reduce((acc, c) => acc + c.total_devido, 0),
        total_atrasado: clientes.reduce((acc, c) => acc + (c.total_atrasado ?? 0), 0),
        total_clientes_devedores: clientes.length,
      };

      let total_recebido_mes = 0;
      let taxa_inadimplencia = 0;
      let aging = { d1_30: 0, d31_60: 0, d61_90: 0, d90_mais: 0 };
      let a_vencer = { d7: 0, d15: 0, d30: 0 };

      try {
        const agregadosResult = await client.query(`
          SELECT
            SUM(CASE WHEN TRIM(cr.statusconta) = 'VEN' AND (CURRENT_DATE - cr.datavencimento::date) BETWEEN 1 AND 30 THEN cr.valor ELSE 0 END) AS aging_1_30,
            SUM(CASE WHEN TRIM(cr.statusconta) = 'VEN' AND (CURRENT_DATE - cr.datavencimento::date) BETWEEN 31 AND 60 THEN cr.valor ELSE 0 END) AS aging_31_60,
            SUM(CASE WHEN TRIM(cr.statusconta) = 'VEN' AND (CURRENT_DATE - cr.datavencimento::date) BETWEEN 61 AND 90 THEN cr.valor ELSE 0 END) AS aging_61_90,
            SUM(CASE WHEN TRIM(cr.statusconta) = 'VEN' AND (CURRENT_DATE - cr.datavencimento::date) > 90 THEN cr.valor ELSE 0 END) AS aging_90_mais,
            SUM(CASE WHEN TRIM(cr.statusconta) = 'AVC' AND (cr.datavencimento::date - CURRENT_DATE) BETWEEN 0 AND 7 THEN cr.valor ELSE 0 END) AS a_vencer_7d,
            SUM(CASE WHEN TRIM(cr.statusconta) = 'AVC' AND (cr.datavencimento::date - CURRENT_DATE) BETWEEN 0 AND 15 THEN cr.valor ELSE 0 END) AS a_vencer_15d,
            SUM(CASE WHEN TRIM(cr.statusconta) = 'AVC' AND (cr.datavencimento::date - CURRENT_DATE) BETWEEN 0 AND 30 THEN cr.valor ELSE 0 END) AS a_vencer_30d,
            COUNT(DISTINCT CASE WHEN TRIM(cr.statusconta) = 'VEN' THEN cr.idcliente END) AS clientes_inadimplentes,
            COUNT(DISTINCT cr.idcliente) AS clientes_com_titulo_aberto
          FROM conta_receber cr
          WHERE TRIM(cr.statusconta) IN ('AVC', 'VEN')
        `);
        const agregadosRow = (agregadosResult.rows as Row[])[0] ?? {};

        aging = {
          d1_30: Number(agregadosRow["aging_1_30"] ?? 0),
          d31_60: Number(agregadosRow["aging_31_60"] ?? 0),
          d61_90: Number(agregadosRow["aging_61_90"] ?? 0),
          d90_mais: Number(agregadosRow["aging_90_mais"] ?? 0),
        };
        a_vencer = {
          d7: Number(agregadosRow["a_vencer_7d"] ?? 0),
          d15: Number(agregadosRow["a_vencer_15d"] ?? 0),
          d30: Number(agregadosRow["a_vencer_30d"] ?? 0),
        };

        const clientesInadimplentes = Number(agregadosRow["clientes_inadimplentes"] ?? 0);
        const clientesComTituloAberto = Number(agregadosRow["clientes_com_titulo_aberto"] ?? 0);
        taxa_inadimplencia =
          clientesComTituloAberto > 0
            ? Number(((clientesInadimplentes / clientesComTituloAberto) * 100).toFixed(2))
            : 0;
      } catch (error) {
        this.logger.warn(
          `buscarDashboardContasReceber: falha ao calcular aging/a_vencer/taxa_inadimplencia — retornando zeros. Causa: ${String(error)}`,
        );
        taxa_inadimplencia = 0;
        aging = { d1_30: 0, d31_60: 0, d61_90: 0, d90_mais: 0 };
        a_vencer = { d7: 0, d15: 0, d30: 0 };
      }

      try {
        const recebidoMesResult = await client.query(`
          SELECT COALESCE(SUM(cre.valorpago), 0) AS total_recebido_mes
          FROM conta_recebida cre
          WHERE cre.datapagamento::date >= date_trunc('month', CURRENT_DATE)::date
            AND cre.datapagamento::date < (date_trunc('month', CURRENT_DATE) + INTERVAL '1 month')::date
        `);
        total_recebido_mes = Number(
          (recebidoMesResult.rows as Row[])[0]?.["total_recebido_mes"] ?? 0,
        );
      } catch (error) {
        this.logger.warn(
          `buscarDashboardContasReceber: falha ao calcular recebido no mes — retornando zero. Causa: ${String(error)}`,
        );
        total_recebido_mes = 0;
      }

      // Total pago por cliente (mesma definicao do "Total pago" do historico do cliente: soma de
      // conta_recebida.valorpago dos titulos do cliente, todo o periodo). SELECT fixo; os ids dos
      // clientes ja carregados entram so como parametro. Falha vira null sem afetar o resto.
      if (clientes.length > 0) {
        const idsClientes = clientes
          .map((c) => c.idcliente)
          .filter((n) => Number.isInteger(n) && n > 0);
        try {
          const totalPagoResult = await client.query(
            `
            SELECT cr.idcliente, COALESCE(SUM(cre.valorpago), 0) AS total_pago
            FROM conta_receber cr
            JOIN conta_recebida cre ON cre.idcontareceber = cr.idcontareceber
            WHERE cr.idcliente = ANY($1)
            GROUP BY cr.idcliente
          `,
            [idsClientes],
          );
          const mapaTotalPago = new Map<number, number>();
          for (const row of totalPagoResult.rows as Row[]) {
            mapaTotalPago.set(Number(row["idcliente"]), Number(row["total_pago"] ?? 0));
          }
          for (const c of clientes) {
            c.total_pago = mapaTotalPago.get(c.idcliente) ?? 0;
          }
        } catch (error) {
          this.logger.warn(
            `buscarDashboardContasReceber: falha ao calcular total_pago por cliente — retornando null. Causa: ${String(error)}`,
          );
          for (const c of clientes) {
            c.total_pago = null;
          }
        }
      }

      const summary = {
        ...summaryLegado,
        total_recebido_mes,
        taxa_inadimplencia,
        aging,
        a_vencer,
      };

      return { summary, clientes };
    } finally {
      client.release();
    }
  }

  /**
   * Indicadores agregados para o dashboard PRINCIPAL de contas a receber (loja toda, sem filtro
   * de cliente nem de data): item mais vendido historico (produto fisico e servico, separados por
   * produto.tipoproduto — D-04) e lista de clientes inativos (D-01/D-05). Roda um unico PoolClient
   * para as quatro consultas; cada uma tem try/catch independente — falha em uma degrada so o
   * proprio campo, nunca derruba as demais nem a pagina (D-03).
   */
  async buscarIndicadoresContasReceber(): Promise<{
    topProduto: { idproduto: number; descricao: string; quantidade: number; valorTotal: number; compras: number } | null;
    topServico: { idproduto: number; descricao: string; quantidade: number; valorTotal: number; compras: number } | null;
    clientesInativos: Array<{
      idcliente: number;
      nome_cliente: string;
      telefone_completo: string | null;
      emailcliente: string | null;
      ultimoPedido: string | null;
      diasInativo: number | null;
      totalPedidos: number;
    }>;
    totalClientesInativos: number;
    truncado: boolean;
  }> {
    this.logger.log("buscarIndicadoresContasReceber: iniciando consulta agregada de indicadores");
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const mapTopItemRow = (row: Row) => {
        const descricaoRaw = row["descricao"];
        const idproduto = Number(row["idproduto"]);
        return {
          idproduto,
          descricao: String(descricaoRaw ?? "").trim() || `Produto #${idproduto}`,
          quantidade: Number(row["quantidade"] ?? 0),
          valorTotal: Number(row["valor_total"] ?? 0),
          compras: Number(row["compras"] ?? 0),
        };
      };

      let topProduto: { idproduto: number; descricao: string; quantidade: number; valorTotal: number; compras: number } | null = null;
      try {
        const result = await client.query(
          `SELECT p.idproduto, p.descricaoproduto AS descricao,
                  SUM(vi.quantidadeitem) AS quantidade,
                  SUM(vi.vendavalorfinalitem) AS valor_total,
                  COUNT(DISTINCT v.idvenda) AS compras
           FROM venda v
           JOIN venda_item vi ON vi.idvenda = v.idvenda
           JOIN produto p ON p.idproduto = vi.idproduto
           WHERE COALESCE(vi.vendavalorfinalitem, 0) > 0 AND p.tipoproduto = true
           GROUP BY p.idproduto, p.descricaoproduto
           ORDER BY valor_total DESC
           LIMIT 1`,
        );
        const row = (result.rows as Row[])[0];
        topProduto = row ? mapTopItemRow(row) : null;
      } catch (err) {
        this.logger.warn(
          `buscarIndicadoresContasReceber (topProduto): ${err instanceof Error ? err.message : String(err)}`,
        );
        topProduto = null;
      }

      let topServico: { idproduto: number; descricao: string; quantidade: number; valorTotal: number; compras: number } | null = null;
      try {
        const result = await client.query(
          `SELECT p.idproduto, p.descricaoproduto AS descricao,
                  SUM(vi.quantidadeitem) AS quantidade,
                  SUM(vi.vendavalorfinalitem) AS valor_total,
                  COUNT(DISTINCT v.idvenda) AS compras
           FROM venda v
           JOIN venda_item vi ON vi.idvenda = v.idvenda
           JOIN produto p ON p.idproduto = vi.idproduto
           WHERE COALESCE(vi.vendavalorfinalitem, 0) > 0 AND COALESCE(p.tipoproduto, false) = false
           GROUP BY p.idproduto, p.descricaoproduto
           ORDER BY valor_total DESC
           LIMIT 1`,
        );
        const row = (result.rows as Row[])[0];
        topServico = row ? mapTopItemRow(row) : null;
      } catch (err) {
        this.logger.warn(
          `buscarIndicadoresContasReceber (topServico): ${err instanceof Error ? err.message : String(err)}`,
        );
        topServico = null;
      }

      let clientesInativos: Array<{
        idcliente: number;
        nome_cliente: string;
        telefone_completo: string | null;
        emailcliente: string | null;
        ultimoPedido: string | null;
        diasInativo: number | null;
        totalPedidos: number;
      }> = [];
      let truncado = false;
      try {
        const result = await client.query(
          `SELECT
              c.idcliente,
              COALESCE(cf.nome, cj.nomefantasia, cj.razaosocial, 'Cliente #' || c.idcliente::text) AS nome_cliente,
              c.dddtelefoneempresa || c.telefoneempresa AS telefone_completo,
              c.emailcliente,
              MAX(v.data)::date AS ultimo_pedido,
              COUNT(v.idvenda) AS total_pedidos
           FROM venda v
           JOIN cliente c ON c.idcliente = v.idcliente
           LEFT JOIN cliente_fisico cf ON cf.idcliente = c.idcliente
           LEFT JOIN cliente_juridico cj ON cj.idcliente = c.idcliente
           WHERE v.idcliente IS NOT NULL
           GROUP BY c.idcliente, cf.nome, cj.nomefantasia, cj.razaosocial,
                    c.dddtelefoneempresa, c.telefoneempresa, c.emailcliente
           HAVING MAX(v.data)::date < (CURRENT_DATE - INTERVAL '180 days')
           ORDER BY MAX(v.data) ASC NULLS FIRST
           LIMIT 100`,
        );
        const rows = result.rows as Row[];
        clientesInativos = rows.map((row) => {
          const ultimoPedidoRaw = row["ultimo_pedido"];
          const ultimoPedido =
            ultimoPedidoRaw instanceof Date
              ? ultimoPedidoRaw.toISOString().slice(0, 10)
              : typeof ultimoPedidoRaw === "string" && ultimoPedidoRaw.trim()
              ? ultimoPedidoRaw.trim()
              : null;
          const diasInativo = ultimoPedido
            ? Math.floor((Date.now() - new Date(ultimoPedido).getTime()) / 86400000)
            : null;
          const telefone = row["telefone_completo"];
          const email = row["emailcliente"];
          return {
            idcliente: Number(row["idcliente"]),
            nome_cliente:
              typeof row["nome_cliente"] === "string" ? row["nome_cliente"] : String(row["idcliente"]),
            telefone_completo:
              typeof telefone === "string" && telefone.trim() ? telefone.trim() : null,
            emailcliente: typeof email === "string" && email.trim() ? email.trim() : null,
            ultimoPedido,
            diasInativo,
            totalPedidos: Number(row["total_pedidos"] ?? 0),
          };
        });
        truncado = rows.length === 100;
      } catch (err) {
        this.logger.warn(
          `buscarIndicadoresContasReceber (clientesInativos): ${err instanceof Error ? err.message : String(err)}`,
        );
        clientesInativos = [];
        truncado = false;
      }

      let totalClientesInativos = 0;
      try {
        const result = await client.query(
          `SELECT COUNT(*) AS total FROM (
             SELECT v.idcliente FROM venda v WHERE v.idcliente IS NOT NULL GROUP BY v.idcliente
             HAVING MAX(v.data)::date < (CURRENT_DATE - INTERVAL '180 days')
           ) inativos`,
        );
        totalClientesInativos = Number((result.rows as Row[])[0]?.["total"] ?? 0);
      } catch (err) {
        this.logger.warn(
          `buscarIndicadoresContasReceber (totalClientesInativos): ${err instanceof Error ? err.message : String(err)}`,
        );
        totalClientesInativos = 0;
      }

      return { topProduto, topServico, clientesInativos, totalClientesInativos, truncado };
    } finally {
      client.release();
    }
  }

  async buscarTitulosClienteContasReceber(idcliente: number): Promise<
    Array<{
      idcontareceber: number;
      numerotitulo: string | null;
      datavencimento: string;
      valor: number;
      observacao: string | null;
      idvenda: number | null;
      dataemissao: string | null;
      numeroordem: string | null;
    }>
  > {
    this.logger.log(`buscarTitulosClienteContasReceber: idcliente=${idcliente}`);
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const result = await client.query(
        `
        SELECT
            cr.idcontareceber, cr.numerotitulo, cr.datavencimento, cr.valor,
            cr.observacao, cr.idvenda, cr.dataemissao,
            v.numeroordem
        FROM conta_receber cr
        LEFT JOIN venda v ON v.idvenda = cr.idvenda
        WHERE cr.idcliente = $1 AND TRIM(cr.statusconta) IN ('AVC', 'VEN')
        ORDER BY cr.datavencimento ASC
        `,
        [idcliente],
      );

      return (result.rows as Row[]).map((row) => {
        const datavenc = row["datavencimento"];
        const dataemis = row["dataemissao"];
        const obs = row["observacao"];
        const numerotitulo = row["numerotitulo"];
        const numeroordem = row["numeroordem"];

        return {
          idcontareceber: Number(row["idcontareceber"]),
          numerotitulo: typeof numerotitulo === "string" && numerotitulo.trim() ? numerotitulo.trim() : null,
          datavencimento:
            datavenc instanceof Date
              ? datavenc.toISOString().slice(0, 10)
              : typeof datavenc === "string" && datavenc.trim()
              ? datavenc.trim()
              : String(datavenc),
          valor: Number(row["valor"]),
          observacao: typeof obs === "string" && obs.trim() ? obs.trim() : null,
          idvenda: row["idvenda"] != null ? Number(row["idvenda"]) : null,
          dataemissao:
            dataemis instanceof Date
              ? dataemis.toISOString().slice(0, 10)
              : typeof dataemis === "string" && dataemis.trim()
              ? dataemis.trim()
              : null,
          numeroordem:
            typeof numeroordem === "string" && numeroordem.trim() ? numeroordem.trim() : null,
        };
      });
    } finally {
      client.release();
    }
  }

  /**
   * Histórico de consumo do cliente para a página de detalhe: contas já pagas (JOIN com
   * conta_recebida, D-01), itens mais comprados (por valor e por quantidade, D-04) e mês de
   * maior gasto (D-05). Roda um único PoolClient para todas as consultas; cada consulta tem
   * try/catch independente — falha em uma nunca derruba as demais (D-03).
   */
  async buscarHistoricoClienteContasReceber(idcliente: number): Promise<{
    pagos: Array<{
      idcontareceber: number;
      numerotitulo: string | null;
      datavencimento: string;
      datapagamento: string | null;
      valor: number;
      valorpago: number;
      juros: number;
      desconto: number;
      idvenda: number | null;
      numeroordem: string | null;
    }>;
    truncado: boolean;
    totalPago: number;
    titulosPagos: number;
    itensPorValor: Array<{ idproduto: number; descricao: string; quantidade: number; valorTotal: number; compras: number }>;
    itensPorQuantidade: Array<{ idproduto: number; descricao: string; quantidade: number; valorTotal: number; compras: number }>;
    meses: Array<{ mes: string; total: number; titulos: number }>;
    mesMaiorGasto: { mes: string; total: number } | null;
  }> {
    this.logger.log(`buscarHistoricoClienteContasReceber: idcliente=${idcliente}`);
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      let pagos: Array<{
        idcontareceber: number;
        numerotitulo: string | null;
        datavencimento: string;
        datapagamento: string | null;
        valor: number;
        valorpago: number;
        juros: number;
        desconto: number;
        idvenda: number | null;
        numeroordem: string | null;
      }> = [];
      let truncado = false;
      try {
        const result = await client.query(
          `SELECT
              cr.idcontareceber, cr.numerotitulo, cr.datavencimento, cr.valor, cr.idvenda,
              cre.datapagamento, cre.valorpago, cre.juros, cre.desconto,
              v.numeroordem
           FROM conta_receber cr
           JOIN conta_recebida cre ON cre.idcontareceber = cr.idcontareceber
           LEFT JOIN venda v ON v.idvenda = cr.idvenda
           WHERE cr.idcliente = $1
           ORDER BY cre.datapagamento DESC NULLS LAST, cr.idcontareceber DESC
           LIMIT 200`,
          [idcliente],
        );
        pagos = (result.rows as Row[]).map((row) => {
          const datavenc = row["datavencimento"];
          const datapag = row["datapagamento"];
          const numerotitulo = row["numerotitulo"];
          const numeroordem = row["numeroordem"];
          return {
            idcontareceber: Number(row["idcontareceber"]),
            numerotitulo: typeof numerotitulo === "string" && numerotitulo.trim() ? numerotitulo.trim() : null,
            datavencimento:
              datavenc instanceof Date
                ? datavenc.toISOString().slice(0, 10)
                : typeof datavenc === "string" && datavenc.trim()
                ? datavenc.trim()
                : String(datavenc),
            datapagamento:
              datapag instanceof Date
                ? datapag.toISOString().slice(0, 10)
                : typeof datapag === "string" && datapag.trim()
                ? datapag.trim()
                : null,
            valor: Number(row["valor"]),
            valorpago: Number(row["valorpago"] ?? 0),
            juros: Number(row["juros"] ?? 0),
            desconto: Number(row["desconto"] ?? 0),
            idvenda: row["idvenda"] != null ? Number(row["idvenda"]) : null,
            numeroordem: typeof numeroordem === "string" && numeroordem.trim() ? numeroordem.trim() : null,
          };
        });
        truncado = pagos.length === 200;
      } catch (err) {
        this.logger.warn(
          `buscarHistoricoClienteContasReceber (pagos) idcliente=${idcliente}: ${err instanceof Error ? err.message : String(err)}`,
        );
        pagos = [];
        truncado = false;
      }

      let totalPago = 0;
      let titulosPagos = 0;
      try {
        const aggResult = await client.query(
          `SELECT COUNT(*) AS titulos_pagos, COALESCE(SUM(cre.valorpago), 0) AS total_pago
           FROM conta_receber cr
           JOIN conta_recebida cre ON cre.idcontareceber = cr.idcontareceber
           WHERE cr.idcliente = $1`,
          [idcliente],
        );
        const row = aggResult.rows[0] as Row | undefined;
        titulosPagos = Number(row?.["titulos_pagos"] ?? 0);
        totalPago = Number(row?.["total_pago"] ?? 0);
      } catch (err) {
        this.logger.warn(
          `buscarHistoricoClienteContasReceber (agregado) idcliente=${idcliente}: ${err instanceof Error ? err.message : String(err)}`,
        );
        totalPago = 0;
        titulosPagos = 0;
      }

      const mapItemRow = (row: Row) => {
        const descricaoRaw = row["descricao"];
        const idproduto = Number(row["idproduto"]);
        return {
          idproduto,
          descricao: String(descricaoRaw ?? "").trim() || `Produto #${idproduto}`,
          quantidade: Number(row["quantidade"] ?? 0),
          valorTotal: Number(row["valor_total"] ?? 0),
          compras: Number(row["compras"] ?? 0),
        };
      };

      let itensPorValor: Array<{ idproduto: number; descricao: string; quantidade: number; valorTotal: number; compras: number }> = [];
      try {
        const result = await client.query(
          `SELECT p.idproduto, p.descricaoproduto AS descricao,
                  SUM(vi.quantidadeitem) AS quantidade,
                  SUM(vi.vendavalorfinalitem) AS valor_total,
                  COUNT(DISTINCT v.idvenda) AS compras
           FROM venda v
           JOIN venda_item vi ON vi.idvenda = v.idvenda
           JOIN produto p ON p.idproduto = vi.idproduto
           WHERE v.idcliente = $1 AND COALESCE(vi.vendavalorfinalitem, 0) > 0
           GROUP BY p.idproduto, p.descricaoproduto
           ORDER BY valor_total DESC
           LIMIT 10`,
          [idcliente],
        );
        itensPorValor = (result.rows as Row[]).map(mapItemRow);
      } catch (err) {
        this.logger.warn(
          `buscarHistoricoClienteContasReceber (itensPorValor) idcliente=${idcliente}: ${err instanceof Error ? err.message : String(err)}`,
        );
        itensPorValor = [];
      }

      let itensPorQuantidade: Array<{ idproduto: number; descricao: string; quantidade: number; valorTotal: number; compras: number }> = [];
      try {
        const result = await client.query(
          `SELECT p.idproduto, p.descricaoproduto AS descricao,
                  SUM(vi.quantidadeitem) AS quantidade,
                  SUM(vi.vendavalorfinalitem) AS valor_total,
                  COUNT(DISTINCT v.idvenda) AS compras
           FROM venda v
           JOIN venda_item vi ON vi.idvenda = v.idvenda
           JOIN produto p ON p.idproduto = vi.idproduto
           WHERE v.idcliente = $1 AND COALESCE(vi.vendavalorfinalitem, 0) > 0
           GROUP BY p.idproduto, p.descricaoproduto
           ORDER BY quantidade DESC
           LIMIT 10`,
          [idcliente],
        );
        itensPorQuantidade = (result.rows as Row[]).map(mapItemRow);
      } catch (err) {
        this.logger.warn(
          `buscarHistoricoClienteContasReceber (itensPorQuantidade) idcliente=${idcliente}: ${err instanceof Error ? err.message : String(err)}`,
        );
        itensPorQuantidade = [];
      }

      let meses: Array<{ mes: string; total: number; titulos: number }> = [];
      try {
        const result = await client.query(
          `SELECT to_char(date_trunc('month', cre.datapagamento::date), 'YYYY-MM') AS mes,
                  SUM(cre.valorpago) AS total,
                  COUNT(*) AS titulos
           FROM conta_receber cr
           JOIN conta_recebida cre ON cre.idcontareceber = cr.idcontareceber
           WHERE cr.idcliente = $1 AND cre.datapagamento IS NOT NULL
           GROUP BY 1
           ORDER BY 1 DESC`,
          [idcliente],
        );
        meses = (result.rows as Row[]).map((row) => ({
          mes: String(row["mes"] ?? ""),
          total: Number(row["total"] ?? 0),
          titulos: Number(row["titulos"] ?? 0),
        }));
      } catch (err) {
        this.logger.warn(
          `buscarHistoricoClienteContasReceber (meses) idcliente=${idcliente}: ${err instanceof Error ? err.message : String(err)}`,
        );
        meses = [];
      }

      const mesMaiorGasto = meses.reduce<{ mes: string; total: number } | null>((acc, m) => {
        if (!acc || m.total > acc.total) return { mes: m.mes, total: m.total };
        return acc;
      }, null);

      return { pagos, truncado, totalPago, titulosPagos, itensPorValor, itensPorQuantidade, meses, mesMaiorGasto };
    } finally {
      client.release();
    }
  }

  /**
   * Verifica se cada título possui NF emitida (NF-e via venda.idnota ou NFS-e via lotenfse).
   * Retorna tipo de NF por título para validação antes de gerar boleto.
   */
  async verificarNFTitulos(idcontasReceber: number[]): Promise<Array<{
    idcontareceber: number;
    tipoNf: "NF-e" | "NFS-e" | null;
    numeroNf: string | null;
  }>> {
    if (idcontasReceber.length === 0) return [];
    const pool = this.getPool();
    const client = await pool.connect();
    try {
      const result = await client.query(
        `SELECT
           cr.idcontareceber,
           CASE
             WHEN cr.lotenfse = true THEN 'NFS-e'
             WHEN EXISTS (
               SELECT 1
               FROM venda_nota vn
               JOIN nota n ON n.idnota = vn.idnota
               WHERE vn.idvenda = cr.idvenda
                 AND COALESCE(n.cancelada, false) = false
                 AND n.nfechaveacesso IS NOT NULL
             ) THEN 'NF-e'
             ELSE NULL
           END AS tipo_nf,
           (
             SELECT n.numero
             FROM venda_nota vn
             JOIN nota n ON n.idnota = vn.idnota
             WHERE vn.idvenda = cr.idvenda
               AND COALESCE(n.cancelada, false) = false
               AND n.nfechaveacesso IS NOT NULL
             ORDER BY n.idnota DESC
             LIMIT 1
           ) AS numero_nf
         FROM conta_receber cr
         WHERE cr.idcontareceber = ANY($1)`,
        [idcontasReceber],
      );
      return (result.rows as Array<{ idcontareceber: unknown; tipo_nf: unknown; numero_nf: unknown }>).map((row) => ({
        idcontareceber: Number(row["idcontareceber"]),
        tipoNf: (row["tipo_nf"] as "NF-e" | "NFS-e" | null) ?? null,
        numeroNf: typeof row["numero_nf"] === "string" && row["numero_nf"].trim() ? row["numero_nf"].trim() : null,
      }));
    } finally {
      client.release();
    }
  }

  /**
   * Verifica o tipo de produto de uma venda via venda_item JOIN produto.
   * tipoproduto=true → produto físico (não entra na NFS-e); tipoproduto=false → serviço.
   * D-02: resultado NULL (sem itens) → { temProdutoFisico: false, todosServico: true }
   * Pitfall 4: aggregate functions retornam NULL para conjunto vazio — tratado com ?? false / ?? true
   * Nota: filtro vi.cancelada removido — coluna pode não existir ou ter tipo não-boolean no Athos.
   */
  /**
   * Para cada idcontareceber, retorna TODAS as NF-es ativas do venda associado,
   * com número e valor de cada nota. Usado pelo boleto para criar um item por NF-e.
   */
  async buscarTodasNfesParaTitulos(idcontasReceber: number[]): Promise<
    Array<{ idcontareceber: number; numero: string; valorNota: 0 }>
  > {
    if (idcontasReceber.length === 0) return [];
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const result = await client.query(
        `SELECT cr.idcontareceber,
                n.numero
         FROM conta_receber cr
         JOIN venda_nota vn ON vn.idvenda = cr.idvenda
         JOIN nota n ON n.idnota = vn.idnota
         WHERE cr.idcontareceber = ANY($1)
           AND COALESCE(n.cancelada, false) = false
           AND n.nfechaveacesso IS NOT NULL
         ORDER BY cr.idcontareceber, n.idnota`,
        [idcontasReceber],
      );
      return (result.rows as Array<{ idcontareceber: unknown; numero: unknown }>).map((r) => ({
        idcontareceber: Number(r["idcontareceber"]),
        numero: String(r["numero"] ?? "").trim(),
        /** @deprecated valorNota é sempre 0 — distribuição proporcional indisponível neste endpoint */
        valorNota: 0 as const,
      }));
    } catch (err) {
      this.logger.warn(`buscarTodasNfesParaTitulos: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    } finally {
      client.release();
    }
  }

  /**
   * Retorna o XML cru autorizado das NF-e (produto) por tras dos titulos de contas a receber.
   * Ancorado em conta_receber (nao depende de status de titulo) — molde de buscarTodasNfesParaTitulos.
   * Usado pelo envio de e-mail para anexar cada NF-e como arquivo .xml (application/xml).
   * Nunca quebra o envio: no catch faz warn + return [].
   */
  async buscarNotasFiscaisXmlPorTitulos(
    idcontasReceber: number[],
  ): Promise<Array<{ numero: string; xml: string; cancelada: boolean }>> {
    if (idcontasReceber.length === 0) return [];
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const result = await client.query(
        `SELECT DISTINCT n.numero, n.xml, n.cancelada
         FROM conta_receber cr
         JOIN venda_nota vn ON vn.idvenda = cr.idvenda
         JOIN nota n ON n.idnota = vn.idnota
         WHERE cr.idcontareceber = ANY($1)
           AND n.xml IS NOT NULL
           AND n.nfechaveacesso IS NOT NULL
           AND COALESCE(n.cancelada, false) = false
         ORDER BY n.numero`,
        [idcontasReceber],
      );
      const dedup = new Map<string, { xml: string; cancelada: boolean }>();
      for (const r of result.rows as Array<{ numero: unknown; xml: unknown; cancelada: unknown }>) {
        const numero = String(r["numero"] ?? "").trim();
        const xml = String(r["xml"] ?? "");
        const cancelada = r["cancelada"] === true || r["cancelada"] === "t";
        if (!numero || !xml) continue;
        if (!dedup.has(numero)) dedup.set(numero, { xml, cancelada });
      }
      return [...dedup.entries()].map(([numero, { xml, cancelada }]) => ({ numero, xml, cancelada }));
    } catch (err) {
      this.logger.warn(
        `buscarNotasFiscaisXmlPorTitulos: ${err instanceof Error ? err.message : String(err)}`,
      );
      return [];
    } finally {
      client.release();
    }
  }

  /**
   * Resumo (numero, data de emissao e valor) das NF-e por tras dos titulos, SEM trazer o XML.
   * SOMENTE LEITURA (SELECT parametrizado, compativel com PostgreSQL 9.0.5). Reproduz exatamente os
   * filtros de buscarNotasFiscaisXmlPorTitulos (XML e chave de acesso presentes, nao cancelada) para
   * que toda NF-e listada seja baixavel pelo ZIP e pelo nfe/danfe (Fase 47, D-09).
   * Diferente das consultas antigas, em erro LANCA ServiceUnavailableException: a lista de notas
   * precisa distinguir "sem NF-e" de "Athos fora do ar" para avisar o usuario.
   */
  async buscarNfeResumoPorTitulos(
    idcontasReceber: number[],
  ): Promise<Array<{ idcontareceber: number; numero: string; dataemissao: string | null; valor: number }>> {
    const ids = [...new Set(idcontasReceber.filter((id) => Number.isInteger(id) && id > 0))];
    if (ids.length === 0) return [];
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const result = await client.query(
        // Colunas conferidas no clone athos-teste: o valor da nota e nota.totalvalornota (nao existe
        // nota.valornota) e dataemissao e "date"; to_char evita o deslocamento de fuso do tipo Date do pg.
        `SELECT DISTINCT cr.idcontareceber, n.numero,
                to_char(n.dataemissao, 'YYYY-MM-DD') AS dataemissao,
                n.totalvalornota AS valornota
         FROM conta_receber cr
         JOIN venda_nota vn ON vn.idvenda = cr.idvenda
         JOIN nota n ON n.idnota = vn.idnota
         WHERE cr.idcontareceber = ANY($1)
           AND n.xml IS NOT NULL
           AND n.nfechaveacesso IS NOT NULL
           AND COALESCE(n.cancelada, false) = false
         ORDER BY n.numero`,
        [ids],
      );
      const resumo: Array<{ idcontareceber: number; numero: string; dataemissao: string | null; valor: number }> = [];
      for (const row of result.rows as Array<Record<string, unknown>>) {
        const numero = String(row["numero"] ?? "").trim();
        if (!numero) continue;
        const dataemis = row["dataemissao"];
        resumo.push({
          idcontareceber: Number(row["idcontareceber"]),
          numero,
          dataemissao:
            dataemis instanceof Date
              ? dataemis.toISOString().slice(0, 10)
              : typeof dataemis === "string" && dataemis.trim()
              ? dataemis.trim()
              : null,
          valor: Number(row["valornota"] ?? 0),
        });
      }
      return resumo;
    } catch (err) {
      this.logger.warn(`buscarNfeResumoPorTitulos: ${err instanceof Error ? err.message : String(err)}`);
      throw new ServiceUnavailableException("Athos indisponível para consultar as NF-e.");
    } finally {
      client.release();
    }
  }

  /**
   * Lista de NF-e emitidas (nota-primeiro, Fase 59, D-01/D-04/D-18). SOMENTE LEITURA: um SELECT
   * parametrizado sobre "nota", com construcoes compativeis com PostgreSQL 9.0.5 (sem FILTER, LATERAL,
   * jsonb, DISTINCT ON). A unica condicao fixa e a chave de acesso presente; nao ha condicao sobre a
   * coluna de tipo da nota (o tipo e so devolvido), entao todo documento com chave entra na lista e
   * e baixavel. O texto do XML NUNCA e selecionado aqui (so a flag tem_xml).
   * Mais recentes primeiro. Em erro LANCA ServiceUnavailableException: a lista precisa distinguir
   * "sem NF-e" de "Athos fora do ar".
   */
  async listarNfesEmitidas(opts: {
    limite: number;
    idcliente?: number;
    numero?: string;
    de?: string;
    ate?: string;
  }): Promise<NfeEmitidaAthos[]> {
    const condicoes: string[] = ["n.nfechaveacesso IS NOT NULL"];
    const params: unknown[] = [];
    // D-09: com cliente, a lista e a UNIAO das notas do cliente (nota.idcliente) com as notas ligadas, via
    // venda_nota -> conta_receber, a um titulo dele; o mesmo placeholder e reutilizado e o SELECT sobre
    // nota ja rende uma linha por idnota (sem duplicar). Sem cliente, a coluna e a constante false.
    let colunaVinculada = "false AS vinculada_por_titulo";
    if (opts.idcliente !== undefined) {
      params.push(opts.idcliente);
      const k = `$${params.length}`;
      condicoes.push(
        `(n.idcliente = ${k} OR EXISTS (SELECT 1 FROM venda_nota vn JOIN conta_receber cr ON cr.idvenda = vn.idvenda WHERE vn.idnota = n.idnota AND cr.idcliente = ${k}))`,
      );
      colunaVinculada = `(n.idcliente IS DISTINCT FROM ${k}) AS vinculada_por_titulo`;
    }
    if (opts.numero) {
      params.push(opts.numero);
      condicoes.push(`n.numero = $${params.length}`);
    }
    if (opts.de) {
      params.push(opts.de);
      condicoes.push(`n.dataemissao >= $${params.length}::date`);
    }
    if (opts.ate) {
      params.push(opts.ate);
      condicoes.push(`n.dataemissao <= $${params.length}::date`);
    }
    params.push(opts.limite);

    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      // Colunas conferidas no clone athos-teste: valor = nota.totalvalornota (nao existe nota.valornota);
      // dataemissao e "date" (to_char evita o deslocamento de fuso do Date do pg); cancelada e anulavel.
      const result = await client.query(
        `SELECT n.idnota, n.modelo, n.numero, n.serie, n.idcliente,
                to_char(n.dataemissao, 'YYYY-MM-DD') AS dataemissao,
                n.totalvalornota AS valor,
                COALESCE(n.cancelada, false) AS cancelada,
                (n.xml IS NOT NULL) AS tem_xml,
                n.nfechaveacesso AS chave,
                ${colunaVinculada}
         FROM nota n
         WHERE ${condicoes.join(" AND ")}
         ORDER BY n.dataemissao DESC NULLS LAST, n.idnota DESC
         LIMIT $${params.length}`,
        params,
      );
      const textoOuNulo = (v: unknown): string | null => {
        if (v === null || v === undefined) return null;
        const t = String(v).trim();
        return t === "" ? null : t;
      };
      const numeroOuNulo = (v: unknown): number | null => {
        if (v === null || v === undefined || (typeof v === "string" && v.trim() === "")) return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
      };
      return (result.rows as Array<Record<string, unknown>>).map((row) => {
        const dataemis = row["dataemissao"];
        const chave = textoOuNulo(row["chave"]);
        return {
          idnota: Number(row["idnota"]),
          modelo: numeroOuNulo(row["modelo"]),
          // Notas canceladas podem ficar sem nota.numero: o numero sai da chave (posicoes 26-34).
          numero: textoOuNulo(row["numero"]) ?? numeroDaChave(chave),
          serie: numeroOuNulo(row["serie"]),
          idcliente: numeroOuNulo(row["idcliente"]),
          dataemissao:
            dataemis instanceof Date ? dataemis.toISOString().slice(0, 10) : textoOuNulo(dataemis),
          valor: numeroOuNulo(row["valor"]),
          cancelada: row["cancelada"] === true || row["cancelada"] === "t",
          temXml: row["tem_xml"] === true || row["tem_xml"] === "t",
          chave,
          vinculadaPorTitulo: row["vinculada_por_titulo"] === true || row["vinculada_por_titulo"] === "t",
        };
      });
    } catch (err) {
      this.logger.warn(`listarNfesEmitidas: ${err instanceof Error ? err.message : String(err)}`);
      throw new ServiceUnavailableException("Athos indisponível para consultar as NF-e.");
    } finally {
      client.release();
    }
  }

  /**
   * Titulos (conta_receber) das vendas ligadas a cada nota via venda_nota (Fase 59, D-04). SOMENTE
   * LEITURA, SELECT parametrizado compativel com PostgreSQL 9.0.5, sem condicao sobre o tipo da nota.
   * Pares unicos ordenados por nota e titulo. Ids saneados para inteiros unicos entre 1 e 2147483647;
   * vazio -> [] sem conectar. Em erro LANCA ServiceUnavailableException.
   */
  async buscarTitulosDasNotas(
    idnotas: number[],
  ): Promise<Array<{ idnota: number; idcontareceber: number; idcliente: number | null }>> {
    const ids = [...new Set(idnotas.filter((id) => Number.isInteger(id) && id >= 1 && id <= 2147483647))];
    if (ids.length === 0) return [];
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const result = await client.query(
        `SELECT DISTINCT vn.idnota, cr.idcontareceber, cr.idcliente
         FROM venda_nota vn
         JOIN conta_receber cr ON cr.idvenda = vn.idvenda
         WHERE vn.idnota = ANY($1)
         ORDER BY vn.idnota, cr.idcontareceber`,
        [ids],
      );
      return (result.rows as Array<Record<string, unknown>>).map((row) => {
        const cliente = row["idcliente"];
        const idcliente = cliente === null || cliente === undefined ? null : Number(cliente);
        return {
          idnota: Number(row["idnota"]),
          idcontareceber: Number(row["idcontareceber"]),
          idcliente: idcliente !== null && Number.isFinite(idcliente) ? idcliente : null,
        };
      });
    } catch (err) {
      this.logger.warn(`buscarTitulosDasNotas: ${err instanceof Error ? err.message : String(err)}`);
      throw new ServiceUnavailableException("Athos indisponível para consultar as NF-e.");
    } finally {
      client.release();
    }
  }

  /**
   * Leitura em lote do que o download precisa (numero, chave, XML salvo, cancelada) por idnota
   * (Fase 59, D-07/D-16). SOMENTE LEITURA, SELECT parametrizado compativel com PostgreSQL 9.0.5, sem
   * condicao sobre o tipo da nota (NF-e e NFC-e com chave sao baixaveis). O XML e lido SO aqui, para as
   * notas pedidas. Ids saneados para inteiros unicos entre 1 e 2147483647; vazio -> [] sem conectar.
   */
  async buscarNfesParaDownload(
    idnotas: number[],
  ): Promise<Array<{ idnota: number; numero: string | null; chave: string; xml: string | null; cancelada: boolean }>> {
    const ids = [...new Set(idnotas.filter((id) => Number.isInteger(id) && id >= 1 && id <= 2147483647))];
    if (ids.length === 0) return [];
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const result = await client.query(
        `SELECT n.idnota, n.numero, n.nfechaveacesso AS chave, n.xml,
                COALESCE(n.cancelada, false) AS cancelada
         FROM nota n
         WHERE n.idnota = ANY($1)
           AND n.nfechaveacesso IS NOT NULL`,
        [ids],
      );
      return (result.rows as Array<Record<string, unknown>>).map((row) => {
        const numero = row["numero"] === null || row["numero"] === undefined ? "" : String(row["numero"]).trim();
        return {
          idnota: Number(row["idnota"]),
          numero: numero === "" ? null : numero,
          chave: String(row["chave"] ?? "").trim(),
          xml: typeof row["xml"] === "string" ? row["xml"] : null,
          cancelada: row["cancelada"] === true || row["cancelada"] === "t",
        };
      });
    } catch (err) {
      this.logger.warn(`buscarNfesParaDownload: ${err instanceof Error ? err.message : String(err)}`);
      throw new ServiceUnavailableException("Athos indisponível para consultar as NF-e.");
    } finally {
      client.release();
    }
  }

  /**
   * Retorna TODOS os itens (produto físico + serviço) de uma venda, com flag tipoFisico.
   * Usado pelo boleto EFI para criar 1 item por venda_item.
   */
  async buscarItensVenda(idvenda: number): Promise<
    Array<{ nome: string; quantidade: number; valor: number; tipoFisico: boolean; sequencia: number }>
  > {
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const result = await client.query(
        `SELECT p.descricaoproduto AS nome,
                vi.quantidadeitem AS quantidade,
                vi.vendavalorfinalitem AS valor,
                COALESCE(p.tipoproduto, false) AS tipo_fisico,
                vi.sequenciaitem AS sequencia
         FROM venda_item vi
         JOIN produto p ON p.idproduto = vi.idproduto
         WHERE vi.idvenda = $1
           AND COALESCE(vi.vendavalorfinalitem, 0) > 0
         ORDER BY vi.sequenciaitem`,
        [idvenda],
      );
      return result.rows.map((r) => ({
        nome: String(r["nome"] ?? "").trim() || `Item ${r["sequencia"] ?? "?"}`,
        quantidade: Number(r["quantidade"] ?? 1) || 1,
        valor: Number(r["valor"] ?? 0),
        tipoFisico: Boolean(r["tipo_fisico"]),
        sequencia: Number(r["sequencia"] ?? 0),
      }));
    } catch (err) {
      this.logger.warn(
        `buscarItensVenda idvenda=${idvenda}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return [];
    } finally {
      client.release();
    }
  }

  /**
   * Retorna valor total da venda calculado a partir da soma dos venda_item.
   * Usa SUM(vendavalorfinalitem) ao invés de coluna "valortotal" da tabela venda,
   * que não existe em todas as versões do Athos.
   */
  async buscarValorTotalVenda(idvenda: number): Promise<number> {
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const result = await client.query<{ valortotal: unknown }>(
        `SELECT COALESCE(SUM(vi.vendavalorfinalitem), 0) AS valortotal
         FROM venda_item vi
         WHERE vi.idvenda = $1
           AND COALESCE(vi.vendavalorfinalitem, 0) > 0`,
        [idvenda],
      );
      const raw = result.rows[0]?.valortotal;
      const v = Number(raw);
      return Number.isFinite(v) && v > 0 ? v : 0;
    } catch (err) {
      this.logger.warn(
        `buscarValorTotalVenda idvenda=${idvenda}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return 0;
    } finally {
      client.release();
    }
  }

  async verificarTipoProdutoVenda(idvenda: number): Promise<{
    temProdutoFisico: boolean;
    todosServico: boolean;
    valorServicos: number | null;
    itensServico: Array<{ nome: string; quantidade: number; valor: number }>;
  }> {
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const aggResult = await client.query(
        `SELECT
           BOOL_OR(p.tipoproduto) as tem_produto_fisico,
           BOOL_AND(NOT COALESCE(p.tipoproduto, false)) as todos_servico,
           SUM(CASE WHEN NOT COALESCE(p.tipoproduto, false) THEN COALESCE(vi.vendavalorfinalitem, 0) ELSE 0 END) as valor_servicos
         FROM venda_item vi
         JOIN produto p ON p.idproduto = vi.idproduto
         WHERE vi.idvenda = $1`,
        [idvenda],
      );
      const itensResult = await client.query(
        `SELECT p.descricaoproduto as nome, vi.quantidadeitem as quantidade, vi.vendavalorfinalitem as valor
         FROM venda_item vi
         JOIN produto p ON p.idproduto = vi.idproduto
         WHERE vi.idvenda = $1
           AND NOT COALESCE(p.tipoproduto, false)
           AND COALESCE(vi.vendavalorfinalitem, 0) > 0
         ORDER BY vi.sequenciaitem`,
        [idvenda],
      );
      const row = aggResult.rows[0];
      // NULL = sem itens em venda_item → permitir sem aviso (D-02, Pitfall 4)
      return {
        temProdutoFisico: row?.tem_produto_fisico ?? false,
        todosServico: row?.todos_servico ?? true,
        valorServicos: row?.valor_servicos != null ? Number(row.valor_servicos) : null,
        itensServico: itensResult.rows.map((r) => ({
          nome: String(r.nome ?? "").trim(),
          quantidade: Number(r.quantidade ?? 1),
          valor: Number(r.valor ?? 0),
        })),
      };
    } catch (err) {
      this.logger.warn(
        `verificarTipoProdutoVenda idvenda=${idvenda}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return { temProdutoFisico: false, todosServico: true, valorServicos: null, itensServico: [] };
    } finally {
      client.release();
    }
  }

  /**
   * Valida o cupom fiscal (COO) digitado no microsite do sorteio contra a
   * tabela `venda`. Considera valida a linha com maior valor entre as que
   * batem coo, nao estao canceladas, nao tem cupom cancelado e tem valor
   * > valorMinimo (D-01, estritamente maior — R$50,00 exatos nao valem). Os
   * tres criterios sao avaliados em JS de proposito
   * (nao em SQL): colunas booleanas deste Athos podem nao ser boolean de
   * verdade, e `valor` e o dominio `monetario` de tipo base nao
   * introspeccionado — um filtro/cast em SQL que estourasse por tipo
   * transformaria toda validacao em erro e travaria o sorteio inteiro.
   * Em caso de falha de consulta, lanca ServiceUnavailableException — o
   * chamador precisa distinguir "nao existe" de "nao deu para consultar"
   * (D-03, fail-closed).
   */
  async verificarCupomFiscalSorteio(
    coo: string,
    valorMinimo: number,
  ): Promise<{ valido: boolean; valor: number | null }> {
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const candidatos = cooCandidatos(coo);
      const result = await client.query(
        `SELECT v.idvenda, v.coo, v.valor, v.cancelada, v.cupomcancelado
         FROM venda v
         WHERE v.coo = ANY($1::text[])
         ORDER BY v.idvenda DESC
         LIMIT 20`,
        [candidatos],
      );

      let maiorValorValido: number | null = null;
      for (const row of result.rows) {
        if (ehVerdadeiroAthos(row.cancelada)) continue;
        if (ehVerdadeiroAthos(row.cupomcancelado)) continue;
        const valor = parseValorMonetario(row.valor);
        if (valor == null) continue;
        if (valor <= valorMinimo) continue;
        if (maiorValorValido == null || valor > maiorValorValido) {
          maiorValorValido = valor;
        }
      }

      if (maiorValorValido == null) {
        return { valido: false, valor: null };
      }
      return { valido: true, valor: maiorValorValido };
    } catch (err) {
      this.logger.warn(
        `verificarCupomFiscalSorteio coo=${coo}: ${err instanceof Error ? err.message : String(err)}`,
      );
      throw new ServiceUnavailableException("Athos indisponivel para validar o cupom fiscal");
    } finally {
      client.release();
    }
  }

  /**
   * Situacao de nota de cada titulo, em lote (Fase 59, D-08/D-10). SOMENTE LEITURA, SELECT
   * parametrizado compativel com PostgreSQL 9.0.5 (sem FILTER, LATERAL, jsonb, DISTINCT ON). Os
   * predicados de nota sao os do portao do boleto (verificarNFTitulos): chave de acesso presente e
   * cancelada tratada como false quando nula; nenhum predicado sobre a coluna de tipo da nota (D-18).
   * Ids saneados para inteiros unicos entre 1 e 2147483647; vazio -> [] sem conectar. Em erro LANCA
   * ServiceUnavailableException para nunca virar um falso "Sem nota".
   */
  async buscarSituacaoNotasTitulos(idcontasReceber: number[]): Promise<
    Array<{
      idcontareceber: number;
      idcliente: number | null;
      statusconta: string | null;
      valor: number | null;
      lotenfse: boolean;
      nfeAtivas: number;
      nfeCanceladas: number;
    }>
  > {
    const ids = [...new Set(idcontasReceber.filter((id) => Number.isInteger(id) && id >= 1 && id <= 2147483647))];
    if (ids.length === 0) return [];
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const result = await client.query(
        `SELECT cr.idcontareceber,
                cr.idcliente,
                TRIM(cr.statusconta) AS statusconta,
                cr.valor,
                COALESCE(cr.lotenfse, false) AS lotenfse,
                (SELECT COUNT(*)
                   FROM venda_nota vn JOIN nota n ON n.idnota = vn.idnota
                  WHERE vn.idvenda = cr.idvenda
                    AND COALESCE(n.cancelada, false) = false
                    AND n.nfechaveacesso IS NOT NULL) AS nfe_ativas,
                (SELECT COUNT(*)
                   FROM venda_nota vn JOIN nota n ON n.idnota = vn.idnota
                  WHERE vn.idvenda = cr.idvenda
                    AND COALESCE(n.cancelada, false) = true
                    AND n.nfechaveacesso IS NOT NULL) AS nfe_canceladas
         FROM conta_receber cr
         WHERE cr.idcontareceber = ANY($1)`,
        [ids],
      );
      return (result.rows as Array<Record<string, unknown>>).map((row) => {
        const cliente = row["idcliente"];
        const idcliente = cliente === null || cliente === undefined ? null : Number(cliente);
        const valorBruto = row["valor"];
        const valor = valorBruto === null || valorBruto === undefined ? null : Number(valorBruto);
        const status = typeof row["statusconta"] === "string" ? row["statusconta"].trim().toUpperCase() : "";
        return {
          idcontareceber: Number(row["idcontareceber"]),
          idcliente: idcliente !== null && Number.isFinite(idcliente) ? idcliente : null,
          statusconta: status === "" ? null : status,
          valor: valor !== null && Number.isFinite(valor) ? valor : null,
          lotenfse: row["lotenfse"] === true || row["lotenfse"] === "t",
          nfeAtivas: Number(row["nfe_ativas"] ?? 0),
          nfeCanceladas: Number(row["nfe_canceladas"] ?? 0),
        };
      });
    } catch (err) {
      this.logger.warn(`buscarSituacaoNotasTitulos: ${err instanceof Error ? err.message : String(err)}`);
      throw new ServiceUnavailableException("Athos indisponível para consultar as notas dos títulos.");
    } finally {
      client.release();
    }
  }

  /**
   * NF-e (com chave de acesso) das vendas dos titulos, uma linha por titulo e nota (Fase 59, D-08/D-10).
   * SOMENTE LEITURA, SELECT parametrizado compativel com PostgreSQL 9.0.5. A coluna de tipo da nota
   * (modelo) so e devolvida, nunca filtrada (D-18); o texto do XML nunca e selecionado (so a flag).
   * A deduplicacao por (titulo, idnota) e feita aqui, porque um DISTINCT conflitaria com o ORDER BY
   * sobre a coluna de data bruta. Ids saneados; vazio -> [] sem conectar. Em erro LANCA
   * ServiceUnavailableException.
   */
  async buscarNfesDosTitulos(idcontasReceber: number[]): Promise<
    Array<{
      idcontareceber: number;
      idnota: number;
      modelo: number | null;
      numero: string | null;
      serie: number | null;
      chave: string | null;
      dataemissao: string | null;
      valor: number | null;
      cancelada: boolean;
      temXml: boolean;
    }>
  > {
    const ids = [...new Set(idcontasReceber.filter((id) => Number.isInteger(id) && id >= 1 && id <= 2147483647))];
    if (ids.length === 0) return [];
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      // Colunas conferidas no clone athos-teste: valor = totalvalornota; dataemissao e "date"
      // (to_char evita o deslocamento de fuso do Date do pg); cancelada e anulavel.
      const result = await client.query(
        `SELECT cr.idcontareceber, n.idnota, n.modelo, n.numero, n.serie,
                to_char(n.dataemissao, 'YYYY-MM-DD') AS dataemissao,
                n.totalvalornota AS valor,
                COALESCE(n.cancelada, false) AS cancelada,
                (n.xml IS NOT NULL) AS tem_xml,
                n.nfechaveacesso AS chave
         FROM conta_receber cr
         JOIN venda_nota vn ON vn.idvenda = cr.idvenda
         JOIN nota n ON n.idnota = vn.idnota
         WHERE cr.idcontareceber = ANY($1)
           AND n.nfechaveacesso IS NOT NULL
         ORDER BY cr.idcontareceber, n.dataemissao DESC NULLS LAST, n.idnota DESC`,
        [ids],
      );
      const textoOuNulo = (v: unknown): string | null => {
        if (v === null || v === undefined) return null;
        const t = String(v).trim();
        return t === "" ? null : t;
      };
      const numeroOuNulo = (v: unknown): number | null => {
        if (v === null || v === undefined || (typeof v === "string" && v.trim() === "")) return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
      };
      const vistos = new Set<string>();
      const notas: Array<{
        idcontareceber: number;
        idnota: number;
        modelo: number | null;
        numero: string | null;
        serie: number | null;
        chave: string | null;
        dataemissao: string | null;
        valor: number | null;
        cancelada: boolean;
        temXml: boolean;
      }> = [];
      for (const row of result.rows as Array<Record<string, unknown>>) {
        const idcontareceber = Number(row["idcontareceber"]);
        const idnota = Number(row["idnota"]);
        const par = `${idcontareceber}:${idnota}`;
        if (vistos.has(par)) continue;
        vistos.add(par);
        const dataemis = row["dataemissao"];
        const chave = textoOuNulo(row["chave"]);
        notas.push({
          idcontareceber,
          idnota,
          modelo: numeroOuNulo(row["modelo"]),
          // Notas canceladas podem ficar sem nota.numero: o numero sai da chave (posicoes 26-34).
          numero: textoOuNulo(row["numero"]) ?? numeroDaChave(chave),
          serie: numeroOuNulo(row["serie"]),
          chave,
          dataemissao:
            dataemis instanceof Date ? dataemis.toISOString().slice(0, 10) : textoOuNulo(dataemis),
          valor: numeroOuNulo(row["valor"]),
          cancelada: row["cancelada"] === true || row["cancelada"] === "t",
          temXml: row["tem_xml"] === true || row["tem_xml"] === "t",
        });
      }
      return notas;
    } catch (err) {
      this.logger.warn(`buscarNfesDosTitulos: ${err instanceof Error ? err.message : String(err)}`);
      throw new ServiceUnavailableException("Athos indisponível para consultar as notas dos títulos.");
    } finally {
      client.release();
    }
  }

  /**
   * Titulos em aberto (AVC e VEN) sem nota ativa (Fase 59, D-08/D-12): candidatos ao "Sem nota".
   * SOMENTE LEITURA, SELECT parametrizado compativel com PostgreSQL 9.0.5. Mesmos predicados do portao
   * do boleto (lote NFS-e, NF-e nao cancelada com chave), valor >= 0 (valor nulo conta como 0, igual a
   * regra pura) e cliente conhecido. O chamador remove os que tem NFS-e local. O limite e forcado a um
   * inteiro entre 1 e 5001. Em erro LANCA ServiceUnavailableException.
   */
  async buscarTitulosAbertosSemNfeAtiva(
    limite: number,
  ): Promise<Array<{ idcontareceber: number; idcliente: number }>> {
    const limiteSeguro = Math.min(5001, Math.max(1, Math.trunc(Number.isFinite(limite) ? limite : 1)));
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const result = await client.query(
        `SELECT cr.idcontareceber, cr.idcliente
         FROM conta_receber cr
         WHERE TRIM(cr.statusconta) IN ('AVC', 'VEN')
           AND COALESCE(cr.valor, 0) >= 0
           AND COALESCE(cr.lotenfse, false) = false
           AND cr.idcliente IS NOT NULL
           AND NOT EXISTS (
             SELECT 1
             FROM venda_nota vn
             JOIN nota n ON n.idnota = vn.idnota
             WHERE vn.idvenda = cr.idvenda
               AND COALESCE(n.cancelada, false) = false
               AND n.nfechaveacesso IS NOT NULL
           )
         ORDER BY cr.idcontareceber
         LIMIT $1`,
        [limiteSeguro],
      );
      return (result.rows as Array<Record<string, unknown>>).map((row) => ({
        idcontareceber: Number(row["idcontareceber"]),
        idcliente: Number(row["idcliente"]),
      }));
    } catch (err) {
      this.logger.warn(`buscarTitulosAbertosSemNfeAtiva: ${err instanceof Error ? err.message : String(err)}`);
      throw new ServiceUnavailableException("Athos indisponível para consultar as notas dos títulos.");
    } finally {
      client.release();
    }
  }

  /**
   * Retorna notas fiscais nao-servico (NF-e) de um cliente do Athos via query read-only.
   * Lista ate 50 registros ordenados por data de emissao DESC.
   * Quando  e fornecido, aplica filtro WHERE n.numero = $2 (match exato, server-side).
   * Notas canceladas sao excluidas (COALESCE(n.cancelada, false) = false).
   * Em caso de erro de query, loga com warn e retorna [] sem quebrar o endpoint.
   * NFAT-01 (lista) e NFAT-02 (busca por numero) — D-09 a D-14.
   */
  async buscarNotasFiscaisCliente(
    idcliente: number,
    numero?: string,
  ): Promise<Array<{ numero: string; dataemissao: string | null; valor: number; tipo: string }>> {
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const temNumero = typeof numero === 'string' && numero.trim() !== '';
      const params: Array<number | string> = temNumero ? [idcliente, numero!.trim()] : [idcliente];
      const filtroNumero = temNumero ? ' AND n.numero = $2' : '';
      const result = await client.query(
        // D-14: o valor da nota no Athos e totalvalornota (a coluna antiga nao existe e o catch abaixo
        // engolia o erro devolvendo []); o alias valornota mantem o mapeamento e o contrato.
        `SELECT n.numero, n.dataemissao, n.totalvalornota AS valornota, 'NF-e' AS tipo
         FROM venda v
         JOIN venda_nota vn ON vn.idvenda = v.idvenda
         JOIN nota n ON n.idnota = vn.idnota
         WHERE v.idcliente = $1
           AND COALESCE(n.cancelada, false) = false
           AND n.nfechaveacesso IS NOT NULL${filtroNumero}
         ORDER BY n.dataemissao DESC
         LIMIT 50`,
        params,
      );
      return (result.rows as Array<{ numero: unknown; dataemissao: unknown; valornota: unknown; tipo: unknown }>).map(
        (row) => {
          const dataemis = row['dataemissao'];
          return {
            numero: String(row['numero'] ?? '').trim(),
            dataemissao:
              dataemis instanceof Date
                ? dataemis.toISOString().slice(0, 10)
                : typeof dataemis === 'string' && dataemis.trim()
                ? dataemis.trim()
                : null,
            valor: Number(row['valornota'] ?? 0),
            tipo: 'NF-e',
          };
        },
      );
    } catch (err) {
      this.logger.warn(`buscarNotasFiscaisCliente idcliente=${idcliente}: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    } finally {
      client.release();
    }
  }

  // ---------------------------------------------------------------------------
  // Produtos — Phase 32 (read-only)
  // ---------------------------------------------------------------------------

  async buscarProdutos(params: {
    descricao?: string;
    codigobarra?: string;
    iddepartamento?: number;
    idgrupo?: number;
    idmarca?: number;
    page?: number;
    take?: number;
  }): Promise<{ total: number; page: number; take: number; items: import('./produto.types').Produto[] }> {
    this.logger.log(
      `buscarProdutos descricao="${params.descricao ?? ""}" codigobarra="${params.codigobarra ?? ""}" iddepartamento=${params.iddepartamento ?? ""} idgrupo=${params.idgrupo ?? ""} idmarca=${params.idmarca ?? ""}`,
    );

    const take = Math.min(Math.max(1, Number(params.take ?? 20) || 20), 50);
    const page = Math.max(1, Number(params.page ?? 1) || 1);
    const offset = (page - 1) * take;

    const conditions: string[] = [];
    const qParams: (string | number)[] = [];
    let idx = 1;

    if (params.descricao?.trim()) {
      conditions.push(`(p.descricaoproduto ILIKE $${idx} OR p.descricaocurta ILIKE $${idx})`);
      qParams.push(`%${params.descricao.trim()}%`);
      idx++;
    }
    if (params.codigobarra?.trim()) {
      conditions.push(`(p.codigobarra1 = $${idx} OR p.codigobarra2 = $${idx})`);
      qParams.push(params.codigobarra.trim());
      idx++;
    }
    if (params.iddepartamento) {
      conditions.push(`p.iddepartamento = $${idx++}`);
      qParams.push(params.iddepartamento);
    }
    if (params.idgrupo) {
      conditions.push(`p.idgrupo = $${idx++}`);
      qParams.push(params.idgrupo);
    }
    if (params.idmarca) {
      conditions.push(`p.idmarca = $${idx++}`);
      qParams.push(params.idmarca);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const countResult = await client.query(
        `SELECT COUNT(*) AS total FROM produto p ${whereClause}`,
        qParams,
      );
      const total = Number(countResult.rows[0]?.total ?? 0);

      const dataResult = await client.query(
        `SELECT p.*, NULL::bytea AS imagemproduto FROM produto p ${whereClause} ORDER BY p.descricaoproduto ASC LIMIT $${idx} OFFSET $${idx + 1}`,
        [...qParams, take, offset],
      );

      return { total, page, take, items: dataResult.rows as import('./produto.types').Produto[] };
    } catch (err) {
      if (err instanceof BadRequestException || err instanceof NotFoundException) throw err;
      this.logger.warn(`buscarProdutos: ${err instanceof Error ? err.message : String(err)}`);
      throw new InternalServerErrorException("Erro ao buscar produtos no Athos.");
    } finally {
      client.release();
    }
  }

  async buscarProdutoPorId(idproduto: number): Promise<import('./produto.types').Produto | null> {
    this.logger.log(`buscarProdutoPorId idproduto=${idproduto}`);
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const result = await client.query(
        "SELECT p.*, NULL::bytea AS imagemproduto FROM produto p WHERE p.idproduto = $1 LIMIT 1",
        [idproduto],
      );
      return (result.rows[0] as import('./produto.types').Produto) ?? null;
    } catch (err) {
      if (err instanceof BadRequestException || err instanceof NotFoundException) throw err;
      this.logger.warn(`buscarProdutoPorId: ${err instanceof Error ? err.message : String(err)}`);
      throw new InternalServerErrorException("Erro ao buscar produto no Athos.");
    } finally {
      client.release();
    }
  }

  async buscarDepartamentos(): Promise<import('./produto.types').LookupItem[]> {
    this.logger.log("buscarDepartamentos");
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const result = await client.query(
        "SELECT iddepartamento AS id, nome FROM produto_departamento ORDER BY nome ASC",
      );
      return result.rows as import('./produto.types').LookupItem[];
    } catch (err) {
      this.logger.warn(`buscarDepartamentos: ${err instanceof Error ? err.message : String(err)}`);
      throw new InternalServerErrorException("Erro ao buscar departamentos no Athos.");
    } finally {
      client.release();
    }
  }

  async buscarGrupos(): Promise<import('./produto.types').LookupItem[]> {
    this.logger.log("buscarGrupos");
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const result = await client.query(
        "SELECT idgrupo AS id, nome FROM produto_grupo ORDER BY nome ASC",
      );
      return result.rows as import('./produto.types').LookupItem[];
    } catch (err) {
      this.logger.warn(`buscarGrupos: ${err instanceof Error ? err.message : String(err)}`);
      throw new InternalServerErrorException("Erro ao buscar grupos no Athos.");
    } finally {
      client.release();
    }
  }

  async buscarMarcas(): Promise<import('./produto.types').LookupItem[]> {
    this.logger.log("buscarMarcas");
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      const result = await client.query(
        "SELECT idmarca AS id, nome FROM produto_marca ORDER BY nome ASC",
      );
      return result.rows as import('./produto.types').LookupItem[];
    } catch (err) {
      this.logger.warn(`buscarMarcas: ${err instanceof Error ? err.message : String(err)}`);
      throw new InternalServerErrorException("Erro ao buscar marcas no Athos.");
    } finally {
      client.release();
    }
  }

  async buscarIbsCbs(): Promise<LookupIbsCbs> {
    this.logger.log("buscarIbsCbs");
    const pool = this.getPool();
    const client: PoolClient = await pool.connect();
    try {
      return await consultarIbsCbs(client);
    } catch (err) {
      this.logger.warn(`buscarIbsCbs: ${err instanceof Error ? err.message : String(err)}`);
      throw new InternalServerErrorException("Erro ao buscar IBS/CBS no Athos.");
    } finally {
      client.release();
    }
  }

}