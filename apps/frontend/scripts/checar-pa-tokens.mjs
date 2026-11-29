// Checagem executavel do bloco <style> compartilhado do AdminShell (Fase 58, plano 58-08, T-58-21).
// Le o template literal do <style> em src/components/admin-shell/admin-shell.tsx e confere:
//   tokens   tokens WCAG (--pa-text-muted, --pa-success-text, --pa-danger-text), uso dos tokens -text,
//            valores de espacamento aposentados, escala tipografica (12, 14, 16, 20 px) e pesos (400, 600)
//   classes  inventario de classes pa-* (existentes e novas) e a regra "sem overflow-x hidden"
//   sidebar  sidebar recolhida por CSS em 576 px e 992 px, sem tocar a regra base (fixa, 250 px)
// Uso (raiz do repositorio): node apps/frontend/scripts/checar-pa-tokens.mjs [--grupo=tokens|classes|sidebar|todos]
// Imprime linhas OK/FALHA e sai com 1 se houver alguma FALHA.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

const ARQUIVO = new URL("../src/components/admin-shell/admin-shell.tsx", import.meta.url);

const { values: opcoes } = parseArgs({
  options: { grupo: { type: "string", default: "todos" } },
  strict: true,
});
if (!["tokens", "classes", "sidebar", "todos"].includes(opcoes.grupo)) {
  console.error("FALHA: --grupo deve ser tokens, classes, sidebar ou todos");
  process.exit(1);
}

let falhas = 0;
function conferir(ok, texto) {
  if (ok) {
    console.log(`OK ${texto}`);
  } else {
    falhas += 1;
    console.log(`FALHA ${texto}`);
  }
}

