// E2E do gate "so pelo Chatwoot" (Fase 58, D-16/D-21/D-22, T-58-23) contra o build de producao.
// Abre /propostas (e /orcamento) no Chromium em cache, sempre atras de uma pagina-pai FALSA e com um payload
// FALSO (conversa 999999001); nenhum Chatwoot real e carregado e toda chamada /api/** sai de fixtures.
// O app e acessado como http://app.test:<porta> (host-resolver-rules aponta app.test, parent.test e outro.test
// para 127.0.0.1): o hostname nao e localhost, entao o bypass de desenvolvimento do gate nao dispara.
// Sai com codigo 1 se houver alguma FALHA. Sem Playwright/Chromium: imprime "SKIP: ..." e sai com 0.
// Ferramenta de host: o Playwright NAO e dependencia do projeto (ver visual-verificar.mjs).
//
// Uso (a partir da raiz do repositorio; o build de producao ja deve existir):
//   npm --workspace @orcamento/frontend run build
//   node apps/frontend/scripts/visual-gate-chatwoot.mjs --iniciar --porta=3195
//   node apps/frontend/scripts/visual-gate-chatwoot.mjs --base=http://app.test:3195   (servidor ja rodando)

import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { caminhoChromium, iniciarServidor, prepararCdn, resolverPlaywright } from "./visual/_lib.mjs";

const { values: opcoes } = parseArgs({
  options: {
    iniciar: { type: "boolean", default: false },
    porta: { type: "string", default: "3195" },
    base: { type: "string" },
  },
});

const PORTA = Number(opcoes.porta);
const HOST_APP = `http://app.test:${PORTA}`;
const HOST_PAI = `http://parent.test:${PORTA}`;
const HOST_OUTRO = `http://outro.test:${PORTA}`;
const CONVERSA_FALSA = 999999001;
const PAYLOAD_FALSO = { event: "appContext", data: { conversation: { id: CONVERSA_FALSA }, contact: { id: 1 } } };

const TXT_FORA = "Esta página deve ser acessada através do Chatwoot";
const TXT_SEM_CONTEXTO = "Não foi possível validar o contexto da conversa no Chatwoot";
const TXT_AUTENTICANDO = "Autenticando com Chatwoot...";
const LIMITE_MS = 6000;

// Pagina-pai falsa: embute o app (iframe id=app) e, no cenario "estranho", um segundo iframe de outra origem.
// Quando `responde` e verdadeiro, responde as duas formas de fetch-info (texto e objeto) vindas do iframe do app.
function paginaPai({ responde, comOutro }) {
  return `<!doctype html><meta charset="utf-8"><title>pai falso</title>
<iframe id="app" src="${HOST_APP}__ROTA__" style="width:1000px;height:700px;border:0"></iframe>
${comOutro ? `<iframe id="outro" src="${HOST_OUTRO}/x" style="width:200px;height:100px;border:0"></iframe>` : ""}
<script>
  var responde = ${responde ? "true" : "false"};
  var payload = ${JSON.stringify(JSON.stringify(PAYLOAD_FALSO))};
  window.addEventListener("message", function (event) {
    var app = document.getElementById("app");
    if (!responde || event.source !== app.contentWindow) return;
    var d = event.data;
    var pedido = d === "chatwoot-dashboard-app:fetch-info" || (d && d.event === "chatwoot-dashboard-app:fetch-info");
    if (pedido) app.contentWindow.postMessage(payload, "*");
  });
</script>`;
}

// Janela estranha: posta o mesmo payload para o iframe do app (primeiro frame da pagina-pai) varias vezes.
const PAGINA_OUTRO = `<!doctype html><meta charset="utf-8"><title>outro</title>
<script>
  var payload = ${JSON.stringify(JSON.stringify(PAYLOAD_FALSO))};
  var n = 0;
  var t = setInterval(function () {
    try { window.parent.frames[0].postMessage(payload, "*"); } catch (e) {}
    if (++n > 30) clearInterval(t);
  }, 250);
</script>`;

