// Biblioteca do harness visual da Fase 58 (D-12/D-14). Somente built-ins do Node.
// Ferramenta de host: o Playwright NAO e dependencia do projeto (ver visual-verificar.mjs).

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DIR_VISUAL = dirname(fileURLToPath(import.meta.url));
export const DIR_FRONTEND = resolve(DIR_VISUAL, "..", "..");

const PLAYWRIGHT_NPX = "/root/.npm/_npx/a78846c3c5730f70/node_modules/playwright";
const CHROMIUM_CACHE = join(homedir(), ".cache/ms-playwright/chromium-1134/chrome-linux/chrome");

/** Carrega o modulo playwright de PLAYWRIGHT_MODULE_PATH ou do cache do npx; null quando ausente. */
export function resolverPlaywright() {
  const requireLocal = createRequire(import.meta.url);
  const candidatos = [process.env.PLAYWRIGHT_MODULE_PATH, PLAYWRIGHT_NPX].filter(Boolean);
  for (const candidato of candidatos) {
    if (!existsSync(candidato)) continue;
    try {
      const modulo = requireLocal(candidato);
      if (modulo && modulo.chromium) return modulo;
    } catch {
      // tenta o proximo candidato
    }
  }
  return null;
}

/** Caminho do executavel do Chromium em cache; null quando o arquivo nao existe. */
export function caminhoChromium() {
  const caminho = process.env.CHROMIUM_PATH || CHROMIUM_CACHE;
  return existsSync(caminho) ? caminho : null;
}

async function responde(url) {
  try {
    await fetch(url, { signal: AbortSignal.timeout(4000), redirect: "manual" });
    return true;
  } catch {
    return false;
  }
}

/**
 * Sobe `next dev|start -p <porta>` em apps/frontend (grupo de processos proprio) e espera a raiz responder.
 * Recusa porta ja ocupada (nunca reaproveita servidor de terceiros). `parar()` mata o grupo todo.
 */
