// Parser do XML da NFS-e no padrao nacional NBS (sucessor do ABRASF/iiBrasil,
// descontinuado pela prefeitura de Ilhabela). A nota agora e emitida manualmente
// fora do sistema e o XML assinado e anexado aqui — este parser so le os campos
// necessarios para preencher os registros locais, nao valida a assinatura.
export interface ParsedNfse {
  numeroNfse: string | null;
  chaveAcesso: string | null;
  dataEmissao: Date | null;
  valorServico: number | null;
  /** Fase 60: CNPJ/CPF (so digitos) do bloco emit de infNFSe. */
  emitenteDocumento: string | null;
  emitenteNome: string | null;
  /** Fase 60: CNPJ/CPF (so digitos) e nome do primeiro bloco toma da DPS. */
  tomadorDocumento: string | null;
  tomadorNome: string | null;
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function extractBlock(xml: string, tag: string): string | null {
  const match = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`));
  return match ? match[1] : null;
}

function extractDocumento(block: string | null): string | null {
  if (!block) return null;
  const raw = extractTag(block, "CNPJ") ?? extractTag(block, "CPF");
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  return digits.length > 0 ? digits : null;
}

function extractNome(block: string | null): string | null {
  if (!block) return null;
  const raw = extractTag(block, "xNome");
  return raw ? decodeXmlEntities(raw) : null;
}

function extractTag(xml: string, tag: string): string | null {
  const match = xml.match(new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`));
  return match ? match[1].trim() : null;
}

export function parseNfseXml(xml: string): ParsedNfse {
  const numeroNfse = extractTag(xml, "nNFSe");

  // O atributo Id e "NFS" + chave de acesso (TSChaveNFSe, XSD v1.01: exatamente
  // 50 digitos numericos). Guardar o Id inteiro corrompe qualquer chamada que
  // use chaveAcesso como parametro de API (ex.: GET /nfse/{chaveAcesso} em
  // consultarXmlPorChave) — o SEFIN rejeita com HTTP 400 por causa dos 3
  // caracteres "NFS" extras no inicio.
  const idMatch = xml.match(/<infNFSe\s+[^>]*Id="([^"]+)"/);
  const chaveAcesso = idMatch ? idMatch[1].replace(/^NFS/, "") : null;

  const dhRaw = extractTag(xml, "dhProc") ?? extractTag(xml, "dhEmi");
  const dataEmissao = dhRaw ? new Date(dhRaw) : null;

  const vServRaw = extractTag(xml, "vServ") ?? extractTag(xml, "vLiq");
  const valorServico = vServRaw ? Number(vServRaw.replace(",", ".")) : null;

  const emit = extractBlock(xml, "emit");
  const toma = extractBlock(xml, "toma");

  return {
    numeroNfse,
    chaveAcesso,
    dataEmissao: dataEmissao && !Number.isNaN(dataEmissao.getTime()) ? dataEmissao : null,
    valorServico: valorServico != null && !Number.isNaN(valorServico) ? valorServico : null,
    emitenteDocumento: extractDocumento(emit),
    emitenteNome: extractNome(emit),
    tomadorDocumento: extractDocumento(toma),
    tomadorNome: extractNome(toma),
  };
}

/** Fase 60: dados minimos de um documento EVENTO da Distribuicao de DF-e do ADN. */
export interface ParsedEventoNfse {
  /** chNFSe do evento; so quando tiver exatamente 50 digitos. */
  chaveNfse: string | null;
  /** dhEvento (senao dhProc); null quando ausente ou invalida. */
  dataEvento: Date | null;
  /** true quando existe o grupo e101101 (Cancelamento de NFS-e) no XML. */
  ehCancelamentoXml: boolean;
}

/** Le chave, data e marcador de cancelamento de um evento. Nunca lanca excecao. */
export function extrairEventoNfse(xml: string): ParsedEventoNfse {
  try {
    const texto = typeof xml === "string" ? xml : "";
    const chaveRaw = extractTag(texto, "chNFSe");
    const chaveNfse = chaveRaw && /^\d{50}$/.test(chaveRaw) ? chaveRaw : null;

    const dhRaw = extractTag(texto, "dhEvento") ?? extractTag(texto, "dhProc");
    const data = dhRaw ? new Date(dhRaw) : null;
    const dataEvento = data && !Number.isNaN(data.getTime()) ? data : null;

    return { chaveNfse, dataEvento, ehCancelamentoXml: /<e101101[\s>/]/.test(texto) };
  } catch {
    return { chaveNfse: null, dataEvento: null, ehCancelamentoXml: false };
  }
}
