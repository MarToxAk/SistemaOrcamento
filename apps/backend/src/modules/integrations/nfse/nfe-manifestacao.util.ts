/**
 * Fase 60 (plano 60-10): funcoes puras do evento Ciencia da Operacao (210210) da NF-e.
 *
 * Superficie externa usada (e so ela): UM servico SOAP, NFeRecepcaoEvento versao 4.00 do Ambiente
 * Nacional, evento unico 210210. Producao: www.nfe.fazenda.gov.br; homologacao: hom1.nfe.fazenda.gov.br
 * (portal da Fazenda SP, lido em 2026-12-03). Nada neste arquivo faz rede: so monta, assina e le texto.
 *
 * AVISO: o evento e IRREVERSIVEL na SEFAZ (fica registrado em nome da empresa). Por isso o servico que
 * o envia fica atras de NFE_DISTRIBUICAO_ATIVA e, por padrao, fala so com a homologacao.
 *
 * Fonte do layout: nao ha XSD de NF-e no repositorio; seguiu-se a implementacao aberta de referencia
 * sped-nfe (Tools::sefazEvento / sefazManifesta). Esses detalhes estao marcados como ASSUMED (A5) na
 * pesquisa da fase e so sao provados na homologacao (gate humano antes de producao).
 *
 * Assinatura: padrao XMLDSig da NF-e (RSA-SHA1, digest SHA1, C14N 1.0 inclusivo, enveloped). Os
 * algoritmos SHA-256 usados na NFS-e NAO servem aqui. Nenhuma chave privada e retornada ou logada.
 *
 * Retorno lido por regex, sem biblioteca XML e sem resolver entidades.
 */
import { SignedXml } from "xml-crypto";

import { chaveNfeValida } from "./nfe-distribuicao.util";

export type VersaoSoapEvento = "1.1" | "1.2";

export const TIPO_EVENTO_CIENCIA = "210210";
export const DESCRICAO_CIENCIA = "Ciencia da Operacao";

const URL_PRODUCAO = "https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx";
const URL_HOMOLOGACAO = "https://hom1.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx";

const NS_NFE = "http://www.portalfiscal.inf.br/nfe";
const NS_WSDL = "http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4";
const ACAO_SOAP = `${NS_WSDL}/nfeRecepcaoEvento`;
const NS_SOAP12 = "http://www.w3.org/2003/05/soap-envelope";
const NS_SOAP11 = "http://schemas.xmlsoap.org/soap/envelope/";

const ALG_ASSINATURA = "http://www.w3.org/2000/09/xmldsig#rsa-sha1";
const ALG_DIGEST = "http://www.w3.org/2000/09/xmldsig#sha1";
const ALG_C14N = "http://www.w3.org/TR/2001/REC-xml-c14n-20010315";
const TRANSFORM_ENVELOPED = "http://www.w3.org/2000/09/xmldsig#enveloped-signature";

/** Codigos de retorno de evento aceitos: 135 e 136 registrado, 573 duplicidade de evento. */
const CSTAT_REGISTRADO = new Set([135, 136]);
const CSTAT_DUPLICIDADE = 573;
export const CSTAT_LOTE_PROCESSADO = 128;

/** cOrgao 91 = Ambiente Nacional. */
const COD_ORGAO_AN = "91";

// ---------------------------------------------------------------------------
// Ambiente / data
// ---------------------------------------------------------------------------

/** Recebe o ambiente ja normalizado por lerAmbienteNfe; qualquer outro texto cai em homologacao. */
export function urlRecepcaoEvento(ambiente: string): string {
  return ambiente === "producao" ? URL_PRODUCAO : URL_HOMOLOGACAO;
}

/** dhEvento no fuso de Brasilia fixo (-03:00), sem milissegundos. */
export function formatarDhEvento(data: Date): string {
  const local = new Date(data.getTime() - 3 * 60 * 60 * 1000);
  return `${local.toISOString().slice(0, 19)}-03:00`;
}

// ---------------------------------------------------------------------------
// Montagem do evento
// ---------------------------------------------------------------------------

export interface ParamsEventoCiencia {
  chave: string;
  cnpj: string;
  tpAmb: 1 | 2;
  dhEvento: string;
  idLote: string | number;
}

export function idEventoCiencia(chave: string): string {
  return `ID${TIPO_EVENTO_CIENCIA}${chave}01`;
}

/** XML nao assinado (envEvento com um unico evento 210210). */
export function montarEventoCiencia(p: ParamsEventoCiencia): string {
  if (!chaveNfeValida(p.chave)) throw new Error("Chave de acesso invalida para o evento de ciencia");
  if (!/^\d{14}$/.test(p.cnpj)) throw new Error("CNPJ invalido para o evento de ciencia");
  if (p.tpAmb !== 1 && p.tpAmb !== 2) throw new Error("tpAmb invalido para o evento de ciencia");
  const idLote = String(p.idLote);
  if (!/^\d{1,15}$/.test(idLote)) throw new Error("idLote invalido para o evento de ciencia");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[-+]\d{2}:\d{2}$/.test(p.dhEvento)) {
    throw new Error("dhEvento invalido para o evento de ciencia");
  }

  const infEvento =
    `<infEvento Id="${idEventoCiencia(p.chave)}">` +
    `<cOrgao>${COD_ORGAO_AN}</cOrgao>` +
    `<tpAmb>${p.tpAmb}</tpAmb>` +
    `<CNPJ>${p.cnpj}</CNPJ>` +
    `<chNFe>${p.chave}</chNFe>` +
    `<dhEvento>${p.dhEvento}</dhEvento>` +
    `<tpEvento>${TIPO_EVENTO_CIENCIA}</tpEvento>` +
    `<nSeqEvento>1</nSeqEvento>` +
    `<verEvento>1.00</verEvento>` +
    `<detEvento versao="1.00"><descEvento>${DESCRICAO_CIENCIA}</descEvento></detEvento>` +
    `</infEvento>`;

  return (
    `<envEvento xmlns="${NS_NFE}" versao="1.00"><idLote>${idLote}</idLote>` +
    `<evento versao="1.00">${infEvento}</evento></envEvento>`
  );
}

