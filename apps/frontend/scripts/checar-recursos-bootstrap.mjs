// Checagem estatica do carregamento do Bootstrap (SRI) e das classes legadas (Fase 58, plano 58-01).
// Le apenas arquivos sob apps/frontend/src; nunca abre rede nem roda o next.
// Requer Node >= 22.18 (mesmo guard dos demais scripts).
//
// Uso:
//   node apps/frontend/scripts/checar-recursos-bootstrap.mjs
//   node apps/frontend/scripts/checar-recursos-bootstrap.mjs --arquivo=app/cupons/page.tsx
//   node apps/frontend/scripts/checar-recursos-bootstrap.mjs --arquivo=app/status/page.tsx --legado=app/status/page.tsx [--permitir-style]
//   node apps/frontend/scripts/checar-recursos-bootstrap.mjs --autoteste
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [maior, menor] = process.versions.node.split(".").map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) {
  console.log("SKIP: requer Node >= 22.18 (type stripping)");
  process.exit(0);
}

const RAIZ_SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src");

// Hashes sha384 fixados (copiados do carregador canonico recursos-bootstrap.tsx).
const SRI_BUNDLE_JS = "sha384-C6RzsynM9kWDrMNeT87bh95OGNyZPhcTNXj1NW7RuBCsyN/o0jlpcV8Qyq46cDfL";
const SRI_BOOTSTRAP_CSS = "sha384-T3c6CoIi6uLrA9TneNEoa7RxnatzjcDSCmG1MXxSR1GAsXEV/Dwwykc2MPK8M2HN";
const SRI_ICONS_CSS = "sha384-4LISF5TTJX/fLmGSxO53rV4miRxdg84mZsxmO8Rx5jGtp/LbrixFETvWa5a6sESd";
const SRI_FIXADOS = [SRI_BUNDLE_JS, SRI_BOOTSTRAP_CSS, SRI_ICONS_CSS];

const CANDIDATOS_CANONICOS = [
  "components/recursos-bootstrap.tsx",
  "app/contas-receber/_shared/recursos-bootstrap.tsx",
];

const GATILHO = "cdn.jsdelivr.net/npm/bootstrap";

// ---------------------------------------------------------------------------
// Regras puras (reutilizadas no --autoteste)
// ---------------------------------------------------------------------------

/** Devolve o texto de cada tag JSX que carrega a URL do CDN do Bootstrap. */
export function tagsComCdn(fonte) {
  const tags = [];
  let desde = 0;
  for (;;) {
    const i = fonte.indexOf(GATILHO, desde);
    if (i === -1) break;
    const ini = fonte.lastIndexOf("<", i);
    let fim = fonte.indexOf(">", i);
    // "=>" nao fecha tag, mas dentro de atributos de recurso nao ocorre; segue o primeiro ">".
    if (fim === -1) fim = fonte.length - 1;
    tags.push(fonte.slice(ini === -1 ? i : ini, fim + 1));
    desde = fim + 1;
  }
  return tags;
}

