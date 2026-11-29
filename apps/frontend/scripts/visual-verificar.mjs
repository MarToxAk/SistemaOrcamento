// Harness visual (Fase 58, D-12/D-14): abre uma rota do frontend em 1280 px e 400 px com o Chromium
// em cache, responde TODA chamada /api/** com fixtures JSON dentro do navegador e imprime linhas OK/FALHA.
// Sai com codigo 1 se houver alguma FALHA. Sem Playwright/Chromium: imprime "SKIP: ..." e sai com 0.
//
// Uso (a partir da raiz do repositorio):
//   node apps/frontend/scripts/visual-verificar.mjs --rota=/cupons --iniciar
//
// Opcoes:
//   --rota=<rota>   rota com fixture em scripts/visual/*.json (obrigatoria)
//   --base=<url>    usa um servidor ja rodando (nao inicia nenhum)
//   --iniciar       inicia o servidor do frontend (next dev|start) e o encerra no final
//   --modo=dev|start  modo do servidor iniciado (padrao dev; start exige build previo)
//   --porta=<n>     porta do servidor iniciado (padrao 3100)
//   --saida=<dir>   pasta dos screenshots (padrao <tmp do SO>/gsd58-visual/<slug>; nunca commitar)

import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

import {
  acharFixtureApi,
  caminhoChromium,
  carregarFixtures,
  iniciarServidor,
  prepararCdn,
  resolverPlaywright,
} from "./visual/_lib.mjs";

const VIEWPORTS = [
  { largura: 1280, altura: 800 },
  { largura: 400, altura: 800 },
];

function slugDe(entrada) {
  return entrada.slug || entrada.rota.replace(/^\/+/, "").replace(/[^a-z0-9]+/gi, "-") || "raiz";
}

function hostLocal(host) {
  return host === "127.0.0.1" || host === "localhost";
}

/** Verifica uma rota nos dois tamanhos de tela. Retorna a quantidade de FALHA impressas. */
async function verificarRota({ browser, base, entrada, api, resolverCdn, saida }) {
  let falhas = 0;
  const rota = entrada.rota;
  // Defeito ja conhecido de uma pagina (campo `falhasConhecidas` da fixture) aparece como CONHECIDO e nao
  // derruba a saida; a fixture so existe ate o plano dono da pagina corrigir e remover a entrada.
  const falhar = (chave, largura, texto) => {
    const conhecida = (entrada.falhasConhecidas ?? []).find(
      (f) => f.check === chave && (f.largura === undefined || f.largura === largura),
    );
    if (conhecida) {
      console.log(`CONHECIDO ${texto} (${conhecida.motivo})`);
      return;
    }
    falhas += 1;
    console.log(`FALHA ${texto}`);
  };
  mkdirSync(saida, { recursive: true });

  for (const { largura, altura } of VIEWPORTS) {
    const contexto = await browser.newContext({ viewport: { width: largura, height: altura } });
    const page = await contexto.newPage();
    const semFixture = [];
    const errosPagina = [];
    page.on("pageerror", (erro) => errosPagina.push(String(erro.message ?? erro)));

    await page.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (!hostLocal(url.hostname)) {
        // Unica excecao: arquivos fixos do Bootstrap, entregues do cache local (nada sai da maquina).
        const doCache = await resolverCdn(request.url());
        if (doCache) {
          await route.fulfill({ status: 200, contentType: doCache.tipo, body: doCache.corpo });
        } else {
          await route.abort();
        }
        return;
      }
      if (!url.pathname.startsWith("/api/")) {
        await route.continue();
        return;
      }
      if (url.pathname === "/api/events/pagamentos") {
        await route.abort();
        return;
      }
      const fixture = acharFixtureApi(api, request.method(), url.pathname);
      if (!fixture) {
        semFixture.push(`${request.method()} ${url.pathname}`);
        await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
        return;
      }
      await route.fulfill({
        status: fixture.status ?? 200,
        contentType: "application/json",
        body: JSON.stringify(fixture.corpo ?? {}),
      });
    });

    const caminho = entrada.caminhoReal ?? rota;
    await page.goto(`${base}${caminho}`, { waitUntil: "load", timeout: 180_000 });
    await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {});
    await page.waitForTimeout(500);

    // D-12: sidebar do AdminShell recolhida em 400 px (hamburger visivel) e visivel em 1280 px.
    const sidebar = await page.evaluate(() => {
      const el = document.querySelector(".pa-sidebar");
      if (!el) return null;
      const caixa = el.getBoundingClientRect();
      const hamb = document.querySelector(".pa-hamburger");
      const caixaHamb = hamb ? hamb.getBoundingClientRect() : null;
      return {
        left: caixa.left,
        right: caixa.right,
        hamburgerVisivel: Boolean(caixaHamb && caixaHamb.width > 0 && caixaHamb.height > 0),
      };
    });
    if (sidebar) {
      if (largura === 400) {
        if (sidebar.right <= 0 && sidebar.hamburgerVisivel) {
          console.log(`OK ${rota} 400 sidebar recolhida e hamburger visivel`);
        } else {
          falhar("sidebar", largura, `${rota} 400: sidebar visivel na carga inicial`);
        }
      } else if (sidebar.left >= 0 && sidebar.right > 0) {
        console.log(`OK ${rota} ${largura} sidebar visivel`);
      } else {
        falhar("sidebar", largura, `${rota} ${largura}: sidebar fora da tela`);
      }
    }

    // D-12: sem scroll horizontal da pagina (tolerancia de 1 px).
    const medidas = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    if (medidas.scrollWidth <= medidas.innerWidth + 1) {
      console.log(`OK ${rota} ${largura} sem scroll horizontal`);
    } else {
      falhar("overflow", largura, `${rota} ${largura}: scrollWidth ${medidas.scrollWidth} > innerWidth ${medidas.innerWidth}`);
    }

    if (errosPagina.length === 0) {
      console.log(`OK ${rota} ${largura} sem pageerror`);
    } else {
      falhar("pageerror", largura, `${rota} ${largura}: pageerror: ${errosPagina[0]}`);
    }

    if (entrada.exigeBootstrap !== false) {
      const temToast = await page.evaluate(() => typeof window.bootstrap?.Toast === "function");
      if (temToast) {
        console.log(`OK ${rota} ${largura} window.bootstrap.Toast presente`);
      } else {
        falhar("bootstrap", largura, `${rota}: window.bootstrap.Toast ausente`);
      }
    }

    if (semFixture.length > 0) {
      console.log(`AVISO ${rota} ${largura}: chamadas /api sem fixture: ${[...new Set(semFixture)].join(", ")}`);
    }

    await page.screenshot({ path: join(saida, `${slugDe(entrada)}-${largura}.png`), fullPage: true });
    await contexto.close();
  }
  return falhas;
}

