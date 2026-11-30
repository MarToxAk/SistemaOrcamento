// Checagem executavel da logica pura do gate do Chatwoot (Fase 58, D-16/D-21/D-22, T-58-12).
// Requer Node >= 22.18 (type stripping de .ts). Uso: node apps/frontend/scripts/checar-chatwoot-gate.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const [maior, menor] = process.versions.node.split(".").map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) {
  console.log("SKIP: requer Node >= 22.18 (type stripping)");
  process.exit(0);
}

const g = await import(new URL("../src/components/chatwoot-gate/chatwoot-gate-logica.ts", import.meta.url).href);

function caso(nome, fn) {
  fn();
  console.log(`OK ${nome}`);
}

const pai = { janela: "pai" };
const outra = { janela: "outra" };

// constantes
caso("atrasos: retentativa 1200 ms e validacao 3500 ms", () => {
  assert.equal(g.ATRASO_RETENTATIVA_MS, 1200);
  assert.equal(g.ATRASO_VALIDACAO_MS, 3500);
});
caso("mensagens exatas do gate", () => {
  assert.equal(g.MENSAGEM_FORA_DO_CHATWOOT, "Esta página deve ser acessada através do Chatwoot");
  assert.equal(g.MENSAGEM_SEM_CONTEXTO, "Não foi possível validar o contexto da conversa no Chatwoot");
});

// bypass de desenvolvimento
caso("bypass: NODE_ENV development vale em qualquer host", () => {
  assert.equal(g.ehAmbienteDeDesenvolvimento("development", "app.example.com"), true);
});
caso("bypass: localhost, 127.0.0.1 e 0.0.0.0 valem em producao", () => {
  assert.equal(g.ehAmbienteDeDesenvolvimento("production", "localhost"), true);
  assert.equal(g.ehAmbienteDeDesenvolvimento("production", "127.0.0.1"), true);
  assert.equal(g.ehAmbienteDeDesenvolvimento("production", "0.0.0.0"), true);
});
caso("bypass: host real em producao e host ausente nao valem", () => {
  assert.equal(g.ehAmbienteDeDesenvolvimento("production", "app.example.com"), false);
  assert.equal(g.ehAmbienteDeDesenvolvimento("production", undefined), false);
});

// ids da URL (comportamento de /orcamento preservado, D-21)
caso("URL: chatid positivo vale como conversa", () => {
  assert.equal(g.contextoDaUrl("?chatid=12").conversationId, 12);
});
caso("URL: chatwootContactId positivo vale como contato", () => {
  assert.equal(g.contextoDaUrl("?chatwootContactId=7").chatwootContactId, 7);
});
caso("URL: chatid e chatwootContactId juntos", () => {
  assert.deepEqual(g.contextoDaUrl("?chatid=12&chatwootContactId=7"), { conversationId: 12, chatwootContactId: 7 });
});
caso("URL: legado preservado, parametros alternativos ficam sombreados por Number(null)=0", () => {
  // No codigo original parseMaybeNumber(params.get("chatid")) vale 0 (nao undefined) quando falta,
  // entao o ?? nunca chega em conversationId/conversation_id nem em chatwoot_contact_id/contact_id.
  assert.equal(g.contextoDaUrl("?conversationId=5").conversationId, undefined);
  assert.equal(g.contextoDaUrl("?conversation_id=6").conversationId, undefined);
  assert.equal(g.contextoDaUrl("?contact_id=3").chatwootContactId, undefined);
  assert.equal(g.contextoDaUrl("?chatwoot_contact_id=2").chatwootContactId, undefined);
});
caso("URL: zero, negativo e nao numerico viram undefined", () => {
  assert.deepEqual(g.contextoDaUrl("?chatid=0&chatwootContactId=-4"), { conversationId: undefined, chatwootContactId: undefined });
  assert.deepEqual(g.contextoDaUrl("?chatid=abc&chatwootContactId=xyz"), { conversationId: undefined, chatwootContactId: undefined });
  assert.deepEqual(g.contextoDaUrl(""), { conversationId: undefined, chatwootContactId: undefined });
});

