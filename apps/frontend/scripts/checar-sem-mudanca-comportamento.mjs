// Impressao digital de comportamento por arquivo (Fase 58, D-10 e D-14): prova "sem mudanca de
// comportamento" numa migracao puramente visual. A base e gravada UMA vez a partir do commit base
// e cada plano de pagina compara o seu arquivo com ela. Uma mudanca intencional (ex.: D-21) e
// registrada com --aceitar --motivo="..." e fica auditavel no git (campo "aceitos").
// Le apenas apps/frontend/src; nunca abre rede nem roda o next (git so para `rev-parse HEAD`).
// Requer Node >= 22.18 (mesmo guard dos demais scripts).
//
// Uso:
//   node apps/frontend/scripts/checar-sem-mudanca-comportamento.mjs --gravar
//   node apps/frontend/scripts/checar-sem-mudanca-comportamento.mjs                       (compara os 11)
//   node apps/frontend/scripts/checar-sem-mudanca-comportamento.mjs --arquivo=app/status/page.tsx
//   node apps/frontend/scripts/checar-sem-mudanca-comportamento.mjs --arquivo=... --aceitar --motivo="..."
//   node apps/frontend/scripts/checar-sem-mudanca-comportamento.mjs --autoteste
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [maior, menor] = process.versions.node.split(".").map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) {
  console.log("SKIP: requer Node >= 22.18 (type stripping)");
  process.exit(0);
}

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_SRC = path.resolve(AQUI, "../src");
const DIR_BASELINE = path.resolve(
  AQUI,
  "../../../.planning/phases/58-padronizacao-visual-de-todas-as-paginas-do-frontend/58-baseline-comportamento",
);

const ARQUIVOS = [
  "app/page.tsx",
  "app/orcamento/page.tsx",
  "app/orcamento/novo/page.tsx",
  "app/orcamento/[id]/page.tsx",
  "app/status/page.tsx",
  "app/configuracoes/templates/templates-manager.tsx",
  "app/orcamento/[id]/approve/page.tsx",
  "app/orcamento/[id]/status/page.tsx",
  "app/pesquisa/[token]/page.tsx",
  "app/pesquisa/[token]/pesquisa-cliente.tsx",
  "components/password-gate.tsx",
];

/** "app/orcamento/[id]/page.tsx" -> "app__orcamento___id___page.tsx.json" */
export function slug(arquivo) {
  return arquivo.replaceAll("/", "__").replace(/[^A-Za-z0-9._-]/g, "_") + ".json";
}

const norm = (t) => t.replace(/\s+/g, " ").trim();
const ordenar = (arr) => [...arr].sort();

