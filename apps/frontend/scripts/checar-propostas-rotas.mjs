// Checagem executavel da lista permitida e da decisao de acesso por rota do proxy de propostas
// (Fase 55, T-55-39 e T-55-40; Fase 56 plano 56-02, T-56-05 e T-56-06).
// Requer Node >= 22.18 (type stripping de .ts). Uso: node apps/frontend/scripts/checar-propostas-rotas.mjs
import assert from "node:assert/strict";

const [maior, menor] = process.versions.node.split(".").map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) {
  console.log("SKIP: requer Node >= 22.18 (type stripping)");
  process.exit(0);
}

const r = await import(new URL("../src/lib/propostas-rotas.ts", import.meta.url).href);

const U1 = "0b7e2a52-3c1d-4f6a-9d0e-5a1b2c3d4e5f";
const U2 = "9f8e7d6c-5b4a-4321-8abc-0123456789ab";

function caso(nome, fn) {
  fn();
  console.log(`OK ${nome}`);
}

const aceitos = [
  ["GET", []],
  ["POST", []],
  ["GET", ["produtos"]],
  ["GET", ["assinantes"]],
  ["GET", ["clientes", "123"]],
  ["GET", [U1]],
  ["PATCH", [U1]],
  ["DELETE", [U1]],
  ["POST", [U1, "itens"]],
  ["PATCH", [U1, "itens", U2]],
  ["DELETE", [U1, "itens", U2]],
  ["PATCH", [U1, "itens", U2, "produto"]],
  ["POST", [U1, "aplicar-margem"]],
  ["POST", [U1, "importar-orcamento"]],
  ["POST", [U1, "lancar-no-athos"]],
  ["POST", [U1, "itens", "lote"]],
  ["POST", ["lista", "analisar"]],
  ["POST", [U1, "gerar"]],
  ["POST", [U1, "recuperar"]],
  ["POST", [U1, "duplicar"]],
  ["POST", [U1, "enviar-chatwoot"]],
  ["PATCH", [U1, "status"]],
  ["GET", [U1, "pdf"]],
  ["GET", [U1, "previa"]],
  ["POST", ["templates", "preview"]],
  ["GET", ["config"]],
  ["PATCH", ["config"]],
];

for (const [metodo, segmentos] of aceitos) {
  caso(`aceita ${metodo} /${segmentos.join("/")}`, () => {
    assert.equal(r.rotaPropostaPermitida(metodo, segmentos), true);
  });
}

