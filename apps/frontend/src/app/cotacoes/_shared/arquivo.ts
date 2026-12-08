/**
 * Leitura de arquivos de importacao no navegador (Fase 61, plano 61-14; D-03, D-04, D-17). Modulo puro: nenhum acesso
 * ao DOM na importacao. So decodifica bytes (CSV: UTF-8 com recuo para Windows-1252, o mesmo dialeto do CSV de
 * proposta; xlsx: base64). Nenhuma regra de negocio mora aqui; o servidor valida o conteudo.
 */
import { decodificarBytes } from "../../propostas/_shared/importar-csv";

/** Limites de bytes iguais aos do DTO do servidor (texto 100000 caracteres e base64 120000 caracteres). */
export const LIMITE_BYTES_CSV = 120000;
export const LIMITE_BYTES_XLSX = 60000;

export type FormatoArquivo = "csv" | "xlsx";

/** csv ou xlsx pela extensao (sem diferenciar maiusculas); qualquer outra coisa = null. */
export function formatoDoArquivo(nome: string | null | undefined): FormatoArquivo | null {
  if (typeof nome !== "string") return null;
  const m = /\.([A-Za-z0-9]+)$/.exec(nome.trim());
  if (!m) return null;
  const ext = m[1].toLowerCase();
  return ext === "csv" || ext === "xlsx" ? ext : null;
}

export type ValidacaoArquivo = { ok: true; formato: FormatoArquivo } | { ok: false; erro: string };

/** Confere extensao e tamanho SEM ler o arquivo. */
export function validarArquivo(arquivo: { nome: string; tamanho: number }): ValidacaoArquivo {
  const formato = formatoDoArquivo(arquivo.nome);
  if (!formato) return { ok: false, erro: "Envie um arquivo .csv ou .xlsx." };
  if (!(arquivo.tamanho > 0)) return { ok: false, erro: "O arquivo está vazio." };
  if (formato === "csv" && arquivo.tamanho > LIMITE_BYTES_CSV) {
    return { ok: false, erro: "O CSV passa de 120.000 bytes. Divida o arquivo em partes menores." };
  }
  if (formato === "xlsx" && arquivo.tamanho > LIMITE_BYTES_XLSX) {
    return { ok: false, erro: "A planilha passa de 60.000 bytes. Divida o arquivo em partes menores." };
  }
  return { ok: true, formato };
}

/** Base64 dos bytes, em blocos para nao estourar a pilha de argumentos. */
export function bytesParaBase64(bytes: Uint8Array): string {
  let binario = "";
  const bloco = 0x8000;
  for (let i = 0; i < bytes.length; i += bloco) {
    binario += String.fromCharCode(...bytes.subarray(i, i + bloco));
  }
  return btoa(binario);
}

export type LeituraArquivo =
  | { ok: true; formato: "csv"; texto: string; arquivoNome: string }
  | { ok: true; formato: "xlsx"; conteudoBase64: string; arquivoNome: string }
  | { ok: false; erro: string };

interface ArquivoLegivel {
  name: string;
  size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** Valida e le o arquivo escolhido: csv vira texto decodificado, xlsx vira base64. */
export async function lerArquivoImportacao(arquivo: ArquivoLegivel): Promise<LeituraArquivo> {
  const validacao = validarArquivo({ nome: arquivo.name, tamanho: arquivo.size });
  if (!validacao.ok) return validacao;
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await arquivo.arrayBuffer());
  } catch {
    return { ok: false, erro: "Não foi possível ler o arquivo." };
  }
  // O tamanho real pode diferir do informado; confere de novo antes de enviar.
  const real = validarArquivo({ nome: arquivo.name, tamanho: bytes.length });
  if (!real.ok) return real;
  const arquivoNome = arquivo.name.trim().slice(0, 120);
  if (validacao.formato === "csv") {
    return { ok: true, formato: "csv", texto: decodificarBytes(bytes), arquivoNome };
  }
  return { ok: true, formato: "xlsx", conteudoBase64: bytesParaBase64(bytes), arquivoNome };
}
