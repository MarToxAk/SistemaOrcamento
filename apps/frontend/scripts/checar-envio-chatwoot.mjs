// Checagem executavel da regra do botao "Enviar ao cliente pelo Chatwoot" e do texto de data de envio
// (Fase 58 plano 58-11, D-17, D-24 e D-26).
// Requer Node >= 22.18 (type stripping de .ts). Uso: node apps/frontend/scripts/checar-envio-chatwoot.mjs
import assert from "node:assert/strict";

const [maior, menor] = process.versions.node.split(".").map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) {
  console.log("SKIP: requer Node >= 22.18 (type stripping)");
  process.exit(0);
}

const m = await import(new URL("../src/app/propostas/_shared/enviar-chatwoot.ts", import.meta.url).href);

function caso(nome, fn) {
  fn();
  console.log(`OK ${nome}`);
}

const CONVERSA = 999999001;
const base = { status: "ENVIADA", pdfDisponivel: true, conversationId: CONVERSA, enviadaChatwootEm: null };
const DICA_PDF = "Gere o PDF antes de enviar";
const DICA_CANCELADA = "Proposta cancelada não pode ser enviada ao cliente.";
const DICA_CONVERSA = "Abra a proposta pelo Chatwoot para escolher a conversa.";
const DICA_DESCONHECIDO = "Esta proposta ainda não pode ser enviada.";

// D-24: habilitado em todo status que nao e RASCUNHO nem CANCELADA, com PDF e conversa.
for (const status of ["ENVIADA", "FECHADA", "LANCANDO"]) {
  caso(`estadoEnvioChatwoot ${status} com PDF e conversa e habilitado (sem reenvio)`, () => {
    assert.deepEqual(m.estadoEnvioChatwoot({ ...base, status }), { habilitado: true, dica: null, reenvio: false });
  });
  caso(`estadoEnvioChatwoot ${status} ja enviada marca reenvio`, () => {
    const r = m.estadoEnvioChatwoot({ ...base, status, enviadaChatwootEm: "2026-11-29T17:05:00.000Z" });
    assert.deepEqual(r, { habilitado: true, dica: null, reenvio: true });
  });
}
caso("estadoEnvioChatwoot LANCANDO com PDF e conversa fica habilitado (D-24)", () => {
  const r = m.estadoEnvioChatwoot({ ...base, status: "LANCANDO" });
  assert.equal(r.habilitado, true);
  assert.equal(r.dica, null);
});

for (const status of ["ENVIADA", "FECHADA", "LANCANDO", "CANCELADA", "RASCUNHO"]) {
  caso(`estadoEnvioChatwoot sem PDF em ${status} pede para gerar o PDF`, () => {
    const r = m.estadoEnvioChatwoot({ ...base, status, pdfDisponivel: false });
    assert.equal(r.habilitado, false);
    assert.equal(r.dica, DICA_PDF);
  });
}

caso("estadoEnvioChatwoot CANCELADA com PDF explica o bloqueio", () => {
  const r = m.estadoEnvioChatwoot({ ...base, status: "CANCELADA" });
  assert.equal(r.habilitado, false);
  assert.equal(r.dica, DICA_CANCELADA);
});
caso("estadoEnvioChatwoot RASCUNHO mesmo com PDF pede para gerar o PDF (caso defensivo)", () => {
  const r = m.estadoEnvioChatwoot({ ...base, status: "RASCUNHO" });
  assert.equal(r.habilitado, false);
  assert.equal(r.dica, DICA_PDF);
});
caso("estadoEnvioChatwoot status desconhecido nao envia", () => {
  const r = m.estadoEnvioChatwoot({ ...base, status: "OUTRO" });
  assert.equal(r.habilitado, false);
  assert.equal(r.dica, DICA_DESCONHECIDO);
});

for (const [nome, conversationId] of [
  ["indefinida", undefined],
  ["zero", 0],
  ["negativa", -5],
  ["nao inteira", 1.5],
  ["NaN", Number.NaN],
]) {
  caso(`estadoEnvioChatwoot sem conversa (${nome}) pede para abrir pelo Chatwoot`, () => {
    const r = m.estadoEnvioChatwoot({ ...base, conversationId });
    assert.equal(r.habilitado, false);
    assert.equal(r.dica, DICA_CONVERSA);
  });
}

