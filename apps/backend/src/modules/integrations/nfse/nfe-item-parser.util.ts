/**
 * Fase 61 (plano 61-09, D-08 / D-10): extracao dos itens (<det>) de uma NF-e de compra completa (procNFe).
 *
 * Parser por regex, como o restante do codigo de NF-e (sem biblioteca de XML). Regras de seguranca:
 * - XML com declaracao DOCTYPE ou ENTITY e recusado de saida (nenhuma entidade externa ou expandida);
 * - so as cinco entidades predefinidas e referencias numericas sao decodificadas, em uma unica passada;
 * - cada campo e lido apenas dentro do <prod> de CADA <det> (nunca "primeira ocorrencia no documento");
 * - a varredura de <det>/<prod> e linear (indexOf por abertura/fechamento), sem regex preguicosa sobre
 *   o documento inteiro, e o documento e limitado a LIMITE_DOCZIP_BYTES.
 *
 * Puro: sem Nest e sem Prisma. Decimais ficam como o texto do XML (a coluna e que arredonda).
 */
import { LIMITE_DOCZIP_BYTES } from "./nfe-distribuicao.util";

export const MAX_ITENS_NFE = 990;

/** Teto de blocos <det> examinados (itens validos ou descartados), contra XML hostil. */
const MAX_BLOCOS_DET = 5000;
const MAX_DESCARTADOS_LISTADOS = 100;

const LIMITE_XPROD = 120;
const LIMITE_CPROD = 60;
const LIMITE_UCOM = 6;
const LIMITE_NCM = 8;
const LIMITE_CFOP = 4;
const LIMITE_EAN = 20;

export interface ItemNfeExtraido {
  nItem: number;
  cProd: string;
  cEAN: string | null;
  cEANTrib: string | null;
  gtin: string | null;
  xProd: string;
  ncm: string | null;
  cfop: string | null;
  uCom: string;
  qCom: string;
  vUnCom: string;
  vProd: string;
  vDesc: string | null;
}

export type ResultadoItensNfe =
  | { ok: true; itens: ItemNfeExtraido[]; descartados: { nItem: string; motivo: string }[]; totalDescartados: number }
  | { ok: false; motivo: "dtd" | "grande" | "vazio" };

const ENTIDADES = /&(amp|lt|gt|quot|apos);|&#(\d{1,7});|&#[xX]([0-9a-fA-F]{1,6});/g;
const NOMES_PREDEFINIDAS: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function codePointValido(cp: number): boolean {
  return Number.isInteger(cp) && cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff);
}

/** Decodifica as 5 entidades predefinidas e referencias numericas (decimal e hex). Qualquer outra fica literal. */
export function decodificarEntidadesXml(texto: string): string {
  return texto.replace(ENTIDADES, (inteiro, nome: string | undefined, dec: string | undefined, hex: string | undefined) => {
    if (nome) return NOMES_PREDEFINIDAS[nome];
    const cp = dec !== undefined ? Number.parseInt(dec, 10) : Number.parseInt(hex as string, 16);
    return codePointValido(cp) ? String.fromCodePoint(cp) : inteiro;
  });
}

/**
 * Codigo de barras valido: apenas digitos, 8/12/13/14 posicoes, nao todo zero. "SEM GTIN", vazio e lixo viram null.
 */
export function normalizarGtin(valor: string | null | undefined): string | null {
  if (typeof valor !== "string") return null;
  const v = valor.trim();
  if (!/^\d+$/.test(v)) return null;
  if (![8, 12, 13, 14].includes(v.length)) return null;
  if (/^0+$/.test(v)) return null;
  return v;
}

/** Texto de uma tag (com prefixo de namespace opcional) dentro de `bloco`: primeira ocorrencia, sem filhos. */
function lerTag(bloco: string, tag: string): string | null {
  const re = new RegExp(`<(?:[A-Za-z0-9_.-]+:)?${tag}(?:\\s[^>]*)?>([^<]*)</(?:[A-Za-z0-9_.-]+:)?${tag}\\s*>`);
  const m = re.exec(bloco);
  if (!m) return null;
  const texto = decodificarEntidadesXml(m[1]).trim();
  return texto === "" ? null : texto;
}

function cortar(texto: string | null, limite: number): string | null {
  if (texto === null) return null;
  return texto.length > limite ? texto.slice(0, limite) : texto;
}

/** Conteudo do primeiro elemento `tag` em `texto` (abertura e fechamento localizados em ordem, uma vez so). */
function primeiroBloco(texto: string, tag: string): string | null {
  const abre = new RegExp(`<(?:[A-Za-z0-9_.-]+:)?${tag}(?=[\\s>])[^>]*>`).exec(texto);
  if (!abre) return null;
  const inicio = abre.index + abre[0].length;
  const fecha = new RegExp(`</(?:[A-Za-z0-9_.-]+:)?${tag}\\s*>`, "g");
  fecha.lastIndex = inicio;
  const f = fecha.exec(texto);
  if (!f) return null;
  return texto.slice(inicio, f.index);
}

