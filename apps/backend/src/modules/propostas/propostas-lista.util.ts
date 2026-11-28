/**
 * Parser de "Colar lista" da proposta comercial (Fase 56, P56-L1).
 *
 * Modulo PURO: sem Nest, sem Prisma, sem pg, sem I/O. Transforma o texto colado (planilha, PDF, WhatsApp)
 * em itens avulsos candidatos, um por linha nao vazia, para a previa do vendedor. Fonte unica da regra:
 * o frontend nao tem parser proprio.
 *
 * Regras de seguranca:
 *  - NUNCA lanca: linha que nao deu para ler vira entrada com `erro`.
 *  - NUNCA adivinha: quantidade com ponto de milhar ambiguo (1.000) e linha com dois numeros ambiguos
 *    (10 Caneta 2) ficam marcadas para o vendedor corrigir.
 *  - Sem backtracking: a divisao e feita por separador e as comparacoes sao simples (nenhuma regex com
 *    repeticao aninhada), entao o tempo e linear no tamanho do texto.
 *  - O nome volta como texto cru; o escape de HTML e responsabilidade do render.
 */

/** Uma linha nao vazia do texto colado, ja interpretada. */
export interface LinhaAnalisada {
  /** Numero da linha no texto original (base 1, contando as vazias). */
  linha: number;
  textoOriginal: string;
  nome?: string;
  /** Decimal canonico com ponto, ate 3 casas, sem zeros a direita (ex.: "48", "2.5"). */
  quantidade?: string;
  /** Maiuscula, ate 10 caracteres. */
  unidade?: string;
  /** Motivo legivel quando a linha nao deu para ler. */
  erro?: string;
  /** Linha de cabecalho reconhecida: nao e item, nao e erro. */
  ignorada?: true;
}

export interface AnaliseLista {
  linhas: LinhaAnalisada[];
  /** Linhas sem erro e nao ignoradas. */
  validas: number;
  /** Linhas com erro. */
  invalidas: number;
  /** Linhas de cabecalho. */
  ignoradas: number;
}

const NOME_MAX = 200;
const UNIDADE_MAX = 10;
/** Quantidade aceita: 0,001 a 10000, em milesimos. */
const QTD_MIN_MILLI = 1;
const QTD_MAX_MILLI = 10_000_000;

const MSG_COLUNAS_DEMAIS = "colunas demais; use nome; quantidade; unidade";
const MSG_DOIS_NUMEROS = "dois numeros na linha: nao deu para saber qual e a quantidade";
const MSG_SEM_QUANTIDADE = "nao encontrei a quantidade";
const MSG_SEM_NOME = "nao encontrei o nome do item";
const MSG_MILHAR = "quantidade com ponto de milhar e ambigua; corrija para 1000 ou 1,000";
const MSG_INTERVALO = "quantidade fora do intervalo aceito (0,001 a 10.000)";
const MSG_UNIDADE_LONGA = "unidade longa demais";

/** Unidades reconhecidas ao ler 'numero unidade' ou 'unidade numero' dentro do texto livre. */
const UNIDADES_CONHECIDAS: ReadonlySet<string> = new Set([
  "UN", "UND", "UNID", "PC", "PCS", "CX", "CXA", "PCT", "PAC", "KG", "G", "M", "M2", "L", "ML",
  "RL", "RM", "FD", "PAR", "JG", "KIT", "CJ", "DZ", "SC", "RESMA", "FARDO",
]);

/** Preposicoes que indicam que a palavra anterior faz parte do nome ("resma de papel"). */
const PREPOSICOES: ReadonlySet<string> = new Set(["DE", "DA", "DO", "DAS", "DOS", "COM", "PARA"]);

type Leitura<T> = ({ ok: true } & T) | { ok: false; erro: string };

/** Token que parece numero: comeca com digito e so tem digitos, ponto e virgula. */
function pareceNumero(token: string): boolean {
  return /^[0-9][0-9.,]*$/.test(token);
}

function soDigitos(texto: string): boolean {
  return /^[0-9]+$/.test(texto);
}

