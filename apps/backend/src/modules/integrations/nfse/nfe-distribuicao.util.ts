/**
 * Fase 60 (plano 60-09): funcoes puras da Distribuicao DF-e de NF-e (SEFAZ, Ambiente Nacional).
 *
 * Superficie externa usada (e so ela): UM servico SOAP, NFeDistribuicaoDFe, operacao
 * nfeDistDFeInteresse, consulta por distNSU. Producao: www1.nfe.fazenda.gov.br; homologacao:
 * hom1.nfe.fazenda.gov.br (servico 1.00, leiaute distDFeInt 1.01). Nada neste arquivo faz rede.
 *
 * Gate de homologacao antes de producao: o ambiente vem de NFE_DISTRIBUICAO_AMBIENTE e o padrao e
 * homologacao; so o texto exato "producao" escolhe producao (erro de digitacao cai em homologacao).
 *
 * Limite de 90 dias (decisao 3a do CONTEXT): a SEFAZ so distribui documentos recentes; o que ela ja
 * nao distribui nao e buscado por outro caminho.
 *
 * Pitfall 8: NF-e emitida pela propria empresa (ou de interesse de terceiros) NAO e nota de entrada.
 *
 * Sem dependencia nova e sem biblioteca XML: o parse e por regex (como o parser de NFS-e), de modo que
 * DOCTYPE e entidades da resposta nunca sao resolvidos (T-60-36).
 */
import * as tls from "node:tls";
import * as zlib from "node:zlib";

import type { AgentOptions } from "node:https";

import { CAS_SEFAZ } from "./sefaz-ca.util";

export const LIMITE_DOCZIP_BYTES = 5 * 1024 * 1024;

const URL_PRODUCAO = "https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx";
const URL_HOMOLOGACAO = "https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx";

const NS_WSDL = "http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe";
const NS_NFE = "http://www.portalfiscal.inf.br/nfe";
const ACAO_SOAP = `${NS_WSDL}/nfeDistDFeInteresse`;
const NS_SOAP12 = "http://www.w3.org/2003/05/soap-envelope";
const NS_SOAP11 = "http://schemas.xmlsoap.org/soap/envelope/";

export type AmbienteNfe = "producao" | "homologacao";
export type VersaoSoap = "1.1" | "1.2";

// ---------------------------------------------------------------------------
// Ambiente
// ---------------------------------------------------------------------------

/** Padrao seguro: somente o texto exato "producao" escolhe producao. */
export function lerAmbienteNfe(valor: string | null | undefined): AmbienteNfe {
  return valor === "producao" ? "producao" : "homologacao";
}

export function fonteNfe(ambiente: AmbienteNfe): "sefaz-nfe" | "sefaz-nfe-hom" {
  return ambiente === "producao" ? "sefaz-nfe" : "sefaz-nfe-hom";
}

export function origemNfe(ambiente: AmbienteNfe): "sefaz" | "sefaz-hom" {
  return ambiente === "producao" ? "sefaz" : "sefaz-hom";
}

export function tpAmbNfe(ambiente: AmbienteNfe): 1 | 2 {
  return ambiente === "producao" ? 1 : 2;
}

export function urlDistribuicao(ambiente: AmbienteNfe): string {
  return ambiente === "producao" ? URL_PRODUCAO : URL_HOMOLOGACAO;
}

// ---------------------------------------------------------------------------
// Envelope SOAP
// ---------------------------------------------------------------------------

export interface ParamsEnvelope {
  cnpj: string;
  ultNsu: number | string | bigint;
  tpAmb: 1 | 2;
  cUfAutor: string;
  soapVersao: VersaoSoap;
}

export function montarEnvelopeDistNsu(p: ParamsEnvelope): string {
  if (!/^\d{14}$/.test(p.cnpj)) throw new Error("CNPJ invalido para a consulta de distribuicao");
  if (!/^\d{2}$/.test(p.cUfAutor)) throw new Error("cUFAutor invalido para a consulta de distribuicao");
  const nsu = String(p.ultNsu);
  if (!/^\d{1,15}$/.test(nsu)) throw new Error("NSU invalido para a consulta de distribuicao");

  const dados =
    `<nfeDadosMsg><distDFeInt xmlns="${NS_NFE}" versao="1.01"><tpAmb>${p.tpAmb}</tpAmb>` +
    `<cUFAutor>${p.cUfAutor}</cUFAutor><CNPJ>${p.cnpj}</CNPJ>` +
    `<distNSU><ultNSU>${nsu.padStart(15, "0")}</ultNSU></distNSU></distDFeInt></nfeDadosMsg>`;
  const corpo = `<nfeDistDFeInteresse xmlns="${NS_WSDL}">${dados}</nfeDistDFeInteresse>`;
  const ns = p.soapVersao === "1.1" ? NS_SOAP11 : NS_SOAP12;
  return (
    `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="${ns}">` +
    `<soap:Body>${corpo}</soap:Body></soap:Envelope>`
  );
}

