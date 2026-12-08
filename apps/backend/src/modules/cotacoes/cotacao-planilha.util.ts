/**
 * Planilha xlsx da cotacao (Fase 61, D-17, T-61-27, T-61-28, T-61-31): modelo de um fornecedor e leitura do arquivo
 * preenchido. O arquivo vem de fora, entao a leitura e endurecida: limite de bytes ANTES de qualquer analise, inspecao
 * do diretorio central do zip (entradas, tamanhos declarados, criptografia, nomes) ANTES de chamar o exceljs, limites
 * de linhas, colunas e texto por celula, e tempo maximo da operacao. Formula nunca e executada: so o resultado ja
 * calculado (cache) e lido; links externos, macros e objetos embutidos sao ignorados pelo exceljs.
 * O modelo e as linhas lidas usam as mesmas regras do CSV (escaparCelula, LinhaBruta, apelidos de cabecalho): o
 * validador e o gravador do plano 61-05 sao os mesmos.
 */
import * as ExcelJS from "exceljs";

import { CABECALHO_MODELO_RESPOSTAS, escaparCelula, localizarColunasRespostas } from "./cotacao-csv.util";
import type { ErroLinha, LinhaBruta } from "./cotacao-respostas.util";

/** Tamanho maximo do arquivo enviado (bytes). */
export const LIMITE_BYTES_XLSX = 60000;
/** Linhas de dados (cabecalho, comentarios e linhas em branco nao contam). */
export const LIMITE_LINHAS_XLSX = 200;
/** Colunas com conteudo. */
export const LIMITE_COLUNAS_XLSX = 12;
/** Caracteres por celula. */
export const LIMITE_TEXTO_CELULA = 500;
/** Tempo maximo da leitura (ms). */
export const TEMPO_LIMITE_XLSX_MS = 5000;

export const LIMITE_ENTRADAS_ZIP = 40;
export const LIMITE_TOTAL_DESCOMPRIMIDO = 5 * 1024 * 1024;
export const LIMITE_ENTRADA_DESCOMPRIMIDA = 3 * 1024 * 1024;
/** Linhas fisicas (inclusive as com so estilo) que o leitor aceita percorrer. */
const LIMITE_LINHAS_FISICAS = 1000;

export const NOME_ABA_COTACAO = "Cotacao";
export const NOME_ABA_INSTRUCOES = "Instrucoes";
export const CONTENT_TYPE_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

// ---------------------------------------------------------------------------------------------------------------
// Inspecao do zip (sem dependencia): roda antes de o exceljs ver os bytes
// ---------------------------------------------------------------------------------------------------------------

export type ResultadoZip = { ok: true; entradas: number; totalDescomprimido: number } | { ok: false; erro: string };

const SIG_EOCD = 0x06054b50;
const SIG_CENTRAL = 0x02014b50;
const TAM_EOCD = 22;
const ERRO_ZIP = "O arquivo não é uma planilha .xlsx válida.";

/**
 * Le o registro de fim do diretorio central e as entradas (nome, tamanho declarado, criptografia) com leituras de
 * Buffer. Recusa mais de 40 entradas, entrada acima de 3 MiB, total acima de 5 MiB, entrada criptografada e nome com
 * ".." ou iniciado por "/". Os tamanhos sao os DECLARADOS; o zip real e limitado pelos 60000 bytes do arquivo e o
 * leitor do exceljs confere o tamanho declarado ao descomprimir.
 */