const recusados = [
  ["DELETE em uuid/status", "DELETE", [U1, "status"]],
  ["DELETE em uuid/itens", "DELETE", [U1, "itens"]],
  ["POST em config", "POST", ["config"]],
  ["DELETE em config", "DELETE", ["config"]],
  ["PUT em config", "PUT", ["config"]],
  ["config com segmento extra", "PATCH", ["config", "x"]],
  ["config em maiuscula", "GET", ["CONFIG"]],
  ["PUT no uuid", "PUT", [U1]],
  ["GET em uuid/itens", "GET", [U1, "itens"]],
  ["segmento ..", "GET", [".."]],
  ["segmento .. depois de uuid", "GET", [U1, ".."]],
  ["segmento com percentual", "GET", ["%2e%2e"]],
  ["uuid com percentual", "GET", [`${U1}%2f..`]],
  ["clientes/abc", "GET", ["clientes", "abc"]],
  ["clientes com 11 digitos", "GET", ["clientes", "12345678901"]],
  ["clientes sem id", "GET", ["clientes"]],
  ["uuid em maiuscula", "GET", [U1.toUpperCase()]],
  ["segmento com barra", "GET", ["a/b"]],
  ["segmento com ponto", "GET", ["produtos."]],
  ["segmento vazio", "GET", [""]],
  ["POST em produtos", "POST", ["produtos"]],
  ["DELETE em produtos", "DELETE", ["produtos"]],
  ["POST aplicar-percentual (rota antiga removida)", "POST", [U1, "aplicar-percentual"]],
  ["GET aplicar-percentual (rota antiga removida)", "GET", [U1, "aplicar-percentual"]],
  ["GET aplicar-margem", "GET", [U1, "aplicar-margem"]],
  ["GET importar-orcamento", "GET", [U1, "importar-orcamento"]],
  ["PATCH importar-orcamento", "PATCH", [U1, "importar-orcamento"]],
  ["DELETE importar-orcamento", "DELETE", [U1, "importar-orcamento"]],
  ["PUT importar-orcamento", "PUT", [U1, "importar-orcamento"]],
  ["POST importar-orcamento sem uuid", "POST", ["importar-orcamento"]],
  ["POST importar-orcamento com uuid em maiuscula", "POST", [U1.toUpperCase(), "importar-orcamento"]],
  ["POST IMPORTAR-ORCAMENTO em maiuscula", "POST", [U1, "IMPORTAR-ORCAMENTO"]],
  ["POST importar-orcamento com segmento extra", "POST", [U1, "importar-orcamento", "x"]],
  ["GET lancar-no-athos", "GET", [U1, "lancar-no-athos"]],
  ["PATCH itens/lote", "PATCH", [U1, "itens", "lote"]],
  ["DELETE itens/lote", "DELETE", [U1, "itens", "lote"]],
  ["GET lista/analisar", "GET", ["lista", "analisar"]],
  ["POST lista/analisar com segmento extra", "POST", ["lista", "analisar", "x"]],
  ["POST lista sozinho", "POST", ["lista"]],
  ["POST lancar-no-athos com segmento extra", "POST", [U1, "lancar-no-athos", "x"]],
  ["POST itens/LOTE em maiuscula", "POST", [U1, "itens", "LOTE"]],
  ["PATCH item sem uuid de item", "PATCH", [U1, "itens", "abc"]],
  ["GET em uuid/gerar", "GET", [U1, "gerar"]],
  ["POST em uuid/pdf", "POST", [U1, "pdf"]],
  ["DELETE em uuid/previa", "DELETE", [U1, "previa"]],
  ["PUT em uuid/status", "PUT", [U1, "status"]],
  ["POST gerar com segmento extra", "POST", [U1, "gerar", "x"]],
  ["GET em uuid/recuperar", "GET", [U1, "recuperar"]],
  ["GET em uuid/duplicar", "GET", [U1, "duplicar"]],
  ["POST em uuid/status", "POST", [U1, "status"]],
  ["POST em uuid/previa", "POST", [U1, "previa"]],
  ["GET enviar-chatwoot", "GET", [U1, "enviar-chatwoot"]],
  ["PATCH enviar-chatwoot", "PATCH", [U1, "enviar-chatwoot"]],
  ["PUT enviar-chatwoot", "PUT", [U1, "enviar-chatwoot"]],
  ["DELETE enviar-chatwoot", "DELETE", [U1, "enviar-chatwoot"]],
  ["POST enviar-chatwoot sem uuid", "POST", ["abc", "enviar-chatwoot"]],
  ["POST enviar-chatwoot com uuid em maiuscula", "POST", [U1.toUpperCase(), "enviar-chatwoot"]],
  ["POST enviar-chatwoot com segmento extra", "POST", [U1, "enviar-chatwoot", "x"]],
  ["POST enviar-chatwoot sozinho", "POST", ["enviar-chatwoot"]],
  ["POST ENVIAR-CHATWOOT em maiuscula", "POST", [U1, "ENVIAR-CHATWOOT"]],
  ["gerar sem uuid", "POST", ["abc", "gerar"]],
  ["pdf com uuid em maiuscula", "GET", [U1.toUpperCase(), "pdf"]],
  ["POST em itens/uuid/produto", "POST", [U1, "itens", U2, "produto"]],
  ["GET em itens/uuid/produto", "GET", [U1, "itens", U2, "produto"]],
  ["DELETE em itens/uuid/produto", "DELETE", [U1, "itens", U2, "produto"]],
  ["PUT em itens/uuid/produto", "PUT", [U1, "itens", U2, "produto"]],
  ["PATCH itens/uuid/PRODUTO em maiuscula", "PATCH", [U1, "itens", U2, "PRODUTO"]],
  ["PATCH produto com item que nao e uuid", "PATCH", [U1, "itens", "abc", "produto"]],
  ["PATCH produto com proposta que nao e uuid", "PATCH", ["abc", "itens", U2, "produto"]],
  ["PATCH itens/lote/produto", "PATCH", [U1, "itens", "lote", "produto"]],
  ["PATCH itens/uuid/outro", "PATCH", [U1, "itens", U2, "outro"]],
  ["PATCH itens/uuid/produto com segmento extra", "PATCH", [U1, "itens", U2, "produto", "x"]],
  ["PATCH status/uuid/produto", "PATCH", [U1, "status", U2, "produto"]],
  ["4 segmentos desconhecidos", "GET", [U1, "itens", U2, "extra"]],
  ["4 segmentos genericos", "GET", ["a", "b", "c", "d"]],
  ["GET em templates/preview", "GET", ["templates", "preview"]],
  ["POST em templates sozinho", "POST", ["templates"]],
  ["POST templates/preview com segmento extra", "POST", ["templates", "preview", "x"]],
  ["POST em templates/outro", "POST", ["templates", "outro"]],
  ["metodo vazio", "", []],
];

