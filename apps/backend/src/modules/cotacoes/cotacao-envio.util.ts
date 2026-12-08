/**
 * Fase 61 (plano 61-13): regras puras do envio ao fornecedor (D-13, D-16, D-17, D-19).
 * Sem Nest nem Prisma: decide quais canais seguem, quanto esperar entre envios de WhatsApp e como nomear anexos.
 * Motivos de recusa citam NOMES de variaveis, nunca telefone, e-mail, link ou token (T-61-59).
 */
import { normalizarTelefone } from "../pesquisa/pesquisa-regras";
import type { CanalEstado } from "./cotacao-canais.util";

export type CanalEnvio = "chatwoot" | "email";

/** Teto de envios de WhatsApp por hora, por processo. */
export const LIMITE_WHATSAPP_POR_HORA = 30;
/** Intervalo humano entre dois envios de WhatsApp. */
export const ESPERA_MINIMA_S = 3;
export const ESPERA_MAXIMA_S = 9;
export const ESPERA_MAXIMA_MS = 9000;

const EMAIL_MAX = 200;
// Mesmo padrao conservador do CotacaoEmailService: endereco unico, sem espacos, virgula, ponto e virgula, CR ou LF.
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;

export function emailValido(valor: string | null | undefined): boolean {
  if (typeof valor !== "string") return false;
  const texto = valor.trim();
  return texto.length > 0 && texto.length <= EMAIL_MAX && EMAIL_RE.test(texto);
}

export type CodigoPulo = "CANAL_INDISPONIVEL" | "CONTATO_AUSENTE" | "JA_ENVIADO";

export type PlanoCanal =
  | { canal: CanalEnvio; acao: "enviar" }
  | { canal: CanalEnvio; acao: "pular"; codigo: CodigoPulo; motivo: string };

export type ResultadoPlano = { ok: true; plano: PlanoCanal[] } | { ok: false; erro: string };

export interface PlanejarCanaisInput {
  /** Canais pedidos pelo operador (duplicados sao ignorados). */
  pedidos: ReadonlyArray<CanalEnvio>;
  estado: { chatwoot: CanalEstado; email: CanalEstado };
  fornecedor: { whatsapp?: string | null; email?: string | null };
  /** Canais em que ja existe um envio bem-sucedido do mesmo tipo para este fornecedor (ou pedido). */
  jaEnviados: ReadonlyArray<CanalEnvio>;
  reenviar: boolean;
}

const ORDEM: ReadonlyArray<CanalEnvio> = ["chatwoot", "email"];

/**
 * Para cada canal pedido (sem duplicar, WhatsApp antes do e-mail) devolve enviar ou pular com o codigo.
 * Ordem das recusas: canal desligado, contato ausente, ja enviado.
 */
export function planejarCanais(input: PlanejarCanaisInput): ResultadoPlano {
  const validos = ORDEM.filter((c) => input.pedidos.includes(c));
  if (validos.length === 0) {
    return { ok: false, erro: "Escolha ao menos um canal de envio (WhatsApp ou e-mail)." };
  }

  const plano: PlanoCanal[] = validos.map((canal): PlanoCanal => {
    const estado = input.estado[canal];
    if (!estado.ativo) {
      return { canal, acao: "pular", codigo: "CANAL_INDISPONIVEL", motivo: estado.motivo };
    }
    if (canal === "chatwoot" && normalizarTelefone(input.fornecedor.whatsapp) === null) {
      return {
        canal,
        acao: "pular",
        codigo: "CONTATO_AUSENTE",
        motivo: "O fornecedor nao tem um WhatsApp valido cadastrado nesta cotacao.",
      };
    }
    if (canal === "email" && !emailValido(input.fornecedor.email)) {
      return {
        canal,
        acao: "pular",
        codigo: "CONTATO_AUSENTE",
        motivo: "O fornecedor nao tem um e-mail valido cadastrado nesta cotacao.",
      };
    }
    if (!input.reenviar && input.jaEnviados.includes(canal)) {
      return {
        canal,
        acao: "pular",
        codigo: "JA_ENVIADO",
        motivo: "Ja foi enviado por este canal. Confirme o reenvio para enviar de novo.",
      };
    }
    return { canal, acao: "enviar" };
  });
  return { ok: true, plano };
}

/**
 * Milissegundos que faltam para completar o intervalo sorteado desde o ultimo envio de WhatsApp.
 * 0 quando nao houve envio antes ou o intervalo ja passou; nunca passa de ESPERA_MAXIMA_MS.
 */
export function calcularEspera(input: {
  ultimoEnvioEm: number | null | undefined;
  agora: number;
  sorteioMs: number;
}): number {
  if (input.ultimoEnvioEm === null || input.ultimoEnvioEm === undefined) return 0;
  const decorrido = input.agora - input.ultimoEnvioEm;
  const falta = input.sorteioMs - Math.max(0, decorrido);
  if (!(falta > 0)) return 0;
  return Math.min(Math.round(falta), ESPERA_MAXIMA_MS);
}

function sanear(texto: string): string {
  return String(texto ?? "").replace(/[^A-Za-z0-9-]/g, "-");
}

/** "C-0007" + "F02" -> "C-0007-F02.xlsx". Somente A-Z, digitos e hifens sobrevivem (T-61-62). */
export function nomeAnexoCotacao(numeroCotacao: string, fornecedorCodigo: string): string {
  return `${sanear(numeroCotacao)}-${sanear(fornecedorCodigo)}.xlsx`;
}

/** "PC-0003" -> "PC-0003.pdf". */
export function nomeAnexoPedido(numeroPedido: string): string {
  return `${sanear(numeroPedido)}.pdf`;
}