function normalizarUnidade(texto: string): string {
  const semPonto = texto.endsWith(".") ? texto.slice(0, -1) : texto;
  return semPonto.trim().toUpperCase();
}

function ehUnidadeConhecida(token: string): boolean {
  return UNIDADES_CONHECIDAS.has(normalizarUnidade(token));
}

/** Colapsa espacos internos repetidos e apara. */
function limparNome(texto: string): string {
  return texto.replace(/\s+/g, " ").trim();
}

/**
 * Le a quantidade de um token numerico. Aceita inteiro ("48"), virgula decimal com 1 a 3 casas ("2,5") e
 * ponto decimal com 1 ou 2 casas ("2.5"). Ponto seguido de exatamente 3 digitos e AMBIGUO (milhar ou
 * decimal?) e nunca e adivinhado. Devolve o decimal canonico.
 */
function lerQuantidade(token: string): Leitura<{ quantidade: string }> {
  let inteiro: string;
  let fracao = "";

  let separadores = 0;
  let posicao = -1;
  for (let i = 0; i < token.length; i++) {
    const c = token[i];
    if (c === "." || c === ",") {
      separadores += 1;
      posicao = i;
    }
  }

  if (separadores > 1) {
    return { ok: false, erro: "quantidade em formato nao reconhecido; use apenas um separador decimal" };
  }
  if (separadores === 0) {
    inteiro = token;
  } else {
    inteiro = token.slice(0, posicao);
    fracao = token.slice(posicao + 1);
    if (!soDigitos(fracao)) {
      return { ok: false, erro: "quantidade em formato nao reconhecido" };
    }
    if (token[posicao] === "." && fracao.length === 3) {
      return { ok: false, erro: MSG_MILHAR };
    }
    const maximo = token[posicao] === "," ? 3 : 2;
    if (fracao.length > maximo) {
      return { ok: false, erro: "quantidade com casas decimais demais" };
    }
  }
  if (!soDigitos(inteiro)) {
    return { ok: false, erro: "quantidade em formato nao reconhecido" };
  }

  const inteiroSemZeros = inteiro.replace(/^0+/, "") || "0";
  if (inteiroSemZeros.length > 5) {
    return { ok: false, erro: MSG_INTERVALO };
  }
  const milli = Number(inteiroSemZeros) * 1000 + Number(fracao.padEnd(3, "0"));
  if (milli < QTD_MIN_MILLI || milli > QTD_MAX_MILLI) {
    return { ok: false, erro: MSG_INTERVALO };
  }

  const fracaoSemZeros = fracao.padEnd(3, "0").replace(/0+$/, "");
  return { ok: true, quantidade: fracaoSemZeros ? `${inteiroSemZeros}.${fracaoSemZeros}` : inteiroSemZeros };
}

/** Valida o nome ja limpo: obrigatorio e ate 200 caracteres. */
function validarNome(nome: string): string | undefined {
  if (nome === "") return MSG_SEM_NOME;
  if (nome.length > NOME_MAX) return `nome com mais de ${NOME_MAX} caracteres`;
  return undefined;
}

/** Valida a unidade ja normalizada (vazia = sem unidade). */
function validarUnidade(unidade: string): string | undefined {
  if (unidade.length > UNIDADE_MAX) return MSG_UNIDADE_LONGA;
  return undefined;
}

/** Monta a entrada de uma linha com erro, mantendo o nome quando ele foi identificado. */
function comErro(base: LinhaAnalisada, erro: string, nome?: string): LinhaAnalisada {
  const resultado: LinhaAnalisada = { ...base, erro };
  if (nome !== undefined && nome !== "" && nome.length <= NOME_MAX) resultado.nome = nome;
  return resultado;
}