for (const [nome, metodo, segmentos] of recusados) {
  caso(`recusa ${nome}`, () => {
    assert.equal(r.rotaPropostaPermitida(metodo, segmentos), false);
  });
}

caso("montarCaminhoBackend junta /propostas, segmentos e query validada", () => {
  assert.equal(r.montarCaminhoBackend([], ""), "/propostas");
  assert.equal(r.montarCaminhoBackend([], "?status=RASCUNHO&pagina=2"), "/propostas?status=RASCUNHO&pagina=2");
  assert.equal(r.montarCaminhoBackend([U1, "itens"], ""), `/propostas/${U1}/itens`);
  assert.equal(r.montarCaminhoBackend([], "?"), "/propostas");
  assert.equal(r.montarCaminhoBackend([], "?q=a b"), "/propostas");
  assert.equal(r.montarCaminhoBackend([], "?q=x#frag"), "/propostas");
});

// Familia de template (plano 55-15, T-55-46): so "ORCAMENTO" e "PROPOSTA" exatos passam.
for (const familia of ["ORCAMENTO", "PROPOSTA"]) {
  caso(`familiaTemplateValida aceita ${familia}`, () => {
    assert.equal(r.familiaTemplateValida(familia), familia);
  });
}

const familiasInvalidas = [
  ["minuscula proposta", "proposta"],
  ["minuscula orcamento", "orcamento"],
  ["vazio", ""],
  ["null", null],
  ["undefined", undefined],
  ["numero", 1],
  ["lista ORCAMENTO,PROPOSTA", "ORCAMENTO,PROPOSTA"],
  ["PROPOSTA com espaco", "PROPOSTA "],
  ["caminho ../x", "../x"],
  ["array", ["PROPOSTA"]],
];

for (const [nome, valor] of familiasInvalidas) {
  caso(`familiaTemplateValida recusa ${nome}`, () => {
    assert.equal(r.familiaTemplateValida(valor), null);
  });
}

// Previa por familia (plano 55-15, T-55-46): PROPOSTA pelo proxy de propostas, ORCAMENTO pela rota admin atual.
caso("rotaPreviewTemplate PROPOSTA usa a rota de propostas", () => {
  assert.equal(r.rotaPreviewTemplate("PROPOSTA"), "/api/propostas/templates/preview");
});
caso("rotaPreviewTemplate ORCAMENTO usa a rota admin atual", () => {
  assert.equal(r.rotaPreviewTemplate("ORCAMENTO"), "/api/admin/templates/preview");
});
for (const [nome, valor] of [
  ["minuscula", "proposta"],
  ["vazio", ""],
  ["null", null],
  ["undefined", undefined],
  ["texto com espaco", "PROPOSTA "],
]) {
  caso(`rotaPreviewTemplate familia invalida (${nome}) nao tem rota`, () => {
    assert.equal(r.rotaPreviewTemplate(valor), null);
  });
}
caso("decidirAcessoProxy POST templates/preview com sessao devolve /propostas/templates/preview (admin)", () => {
  const d = r.decidirAcessoProxy({ temSessao: true, metodo: "POST", segmentos: ["templates", "preview"], search: "" });
  assert.deepEqual(d, { ok: true, caminho: "/propostas/templates/preview", exigeAdmin: true });
});

