// Harness visual (Fase 58, D-12/D-14): abre uma rota do frontend em 1280 px e 400 px com o Chromium
// em cache, responde TODA chamada /api/** com fixtures JSON dentro do navegador e imprime linhas OK/FALHA.
// Sai com codigo 1 se houver alguma FALHA. Sem Playwright/Chromium: imprime "SKIP: ..." e sai com 0.
// Ferramenta de host: o Playwright NAO e dependencia do projeto (vem de PLAYWRIGHT_MODULE_PATH ou do cache do npx).
//
// Uso (a partir da raiz do repositorio):
//   node apps/frontend/scripts/visual-verificar.mjs --rota=/cupons --iniciar
//   node apps/frontend/scripts/visual-verificar.mjs --todas --iniciar --porta=3191
//   node apps/frontend/scripts/visual-verificar.mjs --rota=/status --iniciar --cor-primaria=#fae32a
//   node apps/frontend/scripts/visual-verificar.mjs --listar
//   node apps/frontend/scripts/visual-verificar.mjs --autoteste
//
// Opcoes:
//   --rota=<rota>   rota com fixture em scripts/visual/*.json (obrigatoria, salvo --todas/--listar/--autoteste)
//   --todas         roda todas as entradas de fixture em sequencia (um servidor so); o codigo de saida soma as FALHA
//   --listar        imprime as rotas que tem fixture e sai
//   --autoteste     confere sem navegador nem servidor: contraste (#0d6efd, #fae32a, #0e6d73) e o merge das fixtures
//   --base=<url>    usa um servidor ja rodando (nao inicia nenhum)
//   --iniciar       inicia o servidor do frontend (next dev|start) e o encerra no final
//   --modo=dev|start  modo do servidor iniciado (padrao dev; start exige build previo)
//   --porta=<n>     porta do servidor iniciado (padrao 3100)
//   --cor-primaria=<#rrggbb>  com --iniciar, sobe o servidor com EMPRESA_COR_PRIMARIA=<cor>; quando a fixture tem
//                   `botaoPrimario` (seletor CSS), confere a regra D3: texto branco se o contraste com a cor for
//                   >= 4.5, senao tinta #1b2431. Rode o comando uma vez por cor (#0d6efd branco, #fae32a tinta).
//   --saida=<dir>   pasta dos screenshots (padrao <tmp do SO>/gsd58-visual/<slug>; nunca commitar)
//
// Convencao "antes" e "depois": rode uma vez ANTES de editar a pagina com --saida=<tmp>/antes e outra DEPOIS com
// --saida=<tmp>/depois; compare os PNG <slug>-1280.png e <slug>-400.png das duas pastas.
//
// Fixtures (um arquivo por pagina em scripts/visual/*.json; _base.json traz os padroes comuns):
//   { rota, caminhoReal?, slug?, exigeBootstrap?, botaoPrimario?, falhasConhecidas?, api: [{ metodo, padrao, status, corpo }] }
// `falhasConhecidas` ([{ check, largura?, motivo }]) rebaixa um defeito anterior a pagina para CONHECIDO.
// O navegador so fala com o servidor local: /api/** vem das fixtures e todo outro host e abortado (o Bootstrap do
// CDN e entregue de um cache local com hash conferido).

import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