const DEC_QTD = /^\d{1,11}(\.\d{1,4})?$/;
const DEC_UNIT = /^\d{1,11}(\.\d{1,10})?$/;
const DEC_VALOR = /^\d{1,13}(\.\d{1,2})?$/;

function positivo(texto: string): boolean {
  return /[1-9]/.test(texto);
}

export function extrairItensNfe(xml: string): ResultadoItensNfe {
  if (typeof xml !== "string" || xml.trim() === "") return { ok: false, motivo: "vazio" };
  if (Buffer.byteLength(xml, "utf8") > LIMITE_DOCZIP_BYTES) return { ok: false, motivo: "grande" };
  if (/<!(?:DOCTYPE|ENTITY)/i.test(xml)) return { ok: false, motivo: "dtd" };

  const itens: ItemNfeExtraido[] = [];
  const descartados: { nItem: string; motivo: string }[] = [];
  let totalDescartados = 0;
  const descartar = (nItem: string, motivo: string) => {
    totalDescartados += 1;
    if (descartados.length < MAX_DESCARTADOS_LISTADOS) descartados.push({ nItem, motivo });
  };

  const abreDet = /<(?:[A-Za-z0-9_.-]+:)?det(?=[\s>])([^>]*)>/g;
  const fechaDet = /<\/(?:[A-Za-z0-9_.-]+:)?det\s*>/g;
  let blocos = 0;
  const vistos = new Set<number>();
  let abre: RegExpExecArray | null;

  while ((abre = abreDet.exec(xml)) !== null) {
    if (++blocos > MAX_BLOCOS_DET) break;
    const inicio = abreDet.lastIndex;
    fechaDet.lastIndex = inicio;
    const fecha = fechaDet.exec(xml);
    if (!fecha) break;
    const corpo = xml.slice(inicio, fecha.index);
    abreDet.lastIndex = fechaDet.lastIndex;

    const attr = /\bnItem\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(abre[1]);
    const nItemTexto = (attr?.[1] ?? attr?.[2] ?? "").trim();
    const nItem = /^\d{1,6}$/.test(nItemTexto) ? Number.parseInt(nItemTexto, 10) : 0;
    if (nItem < 1 || nItem > MAX_ITENS_NFE) {
      descartar(nItemTexto.slice(0, 12), "nItem_invalido");
      continue;
    }
    if (itens.length >= MAX_ITENS_NFE) {
      descartar(nItemTexto, "limite_itens");
      continue;
    }

    if (vistos.has(nItem)) {
      descartar(nItemTexto, "nItem_duplicado");
      continue;
    }
    vistos.add(nItem);

    const prod = primeiroBloco(corpo, "prod");
    if (prod === null) {
      descartar(nItemTexto, "sem_prod");
      continue;
    }

    const cProd = cortar(lerTag(prod, "cProd"), LIMITE_CPROD);
    if (cProd === null) {
      descartar(nItemTexto, "cProd_ausente");
      continue;
    }
    const xProd = cortar(lerTag(prod, "xProd"), LIMITE_XPROD);
    if (xProd === null) {
      descartar(nItemTexto, "xProd_ausente");
      continue;
    }
    const qCom = lerTag(prod, "qCom");
    if (qCom === null || !DEC_QTD.test(qCom) || !positivo(qCom)) {
      descartar(nItemTexto, "qCom_invalido");
      continue;
    }
    const vUnCom = lerTag(prod, "vUnCom");
    if (vUnCom === null || !DEC_UNIT.test(vUnCom) || !positivo(vUnCom)) {
      descartar(nItemTexto, "vUnCom_invalido");
      continue;
    }
    const vProd = lerTag(prod, "vProd");
    if (vProd === null || !DEC_VALOR.test(vProd)) {
      descartar(nItemTexto, "vProd_invalido");
      continue;
    }
    const vDescBruto = lerTag(prod, "vDesc");
    const vDesc = vDescBruto !== null && DEC_VALOR.test(vDescBruto) ? vDescBruto : null;

    const cEAN = cortar(lerTag(prod, "cEAN"), LIMITE_EAN);
    const cEANTrib = cortar(lerTag(prod, "cEANTrib"), LIMITE_EAN);

    itens.push({
      nItem,
      cProd,
      cEAN,
      cEANTrib,
      gtin: normalizarGtin(cEAN) ?? normalizarGtin(cEANTrib),
      xProd,
      ncm: cortar(lerTag(prod, "NCM"), LIMITE_NCM),
      cfop: cortar(lerTag(prod, "CFOP"), LIMITE_CFOP),
      uCom: cortar(lerTag(prod, "uCom"), LIMITE_UCOM) ?? "",
      qCom,
      vUnCom,
      vProd,
      vDesc,
    });
  }

  itens.sort((a, b) => a.nItem - b.nItem);
  return { ok: true, itens, descartados, totalDescartados };
}