export async function iniciarServidor({ modo = "dev", porta = 3100, env = {} } = {}) {
  const raiz = `http://127.0.0.1:${porta}/`;
  if (await responde(raiz)) {
    throw new Error(`porta ${porta} ja esta em uso; escolha outra com --porta`);
  }
  const nextBin = createRequire(join(DIR_FRONTEND, "package.json")).resolve("next/dist/bin/next");
  const filho = spawn(process.execPath, [nextBin, modo === "start" ? "start" : "dev", "-p", String(porta)], {
    cwd: DIR_FRONTEND,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1", ...env },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  const guardar = (parte) => {
    log = (log + parte).slice(-4000);
  };
  filho.stdout.on("data", guardar);
  filho.stderr.on("data", guardar);
  let saiu = false;
  filho.on("exit", () => {
    saiu = true;
  });

  const parar = async () => {
    if (!saiu && filho.pid) {
      try {
        process.kill(-filho.pid, "SIGTERM");
      } catch {
        // grupo ja encerrado
      }
      const limite = Date.now() + 5000;
      while (!saiu && Date.now() < limite) await new Promise((r) => setTimeout(r, 100));
      if (!saiu) {
        try {
          process.kill(-filho.pid, "SIGKILL");
        } catch {
          // ignorado
        }
      }
    }
  };

  const limite = Date.now() + 180_000;
  while (Date.now() < limite) {
    if (saiu) {
      throw new Error(`o servidor Next encerrou antes de responder:\n${log}`);
    }
    // localhost (nao 127.0.0.1): o Next 16 dev bloqueia hidratacao/HMR de origens fora de allowedDevOrigins.
    if (await responde(raiz)) return { parar, porta, base: `http://localhost:${porta}` };
    await new Promise((r) => setTimeout(r, 500));
  }
  await parar();
  throw new Error(`o servidor Next nao respondeu em 180 s:\n${log}`);
}

/**
 * Le _base.json e todo outro *.json do diretorio. Retorna:
 * - entradas: todas as entradas de pagina (um arquivo pode ter um objeto ou uma lista);
 * - entrada: a entrada cuja `rota` e igual a `rotaPedida` (ou null);
 * - api: fixtures da rota pedida primeiro, depois as padrao de _base.json (primeiro match vence).
 */
export function carregarFixtures(rotaPedida) {
  const base = JSON.parse(readFileSync(join(DIR_VISUAL, "_base.json"), "utf8"));
  const entradas = [];
  const arquivos = readdirSync(DIR_VISUAL)
    .filter((nome) => nome.endsWith(".json") && nome !== "_base.json")
    .sort();
  for (const nome of arquivos) {
    const conteudo = JSON.parse(readFileSync(join(DIR_VISUAL, nome), "utf8"));
    for (const entrada of Array.isArray(conteudo) ? conteudo : [conteudo]) {
      entradas.push({ ...entrada, arquivo: nome });
    }
  }
  const entrada = rotaPedida ? (entradas.find((e) => e.rota === rotaPedida) ?? null) : null;
  return { base, entradas, entrada, api: [...(entrada?.api ?? []), ...(base.api ?? [])] };
}

/** Procura a fixture de uma chamada: igualdade exata primeiro, depois prefixo (padrao terminado em "*" ou "/"). */
export function acharFixtureApi(lista, metodo, caminho) {
  const mesmoMetodo = lista.filter((f) => (f.metodo ?? "GET").toUpperCase() === metodo.toUpperCase());
  const exata = mesmoMetodo.find((f) => f.padrao === caminho);
  if (exata) return exata;
  return (
    mesmoMetodo.find((f) => {
      if (!f.padrao.endsWith("*") && !f.padrao.endsWith("/")) return false;
      return caminho.startsWith(f.padrao.replace(/\*$/, ""));
    }) ?? null
  );
}

function luminancia(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`cor invalida: ${hex}`);
  const canais = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
  const [r, g, b] = canais.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razao de contraste WCAG 2 entre duas cores `#rrggbb`. */
export function contraste(corA, corB) {
  const a = luminancia(corA);
  const b = luminancia(corB);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// ---------------------------------------------------------------------------------------------
// Bootstrap em cache local. As paginas carregam Bootstrap do CDN jsDelivr (recursos-bootstrap.tsx).
// O harness nunca deixa o navegador sair da maquina: esses poucos arquivos publicos e estaticos
// sao baixados UMA vez pelo proprio Node (hash sha384 conferido) e entregues ao navegador do cache.
// ---------------------------------------------------------------------------------------------

const CDN_HOST = "cdn.jsdelivr.net";
const CDN_FIXOS = [
  {
    url: "https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/dist/js/bootstrap.bundle.min.js",
    sha384: "C6RzsynM9kWDrMNeT87bh95OGNyZPhcTNXj1NW7RuBCsyN/o0jlpcV8Qyq46cDfL",
    tipo: "application/javascript",
  },
  {
    url: "https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/dist/css/bootstrap.min.css",
    sha384: "T3c6CoIi6uLrA9TneNEoa7RxnatzjcDSCmG1MXxSR1GAsXEV/Dwwykc2MPK8M2HN",
    tipo: "text/css",
  },
  {
    url: "https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.1/font/bootstrap-icons.css",
    sha384: "4LISF5TTJX/fLmGSxO53rV4miRxdg84mZsxmO8Rx5jGtp/LbrixFETvWa5a6sESd",
    tipo: "text/css",
  },
];
const PREFIXO_FONTES = "/npm/bootstrap-icons@1.11.1/font/fonts/";

function dirCacheCdn() {
  const dir = process.env.GSD58_CDN_CACHE || join(tmpdir(), "gsd58-visual", "cdn-cache");
  mkdirSync(dir, { recursive: true });
  return dir;
}

async function baixarComCache(url, sha384) {
  const arquivo = join(dirCacheCdn(), createHash("sha256").update(url).digest("hex"));
  if (existsSync(arquivo)) return readFileSync(arquivo);
  const resposta = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!resposta.ok) throw new Error(`HTTP ${resposta.status} em ${url}`);
  const corpo = Buffer.from(await resposta.arrayBuffer());
  if (sha384 && createHash("sha384").update(corpo).digest("base64") !== sha384) {
    throw new Error(`hash sha384 divergente em ${url}`);
  }
  writeFileSync(arquivo, corpo);
  return corpo;
}

/**
 * Garante os 3 arquivos fixos do Bootstrap em cache local. Retorna um resolvedor
 * `(urlString) => Promise<{ corpo, tipo } | null>` (null = abortar a requisicao) ou null quando o
 * cache nao pode ser montado (offline) — o chamador deve entao dar SKIP.
 */
export async function prepararCdn() {
  const fixos = new Map();
  try {
    for (const item of CDN_FIXOS) {
      fixos.set(item.url, { corpo: await baixarComCache(item.url, item.sha384), tipo: item.tipo });
    }
  } catch {
    return null;
  }
  return async (urlTexto) => {
    const url = new URL(urlTexto);
    if (url.host !== CDN_HOST) return null;
    const fixo = fixos.get(url.origin + url.pathname);
    if (fixo) return fixo;
    if (url.pathname.startsWith(PREFIXO_FONTES) && /\.(woff2?|ttf)$/.test(url.pathname)) {
      try {
        const corpo = await baixarComCache(url.origin + url.pathname, null);
        return { corpo, tipo: url.pathname.endsWith("woff2") ? "font/woff2" : "font/woff" };
      } catch {
        return null;
      }
    }
    return null;
  };
}
