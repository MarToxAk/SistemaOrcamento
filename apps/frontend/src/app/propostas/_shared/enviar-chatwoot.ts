/**
 * Regra do botao "Enviar ao cliente pelo Chatwoot" e texto da data de envio (Fase 58, plano 58-11; D-17, D-24, D-26).
 *
 * Modulo PURO e sem imports (nem enums): roda no Next e tambem direto no Node (type stripping) pela checagem
 * executavel `scripts/checar-envio-chatwoot.mjs`. Espelha a lista de bloqueio do backend (plano 58-07): so propostas
 * geradas (com PDF) e nao canceladas podem ser enviadas; o servidor continua sendo quem decide de fato.
 */

export interface EntradaEnvioChatwoot {
  /** Status da proposta, como texto (um valor desconhecido nunca habilita o envio). */
  status: string;
  /** Verdadeiro quando a proposta ja tem o PDF oficial gerado. */
  pdfDisponivel: boolean;
  /** Conversa do app de painel do Chatwoot (vem do gate); ausente quando a pagina nao foi aberta por la. */
  conversationId?: number | null;
  /** Instante do ultimo envio (ISO), quando a proposta ja foi enviada. */
  enviadaChatwootEm?: string | null;
}

export interface EstadoEnvioChatwoot {
  habilitado: boolean;
  /** Texto curto que explica por que o botao esta desabilitado; null quando habilitado. */
  dica: string | null;
  /** Verdadeiro quando a proposta ja foi enviada antes (o reenvio e permitido). */
  reenvio: boolean;
}

const DICA_SEM_PDF = "Gere o PDF antes de enviar";
const DICA_CANCELADA = "Proposta cancelada não pode ser enviada ao cliente.";
const DICA_STATUS_DESCONHECIDO = "Esta proposta ainda não pode ser enviada.";
const DICA_SEM_CONVERSA = "Abra a proposta pelo Chatwoot para escolher a conversa.";

/**
 * Estado do botao de envio. Ordem das verificacoes: (1) PDF, (2) status, (3) conversa.
 * D-24: habilitado em todo status que NAO e RASCUNHO nem CANCELADA (ENVIADA, FECHADA e LANCANDO; nesta ultima o
 * PDF ja existe, pois a reserva do lancamento no Athos so acontece depois de gerar).
 */
export function estadoEnvioChatwoot(entrada: EntradaEnvioChatwoot): EstadoEnvioChatwoot {
  const reenvio = typeof entrada.enviadaChatwootEm === "string" && entrada.enviadaChatwootEm !== "";
  const bloqueado = (dica: string): EstadoEnvioChatwoot => ({ habilitado: false, dica, reenvio });

  if (entrada.pdfDisponivel !== true) return bloqueado(DICA_SEM_PDF);

  const status = entrada.status;
  if (status === "RASCUNHO") return bloqueado(DICA_SEM_PDF);
  if (status === "CANCELADA") return bloqueado(DICA_CANCELADA);
  if (status !== "ENVIADA" && status !== "FECHADA" && status !== "LANCANDO") {
    return bloqueado(DICA_STATUS_DESCONHECIDO);
  }

  const conversa = entrada.conversationId;
  if (typeof conversa !== "number" || !Number.isInteger(conversa) || conversa <= 0) {
    return bloqueado(DICA_SEM_CONVERSA);
  }

  return { habilitado: true, dica: null, reenvio };
}

/**
 * "Enviada pelo Chatwoot em dd/mm/aaaa hh:mm" no fuso America/Sao_Paulo (D-26); null quando nao ha data valida.
 * As partes sao juntadas aqui para a pontuacao do ICU nao alterar o texto.
 */
export function formatarEnviadaChatwoot(iso: string | null | undefined): string | null {
  if (typeof iso !== "string" || iso === "") return null;
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return null;

  const partes = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(data);

  const valor = (tipo: string): string => partes.find((p) => p.type === tipo)?.value ?? "";
  const dia = valor("day");
  const mes = valor("month");
  const ano = valor("year");
  const hora = valor("hour");
  const minuto = valor("minute");
  if (!dia || !mes || !ano || !hora || !minuto) return null;

  return `Enviada pelo Chatwoot em ${dia}/${mes}/${ano} ${hora}:${minuto}`;
}

/** Mensagens em portugues por codigo de erro da rota de envio (CR-01, WR-01); o servidor manda os codigos em `codigo`. */
const MENSAGEM_POR_CODIGO: Record<string, string> = {
  CLIENTE_SEM_CONTATO: "Informe o telefone ou o e-mail do cliente na proposta para enviar pelo Chatwoot.",
  CONVERSA_DE_OUTRO_CLIENTE: "Esta conversa do Chatwoot não é do cliente desta proposta.",
  CONVERSA_NAO_ENCONTRADA: "Conversa do Chatwoot não encontrada.",
  ENVIO_LIMITE: "Muitos envios em sequência. Aguarde um minuto e tente de novo.",
  CHATWOOT_FALHA: "Não foi possível falar com o Chatwoot.",
  CHATWOOT_INDISPONIVEL: "O Chatwoot não está configurado.",
};

/**
 * Texto de erro do envio: usa o texto em portugues acentuado do codigo conhecido; fora isso, `mensagem` do servidor
 * e, por fim, o padrao.
 */
export function mensagemErroEnvioChatwoot(corpo: unknown, padrao: string): string {
  if (corpo === null || typeof corpo !== "object") return padrao;
  const c = corpo as { codigo?: unknown; mensagem?: unknown; error?: unknown };
  if (typeof c.codigo === "string" && Object.prototype.hasOwnProperty.call(MENSAGEM_POR_CODIGO, c.codigo)) {
    return MENSAGEM_POR_CODIGO[c.codigo];
  }
  if (typeof c.mensagem === "string" && c.mensagem.trim() !== "") return c.mensagem;
  if (typeof c.error === "string" && c.error.trim() !== "") return c.error;
  return padrao;
}