// payload da mensagem
caso("mensagem: objeto appContext com conversation.id e contact.id", () => {
  const r = g.extrairContextoDaMensagem({ event: "appContext", data: { conversation: { id: 123 }, contact: { id: 9 } } });
  assert.deepEqual(r, { convId: 123, contactId: 9 });
});
caso("mensagem: string JSON e aceita", () => {
  const r = g.extrairContextoDaMensagem(JSON.stringify({ data: { conversation: { id: 8 }, contact: { id: 2 } } }));
  assert.deepEqual(r, { convId: 8, contactId: 2 });
});
caso("mensagem: data em string JSON e meta.sender como contato", () => {
  const r = g.extrairContextoDaMensagem({ data: JSON.stringify({ conversation: { id: 4 }, meta: { sender: { id: 6 } } }) });
  assert.deepEqual(r, { convId: 4, contactId: 6 });
});
caso("mensagem: payload e conversation no topo", () => {
  const r = g.extrairContextoDaMensagem({ payload: { conversation: { id: 77 } } });
  assert.equal(r?.convId, 77);
  assert.equal(r?.contactId, undefined);
});
caso("mensagem: lixo, vazio e ids nao positivos dao null", () => {
  assert.equal(g.extrairContextoDaMensagem("nao e json"), null);
  assert.equal(g.extrairContextoDaMensagem(null), null);
  assert.equal(g.extrairContextoDaMensagem(undefined), null);
  assert.equal(g.extrairContextoDaMensagem(42), null);
  assert.equal(g.extrairContextoDaMensagem({}), null);
  assert.equal(g.extrairContextoDaMensagem({ conversation: { id: 0 } }), null);
  assert.equal(g.extrairContextoDaMensagem({ conversation: { id: -3 }, contact: { id: 0 } }), null);
});
caso("mensagem: so o contato positivo ainda e entregue (handler antigo setava o contato isolado)", () => {
  const r = g.extrairContextoDaMensagem({ conversation: { id: -3 }, contact: { id: 5 } });
  assert.deepEqual(r, { convId: undefined, contactId: 5 });
});
caso("mensagem: contact.id nao positivo e descartado mas conversa vale", () => {
  const r = g.extrairContextoDaMensagem({ conversation: { id: 5 }, contact: { id: 0 } });
  assert.equal(r?.convId, 5);
  assert.equal(r?.contactId, undefined);
});

// decisao no timeout
caso("timeout: fora de iframe", () => {
  assert.deepEqual(g.decidirEstadoNoTimeout({ noIframe: true, validado: false }), {
    estado: "invalid",
    mensagem: "Esta página deve ser acessada através do Chatwoot",
  });
});
caso("timeout: em iframe sem contexto", () => {
  assert.deepEqual(g.decidirEstadoNoTimeout({ noIframe: false, validado: false }), {
    estado: "invalid",
    mensagem: "Não foi possível validar o contexto da conversa no Chatwoot",
  });
});
caso("timeout: em iframe ja validado nao muda nada", () => {
  assert.equal(g.decidirEstadoNoTimeout({ noIframe: false, validado: true }), null);
});

// regra de origem (T-58-12 / D-22)
caso("origem: modo leniente (/orcamento) aceita qualquer fonte, inclusive null", () => {
  assert.equal(g.aceitaMensagem({ source: pai, pai, exigirOrigemPai: false }), true);
  assert.equal(g.aceitaMensagem({ source: outra, pai, exigirOrigemPai: false }), true);
  assert.equal(g.aceitaMensagem({ source: null, pai, exigirOrigemPai: false }), true);
});
caso("origem: modo estrito so aceita window.parent", () => {
  assert.equal(g.aceitaMensagem({ source: pai, pai, exigirOrigemPai: true }), true);
  assert.equal(g.aceitaMensagem({ source: outra, pai, exigirOrigemPai: true }), false);
  assert.equal(g.aceitaMensagem({ source: null, pai, exigirOrigemPai: true }), false);
  assert.equal(g.aceitaMensagem({ source: undefined, pai, exigirOrigemPai: true }), false);
});

