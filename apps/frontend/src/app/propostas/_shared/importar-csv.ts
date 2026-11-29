// Leitor de CSV de itens de proposta (Fase 58, D-18, D-19, D-27, D-28).
// Modulo puro e autocontido (sem imports, sem enums): roda direto no Node por type stripping para a checagem
// executavel apps/frontend/scripts/checar-csv-itens.mjs. A saida e o texto "nome;quantidade;unidade" que o
// analisador do servidor ja entende; o servidor continua sendo a unica fonte das regras de itens.

/** Duplicados de LIMITE_LINHAS_COLAGEM / LIMITE_CARACTERES_COLAGEM (formatadores.ts); a checagem garante a igualdade. */
export const LIMITE_LINHAS_CSV = 200;
export const LIMITE_CARACTERES_CSV = 20000;

const ERRO_VAZIO = "O CSV está vazio.";
const ERRO_CABECALHO = "O CSV precisa de cabeçalho com as colunas item e quantidade.";
const ERRO_SEM_LINHAS = "O CSV não tem linhas de itens.";
const ERRO_LINHAS = "O arquivo passa de 200 linhas. Divida o arquivo em partes menores.";
const ERRO_CARACTERES = "O arquivo passa de 20.000 caracteres. Divida o arquivo em partes menores.";
const erroAspas = (linha: number) =>
  `O CSV tem aspas sem fechamento (a partir da linha ${linha}). Feche as aspas e importe o arquivo de novo.`;
const AVISO_CUSTO = "A coluna custo foi ignorada; preencha o custo na tabela.";

export type ResultadoCsv =
  | { ok: true; texto: string; linhasOrigem: number[]; avisos: string[] }
  | { ok: false; erro: string };

/** Decodifica os bytes do arquivo: UTF-8 (com ou sem BOM) e, se invalido, Windows-1252. */
export function decodificarBytes(bytes: Uint8Array): string {
  let texto: string;
  try {
    texto = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    texto = new TextDecoder("windows-1252").decode(bytes);
  }
  return texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto;
}

interface LinhaCsv {
  campos: string[];
  /** Linha fisica (1-based) onde o registro comeca. */
  linha: number;
}

interface SaidaTokenizador {
  registros: LinhaCsv[];
  /** Linha fisica onde abriu um campo entre aspas que nunca fechou; null quando todas as aspas fecharam. */
  aspasAbertasNaLinha: number | null;
}

/** Tokenizador RFC 4180 de passagem unica: aspas protegem o separador, aspas duplas e quebras de linha. */
function tokenizar(texto: string, separador: string): SaidaTokenizador {
  const registros: LinhaCsv[] = [];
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
 * Detecta o separador pelo cabecalho: a primeira linha com conteudo (linhas em branco e linhas so de separadores
 * antes dela sao ignoradas). Conta ; , e TAB fora de aspas; o que aparecer mais vence e o empate fica com ";".
 */
function detectarSeparador(texto: string): string {
  let pontoEVirgula = 0;
  let virgula = 0;
  let tab = 0;
  let conteudo = false;
  let entreAspas = false;
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i];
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

function normalizarCabecalho(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();
}

/** Troca ; TAB CR LF por espaco para o nome nao mudar as colunas do analisador (T-58-09). */
function limparCampo(valor: string): string {
  return valor.replace(/[;\t\r\n]/g, " ").trim();
}

/** "1.234,56" vira "1234,56"; sem virgula o valor segue como veio (o servidor aponta "1.000"). */
function normalizarQuantidade(valor: string): string {
  const limpo = limparCampo(valor);
  return limpo.includes(",") ? limpo.replace(/\./g, "") : limpo;
}

function linhaEmBranco(campos: string[]): boolean {
  return campos.every((c) => c.trim() === "");
}

/** Converte o CSV (cabecalho obrigatorio) no texto do analisador, com o numero da linha original de cada item. */
export function interpretarCsvItens(texto: string): ResultadoCsv {
  if (texto.trim() === "") return { ok: false, erro: ERRO_VAZIO };

  const { registros, aspasAbertasNaLinha } = tokenizar(texto, detectarSeparador(texto));
  if (aspasAbertasNaLinha !== null) return { ok: false, erro: erroAspas(aspasAbertasNaLinha) };
  const naoVazios = registros.filter((r) => !linhaEmBranco(r.campos));
  if (naoVazios.length === 0) return { ok: false, erro: ERRO_VAZIO };

  const cabecalho = naoVazios[0].campos.map(normalizarCabecalho);
  const colItem = cabecalho.indexOf("item");
  const colQuantidade = cabecalho.indexOf("quantidade");
  const colUnidade = cabecalho.indexOf("unidade");
  const temCusto = cabecalho.indexOf("custo") >= 0;
  if (colItem < 0 || colQuantidade < 0) return { ok: false, erro: ERRO_CABECALHO };

  const dados = naoVazios.slice(1);
  if (dados.length === 0) return { ok: false, erro: ERRO_SEM_LINHAS };
  if (dados.length > LIMITE_LINHAS_CSV) return { ok: false, erro: ERRO_LINHAS };

  const emitidas: string[] = [];
  const linhasOrigem: number[] = [];
  for (const registro of dados) {
    const nome = limparCampo(registro.campos[colItem] ?? "");
    const quantidade = normalizarQuantidade(registro.campos[colQuantidade] ?? "");
    const unidadeBruta = colUnidade >= 0 ? limparCampo(registro.campos[colUnidade] ?? "") : "";
    emitidas.push(`${nome};${quantidade};${unidadeBruta === "" ? "UN" : unidadeBruta}`);
    linhasOrigem.push(registro.linha);
  }

  const saida = emitidas.join("\n");
  if (saida.length > LIMITE_CARACTERES_CSV) return { ok: false, erro: ERRO_CARACTERES };

  return { ok: true, texto: saida, linhasOrigem, avisos: temCusto ? [AVISO_CUSTO] : [] };
}

/** Instrucao para colar em qualquer IA e obter a lista no formato deste importador (D-19). Nenhuma IA e chamada aqui. */
export const INSTRUCAO_IA_CSV = [
  "Converta a lista de materiais que vou enviar em um arquivo CSV e responda somente com o conteúdo do CSV.",
  "Regras:",
  "- A primeira linha deve ser exatamente: item;quantidade;unidade",
  "- Uma linha por item, sempre com três colunas separadas por ponto e vírgula.",
  "- item: o nome do produto como está no documento, sem ponto e vírgula.",
  "- quantidade: somente o número, com vírgula para decimais e sem separador de milhar.",
  "- unidade: UN, CX, PCT, RESMA, KG, M, ROLO etc.; se o documento não informar, use UN.",
  "- Sem preços, sem totais, sem numeração de itens e sem linhas em branco.",
  "- Sem explicações antes ou depois e sem bloco de código.",
].join("\n");
