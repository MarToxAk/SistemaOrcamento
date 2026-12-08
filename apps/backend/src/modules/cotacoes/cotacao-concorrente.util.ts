/**
 * Precos de referencia de concorrentes e sites (Fase 61, D-05, D-06, T-61-29). Modulo puro: so importa os motores de
 * CSV e de preco. O preco de concorrente e preco de VENDA usado como referencia; nunca entra em totais de fornecedor.
 * O arquivo e preenchido por uma IA externa (nenhuma IA e chamada aqui) e entra como PENDENTE para revisao.
 */
import {
  ERRO_CARACTERES,
  ERRO_LINHAS,
  ERRO_VAZIO,
  LIMITE_CARACTERES_CSV,
  LIMITE_LINHAS_CSV,
  erroAspas,
  escaparCelula,
  normalizarCabecalho,
  serializarCsv,
  tokenizarCsv,
} from "./cotacao-csv.util";
import type { RegistroCsv } from "./cotacao-csv.util";
import { codigoItem, formatarNumeroCotacao, parseCodigoItem, parseNumeroCotacao } from "./cotacao-numero.util";
import { ehPrecoVazio, interpretarPreco } from "./cotacao-preco.util";

export const LIMITE_FONTE = 40;
export const LIMITE_URL = 500;
export const LIMITE_OBSERVACAO_CONCORRENTE = 500;
/** No maximo este numero de erros e avisos e devolvido. */
export const LIMITE_ERROS_CONCORRENTE = 200;

const ERRO_CABECALHO_CONCORRENTE = "O CSV precisa de cabeçalho com as colunas item, fonte e preco_unitario.";
const ERRO_SEM_LINHAS_CONCORRENTE = "O CSV não tem linhas de preços de concorrentes.";

export interface LinhaConcorrenteBruta {
  /** Linha fisica (1-based). */
  linha: number;
  cotacao: string;
  item: string;
  fonte: string;
  preco: string;
  url: string;
  dataConsulta: string;
  observacao: string;
}

export interface LinhaConcorrenteValida {
  linha: number;
  cotacaoItemId: string;
  itemCodigo: string;
  /** Minuscula, aparada. */
  fonte: string;
  /** Texto canonico com ponto decimal e 2 a 4 casas. */
  preco: string;
  /** Somente http ou https; senao null (com aviso). */
  url: string | null;
  /** AAAA-MM-DD ou null. */
  dataConsulta: string | null;
  observacao: string | null;
}

export interface MensagemLinha {
  linha: number;
  mensagem: string;
}

export interface ResultadoValidacaoConcorrentes {
  validas: LinhaConcorrenteValida[];
  erros: MensagemLinha[];
  errosOmitidos: number;
  avisos: MensagemLinha[];
  semPreco: number;
}

export type ResultadoCsvConcorrentes =
  | { ok: true; linhas: LinhaConcorrenteBruta[]; avisos: string[] }
  | { ok: false; erro: string };

export interface ContextoConcorrentes {
  numeroCotacao: number;
  /** Codigo canonico ("I01") -> id do item DESTA cotacao. */
  itens: Map<string, { id: string }>;
}

// ---------------------------------------------------------------------------------------------------------------
// Modelo
// ---------------------------------------------------------------------------------------------------------------

export const INSTRUCOES_IA_CONCORRENTES: readonly string[] = [
  "# INSTRUÇÕES: este arquivo é um modelo para registrar preços de venda de concorrentes e de sites. Preencha e devolva o CSV.",
  "# Cada linha é um item da cotação. Mantenha exatamente os valores das colunas cotacao e item: são os códigos que o sistema usa.",
  "# Preencha fonte com o nome do concorrente ou do site, por exemplo kalunga, mercado livre, amazon ou outro.",
  "# A linha de um item pode ser repetida uma vez para cada fonte (mesmo item, fontes diferentes). Não repita o mesmo item com a mesma fonte.",
  "# preco_unitario é o preço de venda de uma unidade: use vírgula para os decimais, sem separador de milhar e sem símbolo de moeda (exemplo: 23,90).",
  "# url é o endereço da página do produto e deve começar com http:// ou https://. Outros endereços são descartados.",
  "# data_consulta é a data em que o preço foi visto, no formato AAAA-MM-DD (exemplo: 2026-12-08). observacao é um texto curto (opcional).",
  "# Não invente dados: se o item não foi encontrado, deixe preco_unitario vazio.",
  "# Responda somente com o conteúdo do CSV, mantendo o separador ponto e vírgula e as linhas que começam com #.",
];