// WR-02: origem do pai no modo estrito
const ORIGEM = "https://chat.exemplo.com.br";
caso("origem: com origem esperada, event.origin igual passa e diferente e recusada", () => {
  const base = { source: pai, pai, exigirOrigemPai: true, origemEsperada: ORIGEM };
  assert.equal(g.aceitaMensagem({ ...base, origem: ORIGEM }), true);
  assert.equal(g.aceitaMensagem({ ...base, origem: "https://evil.example" }), false);
  assert.equal(g.aceitaMensagem({ ...base, origem: "https://chat.exemplo.com.br.evil.example" }), false);
  assert.equal(g.aceitaMensagem({ ...base, origem: undefined }), false);
});
caso("origem: sem origem esperada cai so na checagem da janela", () => {
  assert.equal(g.aceitaMensagem({ source: pai, pai, exigirOrigemPai: true, origem: "https://qualquer.example", origemEsperada: null }), true);
  assert.equal(g.aceitaMensagem({ source: outra, pai, exigirOrigemPai: true, origem: ORIGEM, origemEsperada: ORIGEM }), false);
});
caso("origem: a propria janela nunca e um pai valido (pagina no topo)", () => {
  assert.equal(g.aceitaMensagem({ source: pai, pai, exigirOrigemPai: true, janelaPropria: pai }), false);
  assert.equal(g.aceitaMensagem({ source: pai, pai, exigirOrigemPai: true, janelaPropria: outra }), true);
});
caso("origem: modo leniente ignora origem esperada (/orcamento intacto)", () => {
  assert.equal(g.aceitaMensagem({ source: null, pai, exigirOrigemPai: false, origem: "https://evil.example", origemEsperada: ORIGEM, janelaPropria: pai }), true);
});
caso("resolverOrigemEsperada: env vence, com barra final e caminho normalizados", () => {
  assert.equal(
    g.resolverOrigemEsperada({ envOrigem: "https://chat.exemplo.com.br/", ancestorOrigins: ["https://outro.example"], referrer: "https://x.example/a" }),
    ORIGEM,
  );
});
caso("resolverOrigemEsperada: env invalida falha fechada (nenhuma origem real casa)", () => {
  const o = g.resolverOrigemEsperada({ envOrigem: "isto nao e url" });
  assert.ok(typeof o === "string" && o !== ORIGEM && !o.startsWith("http"));
  assert.equal(g.aceitaMensagem({ source: pai, pai, exigirOrigemPai: true, origem: ORIGEM, origemEsperada: o }), false);
});
caso("resolverOrigemEsperada: ancestorOrigins[0] vence o referrer", () => {
  assert.equal(
    g.resolverOrigemEsperada({ ancestorOrigins: [ORIGEM + "/"], referrer: "https://x.example/a" }),
    ORIGEM,
  );
});
caso("resolverOrigemEsperada: usa a origem do referrer quando nao ha ancestorOrigins", () => {
  assert.equal(g.resolverOrigemEsperada({ referrer: "https://chat.exemplo.com.br/app/accounts/1/conversations/9" }), ORIGEM);
  assert.equal(g.resolverOrigemEsperada({ ancestorOrigins: [], referrer: ORIGEM + "/" }), ORIGEM);
});
caso("resolverOrigemEsperada: referrer da propria pagina (navegacao interna) e ignorado", () => {
  assert.equal(g.resolverOrigemEsperada({ referrer: "https://app.exemplo.com.br/propostas", origemPropria: "https://app.exemplo.com.br" }), null);
});
caso("resolverOrigemEsperada: sem nenhuma fonte devolve null", () => {
  assert.equal(g.resolverOrigemEsperada({}), null);
  assert.equal(g.resolverOrigemEsperada({ envOrigem: "  ", referrer: "", ancestorOrigins: null }), null);
  assert.equal(g.resolverOrigemEsperada({ referrer: "lixo" }), null);
});

// equivalencia estatica de /orcamento (D-21): o handshake saiu da pagina e vive no hook
const raiz = new URL("../src/", import.meta.url);
const paginaOrcamento = readFileSync(new URL("app/orcamento/page.tsx", raiz), "utf8");
const arquivoHook = readFileSync(new URL("components/chatwoot-gate/use-chatwoot-gate.ts", raiz), "utf8");
const arquivoLogica = readFileSync(new URL("components/chatwoot-gate/chatwoot-gate-logica.ts", raiz), "utf8");

