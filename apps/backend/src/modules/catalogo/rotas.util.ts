/**
 * Quick 270101-f19: le as rotas de um controller pelos metadados do Nest e compara com o catalogo do MCP
 * (apps/mcp/catalogo/operacoes.json). Funcoes puras, usadas so pelo teste de cobertura: nada aqui roda no sistema.
 */
import { RequestMethod } from "@nestjs/common";
import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";

import { AdminAuthGuard } from "../security/admin-auth.guard";
import { CalculadoraAppAuthGuard } from "../security/calculadora-app-auth.guard";
import { IS_PUBLIC_KEY } from "../security/security.constants";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Controller = abstract new (...args: any[]) => unknown;

export interface Rota {
  /** "GET cobranca/boleto/:id", sem o prefixo api. */
  operacao: string;
  controller: string;
  handler: string;
  publica: boolean;
  admin: boolean;
  chaveCalculadora: boolean;
}

export interface EntradaCatalogo {
  operacao: string;
  area: string;
  classe: string;
  admin: boolean;
  token_athos: boolean;
  chave_calculadora: boolean;
  resumo: string;
  efeitos: string;
  motivo?: string;
  instrucoes?: string;
  parametros?: Array<{ nome: string; em: string; tipo: string; obrigatorio: boolean; descricao: string }>;
}

export const CLASSES = ["leitura", "escrita", "sensivel", "bloqueada"];

/** Unicas rotas que nao sao GET e so leem. Acrescentar aqui exige conferir o servico chamado. */
export const LEITURA_SEM_GET = [
  "POST athos/contas-receber/cliente/:idcliente/nf-status",
  "POST athos/produtos/:idproduto/recalculo-compostos/previa",
  "POST athos/produtos/conferencia-ibscbs",
  "POST cobranca/boleto/:id/atualizacao/previa",
  "POST cobranca/boleto/preview",
  "POST cobranca/boleto/titulos-em-uso",
  "POST cobranca/nfse/titulos-em-uso",
  "POST cobranca/notas-entrada/zip",
  "POST cobranca/notas/por-titulos",
  "POST cobranca/notas/zip",
  "POST propostas/lista/analisar",
];

/** Unicos DELETE que nao sao sensiveis nem bloqueados. */
export const ESCRITA_POR_DELETE = [
  "DELETE athos/produtos/:idprodutomaster/composicao/:idprodutodetail",
  "DELETE cotacoes/:id/fornecedores/:fornecedorId/link",
  "DELETE propostas/:id/itens/:itemId",
];

/** GET que grava e pode avisar o cliente: nunca pode virar leitura. */
export const GET_COM_EFEITO = ["GET quotes/:id", "GET quotes/:id/payment-status"];

function caminhos(valor: unknown): string[] {
  const lista = Array.isArray(valor) ? valor : [valor];
  return lista.map((c) => String(c ?? "").replace(/^\/+|\/+$/g, ""));
}

/** Rotas na ordem em que o Nest as registra. Caminho em lista vira uma rota por caminho. */
export function rotasDoController(classe: Controller): Rota[] {
  if (!Reflect.hasMetadata(PATH_METADATA, classe)) return [];
  const proto = classe.prototype as Record<string, unknown>;
  const rotas: Rota[] = [];
  for (const handler of Object.getOwnPropertyNames(proto)) {
    const metodo = proto[handler];
    if (handler === "constructor" || typeof metodo !== "function" || !Reflect.hasMetadata(METHOD_METADATA, metodo)) continue;
    const verbo = RequestMethod[Reflect.getMetadata(METHOD_METADATA, metodo) as number];
    const guards = [metodo, classe].flatMap((alvo) => (Reflect.getMetadata(GUARDS_METADATA, alvo) as unknown[]) ?? []);
    for (const base of caminhos(Reflect.getMetadata(PATH_METADATA, classe))) {
      for (const sub of caminhos(Reflect.getMetadata(PATH_METADATA, metodo))) {
        rotas.push({
          operacao: `${verbo} ${[base, sub].filter(Boolean).join("/")}`,
          controller: classe.name,
          handler,
          publica: Boolean(Reflect.getMetadata(IS_PUBLIC_KEY, metodo) ?? Reflect.getMetadata(IS_PUBLIC_KEY, classe)),
          admin: guards.includes(AdminAuthGuard),
          chaveCalculadora: guards.includes(CalculadoraAppAuthGuard),
        });
      }
    }
  }
  return rotas;
}

