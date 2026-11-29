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

// Regra de origem da mensagem (D-22). Frouxo (/orcamento hoje): qualquer origem passa.
// Estrito: so mensagens cuja origem e a janela pai.
export function aceitaMensagem(entrada: {
  source: unknown;
  pai: unknown;
  exigirOrigemPai: boolean;
}): boolean {
  if (!entrada.exigirOrigemPai) return true;
  return entrada.source !== null && entrada.source !== undefined && entrada.source === entrada.pai;
}