caso("estatico: /orcamento usa o hook e o componente do gate", () => {
  assert.ok(paginaOrcamento.includes("useChatwootGate("), "useChatwootGate( ausente");
  assert.ok(paginaOrcamento.includes("<ChatwootGateEstado"), "<ChatwootGateEstado ausente");
});
caso("estatico: /orcamento nao tem mais o handshake inline", () => {
  assert.ok(!paginaOrcamento.includes('window.addEventListener("message"'), "listener de message ainda na pagina");
  assert.ok(!paginaOrcamento.includes("chatwoot-dashboard-app:fetch-info"), "fetch-info ainda na pagina");
  assert.ok(!paginaOrcamento.includes("window.setTimeout"), "timer ainda na pagina");
  assert.ok(!/\b1200\b/.test(paginaOrcamento), "atraso 1200 ainda na pagina");
  assert.ok(!paginaOrcamento.includes("Autenticando com Chatwoot"), "markup do gate ainda na pagina");
});
caso("estatico: o hook so le a origem do Chatwoot no modo estrito e le o env literal (inlinado pelo Next)", () => {
  assert.ok(arquivoHook.includes("process.env.NEXT_PUBLIC_CHATWOOT_ORIGIN"), "env NEXT_PUBLIC_CHATWOOT_ORIGIN ausente");
  assert.ok(arquivoHook.includes("exigirOrigemPai\n      ? resolverOrigemEsperada("), "origem so no modo estrito");
});
caso("estatico: o hook posta fetch-info para window.parent com alvo '*' exatamente duas vezes", () => {
  const n = (arquivoHook.match(/window\.parent\?\.postMessage\([^;]*,\s*"\*"\)/g) ?? []).length;
  assert.equal(n, 2);
});
caso("estatico: os atrasos vivem na logica e o hook os usa sem numeros literais", () => {
  assert.ok(arquivoHook.includes("ATRASO_RETENTATIVA_MS") && arquivoHook.includes("ATRASO_VALIDACAO_MS"));
  assert.ok(!/\b(1200|3500)\b/.test(arquivoHook), "numero literal de atraso no hook");
  assert.ok(/ATRASO_RETENTATIVA_MS\s*=\s*1200/.test(arquivoLogica) && /ATRASO_VALIDACAO_MS\s*=\s*3500/.test(arquivoLogica));
});
caso("estatico: ordem dos efeitos em /orcamento (EventSource, gate, fetch)", () => {
  const iEs = paginaOrcamento.indexOf("new EventSource(");
  const iGate = paginaOrcamento.indexOf("useChatwootGate()");
  const iFetch = paginaOrcamento.indexOf("const fetchQuotes");
  assert.ok(iEs >= 0 && iGate > iEs && iFetch > iGate, `ordem inesperada: ${iEs} ${iGate} ${iFetch}`);
});

// /propostas (58-09, D-16/D-22): o gate vive no hook compartilhado, as paginas so o consomem
const paginaPropostas = readFileSync(new URL("app/propostas/page.tsx", raiz), "utf8");
const paginaProposta = readFileSync(new URL("app/propostas/[id]/page.tsx", raiz), "utf8");

