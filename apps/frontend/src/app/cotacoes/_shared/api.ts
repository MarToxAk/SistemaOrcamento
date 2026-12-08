/**
 * Cliente das rotas /api/cotacoes/* (proxy admin do Next). Somente caminhos relativos: nenhuma chave nem host do
 * backend existe no navegador.
 */

export interface RespostaApi<T = unknown> {
  ok: boolean;
  status: number;
  /** Corpo JSON ja lido; null quando o corpo nao e JSON. */
  dados: T | null;
}

const BASE = "/api/cotacoes";

/** `caminho` comeca com "/" (ex.: "/busca/produtos?q=papel" ou "/<id>/itens") ou e vazio para a raiz. */
export async function chamarApi<T = unknown>(
  caminho: string,
  init: RequestInit & { json?: unknown } = {},
): Promise<RespostaApi<T>> {
  const { json, headers, ...resto } = init;
  const cabecalhos: Record<string, string> = { ...(headers as Record<string, string> | undefined) };
  let body = resto.body;
  if (json !== undefined) {
    cabecalhos["Content-Type"] = "application/json";
    body = JSON.stringify(json);
  }
  const res = await fetch(`${BASE}${caminho}`, { ...resto, body, headers: cabecalhos, cache: "no-store" });
  const dados = (await res.json().catch(() => null)) as T | null;
  return { ok: res.ok, status: res.status, dados };
}