export function inspecionarZip(buffer: Buffer): ResultadoZip {
  if (!Buffer.isBuffer(buffer) || buffer.length < TAM_EOCD) return { ok: false, erro: ERRO_ZIP };

  // O registro fica no fim; ele pode ser seguido de um comentario de ate 65535 bytes.
  const inicioBusca = Math.max(0, buffer.length - TAM_EOCD - 0xffff);
  let eocd = -1;
  for (let i = buffer.length - TAM_EOCD; i >= inicioBusca; i -= 1) {
    if (buffer.readUInt32LE(i) === SIG_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return { ok: false, erro: ERRO_ZIP };

  const totalEntradas = buffer.readUInt16LE(eocd + 10);
  const tamanhoCentral = buffer.readUInt32LE(eocd + 12);
  const inicioCentral = buffer.readUInt32LE(eocd + 16);
  if (totalEntradas === 0) return { ok: false, erro: ERRO_ZIP };
  if (totalEntradas > LIMITE_ENTRADAS_ZIP) {
    return { ok: false, erro: `O arquivo tem entradas demais (máximo ${LIMITE_ENTRADAS_ZIP}).` };
  }
  if (inicioCentral + tamanhoCentral > buffer.length) return { ok: false, erro: ERRO_ZIP };

  let pos = inicioCentral;
  let total = 0;
  for (let n = 0; n < totalEntradas; n += 1) {
    if (pos + 46 > buffer.length || buffer.readUInt32LE(pos) !== SIG_CENTRAL) return { ok: false, erro: ERRO_ZIP };
    const flags = buffer.readUInt16LE(pos + 8);
    const tamanho = buffer.readUInt32LE(pos + 24);
    const tamNome = buffer.readUInt16LE(pos + 28);
    const tamExtra = buffer.readUInt16LE(pos + 30);
    const tamComentario = buffer.readUInt16LE(pos + 32);
    if (pos + 46 + tamNome > buffer.length) return { ok: false, erro: ERRO_ZIP };
    const nome = buffer.toString("utf8", pos + 46, pos + 46 + tamNome);

    if ((flags & 0x1) !== 0) return { ok: false, erro: "O arquivo tem conteúdo protegido por senha." };
    if (nome.includes("..") || nome.startsWith("/") || nome.includes("\\")) {
      return { ok: false, erro: "O arquivo tem um caminho interno inválido." };
    }
    if (tamanho > LIMITE_ENTRADA_DESCOMPRIMIDA) {
      return { ok: false, erro: "O arquivo tem uma parte grande demais depois de descompactada." };
    }
    total += tamanho;
    if (total > LIMITE_TOTAL_DESCOMPRIMIDO) {
      return { ok: false, erro: "O arquivo é grande demais depois de descompactado." };
    }
    pos += 46 + tamNome + tamExtra + tamComentario;
  }
  return { ok: true, entradas: totalEntradas, totalDescomprimido: total };
}

// ---------------------------------------------------------------------------------------------------------------
// Modelo (exportacao)
// ---------------------------------------------------------------------------------------------------------------

export interface EntradaModeloPlanilha {
  /** Numero formatado da cotacao, ex.: "C-0007". */
  numero: string;
  empresaNome: string;
  fornecedor: { codigo: string; nome: string };
  itens: Array<{
    codigo: string;
    nome: string;
    /** Texto do banco ("10.000"). */
    quantidade: string;
    unidade?: string | null;
  }>;
}

/** Formato do preco: 2 a 4 casas decimais. */
export const FORMATO_PRECO_XLSX = "#,##0.00##";

const INSTRUCOES_PLANILHA = [
  "Como preencher esta cotação",
  "1. Na aba Cotacao, preencha somente as colunas preco_unitario, prazo_dias e observacao.",
  "2. Não altere, não apague e não reordene as demais colunas (cotacao, fornecedor, item, descricao, quantidade e unidade): são os códigos que o sistema usa para reconhecer cada linha.",
  "3. preco_unitario é o preço de uma unidade do item, em reais, com até 4 casas decimais (exemplo: 12,50). Deixe em branco o item que você não cotou.",
  "4. prazo_dias é o prazo de entrega em dias, número inteiro (opcional).",
  "5. observacao é um texto curto (opcional).",
  "6. Não use fórmulas: escreva o valor final. Salve o arquivo como .xlsx e devolva para quem enviou.",
];

function quantidadeDaCelula(texto: string): number | string {
  const t = String(texto).trim();
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : escaparCelula(t);
}

/**
 * Monta o .xlsx de UM fornecedor: aba "Cotacao" (cabecalho fixo, uma linha por item, tres ultimas colunas vazias) e aba
 * "Instrucoes". Recebe so dados simples: nenhum preco, custo ou dado de outro fornecedor entra no arquivo (T-61-19).
 * Todo texto vindo de usuario ou do Athos passa por escaparCelula (T-61-28).
 */
export async function montarPlanilhaModelo(entrada: EntradaModeloPlanilha): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = escaparCelula(entrada.empresaNome) || "Cotação";

  const aba = wb.addWorksheet(NOME_ABA_COTACAO, { views: [{ state: "frozen", ySplit: 1 }] });
  aba.columns = [
    { header: CABECALHO_MODELO_RESPOSTAS[0], key: "cotacao", width: 12 },
    { header: CABECALHO_MODELO_RESPOSTAS[1], key: "fornecedor", width: 12 },
    { header: CABECALHO_MODELO_RESPOSTAS[2], key: "item", width: 8 },
    { header: CABECALHO_MODELO_RESPOSTAS[3], key: "descricao", width: 48 },
    { header: CABECALHO_MODELO_RESPOSTAS[4], key: "quantidade", width: 12 },
    { header: CABECALHO_MODELO_RESPOSTAS[5], key: "unidade", width: 10 },
    { header: CABECALHO_MODELO_RESPOSTAS[6], key: "preco_unitario", width: 16 },
    { header: CABECALHO_MODELO_RESPOSTAS[7], key: "prazo_dias", width: 12 },
    { header: CABECALHO_MODELO_RESPOSTAS[8], key: "observacao", width: 40 },
  ];
  aba.getRow(1).font = { bold: true };

  for (const item of entrada.itens) {
    const linha = aba.addRow([
      escaparCelula(entrada.numero),
      escaparCelula(entrada.fornecedor.codigo),
      escaparCelula(item.codigo),
      escaparCelula(item.nome),
      quantidadeDaCelula(item.quantidade),
      escaparCelula(item.unidade ?? ""),
      null,
      null,
      null,
    ]);
    linha.getCell(5).numFmt = "0.###";
    linha.getCell(7).numFmt = FORMATO_PRECO_XLSX;
    linha.getCell(8).numFmt = "0";
  }

  const instrucoes = wb.addWorksheet(NOME_ABA_INSTRUCOES);
  instrucoes.getColumn(1).width = 110;
  instrucoes.addRow([`Cotação ${escaparCelula(entrada.numero)} - fornecedor ${escaparCelula(entrada.fornecedor.codigo)} - ${escaparCelula(entrada.fornecedor.nome)}`]);
  instrucoes.getRow(1).font = { bold: true };
  for (const texto of INSTRUCOES_PLANILHA) instrucoes.addRow([texto]);

  const dados = await wb.xlsx.writeBuffer();
  return Buffer.from(dados as ArrayBuffer);
}

// ---------------------------------------------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------------------------------------------

export type ResultadoPlanilha =
  | {
      ok: true;
      linhas: LinhaBruta[];
      avisos: string[];
      /** Erros de celula (preco com data, mais de 4 casas, formula sem resultado...): a linha NAO entra em `linhas`. */
      errosLinha: ErroLinha[];
    }
  | { ok: false; erro: string };

export interface OpcoesLeituraPlanilha {
  /** Tempo maximo da carga (padrao 5000 ms); parametro para testes. */
  timeoutMs?: number;
}

/** Rejeita se a promessa nao terminar no prazo (o temporizador sempre e limpo). */
export async function comTimeout<T>(promessa: Promise<T>, ms: number, mensagem: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limite = new Promise<never>((_, rejeitar) => {
    timer = setTimeout(() => rejeitar(new Error(mensagem)), ms);
  });
  try {
    return await Promise.race([promessa, limite]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

type ValorCelula =
  | { tipo: "vazio" }
  | { tipo: "texto"; texto: string }
  | { tipo: "numero"; numero: number }
  | { tipo: "invalido"; motivo: string };

/** Valor "puro" de uma celula do exceljs; formula vira o resultado salvo (nunca avalia). */
function valorDaCelula(valor: unknown, dentroDeFormula = false): ValorCelula {
  if (valor === null || valor === undefined) return { tipo: "vazio" };
  if (typeof valor === "string") return { tipo: "texto", texto: valor };
  if (typeof valor === "number") return Number.isFinite(valor) ? { tipo: "numero", numero: valor } : { tipo: "invalido", motivo: "número inválido" };
  if (typeof valor === "boolean") return { tipo: "invalido", motivo: "valor lógico (verdadeiro/falso) em vez de número ou texto" };
  if (valor instanceof Date) return { tipo: "invalido", motivo: "data em vez de número ou texto" };
  if (typeof valor === "object") {
    const o = valor as Record<string, unknown>;
    if ("formula" in o || "sharedFormula" in o) {
      if (dentroDeFormula || o.result === undefined || o.result === null) {
        return { tipo: "invalido", motivo: "fórmula sem resultado calculado: abra a planilha, digite o valor final e salve de novo" };
      }
      return valorDaCelula(o.result, true);
    }
    if (Array.isArray(o.richText)) {
      const texto = (o.richText as Array<{ text?: unknown }>).map((p) => (typeof p.text === "string" ? p.text : "")).join("");
      return { tipo: "texto", texto };
    }
    if (typeof o.text === "string") return { tipo: "texto", texto: o.text };
    if (o.text && typeof o.text === "object") return valorDaCelula(o.text, dentroDeFormula);
    if ("error" in o) return { tipo: "invalido", motivo: "célula com erro" };
  }
  return { tipo: "invalido", motivo: "tipo de célula não suportado" };
}

function textoDe(v: ValorCelula): string {
  if (v.tipo === "texto") return v.texto;
  if (v.tipo === "numero") return String(v.numero);
  return "";
}

function emBranco(v: ValorCelula): boolean {
  return v.tipo === "vazio" || (v.tipo === "texto" && v.texto.trim() === "");
}

function erro(mensagem: string): ResultadoPlanilha {
  return { ok: false, erro: mensagem };
}

/**
 * Le as linhas de respostas de um .xlsx. Ordem: limite de bytes, inspecao do zip, carga do exceljs com tempo maximo,
 * extracao. Usa a aba "Cotacao" quando existe (senao a primeira); a primeira linha util (nao em branco e que nao
 * comeca com "#") e o cabecalho, com os mesmos apelidos do CSV.
 */
export async function lerPlanilhaRespostas(buffer: Buffer, opcoes: OpcoesLeituraPlanilha = {}): Promise<ResultadoPlanilha> {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return erro("O arquivo está vazio.");
  if (buffer.length > LIMITE_BYTES_XLSX) {
    return erro(`O arquivo passa de ${LIMITE_BYTES_XLSX / 1000} KB. Envie somente a aba da cotação, sem imagens.`);
  }
  const zip = inspecionarZip(buffer);
  if (!zip.ok) return erro(zip.erro);

  const wb = new ExcelJS.Workbook();
  try {
    await comTimeout(
      wb.xlsx.load(buffer as unknown as Parameters<typeof wb.xlsx.load>[0]),
      opcoes.timeoutMs ?? TEMPO_LIMITE_XLSX_MS,
      "A leitura da planilha demorou demais e foi interrompida.",
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    return erro(msg.includes("demorou demais") ? msg : ERRO_ZIP);
  }

  const aba = wb.getWorksheet(NOME_ABA_COTACAO) ?? wb.worksheets[0];
  if (!aba) return erro("A planilha está vazia.");
  if (aba.rowCount > LIMITE_LINHAS_FISICAS) {
    return erro(`A planilha tem linhas demais (máximo ${LIMITE_LINHAS_XLSX} linhas de dados).`);
  }

  // Colunas e linhas reais: so celulas com conteudo contam.
  let maiorColuna = 0;
  const linhasLidas: Array<{ numero: number; celulas: ValorCelula[] }> = [];
  let formulas = 0;
  let falhaTexto: string | null = null;
  aba.eachRow({ includeEmpty: false }, (linha, numero) => {
    const celulas: ValorCelula[] = [];
    linha.eachCell({ includeEmpty: false }, (celula, coluna) => {
      const bruto = celula.value as unknown;
      if (bruto !== null && typeof bruto === "object" && ("formula" in bruto || "sharedFormula" in bruto)) formulas += 1;
      const v = valorDaCelula(bruto);
      celulas[coluna - 1] = v;
      if (!emBranco(v) && coluna > maiorColuna) maiorColuna = coluna;
      if (falhaTexto === null && v.tipo === "texto" && v.texto.length > LIMITE_TEXTO_CELULA) {
        falhaTexto = `Linha ${numero}: uma célula passa de ${LIMITE_TEXTO_CELULA} caracteres.`;
      }
    });
    linhasLidas.push({ numero, celulas });
  });
  if (maiorColuna > LIMITE_COLUNAS_XLSX) {
    return erro(`A planilha usa mais de ${LIMITE_COLUNAS_XLSX} colunas. Use só as colunas do modelo.`);
  }
  if (falhaTexto !== null) return erro(falhaTexto);

  const vazio: ValorCelula = { tipo: "vazio" };
  const celulaDe = (l: { celulas: ValorCelula[] }, i: number): ValorCelula => (i >= 0 ? (l.celulas[i] ?? vazio) : vazio);
  const linhaEmBranco = (l: { celulas: ValorCelula[] }) => l.celulas.every((c) => c === undefined || emBranco(c));
  const comentario = (l: { celulas: ValorCelula[] }) => textoDe(l.celulas[0] ?? vazio).trim().startsWith("#");

  const uteis = linhasLidas.filter((l) => !linhaEmBranco(l) && !comentario(l));
  if (uteis.length === 0) return erro("A planilha está vazia.");

  const cabecalho = uteis[0];
  const nomes: string[] = [];
  for (let i = 0; i < Math.max(cabecalho.celulas.length, 1); i += 1) nomes.push(textoDe(celulaDe(cabecalho, i)));
  const col = localizarColunasRespostas(nomes);
  if (col.fornecedor < 0 || col.item < 0 || col.preco < 0) {
    return erro("A planilha precisa de cabeçalho com as colunas fornecedor, item e preco_unitario.");
  }

  const dados = uteis.slice(1);
  if (dados.length === 0) return erro("A planilha não tem linhas de respostas.");
  if (dados.length > LIMITE_LINHAS_XLSX) {
    return erro(`A planilha passa de ${LIMITE_LINHAS_XLSX} linhas. Divida o arquivo em partes menores.`);
  }

  const linhas: LinhaBruta[] = [];
  const errosLinha: ErroLinha[] = [];
  for (const l of dados) {
    const texto = (i: number): string => textoDe(celulaDe(l, i)).trim();
    const colunasLidas = [col.preco, col.prazo, col.cotacao, col.fornecedor, col.item, col.observacao];
    let invalida: { indice: number; motivo: string } | null = null;
    for (const indice of colunasLidas) {
      const c = celulaDe(l, indice);
      if (c.tipo === "invalido") {
        invalida = { indice, motivo: c.motivo };
        break;
      }
    }
    if (invalida) {
      errosLinha.push({ linha: l.numero, mensagem: `a célula da coluna ${nomes[invalida.indice] || invalida.indice + 1} tem ${invalida.motivo}.` });
      continue;
    }

    let preco = "";
    const p = celulaDe(l, col.preco);
    if (p.tipo === "numero") {
      if (Number(p.numero.toFixed(4)) !== p.numero) {
        errosLinha.push({ linha: l.numero, mensagem: `o preço ${p.numero} tem mais de 4 casas decimais. Arredonde o valor.` });
        continue;
      }
      preco = String(p.numero);
    } else {
      preco = textoDe(p).trim();
    }

    linhas.push({
      linha: l.numero,
      cotacao: texto(col.cotacao),
      fornecedor: texto(col.fornecedor),
      item: texto(col.item),
      preco,
      prazo: texto(col.prazo),
      observacao: texto(col.observacao),
    });
  }

  const avisos: string[] = [];
  if (formulas > 0) {
    avisos.push(`${formulas} célula(s) com fórmula: foi usado apenas o resultado já calculado, nenhuma fórmula é executada.`);
  }
  return { ok: true, linhas, avisos, errosLinha };
}
