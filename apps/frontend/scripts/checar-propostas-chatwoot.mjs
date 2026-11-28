// Checagem executavel do parser de contato do Chatwoot e da checagem de origem da mensagem (Fase 56, T-56-36/T-56-37).
// Requer Node >= 22.18 (type stripping de .ts). Uso: node apps/frontend/scripts/checar-propostas-chatwoot.mjs
import assert from "node:assert/strict";

const [maior, menor] = process.versions.node.split(".").map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) {
  console.log("SKIP: requer Node >= 22.18 (type stripping)");
  process.exit(0);
}

const c = await import(new URL("../src/app/propostas/_shared/chatwoot-contato.ts", import.meta.url).href);

function caso(nome, fn) {
  fn();
  console.log(`OK ${nome}`);
}

const pai = { janela: "pai" };
const outra = { janela: "outra" };

// extrairContatoChatwoot: nome
caso("objeto com contact.name produz o nome", () => {
  const r = c.extrairContatoChatwoot({ contact: { name: "Prefeitura de Teste" } });
  assert.equal(r?.nome, "Prefeitura de Teste");
  assert.equal(r?.documento, null);
});
caso("string JSON com contact.name produz o nome", () => {
  const r = c.extrairContatoChatwoot(JSON.stringify({ contact: { name: "Prefeitura de Teste" } }));
  assert.equal(r?.nome, "Prefeitura de Teste");
});
caso("data aninhado (objeto) e meta.sender sao encontrados", () => {
  const r = c.extrairContatoChatwoot({ data: { conversation: { id: 1 }, contact: { name: "Orgao A" } } });
  assert.equal(r?.nome, "Orgao A");
  const s = c.extrairContatoChatwoot({ data: { meta: { sender: { name: "Orgao B" } } } });
  assert.equal(s?.nome, "Orgao B");
});
caso("data aninhado em string JSON e encontrado", () => {
  const r = c.extrairContatoChatwoot({ data: JSON.stringify({ contact: { name: "Orgao C" } }) });
  assert.equal(r?.nome, "Orgao C");
});
caso("o proprio objeto com name/email/telefone vale como contato", () => {
  const r = c.extrairContatoChatwoot({ name: "Orgao D", email: "d@orgao.gov.br", phone_number: "+5512999990000" });
  assert.equal(r?.nome, "Orgao D");
  assert.equal(r?.email, "d@orgao.gov.br");
  assert.equal(r?.telefone, "+5512999990000");
});
caso("nome so com espacos e ignorado", () => {
  assert.equal(c.extrairContatoChatwoot({ contact: { name: "   " } }), null);
  const r = c.extrairContatoChatwoot({ contact: { name: "   ", email: "x@y.com" } });
  assert.equal(r?.nome, null);
  assert.equal(r?.email, "x@y.com");
});

// extrairContatoChatwoot: documento
caso("custom_attributes.cnpj com mascara vira 14 digitos", () => {
  const r = c.extrairContatoChatwoot({ contact: { name: "X", custom_attributes: { cnpj: "46.639.345/0001-30" } } });
  assert.equal(r?.documento, "46639345000130");
});
caso("cpf de 11 digitos tambem e aceito (additional_attributes)", () => {
  const r = c.extrairContatoChatwoot({ contact: { additional_attributes: { cpf: "123.456.789-09" } } });
  assert.equal(r?.documento, "12345678909");
});
caso("chaves documento e cpf_cnpj sao procuradas", () => {
  assert.equal(c.extrairContatoChatwoot({ contact: { custom_attributes: { documento: "12345678909" } } })?.documento, "12345678909");
  assert.equal(c.extrairContatoChatwoot({ contact: { custom_attributes: { cpf_cnpj: "46639345000130" } } })?.documento, "46639345000130");
});
caso("documento com 12 digitos e ignorado", () => {
  const r = c.extrairContatoChatwoot({ contact: { name: "X", custom_attributes: { cnpj: "123456789012" } } });
  assert.equal(r?.documento, null);
});
caso("atributo de tamanho errado nao impede achar outro valido", () => {
  const r = c.extrairContatoChatwoot({
    contact: { custom_attributes: { cpf: "123", cnpj: "46639345000130" } },
  });
  assert.equal(r?.documento, "46639345000130");
});
caso("identifier com 14 digitos vale como documento", () => {
  const r = c.extrairContatoChatwoot({ contact: { identifier: "46639345000130" } });
  assert.equal(r?.documento, "46639345000130");
});
caso("identifier igual ao telefone nao vira documento", () => {
  const r = c.extrairContatoChatwoot({ contact: { identifier: "13999998888", phone_number: "+5513999998888" } });
  assert.equal(r?.documento, null);
});
caso("identifier com + (telefone) nao vira documento", () => {
  const r = c.extrairContatoChatwoot({ contact: { name: "X", identifier: "+55139999988" } });
  assert.equal(r?.documento, null);
});

