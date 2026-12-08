/**
 * Motor de CSV da cotacao (Fase 61, D-03, D-04, T-61-17, T-61-20). Modulo puro: sem imports (o preco e tratado em
 * cotacao-preco.util). O tokenizador e a deteccao de separador sao portados do leitor da Fase 58
 * (apps/frontend/src/app/propostas/_shared/importar-csv.ts) para que os dois aceitem os mesmos dialetos
 * (BOM, LF/CRLF, ; , TAB, aspas RFC 4180). Nenhuma IA e chamada: as instrucoes sao texto dentro do arquivo.
 */
/** Linhas de dados (cabecalho e comentarios nao contam). */
export const LIMITE_LINHAS_CSV = 200;
/** Dobro do limite da proposta (20000) porque cada linha de cotacao tem nove colunas. Comentarios nao contam. */
export const LIMITE_CARACTERES_CSV = 40000;

export const ERRO_VAZIO = "O CSV está vazio.";
const ERRO_CABECALHO = "O CSV precisa de cabeçalho com as colunas fornecedor, item e preco_unitario.";
export const ERRO_SEM_LINHAS = "O CSV não tem linhas de respostas.";
export const ERRO_LINHAS = "O arquivo passa de 200 linhas. Divida o arquivo em partes menores.";
export const ERRO_CARACTERES = "O arquivo passa de 40.000 caracteres. Divida o arquivo em partes menores.";
export const erroAspas = (linha: number) =>
  `O CSV tem aspas sem fechamento (a partir da linha ${linha}). Feche as aspas e importe o arquivo de novo.`;

/** Linha neutra extraida do arquivo, antes de qualquer regra de negocio. `linha` e a linha fisica (1-based). */
export interface LinhaBruta {
  linha: number;
  cotacao: string;
  fornecedor: string;
  item: string;
  preco: string;
  prazo: string;
  observacao: string;
}

export interface RegistroCsv {
  campos: string[];
  /** Linha fisica (1-based) onde o registro comeca. */
  linha: number;
}

export interface SaidaTokenizador {
  registros: RegistroCsv[];
  /** Linha fisica onde abriu um campo entre aspas que nunca fechou; null quando todas as aspas fecharam. */
  aspasAbertasNaLinha: number | null;
  separador: string;
}

export type ResultadoCsvRespostas =
  | { ok: true; linhas: LinhaBruta[]; avisos: string[] }
  | { ok: false; erro: string };

// ---------------------------------------------------------------------------------------------------------------
// Exportacao segura
// ---------------------------------------------------------------------------------------------------------------

/**
 * Celula de texto segura para planilha (T-61-17): remove NUL e, se comeca com = + - @ TAB ou CR, prefixa uma
 * aspa simples para o Excel/LibreOffice nao interpretar como formula.
 */
export function escaparCelula(valor: string | null | undefined): string {
  const limpo = (valor ?? "").replace(/\0/g, "");
  return /^[=+\-@\t\r]/.test(limpo) ? `'${limpo}` : limpo;
}

