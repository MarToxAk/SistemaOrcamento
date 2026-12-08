/**
 * Prisma em memoria para os testes do modulo de cotacoes (Fase 61). Generico e dirigido por tabela: uma
 * descricao por modelo (chaves unicas, defaults, pais com acao de exclusao, relacoes declaradas) e uma unica
 * fabrica de delegates. Os planos seguintes NAO editam este arquivo: se faltar um recurso, embrulham o fake
 * no proprio arquivo de teste.
 *
 * Delegates: cotacao, cotacaoItem, cotacaoFornecedor, cotacaoResposta, cotacaoImportacao,
 * precoReferenciaConcorrente, fornecedorRegistro, produtoFornecedorReferencia, notaEntradaItem, notaEntrada,
 * pedidoCompra, cotacaoEnvio. Metodos: create, createMany, findUnique, findUniqueOrThrow, findFirst,
 * findFirstOrThrow, findMany, count, update, updateMany, upsert, delete, deleteMany.
 *
 * Fiel ao Postgres onde importa: violacao de unica lanca erro com code "P2002", registro ausente em update e
 * delete lanca "P2025", chave estrangeira inexistente lanca "P2003", exclusao de pai propaga em cascata
 * (Cotacao e filhos, CotacaoItem e respostas, NotaEntrada e itens), SetNull em CotacaoEnvio e RESTRICT em
 * PedidoCompra. Decimais ficam como foram recebidos (texto, numero ou Decimal); comparacoes usam Number().
 * `$queryRaw` emula `nextval` das sequences Cotacao_numeroCotacao_seq e PedidoCompra_numeroPedido_seq
 * (devolve `[{ nextval: BigInt }]`, como o Postgres).
 */
import { randomUUID } from "crypto";

import { Prisma } from "@prisma/client";

type Reg = Record<string, any>;

type AcaoPai = "cascade" | "restrict" | "setnull";

interface Pai {
  fk: string;
  modelo: string;
  acao: AcaoPai;
}

interface Relacao {
  modelo: string;
  tipo: "muitos" | "um";
  /** muitos: campo do FILHO que aponta para este registro; um: campo DESTE registro que aponta para o alvo. */
  fk: string;
}

interface Descricao {
  idTipo: "uuid" | "int";
  /** Cada item e uma chave unica (campos). Chaves compostas viram `a_b` no where do findUnique. */
  unicas: string[][];
  defaults: () => Reg;
  pais?: Pai[];
  relacoes?: Record<string, Relacao>;
}

const NULOS = (...campos: string[]): Reg => Object.fromEntries(campos.map((c) => [c, null]));

const NOMES_MODELOS = [
  "cotacao",
  "cotacaoItem",
  "cotacaoFornecedor",
  "cotacaoResposta",
  "cotacaoImportacao",
  "precoReferenciaConcorrente",
  "fornecedorRegistro",
  "produtoFornecedorReferencia",
  "notaEntrada",
  "notaEntradaItem",
  "pedidoCompra",
  "cotacaoEnvio",
] as const;

export type NomeModeloCotacao = (typeof NOMES_MODELOS)[number];

/** Delegate tipado de forma frouxa (args e retornos any): os testes dos planos seguintes escolhem o que afirmar. */
export interface DelegateFake {
  create(args?: any): Promise<any>;
  createMany(args?: any): Promise<{ count: number }>;
  findUnique(args?: any): Promise<any>;
  findUniqueOrThrow(args?: any): Promise<any>;
  findFirst(args?: any): Promise<any>;
  findFirstOrThrow(args?: any): Promise<any>;
  findMany(args?: any): Promise<any[]>;
  count(args?: any): Promise<number>;
  update(args?: any): Promise<any>;
  updateMany(args?: any): Promise<{ count: number }>;
  upsert(args?: any): Promise<any>;
  delete(args?: any): Promise<any>;
  deleteMany(args?: any): Promise<{ count: number }>;
}

