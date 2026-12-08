// Checagem executavel da lista permitida e da decisao de acesso do proxy de cotacoes
// (Fase 61, plano 61-04; T-61-14, T-61-15, T-61-16).
// Requer Node >= 22.18 (type stripping de .ts). Uso: node apps/frontend/scripts/checar-cotacoes-rotas.mjs
import assert from "node:assert/strict";

const [maior, menor] = process.versions.node.split(".").map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) {
  console.log("SKIP: requer Node >= 22.18 (type stripping)");
  process.exit(0);
}

const r = await import(new URL("../src/lib/cotacoes-rotas.ts", import.meta.url).href);

const U1 = "0b7e2a52-3c1d-4f6a-9d0e-5a1b2c3d4e5f";
const U2 = "9f8e7d6c-5b4a-4321-8abc-0123456789ab";

function caso(nome, fn) {
  fn();
  console.log(`OK ${nome}`);
}

const aceitos = [
  ["GET", []],
  ["POST", []],
  ["GET", [U1]],
  ["PATCH", [U1]],
  ["GET", ["busca", "produtos"]],
  ["GET", ["busca", "fornecedores"]],
  ["POST", [U1, "itens"]],
  ["POST", [U1, "fornecedores"]],
  ["POST", [U1, "abrir"]],
  ["POST", [U1, "fechar"]],
  ["POST", [U1, "reabrir"]],
  ["POST", [U1, "cancelar"]],
  ["POST", [U1, "importar"]],
  ["GET", [U1, "modelo-csv"]],
  ["GET", [U1, "modelo-xlsx"]],
  ["GET", [U1, "modelo-concorrentes"]],
  ["GET", [U1, "respostas"]],
  ["POST", [U1, "respostas"]],
  ["POST", [U1, "respostas", "aceitar"]],
  ["PATCH", [U1, "respostas", U2]],
  ["GET", [U1, "concorrentes"]],
  ["POST", [U1, "concorrentes", "aceitar"]],
  ["PATCH", [U1, "concorrentes", U2]],
  ["GET", [U1, "comparacao"]],
  ["GET", [U1, "pedidos"]],
  ["POST", [U1, "pedidos"]],
  ["GET", ["pedidos", U2, "pdf"]],
  ["POST", ["pedidos", U2, "cancelar"]],
  ["POST", ["pedidos", U2, "enviar"]],
  ["GET", [U1, "ultimos-precos"]],
  ["GET", [U1, "sugestoes-fornecedores"]],
  ["GET", [U1, "canais"]],
  ["GET", [U1, "envios"]],
  ["POST", ["nfe-itens", "sincronizar"]],
  ["PATCH", [U1, "itens", U2]],
  ["DELETE", [U1, "itens", U2]],
  ["PATCH", [U1, "itens", U2, "produto"]],
  ["GET", [U1, "itens", U2, "candidatos-nfe"]],
  ["POST", [U1, "itens", U2, "vincular-nfe"]],
  ["PATCH", [U1, "fornecedores", U2]],
  ["DELETE", [U1, "fornecedores", U2]],
  ["POST", [U1, "fornecedores", U2, "link"]],
  ["DELETE", [U1, "fornecedores", U2, "link"]],
  ["POST", [U1, "fornecedores", U2, "enviar"]],
];

for (const [metodo, segmentos] of aceitos) {
  caso(`aceita ${metodo} /${segmentos.join("/")}`, () => {
    assert.equal(r.rotaCotacaoPermitida(metodo, segmentos), true);
  });
}

