// Checagem executavel das notas de entrada (Fase 60, plano 60-08): funcoes puras e contrato dos proxies.
// Requer Node >= 22.18 (type stripping de .ts). Uso: node apps/frontend/scripts/checar-notas-entrada.mjs
import assert from "node:assert/strict";
import fs from "node:fs";

const [maior, menor] = process.versions.node.split(".").map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) {
  console.log("SKIP: requer Node >= 22.18 (type stripping)");
  process.exit(0);
}

const n = await import(new URL("../src/app/notas-entrada/notas-entrada-util.ts", import.meta.url).href);

function caso(nome, fn) {
  fn();
  console.log(`OK ${nome}`);
}

const base = {
  id: 1,
  tipo: "nfse",
  numero: "239",
  serie: "1",
  emitenteDocumento: "12345678000199",
  emitenteNome: "ENOTEC",
  dataEmissao: "2026-12-01T12:00:00.000Z",
  valorTotal: 150.5,
  cienciaStatus: null,
  cancelada: false,
  xmlCompleto: true,
};

caso("normalizarRespostaEntradas mantem so itens bem formados", () => {
  const r = n.normalizarRespostaEntradas({
    itens: [
      base,
      { ...base, id: "x" },
      { ...base, id: 2, tipo: "outro" },
      null,
      "texto",
      { ...base, id: 3, tipo: "nfe", valorTotal: "abc", cienciaStatus: "pendente", cancelada: 1, xmlCompleto: undefined },
    ],
    total: 9,
    truncado: true,
  });
  assert.equal(r.itens.length, 2);
  assert.equal(r.itens[0].id, 1);
  assert.equal(r.itens[0].valorTotal, 150.5);
  assert.equal(r.itens[0].cienciaStatus, null);
  assert.equal(r.itens[1].id, 3);
  assert.equal(r.itens[1].valorTotal, null);
  assert.equal(r.itens[1].cienciaStatus, "pendente");
  assert.equal(r.itens[1].cancelada, false);
  assert.equal(r.itens[1].xmlCompleto, false);
  assert.equal(r.total, 9);
  assert.equal(r.truncado, true);
});

caso("normalizarRespostaEntradas tolera corpo invalido", () => {
  for (const corpo of [null, undefined, "x", 5, [], { itens: "x" }]) {
    assert.deepEqual(n.normalizarRespostaEntradas(corpo), { itens: [], total: 0, truncado: false });
  }
});

caso("montarQueryEntradas monta na ordem fixa", () => {
  assert.equal(
    n.montarQueryEntradas({ tipo: "nfe", de: "2026-12-01", ate: "2026-12-31", busca: "ENOTEC", canceladas: true }),
    "tipo=nfe&de=2026-12-01&ate=2026-12-31&busca=ENOTEC&incluirCanceladas=true",
  );
});

caso("montarQueryEntradas omite o invalido e fora da lista branca", () => {
  assert.equal(n.montarQueryEntradas({ tipo: "x", de: "01/12/2026", ate: "2026-12-1", busca: "a", canceladas: false }), "");
  assert.equal(n.montarQueryEntradas({ busca: "a".repeat(61) }), "");
  assert.equal(n.montarQueryEntradas({ busca: "  ab  " }), "busca=ab");
  assert.equal(n.montarQueryEntradas({ busca: "a b&c" }), "busca=a%20b%26c");
  assert.equal(n.montarQueryEntradas({ tipo: "nfse" }), "tipo=nfse");
  assert.equal(n.montarQueryEntradas({ evil: "1", limite: 9 }), "");
  assert.equal(n.montarQueryEntradas({}), "");
});

caso("situacaoEntrada: cancelada e somente resumo", () => {
  assert.deepEqual(n.situacaoEntrada({ ...base, cancelada: true }), [{ rotulo: "Cancelada", classe: "pa-pill-danger" }]);
  assert.deepEqual(n.situacaoEntrada({ ...base, xmlCompleto: false }), [
    { rotulo: "Somente resumo", classe: "pa-pill-warning" },
  ]);
  assert.deepEqual(n.situacaoEntrada(base), []);
});