async function main() {
  const playwright = resolverPlaywright();
  const chromium = caminhoChromium();
  if (!playwright || !chromium) {
    console.log("SKIP: Playwright ou Chromium nao encontrado (defina PLAYWRIGHT_MODULE_PATH / CHROMIUM_PATH)");
    return 0;
  }

  let servidor = null;
  let browser = null;
  let falhas = 0;
  try {
    if (opcoes.iniciar) {
      servidor = await iniciarServidor({ modo: "start", porta: PORTA, env: { NODE_ENV: "production" } });
    } else if (!opcoes.base) {
      console.log("FALHA uso: informe --iniciar ou --base=<url>");
      return 1;
    }
    const baseApp = opcoes.base ?? HOST_APP;
    if (baseApp !== HOST_APP) {
      console.log(`FALHA uso: --base deve ser ${HOST_APP} (o gate precisa de um hostname que nao seja localhost)`);
      return 1;
    }

    const resolverCdn = await prepararCdn();

    browser = await playwright.chromium.launch({
      executablePath: chromium,
      args: [
        "--no-sandbox",
        "--host-resolver-rules=MAP app.test 127.0.0.1, MAP parent.test 127.0.0.1, MAP outro.test 127.0.0.1",
      ],
    });

    const propostasVazia = { itens: [], total: 0, pagina: 1, tamanho: 20 };
    // Detalhe da proposta: reaproveita a fixture do visual-verificar (dados falsos).
    const fixtureDetalhe = JSON.parse(readFileSync(new URL("./visual/propostas-detalhe.json", import.meta.url), "utf8"));
    const PROPOSTA_ID = "0b7e2a52-3c1d-4f6a-9d0e-5a1b2c3d4e5f";
    const corpoDetalhe = fixtureDetalhe.api.find((r) => r.padrao === `/api/propostas/${PROPOSTA_ID}`).corpo;
    const propostasUma = {
      itens: [
        {
          id: PROPOSTA_ID,
          numeroExibicao: "P-0001",
          numeroProposta: 1,
          idorcamentoAthos: null,
          clienteNome: "Cliente de teste",
          total: "10,00",
          status: "RASCUNHO",
          atualizadoEm: "2026-11-30T12:00:00.000Z",
          pdfAssinado: false,
        },
      ],
      total: 1,
      pagina: 1,
      tamanho: 20,
    };

    // Cria um contexto isolado, com as rotas: pai falso, outro falso, /api/** de fixtures e CDN do cache.
    async function novoContexto({ responde, comOutro, comItem }) {
      const contexto = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const chamadasApi = [];
      await contexto.route("**/*", async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.host === `parent.test:${PORTA}`) {
          const rota = url.searchParams.get("rota") ?? "/propostas";
          await route.fulfill({
            status: 200,
            contentType: "text/html; charset=utf-8",
            body: paginaPai({ responde, comOutro }).replace("__ROTA__", rota),
          });
          return;
        }
        if (url.host === `outro.test:${PORTA}`) {
          await route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: PAGINA_OUTRO });
          return;
        }
        if (url.host === `app.test:${PORTA}`) {
          if (!url.pathname.startsWith("/api/")) {
            await route.continue();
            return;
          }
          chamadasApi.push(`${request.method()} ${url.pathname}`);
          if (url.pathname === "/api/events/pagamentos") {
            await route.abort();
            return;
          }
          let corpo = {};
          if (url.pathname === "/api/propostas") corpo = comItem ? propostasUma : propostasVazia;
          else if (url.pathname === `/api/propostas/${PROPOSTA_ID}`) corpo = corpoDetalhe;
          else if (url.pathname === "/api/quotes") corpo = [];
          else if (url.pathname === "/api/admin/login") corpo = { configured: false, authenticated: true };
          else if (url.pathname === "/api/efi/status") corpo = { enabled: false };
          await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(corpo) });
          return;
        }
        // Nada sai da maquina: so os arquivos fixos do Bootstrap, do cache local.
        const doCache = resolverCdn ? await resolverCdn(request.url()) : null;
        if (doCache) {
          await route.fulfill({ status: 200, contentType: doCache.tipo, body: doCache.corpo });
        } else {
          await route.abort();
        }
      });
      return { contexto, chamadasApi };
    }

    // Resultado de um cenario: lista de problemas (vazia = OK).
    async function cenario(nome, config, executar) {
      const { contexto, chamadasApi } = await novoContexto(config);
      const page = await contexto.newPage();
      const errosConsole = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") errosConsole.push(msg.text());
      });
      page.on("pageerror", (erro) => errosConsole.push(String(erro.message ?? erro)));
      let problema = null;
      try {
        await executar({ page, chamadasApi });
      } catch (erro) {
        problema = String(erro.message ?? erro).split("\n")[0];
      }
      if (problema) {
        falhas += 1;
        console.log(`FALHA ${nome}: ${problema}`);
      } else {
        console.log(`OK ${nome}`);
      }
      console.log(`   erros de console: ${errosConsole.length}`);
      await contexto.close();
    }

    async function textoVisivel(alvo, texto) {
      await alvo.getByText(texto, { exact: false }).first().waitFor({ state: "visible", timeout: LIMITE_MS });
    }
    async function semTexto(alvo, texto) {
      const n = await alvo.getByText(texto, { exact: false }).count();
      if (n > 0) throw new Error(`"${texto}" nao deveria existir (${n} ocorrencia(s))`);
    }
    function semChamadaDeDados(chamadasApi) {
      const dados = chamadasApi.filter((c) => c.includes("/api/propostas") || c.includes("/api/quotes"));
      if (dados.length > 0) throw new Error(`chamada de dados antes da validacao: ${dados.join(", ")}`);
    }

    // (1) Topo: fora de iframe.
    await cenario("topo", { responde: false, comOutro: false }, async ({ page, chamadasApi }) => {
      await page.goto(`${HOST_APP}/propostas`, { waitUntil: "load", timeout: 60_000 });
      await textoVisivel(page, TXT_FORA);
      await semTexto(page, "Nova proposta");
      semChamadaDeDados(chamadasApi);
    });

    // (2) Iframe cujo pai nunca responde.
    await cenario("iframe-silencioso", { responde: false, comOutro: false }, async ({ page, chamadasApi }) => {
      await page.goto(`${HOST_PAI}/pai?rota=/propostas`, { waitUntil: "load", timeout: 60_000 });
      const app = page.frameLocator("#app");
      await textoVisivel(app, TXT_SEM_CONTEXTO);
      await semTexto(app, "Nova proposta");
      semChamadaDeDados(chamadasApi);
    });

    // (3) Iframe cujo pai responde com o payload falso.
    await cenario("iframe-responde", { responde: true, comOutro: false }, async ({ page }) => {
      await page.goto(`${HOST_PAI}/pai?rota=/propostas`, { waitUntil: "load", timeout: 60_000 });
      const app = page.frameLocator("#app");
      await app.locator(".pa-topbar-title", { hasText: "Propostas" }).first().waitFor({ state: "visible", timeout: LIMITE_MS });
      await semTexto(app, TXT_FORA);
      await semTexto(app, TXT_SEM_CONTEXTO);
      await semTexto(app, TXT_AUTENTICANDO);
    });

    // (4) D-22: pai silencioso + janela estranha postando o payload: a mensagem estranha e ignorada.
    await cenario("origem-estranha-rejeitada", { responde: false, comOutro: true }, async ({ page, chamadasApi }) => {
      await page.goto(`${HOST_PAI}/pai?rota=/propostas`, { waitUntil: "load", timeout: 60_000 });
      const app = page.frameLocator("#app");
      await textoVisivel(app, TXT_SEM_CONTEXTO);
      await semTexto(app, "Nova proposta");
      semChamadaDeDados(chamadasApi);
    });

    // (5) D-21: /orcamento continua leniente (aceita qualquer origem).
    await cenario("orcamento-leniente", { responde: false, comOutro: true }, async ({ page }) => {
      await page.goto(`${HOST_PAI}/pai?rota=/orcamento`, { waitUntil: "load", timeout: 60_000 });
      const app = page.frameLocator("#app");
      await textoVisivel(app, "Lista de Orçamentos");
      await semTexto(app, TXT_SEM_CONTEXTO);
    });

    // (6) Aba propria: no painel do Chatwoot o "Abrir" da lista abre a proposta numa aba nova,
    // que pede a liberacao a quem a abriu (mesma origem) e continua liberada ao recarregar.
    await cenario("nova-aba-liberada", { responde: true, comOutro: false, comItem: true }, async ({ page }) => {
      await page.goto(`${HOST_PAI}/pai?rota=/propostas`, { waitUntil: "load", timeout: 60_000 });
      const app = page.frameLocator("#app");
      const abrir = app.getByRole("link", { name: /Abrir proposta P-0001 em nova aba/ });
      await abrir.waitFor({ state: "visible", timeout: LIMITE_MS }).catch(async (e) => {
        throw new Error(`link Abrir nao apareceu: ${(await app.locator("body").innerText()).slice(0, 300)}`);
      });
      const [aba] = await Promise.all([page.waitForEvent("popup", { timeout: LIMITE_MS }), abrir.click()]);
      await aba.waitForLoadState("load");
      if (!aba.url().endsWith(`/propostas/${PROPOSTA_ID}`)) throw new Error(`aba abriu ${aba.url()}`);
      await aba.locator(".pa-topbar-title", { hasText: "Proposta" }).first().waitFor({ state: "visible", timeout: LIMITE_MS }).catch(async () => {
        throw new Error(`aba nova nao liberou: ${(await aba.locator("body").innerText()).slice(0, 300)}`);
      });
      await semTexto(aba, TXT_FORA);
      // A aba propria nao mostra o botao "Abrir em nova aba" (ja esta fora do iframe).
      await semTexto(aba, "Abrir em nova aba");
      await aba.reload({ waitUntil: "load" });
      await aba.locator(".pa-topbar-title", { hasText: "Proposta" }).first().waitFor({ state: "visible", timeout: LIMITE_MS });
      await aba.waitForTimeout(4000);
      await semTexto(aba, TXT_FORA);
      // Voltar para a lista na mesma aba tambem fica liberado.
      await aba.goto(`${HOST_APP}/propostas`, { waitUntil: "load" });
      await aba.locator(".pa-topbar-title", { hasText: "Propostas" }).first().waitFor({ state: "visible", timeout: LIMITE_MS });
      await aba.waitForTimeout(4000);
      await semTexto(aba, TXT_FORA);
    });

    // (8) Detalhe no painel do Chatwoot: botao "Abrir em nova aba" abre a mesma proposta liberada.
    await cenario("detalhe-botao-nova-aba", { responde: true, comOutro: false, comItem: true }, async ({ page }) => {
      await page.goto(`${HOST_PAI}/pai?rota=/propostas/${PROPOSTA_ID}`, { waitUntil: "load", timeout: 60_000 });
      const app = page.frameLocator("#app");
      const botao = app.getByRole("link", { name: "Abrir em nova aba" });
      await botao.waitFor({ state: "visible", timeout: LIMITE_MS });
      const [aba] = await Promise.all([page.waitForEvent("popup", { timeout: LIMITE_MS }), botao.click()]);
      await aba.waitForLoadState("load");
      if (!aba.url().endsWith(`/propostas/${PROPOSTA_ID}`)) throw new Error(`aba abriu ${aba.url()}`);
      await aba.locator(".pa-topbar-title", { hasText: "Proposta" }).first().waitFor({ state: "visible", timeout: LIMITE_MS });
      await aba.waitForTimeout(4000);
      await semTexto(aba, TXT_FORA);
    });

    // (7) Aba aberta por uma pagina de outra origem: o pedido nao chega e a aba fica bloqueada.
    await cenario("nova-aba-de-origem-estranha", { responde: false, comOutro: false, comItem: true }, async ({ page, chamadasApi }) => {
      await page.goto(`${HOST_PAI}/pai?rota=/x`, { waitUntil: "load", timeout: 60_000 });
      const [aba] = await Promise.all([
        page.waitForEvent("popup", { timeout: LIMITE_MS }),
        page.evaluate((url) => void window.open(url, "_blank"), `${HOST_APP}/propostas/${PROPOSTA_ID}`),
      ]);
      await aba.waitForLoadState("load");
      await textoVisivel(aba, TXT_FORA);
      await semTexto(aba, "Voltar para a lista");
      semChamadaDeDados(chamadasApi.filter((c) => !c.endsWith("/api/propostas")));
    });
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (servidor) await servidor.parar();
  }
  return falhas > 0 ? 1 : 0;
}

main().then(
  (codigo) => process.exit(codigo),
  (erro) => {
    console.log(`FALHA inesperada: ${String(erro?.message ?? erro).split("\n")[0]}`);
    process.exit(1);
  },
);
