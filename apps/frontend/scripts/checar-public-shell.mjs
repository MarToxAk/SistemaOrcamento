// Checagem executavel do PublicShell (Fase 58, D-04/D-09): regra de contraste D3 e checagens estaticas do componente.
// Requer Node >= 22.18 (type stripping de .ts). Uso: node apps/frontend/scripts/checar-public-shell.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const [maior, menor] = process.versions.node.split(".").map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) {
  console.log("SKIP: requer Node >= 22.18 (type stripping)");
  process.exit(0);
}

const c = await import(new URL("../src/components/public-shell/contraste.ts", import.meta.url).href);

function caso(nome, fn) {
  fn();
  console.log(`OK ${nome}`);
}

// normalizarHex
caso("normalizarHex minusculiza #RRGGBB", () => {
  assert.equal(c.normalizarHex("#0D6EFD"), "#0d6efd");
});
caso("normalizarHex expande #rgb", () => {
  assert.equal(c.normalizarHex("#0af"), "#00aaff");
});
caso("normalizarHex rejeita entradas invalidas", () => {
  assert.equal(c.normalizarHex("red"), null);
  assert.equal(c.normalizarHex(""), null);
  assert.equal(c.normalizarHex(undefined), null);
  assert.equal(c.normalizarHex("#12345"), null);
  assert.equal(c.normalizarHex("#12345g"), null);
  assert.equal(c.normalizarHex("#0d6efd; background:url(x)"), null);
});

// razaoDeContraste
caso("razaoDeContraste branco/preto e 21 e simetrica", () => {
  assert.equal(c.razaoDeContraste("#ffffff", "#000000").toFixed(2), "21.00");
  assert.equal(c.razaoDeContraste("#000000", "#ffffff").toFixed(2), "21.00");
});
caso("razaoDeContraste de cores iguais e 1", () => {
  assert.equal(c.razaoDeContraste("#336699", "#336699").toFixed(2), "1.00");
});

// corDoTextoSobre
caso("corDoTextoSobre #0d6efd (padrao) usa branco", () => {
  assert.equal(c.corDoTextoSobre("#0d6efd"), "#ffffff");
});
caso("corDoTextoSobre teal #0e6d73 usa branco", () => {
  assert.equal(c.corDoTextoSobre("#0e6d73"), "#ffffff");
});
caso("corDoTextoSobre amarelo claro #fae32a usa tinta", () => {
  assert.equal(c.corDoTextoSobre("#fae32a"), "#1b2431");
});
caso("corDoTextoSobre #fd7e14 respeita a tinta informada", () => {
  assert.equal(c.corDoTextoSobre("#fd7e14", "#222222"), "#222222");
});
caso("corDoTextoSobre invalida cai no resultado do padrao", () => {
  assert.equal(c.corDoTextoSobre("nao-e-cor"), c.corDoTextoSobre("#0d6efd"));
  assert.equal(c.corDoTextoSobre(undefined), c.corDoTextoSobre("#0d6efd"));
});

// corDoFoco
caso("corDoFoco #0d6efd mantem a cor (>= 3:1 sobre o creme)", () => {
  assert.equal(c.corDoFoco("#0d6efd"), "#0d6efd");
});
caso("corDoFoco amarelo claro cai na tinta", () => {
  assert.equal(c.corDoFoco("#fae32a"), "#1b2431");
});
caso("corDoFoco invalida devolve o resultado do padrao", () => {
  assert.equal(c.corDoFoco("lixo"), c.corDoFoco("#0d6efd"));
  assert.equal(c.corDoFoco(undefined), c.corDoFoco("#0d6efd"));
});

// Checagens estaticas no fonte do componente (server-compativel, sem admin, regra D3 aplicada pelos helpers).
const fonte = readFileSync(new URL("../src/components/public-shell/public-shell.tsx", import.meta.url), "utf8");

function estatico(nome, ok) {
  if (!ok) {
    console.log(`FALHA ${nome}`);
    process.exitCode = 1;
    return;
  }
  console.log(`OK ${nome}`);
}

estatico("public-shell.tsx sem diretiva de cliente", !/["']use client["']/.test(fonte));
estatico("public-shell.tsx sem chamada de hook use[A-Z]", !/\buse[A-Z]\w*\s*\(/.test(fonte));
estatico("public-shell.tsx sem useEmpresa", !fonte.includes("useEmpresa"));
estatico("public-shell.tsx sem referencia ao admin-shell", !fonte.includes("admin-shell"));
estatico("public-shell.tsx sem PA_NAV_ITEMS", !fonte.includes("PA_NAV_ITEMS"));
estatico("public-shell.tsx nao carrega Bootstrap", !/bootstrap(\.bundle)?\.min\.(css|js)/.test(fonte));
estatico("public-shell.tsx contem pa-public-btn", fonte.includes("pa-public-btn"));
estatico("public-shell.tsx contem pa-public-card", fonte.includes("pa-public-card"));
estatico("public-shell.tsx usa corDoTextoSobre", fonte.includes("corDoTextoSobre"));
estatico("public-shell.tsx usa corDoFoco", fonte.includes("corDoFoco"));
estatico("public-shell.tsx exporta PublicContato", /export function PublicContato/.test(fonte));
estatico("public-shell.tsx sanitiza o whatsapp para digitos", fonte.includes('replace(/\\D/g, "")'));
estatico("public-shell.tsx nao define regra de body", !/(^|\s)body\s*\{/.test(fonte));