// extrairContatoChatwoot: entradas invalidas nunca lancam
caso("texto que nao e JSON devolve null", () => {
  assert.equal(c.extrairContatoChatwoot("texto que nao e json"), null);
});
caso("entradas estranhas devolvem null sem lancar", () => {
  for (const entrada of [null, undefined, 0, 42, true, [], "", "[1,2]", "null", "123", "{ invalido", { contact: null }, { contact: "x" }, {}]) {
    assert.equal(c.extrairContatoChatwoot(entrada), null, JSON.stringify(entrada));
  }
});

// montarConsultaCliente
caso("contato com cnpj gera documento e take=5", () => {
  const q = c.montarConsultaCliente({ nome: "Prefeitura", documento: "46639345000130", email: null, telefone: null });
  const p = new URLSearchParams(q);
  assert.equal(p.get("documento"), "46639345000130");
  assert.equal(p.get("take"), "5");
  assert.equal(p.get("nome"), null);
});
caso("documento tem prioridade sobre o nome", () => {
  const q = c.montarConsultaCliente({ nome: "Prefeitura de Teste", documento: "12345678909", email: null, telefone: null });
  assert.equal(new URLSearchParams(q).get("documento"), "12345678909");
  assert.equal(new URLSearchParams(q).get("nome"), null);
});
caso("so nome gera consulta por nome", () => {
  const q = c.montarConsultaCliente({ nome: "Prefeitura de Teste", documento: null, email: null, telefone: null });
  const p = new URLSearchParams(q);
  assert.equal(p.get("nome"), "Prefeitura de Teste");
  assert.equal(p.get("take"), "5");
});
caso("nome com acento e espaco e codificado", () => {
  const q = c.montarConsultaCliente({ nome: "Prefeitura de São Sebastião", documento: null, email: null, telefone: null });
  assert.equal(q.includes(" "), false);
  assert.equal(q.includes("ã"), false);
  assert.equal(new URLSearchParams(q).get("nome"), "Prefeitura de São Sebastião");
});
caso("nome com menos de 3 caracteres nao gera consulta", () => {
  assert.equal(c.montarConsultaCliente({ nome: "Ab", documento: null, email: null, telefone: null }), null);
});
caso("contato so com telefone gera consulta nula", () => {
  const contato = c.extrairContatoChatwoot({ contact: { phone_number: "+5512999990000" } });
  assert.notEqual(contato, null);
  assert.equal(c.montarConsultaCliente(contato), null);
});
caso("consulta de contato nulo e nula", () => {
  assert.equal(c.montarConsultaCliente(null), null);
  assert.equal(c.montarConsultaCliente(undefined), null);
});

// contatoDaMensagem
caso("source diferente do pai devolve null", () => {
  assert.equal(c.contatoDaMensagem({ source: outra, pai, data: { contact: { name: "Orgao" } } }), null);
});
caso("source igual ao pai e dado valido devolve o contato", () => {
  const r = c.contatoDaMensagem({ source: pai, pai, data: JSON.stringify({ contact: { name: "Orgao" } }) });
  assert.equal(r?.nome, "Orgao");
});
caso("source e pai indefinidos nunca sao iguais por acidente", () => {
  assert.equal(c.contatoDaMensagem({ source: undefined, pai: undefined, data: { contact: { name: "Orgao" } } }), null);
  assert.equal(c.contatoDaMensagem({ source: null, pai: null, data: { contact: { name: "Orgao" } } }), null);
  assert.equal(c.contatoDaMensagem({ source: undefined, pai, data: { contact: { name: "Orgao" } } }), null);
});
caso("origem correta mas data invalido ou sem contato util devolve null", () => {
  assert.equal(c.contatoDaMensagem({ source: pai, pai, data: "nao e json" }), null);
  assert.equal(c.contatoDaMensagem({ source: pai, pai, data: 42 }), null);
  assert.equal(c.contatoDaMensagem({ source: pai, pai, data: { conversation: { id: 1 } } }), null);
});