function campoCsv(valor: string): string {
  return /[;"\r\n]/.test(valor) ? `"${valor.replace(/"/g, '""')}"` : valor;
}

/** Junta com ';', aspas quando preciso, aspas internas dobradas e CRLF no fim de cada registro. */
export function serializarCsv(linhas: string[][]): string {
  return linhas.map((l) => `${l.map(campoCsv).join(";")}\r\n`).join("");
}

/** Prefixa o BOM U+FEFF (o Excel abre UTF-8 corretamente). */
export function comBom(texto: string): string {
  return `﻿${texto}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------------------------------------------

/** Tokenizador RFC 4180 de passagem unica: aspas protegem o separador, aspas duplas e quebras de linha. */
function tokenizar(texto: string, separador: string): Omit<SaidaTokenizador, "separador"> {
  const registros: RegistroCsv[] = [];
  let campos: string[] = [];
  let campo = "";
  let entreAspas = false;
  let linhaAtual = 1;
  let linhaInicio = 1;
  let linhaAspas = 1;
  let i = 0;

  function fecharRegistro() {
    campos.push(campo);
    registros.push({ campos, linha: linhaInicio });
    campos = [];
    campo = "";
  }

  while (i < texto.length) {
    const c = texto[i];
    if (entreAspas) {
      if (c === '"') {
        if (texto[i + 1] === '"') {
          campo += '"';
          i += 2;
          continue;
        }
        entreAspas = false;
        i += 1;
        continue;
      }
      if (c === "\r" && texto[i + 1] === "\n") {
        campo += "\r\n";
        linhaAtual += 1;
        i += 2;
        continue;
      }
      if (c === "\n" || c === "\r") linhaAtual += 1;
      campo += c;
      i += 1;
      continue;
    }
    if (c === '"' && campo === "") {
      entreAspas = true;
      linhaAspas = linhaAtual;
      i += 1;
      continue;
    }
    if (c === separador) {
      campos.push(campo);
      campo = "";
      i += 1;
      continue;
    }
    if (c === "\r" || c === "\n") {
      fecharRegistro();
      i += c === "\r" && texto[i + 1] === "\n" ? 2 : 1;
      linhaAtual += 1;
      linhaInicio = linhaAtual;
      continue;
    }
    campo += c;
    i += 1;
  }
  if (campo !== "" || campos.length > 0) fecharRegistro();
  return { registros, aspasAbertasNaLinha: entreAspas ? linhaAspas : null };
}

/**
 * Detecta o separador pela primeira linha com conteudo que nao e comentario (# ou "#): linhas em branco e linhas
 * so de separadores antes dela sao ignoradas. Conta ; , e TAB fora de aspas; o que aparecer mais vence e o empate
 * fica com ";".
 */
function detectarSeparador(texto: string): string {
  let inicio = 0;
  while (inicio < texto.length) {
    let fim = texto.slice(inicio).search(/[\r\n]/);
    fim = fim < 0 ? texto.length : inicio + fim;
    const linha = texto.slice(inicio, fim).trimStart();
    if (linha !== "" && !linha.startsWith("#") && !linha.startsWith('"#')) break;
    inicio = fim + 1;
  }
  const corpo = texto.slice(Math.min(inicio, texto.length));

  let pontoEVirgula = 0;
  let virgula = 0;
  let tab = 0;
  let conteudo = false;
  let entreAspas = false;
  for (let i = 0; i < corpo.length; i += 1) {
    const c = corpo[i];
    if (c === '"') {
      entreAspas = !entreAspas;
      continue;
    }
    if (entreAspas) {
      conteudo = true;
      continue;
    }
    if (c === "\n" || c === "\r") {
      if (conteudo) break;
      pontoEVirgula = 0;
      virgula = 0;
      tab = 0;
      continue;
    }
    if (c === ";") pontoEVirgula += 1;
    else if (c === ",") virgula += 1;
    else if (c === "\t") tab += 1;
    else if (c.trim() !== "") conteudo = true;
  }
  if (tab > pontoEVirgula && tab > virgula) return "\t";
  return virgula > pontoEVirgula ? "," : ";";
}

/** Tokeniza o texto (sem decodificar bytes): remove o BOM, detecta o separador e devolve os registros com a linha fisica. */
export function tokenizarCsv(texto: string, separadorForcado?: string): SaidaTokenizador {
  const limpo = texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto;
  const separador = separadorForcado ?? detectarSeparador(limpo);
  return { ...tokenizar(limpo, separador), separador };
}

/** "Preço unitário" -> "preco_unitario"; "Prazo (dias)" -> "prazo_dias". */
export function normalizarCabecalho(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export type ColunaRespostas = "cotacao" | "fornecedor" | "item" | "preco" | "prazo" | "observacao";

/** Apelidos de cabecalho (sem acento, minusculos, nao alfanumericos viram "_"), exportado para a planilha xlsx. */
export const ALIAS_CABECALHO_RESPOSTAS: Readonly<Record<ColunaRespostas, readonly string[]>> = {
  cotacao: ["cotacao"],
  fornecedor: ["fornecedor", "cod_fornecedor", "codigo_fornecedor"],
  item: ["item", "cod_item", "codigo_item"],
  preco: ["preco_unitario", "preco", "preco_unit", "valor_unitario"],
  prazo: ["prazo_dias", "prazo", "prazo_entrega"],
  observacao: ["observacao", "observacoes", "obs"],
};

/** Posicao de cada coluna no cabecalho normalizado (-1 quando ausente). */
export function localizarColunasRespostas(cabecalho: string[]): Record<ColunaRespostas, number> {
  const normalizado = cabecalho.map(normalizarCabecalho);
  const achar = (coluna: ColunaRespostas) =>
    normalizado.findIndex((n) => ALIAS_CABECALHO_RESPOSTAS[coluna].includes(n));
  return {
    cotacao: achar("cotacao"),
    fornecedor: achar("fornecedor"),
    item: achar("item"),
    preco: achar("preco"),
    prazo: achar("prazo"),
    observacao: achar("observacao"),
  };
}

function ehComentario(r: RegistroCsv): boolean {
  return (r.campos[0] ?? "").trim().startsWith("#");
}

function emBranco(r: RegistroCsv): boolean {
  return r.campos.every((c) => c.trim() === "");
}

/**
 * Extrai as linhas de respostas de um CSV ja decodificado. Registros cujo primeiro campo comeca com '#' sao
 * instrucoes e sao ignorados (nao contam nos limites). Cada erro estrutural devolve uma mensagem unica.
 */
export function interpretarCsvRespostas(texto: string): ResultadoCsvRespostas {
  if (texto.trim() === "") return { ok: false, erro: ERRO_VAZIO };

  const { registros, aspasAbertasNaLinha } = tokenizarCsv(texto);
  if (aspasAbertasNaLinha !== null) return { ok: false, erro: erroAspas(aspasAbertasNaLinha) };

  const uteis = registros.filter((r) => !ehComentario(r) && !emBranco(r));
  if (uteis.length === 0) return { ok: false, erro: ERRO_VAZIO };

  const col = localizarColunasRespostas(uteis[0].campos);
  if (col.fornecedor < 0 || col.item < 0 || col.preco < 0) return { ok: false, erro: ERRO_CABECALHO };

  const dados = uteis.slice(1);
  if (dados.length === 0) return { ok: false, erro: ERRO_SEM_LINHAS };
  if (dados.length > LIMITE_LINHAS_CSV) return { ok: false, erro: ERRO_LINHAS };

  // Tamanho do conteudo util: cabecalho e dados (sem comentarios), campos unidos por ';' e registros por LF.
  const tamanho = uteis.map((r) => r.campos.join(";")).join("\n").length;
  if (tamanho > LIMITE_CARACTERES_CSV) return { ok: false, erro: ERRO_CARACTERES };

  const pegar = (r: RegistroCsv, i: number) => (i >= 0 ? (r.campos[i] ?? "").trim() : "");
  const linhas: LinhaBruta[] = dados.map((r) => ({
    linha: r.linha,
    cotacao: pegar(r, col.cotacao),
    fornecedor: pegar(r, col.fornecedor),
    item: pegar(r, col.item),
    preco: pegar(r, col.preco),
    prazo: pegar(r, col.prazo),
    observacao: pegar(r, col.observacao),
  }));
  return { ok: true, linhas, avisos: [] };
}

// ---------------------------------------------------------------------------------------------------------------
// Modelo de exportacao
// ---------------------------------------------------------------------------------------------------------------

/** Instrucoes para uma IA externa (D-04); sao dados dentro do arquivo, nenhuma IA e chamada aqui. */
export const INSTRUCOES_IA_RESPOSTAS: readonly string[] = [
  "# INSTRUÇÕES: este arquivo é um modelo de cotação de preços. Preencha as respostas do fornecedor e devolva o CSV.",
  "# Mantenha exatamente os valores das colunas cotacao, fornecedor e item: são os códigos que o sistema usa para casar cada linha.",
  "# Preencha preco_unitario com o preço unitário do item: use vírgula para os decimais, sem separador de milhar e sem símbolo de moeda (exemplo: 12,50).",
  "# Preencha prazo_dias com um número inteiro de dias (opcional) e observacao com um texto curto (opcional).",
  "# Se o fornecedor não cotou um item, deixe preco_unitario vazio.",
  "# Não adicione, não remova e não reordene linhas, e não altere as colunas descricao, quantidade e unidade.",
  "# Responda somente com o conteúdo do CSV, mantendo o separador ponto e vírgula e as linhas que começam com #.",
];

export const CABECALHO_MODELO_RESPOSTAS: readonly string[] = [
  "cotacao",
  "fornecedor",
  "item",
  "descricao",
  "quantidade",
  "unidade",
  "preco_unitario",
  "prazo_dias",
  "observacao",
];

export interface ItemModeloRespostas {
  codigo: string;
  nome: string;
  /** Quantidade como texto do banco ("10.000"); sai em pt-BR sem zeros a direita ("10", "1,5"). */
  quantidade: string;
  unidade?: string | null;
}

export interface FornecedorModeloRespostas {
  codigo: string;
  nome: string;
}

export interface EntradaModeloRespostas {
  /** Numero formatado da cotacao, ex.: "C-0007". */
  numero: string;
  itens: ItemModeloRespostas[];
  fornecedores: FornecedorModeloRespostas[];
}

/** "10.000" -> "10"; "1.500" -> "1,5"; "0.250" -> "0,25". */
function quantidadePtBr(texto: string): string {
  const t = String(texto).trim();
  if (!/^\d+(\.\d+)?$/.test(t)) return t;
  const [inteiro, decimais = ""] = t.split(".");
  const casas = decimais.replace(/0+$/, "");
  return casas === "" ? inteiro : `${inteiro},${casas}`;
}

function semQuebras(texto: string): string {
  return texto.replace(/[\r\n\t]+/g, " ").replace(/\0/g, "").trim();
}

/**
 * Monta o CSV modelo (sem BOM; use comBom). Recebe somente dados simples: nenhum preco, custo ou dado de outro
 * fornecedor pode entrar no arquivo (D-04, T-61-19). As tres ultimas colunas saem vazias.
 */
export function montarModeloRespostas(entrada: EntradaModeloRespostas): string {
  const linhas: string[][] = INSTRUCOES_IA_RESPOSTAS.map((l) => [l]);
  linhas.push(["# FORNECEDORES DESTE ARQUIVO (código = nome):"]);
  for (const f of entrada.fornecedores) {
    linhas.push([`# ${f.codigo} = ${semQuebras(f.nome)}`]);
  }
  linhas.push([...CABECALHO_MODELO_RESPOSTAS]);
  for (const f of entrada.fornecedores) {
    for (const i of entrada.itens) {
      linhas.push([
        escaparCelula(entrada.numero),
        escaparCelula(f.codigo),
        escaparCelula(i.codigo),
        escaparCelula(i.nome),
        escaparCelula(quantidadePtBr(i.quantidade)),
        escaparCelula(i.unidade ?? ""),
        "",
        "",
        "",
      ]);
    }
  }
  return serializarCsv(linhas);
}