const recusados = [
  ["DELETE em uuid", "DELETE", [U1]],
  ["POST em uuid", "POST", [U1]],
  ["PUT em uuid", "PUT", [U1]],
  ["GET em uuid/abrir", "GET", [U1, "abrir"]],
  ["PATCH em uuid/fechar", "PATCH", [U1, "fechar"]],
  ["POST em uuid/modelo-csv", "POST", [U1, "modelo-csv"]],
  ["POST em uuid/comparacao", "POST", [U1, "comparacao"]],
  ["DELETE em uuid/pedidos", "DELETE", [U1, "pedidos"]],
  ["POST em busca/produtos", "POST", ["busca", "produtos"]],
  ["GET em busca/outro", "GET", ["busca", "outro"]],
  ["GET em nfe-itens/sincronizar", "GET", ["nfe-itens", "sincronizar"]],
  ["POST em pedidos/uuid/pdf", "POST", ["pedidos", U2, "pdf"]],
  ["GET em pedidos/uuid/enviar", "GET", ["pedidos", U2, "enviar"]],
  ["GET em pedidos/uuid sozinho", "GET", ["pedidos", U2]],
  ["pedidos/abc/pdf com id invalido", "GET", ["pedidos", "abc", "pdf"]],
  ["segmento ..", "GET", [".."]],
  ["segmento .", "GET", ["."]],
  ["segmento .. depois de uuid", "GET", [U1, ".."]],
  ["segmento .. no meio", "GET", [U1, "itens", ".."]],
  ["segmento vazio", "GET", [""]],
  ["segmento vazio depois de uuid", "GET", [U1, ""]],
  ["segmento com percentual", "GET", ["%2e%2e"]],
  ["id nao uuid", "GET", ["abc"]],
  ["uuid em maiuscula", "GET", [U1.toUpperCase()]],
  ["uuid em maiuscula com subrota", "POST", [U1.toUpperCase(), "abrir"]],
  ["uuid com sufixo", "GET", [`${U1}%2f..`]],
  ["segmento com barra", "GET", ["a/b"]],
  ["segmento extra depois de uuid/abrir", "POST", [U1, "abrir", "x"]],
  ["segmento extra depois de itens/uuid/produto", "PATCH", [U1, "itens", U2, "produto", "x"]],
  ["segmento extra em respostas/aceitar", "POST", [U1, "respostas", "aceitar", "x"]],
  ["literal desconhecido itens/x", "PATCH", [U1, "itens", "x"]],
  ["literal desconhecido fornecedores/x", "PATCH", [U1, "fornecedores", "x"]],
  ["literal desconhecido respostas/x", "PATCH", [U1, "respostas", "x"]],
  ["literal desconhecido concorrentes/x", "PATCH", [U1, "concorrentes", "x"]],
  ["literal desconhecido uuid/desconhecido", "GET", [U1, "desconhecido"]],
  ["GET em itens/uuid/produto", "GET", [U1, "itens", U2, "produto"]],
  ["DELETE em itens/uuid/vincular-nfe", "DELETE", [U1, "itens", U2, "vincular-nfe"]],
  ["POST em itens/uuid/candidatos-nfe", "POST", [U1, "itens", U2, "candidatos-nfe"]],
  ["itens/uuid/outro", "PATCH", [U1, "itens", U2, "outro"]],
  ["item que nao e uuid em 4 segmentos", "PATCH", [U1, "itens", "abc", "produto"]],
  ["cotacao que nao e uuid em 4 segmentos", "PATCH", ["abc", "itens", U2, "produto"]],
  ["PATCH em fornecedores/uuid/link", "PATCH", [U1, "fornecedores", U2, "link"]],
  ["GET em fornecedores/uuid/enviar", "GET", [U1, "fornecedores", U2, "enviar"]],
  ["4 segmentos genericos", "GET", ["a", "b", "c", "d"]],
  ["5 segmentos", "GET", [U1, "itens", U2, "produto", "x"]],
  ["HEAD na lista", "HEAD", []],
  ["OPTIONS na lista", "OPTIONS", []],
  ["PUT na lista", "PUT", []],
  ["TRACE na lista", "TRACE", []],
  ["metodo vazio", "", []],
];

for (const [nome, metodo, segmentos] of recusados) {
  caso(`recusa ${nome}`, () => {
    assert.equal(r.rotaCotacaoPermitida(metodo, segmentos), false);
  });
}

caso("montarCaminhoBackend junta /cotacoes, segmentos e query validada", () => {
  assert.equal(r.montarCaminhoBackend([], ""), "/cotacoes");
  assert.equal(r.montarCaminhoBackend([U1, "itens"], ""), `/cotacoes/${U1}/itens`);
  assert.equal(r.montarCaminhoBackend([], "?"), "/cotacoes");
});

caso("query com pagina e busca e mantida", () => {
  assert.equal(r.montarCaminhoBackend([], "?pagina=2&q=C-0001"), "/cotacoes?pagina=2&q=C-0001");
});

caso("query com # ou espaco e descartada", () => {
  assert.equal(r.montarCaminhoBackend([], "?q=x#frag"), "/cotacoes");
  assert.equal(r.montarCaminhoBackend([], "?q=a b"), "/cotacoes");
});

caso("decidirAcessoProxy: forma fora da lista e 404 com ou sem sessao", () => {
  for (const temSessao of [true, false]) {
    const d = r.decidirAcessoProxy({ temSessao, metodo: "DELETE", segmentos: [U1], search: "" });
    assert.equal(d.ok, false);
    assert.equal(d.status, 404);
  }
});

caso("decidirAcessoProxy: forma listada sem sessao e 401", () => {
  const d = r.decidirAcessoProxy({ temSessao: false, metodo: "GET", segmentos: [], search: "" });
  assert.equal(d.ok, false);
  assert.equal(d.status, 401);
});

caso("decidirAcessoProxy: forma listada com sessao devolve o caminho e exigeAdmin", () => {
  const d = r.decidirAcessoProxy({ temSessao: true, metodo: "GET", segmentos: [U1, "comparacao"], search: "?x=1" });
  assert.equal(d.ok, true);
  assert.equal(d.caminho, `/cotacoes/${U1}/comparacao?x=1`);
  assert.equal(d.exigeAdmin, true);
});

caso("decidirAcessoProxy: query insegura e descartada", () => {
  const d = r.decidirAcessoProxy({ temSessao: true, metodo: "GET", segmentos: [], search: "?q=a b" });
  assert.equal(d.ok, true);
  assert.equal(d.caminho, "/cotacoes");
});

console.log("Checagem das rotas de cotacoes concluida.");