/** Fecha uma linha com nome, quantidade e unidade ja separados; valida tudo e devolve a entrada final. */
function fecharLinha(
  base: LinhaAnalisada,
  nomeBruto: string,
  quantidadeBruta: string,
  unidadeBruta: string,
): LinhaAnalisada {
  const nome = limparNome(nomeBruto);
  const erroNome = validarNome(nome);
  if (erroNome) return comErro(base, erroNome);

  const unidade = normalizarUnidade(unidadeBruta);
  const erroUnidade = validarUnidade(unidade);
  if (erroUnidade) return comErro(base, erroUnidade, nome);

  const lida = lerQuantidade(quantidadeBruta);
  if (!lida.ok) return comErro(base, lida.erro, nome);

  const resultado: LinhaAnalisada = { ...base, nome, quantidade: lida.quantidade };
  if (unidade !== "") resultado.unidade = unidade;
  return resultado;
}

/** Remove virgulas e espacos soltos no fim do nome ("Tatame 20cm," vira "Tatame 20cm"). */
function aparaFimDoNome(texto: string): string {
  let fim = texto.length;
  while (fim > 0 && (texto[fim - 1] === "," || texto[fim - 1] === ";" || /\s/.test(texto[fim - 1]))) fim -= 1;
  return texto.slice(0, fim);
}

/** Linha sem delimitador: numero no inicio ou no fim, com unidade conhecida opcional junto do numero. */
function analisarTextoLivre(base: LinhaAnalisada, texto: string): LinhaAnalisada {
  const tokens = texto.trim().split(/\s+/);
  const n = tokens.length;

  if (n === 1) {
    return comErro(base, pareceNumero(tokens[0]) ? MSG_SEM_NOME : MSG_SEM_QUANTIDADE);
  }

  const numeroNoInicio = pareceNumero(tokens[0]);

  // Numero no fim: "... 48" ou "... 48 un" (o indice do numero precisa deixar espaco para o nome).
  let indiceNoFim = -1;
  let unidadeNoFim = "";
  if (pareceNumero(tokens[n - 1])) {
    indiceNoFim = n - 1;
  } else if (n >= 3 && ehUnidadeConhecida(tokens[n - 1]) && pareceNumero(tokens[n - 2])) {
    indiceNoFim = n - 2;
    unidadeNoFim = tokens[n - 1];
  }

  if (numeroNoInicio && indiceNoFim >= 1) {
    return comErro(base, MSG_DOIS_NUMEROS);
  }

  if (indiceNoFim >= 1) {
    const nome = aparaFimDoNome(tokens.slice(0, indiceNoFim).join(" "));
    return fecharLinha(base, nome, tokens[indiceNoFim], unidadeNoFim);
  }

  if (numeroNoInicio) {
    const resto = tokens.slice(1);
    if (resto.length === 1 && ehUnidadeConhecida(resto[0])) {
      return comErro(base, MSG_SEM_NOME);
    }
    // A palavra logo depois do numero so e unidade se ainda sobrar nome e ela nao for parte de uma
    // expressao como "resma de papel".
    if (resto.length >= 2 && ehUnidadeConhecida(resto[0]) && !PREPOSICOES.has(resto[1].toUpperCase())) {
      return fecharLinha(base, resto.slice(1).join(" "), tokens[0], resto[0]);
    }
    return fecharLinha(base, resto.join(" "), tokens[0], "");
  }

  return comErro(base, MSG_SEM_QUANTIDADE);
}

/** Palavras de cabecalho de planilha (comparadas sem acento e sem diferenciar maiuscula). */
const PALAVRAS_CABECALHO: ReadonlySet<string> = new Set([
  "ITEM", "MATERIAL", "DESCRICAO", "UNIDADE", "UND", "QUANTIDADE", "QTD", "QTDE",
]);

function semAcentoMaiuscula(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
}

/** Cabecalho: ao menos duas colunas com palavras de cabecalho e nenhuma coluna numerica. */
function ehCabecalho(colunas: string[]): boolean {
  let palavras = 0;
  for (const coluna of colunas) {
    if (pareceNumero(coluna)) return false;
    if (PALAVRAS_CABECALHO.has(semAcentoMaiuscula(coluna))) palavras += 1;
  }
  return palavras >= 2;
}

