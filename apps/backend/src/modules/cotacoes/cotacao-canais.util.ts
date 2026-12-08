/**
 * Fase 61 (plano 61-03): resolucao pura dos canais de envio ao fornecedor (D-16, D-19, D-01).
 * - WhatsApp: caixa Chatwoot DEDICADA (COTACAO_CHATWOOT_INBOX_ID), fora da lista de automacao do cliente.
 * - E-mail: conta comercial@ com COTACAO_SMTP_* (nunca as SMTP_* da cobranca).
 * Sem Nest: recebe um Record de variaveis; os servicos leem os valores via ConfigService.
 * Os motivos citam NOMES de variaveis, nunca valores (T-61-11).
 */

export type EnvCotacao = Record<string, string | undefined>;

export type CanalChatwootEstado = { ativo: true; inboxId: number } | { ativo: false; motivo: string };

export type CanalEmailEstado =
  | { ativo: true; host: string; porta: number; usuario: string; senha: string; remetente: string }
  | { ativo: false; motivo: string };

export type CanalEstado = CanalChatwootEstado | CanalEmailEstado;

export const VALIDADE_LINK_PADRAO_DIAS = 7;
export const VALIDADE_LINK_MAXIMA_DIAS = 30;

export const VARIAVEIS_EMAIL_COTACAO = [
  "COTACAO_SMTP_HOST",
  "COTACAO_SMTP_PORT",
  "COTACAO_SMTP_USER",
  "COTACAO_SMTP_PASS",
  "COTACAO_SMTP_FROM",
] as const;

const VARIAVEIS_CHATWOOT = ["CHATWOOT_BASE_URL", "CHATWOOT_ACCOUNT_ID", "CHATWOOT_API_TOKEN"] as const;

function preenchido(valor: string | undefined): boolean {
  return typeof valor === "string" && valor.trim().length > 0;
}

/** Mesmo parser e mesmo padrao ("1,21") de ChatwootAutomationService.getInboxesPermitidos. */
export function parseInboxesAutomacao(raw: string | undefined): number[] {
  const texto = raw ?? "1,21";
  return texto
    .split(",")
    .map((v) => v.trim())
    .filter((v) => v.length > 0)
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v));
}

export function resolverCanalChatwoot(env: EnvCotacao): CanalChatwootEstado {
  const bruto = (env.COTACAO_CHATWOOT_INBOX_ID ?? "").trim();
  if (bruto === "") {
    return {
      ativo: false,
      motivo: "WhatsApp indisponivel: a variavel COTACAO_CHATWOOT_INBOX_ID nao foi informada para esta loja.",
    };
  }
  if (!/^[0-9]+$/.test(bruto) || Number(bruto) < 1 || !Number.isSafeInteger(Number(bruto))) {
    return {
      ativo: false,
      motivo: "WhatsApp indisponivel: COTACAO_CHATWOOT_INBOX_ID deve ser o numero inteiro positivo da caixa de entrada.",
    };
  }
  const inboxId = Number(bruto);

  const faltando = VARIAVEIS_CHATWOOT.filter((nome) => !preenchido(env[nome]));
  if (faltando.length > 0) {
    return {
      ativo: false,
      motivo: `WhatsApp indisponivel: faltam as variaveis do Chatwoot: ${faltando.join(", ")}.`,
    };
  }

  if (parseInboxesAutomacao(env.CHATWOOT_AUTOMATION_INBOX_IDS).includes(inboxId)) {
    return {
      ativo: false,
      motivo:
        "WhatsApp indisponivel: a caixa de cotacao esta na lista CHATWOOT_AUTOMATION_INBOX_IDS (automacao de clientes). " +
        "Use uma caixa dedicada fora dessa lista.",
    };
  }

  return { ativo: true, inboxId };
}

export function resolverCanalEmail(env: EnvCotacao): CanalEmailEstado {
  const faltando = VARIAVEIS_EMAIL_COTACAO.filter((nome) => !preenchido(env[nome]));
  if (faltando.length > 0) {
    return {
      ativo: false,
      motivo: `E-mail indisponivel: faltam as variaveis ${faltando.join(", ")}.`,
    };
  }
  const portaBruta = (env.COTACAO_SMTP_PORT ?? "").trim();
  const porta = Number(portaBruta);
  if (!/^[0-9]+$/.test(portaBruta) || !Number.isInteger(porta) || porta < 1 || porta > 65535) {
    return {
      ativo: false,
      motivo: "E-mail indisponivel: COTACAO_SMTP_PORT deve ser um numero inteiro entre 1 e 65535.",
    };
  }
  return {
    ativo: true,
    host: (env.COTACAO_SMTP_HOST ?? "").trim(),
    porta,
    usuario: (env.COTACAO_SMTP_USER ?? "").trim(),
    senha: env.COTACAO_SMTP_PASS ?? "",
    remetente: (env.COTACAO_SMTP_FROM ?? "").trim(),
  };
}

export function resolverValidadeLinkDias(env: EnvCotacao): number {
  const bruto = (env.COTACAO_LINK_VALIDADE_DIAS ?? "").trim();
  if (!/^[0-9]+$/.test(bruto)) return VALIDADE_LINK_PADRAO_DIAS;
  const dias = Number(bruto);
  if (dias < 1 || dias > VALIDADE_LINK_MAXIMA_DIAS) return VALIDADE_LINK_PADRAO_DIAS;
  return dias;
}

export function resolverCanais(env: EnvCotacao): {
  chatwoot: CanalChatwootEstado;
  email: CanalEmailEstado;
  validadeLinkDias: number;
} {
  return {
    chatwoot: resolverCanalChatwoot(env),
    email: resolverCanalEmail(env),
    validadeLinkDias: resolverValidadeLinkDias(env),
  };
}