const MODELOS: Record<NomeModeloCotacao, Descricao> = {
  cotacao: {
    idTipo: "uuid",
    unicas: [["numeroCotacao"]],
    defaults: () => ({
      status: "RASCUNHO",
      contadorItem: 0,
      contadorFornecedor: 0,
      ...NULOS("titulo", "observacao", "abertaEm", "fechadaEm", "canceladaEm"),
    }),
    relacoes: {
      itens: { modelo: "cotacaoItem", tipo: "muitos", fk: "cotacaoId" },
      fornecedores: { modelo: "cotacaoFornecedor", tipo: "muitos", fk: "cotacaoId" },
      importacoes: { modelo: "cotacaoImportacao", tipo: "muitos", fk: "cotacaoId" },
      pedidos: { modelo: "pedidoCompra", tipo: "muitos", fk: "cotacaoId" },
      envios: { modelo: "cotacaoEnvio", tipo: "muitos", fk: "cotacaoId" },
    },
  },
  cotacaoItem: {
    idTipo: "uuid",
    unicas: [["cotacaoId", "codigo"]],
    defaults: () => ({
      permiteFracionar: true,
      ...NULOS("idprodutoAthos", "nomeAthos", "unidade", "codigoBarra", "observacao"),
    }),
    pais: [{ fk: "cotacaoId", modelo: "cotacao", acao: "cascade" }],
    relacoes: {
      cotacao: { modelo: "cotacao", tipo: "um", fk: "cotacaoId" },
      respostas: { modelo: "cotacaoResposta", tipo: "muitos", fk: "cotacaoItemId" },
      concorrentes: { modelo: "precoReferenciaConcorrente", tipo: "muitos", fk: "cotacaoItemId" },
    },
  },
  cotacaoFornecedor: {
    idTipo: "uuid",
    unicas: [["cotacaoId", "codigo"], ["linkToken"]],
    defaults: () =>
      NULOS(
        "registroId",
        "idfornecedorAthos",
        "documento",
        "whatsapp",
        "email",
        "observacao",
        "linkToken",
        "linkExpiraEm",
        "linkRevogadoEm",
        "linkUltimoAcessoEm",
        "chatwootConversationId",
      ),
    pais: [{ fk: "cotacaoId", modelo: "cotacao", acao: "cascade" }],
    relacoes: {
      cotacao: { modelo: "cotacao", tipo: "um", fk: "cotacaoId" },
      respostas: { modelo: "cotacaoResposta", tipo: "muitos", fk: "cotacaoFornecedorId" },
      pedidos: { modelo: "pedidoCompra", tipo: "muitos", fk: "cotacaoFornecedorId" },
      envios: { modelo: "cotacaoEnvio", tipo: "muitos", fk: "cotacaoFornecedorId" },
    },
  },
  cotacaoResposta: {
    idTipo: "uuid",
    unicas: [["cotacaoItemId", "cotacaoFornecedorId"]],
    defaults: () => ({ situacao: "PENDENTE", ...NULOS("prazoDias", "observacao", "importacaoId") }),
    pais: [
      { fk: "cotacaoItemId", modelo: "cotacaoItem", acao: "cascade" },
      { fk: "cotacaoFornecedorId", modelo: "cotacaoFornecedor", acao: "cascade" },
    ],
    relacoes: {
      item: { modelo: "cotacaoItem", tipo: "um", fk: "cotacaoItemId" },
      fornecedor: { modelo: "cotacaoFornecedor", tipo: "um", fk: "cotacaoFornecedorId" },
    },
  },
  cotacaoImportacao: {
    idTipo: "uuid",
    unicas: [],
    defaults: () => ({ erros: [], avisos: [] }),
    pais: [{ fk: "cotacaoId", modelo: "cotacao", acao: "cascade" }],
    relacoes: { cotacao: { modelo: "cotacao", tipo: "um", fk: "cotacaoId" } },
  },
  precoReferenciaConcorrente: {
    idTipo: "uuid",
    unicas: [["cotacaoItemId", "fonte"]],
    defaults: () => ({ situacao: "PENDENTE", ...NULOS("importacaoId", "url", "dataConsulta", "observacao") }),
    pais: [{ fk: "cotacaoItemId", modelo: "cotacaoItem", acao: "cascade" }],
    relacoes: { item: { modelo: "cotacaoItem", tipo: "um", fk: "cotacaoItemId" } },
  },
  fornecedorRegistro: {
    idTipo: "uuid",
    unicas: [["documento"], ["idfornecedorAthos"]],
    defaults: () => ({ origem: "manual", ...NULOS("documento", "idfornecedorAthos", "whatsapp", "email", "observacao") }),
  },
  produtoFornecedorReferencia: {
    idTipo: "uuid",
    unicas: [["documento", "codigoFornecedor"]],
    defaults: () => ({}),
  },
  notaEntrada: {
    idTipo: "int",
    unicas: [["chaveAcesso"]],
    defaults: () => ({
      xmlCompleto: false,
      cienciaTentativas: 0,
      ...NULOS(
        "numero",
        "serie",
        "emitenteDocumento",
        "emitenteNome",
        "valorTotal",
        "dataEmissao",
        "xml",
        "nsu",
        "canceladaEm",
        "cienciaStatus",
        "cienciaEm",
        "cienciaUltimoErro",
      ),
    }),
    relacoes: { itens: { modelo: "notaEntradaItem", tipo: "muitos", fk: "notaEntradaId" } },
  },
  notaEntradaItem: {
    idTipo: "uuid",
    unicas: [["notaEntradaId", "nItem"]],
    defaults: () => NULOS("cEAN", "cEANTrib", "gtin", "ncm", "cfop", "uCom", "vDesc", "idprodutoAthos", "casamento"),
    pais: [{ fk: "notaEntradaId", modelo: "notaEntrada", acao: "cascade" }],
    relacoes: { nota: { modelo: "notaEntrada", tipo: "um", fk: "notaEntradaId" } },
  },
  pedidoCompra: {
    idTipo: "uuid",
    unicas: [["numeroPedido"]],
    defaults: () => NULOS("pdfObjectName", "canceladoEm"),
    pais: [
      { fk: "cotacaoId", modelo: "cotacao", acao: "restrict" },
      { fk: "cotacaoFornecedorId", modelo: "cotacaoFornecedor", acao: "restrict" },
    ],
    relacoes: {
      cotacao: { modelo: "cotacao", tipo: "um", fk: "cotacaoId" },
      fornecedor: { modelo: "cotacaoFornecedor", tipo: "um", fk: "cotacaoFornecedorId" },
    },
  },
  cotacaoEnvio: {
    idTipo: "uuid",
    unicas: [],
    defaults: () => NULOS("cotacaoFornecedorId", "pedidoCompraId", "erroCodigo", "chatwootConversationId"),
    pais: [
      { fk: "cotacaoId", modelo: "cotacao", acao: "cascade" },
      { fk: "cotacaoFornecedorId", modelo: "cotacaoFornecedor", acao: "setnull" },
    ],
    relacoes: {
      cotacao: { modelo: "cotacao", tipo: "um", fk: "cotacaoId" },
      fornecedor: { modelo: "cotacaoFornecedor", tipo: "um", fk: "cotacaoFornecedorId" },
    },
  },
};