/** Motivos de violacao do carregador cru/sem SRI em um arquivo nao canonico. */
export function violacoesCarregador(fonte) {
  if (!fonte.includes(GATILHO)) return [];
  const motivos = [];
  for (const tag of tagsComCdn(fonte)) {
    const url = (tag.match(/cdn\.jsdelivr\.net\/npm\/[^"'\s>]+/) || [tag.slice(0, 60)])[0];
    let integ = tag.match(/integrity="(sha384-[^"]+)"/);
    if (!integ) {
      // integrity={CONSTANTE}: resolve a const declarada no mesmo arquivo (ex.: pesquisa/[token]/page.tsx).
      const ref = tag.match(/integrity=\{\s*([A-Za-z_$][\w$]*)\s*\}/);
      if (ref) integ = fonte.match(new RegExp(`const\\s+${ref[1]}\\s*=\\s*["'](sha384-[^"']+)["']`));
    }
    if (!integ) {
      motivos.push(`tag sem integrity sha384 (${url})`);
    } else if (!SRI_FIXADOS.includes(integ[1])) {
      motivos.push(`integrity fora das constantes fixadas (${url})`);
    }
    if (!/crossOrigin="anonymous"/.test(tag)) {
      motivos.push(`tag sem crossOrigin="anonymous" (${url})`);
    }
  }
  if (/from\s+["']next\/script["']/.test(fonte)) motivos.push('importa "next/script"');
  if (fonte.includes("bootstrap-icons.js")) motivos.push("menciona bootstrap-icons.js (404 no CDN)");
  return motivos;
}

const RE_CLASSE_LEGADA =
  /(className=("[^"]*|\{`[^`]*)|\.)orcamento-(app|header|section|card|lista|tabela|status|main|logo|title|subtitle|alert|btn|form|field|label|input|modal)/;
const TEXTOS_LEGADOS = ["container my-5", "btn-accent", "btn-ghost", "btn-add-orcamento", "btn-approve"];

/** Motivos de violacao por classe/estilo legado (so com --legado). */
export function violacoesLegado(fonte, { permitirStyle = false } = {}) {
  const motivos = [];
  const m = fonte.match(RE_CLASSE_LEGADA);
  if (m) motivos.push(`classe legada "${m[0].slice(-30)}"`);
  for (const t of TEXTOS_LEGADOS) {
    // Limite de token: "pa-btn-accent" (classe padrao) nao e o legado "btn-accent".
    const re = new RegExp(`(?<![\\w-])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`);
    if (re.test(fonte)) motivos.push(`texto legado "${t}"`);
  }
  if (!permitirStyle && /<style[\s>]/.test(fonte)) motivos.push("elemento <style>");
  return motivos;
}

// ---------------------------------------------------------------------------
// Autoteste
// ---------------------------------------------------------------------------

function autoteste() {
  const ok = (nome) => console.log(`OK ${nome}`);

  const cru = `<Script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/dist/js/bootstrap.bundle.min.js" strategy="beforeInteractive" />`;
  assert.ok(violacoesCarregador(cru).length > 0, "carregador cru deve violar");
  ok("carregador cru sem integrity e violacao");

  const bom = `<link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/dist/css/bootstrap.min.css" rel="stylesheet" integrity="${SRI_BOOTSTRAP_CSS}" crossOrigin="anonymous" />`;
  assert.deepEqual(violacoesCarregador(bom), []);
  ok("tag com integrity fixado e crossOrigin passa");

  const iconesJs = `<Script src="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.1/font/bootstrap-icons.js" />`;
  assert.ok(violacoesCarregador(iconesJs).some((m) => m.includes("bootstrap-icons.js")));
  assert.ok(violacoesCarregador(`${bom}\n// bootstrap-icons.js`).length > 0);
  const viaConst = `const SRI_X = "${SRI_ICONS_CSS}";\n<link href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.1/font/bootstrap-icons.css" integrity={SRI_X} crossOrigin="anonymous" />`;
  assert.deepEqual(violacoesCarregador(viaConst), []);
  ok("bootstrap-icons.js e violacao; integrity via const fixada passa");

  assert.deepEqual(violacoesLegado(`const k = "orcamento-nao-encontrado";`), []);
  assert.ok(violacoesLegado(`<div className="orcamento-header p-3">`).length > 0);
  assert.ok(violacoesLegado(`.orcamento-card { }`).length > 0);
  ok("chave orcamento-nao-encontrado nao e classe legada; className orcamento-header e");

  assert.deepEqual(violacoesLegado(`<a className="pa-btn-accent">x</a>`), []);
  assert.ok(violacoesLegado(`<a className="btn btn-accent">x</a>`).length > 0);
  assert.ok(violacoesLegado(`<div className="container my-5">`).length > 0);
  ok("pa-btn-accent nao e o legado btn-accent; btn-accent e container my-5 sim");

  assert.ok(violacoesLegado(`<style>x</style>`).length > 0);
  assert.deepEqual(violacoesLegado(`<style>x</style>`, { permitirStyle: true }), []);
  ok("<style> proibido salvo --permitir-style");

  console.log("autoteste concluido");
}

// ---------------------------------------------------------------------------
// Execucao
// ---------------------------------------------------------------------------

function listarFontes(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) listarFontes(p, acc);
    else if (/\.(ts|tsx)$/.test(e.name)) acc.push(p);
  }
  return acc;
}

const rel = (abs) => path.relative(RAIZ_SRC, abs).split(path.sep).join("/");

function principal() {
  const args = process.argv.slice(2);
  if (args.includes("--autoteste")) {
    autoteste();
    return 0;
  }
  const valor = (nome) => args.filter((a) => a.startsWith(`--${nome}=`)).map((a) => a.slice(nome.length + 3));
  const [arquivoFiltro] = valor("arquivo");
  const legados = valor("legado");
  const permitirStyle = args.includes("--permitir-style");

  // Carregador canonico: o que contem a URL do CDN.
  const canonico = CANDIDATOS_CANONICOS.find((c) => {
    const abs = path.join(RAIZ_SRC, c);
    return fs.existsSync(abs) && fs.readFileSync(abs, "utf8").includes("cdn.jsdelivr.net");
  });
  let falhas = 0;
  if (!canonico) {
    console.log("FALHA carregador canonico: nenhum recursos-bootstrap.tsx com cdn.jsdelivr.net");
    falhas++;
  } else {
    const txt = fs.readFileSync(path.join(RAIZ_SRC, canonico), "utf8");
    const faltando = SRI_FIXADOS.filter((c) => !txt.includes(c));
    if (faltando.length) {
      console.log(`FALHA ${canonico}: constantes SRI ausentes (${faltando.length})`);
      falhas++;
    } else {
      console.log(`OK carregador canonico ${canonico} contem as 3 constantes SRI`);
    }
  }

  if (arquivoFiltro && !fs.existsSync(path.join(RAIZ_SRC, arquivoFiltro))) {
    console.log(`FALHA ${arquivoFiltro}: arquivo inexistente`);
    return 1;
  }

  const alvos = listarFontes(RAIZ_SRC).filter((abs) => {
    const r = rel(abs);
    if (CANDIDATOS_CANONICOS.includes(r)) return false;
    if (arquivoFiltro) return r === arquivoFiltro;
    return true;
  });

  let comCdn = 0;
  for (const abs of alvos) {
    const r = rel(abs);
    const fonte = fs.readFileSync(abs, "utf8");
    if (!fonte.includes(GATILHO)) continue;
    comCdn++;
    const motivos = violacoesCarregador(fonte);
    if (motivos.length) {
      console.log(`FALHA ${r}: ${[...new Set(motivos)].join("; ")}`);
      falhas++;
    }
  }
  if (!arquivoFiltro) console.log(`OK varredura: ${comCdn} arquivos nao canonicos com URL do CDN Bootstrap`);

  for (const l of legados) {
    const abs = path.join(RAIZ_SRC, l);
    if (!fs.existsSync(abs)) {
      console.log(`FALHA ${l}: arquivo inexistente (--legado)`);
      falhas++;
      continue;
    }
    const motivos = violacoesLegado(fs.readFileSync(abs, "utf8"), { permitirStyle });
    if (motivos.length) {
      console.log(`FALHA ${l}: ${motivos.join("; ")}`);
      falhas++;
    } else {
      console.log(`OK ${l} sem classe legada`);
    }
  }

  if (arquivoFiltro && falhas === 0 && comCdn === 0) console.log(`OK ${arquivoFiltro} sem carregador cru`);
  return falhas > 0 ? 1 : 0;
}

process.exit(principal());