export function cabecalhosSoap(soapVersao: VersaoSoap): Record<string, string> {
  if (soapVersao === "1.1") {
    return { "Content-Type": "text/xml; charset=utf-8", SOAPAction: `"${ACAO_SOAP}"` };
  }
  return { "Content-Type": `application/soap+xml; charset=utf-8; action="${ACAO_SOAP}"` };
}

// ---------------------------------------------------------------------------
// Parse da resposta (regex; nunca lanca)
// ---------------------------------------------------------------------------

export interface DocumentoDistribuicao {
  nsu: string;
  schema: string;
  base64: string;
}

export interface RetDistDFeInt {
  cStat: number | null;
  xMotivo: string | null;
  ultNsu: string | null;
  maxNsu: string | null;
  documentos: DocumentoDistribuicao[];
}

const P = "(?:[\\w.-]+:)?"; // prefixo de namespace opcional

function tag(xml: string, nome: string): string | null {
  const m = new RegExp(`<${P}${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</${P}${nome}>`).exec(xml);
  return m ? m[1].trim() : null;
}

function atributo(atributos: string, nome: string): string | null {
  const m = new RegExp(`(?:^|\\s)${nome}\\s*=\\s*"([^"]*)"`).exec(atributos);
  return m ? m[1] : null;
}

function soDigitosOuNull(valor: string | null): string | null {
  return valor && /^\d+$/.test(valor) ? valor : null;
}