const fonte = readFileSync(ARQUIVO, "utf8");
const inicio = fonte.indexOf("<style>{`");
const fim = fonte.indexOf("`}</style>", inicio);
if (inicio < 0 || fim < 0) {
  console.log("FALHA nao achei o template literal do <style> em admin-shell.tsx");
  process.exit(1);
}
const css = fonte.slice(inicio + "<style>{`".length, fim).replace(/\/\*[\s\S]*?\*\//g, "");

/** Parser minimo: devolve regras { ctx, seletores, decls: Map, ordem } e keyframes. */
function analisar(texto, ctx = null, saida = { regras: [], keyframes: [], blocos: [] }) {
  let i = 0;
  while (i < texto.length) {
    const abre = texto.indexOf("{", i);
    if (abre < 0) break;
    const preludio = texto.slice(i, abre).trim();
    let nivel = 1;
    let j = abre + 1;
    while (j < texto.length && nivel > 0) {
      if (texto[j] === "{") nivel += 1;
      else if (texto[j] === "}") nivel -= 1;
      j += 1;
    }
    const corpo = texto.slice(abre + 1, j - 1);
    if (preludio.startsWith("@media")) {
      saida.blocos.push({ ctx: preludio.replace(/\s+/g, " "), ordem: saida.regras.length });
      analisar(corpo, preludio.replace(/\s+/g, " "), saida);
    } else if (preludio.startsWith("@keyframes")) {
      saida.keyframes.push(preludio.replace("@keyframes", "").trim());
    } else if (preludio.startsWith("@")) {
      // outro at-rule: ignorado
    } else {
      const decls = new Map();
      for (const par of corpo.split(";")) {
        const dois = par.indexOf(":");
        if (dois < 0) continue;
        decls.set(par.slice(0, dois).trim(), par.slice(dois + 1).trim());
      }
      saida.regras.push({
        ctx,
        seletores: preludio.split(",").map((s) => s.trim().replace(/\s+/g, " ")),
        decls,
        ordem: saida.regras.length,
      });
    }
    i = j;
  }
  return saida;
}

const modelo = analisar(css);

/** Soma as declaracoes de todas as regras que listam exatamente o seletor, no contexto (media) dado. */
function declsDe(seletor, ctx = null) {
  const total = new Map();
  for (const r of modelo.regras) {
    if (r.ctx === ctx && r.seletores.includes(seletor)) {
      for (const [k, v] of r.decls) total.set(k, v);
    }
  }
  return total;
}

function ctxContem(trecho) {
  return modelo.blocos.map((b) => b.ctx).find((c) => c.includes(trecho)) ?? null;
}

// ---------------------------------------------------------------- tokens
function grupoTokens() {
  const raiz = declsDe(":root");
  conferir(raiz.get("--pa-text-muted") === "#5f6d82", "token --pa-text-muted: #5f6d82");
  conferir(raiz.get("--pa-success-text") === "#0f7a43", "token --pa-success-text: #0f7a43");
  conferir(raiz.get("--pa-danger-text") === "#c2282d", "token --pa-danger-text: #c2282d");
  conferir(raiz.get("--pa-success") === "#1eb564", "token --pa-success inalterado (barras e bordas)");
  conferir(raiz.get("--pa-danger") === "#e5484d", "token --pa-danger inalterado (barras e bordas)");

  const usosTexto = [
    [".pa-pill-success", "--pa-success-text"],
    [".pa-pill-danger", "--pa-danger-text"],
    [".pa-empty-erro", "--pa-danger-text"],
    [".pa-stat-value-danger", "--pa-danger-text"],
    [".pa-stat-value-success", "--pa-success-text"],
  ];
  for (const [seletor, token] of usosTexto) {
    conferir(declsDe(seletor).get("color") === `var(${token})`, `${seletor} usa color: var(${token})`);
  }

  const aposentados = ["0.4rem", "0.55rem", "0.65rem", "0.7rem", "0.85rem", "0.9rem", "1.1rem", "12px"];
  const propsEspaco = /^(padding|margin|gap|row-gap|column-gap)(-[a-z]+)?$/;
  const achados = [];
  const tamanhosFora = [];
  const pesosFora = [];
  const tamanhosOk = new Set(["0.75rem", "0.875rem", "1rem", "1.25rem"]);
  for (const r of modelo.regras) {
    for (const [prop, valor] of r.decls) {
      if (propsEspaco.test(prop)) {
        for (const parte of valor.split(/\s+/)) {
          if (aposentados.includes(parte)) achados.push(`${r.seletores[0]} { ${prop}: ${valor} }`);
        }
      }
      if (prop === "font-size" && !tamanhosOk.has(valor)) tamanhosFora.push(`${r.seletores[0]} { font-size: ${valor} }`);
      if (prop === "font-weight" && valor !== "400" && valor !== "600") {
        pesosFora.push(`${r.seletores[0]} { font-weight: ${valor} }`);
      }
    }
  }
  conferir(achados.length === 0, `nenhum valor de espacamento aposentado${achados.length ? `: ${achados.join("; ")}` : ""}`);
  conferir(
    tamanhosFora.length === 0,
    `font-size so em 0.75rem, 0.875rem, 1rem, 1.25rem${tamanhosFora.length ? `: ${tamanhosFora.join("; ")}` : ""}`,
  );
  conferir(pesosFora.length === 0, `font-weight so 400 e 600${pesosFora.length ? `: ${pesosFora.join("; ")}` : ""}`);

  for (const seletor of [".pa-topbar-title", ".pa-stat-value"]) {
    const d = declsDe(seletor);
    conferir(
      d.get("font-size") === "1.25rem" && d.get("font-weight") === "600",
      `${seletor} declara font-size 1.25rem e font-weight 600`,
    );
  }
}

// ---------------------------------------------------------------- classes
const CLASSES_EXISTENTES = [
  "pa-shell", "pa-sidebar", "pa-sidebar-aberta", "pa-main", "pa-content", "pa-backdrop",
  "pa-brand", "pa-brand-logo", "pa-brand-fallback", "pa-brand-nome",
  "pa-nav-label", "pa-nav", "pa-nav-item", "pa-nav-item-active", "pa-subnav", "pa-subnav-item", "pa-subnav-item-active",
  "pa-topbar", "pa-hamburger", "pa-topbar-titles", "pa-topbar-title", "pa-topbar-subtitle", "pa-topbar-actions",
  "pa-card", "pa-card-header", "pa-card-header-count", "pa-card-body", "pa-card-body-scroll", "pa-card-body-flush",
  "pa-btn-accent", "pa-link-btn", "pa-icon-btn", "pa-icon-muted", "pa-th-sort", "pa-seg", "pa-seg-btn", "pa-seg-btn-active",
  "pa-empty", "pa-empty-erro",
  "pa-table", "pa-td-cliente", "pa-row-critico", "pa-id-badge",
  "pa-pill", "pa-pill-success", "pa-pill-warning", "pa-pill-secondary", "pa-pill-danger",
  "pa-stat-grid", "pa-stat", "pa-stat-icon", "pa-stat-body", "pa-stat-label", "pa-stat-value",
  "pa-stat-value-accent", "pa-stat-value-danger", "pa-stat-value-success", "pa-stat-value-text",
  "pa-aging-grid", "pa-aging-card", "pa-aging-1", "pa-aging-2", "pa-aging-3", "pa-aging-4", "pa-vencer-grid", "pa-vencer-card",
  "pa-progress", "pa-progress-bar", "pa-progress-bar-success", "pa-progress-bar-warning", "pa-progress-bar-danger",
  "pa-actionbar",
];
const CLASSES_NOVAS = [
  "pa-pill-info", "pa-empty-sucesso", "pa-table-scroll", "pa-spinner", "pa-row-pago", "pa-empresa-resumo", "pa-focus",
  "pa-modal-backdrop", "pa-modal", "pa-modal-header", "pa-modal-body", "pa-modal-body-iframe", "pa-modal-footer", "pa-modal-actions",
  "pa-kanban", "pa-kanban-col",
  "pa-kanban-col-aprovado", "pa-kanban-col-em_producao", "pa-kanban-col-pronto_para_entrega",
  "pa-kanban-col-entregue", "pa-kanban-col-cancelado",
  "pa-kanban-col-title", "pa-kanban-col-count", "pa-kanban-col-body", "pa-kanban-col-vazia",
  "pa-kanban-card", "pa-kanban-card-header", "pa-kanban-card-numero", "pa-kanban-card-cliente", "pa-kanban-card-meta",
  "pa-kanban-card-total", "pa-kanban-card-acoes", "pa-kanban-card-destaque",
];

function grupoClasses() {
  const definidas = new Set();
  for (const r of modelo.regras) {
    for (const s of r.seletores) {
      for (const m of s.matchAll(/\.(pa-[a-z0-9_-]+)/g)) definidas.add(m[1]);
    }
  }
  const faltando = [...CLASSES_EXISTENTES, ...CLASSES_NOVAS].filter((c) => !definidas.has(c));
  conferir(faltando.length === 0, `inventario de classes pa-* completo${faltando.length ? `; faltando: ${faltando.join(", ")}` : ` (${CLASSES_EXISTENTES.length} existentes + ${CLASSES_NOVAS.length} novas)`}`);
  conferir(modelo.keyframes.includes("pa-destaque-pulse"), "@keyframes pa-destaque-pulse definido");
  conferir(!/overflow-x:\s*hidden/.test(css), "sem overflow-x: hidden no bloco (regra 10 do UI-SPEC)");
  conferir(declsDe(".pa-main").get("min-width") === "0", ".pa-main declara min-width: 0");
  conferir(declsDe(".pa-table").get("min-width") === "520px", ".pa-table declara min-width: 520px");
  conferir(declsDe(".pa-table-scroll").get("overflow-x") === "auto", ".pa-table-scroll declara overflow-x: auto");
  const btn = declsDe(".pa-btn-accent");
  conferir(
    btn.get("display") === "inline-flex" && btn.get("text-decoration") === "none",
    "a.pa-btn-accent igual ao botao (inline-flex, sem sublinhado)",
  );
  conferir(/\.btn-primary/.test(css) && /\.btn-outline-primary/.test(css) && /\.text-primary/.test(css), "override Bootstrap btn-primary, btn-outline-primary e text-primary");
  conferir((css.match(/color-mix\(/g) ?? []).length >= 2, "override de hover/active usa color-mix (pelo menos 2)");
}

// ---------------------------------------------------------------- sidebar
function grupoSidebar() {
  const base = declsDe(".pa-sidebar");
  conferir(base.get("position") === "fixed" && base.get("width") === "250px", "regra base .pa-sidebar: position fixed e width 250px");

  const m992 = ctxContem("max-width: 992px");
  const m576 = ctxContem("max-width: 576px");
  conferir(Boolean(m992), "bloco @media (max-width: 992px) existe");
  conferir(Boolean(m576), "bloco @media (max-width: 576px) existe");
  if (!m992 || !m576) return;

  // O bloco de 992 px que recolhe a sidebar (ha dois blocos de 992 px; declsDe junta os dois).
  const r992 = declsDe(".pa-sidebar", m992);
  const a992 = declsDe(".pa-sidebar.pa-sidebar-aberta", m992);
  conferir(r992.get("transform") === "translateX(-100%)", "992 px: .pa-sidebar recolhe com translateX(-100%)");
  conferir(a992.get("transform") === "translateX(0)", "992 px: .pa-sidebar.pa-sidebar-aberta abre com translateX(0)");

  const r576 = declsDe(".pa-sidebar", m576);
  const a576 = declsDe(".pa-sidebar.pa-sidebar-aberta", m576);
  conferir(
    r576.get("transform") === "translateX(-100%)" && r576.get("visibility") === "hidden",
    "576 px: .pa-sidebar recolhida (translateX(-100%) e visibility hidden)",
  );
  conferir(
    a576.get("transform") === "translateX(0)" && a576.get("visibility") === "visible",
    "576 px: .pa-sidebar.pa-sidebar-aberta visivel (translateX(0) e visibility visible)",
  );
  conferir((r576.get("width") ?? "") === "min(250px, 85vw)", "576 px: .pa-sidebar width min(250px, 85vw)");

  const reduzido = modelo.regras.find((r) => r.ctx?.includes("prefers-reduced-motion") && r.seletores.includes(".pa-sidebar"));
  const ultima576 = Math.max(...modelo.regras.filter((r) => r.ctx === m576).map((r) => r.ordem));
  conferir(
    Boolean(reduzido) && reduzido.decls.get("transition") === "none" && reduzido.ordem > ultima576,
    "prefers-reduced-motion desliga a transicao da sidebar e vem depois do bloco de 576 px",
  );
}

if (opcoes.grupo === "tokens" || opcoes.grupo === "todos") grupoTokens();
if (opcoes.grupo === "classes" || opcoes.grupo === "todos") grupoClasses();
if (opcoes.grupo === "sidebar" || opcoes.grupo === "todos") grupoSidebar();

process.exit(falhas === 0 ? 0 : 1);
