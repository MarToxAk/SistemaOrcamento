/**
 * Lista permitida e decisao de acesso do proxy de cotacoes (Fase 61, plano 61-04; T-61-14, T-61-15, T-61-16).
 *
 * Modulo PURO e sem imports: roda no Next e tambem direto no Node (type stripping) pela checagem
 * executavel `scripts/checar-cotacoes-rotas.mjs`. A rota do Next so chama `decidirAcessoProxy`.
 *
 * Esta e a UNICA lista de rotas da fase inteira: ela libera de antemao as rotas entregues pelos planos
 * 61-05..61-13, 61-18 e 61-19, para que os planos de frontend seguintes nunca editem este arquivo. Enquanto um
 * plano de backend nao chega, o backend responde 404 na rota dele, o que e inofensivo porque TODA rota liberada
 * tambem exige a sessao admin (D-11: precos e dados de fornecedor sao so do admin).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function ehUuid(segmento: string | undefined): boolean {
  return typeof segmento === "string" && UUID.test(segmento);
}

/** Aceita APENAS as combinacoes metodo + formato de caminho da lista permitida; qualquer outra e recusada. */
export function rotaCotacaoPermitida(metodo: string, segmentos: string[]): boolean {
  const m = String(metodo).toUpperCase();
  const n = segmentos.length;

  // Metodos fora destes quatro nunca passam (HEAD, OPTIONS, PUT, TRACE...).
  if (m !== "GET" && m !== "POST" && m !== "PATCH" && m !== "DELETE") return false;

  // Lista e criacao (61-17).
  if (n === 0) return m === "GET" || m === "POST";

  if (n === 1) {
    const [a] = segmentos;
    // Detalhe (61-17) e edicao do cabecalho (61-06). Sem DELETE e sem POST em uuid sozinho.
    if (ehUuid(a)) return m === "GET" || m === "PATCH";
    return false;
  }

  if (n === 2) {
    const [a, b] = segmentos;
    // Busca de produtos do Athos e de fornecedores para montar a cotacao (61-06).
    if (a === "busca") return m === "GET" && (b === "produtos" || b === "fornecedores");
    // Sincronizacao dos itens das NF-e de compra (61-12).
    if (a === "nfe-itens") return m === "POST" && b === "sincronizar";
    if (!ehUuid(a)) return false;
    // Incluir item e fornecedor (61-06).
    if (b === "itens" || b === "fornecedores") return m === "POST";
    // Ciclo de vida (61-18).
    if (b === "abrir" || b === "fechar" || b === "reabrir" || b === "cancelar") return m === "POST";
    // Importacao CSV/XLSX (61-05).
    if (b === "importar") return m === "POST";
    // Modelos para download: CSV (61-05), XLSX e planilha de concorrentes (61-07).
    if (b === "modelo-csv" || b === "modelo-xlsx" || b === "modelo-concorrentes") return m === "GET";
    // Respostas dos fornecedores: listar e lancar (61-05/61-07).
    if (b === "respostas") return m === "GET" || m === "POST";
    // Precos de concorrentes (61-07).
    if (b === "concorrentes") return m === "GET";
    // Comparacao (61-10) e pedidos de compra (61-19).
    if (b === "comparacao") return m === "GET";
    if (b === "pedidos") return m === "GET" || m === "POST";
    // Ultimos precos e sugestoes de fornecedores (61-12).
    if (b === "ultimos-precos" || b === "sugestoes-fornecedores") return m === "GET";
    // Canais e historico de envios (61-13).
    if (b === "canais" || b === "envios") return m === "GET";
    return false;
  }

  if (n === 3) {
    const [a, b, c] = segmentos;
    // Pedido de compra: PDF (61-19), cancelar (61-19) e enviar (61-13).
    if (a === "pedidos") {
      if (!ehUuid(b)) return false;
      if (c === "pdf") return m === "GET";
      if (c === "cancelar" || c === "enviar") return m === "POST";
      return false;
    }
    if (!ehUuid(a)) return false;
    // Revisao das respostas: aceitar em lote e editar uma resposta (61-05).
    if (b === "respostas") {
      if (c === "aceitar") return m === "POST";
      if (ehUuid(c)) return m === "PATCH";
      return false;
    }
    // Revisao dos precos de concorrentes (61-07).
    if (b === "concorrentes") {
      if (c === "aceitar") return m === "POST";
      if (ehUuid(c)) return m === "PATCH";
      return false;
    }
    // Editar e remover item e fornecedor (61-06).
    if (b === "itens" && ehUuid(c)) return m === "PATCH" || m === "DELETE";
    if (b === "fornecedores" && ehUuid(c)) return m === "PATCH" || m === "DELETE";
    return false;
  }

  if (n === 4) {
    const [a, b, c, d] = segmentos;
    if (!ehUuid(a) || !ehUuid(c)) return false;
    if (b === "itens") {
      // Associar produto do Athos ao item (61-06); candidatos e vinculo da NF-e (61-12).
      if (d === "produto") return m === "PATCH";
      if (d === "candidatos-nfe") return m === "GET";
      if (d === "vincular-nfe") return m === "POST";
      return false;
    }
    if (b === "fornecedores") {
      // Link publico do fornecedor: gerar e revogar (61-08); enviar a este fornecedor (61-13).
      if (d === "link") return m === "POST" || m === "DELETE";
      if (d === "enviar") return m === "POST";
      return false;
    }
    return false;
  }

  return false;
}

// Caracteres seguros de uma query string ja codificada pelo navegador (sem "#", espaco ou controle).
const QUERY_SEGURA = /^\?[A-Za-z0-9._~%&=+,:@!*'()-]*$/;

/**
 * Junta `/cotacoes` + segmentos (ja validados por `rotaCotacaoPermitida`) + a query string.
 * Uma query com caracteres fora do conjunto seguro e descartada em vez de repassada.
 */
export function montarCaminhoBackend(segmentos: string[], search: string): string {
  const base = segmentos.length > 0 ? `/cotacoes/${segmentos.join("/")}` : "/cotacoes";
  const query = search && search !== "?" && QUERY_SEGURA.test(search) ? search : "";
  return `${base}${query}`;
}

export type DecisaoProxy =
  | { ok: true; caminho: string; exigeAdmin: true }
  | { ok: false; status: 401 | 404; mensagem: string };

export interface EntradaProxy {
  temSessao: boolean;
  metodo: string;
  segmentos: string[];
  search: string;
}

/**
 * Decide o acesso ao proxy. ORDEM: (1) combinacao fora da lista permitida e SEMPRE 404, com ou sem sessao;
 * (2) combinacao listada sem sessao admin e 401 (toda rota de cotacao e admin, D-11); (3) senao devolve o
 * caminho do backend. `exigeAdmin` e sempre true.
 */
export function decidirAcessoProxy(entrada: EntradaProxy): DecisaoProxy {
  if (!rotaCotacaoPermitida(entrada.metodo, entrada.segmentos)) {
    return { ok: false, status: 404, mensagem: "Rota de cotacoes nao encontrada." };
  }
  if (!entrada.temSessao) {
    return { ok: false, status: 401, mensagem: "Sessao expirada ou nao autenticada." };
  }
  return {
    ok: true,
    caminho: montarCaminhoBackend(entrada.segmentos, entrada.search),
    exigeAdmin: true,
  };
}