/** Assina o infEvento (XMLDSig da NF-e) e insere a Signature dentro de evento, logo depois dele. */
export function assinarEvento(xml: string, certPem: string, keyPem: string): string {
  const id = /<infEvento\s+Id="([^"]+)"/.exec(xml)?.[1];
  if (!id) throw new Error("infEvento sem Id para assinar");

  const sig = new SignedXml({
    privateKey: keyPem,
    publicCert: certPem,
    signatureAlgorithm: ALG_ASSINATURA,
    canonicalizationAlgorithm: ALG_C14N,
  });
  sig.addReference({
    xpath: `//*[local-name(.)='infEvento']`,
    digestAlgorithm: ALG_DIGEST,
    transforms: [TRANSFORM_ENVELOPED, ALG_C14N],
    uri: `#${id}`,
  });
  sig.computeSignature(xml, {
    location: { reference: `//*[local-name(.)='infEvento']`, action: "after" },
  });
  return sig.getSignedXml();
}

// ---------------------------------------------------------------------------
// Envelope SOAP
// ---------------------------------------------------------------------------

/** nfeDadosMsg direto no Body (sem elemento de operacao), SOAP 1.2 (padrao) ou 1.1. */
export function montarEnvelopeEvento(xmlAssinado: string, soapVersao: VersaoSoapEvento = "1.2"): string {
  const ns = soapVersao === "1.1" ? NS_SOAP11 : NS_SOAP12;
  const semDeclaracao = xmlAssinado.replace(/^\s*<\?xml[^>]*\?>\s*/, "");
  return (
    `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="${ns}"><soap:Body>` +
    `<nfeDadosMsg xmlns="${NS_WSDL}">${semDeclaracao}</nfeDadosMsg></soap:Body></soap:Envelope>`
  );
}

export function cabecalhosEvento(soapVersao: VersaoSoapEvento = "1.2"): Record<string, string> {
  if (soapVersao === "1.1") {
    return { "Content-Type": "text/xml; charset=utf-8", SOAPAction: `"${ACAO_SOAP}"` };
  }
  return { "Content-Type": `application/soap+xml; charset=utf-8; action="${ACAO_SOAP}"` };
}

// ---------------------------------------------------------------------------
// Retorno (regex; nunca lanca)
// ---------------------------------------------------------------------------

export interface RetornoEvento {
  cStat: number | null;
  xMotivo: string | null;
  chave: string | null;
}

export interface RetEnvEvento {
  cStatLote: number;
  xMotivoLote: string | null;
  eventos: RetornoEvento[];
}

const P = "(?:[\\w.-]+:)?"; // prefixo de namespace opcional

function tag(xml: string, nome: string): string | null {
  const m = new RegExp(`<${P}${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</${P}${nome}>`).exec(xml);
  return m ? m[1].trim() : null;
}

function inteiro(texto: string | null): number | null {
  return texto && /^\d{1,5}$/.test(texto) ? Number(texto) : null;
}

export function interpretarRetEnvEvento(xmlSoap: string): RetEnvEvento | null {
  if (typeof xmlSoap !== "string" || xmlSoap.length === 0) return null;
  const ret = new RegExp(`<${P}retEnvEvento(?:\\s[^>]*)?>([\\s\\S]*?)</${P}retEnvEvento>`).exec(xmlSoap);
  if (!ret) return null;
  const corpo = ret[1];

  const inicioEventos = corpo.search(new RegExp(`<${P}retEvento[\\s>]`));
  const cabecalho = inicioEventos >= 0 ? corpo.slice(0, inicioEventos) : corpo;
  const cStatLote = inteiro(tag(cabecalho, "cStat"));
  if (cStatLote === null) return null;

  const eventos: RetornoEvento[] = [];
  const re = new RegExp(`<${P}retEvento(?:\\s[^>]*)?>([\\s\\S]*?)</${P}retEvento>`, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(corpo)) !== null) {
    const inf = tag(m[1], "infEvento") ?? m[1];
    const chave = tag(inf, "chNFe");
    eventos.push({
      cStat: inteiro(tag(inf, "cStat")),
      xMotivo: tag(inf, "xMotivo"),
      chave: chave && chaveNfeValida(chave) ? chave : null,
    });
  }
  return { cStatLote, xMotivoLote: tag(cabecalho, "xMotivo"), eventos };
}

/** 135 e 136 (registrado) e 573 (duplicidade) contam como sucesso. */
export function registradoOuDuplicado(cStat: number | null): boolean {
  return cStat !== null && (CSTAT_REGISTRADO.has(cStat) || cStat === CSTAT_DUPLICIDADE);
}

export function eDuplicidade(cStat: number | null): boolean {
  return cStat === CSTAT_DUPLICIDADE;
}
