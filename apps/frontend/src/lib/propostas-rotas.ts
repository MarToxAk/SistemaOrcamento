/**
 * Lista permitida e decisao de acesso por rota do proxy de propostas (Fase 55, T-55-39 e T-55-40;
 * Fase 56 plano 56-02: rotas abertas com so a chave interna, admin apenas em config e templates/preview).
 *
 * Modulo PURO e sem imports: roda no Next e tambem direto no Node (type stripping) pela checagem
 * executavel `scripts/checar-propostas-rotas.mjs`. A rota do Next so chama `decidirAcessoProxy`.
 *
 * Somente as rotas que o backend ja tem estao liberadas: as do plano 55-06 (cabecalho e itens) e, a partir do
 * plano 55-18, as de ciclo de vida e PDF (gerar do 55-08, recuperar do 55-17, duplicar, status, pdf e previa do
 * 55-13). A de templates/preview entra no plano 55-15 (somente POST templates/preview).
 *
 * Plano 56-02: rotas novas, todas somente POST: `:id/aplicar-margem` (substitui `:id/aplicar-percentual`,
 * que deixa de existir), `:id/lancar-no-athos`, `:id/itens/lote` e `lista/analisar`.
 *
 * Plano 58-11 (D-17, D-25): `:id/enviar-chatwoot`, somente POST. Como as demais rotas de ciclo de vida, fica aberta
 * com so a chave interna (sem exigir sessao admin); qualquer outro metodo ou formato continua sendo 404.
 *
 * Quick 261130-fur: `DELETE /propostas/<uuid>` (excluir proposta), aberta com so a chave interna; a regra de
 * quais propostas podem ser excluidas e do backend.
 *
 * Quick 261130-gzw: `PATCH /propostas/<uuid>/itens/<uuid>/produto` (associar item a produto do Athos ou desfazer),
 * somente PATCH, aberta com so a chave interna (exigeAdmin segue falso: ele so marca config e templates/preview).
 *
 * Quick 261211-eo9: `POST /propostas/<uuid>/importar-orcamento` (importar orcamento do Athos no rascunho), somente
 * POST, aberta com so a chave interna (exigeAdmin segue falso).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const INTEIRO = /^[0-9]{1,10}$/;

function ehUuid(segmento: string | undefined): boolean {
  return typeof segmento === "string" && UUID.test(segmento);
}

function ehInteiro(segmento: string | undefined): boolean {
  return typeof segmento === "string" && INTEIRO.test(segmento);
}

/** Aceita APENAS as combinacoes metodo + caminho da lista permitida; qualquer outra e recusada. */
export function rotaPropostaPermitida(metodo: string, segmentos: string[]): boolean {
  const m = String(metodo).toUpperCase();
  const n = segmentos.length;

  if (n === 0) return m === "GET" || m === "POST";

  if (n === 1) {
    const [a] = segmentos;
    if (m === "GET" && (a === "produtos" || a === "assinantes")) return true;
    // Dados bancarios do PDF (Configuracoes > Propostas): leitura e gravacao, sem DELETE nem POST.
    if (a === "config") return m === "GET" || m === "PATCH";
    // DELETE em um uuid sozinho e a exclusao de proposta (quick 261130-fur): aberta com so a chave interna;
    // o backend recusa tudo que nao for RASCUNHO ou CANCELADA sem PDF assinado.
    if (ehUuid(a)) return m === "GET" || m === "PATCH" || m === "DELETE";
    return false;
  }

  if (n === 2) {
    const [a, b] = segmentos;
    if (a === "clientes") return m === "GET" && ehInteiro(b);
    if (ehUuid(a) && b === "itens") return m === "POST";
    // Margem em todos os itens (plano 56-02): substitui a antiga rota de aplicar percentual.
    if (ehUuid(a) && b === "aplicar-margem") return m === "POST";
    // Importar orcamento do Athos no rascunho (quick 261211-eo9): so POST.
    if (ehUuid(a) && b === "importar-orcamento") return m === "POST";
    // Ciclo de vida da proposta (plano 55-18; lancar-no-athos no plano 56-02): cada rota com UM metodo.
    if (ehUuid(a) && (b === "gerar" || b === "recuperar" || b === "duplicar" || b === "lancar-no-athos")) {
      return m === "POST";
    }
    // Envio do PDF ao cliente pelo Chatwoot (plano 58-11, D-17): so POST; aberta com a chave interna (D-25).
    if (ehUuid(a) && b === "enviar-chatwoot") return m === "POST";
    // Colar lista de itens (plano 56-02): analise da lista, so POST.
    if (a === "lista" && b === "analisar") return m === "POST";
    if (ehUuid(a) && b === "status") return m === "PATCH";
    if (ehUuid(a) && (b === "pdf" || b === "previa")) return m === "GET";
    // Previa de template de proposta (plano 55-15): unica rota de templates liberada, so POST.
    if (a === "templates" && b === "preview") return m === "POST";
    return false;
  }

  if (n === 3) {
    const [a, b, c] = segmentos;
    // Inclusao de itens em lote (plano 56-02): avaliada antes da regra de item por uuid.
    if (ehUuid(a) && b === "itens" && c === "lote") return m === "POST";
    if (ehUuid(a) && b === "itens" && ehUuid(c)) return m === "PATCH" || m === "DELETE";
    return false;
  }

  if (n === 4) {
    const [a, b, c, d] = segmentos;
    // Associar produto do Athos a um item (quick 261130-gzw): so PATCH em [uuid, "itens", uuid, "produto"].
    return ehUuid(a) && b === "itens" && ehUuid(c) && d === "produto" && m === "PATCH";
  }

  return false;
}