async function principal() {
  const { values: opcoes } = parseArgs({
    options: {
      rota: { type: "string" },
      base: { type: "string" },
      iniciar: { type: "boolean", default: false },
      modo: { type: "string", default: "dev" },
      porta: { type: "string", default: "3100" },
      saida: { type: "string" },
    },
    strict: true,
  });

  if (!opcoes.rota) {
    console.error("FALHA: informe --rota=<rota>");
    return 1;
  }
  const { entrada, api } = carregarFixtures(opcoes.rota);
  if (!entrada) {
    console.error(`FALHA: nenhuma fixture para a rota ${opcoes.rota} em apps/frontend/scripts/visual/*.json`);
    return 1;
  }
  if (!opcoes.iniciar && !opcoes.base) {
    console.error("FALHA: informe --iniciar ou --base=<url>");
    return 1;
  }

  const playwright = resolverPlaywright();
  const chromium = caminhoChromium();
  if (!playwright || !chromium) {
    console.log("SKIP: Playwright/Chromium indisponivel");
    return 0;
  }
  const resolverCdn = await prepararCdn();
  if (!resolverCdn) {
    console.log("SKIP: Bootstrap do CDN indisponivel (sem cache local nem rede)");
    return 0;
  }

  let servidor = null;
  let browser = null;
  try {
    let base = opcoes.base;
    if (opcoes.iniciar) {
      servidor = await iniciarServidor({ modo: opcoes.modo, porta: Number(opcoes.porta) });
      base = servidor.base;
    }
    browser = await playwright.chromium.launch({ executablePath: chromium, args: ["--no-sandbox"] });
    const saida = opcoes.saida ?? join(tmpdir(), "gsd58-visual", slugDe(entrada));
    const falhas = await verificarRota({ browser, base: base.replace(/\/$/, ""), entrada, api, resolverCdn, saida });
    console.log(falhas === 0 ? `RESULTADO OK (screenshots em ${saida})` : `RESULTADO FALHA (${falhas})`);
    return falhas === 0 ? 0 : 1;
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (servidor) await servidor.parar();
  }
}

principal().then(
  (codigo) => process.exit(codigo),
  (erro) => {
    console.error(`FALHA: ${erro?.message ?? erro}`);
    process.exit(1);
  },
);