export const CABECALHO_MODELO_CONCORRENTES: readonly string[] = [
  "cotacao",
  "item",
  "descricao",
  "fonte",
  "preco_unitario",
  "url",
  "data_consulta",
  "observacao",
];

export interface EntradaModeloConcorrentes {
  /** Numero formatado da cotacao, ex.: "C-0007". */
  numero: string;
  itens: Array<{ codigo: string; nome: string }>;
}

/** CSV modelo dos concorrentes (sem BOM; use comBom): instrucoes, cabecalho e uma linha por item com as colunas de preenchimento vazias. */
export function montarModeloConcorrentes(entrada: EntradaModeloConcorrentes): string {
  const linhas: string[][] = INSTRUCOES_IA_CONCORRENTES.map((l) => [l]);
  linhas.push([...CABECALHO_MODELO_CONCORRENTES]);
  for (const i of entrada.itens) {
    linhas.push([escaparCelula(entrada.numero), escaparCelula(i.codigo), escaparCelula(i.nome), "", "", "", "", ""]);
  }
  return serializarCsv(linhas);
}

// ---------------------------------------------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------------------------------------------

type ColunaConcorrente = "cotacao" | "item" | "fonte" | "preco" | "url" | "dataConsulta" | "observacao";

const ALIAS_CONCORRENTES: Readonly<Record<ColunaConcorrente, readonly string[]>> = {
  cotacao: ["cotacao"],
  item: ["item", "cod_item", "codigo_item"],
  fonte: ["fonte", "site", "concorrente"],
  preco: ["preco_unitario", "preco", "preco_unit", "valor_unitario"],
  url: ["url", "link"],
  dataConsulta: ["data_consulta", "data"],
  observacao: ["observacao", "observacoes", "obs"],
};

function localizarColunas(cabecalho: string[]): Record<ColunaConcorrente, number> {
  const normalizado = cabecalho.map(normalizarCabecalho);
  const achar = (c: ColunaConcorrente) => normalizado.findIndex((n) => ALIAS_CONCORRENTES[c].includes(n));
  return {
    cotacao: achar("cotacao"),
    item: achar("item"),
    fonte: achar("fonte"),
    preco: achar("preco"),
    url: achar("url"),
    dataConsulta: achar("dataConsulta"),
    observacao: achar("observacao"),
  };
}

const ehComentario = (r: RegistroCsv) => (r.campos[0] ?? "").trim().startsWith("#");
const emBranco = (r: RegistroCsv) => r.campos.every((c) => c.trim() === "");

/**
 * Extrai as linhas de um CSV de concorrentes ja decodificado. Registros que comecam com # e registros em branco sao
 * ignorados; exige as colunas item, fonte e preco_unitario; mesmos limites (200 linhas, 40000 caracteres) e mesma
 * mensagem de aspas sem fechamento do CSV de fornecedores.
 */
export function interpretarCsvConcorrentes(texto: string): ResultadoCsvConcorrentes {
  if (texto.trim() === "") return { ok: false, erro: ERRO_VAZIO };

  const { registros, aspasAbertasNaLinha } = tokenizarCsv(texto);
  if (aspasAbertasNaLinha !== null) return { ok: false, erro: erroAspas(aspasAbertasNaLinha) };

  const uteis = registros.filter((r) => !ehComentario(r) && !emBranco(r));
  if (uteis.length === 0) return { ok: false, erro: ERRO_VAZIO };

  const col = localizarColunas(uteis[0].campos);
  if (col.item < 0 || col.fonte < 0 || col.preco < 0) return { ok: false, erro: ERRO_CABECALHO_CONCORRENTE };

  const dados = uteis.slice(1);
  if (dados.length === 0) return { ok: false, erro: ERRO_SEM_LINHAS_CONCORRENTE };
  if (dados.length > LIMITE_LINHAS_CSV) return { ok: false, erro: ERRO_LINHAS };
  const tamanho = uteis.map((r) => r.campos.join(";")).join("\n").length;
  if (tamanho > LIMITE_CARACTERES_CSV) return { ok: false, erro: ERRO_CARACTERES };

  const pegar = (r: RegistroCsv, i: number) => (i >= 0 ? (r.campos[i] ?? "").trim() : "");
  const linhas: LinhaConcorrenteBruta[] = dados.map((r) => ({
    linha: r.linha,
    cotacao: pegar(r, col.cotacao),
    item: pegar(r, col.item),
    fonte: pegar(r, col.fonte),
    preco: pegar(r, col.preco),
    url: pegar(r, col.url),
    dataConsulta: pegar(r, col.dataConsulta),
    observacao: pegar(r, col.observacao),
  }));
  return { ok: true, linhas, avisos: [] };
}