import {
  acharFixtureApi,
  caminhoChromium,
  carregarFixtures,
  contraste,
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
async function verificarRota({ browser, base, entrada, api, resolverCdn, saida, corPrimaria }) {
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

    // D-04/D-09: botao primario publico, texto branco ou tinta conforme o contraste com a cor da empresa.
    if (entrada.botaoPrimario) {
      const estilo = await page
        .locator(entrada.botaoPrimario)
        .first()
        .evaluate((el) => {
          const css = getComputedStyle(el);
          return { cor: css.color, fundo: css.backgroundColor };
        })
        .catch(() => null);
      const esperada = contraste("#ffffff", corPrimaria) >= 4.5 ? "rgb(255, 255, 255)" : "rgb(27, 36, 49)";
      if (estilo && estilo.cor === esperada) {
        console.log(`OK ${rota} contraste do botao primario`);
      } else {
        falhar(
          "contraste",
          largura,
          `${rota}: texto ${estilo?.cor ?? "(botao nao encontrado)"} sobre ${estilo?.fundo ?? "?"} (esperado ${esperada} para ${corPrimaria})`,
        );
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

function autoteste() {
  let falhas = 0;
  const conferir = (ok, texto) => {
    if (ok) console.log(`OK autoteste ${texto}`);
    else {
      falhas += 1;
      console.log(`FALHA autoteste ${texto}`);
    }
  };
  conferir(contraste("#ffffff", "#0d6efd") >= 4.5, "contraste branco sobre #0d6efd >= 4.5");
  conferir(contraste("#ffffff", "#fae32a") < 4.5, "contraste branco sobre #fae32a < 4.5 (usa tinta)");
  conferir(contraste("#ffffff", "#0e6d73") >= 4.5, "contraste branco sobre #0e6d73 >= 4.5");
  const { base, entrada, entradas, api } = carregarFixtures("/cupons");
  conferir(
    Boolean(entrada) && entrada.rota === "/cupons" && entradas.length >= 1,
    "fixtures: entrada /cupons encontrada",
  );
  conferir(
    api.some((f) => f.padrao === "/api/admin/login") && api.some((f) => f.padrao === "/api/admin/pesquisa-cupons"),
    "fixtures: _base.json mesclado com cupons.json",
  );
  conferir(
    (base.api ?? []).length > 0 && api.length === (entrada?.api?.length ?? 0) + base.api.length,
    "fixtures: lista final = fixtures da rota + padroes de _base.json",
  );
  return falhas === 0 ? 0 : 1;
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
      todas: { type: "boolean", default: false },
      listar: { type: "boolean", default: false },
      autoteste: { type: "boolean", default: false },
      "cor-primaria": { type: "string" },
    },
    strict: true,
  });

  if (opcoes.autoteste) return autoteste();
  if (opcoes.listar) {
    for (const e of carregarFixtures(null).entradas) console.log(e.rota);
    return 0;
  }

  const corPrimaria = opcoes["cor-primaria"] ?? "#0d6efd";
  if (!/^#[0-9a-f]{6}$/i.test(corPrimaria)) {
    console.error("FALHA: --cor-primaria deve ser #rrggbb");
    return 1;
  }
  let entradas;
  if (opcoes.todas) {
    entradas = carregarFixtures(null).entradas;
  } else if (opcoes.rota) {
    const { entrada } = carregarFixtures(opcoes.rota);
    if (!entrada) {
      console.error(`FALHA: nenhuma fixture para a rota ${opcoes.rota} em apps/frontend/scripts/visual/*.json`);
      return 1;
    }
    entradas = [entrada];
  } else {
    console.error("FALHA: informe --rota=<rota> ou --todas");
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
      const env = opcoes["cor-primaria"] ? { EMPRESA_COR_PRIMARIA: corPrimaria } : {};
      servidor = await iniciarServidor({ modo: opcoes.modo, porta: Number(opcoes.porta), env });
      base = servidor.base;
    }
    browser = await playwright.chromium.launch({ executablePath: chromium, args: ["--no-sandbox"] });
    let falhas = 0;
    for (const item of entradas) {
      const { api } = carregarFixtures(item.rota);
      const saida = opcoes.saida
        ? opcoes.todas
          ? join(opcoes.saida, slugDe(item))
          : opcoes.saida
        : join(tmpdir(), "gsd58-visual", slugDe(item));
      const n = await verificarRota({
        browser,
        base: base.replace(/\/$/, ""),
        entrada: item,
        api,
        resolverCdn,
        saida,
        corPrimaria,
      });
      falhas += n;
      console.log(n === 0 ? `RESULTADO OK ${item.rota} (screenshots em ${saida})` : `RESULTADO FALHA ${item.rota} (${n})`);
    }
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