function decodificarEntidades(texto: string): string {
  return texto
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

export function parsearRetDistDFeInt(xmlSoap: string): RetDistDFeInt {
  const vazio: RetDistDFeInt = { cStat: null, xMotivo: null, ultNsu: null, maxNsu: null, documentos: [] };
  if (typeof xmlSoap !== "string" || xmlSoap.length === 0) return vazio;

  const ret = new RegExp(`<${P}retDistDFeInt(?:\\s[^>]*)?>([\\s\\S]*?)</${P}retDistDFeInt>`).exec(xmlSoap);
  if (!ret) return vazio;
  const corpo = ret[1];

  const cStatTexto = tag(corpo, "cStat");
  const cStat = cStatTexto && /^\d+$/.test(cStatTexto) ? Number(cStatTexto) : null;
  if (cStat === null) return vazio;

  const documentos: DocumentoDistribuicao[] = [];
  const reDoc = new RegExp(`<${P}docZip(\\s[^>]*)?>([\\s\\S]*?)</${P}docZip>`, "g");
  let m: RegExpExecArray | null;
  while ((m = reDoc.exec(corpo)) !== null) {
    const attrs = m[1] ?? "";
    documentos.push({
      nsu: atributo(attrs, "NSU") ?? "",
      schema: atributo(attrs, "schema") ?? "",
      base64: m[2].replace(/\s+/g, ""),
    });
  }

  return {
    cStat,
    xMotivo: tag(corpo, "xMotivo"),
    ultNsu: soDigitosOuNull(tag(corpo, "ultNSU")),
    maxNsu: soDigitosOuNull(tag(corpo, "maxNSU")),
    documentos,
  };
}

// ---------------------------------------------------------------------------
// docZip
// ---------------------------------------------------------------------------

/** gunzip com teto de saida (T-60-33): o limite estoura sem alocar o conteudo todo. */
export function descompactarDocZip(base64: string): string {
  let bruto: Buffer;
  try {
    bruto = Buffer.from(base64, "base64");
  } catch {
    throw new Error("docZip invalido");
  }
  try {
    return zlib.gunzipSync(bruto, { maxOutputLength: LIMITE_DOCZIP_BYTES }).toString("utf8");
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (code === "ERR_BUFFER_TOO_LARGE") throw new Error("docZip acima do limite");
    throw new Error("docZip invalido");
  }
}

// ---------------------------------------------------------------------------
// Classificacao dos documentos
// ---------------------------------------------------------------------------

export type DocumentoNfe =
  | {
      tipo: "resumo" | "completa";
      entrada: boolean;
      chave: string;
      emitenteDocumento: string | null;
      emitenteNome: string | null;
      valorTotal: number | null;
      dataEmissao: Date | null;
      numero: string | null;
      serie: string | null;
      situacao: number | null;
    }
  | { tipo: "evento"; cancelamento: boolean; chave: string }
  | { tipo: "invalido" }
  | { tipo: "outro" };

const TIPO_EVENTO_CANCELAMENTO = "110111";

/**
 * Chave de acesso da NF-e: 44 posicoes. Desde 07/2026 (NT 2014.002 v1.40) as 12 primeiras posicoes do CNPJ
 * do emitente podem ter letras maiusculas; o resto da chave, inclusive os 2 DV do CNPJ, continua numerico.
 */
export function chaveNfeValida(chave: string): boolean {
  return /^\d{6}[A-Z0-9]{12}\d{26}$/.test(chave);
}

function documentoDe(xml: string): string | null {
  const cnpj = tag(xml, "CNPJ");
  if (cnpj && /^[A-Z0-9]{12}\d{2}$/.test(cnpj)) return cnpj;
  return soDigitosOuNull(tag(xml, "CPF"));
}

function numeroDecimal(texto: string | null): number | null {
  if (!texto) return null;
  const n = Number(texto);
  return Number.isFinite(n) ? n : null;
}

function dataDe(texto: string | null): Date | null {
  if (!texto) return null;
  const d = new Date(texto);
  return Number.isNaN(d.getTime()) ? null : d;
}

function numeroSerieDaChave(chave: string): { numero: string; serie: string } {
  const numero = chave.slice(25, 34).replace(/^0+/, "") || "0";
  return { numero, serie: chave.slice(22, 25) };
}

export function classificarDocumentoNfe(xml: string, schema: string, cnpjAlvo: string): DocumentoNfe {
  const alvo = cnpjAlvo.replace(/\D/g, "");
  const nomeSchema = schema ?? "";

  if (/^resNFe/i.test(nomeSchema)) {
    const chave = tag(xml, "chNFe") ?? "";
    if (!chaveNfeValida(chave)) return { tipo: "invalido" };
    const emitente = documentoDe(xml);
    const nome = tag(xml, "xNome");
    return {
      tipo: "resumo",
      // O resNFe nao traz o destinatario, e nao precisa: o Ambiente Nacional so distribui "Resumo de NF-e" ao
      // destinatario (NT 2014.002 v1.40, tabela de distribuicao: emitente, transportador e terceiros = Nao).
      // Transportador e autXML recebem a NF-e completa, e ali o destinatario e conferido.
      entrada: emitente !== alvo,
      chave,
      emitenteDocumento: emitente,
      emitenteNome: nome ? decodificarEntidades(nome) : null,
      valorTotal: numeroDecimal(tag(xml, "vNF")),
      dataEmissao: dataDe(tag(xml, "dhEmi")),
      ...numeroSerieDaChave(chave),
      situacao: numeroDecimal(tag(xml, "cSitNFe")),
    };
  }

  if (/^procNFe|^nfeProc/i.test(nomeSchema)) {
    const idInf = /Id="NFe([A-Z0-9]*)"/.exec(xml);
    const chave = idInf ? idInf[1] : (tag(xml, "chNFe") ?? "");
    if (!chaveNfeValida(chave)) return { tipo: "invalido" };
    const blocoEmit = tag(xml, "emit") ?? "";
    const blocoDest = tag(xml, "dest") ?? "";
    const emitente = documentoDe(blocoEmit);
    const destinatario = documentoDe(blocoDest);
    const nome = tag(blocoEmit, "xNome");
    return {
      tipo: "completa",
      entrada: destinatario === alvo && emitente !== alvo,
      chave,
      emitenteDocumento: emitente,
      emitenteNome: nome ? decodificarEntidades(nome) : null,
      valorTotal: numeroDecimal(tag(tag(xml, "ICMSTot") ?? "", "vNF")),
      dataEmissao: dataDe(tag(xml, "dhEmi")),
      ...numeroSerieDaChave(chave),
      situacao: null,
    };
  }

  if (/^resEvento|^procEventoNFe/i.test(nomeSchema)) {
    const chave = tag(xml, "chNFe") ?? "";
    if (!chaveNfeValida(chave)) return { tipo: "invalido" };
    return { tipo: "evento", cancelamento: tag(xml, "tpEvento") === TIPO_EVENTO_CANCELAMENTO, chave };
  }

  return { tipo: "outro" };
}

// ---------------------------------------------------------------------------
// TLS
// ---------------------------------------------------------------------------

export interface ParamsTls {
  certPem: string;
  keyPem: string;
  caPem?: string | null;
}

/**
 * Verificacao do servidor SEMPRE ligada (T-60-31). Confia nas raizes do Node, nas CAs publicas da SEFAZ
 * (sefaz-ca.util.ts) e, se informada, na cadeia extra de NFE_DISTRIBUICAO_CA_PEM.
 */
export function montarOpcoesTls(p: ParamsTls): AgentOptions {
  const opcoes: AgentOptions = {
    cert: p.certPem,
    key: p.keyPem,
    rejectUnauthorized: true,
    minVersion: "TLSv1.2",
  };
  opcoes.ca = [...tls.rootCertificates, ...CAS_SEFAZ, ...(p.caPem ? [p.caPem] : [])];
  return opcoes;
}
