// Checagem executavel do globals.css (Fase 58, D-08 + drift fix 4).
// Prova: (a) grupos legados removidos, (b) grupos mantidos presentes, (c) regra do body padrao,
// (d) nenhum arquivo de apps/frontend/src (exceto globals.css) ainda referencia as classes removidas.
// Uso: node apps/frontend/scripts/checar-globals-css.mjs
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(fileURLToPath(new URL("../", import.meta.url)));
const srcDir = join(raiz, "src");
const cssPath = join(srcDir, "app", "globals.css");
const css = readFileSync(cssPath, "utf8");

let falhas = 0;
function ok(msg) {
  console.log(`OK ${msg}`);
}
function falha(msg) {
  falhas += 1;
  console.log(`FALHA ${msg}`);
}

// Nomes de classe removidos (sem o ponto). Os prefixos orcamento-* sao checados por prefixo no CSS.
const REMOVIDAS = [
  "orcamento-lista", "orcamento-tabela", "orcamento-status",
  "orcamento-status-pendente", "orcamento-status-aprovado", "orcamento-status-em_producao",
  "orcamento-status-emproducao", "orcamento-status-pronto_para_entrega",
  "orcamento-status-prontoparaentrega", "orcamento-status-entregue", "orcamento-status-cancelado",
  "orcamento-app", "orcamento-header", "orcamento-logo", "orcamento-title", "orcamento-subtitle",
  "orcamento-main", "orcamento-card", "orcamento-form", "orcamento-field", "orcamento-label",
  "orcamento-input", "orcamento-btn", "orcamento-modal-bg", "orcamento-modal",
  "orcamento-modal-header", "orcamento-modal-close", "orcamento-modal-body", "orcamento-assina",
  "orcamento-fazantes", "orcamento-modal-footer", "orcamento-btn-modal", "orcamento-alert",
  "orcamento-alert-sucesso", "orcamento-alert-info",
  "theme-light", "theme-dark", "shell", "hero", "btn-accent",
];
const MANTIDAS = ["btn-sm", "btn", "btn-primary", "btn-secondary", "card", "label", "value", "list", "actions", "grid", "page"];

// Remove comentarios para nao dar falso positivo (ex.: o comentario "Lista de orcamentos").
const cssSemComentarios = css.replace(/\/\*[\s\S]*?\*\//g, "");

function temSeletor(nome) {
  const re = new RegExp(`\\.${nome.replace(/[-_]/g, (c) => `\\${c}`)}(?![\\w-])`);
  return re.test(cssSemComentarios);
}

// (a) removidos
if (/\.orcamento-/.test(cssSemComentarios)) falha("globals.css ainda tem seletor .orcamento-*");
else ok("globals.css sem seletores .orcamento-*");
for (const nome of REMOVIDAS) {
  if (temSeletor(nome)) falha(`seletor legado ainda presente: .${nome}`);
}
if (!REMOVIDAS.some((n) => temSeletor(n))) ok("grupos legados (theme-*, shell, hero, btn-accent) removidos");

// (b) mantidos
for (const nome of MANTIDAS) {
  if (!temSeletor(nome)) falha(`seletor mantido foi removido: .${nome}`);
}
if (MANTIDAS.every((n) => temSeletor(n))) ok("grupos mantidos presentes (btn-sm, btn, btn-primary, btn-secondary, card, label, value, list, actions, grid, page)");

// (c) regra do body e tokens
const bodyMatch = cssSemComentarios.match(/(^|\n)\s*body\s*\{([^}]*)\}/);
const corpoBody = bodyMatch ? bodyMatch[2] : "";
if (!bodyMatch) falha("regra body nao encontrada");
if (/Trebuchet/i.test(cssSemComentarios)) falha("ainda ha Trebuchet no globals.css");
else ok("sem Trebuchet");
if (/radial-gradient/.test(cssSemComentarios)) falha("ainda ha radial-gradient no globals.css");
else ok("sem radial-gradient");
if (!/font-family:\s*var\(--font-ui\)/.test(corpoBody)) falha("body sem font-family: var(--font-ui)");
else ok("body usa var(--font-ui)");
if (!/background:\s*var\(--bg\)/.test(corpoBody)) falha("body sem background: var(--bg)");
else ok("body usa var(--bg)");
const rootMatch = cssSemComentarios.match(/:root\s*\{([^}]*)\}/);
const corpoRoot = rootMatch ? rootMatch[1] : "";
const stack = /--font-ui:\s*([^;]+);/.exec(corpoRoot);
const esperado = ['Inter', '"Segoe UI"', "system-ui", "-apple-system", "Roboto", "Arial", "sans-serif"];
if (!stack) falha("--font-ui nao declarado em :root");
else {
  const itens = stack[1].split(",").map((s) => s.trim());
  if (JSON.stringify(itens) === JSON.stringify(esperado)) ok("--font-ui com a stack padrao");
  else falha(`--font-ui com stack inesperada: ${stack[1].trim()}`);
}
if (!/--bg:\s*#f9f7ed\s*;/i.test(corpoRoot)) falha("--bg diferente de #f9f7ed em :root");
else ok("--bg #f9f7ed");

// (d) prova de nao-uso nos fontes
function listar(dir, acc = []) {
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome);
    const st = statSync(p);
    if (st.isDirectory()) listar(p, acc);
    else if (/\.(ts|tsx|mjs)$/.test(nome)) acc.push(p);
  }
  return acc;
}
const arquivos = listar(srcDir).filter((p) => resolve(p) !== resolve(cssPath));
const escapar = (s) => s.replace(/[-_]/g, (c) => `\\${c}`);
// Token de classe: nao precedido/seguido por [\w-] (assim pa-btn-accent e pesquisa-btn-accent nao casam btn-accent).
const tokens = REMOVIDAS.map((n) => ({ n, re: new RegExp(`(?<![\\w-])${escapar(n)}(?![\\w-])`) }));
const contextoClasse = /className|classList|class=|clsx\(|cn\(|\bclasses?\b/;
const seletorEmEstilo = (n) => new RegExp(`(?<![\\w-])\\.${escapar(n)}(?![\\w-])`);
let usos = 0;
for (const arq of arquivos) {
  const linhas = readFileSync(arq, "utf8").split("\n");
  linhas.forEach((linha, i) => {
    for (const { n, re } of tokens) {
      const emClasse = contextoClasse.test(linha) && re.test(linha);
      const emSeletor = seletorEmEstilo(n).test(linha);
      if (emClasse || emSeletor) {
        usos += 1;
        falha(`${relative(raiz, arq)}:${i + 1} referencia a classe removida "${n}"`);
      }
    }
  });
}
if (usos === 0) ok(`nenhum de ${arquivos.length} arquivos em src referencia as classes removidas`);

if (falhas > 0) {
  console.log(`\n${falhas} falha(s)`);
  process.exit(1);
}
console.log("\nTodas as checagens do globals.css passaram");