// exigeAdmin (plano 56-02, T-56-05): so config e templates/preview exigem sessao admin.
const exigemAdmin = [
  ["GET", ["config"]],
  ["PATCH", ["config"]],
  ["POST", ["templates", "preview"]],
];
for (const [metodo, segmentos] of exigemAdmin) {
  caso(`exigeAdmin verdadeiro em ${metodo} /${segmentos.join("/")}`, () => {
    assert.equal(r.exigeAdmin(metodo, segmentos), true);
  });
}
const naoExigemAdmin = [
  ["GET", []],
  ["POST", []],
  ["GET", ["produtos"]],
  ["GET", ["assinantes"]],
  ["GET", ["clientes", "123"]],
  ["GET", [U1]],
  ["PATCH", [U1]],
  ["DELETE", [U1]],
  ["POST", [U1, "itens"]],
  ["PATCH", [U1, "itens", U2]],
  ["DELETE", [U1, "itens", U2]],
  ["PATCH", [U1, "itens", U2, "produto"]],
  ["POST", [U1, "gerar"]],
  ["GET", [U1, "pdf"]],
  ["GET", ["CONFIG"]],
  ["POST", ["templates"]],
];
for (const [metodo, segmentos] of naoExigemAdmin) {
  caso(`exigeAdmin falso em ${metodo} /${segmentos.join("/")}`, () => {
    assert.equal(r.exigeAdmin(metodo, segmentos), false);
  });
}

// Rotas abertas: sem sessao passam, so com a chave interna (exigeAdmin falso).
const metodos = ["GET", "POST", "PATCH", "DELETE"];
const aberto = { GET: [U1], POST: [U1, "itens"], PATCH: [U1], DELETE: [U1, "itens", U2] };
const naoListado = ["segredo", "outra", U1, "nada"];

for (const metodo of metodos) {
  caso(`decidirAcessoProxy ${metodo} sem sessao em rota aberta e ok sem admin`, () => {
    const d = r.decidirAcessoProxy({ temSessao: false, metodo, segmentos: aberto[metodo], search: "" });
    assert.equal(d.ok, true);
    assert.equal(d.exigeAdmin, false);
    assert.equal(d.caminho, `/propostas/${aberto[metodo].join("/")}`);
  });
  caso(`decidirAcessoProxy ${metodo} com sessao em rota aberta continua ok sem exigir admin`, () => {
    const d = r.decidirAcessoProxy({ temSessao: true, metodo, segmentos: aberto[metodo], search: "" });
    assert.equal(d.ok, true);
    assert.equal(d.exigeAdmin, false);
    assert.equal(d.caminho, `/propostas/${aberto[metodo].join("/")}`);
  });
  caso(`decidirAcessoProxy ${metodo} caminho nao listado e 404 com e sem sessao`, () => {
    for (const temSessao of [false, true]) {
      const d = r.decidirAcessoProxy({ temSessao, metodo, segmentos: naoListado, search: "" });
      assert.equal(d.ok, false);
      assert.equal(d.status, 404);
      assert.ok(d.mensagem.length > 0);
    }
  });
}

// Rotas admin: sem sessao 401; com sessao ok e exigeAdmin verdadeiro.
for (const [metodo, segmentos] of exigemAdmin) {
  caso(`decidirAcessoProxy ${metodo} /${segmentos.join("/")} sem sessao e 401`, () => {
    const d = r.decidirAcessoProxy({ temSessao: false, metodo, segmentos, search: "" });
    assert.equal(d.ok, false);
    assert.equal(d.status, 401);
    assert.ok(d.mensagem.length > 0);
  });
  caso(`decidirAcessoProxy ${metodo} /${segmentos.join("/")} com sessao e ok com admin`, () => {
    const d = r.decidirAcessoProxy({ temSessao: true, metodo, segmentos, search: "" });
    assert.equal(d.ok, true);
    assert.equal(d.exigeAdmin, true);
    assert.equal(d.caminho, `/propostas/${segmentos.join("/")}`);
  });
}