/**
 * Linha com 2 ou 3 colunas (TAB ou ponto e virgula). A quantidade e a UNICA coluna numerica; o nome e a
 * primeira coluna nao numerica e a unidade e a outra (a unidade pode vir antes do nome quando for uma
 * unidade conhecida e a outra coluna nao for).
 */
function analisarColunas(base: LinhaAnalisada, colunas: string[]): LinhaAnalisada {
  const indicesNumericos: number[] = [];
  for (let i = 0; i < colunas.length; i++) {
    if (pareceNumero(colunas[i])) indicesNumericos.push(i);
  }
  if (indicesNumericos.length === 0) return comErro(base, MSG_SEM_QUANTIDADE);
  if (indicesNumericos.length > 1) {
    return comErro(base, "mais de uma coluna numerica: nao deu para saber qual e a quantidade");
  }

  const indiceQuantidade = indicesNumericos[0];
  const demais = colunas.filter((_, i) => i !== indiceQuantidade);
  let nome = demais[0] ?? "";
  let unidade = demais[1] ?? "";
  if (demais.length === 2 && ehUnidadeConhecida(nome) && !ehUnidadeConhecida(unidade)) {
    [nome, unidade] = [unidade, nome];
  }
  return fecharLinha(base, nome, colunas[indiceQuantidade], unidade);
}

/** Descarta as colunas vazias do fim ("a; 1;;" vira ["a", "1"]). */
function semColunasVaziasNoFim(colunas: string[]): string[] {
  let fim = colunas.length;
  while (fim > 0 && colunas[fim - 1] === "") fim -= 1;
  return colunas.slice(0, fim);
}

/** Linha dividida em colunas (TAB tem prioridade sobre ponto e virgula). */
function analisarDelimitada(base: LinhaAnalisada, colunasBrutas: string[], porTab: boolean): LinhaAnalisada {
  let colunas = semColunasVaziasNoFim(colunasBrutas.map((c) => c.trim()));
  if (colunas.length === 0) return comErro(base, MSG_SEM_NOME);
  if (colunas.length === 1) return analisarTextoLivre(base, colunas[0]);

  if (ehCabecalho(colunas)) return { ...base, ignorada: true };

  // Planilha: inteiro na primeira de EXATAMENTE 4 colunas e o numero do item (ITEM), ignorado.
  if (porTab && colunas.length === 4 && soDigitos(colunas[0])) {
    colunas = colunas.slice(1);
  }
  if (colunas.length > 3) return comErro(base, MSG_COLUNAS_DEMAIS);
  return analisarColunas(base, colunas);
}

function analisarLinha(linha: number, textoOriginal: string): LinhaAnalisada {
  const base: LinhaAnalisada = { linha, textoOriginal };
  try {
    if (textoOriginal.includes("\t")) return analisarDelimitada(base, textoOriginal.split("\t"), true);
    if (textoOriginal.includes(";")) return analisarDelimitada(base, textoOriginal.split(";"), false);
    return analisarTextoLivre(base, textoOriginal);
  } catch {
    return comErro(base, "nao consegui ler a linha");
  }
}

/**
 * Analisa o texto colado e devolve uma entrada por linha nao vazia. Nunca lanca: texto que nao e string vira
 * analise vazia. O limite de linhas e de tamanho e aplicado pelo DTO e pelo servico, nao aqui.
 */
export function analisarListaProposta(texto: string): AnaliseLista {
  const resultado: AnaliseLista = { linhas: [], validas: 0, invalidas: 0, ignoradas: 0 };
  if (typeof texto !== "string") return resultado;

  const linhasBrutas = texto.split(/\r\n|\r|\n/);
  for (let i = 0; i < linhasBrutas.length; i++) {
    const bruta = linhasBrutas[i];
    if (bruta.trim() === "") continue;
    const analisada = analisarLinha(i + 1, bruta);
    resultado.linhas.push(analisada);
    if (analisada.ignorada) resultado.ignoradas += 1;
    else if (analisada.erro) resultado.invalidas += 1;
    else resultado.validas += 1;
  }
  return resultado;
}
