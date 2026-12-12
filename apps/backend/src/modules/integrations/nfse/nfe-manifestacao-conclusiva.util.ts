/**
 * Quick 261212-cmy: funcoes puras dos eventos CONCLUSIVOS da Manifestacao do Destinatario da NF-e:
 * Confirmacao da Operacao (210200), Desconhecimento da Operacao (210220) e Operacao nao Realizada
 * (210240, com justificativa obrigatoria). Nada neste arquivo faz rede: so monta texto e decide regras.
 *
 * AVISO: o evento e IRREVERSIVEL na SEFAZ (fica registrado em nome da empresa). O servico que o envia
 * fica atras de NFE_DISTRIBUICAO_ATIVA e usa o ambiente de NFE_DISTRIBUICAO_AMBIENTE (padrao homologacao).
 *
 * Fonte do layout: nao ha XSD de NF-e no repositorio; seguiu-se a NT 2012.002 como implementada pela
 * biblioteca aberta de referencia sped-nfe (sefazManifesta): detEvento com descEvento (e xJust no 210240),
 * nSeqEvento 1, Id = "ID" + tpEvento + chave + "01". Esses detalhes sao ASSUMED, como os da ciencia
 * (210210), e so ficam provados na homologacao.
 *
 * O transporte (assinatura XMLDSig, envelope SOAP, leitura do retorno) e reaproveitado SEM alteracao de
 * ./nfe-manifestacao.util; a ciencia automatica (210210) nao e tocada.
 */
import { chaveNfeValida } from "./nfe-distribuicao.util";

export type TipoManifestacao = "confirmacao" | "desconhecimento" | "nao_realizada";

export const TIPOS_MANIFESTACAO: readonly TipoManifestacao[] = ["confirmacao", "desconhecimento", "nao_realizada"];

export interface EventoConclusivo {
  tpEvento: string;
  descEvento: string;
  exigeJustificativa: boolean;
}

/** Somente estes tres eventos existem; 210210 (ciencia) fica de fora de proposito. */
export const EVENTOS_CONCLUSIVOS: Readonly<Record<TipoManifestacao, EventoConclusivo>> = {
  confirmacao: { tpEvento: "210200", descEvento: "Confirmacao da Operacao", exigeJustificativa: false },
  desconhecimento: { tpEvento: "210220", descEvento: "Desconhecimento da Operacao", exigeJustificativa: false },
  nao_realizada: { tpEvento: "210240", descEvento: "Operacao nao Realizada", exigeJustificativa: true },
};

export const JUSTIFICATIVA_MIN = 15;
export const JUSTIFICATIVA_MAX = 255;
/** Um envio "enviando" parado ha mais que isso e considerado abandonado e pode ser retomado. */
export const MANIFESTACAO_ENVIANDO_VENCE_MS = 5 * 60 * 1000;
export const MAX_ERRO_MANIFESTACAO = 200;

const COD_ORGAO_AN = "91";
const NS_NFE = "http://www.portalfiscal.inf.br/nfe";

export function eTipoManifestacao(tipo: unknown): tipo is TipoManifestacao {
  return typeof tipo === "string" && Object.prototype.hasOwnProperty.call(EVENTOS_CONCLUSIVOS, tipo);
}

// ---------------------------------------------------------------------------
// Justificativa
// ---------------------------------------------------------------------------

/**
 * Tira acentos, troca tudo fora do ASCII imprimivel (emoji, controle, tab, quebra de linha) por espaco,
 * colapsa espacos e apara. Texto que nao e string vira "". O frontend tem uma copia desta funcao: manter
 * as duas iguais.
 */
export function normalizarJustificativa(texto: unknown): string {
  if (typeof texto !== "string") return "";
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^ -~]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type ResultadoJustificativa = { ok: true; texto: string } | { ok: false; mensagem: string };