// Metodo nao permitido em rota admin e 404 (nao 401), com ou sem sessao.
caso("decidirAcessoProxy POST config e 404 com e sem sessao", () => {
  for (const temSessao of [false, true]) {
    const d = r.decidirAcessoProxy({ temSessao, metodo: "POST", segmentos: ["config"], search: "" });
    assert.equal(d.ok, false);
    assert.equal(d.status, 404);
  }
});

// Envio pelo Chatwoot (plano 58-11, D-17/D-25): rota aberta, so a chave interna, com ou sem sessao.
for (const temSessao of [false, true]) {
  caso(`decidirAcessoProxy POST enviar-chatwoot ${temSessao ? "com" : "sem"} sessao e ok sem admin`, () => {
    const d = r.decidirAcessoProxy({ temSessao, metodo: "POST", segmentos: [U1, "enviar-chatwoot"], search: "" });
    assert.deepEqual(d, { ok: true, caminho: `/propostas/${U1}/enviar-chatwoot`, exigeAdmin: false });
  });
}
caso("exigeAdmin falso em POST enviar-chatwoot", () => {
  assert.equal(r.exigeAdmin("POST", [U1, "enviar-chatwoot"]), false);
});
caso("decidirAcessoProxy GET enviar-chatwoot e 404 com e sem sessao", () => {
  for (const temSessao of [false, true]) {
    const d = r.decidirAcessoProxy({ temSessao, metodo: "GET", segmentos: [U1, "enviar-chatwoot"], search: "" });
    assert.equal(d.ok, false);
    assert.equal(d.status, 404);
  }
});

// Associar produto do Athos a um item (quick 261130-gzw): so PATCH, aberta com a chave interna, com ou sem sessao.
for (const temSessao of [false, true]) {
  caso(`decidirAcessoProxy PATCH itens/uuid/produto ${temSessao ? "com" : "sem"} sessao e ok sem admin`, () => {
    const d = r.decidirAcessoProxy({ temSessao, metodo: "PATCH", segmentos: [U1, "itens", U2, "produto"], search: "" });
    assert.deepEqual(d, { ok: true, caminho: `/propostas/${U1}/itens/${U2}/produto`, exigeAdmin: false });
  });
}
caso("decidirAcessoProxy GET itens/uuid/produto e 404 com e sem sessao", () => {
  for (const temSessao of [false, true]) {
    const d = r.decidirAcessoProxy({ temSessao, metodo: "GET", segmentos: [U1, "itens", U2, "produto"], search: "" });
    assert.equal(d.ok, false);
    assert.equal(d.status, 404);
  }
});

caso("decidirAcessoProxy GET [uuid] resulta em /propostas/<uuid>", () => {
  const d = r.decidirAcessoProxy({ temSessao: true, metodo: "GET", segmentos: [U1], search: "" });
  assert.deepEqual(d, { ok: true, caminho: `/propostas/${U1}`, exigeAdmin: false });
});

caso("decidirAcessoProxy DELETE [uuid] resulta em /propostas/<uuid> sem exigir admin", () => {
  for (const temSessao of [false, true]) {
    const d = r.decidirAcessoProxy({ temSessao, metodo: "DELETE", segmentos: [U1], search: "" });
    assert.deepEqual(d, { ok: true, caminho: `/propostas/${U1}`, exigeAdmin: false });
  }
});

caso("decidirAcessoProxy GET listagem repassa a query string", () => {
  const d = r.decidirAcessoProxy({ temSessao: true, metodo: "GET", segmentos: [], search: "?status=ENVIADA&q=escola" });
  assert.deepEqual(d, { ok: true, caminho: "/propostas?status=ENVIADA&q=escola", exigeAdmin: false });
});

caso("decidirAcessoProxy listagem sem sessao e aberta e repassa a query", () => {
  const d = r.decidirAcessoProxy({ temSessao: false, metodo: "GET", segmentos: [], search: "?q=x" });
  assert.deepEqual(d, { ok: true, caminho: "/propostas?q=x", exigeAdmin: false });
});

console.log("Checagem das rotas de propostas concluida.");
