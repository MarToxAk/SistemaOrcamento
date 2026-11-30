// Logica pura do gate "so pelo Chatwoot" (Fase 58, D-16/D-21/D-22).
// Modulo autocontido: sem imports e sem enums, para rodar sob type stripping do Node
// em apps/frontend/scripts/checar-chatwoot-gate.mjs. As regras sao as do handshake de
// /orcamento (orcamento/page.tsx no commit base), movidas sem mudar comportamento.

export type EstadoValidacao = "checking" | "valid" | "invalid";

export const ATRASO_RETENTATIVA_MS = 1200;
export const ATRASO_VALIDACAO_MS = 3500;

export const MENSAGEM_FORA_DO_CHATWOOT = "Esta página deve ser acessada através do Chatwoot";
export const MENSAGEM_SEM_CONTEXTO = "Não foi possível validar o contexto da conversa no Chatwoot";

export function parseMaybeNumber(value: unknown): number | undefined {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function parseObjectMaybe(value: unknown): Record<string, any> | null {
  if (!value) return null;
  if (typeof value === "object") return value as Record<string, any>;
  if (typeof value !== "string") return null;

  try {
    const parsed = JSON.parse(value) as unknown;
    return typeof parsed === "object" && parsed ? (parsed as Record<string, any>) : null;
  } catch {
    return null;
  }
}

export function parseIncomingMessagePayload(data: unknown): Record<string, any> | null {
  if (!data) return null;
  if (typeof data === "object") return data as Record<string, any>;
  if (typeof data !== "string") return null;

  try {
    const parsed = JSON.parse(data) as unknown;
    return typeof parsed === "object" && parsed ? (parsed as Record<string, any>) : null;
  } catch {
    return null;
  }
}

export function normalizeChatwootPayload(raw: Record<string, any>) {
  const dataObj = parseObjectMaybe(raw.data) ?? parseObjectMaybe(raw.payload) ?? raw;
  const nestedDataObj = parseObjectMaybe(dataObj?.data) ?? dataObj;

  const conversation =
    nestedDataObj?.conversation ??
    dataObj?.conversation ??
    nestedDataObj?.meta?.conversation ??
    raw?.conversation ??
    {};

  const contact =
    nestedDataObj?.contact ??
    dataObj?.contact ??
    nestedDataObj?.meta?.sender ??
    dataObj?.meta?.sender ??
    raw?.meta?.sender ??
    raw?.contact ??
    raw?.sender ??
    {};

  return { conversation, contact };
}

// Bypass de desenvolvimento: NODE_ENV development ou host local.
export function ehAmbienteDeDesenvolvimento(nodeEnv: string | undefined, hostname: string | undefined): boolean {
  return (
    nodeEnv === "development" ||
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "0.0.0.0"
  );
}

// Ids vindos da URL. Mantem a avaliacao original: parseMaybeNumber(params.get(x)) devolve 0
// (nao undefined) quando o parametro falta, porque Number(null) === 0; por isso o encadeamento
// com ?? so enxerga o primeiro parametro da lista (chatid / chatwootContactId). Comportamento
// de /orcamento preservado de proposito (D-21); ver 58-06-SUMMARY.md (Deferred Issues).
export function contextoDaUrl(search: string): {
  conversationId: number | undefined;
  chatwootContactId: number | undefined;
} {
  const params = new URLSearchParams(search);
  const convParam =
    parseMaybeNumber(params.get("chatid")) ??
    parseMaybeNumber(params.get("conversationId")) ??
    parseMaybeNumber(params.get("conversation_id"));
  const contactParam =
    parseMaybeNumber(params.get("chatwootContactId")) ??
    parseMaybeNumber(params.get("chatwoot_contact_id")) ??
    parseMaybeNumber(params.get("contact_id"));

  return {
    conversationId: convParam && convParam > 0 ? convParam : undefined,
    chatwootContactId: contactParam && contactParam > 0 ? contactParam : undefined,
  };
}

// Extrai os ids positivos de uma mensagem do Chatwoot. null quando o payload e invalido
// ou quando nenhum dos dois ids e positivo (o handler antigo nao fazia nada nesses casos).
export function extrairContextoDaMensagem(
  data: unknown,
): { convId: number | undefined; contactId: number | undefined } | null {
  const payload = parseIncomingMessagePayload(data);
  if (!payload) return null;

  const { conversation, contact } = normalizeChatwootPayload(payload);
  const convId = parseMaybeNumber(conversation?.id);
  const contactId = parseMaybeNumber(contact?.id);
  const convValido = convId !== undefined && convId > 0 ? convId : undefined;
  const contactValido = contactId !== undefined && contactId > 0 ? contactId : undefined;
  if (convValido === undefined && contactValido === undefined) return null;

  return { convId: convValido, contactId: contactValido };
}

// Decisao do timer de validacao: null significa "nao muda nada".
// noIframe = a pagina nao esta dentro de um iframe (window.parent === window).
export function decidirEstadoNoTimeout(entrada: {
  noIframe: boolean;
  validado: boolean;
}): { estado: "invalid"; mensagem: string } | null {
  if (entrada.noIframe) {
    return { estado: "invalid", mensagem: MENSAGEM_FORA_DO_CHATWOOT };
  }
  if (!entrada.validado) {
    return { estado: "invalid", mensagem: MENSAGEM_SEM_CONTEXTO };
  }
  return null;
}

// Regra de origem da mensagem (D-22, WR-02). Frouxo (/orcamento hoje): qualquer origem passa.
// Estrito: so mensagens cuja janela e a janela pai (e nao a propria pagina) e, quando a origem
// esperada do pai e conhecida, cuja `event.origin` e exatamente essa origem.
export function aceitaMensagem(entrada: {
  source: unknown;
  pai: unknown;
  exigirOrigemPai: boolean;
  /** `event.origin` da mensagem. */
  origem?: string | null;
  /** Origem esperada do pai (ver `resolverOrigemEsperada`); ausente = so a checagem da janela. */
  origemEsperada?: string | null;
  /** A janela da propria pagina: no topo `window.parent === window`, e o proprio frame nao e um pai valido. */
  janelaPropria?: unknown;
}): boolean {
  if (!entrada.exigirOrigemPai) return true;
  if (entrada.source === null || entrada.source === undefined) return false;
  if (entrada.janelaPropria !== undefined && entrada.source === entrada.janelaPropria) return false;
  if (entrada.source !== entrada.pai) return false;
  if (typeof entrada.origemEsperada === "string" && entrada.origemEsperada !== "") {
    return entrada.origem === entrada.origemEsperada;
  }
  return true;
}

const ORIGEM_INVALIDA = "origem-invalida-configurada";

function origemDeUrl(valor: string): string | null {
  try {
    const o = new URL(valor).origin;
    return o && o !== "null" ? o : null;
  } catch {
    return null;
  }
}

// Origem esperada do Chatwoot que hospeda o iframe (WR-02). Prioridade:
//  1. NEXT_PUBLIC_CHATWOOT_ORIGIN, quando definida (valor invalido => nada passa, falha fechada);
//  2. location.ancestorOrigins[0] (origem do pai imediato, quando o navegador expoe);
//  3. origem de document.referrer, ignorada se for a propria origem da pagina (navegacao interna no iframe);
//  4. null: so a checagem da janela (comportamento anterior).
export function resolverOrigemEsperada(entrada: {
  envOrigem?: string | null;
  ancestorOrigins?: ArrayLike<string> | null;
  referrer?: string | null;
  origemPropria?: string | null;
}): string | null {
  const env = typeof entrada.envOrigem === "string" ? entrada.envOrigem.trim() : "";
  if (env !== "") return origemDeUrl(env) ?? ORIGEM_INVALIDA;

  const ancestral = entrada.ancestorOrigins && entrada.ancestorOrigins.length > 0 ? entrada.ancestorOrigins[0] : null;
  if (typeof ancestral === "string" && ancestral !== "") {
    const o = origemDeUrl(ancestral);
    if (o) return o;
  }

  const referrer = typeof entrada.referrer === "string" ? entrada.referrer.trim() : "";
  if (referrer !== "") {
    const o = origemDeUrl(referrer);
    if (o && o !== entrada.origemPropria) return o;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Aba propria (propostas): a pagina aberta no Chatwoot abre a proposta numa aba nova do
// navegador. A aba nova nao tem o Chatwoot como pai; ela pede a liberacao a quem a abriu
// (window.opener), que precisa ser uma pagina do proprio sistema (mesma origem) ja liberada.
// Depois de liberada, a aba guarda o contexto no sessionStorage (vale so para essa aba,
// sobrevive a recarregar e a navegar entre lista e detalhe).

export const TIPO_PEDIDO_ABA = "bomcusto-gate:pedir";
export const TIPO_RESPOSTA_ABA = "bomcusto-gate:liberado";
export const CHAVE_SESSAO_ABA = "bomcusto-gate-aba";

export type ContextoAba = { conversationId: number | undefined; chatwootContactId: number | undefined };

function idPositivo(valor: unknown): number | undefined {
  return typeof valor === "number" && Number.isInteger(valor) && valor > 0 ? valor : undefined;
}

// Lado de quem abriu: so responde a pedido de janela da mesma origem e que nao seja ela mesma.
export function ehPedidoDeAba(entrada: {
  data: unknown;
  origem?: string | null;
  origemPropria: string;
  source: unknown;
  janelaPropria: unknown;
}): boolean {
  if (!entrada.source || entrada.source === entrada.janelaPropria) return false;
  if (entrada.origem !== entrada.origemPropria) return false;
  const d = entrada.data as { tipo?: unknown } | null;
  return !!d && typeof d === "object" && d.tipo === TIPO_PEDIDO_ABA;
}

// Lado da aba nova: so aceita a resposta da janela que a abriu, na mesma origem.
export function lerRespostaDeAba(entrada: {
  data: unknown;
  origem?: string | null;
  origemPropria: string;
  source: unknown;
  opener: unknown;
}): ContextoAba | null {
  if (!entrada.opener || entrada.source !== entrada.opener) return null;
  if (entrada.origem !== entrada.origemPropria) return null;
  const d = entrada.data as { tipo?: unknown; conversationId?: unknown; chatwootContactId?: unknown } | null;
  if (!d || typeof d !== "object" || d.tipo !== TIPO_RESPOSTA_ABA) return null;
  return { conversationId: idPositivo(d.conversationId), chatwootContactId: idPositivo(d.chatwootContactId) };
}

export function serializarContextoAba(ctx: ContextoAba): string {
  return JSON.stringify({ v: 1, conversationId: ctx.conversationId ?? null, chatwootContactId: ctx.chatwootContactId ?? null });
}

export function lerContextoAbaSalvo(valor: string | null | undefined): ContextoAba | null {
  if (!valor) return null;
  try {
    const d = JSON.parse(valor) as { v?: unknown; conversationId?: unknown; chatwootContactId?: unknown } | null;
    if (!d || typeof d !== "object" || d.v !== 1) return null;
    return { conversationId: idPositivo(d.conversationId), chatwootContactId: idPositivo(d.chatwootContactId) };
  } catch {
    return null;
  }
}