/** Mede o tamanho DEPOIS de normalizar. */
export function validarJustificativa(texto: unknown): ResultadoJustificativa {
  const normalizado = normalizarJustificativa(texto);
  if (normalizado.length < JUSTIFICATIVA_MIN || normalizado.length > JUSTIFICATIVA_MAX) {
    return { ok: false, mensagem: `A justificativa deve ter de ${JUSTIFICATIVA_MIN} a ${JUSTIFICATIVA_MAX} caracteres.` };
  }
  return { ok: true, texto: normalizado };
}

function escaparXml(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// ---------------------------------------------------------------------------
// Montagem do evento
// ---------------------------------------------------------------------------

export interface ParamsEventoManifestacao {
  tipo: TipoManifestacao;
  chave: string;
  cnpj: string;
  tpAmb: 1 | 2;
  dhEvento: string;
  idLote: string | number;
  justificativa?: string;
}

export function idEventoManifestacao(tipo: TipoManifestacao, chave: string): string {
  return `ID${EVENTOS_CONCLUSIVOS[tipo].tpEvento}${chave}01`;
}

/** XML nao assinado (envEvento com um unico evento conclusivo). */
export function montarEventoManifestacao(p: ParamsEventoManifestacao): string {
  if (!eTipoManifestacao(p.tipo)) throw new Error("Tipo de manifestacao invalido");
  const evento = EVENTOS_CONCLUSIVOS[p.tipo];
  if (!chaveNfeValida(p.chave)) throw new Error("Chave de acesso invalida para o evento de manifestacao");
  if (!/^\d{14}$/.test(p.cnpj)) throw new Error("CNPJ invalido para o evento de manifestacao");
  if (p.tpAmb !== 1 && p.tpAmb !== 2) throw new Error("tpAmb invalido para o evento de manifestacao");
  const idLote = String(p.idLote);
  if (!/^\d{1,15}$/.test(idLote)) throw new Error("idLote invalido para o evento de manifestacao");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[-+]\d{2}:\d{2}$/.test(p.dhEvento)) {
    throw new Error("dhEvento invalido para o evento de manifestacao");
  }

  let xJust = "";
  if (evento.exigeJustificativa) {
    const v = validarJustificativa(p.justificativa);
    if (!v.ok) throw new Error("Justificativa invalida para o evento de manifestacao");
    xJust = `<xJust>${escaparXml(v.texto)}</xJust>`;
  } else if (p.justificativa !== undefined && p.justificativa !== null) {
    throw new Error("Este evento de manifestacao nao aceita justificativa");
  }

  const infEvento =
    `<infEvento Id="${idEventoManifestacao(p.tipo, p.chave)}">` +
    `<cOrgao>${COD_ORGAO_AN}</cOrgao>` +
    `<tpAmb>${p.tpAmb}</tpAmb>` +
    `<CNPJ>${p.cnpj}</CNPJ>` +
    `<chNFe>${p.chave}</chNFe>` +
    `<dhEvento>${p.dhEvento}</dhEvento>` +
    `<tpEvento>${evento.tpEvento}</tpEvento>` +
    `<nSeqEvento>1</nSeqEvento>` +
    `<verEvento>1.00</verEvento>` +
    `<detEvento versao="1.00"><descEvento>${evento.descEvento}</descEvento>${xJust}</detEvento>` +
    `</infEvento>`;

  return (
    `<envEvento xmlns="${NS_NFE}" versao="1.00"><idLote>${idLote}</idLote>` +
    `<evento versao="1.00">${infEvento}</evento></envEvento>`
  );
}

// ---------------------------------------------------------------------------
// Retorno
// ---------------------------------------------------------------------------

const P = "(?:[\\w.-]+:)?"; // prefixo de namespace opcional