export type FamiliaTemplate = "ORCAMENTO" | "PROPOSTA";

/**
 * Familia de template aceita pelo proxy admin de templates (Fase 55, T-55-46): SOMENTE os textos exatos
 * "ORCAMENTO" e "PROPOSTA"; qualquer outra coisa (minuscula, espaco, lista, caminho) vira null.
 */
export function familiaTemplateValida(valor: unknown): FamiliaTemplate | null {
  return valor === "ORCAMENTO" || valor === "PROPOSTA" ? valor : null;
}

/** Rota de previa de template por familia; familia invalida nao tem rota (null). */
export function rotaPreviewTemplate(familia: unknown): string | null {
  const f = familiaTemplateValida(familia);
  if (f === "PROPOSTA") return "/api/propostas/templates/preview";
  if (f === "ORCAMENTO") return "/api/admin/templates/preview";
  return null;
}

// Caracteres seguros de uma query string ja codificada pelo navegador (sem "#", espaco ou controle).
const QUERY_SEGURA = /^\?[A-Za-z0-9._~%&=+,:@!*'()-]*$/;

/**
 * Junta `/propostas` + segmentos (ja validados por `rotaPropostaPermitida`) + a query string.
 * Uma query com caracteres fora do conjunto seguro e descartada em vez de repassada.
 */
export function montarCaminhoBackend(segmentos: string[], search: string): string {
  const base = segmentos.length > 0 ? `/propostas/${segmentos.join("/")}` : "/propostas";
  const query = search && search !== "?" && QUERY_SEGURA.test(search) ? search : "";
  return `${base}${query}`;
}

export type DecisaoProxy =
  | { ok: true; caminho: string; exigeAdmin: boolean }
  | { ok: false; status: 401 | 404; mensagem: string };

export interface EntradaProxy {
  temSessao: boolean;
  metodo: string;
  segmentos: string[];
  search: string;
}

/**
 * Rotas que exigem sessao admin (Fase 56, T-56-05): a configuracao (primeiro segmento exatamente `config`;
 * a lista permitida ja restringe os metodos a GET e PATCH) e a previa de template (`templates` + `preview`).
 * Todas as demais rotas da lista permitida sao abertas (so a chave interna), como /orcamento e /status.
 */
export function exigeAdmin(_metodo: string, segmentos: string[]): boolean {
  if (segmentos[0] === "config") return true;
  return segmentos.length === 2 && segmentos[0] === "templates" && segmentos[1] === "preview";
}

/**
 * Decide o acesso ao proxy por rota. ORDEM: (1) combinacao fora da lista permitida e SEMPRE 404, com ou
 * sem sessao (a lista e explicita e nao revela segredo); (2) combinacao listada que exige admin sem
 * sessao e 401; (3) senao devolve o caminho do backend e se a rota exige a chave admin.
 */
export function decidirAcessoProxy(entrada: EntradaProxy): DecisaoProxy {
  if (!rotaPropostaPermitida(entrada.metodo, entrada.segmentos)) {
    return { ok: false, status: 404, mensagem: "Rota de propostas nao encontrada." };
  }
  const admin = exigeAdmin(entrada.metodo, entrada.segmentos);
  if (admin && !entrada.temSessao) {
    return { ok: false, status: 401, mensagem: "Sessao expirada ou nao autenticada." };
  }
  return {
    ok: true,
    caminho: montarCaminhoBackend(entrada.segmentos, entrada.search),
    exigeAdmin: admin,
  };
}