for (const [nome, fonte] of [
  ["propostas/page.tsx", paginaPropostas],
  ["propostas/[id]/page.tsx", paginaProposta],
]) {
  caso(`estatico: ${nome} usa o gate estrito e o bloco do gate`, () => {
    assert.ok(fonte.includes("useChatwootGate({ exigirOrigemPai: true, permitirAbaPropria: true })"), "useChatwootGate({ exigirOrigemPai: true, permitirAbaPropria: true }) ausente");
    assert.ok(fonte.includes("<ChatwootGateEstado"), "<ChatwootGateEstado ausente");
  });
  caso(`estatico: ${nome} nao tem handshake proprio`, () => {
    assert.ok(!fonte.includes("postMessage("), "postMessage( na pagina");
    assert.ok(!fonte.includes('window.addEventListener("message"'), "listener de message na pagina");
  });
  caso(`estatico: ${nome} mantem RecursosBootstrap fora do bloco do gate (D-29)`, () => {
    const iRecursos = fonte.indexOf("<RecursosBootstrap />");
    const iGate = fonte.indexOf("<ChatwootGateEstado");
    assert.ok(iRecursos >= 0 && iRecursos < iGate, "RecursosBootstrap deve vir antes do bloco do gate");
  });
}
caso("estatico: [id] repassa o conversationId do gate ate AcoesProposta", () => {
  assert.ok(paginaProposta.includes("conversationId={gate.conversationId}"), "gate.conversationId nao repassado");
  assert.ok(/<AcoesProposta[^>]*conversationId=\{conversationId\}/s.test(paginaProposta), "AcoesProposta sem conversationId");
});
caso("estatico: sugestao-cliente-chatwoot.tsx identico ao commit base 788cf9a", () => {
  const caminho = "apps/frontend/src/app/propostas/_componentes/sugestao-cliente-chatwoot.tsx";
  let base;
  try {
    base = execFileSync("git", ["show", `788cf9a:${caminho}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    console.log("   (commit base 788cf9a indisponivel neste clone: comparacao ignorada)");
    return;
  }
  const atual = readFileSync(new URL("app/propostas/_componentes/sugestao-cliente-chatwoot.tsx", raiz), "utf8");
  assert.equal(atual, base);
});

// aba propria (propostas abertas numa aba nova do navegador)
const PROPRIA = "https://orcamento.exemplo.com.br";
const eu = { janela: "eu" };
const abridor = { janela: "abridor" };
caso("aba: pedido da mesma origem vindo de outra janela e aceito", () => {
  assert.equal(g.ehPedidoDeAba({ data: { tipo: g.TIPO_PEDIDO_ABA }, origem: PROPRIA, origemPropria: PROPRIA, source: outra, janelaPropria: eu }), true);
});
caso("aba: pedido de outra origem, da propria janela, sem fonte ou com tipo errado e recusado", () => {
  assert.equal(g.ehPedidoDeAba({ data: { tipo: g.TIPO_PEDIDO_ABA }, origem: ORIGEM, origemPropria: PROPRIA, source: outra, janelaPropria: eu }), false);
  assert.equal(g.ehPedidoDeAba({ data: { tipo: g.TIPO_PEDIDO_ABA }, origem: PROPRIA, origemPropria: PROPRIA, source: eu, janelaPropria: eu }), false);
  assert.equal(g.ehPedidoDeAba({ data: { tipo: g.TIPO_PEDIDO_ABA }, origem: PROPRIA, origemPropria: PROPRIA, source: null, janelaPropria: eu }), false);
  assert.equal(g.ehPedidoDeAba({ data: { tipo: "outro" }, origem: PROPRIA, origemPropria: PROPRIA, source: outra, janelaPropria: eu }), false);
  assert.equal(g.ehPedidoDeAba({ data: "bomcusto-gate:pedir", origem: PROPRIA, origemPropria: PROPRIA, source: outra, janelaPropria: eu }), false);
});
caso("aba: resposta do abridor na mesma origem libera com os ids", () => {
  const r = g.lerRespostaDeAba({ data: { tipo: g.TIPO_RESPOSTA_ABA, conversationId: 1050, chatwootContactId: 7 }, origem: PROPRIA, origemPropria: PROPRIA, source: abridor, opener: abridor });
  assert.deepEqual(r, { conversationId: 1050, chatwootContactId: 7 });
});
caso("aba: resposta sem ids validos ainda libera, ids ficam undefined", () => {
  const r = g.lerRespostaDeAba({ data: { tipo: g.TIPO_RESPOSTA_ABA, conversationId: -1, chatwootContactId: "7" }, origem: PROPRIA, origemPropria: PROPRIA, source: abridor, opener: abridor });
  assert.deepEqual(r, { conversationId: undefined, chatwootContactId: undefined });
});
caso("aba: resposta de outra janela, outra origem, sem abridor ou tipo errado e recusada", () => {
  const data = { tipo: g.TIPO_RESPOSTA_ABA, conversationId: 1 };
  assert.equal(g.lerRespostaDeAba({ data, origem: PROPRIA, origemPropria: PROPRIA, source: outra, opener: abridor }), null);
  assert.equal(g.lerRespostaDeAba({ data, origem: ORIGEM, origemPropria: PROPRIA, source: abridor, opener: abridor }), null);
  assert.equal(g.lerRespostaDeAba({ data, origem: PROPRIA, origemPropria: PROPRIA, source: null, opener: null }), null);
  assert.equal(g.lerRespostaDeAba({ data: { tipo: g.TIPO_PEDIDO_ABA }, origem: PROPRIA, origemPropria: PROPRIA, source: abridor, opener: abridor }), null);
});
caso("aba: contexto salvo ida e volta; lixo e versao errada dao null", () => {
  const s = g.serializarContextoAba({ conversationId: 1050, chatwootContactId: undefined });
  assert.deepEqual(g.lerContextoAbaSalvo(s), { conversationId: 1050, chatwootContactId: undefined });
  assert.equal(g.lerContextoAbaSalvo(null), null);
  assert.equal(g.lerContextoAbaSalvo("{x"), null);
  assert.equal(g.lerContextoAbaSalvo('{"v":2}'), null);
});