/** nProt (15 digitos) do retEvento cuja chNFe e a chave pedida; null se nao houver. Nunca lanca. */
export function extrairProtocoloEvento(xmlSoap: unknown, chave: string): string | null {
  try {
    if (typeof xmlSoap !== "string" || xmlSoap.length === 0) return null;
    const re = new RegExp(`<${P}retEvento(?:\\s[^>]*)?>([\\s\\S]*?)</${P}retEvento>`, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(xmlSoap)) !== null) {
      const bloco = m[1];
      const ch = new RegExp(`<${P}chNFe(?:\\s[^>]*)?>([\\s\\S]*?)</${P}chNFe>`).exec(bloco)?.[1]?.trim();
      if (ch !== chave) continue;
      const prot = new RegExp(`<${P}nProt(?:\\s[^>]*)?>([\\s\\S]*?)</${P}nProt>`).exec(bloco)?.[1]?.trim();
      return prot && /^\d{15}$/.test(prot) ? prot : null;
    }
    return null;
  } catch {
    return null;
  }
}

/** Texto da SEFAZ (terceiro) vira linha curta de uma linha so, sem material de chave. */
export function sanearTextoSefaz(texto: string | null | undefined): string {
  return (texto ?? "").split("-----BEGIN")[0].replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
}

/** "cStat 489: motivo", cortado em 200 caracteres. */
export function textoErroSefaz(cStat: number | null, motivo: string | null | undefined): string {
  return `cStat ${cStat ?? "?"}: ${sanearTextoSefaz(motivo)}`.slice(0, MAX_ERRO_MANIFESTACAO);
}

// ---------------------------------------------------------------------------
// Elegibilidade
// ---------------------------------------------------------------------------

export interface NotaParaManifestar {
  tipo: string;
  origem: string;
  chaveAcesso: string;
  cancelada: boolean;
  manifestacaoStatus: string | null;
  atualizadoEm: Date;
}

export interface ContextoManifestacao {
  disponivel: boolean;
  motivoIndisponivel: string;
  origemAmbiente: string;
  /** CNPJ da empresa (so digitos); vazio quando a loja nao tem certificado. */
  cnpjProprio: string;
  agora: Date;
}

export type CodigoElegibilidade =
  | "ok"
  | "nao_nfe"
  | "cancelada"
  | "registrada"
  | "enviando"
  | "indisponivel"
  | "outro_ambiente"
  | "chave_invalida"
  | "propria_empresa";

export interface Elegibilidade {
  permitida: boolean;
  codigo: CodigoElegibilidade;
  motivo: string;
}

function bloqueio(codigo: CodigoElegibilidade, motivo: string): Elegibilidade {
  return { permitida: false, codigo, motivo };
}

/** Ordem: nao_nfe, cancelada, registrada, enviando recente, indisponivel, outro_ambiente, chave, propria empresa. */
export function avaliarElegibilidade(nota: NotaParaManifestar, ctx: ContextoManifestacao): Elegibilidade {
  if (nota.tipo !== "nfe") return bloqueio("nao_nfe", "A manifestação do destinatário só vale para NF-e.");
  if (nota.cancelada) return bloqueio("cancelada", "Nota cancelada: não é possível manifestar.");
  if (nota.manifestacaoStatus === "registrada") {
    return bloqueio("registrada", "A manifestação desta nota já foi registrada na SEFAZ.");
  }
  if (
    nota.manifestacaoStatus === "enviando" &&
    nota.atualizadoEm.getTime() >= ctx.agora.getTime() - MANIFESTACAO_ENVIANDO_VENCE_MS
  ) {
    return bloqueio("enviando", "Já existe um envio em andamento para esta nota.");
  }
  if (!ctx.disponivel) return bloqueio("indisponivel", ctx.motivoIndisponivel);
  if (nota.origem !== ctx.origemAmbiente) {
    return bloqueio(
      "outro_ambiente",
      "Esta nota é de outro ambiente da SEFAZ (produção ou homologação) e não pode receber evento no ambiente ativo.",
    );
  }
  if (!chaveNfeValida(nota.chaveAcesso)) return bloqueio("chave_invalida", "Chave de acesso inválida.");
  if (ctx.cnpjProprio.length === 14 && nota.chaveAcesso.slice(6, 20) === ctx.cnpjProprio) {
    return bloqueio("propria_empresa", "Nota emitida pela própria empresa: não há manifestação.");
  }
  return { permitida: true, codigo: "ok", motivo: "" };
}
