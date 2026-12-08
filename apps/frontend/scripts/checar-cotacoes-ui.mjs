// Checagem executavel das regras puras e das garantias estaticas das telas de cotacao (Fase 61, plano 61-11).
// Requer Node >= 22.18 (type stripping de .ts). Uso: node apps/frontend/scripts/checar-cotacoes-ui.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [maior, menor] = process.versions.node.split(".").map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) {
  console.log("SKIP: requer Node >= 22.18 (type stripping)");
  process.exit(0);
}

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/app/cotacoes");
const r = await import(new URL("../src/app/cotacoes/_shared/regras.ts", import.meta.url).href);

let falhas = 0;
function caso(nome, fn) {
  try {
    fn();
    console.log(`OK ${nome}`);
  } catch (e) {
    falhas++;
    console.log(`FALHA ${nome}: ${e.message.split("\n")[0]}`);
  }
}

function ler(rel) {
  return fs.readFileSync(path.join(RAIZ, rel), "utf8");
}

// acoesDoStatus
caso("acoesDoStatus RASCUNHO", () => {
  assert.deepEqual(r.acoesDoStatus("RASCUNHO"), {
    abrir: true, fechar: false, reabrir: false, cancelar: true, editarItens: true, editarFornecedores: true,
  });
});
caso("acoesDoStatus ABERTA", () => {
  assert.deepEqual(r.acoesDoStatus("ABERTA"), {
    abrir: false, fechar: true, reabrir: false, cancelar: true, editarItens: true, editarFornecedores: true,
  });
});
caso("acoesDoStatus FECHADA so reabre e cancela", () => {
  assert.deepEqual(r.acoesDoStatus("FECHADA"), {
    abrir: false, fechar: false, reabrir: true, cancelar: true, editarItens: false, editarFornecedores: false,
  });
});
caso("acoesDoStatus CANCELADA e desconhecido nao permitem nada", () => {
  for (const s of ["CANCELADA", "XYZ", "", null, undefined]) {
    assert.ok(Object.values(r.acoesDoStatus(s)).every((v) => v === false), String(s));
  }
});

// motivoNaoAbrir
caso("motivoNaoAbrir sem itens", () => {
  assert.equal(r.motivoNaoAbrir({ totalItens: 0, totalFornecedores: 2 }), "Adicione pelo menos um item.");
});
caso("motivoNaoAbrir sem fornecedores", () => {
  assert.equal(r.motivoNaoAbrir({ totalItens: 3, totalFornecedores: 0 }), "Adicione pelo menos um fornecedor.");
});
caso("motivoNaoAbrir sem nada cita os dois", () => {
  const m = r.motivoNaoAbrir({ totalItens: 0, totalFornecedores: 0 });
  assert.match(m, /item/);
  assert.match(m, /fornecedor/);
});
caso("motivoNaoAbrir liberado = null", () => {
  assert.equal(r.motivoNaoAbrir({ totalItens: 3, totalFornecedores: 2 }), null);
});

// lerQuantidadeTexto
for (const t of ["10", "2,5", "2.5", "1.234,5", "  7  ", "0,001", "999999999"]) {
  caso(`lerQuantidadeTexto aceita ${JSON.stringify(t)}`, () => {
    assert.deepEqual(r.lerQuantidadeTexto(t), { ok: true, texto: t.trim() });
  });
}
for (const t of ["", "0", "0,000", "-1", "abc", "1,2345", "1234567890", "1,2,3", "1.23.4"]) {
  caso(`lerQuantidadeTexto recusa ${JSON.stringify(t)}`, () => {
    const x = r.lerQuantidadeTexto(t);
    assert.equal(x.ok, false);
    assert.ok(typeof x.mensagem === "string" && x.mensagem.length > 0);
  });
}
caso("lerQuantidadeTexto bloqueia fracao quando o produto nao fraciona", () => {
  assert.equal(r.lerQuantidadeTexto("2,5", false).ok, false);
  assert.equal(r.lerQuantidadeTexto("2,000", false).ok, true);
  assert.equal(r.lerQuantidadeTexto(10, true).ok, false);
});

// dataCurta e rotuloLink
caso("dataCurta usa America/Sao_Paulo", () => {
  assert.equal(r.dataCurta("2026-12-08T14:05:00.000Z"), "08/12/2026 11:05");
});
caso("dataCurta invalida = vazio", () => {
  assert.equal(r.dataCurta("nao e data"), "");
  assert.equal(r.dataCurta(null), "");
  assert.equal(r.dataCurta(undefined), "");
});
caso("rotuloLink ativo e sem link", () => {
  assert.equal(r.rotuloLink({ linkAtivo: true, linkExpiraEm: "2026-12-20T15:00:00.000Z" }), "Link ativo até 20/12/2026");
  assert.equal(r.rotuloLink({ linkAtivo: false, linkExpiraEm: null }), "Sem link ativo");
  assert.equal(r.rotuloLink({ linkAtivo: false, linkExpiraEm: "2026-12-20T15:00:00.000Z" }), "Sem link ativo");
});