/** Modelos cujo updatedAt e mantido pelo Prisma (@updatedAt); NotaEntradaItem so tem criadoEm. */
const SEM_ATUALIZADO_EM = new Set(["notaEntradaItem", "cotacaoImportacao", "cotacaoEnvio"]);

function erroPrisma(code: string, mensagem: string, meta?: Reg): Error {
  const e = new Error(mensagem) as Error & { code: string; meta?: Reg };
  e.code = code;
  if (meta) e.meta = meta;
  return e;
}

function normalizar(valor: unknown): unknown {
  return valor === Prisma.DbNull || valor === Prisma.JsonNull ? null : valor;
}

function numerico(v: unknown): number {
  if (v instanceof Date) return v.getTime();
  if (typeof v === "bigint") return Number(v);
  return Number(typeof v === "object" && v !== null ? String(v) : v);
}

function igual(a: unknown, b: unknown): boolean {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  return (a ?? null) === (b ?? null);
}

function comparar(a: unknown, b: unknown): number {
  if (a === null || a === undefined) return b === null || b === undefined ? 0 : 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === "string" && typeof b === "string") return a < b ? -1 : a > b ? 1 : 0;
  const x = numerico(a);
  const y = numerico(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

export function criarPrismaCotacaoFake() {
  const tabelas: Record<string, Reg[]> = Object.fromEntries(NOMES_MODELOS.map((m) => [m, []]));
  const sequencias: Record<string, number> = { Cotacao_numeroCotacao_seq: 0, PedidoCompra_numeroPedido_seq: 0 };
  const contadorInt: Record<string, number> = { notaEntrada: 0 };

  // ---------- where ----------
  function casaCampo(reg: Reg, campo: string, cond: unknown, modelo: string): boolean {
    const rel = MODELOS[modelo as NomeModeloCotacao].relacoes?.[campo];
    if (rel) return casaRelacao(reg, rel, cond as Reg | null);
    const valor = reg[campo];
    if (cond !== null && typeof cond === "object" && !(cond instanceof Date) && !Prisma.Decimal.isDecimal(cond)) {
      const c = cond as Reg;
      const insensitive = c.mode === "insensitive";
      const txt = (v: unknown) => (insensitive ? String(v).toLowerCase() : String(v));
      if ("equals" in c && !igual(valor, c.equals)) return false;
      if ("in" in c && !(c.in as unknown[]).some((x) => igual(valor, x))) return false;
      if ("notIn" in c && (c.notIn as unknown[]).some((x) => igual(valor, x))) return false;
      if ("not" in c) {
        const n = c.not;
        if (n !== null && typeof n === "object" && !(n instanceof Date) && !Prisma.Decimal.isDecimal(n)) {
          if (casaCampo(reg, campo, n, modelo)) return false;
        } else if (igual(valor, n)) return false;
      }
      if ("gte" in c && (valor == null || comparar(valor, c.gte) < 0)) return false;
      if ("gt" in c && (valor == null || comparar(valor, c.gt) <= 0)) return false;
      if ("lte" in c && (valor == null || comparar(valor, c.lte) > 0)) return false;
      if ("lt" in c && (valor == null || comparar(valor, c.lt) >= 0)) return false;
      if ("contains" in c && (valor == null || !txt(valor).includes(txt(c.contains)))) return false;
      if ("startsWith" in c && (valor == null || !txt(valor).startsWith(txt(c.startsWith)))) return false;
      if ("endsWith" in c && (valor == null || !txt(valor).endsWith(txt(c.endsWith)))) return false;
      return true;
    }
    return igual(valor, cond);
  }

  function casaRelacao(reg: Reg, rel: Relacao, filtro: Reg | null): boolean {
    if (rel.tipo === "um") {
      const alvo = tabelas[rel.modelo].find((x) => x.id === reg[rel.fk]);
      if (filtro === null) return !alvo;
      const f = (filtro.is ?? filtro.isNot ?? filtro) as Reg;
      const ok = !!alvo && casa(alvo, f, rel.modelo);
      return "isNot" in filtro ? !ok : ok;
    }
    const filhos = tabelas[rel.modelo].filter((x) => x[rel.fk] === reg.id);
    if (filtro && "some" in filtro && !filhos.some((f) => casa(f, filtro.some, rel.modelo))) return false;
    if (filtro && "none" in filtro && filhos.some((f) => casa(f, filtro.none, rel.modelo))) return false;
    if (filtro && "every" in filtro && !filhos.every((f) => casa(f, filtro.every, rel.modelo))) return false;
    return true;
  }

  function casa(reg: Reg, where: Reg | undefined, modelo: string): boolean {
    if (!where) return true;
    for (const [campo, cond] of Object.entries(where)) {
      if (cond === undefined) continue;
      if (campo === "AND") {
        const lista = Array.isArray(cond) ? cond : [cond];
        if (!lista.every((w) => casa(reg, w, modelo))) return false;
      } else if (campo === "OR") {
        if (!(cond as Reg[]).some((w) => casa(reg, w, modelo))) return false;
      } else if (campo === "NOT") {
        const lista = Array.isArray(cond) ? cond : [cond];
        if (lista.some((w) => casa(reg, w, modelo))) return false;
      } else if (!casaCampo(reg, campo, cond, modelo)) return false;
    }
    return true;
  }

  // ---------- projecao (select / include) ----------
  function ordenar(lista: Reg[], orderBy: Reg | Reg[] | undefined): Reg[] {
    if (!orderBy) return lista;
    const chaves = (Array.isArray(orderBy) ? orderBy : [orderBy]).flatMap((o) => Object.entries(o));
    return [...lista].sort((a, b) => {
      for (const [campo, dir] of chaves) {
        const r = comparar(a[campo], b[campo]);
        if (r !== 0) return dir === "desc" ? -r : r;
      }
      return 0;
    });
  }

  function projetar(modelo: string, reg: Reg, opts: { select?: Reg; include?: Reg }): Reg {
    const { select, include } = opts;
    const relacoes = MODELOS[modelo as NomeModeloCotacao].relacoes ?? {};
    const sub = (nome: string, arg: unknown): unknown => {
      const rel = relacoes[nome];
      const a = arg === true ? {} : (arg as Reg);
      if (rel.tipo === "um") {
        const alvo = tabelas[rel.modelo].find((x) => x.id === reg[rel.fk]);
        return alvo ? projetar(rel.modelo, alvo, a) : null;
      }
      let filhos = tabelas[rel.modelo].filter((x) => x[rel.fk] === reg.id && casa(x, a.where, rel.modelo));
      filhos = ordenar(filhos, a.orderBy);
      if (a.skip) filhos = filhos.slice(a.skip);
      if (a.take !== undefined) filhos = filhos.slice(0, a.take);
      return filhos.map((f) => projetar(rel.modelo, f, a));
    };
    const contar = (arg: Reg): Reg => {
      const nomes = arg === (true as unknown) ? Object.keys(relacoes) : Object.keys(arg.select ?? {});
      return Object.fromEntries(
        nomes.map((n) => {
          const rel = relacoes[n];
          return [n, tabelas[rel.modelo].filter((x) => x[rel.fk] === reg.id).length];
        }),
      );
    };
    let saida: Reg;
    if (select) {
      saida = {};
      for (const [k, v] of Object.entries(select)) {
        if (!v) continue;
        if (k === "_count") saida._count = contar(v as Reg);
        else if (relacoes[k]) saida[k] = sub(k, v);
        else saida[k] = reg[k];
      }
      return saida;
    }
    saida = { ...reg };
    for (const [k, v] of Object.entries(include ?? {})) {
      if (!v) continue;
      if (k === "_count") saida._count = contar(v as Reg);
      else if (relacoes[k]) saida[k] = sub(k, v);
    }
    return saida;
  }

  // ---------- escrita ----------
  function aplicarDados(alvo: Reg, dados: Reg): void {
    for (const [k, v] of Object.entries(dados)) {
      if (v === undefined) continue;
      if (v !== null && typeof v === "object" && !(v instanceof Date) && !Prisma.Decimal.isDecimal(v) && !Array.isArray(v) && ("increment" in v || "decrement" in v || "set" in v)) {
        const atual = numerico(alvo[k] ?? 0);
        if ("increment" in v) alvo[k] = atual + numerico(v.increment);
        else if ("decrement" in v) alvo[k] = atual - numerico(v.decrement);
        else alvo[k] = normalizar(v.set);
        continue;
      }
      alvo[k] = normalizar(v);
    }
  }

  function chavesConflitantes(modelo: string, candidato: Reg, ignorar?: Reg): string[] | null {
    for (const unica of MODELOS[modelo as NomeModeloCotacao].unicas) {
      // Postgres: NULL nao conflita com NULL em indice unico.
      if (unica.some((c) => candidato[c] === null || candidato[c] === undefined)) continue;
      const bate = tabelas[modelo].some((x) => x !== ignorar && unica.every((c) => igual(x[c], candidato[c])));
      if (bate) return unica;
    }
    return null;
  }

  function conferirPais(modelo: string, reg: Reg): void {
    for (const pai of MODELOS[modelo as NomeModeloCotacao].pais ?? []) {
      const v = reg[pai.fk];
      if (v === null || v === undefined) continue;
      if (!tabelas[pai.modelo].some((x) => x.id === v)) {
        throw erroPrisma("P2003", `Foreign key constraint failed on the field: ${pai.fk}`, { field_name: pai.fk });
      }
    }
  }

  function criarRegistro(modelo: string, data: Reg): Reg {
    const desc = MODELOS[modelo as NomeModeloCotacao];
    const agora = new Date();
    const novo: Reg = { ...desc.defaults() };
    if (desc.idTipo === "int") {
      contadorInt[modelo] = (contadorInt[modelo] ?? 0) + 1;
      novo.id = contadorInt[modelo];
    } else {
      novo.id = randomUUID();
    }
    novo.criadoEm = agora;
    if (!SEM_ATUALIZADO_EM.has(modelo)) novo.atualizadoEm = agora;
    aplicarDados(novo, data);
    const conflito = chavesConflitantes(modelo, novo);
    if (conflito) {
      throw erroPrisma("P2002", `Unique constraint failed on the fields: (${conflito.join(",")})`, { target: conflito });
    }
    conferirPais(modelo, novo);
    tabelas[modelo].push(novo);
    return novo;
  }

  function excluirRegistro(modelo: string, reg: Reg): void {
    for (const [nomeFilho, desc] of Object.entries(MODELOS)) {
      for (const pai of desc.pais ?? []) {
        if (pai.modelo !== modelo) continue;
        const filhos = tabelas[nomeFilho].filter((x) => x[pai.fk] === reg.id);
        if (filhos.length === 0) continue;
        if (pai.acao === "restrict") {
          throw erroPrisma("P2003", `Foreign key constraint failed on the field: ${pai.fk}`, { field_name: pai.fk });
        }
        for (const f of filhos) {
          if (pai.acao === "setnull") f[pai.fk] = null;
          else excluirRegistro(nomeFilho, f);
        }
      }
    }
    const i = tabelas[modelo].indexOf(reg);
    if (i >= 0) tabelas[modelo].splice(i, 1);
  }

  /** where unico: campo simples ou chave composta `a_b`. */
  function localizarUnico(modelo: string, where: Reg): Reg | undefined {
    const plano: Reg = {};
    for (const [k, v] of Object.entries(where)) {
      if (v !== null && typeof v === "object" && !(v instanceof Date) && !Prisma.Decimal.isDecimal(v) && !(k in (MODELOS[modelo as NomeModeloCotacao].relacoes ?? {})) && k.includes("_")) {
        Object.assign(plano, v);
      } else plano[k] = v;
    }
    return tabelas[modelo].find((x) => casa(x, plano, modelo));
  }

  function fabricar(modelo: NomeModeloCotacao): DelegateFake {
    const achar = (args: Reg = {}): Reg[] => {
      let lista = tabelas[modelo].filter((x) => casa(x, args.where, modelo));
      lista = ordenar(lista, args.orderBy);
      if (args.distinct) {
        const vistos = new Set<string>();
        lista = lista.filter((x) => {
          const k = JSON.stringify((args.distinct as string[]).map((c) => x[c]));
          if (vistos.has(k)) return false;
          vistos.add(k);
          return true;
        });
      }
      if (args.skip) lista = lista.slice(args.skip);
      if (args.take !== undefined) lista = lista.slice(0, args.take);
      return lista;
    };
    const proj = (reg: Reg, args: Reg = {}) => projetar(modelo, reg, { select: args.select, include: args.include });

    const delegate: DelegateFake = {
      create: async (args: Reg) => proj(criarRegistro(modelo, args.data), args),
      createMany: async (args: { data: Reg[]; skipDuplicates?: boolean }) => {
        let count = 0;
        for (const d of args.data) {
          try {
            criarRegistro(modelo, d);
            count += 1;
          } catch (e) {
            if (args.skipDuplicates && (e as { code?: string }).code === "P2002") continue;
            throw e;
          }
        }
        return { count };
      },
      findUnique: async (args: Reg) => {
        const r = localizarUnico(modelo, args.where);
        return r ? proj(r, args) : null;
      },
      findUniqueOrThrow: async (args: Reg) => {
        const r = localizarUnico(modelo, args.where);
        if (!r) throw erroPrisma("P2025", "No record was found for a query.");
        return proj(r, args);
      },
      findFirst: async (args: Reg = {}) => {
        const r = achar(args)[0];
        return r ? proj(r, args) : null;
      },
      findFirstOrThrow: async (args: Reg = {}) => {
        const r = achar(args)[0];
        if (!r) throw erroPrisma("P2025", "No record was found for a query.");
        return proj(r, args);
      },
      findMany: async (args: Reg = {}) => achar(args).map((r) => proj(r, args)),
      count: async (args: Reg = {}) => achar({ where: args.where }).length,
      update: async (args: Reg) => {
        const r = localizarUnico(modelo, args.where);
        if (!r) throw erroPrisma("P2025", "An operation failed because it depends on one or more records that were required but not found.");
        const copia = { ...r };
        aplicarDados(copia, args.data);
        if (!SEM_ATUALIZADO_EM.has(modelo)) copia.atualizadoEm = new Date();
        const conflito = chavesConflitantes(modelo, copia, r);
        if (conflito) {
          throw erroPrisma("P2002", `Unique constraint failed on the fields: (${conflito.join(",")})`, { target: conflito });
        }
        conferirPais(modelo, copia);
        Object.assign(r, copia);
        return proj(r, args);
      },
      updateMany: async (args: Reg) => {
        const alvos = achar({ where: args.where });
        for (const r of alvos) {
          const copia = { ...r };
          aplicarDados(copia, args.data);
          if (!SEM_ATUALIZADO_EM.has(modelo)) copia.atualizadoEm = new Date();
          const conflito = chavesConflitantes(modelo, copia, r);
          if (conflito) {
            throw erroPrisma("P2002", `Unique constraint failed on the fields: (${conflito.join(",")})`, { target: conflito });
          }
          Object.assign(r, copia);
        }
        return { count: alvos.length };
      },
      upsert: async (args: Reg) => {
        const r = localizarUnico(modelo, args.where);
        if (!r) return delegate.create({ data: args.create, select: args.select, include: args.include });
        return delegate.update({ where: args.where, data: args.update, select: args.select, include: args.include });
      },
      delete: async (args: Reg) => {
        const r = localizarUnico(modelo, args.where);
        if (!r) throw erroPrisma("P2025", "An operation failed because it depends on one or more records that were required but not found.");
        const copia = proj(r, args);
        excluirRegistro(modelo, r);
        return copia;
      },
      deleteMany: async (args: Reg = {}) => {
        const alvos = achar({ where: args.where });
        for (const r of alvos) {
          if (tabelas[modelo].includes(r)) excluirRegistro(modelo, r);
        }
        return { count: alvos.length };
      },
    };
    return delegate;
  }

  const delegates = Object.fromEntries(NOMES_MODELOS.map((m) => [m, fabricar(m)])) as Record<NomeModeloCotacao, DelegateFake>;

  const fake = {
    ...delegates,
    /** Estado cru por delegate, para semear e inspecionar nos testes. */
    _tabelas: tabelas,
    /** Valor corrente das sequences emuladas. */
    _sequencias: sequencias,
    /** Array de promessas ou funcao que recebe o proprio fake como `tx`. */
    $transaction: async (operacoes: Array<Promise<unknown>> | ((tx: any) => Promise<unknown>)): Promise<any> =>
      typeof operacoes === "function" ? operacoes(fake) : Promise.all(operacoes),
    /**
     * Aceita tagged template (`$queryRaw\`...\``) ou Prisma.sql. Reconhece `nextval` das duas sequences e
     * devolve `[{ nextval: BigInt }]`. Qualquer outro SQL devolve lista vazia.
     */
    $queryRaw: async (primeiro: any, ..._valores: unknown[]): Promise<any[]> => {
      const texto: string = Array.isArray(primeiro) ? primeiro.join("") : (primeiro?.strings ?? []).join("");
      if (texto.includes("nextval")) {
        for (const nome of Object.keys(sequencias)) {
          if (texto.includes(nome)) {
            sequencias[nome] += 1;
            return [{ nextval: BigInt(sequencias[nome]) }];
          }
        }
      }
      return [];
    },
  };
  return fake;
}

export type PrismaCotacaoFake = ReturnType<typeof criarPrismaCotacaoFake>;