function contar(lista) {
  const m = {};
  for (const k of lista) m[k] = (m[k] ?? 0) + 1;
  return Object.fromEntries(Object.entries(m).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/** Texto entre o "(" na posicao `abre` e o ")" correspondente (ou ate o fim), truncado em `max`. */
function argumento(fonte, abre, max = 120) {
  let prof = 0;
  let i = abre;
  for (; i < fonte.length; i++) {
    const c = fonte[i];
    if (c === "(") prof++;
    else if (c === ")") {
      prof--;
      if (prof === 0) break;
    }
  }
  return norm(fonte.slice(abre + 1, i)).slice(0, max);
}

/** Literal logo apos `fetch(` / `new EventSource(`: template, "..." ou '...'; senao a expressao ate `,`. */
function literalInicial(fonte, aposParen) {
  let i = aposParen;
  while (/\s/.test(fonte[i] ?? "")) i++;
  const q = fonte[i];
  if (q === '"' || q === "'") {
    let j = i + 1;
    while (j < fonte.length && fonte[j] !== q) j += fonte[j] === "\\" ? 2 : 1;
    return norm(fonte.slice(i, j + 1));
  }
  if (q === "`") {
    let j = i + 1;
    let prof = 0;
    while (j < fonte.length) {
      const c = fonte[j];
      if (c === "\\") {
        j += 2;
        continue;
      }
      if (c === "$" && fonte[j + 1] === "{") {
        prof++;
        j += 2;
        continue;
      }
      if (c === "}" && prof > 0) prof--;
      else if (c === "`" && prof === 0) break;
      j++;
    }
    return norm(fonte.slice(i, j + 1));
  }
  const m = fonte.slice(i, i + 200).match(/^[^,)]*/);
  return norm(m ? m[0] : "");
}

function achados(fonte, re) {
  const out = [];
  for (const m of fonte.matchAll(re)) out.push(m);
  return out;
}

export function impressaoDigital(fonte) {
  const fetchs = achados(fonte, /\bfetch\(/g).map((m) => literalInicial(fonte, m.index + m[0].length));
  const eventSource = achados(fonte, /new\s+EventSource\(/g).map((m) => literalInicial(fonte, m.index + m[0].length));

  const navegacao = [];
  for (const m of achados(fonte, /\b(?:router\.push|router\.replace|window\.open|window\.location\.assign)\(/g)) {
    navegacao.push(`${m[0]}${argumento(fonte, m.index + m[0].length - 1)}`);
  }
  for (const m of achados(fonte, /window\.location\.href\s*=(?!=)([^;\n]*)/g)) {
    navegacao.push(`window.location.href =${norm(m[1]).slice(0, 120)}`);
  }

  const handlers = contar(achados(fonte, /\bon[A-Z]\w*=/g).map((m) => m[0]));

  const funcoes = [
    ...achados(fonte, /\bfunction\s+([A-Za-z_$][\w$]*)\s*\(/g).map((m) => m[1]),
    ...achados(
      fonte,
      /\bconst\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=\s*(?:async\s+)?(?:\((?:[^()]|\([^()]*\))*\)|[A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=>/g,
    ).map((m) => m[1]),
    ...achados(fonte, /\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*use(?:Callback|Memo)\s*\(/g).map((m) => m[1]),
  ];

  const hooks = contar(achados(fonte, /\b(use[A-Z]\w*)\s*(?:<[^()]*?>)?\s*\(/g).map((m) => m[1]));

  const estado = achados(
    fonte,
    /\bconst\s*\[\s*([A-Za-z_$][\w$]*)\s*,\s*[A-Za-z_$][\w$]*\s*\]\s*=\s*useState\b/g,
  ).map((m) => m[1]);

  return {
    fetch: ordenar(fetchs),
    eventSource: ordenar(eventSource),
    navegacao: ordenar(navegacao),
    handlers,
    funcoes: ordenar(funcoes),
    hooks,
    estado: ordenar(estado),
  };
}

/** Linhas "+ bucket: valor" / "- bucket: valor" (+ = so no atual, - = so na base). */
export function diferencas(base, atual) {
  const linhas = [];
  for (const bucket of Object.keys({ ...base, ...atual })) {
    const b = base[bucket] ?? (Array.isArray(atual[bucket]) ? [] : {});
    const a = atual[bucket] ?? (Array.isArray(base[bucket]) ? [] : {});
    if (Array.isArray(a) || Array.isArray(b)) {
      const cb = contar(b);
      const ca = contar(a);
      for (const k of new Set([...Object.keys(cb), ...Object.keys(ca)])) {
        const n = (ca[k] ?? 0) - (cb[k] ?? 0);
        for (let i = 0; i < Math.abs(n); i++) linhas.push(`${n > 0 ? "+" : "-"} ${bucket}: ${k}`);
      }
    } else {
      for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
        const vb = b[k] ?? 0;
        const va = a[k] ?? 0;
        if (vb !== va) {
          if (vb) linhas.push(`- ${bucket}: ${k} x${vb}`);
          if (va) linhas.push(`+ ${bucket}: ${k} x${va}`);
        }
      }
    }
  }
  return linhas;
}

// ---------------------------------------------------------------------------
// Autoteste
// ---------------------------------------------------------------------------

function autoteste() {
  const base = `
    export default function Pagina() {
      const [lista, setLista] = useState<string[]>([]);
      async function carregar() { const r = await fetch(\`/api/quotes?\${q}\`, { cache: "no-store" }); }
      return <div className="orcamento-app p-3"><button onClick={carregar}>ok</button></div>;
    }
  `;
  const ib = impressaoDigital(base);
  assert.deepEqual(ib.fetch, ["`/api/quotes?${q}`"]);
  assert.deepEqual(ib.estado, ["lista"]);
  assert.deepEqual(ib.funcoes, ["Pagina", "carregar"]);
  assert.equal(ib.hooks.useState, 1);

  const diffDe = (novo) => diferencas(ib, impressaoDigital(novo));
  const ok = (nome) => console.log(`OK ${nome}`);

  assert.ok(diffDe(base.replace("/api/quotes?", "/api/orcamentos?")).length > 0);
  ok("troca de URL do fetch e detectada");

  assert.ok(diffDe(base.replace("<div ", "<div onClick={x} ")).some((l) => l.includes("onClick=")));
  ok("onClick novo e detectado");

  assert.ok(diffDe(base.replaceAll("carregar", "carregarTudo")).length > 0);
  ok("funcao renomeada e detectada");

  assert.ok(diffDe(base.replace("return <div", "useEffect(() => {}, []);\n return <div")).some((l) => l.includes("useEffect")));
  ok("useEffect novo e detectado");

  assert.deepEqual(diffDe(base.replace('className="orcamento-app p-3"', 'className="container-fluid px-4"')), []);
  ok("troca de className e ignorada");

  assert.equal(slug("app/orcamento/[id]/page.tsx"), "app__orcamento___id___page.tsx.json");
  assert.equal(slug("app/page.tsx"), "app__page.tsx.json");
  ok("slug do baseline");

  console.log("autoteste concluido");
}

// ---------------------------------------------------------------------------
// Execucao
// ---------------------------------------------------------------------------

function commitBase() {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "desconhecido";
  }
}

const caminhoBaseline = (arquivo) => path.join(DIR_BASELINE, slug(arquivo));
const lerFonte = (arquivo) => fs.readFileSync(path.join(RAIZ_SRC, arquivo), "utf8");

function gravar() {
  fs.mkdirSync(DIR_BASELINE, { recursive: true });
  const base = commitBase();
  for (const a of ARQUIVOS) {
    if (fs.existsSync(caminhoBaseline(a))) {
      console.log(`FALHA ${a}: baseline ja existe (--gravar nunca sobrescreve; use --aceitar --motivo)`);
      return 1;
    }
  }
  for (const a of ARQUIVOS) {
    const json = { arquivo: a, base, gravadoEm: new Date().toISOString(), impressao: impressaoDigital(lerFonte(a)), aceitos: [] };
    fs.writeFileSync(caminhoBaseline(a), `${JSON.stringify(json, null, 2)}\n`);
    console.log(`GRAVADO ${a}`);
  }
  return 0;
}

function comparar(arquivo, { aceitar, motivo }) {
  if (!ARQUIVOS.includes(arquivo)) {
    console.log(`FALHA ${arquivo}: nao esta entre os ${ARQUIVOS.length} arquivos com baseline`);
    return 2;
  }
  const p = caminhoBaseline(arquivo);
  if (!fs.existsSync(p)) {
    console.log(`FALHA ${arquivo}: baseline ausente (rode --gravar no commit base)`);
    return 2;
  }
  const json = JSON.parse(fs.readFileSync(p, "utf8"));
  const atual = impressaoDigital(lerFonte(arquivo));
  const dif = diferencas(json.impressao, atual);
  if (dif.length === 0) {
    console.log(`OK ${arquivo}`);
    return 0;
  }
  console.log(`DIFERENCAS ${arquivo}`);
  for (const l of dif) console.log(l);
  if (!aceitar) return 1;
  json.impressao = atual;
  json.aceitos = [...(json.aceitos ?? []), { em: new Date().toISOString(), motivo, diferencas: dif }];
  fs.writeFileSync(p, `${JSON.stringify(json, null, 2)}\n`);
  console.log(`ACEITO ${arquivo}: ${motivo}`);
  return 0;
}

function principal() {
  const args = process.argv.slice(2);
  if (args.includes("--autoteste")) {
    autoteste();
    return 0;
  }
  if (args.includes("--gravar")) return gravar();

  const valor = (nome) => args.find((a) => a.startsWith(`--${nome}=`))?.slice(nome.length + 3);
  const arquivo = valor("arquivo");
  const aceitar = args.includes("--aceitar");
  const motivo = valor("motivo");
  if (aceitar && (!arquivo || !motivo?.trim())) {
    console.error('--aceitar exige --arquivo=<path> e --motivo="<texto>"');
    return 2;
  }
  const alvos = arquivo ? [arquivo] : ARQUIVOS;
  let pior = 0;
  for (const a of alvos) pior = Math.max(pior, comparar(a, { aceitar, motivo }));
  return pior;
}

process.exit(principal());