// mensagemDoErro, rotuloOrigemResposta, formatarDocumentoTexto
caso("mensagemDoErro prefere mensagem, depois error, depois message, depois o padrao", () => {
  assert.equal(r.mensagemDoErro({ mensagem: "a", error: "b", message: "c" }, "p"), "a");
  assert.equal(r.mensagemDoErro({ error: "b", message: "c" }, "p"), "b");
  assert.equal(r.mensagemDoErro({ message: "c" }, "p"), "c");
  assert.equal(r.mensagemDoErro({ mensagem: "  " }, "p"), "p");
  assert.equal(r.mensagemDoErro(null, "p"), "p");
  assert.equal(r.mensagemDoErro("texto", "p"), "p");
});
caso("rotuloOrigemResposta", () => {
  assert.equal(r.rotuloOrigemResposta("CSV"), "CSV");
  assert.equal(r.rotuloOrigemResposta("XLSX"), "Planilha");
  assert.equal(r.rotuloOrigemResposta("LINK"), "Pelo link");
  assert.equal(r.rotuloOrigemResposta("MANUAL"), "Digitado");
});
caso("formatarDocumentoTexto CPF, CNPJ e outros", () => {
  assert.equal(r.formatarDocumentoTexto("12345678901"), "123.456.789-01");
  assert.equal(r.formatarDocumentoTexto("62391927000157"), "62.391.927/0001-57");
  assert.equal(r.formatarDocumentoTexto("62.391.927/0001-57"), "62.391.927/0001-57");
  assert.equal(r.formatarDocumentoTexto("abc"), "abc");
  assert.equal(r.formatarDocumentoTexto(null), "");
});

// Garantias estaticas
const layout = ler("[id]/layout.tsx");
caso("layout importa PasswordGate, AdminShell e RecursosBootstrap", () => {
  assert.match(layout, /from\s+["']@\/components\/password-gate["']/);
  assert.match(layout, /from\s+["'][^"']*admin-shell(\/admin-shell)?["']/);
  assert.match(layout, /import\s+RecursosBootstrap\s+from\s+["'][^"']*recursos-bootstrap["']/);
  assert.match(layout, /<PasswordGate[\s>]/);
  assert.match(layout, /<AdminShell[\s>]/);
  assert.match(layout, /<RecursosBootstrap[\s/>]/);
});
caso("regras.ts e modulo puro (sem import)", () => {
  assert.equal(/^\s*import\s/m.test(ler("_shared/regras.ts")), false);
});

const arquivosUi = [
  "[id]/layout.tsx",
  "[id]/page.tsx",
  "_componentes/cotacao-contexto.tsx",
  "_componentes/itens-painel.tsx",
  "_componentes/busca-produto-cotacao.tsx",
  "_shared/api.ts",
  "_shared/regras.ts",
].filter((a) => fs.existsSync(path.join(RAIZ, a)));

caso("nenhuma tela importa next/script", () => {
  for (const a of arquivosUi) assert.equal(/from\s+["']next\/script["']/.test(ler(a)), false, a);
});
caso("nenhuma tela injeta HTML bruto", () => {
  for (const a of arquivosUi) assert.equal(ler(a).includes("dangerously" + "SetInnerHTML"), false, a);
});
caso("nenhuma tela tem URL absoluta", () => {
  for (const a of arquivosUi) assert.equal(/https?:\/\//.test(ler(a)), false, a);
});
caso("api.ts so monta caminhos relativos /api/cotacoes", () => {
  const api = ler("_shared/api.ts");
  assert.match(api, /const BASE = "\/api\/cotacoes"/);
  assert.equal(/fetch\(\s*["'`]\s*[^$`"'\/]/.test(api), false);
  assert.equal(/fetch\(`\$\{BASE\}/.test(api), true);
});
caso("nenhuma tela guarda ou le token de link de fornecedor", () => {
  for (const a of arquivosUi) assert.equal(/linkToken/.test(ler(a)), false, a);
});
caso("busca de produto nunca cita custo", () => {
  if (fs.existsSync(path.join(RAIZ, "_componentes/busca-produto-cotacao.tsx"))) {
    assert.equal(/custo|cost/i.test(ler("_componentes/busca-produto-cotacao.tsx")), false);
  }
});

process.exit(falhas > 0 ? 1 : 0);
