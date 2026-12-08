/**
 * Download de arquivos gerados pelo servidor (modelos CSV e xlsx; Fase 61, plano 61-14). Unico modulo desta pasta que
 * usa APIs do navegador. Somente caminhos relativos de /api/cotacoes: nenhuma chave nem host do backend.
 */
import { mensagemDoErro } from "./regras";

const BASE = "/api/cotacoes";

export type ResultadoDownload = { ok: true; nomeArquivo: string } | { ok: false; erro: string };

/** Le o nome do arquivo do Content-Disposition (filename="..."), mantendo so o nome-base. */
function nomeDoCabecalho(cabecalho: string | null): string | null {
  if (!cabecalho) return null;
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cabecalho);
  if (!m) return null;
  let nome = m[1].trim();
  try {
    nome = decodeURIComponent(nome);
  } catch {
    // mantem o texto cru
  }
  nome = nome.replace(/[\\/]/g, "_");
  return nome === "" ? null : nome;
}

/**
 * Baixa `caminho` (relativo a /api/cotacoes, comecando com "/") e dispara o download do navegador. Em status de erro
 * devolve a mensagem do servidor.
 */
export async function baixarArquivo(caminho: string, nomePadrao: string): Promise<ResultadoDownload> {
  try {
    const res = await fetch(`${BASE}${caminho}`, { cache: "no-store" });
    if (!res.ok) {
      const corpo = await res.json().catch(() => null);
      return { ok: false, erro: mensagemDoErro(corpo, "Não foi possível baixar o arquivo.") };
    }
    const blob = await res.blob();
    const nomeArquivo = nomeDoCabecalho(res.headers.get("Content-Disposition")) ?? nomePadrao;
    const url = URL.createObjectURL(blob);
    const ancora = document.createElement("a");
    ancora.href = url;
    ancora.download = nomeArquivo;
    ancora.style.display = "none";
    document.body.appendChild(ancora);
    ancora.click();
    document.body.removeChild(ancora);
    URL.revokeObjectURL(url);
    return { ok: true, nomeArquivo };
  } catch {
    return { ok: false, erro: "Não foi possível baixar o arquivo." };
  }
}