// ---------------------------------------------------------------------------------------------------------------
// Validacao
// ---------------------------------------------------------------------------------------------------------------

const RE_FONTE = /^[\p{L}\p{N} ._-]+$/u;

/** Fonte aparada, em minuscula, 1 a 40 caracteres de letras, digitos, espaco, ponto, hifen e sublinhado. */
export function normalizarFonte(texto: string | null | undefined): { ok: true; valor: string } | { ok: false; erro: string } {
  const f = (texto ?? "").replace(/\0/g, "").trim().toLowerCase().replace(/\s+/g, " ");
  if (f === "") return { ok: false, erro: "a fonte está em branco (informe kalunga, mercado livre, amazon...)." };
  if (f.length > LIMITE_FONTE) return { ok: false, erro: `a fonte passa de ${LIMITE_FONTE} caracteres.` };
  if (!RE_FONTE.test(f)) {
    return { ok: false, erro: "a fonte só pode ter letras, números, espaço, ponto, hífen e sublinhado." };
  }
  return { ok: true, valor: f };
}

/** URL guardada como link somente com protocolo http ou https (T-61-29); senao null. */
export function urlHttpOuNula(texto: string | null | undefined): string | null {
  const t = (texto ?? "").trim();
  if (t === "" || t.length > LIMITE_URL) return null;
  try {
    const u = new URL(t);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.href.length > LIMITE_URL ? null : u.href;
  } catch {
    return null;
  }
}

/** AAAA-MM-DD ou DD/MM/AAAA -> "AAAA-MM-DD"; null para branco; erro para data impossivel. */
export function interpretarDataConsulta(
  texto: string | null | undefined,
): { ok: true; valor: string | null } | { ok: false; erro: string } {
  const t = (texto ?? "").trim();
  if (t === "") return { ok: true, valor: null };
  let ano: number;
  let mes: number;
  let dia: number;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) {
    ano = Number(m[1]);
    mes = Number(m[2]);
    dia = Number(m[3]);
  } else {
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
    if (!m) return { ok: false, erro: `a data "${t.slice(0, 20)}" deve ser AAAA-MM-DD ou DD/MM/AAAA.` };
    dia = Number(m[1]);
    mes = Number(m[2]);
    ano = Number(m[3]);
  }
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (ano < 1900 || d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) {
    return { ok: false, erro: `a data "${t.slice(0, 20)}" não existe.` };
  }
  return { ok: true, valor: `${String(ano).padStart(4, "0")}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}` };
}

interface Preliminar {
  bruta: LinhaConcorrenteBruta;
  itemId?: string;
  itemCodigo?: string;
  fonte?: string;
  chave?: string;
  erro?: string;
  /** Linha do modelo que nao foi tocada: fonte e preco em branco. */
  ociosa?: boolean;
}

function resolver(bruta: LinhaConcorrenteBruta, ctx: ContextoConcorrentes): Preliminar {
  const p: Preliminar = { bruta };

  const cot = (bruta.cotacao ?? "").trim();
  if (cot !== "") {
    const n = parseNumeroCotacao(cot);
    if (n !== ctx.numeroCotacao) {
      const citada = n === null ? `"${cot.slice(0, 20)}"` : formatarNumeroCotacao(n);
      p.erro = `a cotação ${citada} não é esta cotação (${formatarNumeroCotacao(ctx.numeroCotacao)}).`;
      return p;
    }
  }

  const i = (bruta.item ?? "").trim();
  const ni = parseCodigoItem(i);
  const codI = ni === null ? null : codigoItem(ni);
  const item = codI === null ? undefined : ctx.itens.get(codI);
  if (!item || codI === null) {
    p.erro = i === "" ? "o código do item está em branco." : `o item "${i.slice(0, 20)}" não existe nesta cotação.`;
    return p;
  }
  p.itemId = item.id;
  p.itemCodigo = codI;

  if ((bruta.fonte ?? "").trim() === "" && ehPrecoVazio(bruta.preco)) {
    p.ociosa = true;
    return p;
  }
  const fonte = normalizarFonte(bruta.fonte);
  if (!fonte.ok) {
    p.erro = fonte.erro;
    return p;
  }
  p.fonte = fonte.valor;
  p.chave = `${codI}|${fonte.valor}`;
  return p;
}

