// Checagem executavel da pagina publica de cotacao do fornecedor (Fase 61, plano 61-08, D-17).
// Requer Node >= 22.18 (type stripping de .ts). Uso: node apps/frontend/scripts/checar-cotacao-publica.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const [maior, menor] = process.versions.node.split(".").map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) {
  console.log("SKIP: requer Node >= 22.18 (type stripping)");
  process.exit(0);
}

const c = await import(new URL("../src/lib/cotacao-publica.ts", import.meta.url).href);
const raiz = new URL("../src/app/cotacao/[token]/", import.meta.url);
const ler = (arq) => readFileSync(new URL(arq, raiz), "utf8");

let falhas = 0;
function caso(nome, fn) {
  try {
    fn();
    console.log(`OK ${nome}`);
  } catch (e) {
    falhas++;
    console.log(`FALHA ${nome}: ${e.message}`);
  }
}

caso("montarCorpoEnvio descarta itens totalmente vazios", () => {
  const r = c.montarCorpoEnvio({
    I01: { preco: "", prazoDias: "", observacao: "" },
    I02: { preco: "4,10", prazoDias: "", observacao: "" },
  });
  assert.deepEqual(r, { itens: [{ codigo: "I02", preco: "4,10" }] });
});
caso("montarCorpoEnvio apara os textos e mantem a virgula como digitada", () => {
  const r = c.montarCorpoEnvio({ I01: { preco: "  12,50 ", prazoDias: " 3 ", observacao: "  frete incluso  " } });
  assert.deepEqual(r, { itens: [{ codigo: "I01", preco: "12,50", prazoDias: "3", observacao: "frete incluso" }] });
});
caso("montarCorpoEnvio nunca emite chaves desconhecidas", () => {
  const r = c.montarCorpoEnvio({ I01: { preco: "1,00", prazoDias: "", observacao: "", fornecedorId: "x", id: "y" } });
  assert.deepEqual(Object.keys(r), ["itens"]);
  assert.deepEqual(Object.keys(r.itens[0]), ["codigo", "preco"]);
});
caso("montarCorpoEnvio mantem item so com observacao (preco vazio)", () => {
  const r = c.montarCorpoEnvio({ I01: { preco: "", prazoDias: "", observacao: "sem estoque" } });
  assert.deepEqual(r.itens, [{ codigo: "I01", preco: "", observacao: "sem estoque" }]);
});
caso("contarPreenchidos conta so itens com preco", () => {
  assert.equal(
    c.contarPreenchidos({ I01: { preco: "1", prazoDias: "", observacao: "" }, I02: { preco: " ", prazoDias: "3", observacao: "" } }),
    1,
  );
});
caso("dataLimiteTexto usa o fuso de Sao Paulo no limite das 21:00", () => {
  assert.equal(c.dataLimiteTexto("2026-12-09T00:30:00.000Z"), "08/12/2026");
  assert.equal(c.dataLimiteTexto("2026-12-09T03:00:00.000Z"), "09/12/2026");
  assert.equal(c.dataLimiteTexto("lixo"), "");
});
caso("mensagemErroEnvio distingue rede, limite e servidor", () => {
  assert.match(c.mensagemErroEnvio("rede"), /conexão/);
  assert.match(c.mensagemErroEnvio(429), /Aguarde/);
  assert.match(c.mensagemErroEnvio(500), /Tente de novo/);
});
caso("texto de preco invalido e o combinado", () => {
  assert.equal(c.TEXTO_PRECO_INVALIDO, "Informe o preço unitário só com números, vírgula ou ponto (ex.: 12,50)");
});
caso("errosPorItem guarda a primeira mensagem de cada item e ignora lixo", () => {
  assert.deepEqual(c.errosPorItem([{ item: "I01", mensagem: "a" }, { item: "I01", mensagem: "b" }, null, { item: 1 }]), { I01: "a" });
  assert.deepEqual(c.errosPorItem("x"), {});
});
caso("valoresIniciais preenche com a resposta anterior do proprio fornecedor", () => {
  const v = c.valoresIniciais([{ codigo: "I01", nome: "a", quantidade: "1", unidade: null, preco: "12,50", prazoDias: 3, observacao: null }]);
  assert.deepEqual(v, { I01: { preco: "12,50", prazoDias: "3", observacao: "" } });
});
caso("a pagina e noindex e no-referrer", () => {
  const t = ler("page.tsx");
  assert.match(t, /robots:\s*\{\s*index:\s*false,\s*follow:\s*false\s*\}/);
  assert.match(t, /referrer:\s*"no-referrer"/);
  assert.match(t, /force-dynamic/);
});
caso("o proxy lista os campos explicitamente e nao repassa o corpo inteiro", () => {
  const t = ler("responder/route.ts");
  assert.match(t, /const \{ codigo, preco, prazoDias, observacao \} = bruto/);
  assert.match(t, /\/cotacao\/publica\//);
  assert.doesNotMatch(t, /body:\s*JSON\.stringify\(corpo\)/);
  assert.match(t, /Cache-Control/);
});
caso("o componente usa PublicShell e nunca a navegacao admin", () => {
  const t = ler("cotacao-fornecedor.tsx");
  assert.match(t, /public-shell\/public-shell/);
  assert.doesNotMatch(t, /admin-shell|AdminShell|PA_NAV_ITEMS/);
  assert.doesNotMatch(t, /dangerouslySetInnerHTML/);
});

process.exit(falhas === 0 ? 0 : 1);