caso("situacaoEntrada: ciencia so para NF-e", () => {
  const nfe = { ...base, tipo: "nfe" };
  assert.deepEqual(n.situacaoEntrada({ ...nfe, cienciaStatus: "pendente" }), [
    { rotulo: "Ciência pendente", classe: "pa-pill-warning" },
  ]);
  assert.deepEqual(n.situacaoEntrada({ ...nfe, cienciaStatus: "enviada" }), [
    { rotulo: "Ciência registrada", classe: "pa-pill-success" },
  ]);
  assert.deepEqual(n.situacaoEntrada({ ...nfe, cienciaStatus: "erro" }), [
    { rotulo: "Ciência com erro", classe: "pa-pill-danger" },
  ]);
  assert.deepEqual(n.situacaoEntrada({ ...base, cienciaStatus: "pendente" }), []);
  assert.deepEqual(n.situacaoEntrada({ ...nfe, cienciaStatus: "pendente", xmlCompleto: false }), [
    { rotulo: "Somente resumo", classe: "pa-pill-warning" },
    { rotulo: "Ciência pendente", classe: "pa-pill-warning" },
  ]);
});

caso("podeBaixarEntrada so com XML completo", () => {
  assert.equal(n.podeBaixarEntrada(base), true);
  assert.equal(n.podeBaixarEntrada({ ...base, xmlCompleto: false }), false);
});

caso("nomePadraoEntrada saneia o numero", () => {
  assert.equal(n.nomePadraoEntrada(base, "xml"), "Entrada-NFSe-239.xml");
  assert.equal(n.nomePadraoEntrada({ ...base, tipo: "nfe", numero: "12345" }, "pdf"), "Entrada-NFe-12345.pdf");
  assert.equal(n.nomePadraoEntrada({ ...base, numero: "../a b/9" }, "xml"), "Entrada-NFSe-ab9.xml");
  assert.equal(n.nomePadraoEntrada({ ...base, id: 77, numero: null }, "xml"), "Entrada-77.xml");
  assert.equal(n.nomePadraoEntrada({ ...base, id: 78, numero: "///" }, "pdf"), "Entrada-78.pdf");
});

// --- Contrato estatico dos proxies (Task 2) ---
const ROTA_LISTA = new URL("../src/app/api/cobranca/notas-entrada/route.ts", import.meta.url);
const ROTA_ARQUIVO = new URL("../src/app/api/cobranca/notas-entrada/[id]/[arquivo]/route.ts", import.meta.url);

function ler(url) {
  assert.ok(fs.existsSync(url), `arquivo inexistente: ${url.pathname}`);
  return fs.readFileSync(url, "utf8");
}

caso("proxies: requireAdminSession antes de backendFetch", () => {
  for (const url of [ROTA_LISTA, ROTA_ARQUIVO]) {
    const t = ler(url);
    const sessao = t.indexOf("requireAdminSession(");
    const backend = t.indexOf("backendFetch(");
    assert.ok(sessao >= 0 && backend >= 0 && sessao < backend, `ordem invalida em ${url.pathname}`);
    assert.ok(!/req\.(json|text|formData)/.test(t), `GET nao le corpo: ${url.pathname}`);
  }
});

caso("proxy de arquivo: id so digitos e arquivo xml|pdf", () => {
  const t = ler(ROTA_ARQUIVO);
  assert.ok(t.includes("/^\\d{1,10}$/"), "regex de id");
  assert.ok(/\["xml",\s*"pdf"\]/.test(t), "lista fechada xml/pdf");
  assert.ok(t.includes("application/pdf") && t.includes("application/xml; charset=utf-8"), "content types");
});

caso("proxy de lista: lista branca fechada de parametros", () => {
  const t = ler(ROTA_LISTA);
  for (const p of ["tipo", "de", "ate", "busca", "incluirCanceladas", "limite"]) {
    assert.ok(t.includes(`"${p}"`), `parametro ${p}`);
  }
  assert.ok(!/forEach|\.entries\(\)|Object\.fromEntries/.test(t), "nao repassa parametros em bloco");
});
