import { Injectable, Logger } from "@nestjs/common";

import {
  SQL_FORNECEDORES_BUSCA,
  SQL_FORNECEDORES_POR_IDS,
  SQL_FORNECEDORES_QUE_VENDERAM,
  SQL_PRECOS_VENDA,
  SQL_PRODUTOS_POR_GTIN,
  SQL_REFERENCIAS_ENTRADA,
  SQL_REFERENCIAS_FORNECEDOR,
  SQL_ULTIMAS_COMPRAS,
} from "./athos-compras.sql";
import { AthosOrcamentoService, OrcamentoAthosError } from "./athos-orcamento.service";

/**
 * Leitura de compras e fornecedores do Athos para o modulo de cotacao (Fase 61, plano 61-02).
 *
 * COT-12: TODO acesso ao banco passa por AthosOrcamentoService.lerSomenteLeituraAthos (transacao READ ONLY,
 * statement_timeout de 15s, ROLLBACK e trava de host). Este servico nao importa o driver, nao abre pool e nao
 * monta SQL a partir de entrada: somente constantes de athos-compras.sql.ts com parametros $n.
 *
 * Privacidade: nomes, documentos, e-mails e telefones de fornecedores nunca vao para o log; so contagens.
 */

const MAX_INT4 = 2147483647;
/** Tamanho maximo de cada lote de ids/codigos enviado numa consulta (T-61-07). */
const TAMANHO_LOTE = 200;
const BUSCA_FORNECEDOR_LIMITE_PADRAO = 20;
const BUSCA_FORNECEDOR_LIMITE_MAX = 50;
const BUSCA_FORNECEDOR_TEXTO_MIN = 2;
const BUSCA_FORNECEDOR_TEXTO_MAX = 100;
const CODIGO_FORNECEDOR_MAX = 60;

export interface FornecedorAthos {
  idfornecedor: number;
  /** razaosocial, senao nomefantasia, senao nome da pessoa fisica. */
  nome: string | null;
  /** CNPJ (juridico) ou CPF (fisico) exatamente como o Athos guarda. */
  documento: string | null;
  email: string | null;
  /** DDD e telefone da empresa separados por espaco, como cadastrados. */
  telefone: string | null;
}

export interface UltimaCompraAthos {
  idproduto: number;
  /** Preco unitario da linha de entrada, texto decimal como o driver entrega. */
  valorUnitario: string;
  unidade: string | null;
  idfornecedor: number | null;
  fornecedorNome: string | null;
  fornecedorDocumento: string | null;
  /** YYYY-MM-DD */
  dataEmissao: string;
  identrada: number;
  /** Chave de acesso da NF-e (somente digitos) ou null. */
  chaveAcesso: string | null;
  /** valorcustounitario do cadastro do produto, texto decimal ou null. */
  custoCadastrado: string | null;
}

export interface FornecedorVendeuAthos extends FornecedorAthos {
  /** Quantidade de linhas de compra (nao canceladas) dos produtos pedidos. */
  compras: number;
  /** YYYY-MM-DD da compra mais recente. */
  ultimaCompra: string | null;
  idsProduto: number[];
}

export interface PrecoVendaAthos {
  preco: string | null;
  emPromocao: boolean;
}

type Linha = Record<string, unknown>;
/** Cliente da transacao somente leitura, tipado a partir da porta (este arquivo nao importa o driver). */
type PoolClient = Parameters<Parameters<AthosOrcamentoService["lerSomenteLeituraAthos"]>[0]>[0];

// ---------------------------------------------------------------------------
// Helpers puros
// ---------------------------------------------------------------------------

function idsValidos(ids: readonly number[]): number[] {
  const unicos = new Set<number>();
  for (const id of ids ?? []) {
    if (!Number.isSafeInteger(id) || id < 1 || id > MAX_INT4) {
      throw new OrcamentoAthosError("VALOR_INVALIDO", "Id de produto ou fornecedor invalido (esperado inteiro de 1 a 2147483647).", 400);
    }
    unicos.add(id);
  }
  return [...unicos];
}

function emLotes<T>(itens: readonly T[], tamanho: number = TAMANHO_LOTE): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) lotes.push(itens.slice(i, i + tamanho));
  return lotes;
}

function texto(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  const t = String(valor).trim();
  return t === "" ? null : t;
}

/** Texto decimal exatamente como o driver entrega (numeric chega como string). */
function decimal(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  return String(valor).trim() === "" ? null : String(valor);
}

function inteiro(valor: unknown): number | null {
  if (valor === null || valor === undefined) return null;
  const n = Number(valor);
  return Number.isSafeInteger(n) ? n : null;
}