/**
 * Valida as linhas contra o contexto da cotacao. Uma mensagem de erro por linha (a primeira regra violada): cotacao,
 * item, fonte, duplicidade (mesmo item e fonte: as duas linhas), preco, data, observacao. A URL fora de http/https nao e
 * erro: vira null com aviso da linha.
 */
export function validarLinhasConcorrentes(
  linhas: LinhaConcorrenteBruta[],
  ctx: ContextoConcorrentes,
): ResultadoValidacaoConcorrentes {
  const preliminares = linhas.map((l) => resolver(l, ctx));

  const porChave = new Map<string, Preliminar[]>();
  for (const p of preliminares) {
    if (!p.chave) continue;
    const grupo = porChave.get(p.chave) ?? [];
    grupo.push(p);
    porChave.set(p.chave, grupo);
  }

  const validas: LinhaConcorrenteValida[] = [];
  const erros: MensagemLinha[] = [];
  const avisos: MensagemLinha[] = [];
  let semPreco = 0;

  for (const p of preliminares) {
    const { bruta } = p;
    if (p.ociosa) {
      semPreco += 1;
      continue;
    }
    if (p.erro) {
      erros.push({ linha: bruta.linha, mensagem: p.erro });
      continue;
    }
    const grupo = porChave.get(p.chave as string) as Preliminar[];
    if (grupo.length > 1) {
      const todas = grupo.map((g) => g.bruta.linha).sort((a, b) => a - b);
      erros.push({
        linha: bruta.linha,
        mensagem: `${p.itemCodigo} e a fonte "${p.fonte}" aparecem mais de uma vez no arquivo (linhas ${todas.join(", ")}). Deixe uma única linha.`,
      });
      continue;
    }

    if (ehPrecoVazio(bruta.preco)) {
      semPreco += 1;
      continue;
    }
    const preco = interpretarPreco(bruta.preco);
    if (!preco.ok) {
      erros.push({ linha: bruta.linha, mensagem: preco.erro });
      continue;
    }
    const data = interpretarDataConsulta(bruta.dataConsulta);
    if (!data.ok) {
      erros.push({ linha: bruta.linha, mensagem: data.erro });
      continue;
    }
    const observacaoBruta = (bruta.observacao ?? "").replace(/\0/g, "").trim();
    if (observacaoBruta.length > LIMITE_OBSERVACAO_CONCORRENTE) {
      erros.push({ linha: bruta.linha, mensagem: `a observação passa de ${LIMITE_OBSERVACAO_CONCORRENTE} caracteres.` });
      continue;
    }

    const urlTexto = (bruta.url ?? "").trim();
    const url = urlHttpOuNula(urlTexto);
    if (urlTexto !== "" && url === null) {
      avisos.push({
        linha: bruta.linha,
        mensagem: "a url foi descartada: só endereços que começam com http:// ou https:// são guardados como link.",
      });
    }

    validas.push({
      linha: bruta.linha,
      cotacaoItemId: p.itemId as string,
      itemCodigo: p.itemCodigo as string,
      fonte: p.fonte as string,
      preco: preco.valor,
      url,
      dataConsulta: data.valor,
      observacao: observacaoBruta === "" ? null : observacaoBruta,
    });
  }

  erros.sort((a, b) => a.linha - b.linha);
  avisos.sort((a, b) => a.linha - b.linha);
  return {
    validas,
    erros: erros.slice(0, LIMITE_ERROS_CONCORRENTE),
    errosOmitidos: Math.max(0, erros.length - LIMITE_ERROS_CONCORRENTE),
    avisos: avisos.slice(0, LIMITE_ERROS_CONCORRENTE),
    semPreco,
  };
}