/** Problemas do catalogo em relacao as rotas; lista vazia = tudo certo. */
export function conferirCatalogo(rotas: Rota[], entradas: EntradaCatalogo[], areas: string[]): string[] {
  const problemas: string[] = [];
  const porOperacao = new Map<string, EntradaCatalogo>();
  for (const e of entradas) {
    if (porOperacao.has(e.operacao)) problemas.push(`${e.operacao}: entrada repetida`);
    porOperacao.set(e.operacao, e);
    if (!CLASSES.includes(e.classe)) problemas.push(`${e.operacao}: classe ausente ou desconhecida`);
    if (!areas.includes(e.area)) problemas.push(`${e.operacao}: area desconhecida`);
    if (!e.resumo?.trim() || !e.efeitos?.trim()) problemas.push(`${e.operacao}: falta resumo ou efeitos`);
    if (["sensivel", "bloqueada"].includes(e.classe) && !e.motivo?.trim()) problemas.push(`${e.operacao}: falta o motivo`);
    if (e.classe === "sensivel" && !e.instrucoes?.trim()) problemas.push(`${e.operacao}: falta instrucao`);

    const [verbo] = e.operacao.split(" ");
    if (e.classe === "leitura" && verbo !== "GET" && !LEITURA_SEM_GET.includes(e.operacao)) {
      problemas.push(`${e.operacao}: nao e GET e nao esta na lista de leituras conferidas`);
    }
    if (e.classe === "escrita" && verbo === "DELETE" && !ESCRITA_POR_DELETE.includes(e.operacao)) {
      problemas.push(`${e.operacao}: DELETE precisa ser sensivel ou bloqueada`);
    }
    if (GET_COM_EFEITO.includes(e.operacao) && e.classe !== "sensivel") {
      problemas.push(`${e.operacao}: GET com efeito precisa ser sensivel`);
    }
    if (e.classe === "leitura") {
      const noCaminho = (e.parametros ?? []).filter((p) => p.em === "caminho").map((p) => p.nome);
      const esperados = [...e.operacao.matchAll(/:(\w+)/g)].map((m) => m[1]);
      if (noCaminho.join() !== esperados.join()) problemas.push(`${e.operacao}: parametros do caminho diferentes da rota`);
    }
  }

  const vistas = new Set<string>();
  for (const r of rotas) {
    vistas.add(r.operacao);
    const e = porOperacao.get(r.operacao);
    if (!e) {
      problemas.push(`${r.operacao}: rota sem entrada no catalogo (${r.controller}.${r.handler})`);
      continue;
    }
    if (r.publica && e.classe !== "bloqueada") problemas.push(`${r.operacao}: rota publica precisa ser bloqueada`);
    if (r.admin !== e.admin) problemas.push(`${r.operacao}: marca admin diferente da rota`);
    if (r.chaveCalculadora !== e.chave_calculadora) problemas.push(`${r.operacao}: marca chave_calculadora diferente da rota`);
  }
  for (const operacao of porOperacao.keys()) {
    if (!vistas.has(operacao)) problemas.push(`${operacao}: entrada sem rota`);
  }
  return problemas;
}

/** Rotas encobertas por outra declarada antes no mesmo controller: a chamada cairia na errada. */
export function rotasEncobertas(rotas: Rota[]): string[] {
  return rotas
    .filter((r, i) =>
      rotas.slice(0, i).some((anterior) => {
        if (anterior.controller !== r.controller) return false;
        const a = anterior.operacao.split(/[ /]/);
        const b = r.operacao.split(/[ /]/);
        return a.length === b.length && a.every((parte, j) => parte.startsWith(":") || parte === b[j]);
      }),
    )
    .map((r) => r.operacao);
}