// Ordem das verificacoes: PDF, depois status, depois conversa.
caso("ordem: PDF vence status e conversa", () => {
  const r = m.estadoEnvioChatwoot({ status: "CANCELADA", pdfDisponivel: false, conversationId: undefined, enviadaChatwootEm: null });
  assert.equal(r.dica, DICA_PDF);
});
caso("ordem: status vence conversa", () => {
  const r = m.estadoEnvioChatwoot({ status: "CANCELADA", pdfDisponivel: true, conversationId: undefined, enviadaChatwootEm: null });
  assert.equal(r.dica, DICA_CANCELADA);
});
caso("ordem: status desconhecido vence conversa", () => {
  const r = m.estadoEnvioChatwoot({ status: "OUTRO", pdfDisponivel: true, conversationId: undefined, enviadaChatwootEm: null });
  assert.equal(r.dica, DICA_DESCONHECIDO);
});

// D-26: data de envio em America/Sao_Paulo (UTC-3, sem horario de verao).
caso("formatarEnviadaChatwoot formata em America/Sao_Paulo", () => {
  assert.equal(m.formatarEnviadaChatwoot("2026-11-29T17:05:00.000Z"), "Enviada pelo Chatwoot em 29/11/2026 14:05");
});
caso("formatarEnviadaChatwoot vira o dia pelo fuso (02:30Z = 23:30 do dia anterior)", () => {
  assert.equal(m.formatarEnviadaChatwoot("2026-12-01T02:30:00.000Z"), "Enviada pelo Chatwoot em 30/11/2026 23:30");
});
caso("formatarEnviadaChatwoot usa 00 e nao 24 na meia-noite", () => {
  assert.equal(m.formatarEnviadaChatwoot("2026-11-29T03:00:00.000Z"), "Enviada pelo Chatwoot em 29/11/2026 00:00");
});
for (const [nome, valor] of [
  ["null", null],
  ["undefined", undefined],
  ["vazio", ""],
  ["texto invalido", "ontem"],
  ["data impossivel", "2026-13-45T99:00:00Z"],
]) {
  caso(`formatarEnviadaChatwoot ${nome} devolve null`, () => {
    assert.equal(m.formatarEnviadaChatwoot(valor), null);
  });
}

// CR-01 / WR-01: mensagens em portugues por codigo de erro.
caso("mensagemErroEnvioChatwoot mapeia CLIENTE_SEM_CONTATO", () => {
  assert.equal(
    m.mensagemErroEnvioChatwoot({ codigo: "CLIENTE_SEM_CONTATO", mensagem: "x" }, "padrao"),
    "Informe o telefone ou o e-mail do cliente na proposta para enviar pelo Chatwoot.",
  );
});
caso("mensagemErroEnvioChatwoot mapeia CONVERSA_DE_OUTRO_CLIENTE", () => {
  assert.equal(
    m.mensagemErroEnvioChatwoot({ codigo: "CONVERSA_DE_OUTRO_CLIENTE" }, "padrao"),
    "Esta conversa do Chatwoot não é do cliente desta proposta.",
  );
});
caso("mensagemErroEnvioChatwoot mapeia ENVIO_LIMITE", () => {
  assert.equal(m.mensagemErroEnvioChatwoot({ codigo: "ENVIO_LIMITE" }, "padrao"), "Muitos envios em sequência. Aguarde um minuto e tente de novo.");
});
caso("mensagemErroEnvioChatwoot: codigo desconhecido usa a mensagem do servidor, depois o padrao", () => {
  assert.equal(m.mensagemErroEnvioChatwoot({ codigo: "OUTRO", mensagem: "Texto do servidor" }, "padrao"), "Texto do servidor");
  assert.equal(m.mensagemErroEnvioChatwoot({ codigo: "OUTRO" }, "padrao"), "padrao");
  assert.equal(m.mensagemErroEnvioChatwoot(null, "padrao"), "padrao");
  assert.equal(m.mensagemErroEnvioChatwoot({ codigo: "__proto__" }, "padrao"), "padrao");
});

console.log("Checagem do envio pelo Chatwoot concluida.");