/** YYYY-MM-DD a partir de um date do Postgres (o driver entrega Date a meia-noite local) ou de texto. */
function dataIso(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) return null;
    const a = String(valor.getFullYear()).padStart(4, "0");
    const m = String(valor.getMonth() + 1).padStart(2, "0");
    const d = String(valor.getDate()).padStart(2, "0");
    return `${a}-${m}-${d}`;
  }
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(valor));
  return m ? m[1] : null;
}

/** Escapa \, % e _ no VALOR do parametro (o escape padrao do ILIKE e a barra invertida). */
function escaparLike(token: string): string {
  return token.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Documento normalizado: so digitos e letras em maiusculas (mesma regra do SQL). */
function normalizarDocumento(valor: string): string {
  return String(valor ?? "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
}

function adicionarSemRepetir(mapa: Map<string, number[]>, chave: string, id: number): void {
  const atual = mapa.get(chave);
  if (!atual) mapa.set(chave, [id]);
  else if (!atual.includes(id)) atual.push(id);
}

/**
 * Colapsa as linhas de join (varios fornecedor_juridico e/ou fornecedor_fisico por fornecedor) em um registro por
 * fornecedor: vence o menor idfornecedorjuridico; nome = razao social, fantasia ou nome fisico, nessa ordem.
 */
function colapsarFornecedores(linhas: readonly Linha[]): Map<number, FornecedorAthos> {
  const porId = new Map<number, Linha[]>();
  for (const l of linhas) {
    const id = inteiro(l.idfornecedor);
    if (id === null) continue;
    const lista = porId.get(id);
    if (lista) lista.push(l);
    else porId.set(id, [l]);
  }

  const resultado = new Map<number, FornecedorAthos>();
  for (const [id, lista] of porId) {
    const juridicos = lista
      .filter((l) => inteiro(l.idfornecedorjuridico) !== null)
      .sort((a, b) => (inteiro(a.idfornecedorjuridico) as number) - (inteiro(b.idfornecedorjuridico) as number));
    const fisicos = lista
      .filter((l) => inteiro(l.idfornecedofisico) !== null)
      .sort((a, b) => (inteiro(a.idfornecedofisico) as number) - (inteiro(b.idfornecedofisico) as number));
    const juridico = juridicos[0];
    const fisico = fisicos[0];
    const base = lista[0];

    const ddd = texto(base.dddtelefoneempresa);
    const fone = texto(base.telefoneempresa);
    const telefone = [ddd, fone].filter((p): p is string => p !== null).join(" ");

    resultado.set(id, {
      idfornecedor: id,
      nome: texto(juridico?.razaosocial) ?? texto(juridico?.nomefantasia) ?? texto(fisico?.nomefisico),
      documento: texto(juridico?.cnpj) ?? texto(fisico?.cpf),
      email: texto(base.emailfornecedor),
      telefone: telefone === "" ? null : telefone,
    });
  }
  return resultado;
}

/** Dados de fornecedores por id, dentro de uma transacao ja aberta (lotes de 200). */
async function lerFornecedores(client: PoolClient, ids: readonly number[]): Promise<Map<number, FornecedorAthos>> {
  const linhas: Linha[] = [];
  for (const lote of emLotes(ids)) {
    const r = await client.query(SQL_FORNECEDORES_POR_IDS, [lote]);
    linhas.push(...(r.rows as Linha[]));
  }
  return colapsarFornecedores(linhas);
}

// ---------------------------------------------------------------------------
// Servico
// ---------------------------------------------------------------------------

@Injectable()
export class AthosComprasService {
  private readonly logger = new Logger(AthosComprasService.name);

  constructor(private readonly athos: AthosOrcamentoService) {}

  /**
   * D-08: ultima compra nao cancelada de cada produto (preco, unidade, fornecedor, emissao, chave da NF-e, custo
   * cadastrado). Chave do mapa = idproduto; produto sem compra nao aparece.
   */
  async ultimasCompras(idsProduto: readonly number[]): Promise<Map<number, UltimaCompraAthos>> {
    const ids = idsValidos(idsProduto);
    const resultado = new Map<number, UltimaCompraAthos>();
    if (ids.length === 0) return resultado;

    await this.athos.lerSomenteLeituraAthos(async (client) => {
      const linhas: Linha[] = [];
      for (const lote of emLotes(ids)) {
        const r = await client.query(SQL_ULTIMAS_COMPRAS, [lote]);
        linhas.push(...(r.rows as Linha[]));
      }

      const idsFornecedor = [
        ...new Set(linhas.map((l) => inteiro(l.idfornecedor)).filter((v): v is number => v !== null && v >= 1)),
      ];
      const fornecedores = idsFornecedor.length > 0 ? await lerFornecedores(client, idsFornecedor) : new Map<number, FornecedorAthos>();

      for (const l of linhas) {
        const idproduto = inteiro(l.idproduto);
        const valor = decimal(l.valorunitario);
        const data = dataIso(l.dataemissao);
        const identrada = inteiro(l.identrada);
        if (idproduto === null || valor === null || data === null || identrada === null) continue;
        const idfornecedor = inteiro(l.idfornecedor);
        const fornecedor = idfornecedor === null ? undefined : fornecedores.get(idfornecedor);
        const chave = String(l.nfechaveacesso ?? "").replace(/\D/g, "");
        resultado.set(idproduto, {
          idproduto,
          valorUnitario: valor,
          unidade: texto(l.unidade),
          idfornecedor,
          fornecedorNome: fornecedor?.nome ?? null,
          fornecedorDocumento: fornecedor?.documento ?? null,
          dataEmissao: data,
          identrada,
          chaveAcesso: chave === "" ? null : chave,
          custoCadastrado: decimal(l.custocadastrado),
        });
      }
    });

    this.logger.debug(`ultimasCompras: ${ids.length} produto(s) consultado(s), ${resultado.size} com compra.`);
    return resultado;
  }

  /**
   * D-12: fornecedores que ja venderam os produtos (historico de compras do Athos), um registro por fornecedor.
   * Ordem: mais compras primeiro, depois a compra mais recente.
   */
  async fornecedoresQueVenderam(idsProduto: readonly number[]): Promise<FornecedorVendeuAthos[]> {
    const ids = idsValidos(idsProduto);
    if (ids.length === 0) return [];

    const lista = await this.athos.lerSomenteLeituraAthos(async (client) => {
      const linhas: Linha[] = [];
      for (const lote of emLotes(ids)) {
        const r = await client.query(SQL_FORNECEDORES_QUE_VENDERAM, [lote]);
        linhas.push(...(r.rows as Linha[]));
      }

      const agregados = new Map<number, { compras: number; ultima: string | null; produtos: Set<number> }>();
      for (const l of linhas) {
        const idfornecedor = inteiro(l.idfornecedor);
        const idproduto = inteiro(l.idproduto);
        if (idfornecedor === null || idproduto === null) continue;
        const ag = agregados.get(idfornecedor) ?? { compras: 0, ultima: null, produtos: new Set<number>() };
        ag.compras += inteiro(l.compras) ?? 0;
        const ultima = dataIso(l.ultima);
        if (ultima !== null && (ag.ultima === null || ultima > ag.ultima)) ag.ultima = ultima;
        ag.produtos.add(idproduto);
        agregados.set(idfornecedor, ag);
      }
      if (agregados.size === 0) return [] as FornecedorVendeuAthos[];

      const fornecedores = await lerFornecedores(client, [...agregados.keys()]);
      const saida: FornecedorVendeuAthos[] = [];
      for (const [idfornecedor, ag] of agregados) {
        const f = fornecedores.get(idfornecedor) ?? { idfornecedor, nome: null, documento: null, email: null, telefone: null };
        saida.push({ ...f, compras: ag.compras, ultimaCompra: ag.ultima, idsProduto: [...ag.produtos].sort((a, b) => a - b) });
      }
      saida.sort(
        (a, b) =>
          b.compras - a.compras ||
          (b.ultimaCompra ?? "").localeCompare(a.ultimaCompra ?? "") ||
          a.idfornecedor - b.idfornecedor,
      );
      return saida;
    });

    this.logger.debug(`fornecedoresQueVenderam: ${ids.length} produto(s), ${lista.length} fornecedor(es).`);
    return lista;
  }

  /** D-11: busca fornecedores ativos por nome (razao, fantasia, nome fisico) ou documento. Minimo 2 caracteres. */
  async buscarFornecedores(busca: string, limite?: number): Promise<FornecedorAthos[]> {
    const termo = String(busca ?? "").trim();
    if (termo.length < BUSCA_FORNECEDOR_TEXTO_MIN) {
      throw new OrcamentoAthosError("VALOR_INVALIDO", "Informe ao menos 2 caracteres para buscar fornecedor.", 400);
    }
    const recortado = termo.slice(0, BUSCA_FORNECEDOR_TEXTO_MAX);
    const documento = normalizarDocumento(recortado);
    const lim = Number.isFinite(limite)
      ? Math.min(Math.max(Math.trunc(limite as number), 1), BUSCA_FORNECEDOR_LIMITE_MAX)
      : BUSCA_FORNECEDOR_LIMITE_PADRAO;

    const fornecedores = await this.athos.lerSomenteLeituraAthos(async (client) => {
      const r = await client.query(SQL_FORNECEDORES_BUSCA, [
        `%${escaparLike(recortado)}%`,
        documento.length >= 3 ? documento : "",
        lim,
      ]);
      return colapsarFornecedores(r.rows as Linha[]);
    });

    const saida = [...fornecedores.values()].sort((a, b) => a.idfornecedor - b.idfornecedor);
    this.logger.debug(`buscarFornecedores: ${saida.length} resultado(s).`);
    return saida;
  }

  /** D-11: dados cadastrais por id (um registro por fornecedor, mesmo com varias linhas em fornecedor_juridico). */
  async obterFornecedores(idsFornecedor: readonly number[]): Promise<Map<number, FornecedorAthos>> {
    const ids = idsValidos(idsFornecedor);
    if (ids.length === 0) return new Map();
    const mapa = await this.athos.lerSomenteLeituraAthos((client) => lerFornecedores(client, ids));
    this.logger.debug(`obterFornecedores: ${ids.length} id(s), ${mapa.size} encontrado(s).`);
    return mapa;
  }

  /**
   * D-10 (lado Athos): GTIN (8 a 14 digitos) para ids de produto ativos. Um GTIN compartilhado por dois produtos
   * devolve os dois ids para o chamador recusar o casamento automatico.
   */
  async produtosPorGtin(gtins: readonly string[]): Promise<Map<string, number[]>> {
    const validos = [
      ...new Set((gtins ?? []).map((g) => String(g ?? "").trim()).filter((g) => /^\d{8,14}$/.test(g))),
    ];
    const resultado = new Map<string, number[]>();
    if (validos.length === 0) return resultado;
    const pedidos = new Set(validos);

    await this.athos.lerSomenteLeituraAthos(async (client) => {
      for (const lote of emLotes(validos)) {
        const r = await client.query(SQL_PRODUTOS_POR_GTIN, [lote]);
        for (const l of r.rows as Linha[]) {
          const idproduto = inteiro(l.idproduto);
          if (idproduto === null) continue;
          for (const barra of [texto(l.codigobarra1), texto(l.codigobarra2)]) {
            if (barra !== null && pedidos.has(barra)) adicionarSemRepetir(resultado, barra, idproduto);
          }
        }
      }
    });

    for (const ids of resultado.values()) ids.sort((a, b) => a - b);
    this.logger.debug(`produtosPorGtin: ${validos.length} GTIN(s), ${resultado.size} com produto.`);
    return resultado;
  }

  /**
   * D-10: codigo do fornecedor para ids de produto, juntando as referencias cadastradas no Athos e as compras
   * anteriores desse fornecedor, sem repeticao. Um codigo com mais de um produto devolve todos.
   */
  async referenciasDoFornecedor(documentoFornecedor: string, codigos: readonly string[]): Promise<Map<string, number[]>> {
    const documento = normalizarDocumento(documentoFornecedor);
    const lista = [
      ...new Set(
        (codigos ?? [])
          .map((c) => String(c ?? "").trim())
          .filter((c) => c !== "" && c.length <= CODIGO_FORNECEDOR_MAX),
      ),
    ];
    const resultado = new Map<string, number[]>();
    if (documento === "" || lista.length === 0) return resultado;

    await this.athos.lerSomenteLeituraAthos(async (client) => {
      for (const lote of emLotes(lista)) {
        for (const sql of [SQL_REFERENCIAS_FORNECEDOR, SQL_REFERENCIAS_ENTRADA]) {
          const r = await client.query(sql, [documento, lote]);
          for (const l of r.rows as Linha[]) {
            const codigo = texto(l.referencia);
            const idproduto = inteiro(l.idproduto);
            if (codigo !== null && idproduto !== null) adicionarSemRepetir(resultado, codigo, idproduto);
          }
        }
      }
    });

    for (const ids of resultado.values()) ids.sort((a, b) => a - b);
    this.logger.debug(`referenciasDoFornecedor: ${lista.length} codigo(s), ${resultado.size} com produto.`);
    return resultado;
  }

  /** D-05: preco de venda atual e flag de promocao por produto (referencia ao lado dos precos de concorrentes). */
  async precosVenda(idsProduto: readonly number[]): Promise<Map<number, PrecoVendaAthos>> {
    const ids = idsValidos(idsProduto);
    const resultado = new Map<number, PrecoVendaAthos>();
    if (ids.length === 0) return resultado;

    await this.athos.lerSomenteLeituraAthos(async (client) => {
      for (const lote of emLotes(ids)) {
        const r = await client.query(SQL_PRECOS_VENDA, [lote]);
        for (const l of r.rows as Linha[]) {
          const idproduto = inteiro(l.idproduto);
          if (idproduto === null) continue;
          resultado.set(idproduto, { preco: decimal(l.preco), emPromocao: l.empromocao === true });
        }
      }
    });

    this.logger.debug(`precosVenda: ${ids.length} produto(s), ${resultado.size} com preco.`);
    return resultado;
  }
}
