// Checagem executavel das regras de comparacao, pedidos e envio da cotacao (Fase 61, plano 61-15).
// Requer Node >= 22.18 (type stripping de .ts). Uso: node apps/frontend/scripts/checar-cotacao-comparacao.mjs
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { register } from "node:module";

const [maior, menor] = process.versions.node.split(".").map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) {
  console.log("SKIP: requer Node >= 22.18 (type stripping)");
  process.exit(0);
}

// Os fontes usam imports sem extensao (resolucao do bundler); este gancho acrescenta .ts so para esta checagem.
register(
  "data:text/javascript," +
    encodeURIComponent(`
export async function resolve(especificador, contexto, proximo) {
  try {
    return await proximo(especificador, contexto);
  } catch (e) {
    if (e && e.code === "ERR_MODULE_NOT_FOUND" && /^\\.{1,2}\\//.test(especificador)) {
      return proximo(especificador + ".ts", contexto);
    }
    throw e;
  }
}`),
  import.meta.url,
);

const base = new URL("../src/app/cotacoes/", import.meta.url);
const c = await import(new URL("_shared/comparacao.ts", base).href);

let falhas = 0;
async function caso(nome, fn) {
  try {
    await fn();
    console.log(`OK ${nome}`);
  } catch (e) {
    falhas += 1;
    console.log(`FALHA ${nome}: ${e.message}`);
  }
}

const oferta = (fornecedorCodigo, precoUnitario, melhor = false) => ({ fornecedorCodigo, precoUnitario, melhor });

// ---------------------------------------------------------------------------------------------- rotuloCobertura
await caso("rotuloCobertura parcial: 8 de 10 itens", () => {
  assert.equal(c.rotuloCobertura({ itensCotados: 8, totalItens: 10 }), "8 de 10 itens");
});
await caso("rotuloCobertura completa: Todos os itens (10)", () => {
  assert.equal(c.rotuloCobertura({ itensCotados: 10, totalItens: 10 }), "Todos os itens (10)");
});
await caso("rotuloCobertura zero: Nenhum item cotado", () => {
  assert.equal(c.rotuloCobertura({ itensCotados: 0, totalItens: 10 }), "Nenhum item cotado");
});

// ---------------------------------------------------------------------------------------------- destaqueDaOferta
const item = { ofertas: [oferta("F01", "10.0000", true), oferta("F02", "10.00"), oferta("F03", "12.5000")] };
await caso("destaqueDaOferta: o vencedor e melhor", () => {
  assert.equal(c.destaqueDaOferta(item, "F01"), "melhor");
});
await caso("destaqueDaOferta: preco igual ao melhor (escalas diferentes) e empate", () => {
  assert.equal(c.destaqueDaOferta(item, "F02"), "empate");
});
await caso("destaqueDaOferta: preco maior e normal", () => {
  assert.equal(c.destaqueDaOferta(item, "F03"), "normal");
});
await caso("destaqueDaOferta: fornecedor sem oferta e sem", () => {
  assert.equal(c.destaqueDaOferta(item, "F09"), "sem");
  assert.equal(c.destaqueDaOferta({ ofertas: [] }, "F01"), "sem");
});
await caso("contarOfertas conta as ofertas dos itens", () => {
  assert.equal(c.contarOfertas([item, { ofertas: [] }, { ofertas: [oferta("F01", "1.00", true)] }]), 4);
  assert.equal(c.contarOfertas([]), 0);
});

// ---------------------------------------------------------------------------------------------- montarEscolhasManuais
await caso("montarEscolhasManuais ordena por item e descarta a escolha nula", () => {
  assert.deepEqual(c.montarEscolhasManuais({ I03: null, I02: "F01", I01: "F02" }), [
    { itemCodigo: "I01", fornecedorCodigo: "F02" },
    { itemCodigo: "I02", fornecedorCodigo: "F01" },
  ]);
});
await caso("montarEscolhasManuais com selecao vazia devolve []", () => {
  assert.deepEqual(c.montarEscolhasManuais({}), []);
  assert.deepEqual(c.montarEscolhasManuais({ I01: undefined, I02: "" }), []);
});
await caso("montarEscolhasManuais leva so codigos (duas chaves por escolha)", () => {
  const [e] = c.montarEscolhasManuais({ I01: "F01" });
  assert.deepEqual(Object.keys(e).sort(), ["fornecedorCodigo", "itemCodigo"]);
});

// ---------------------------------------------------------------------------------------------- podeGerarPedidos
await caso("podeGerarPedidos libera ABERTA e FECHADA com resposta aceita", () => {
  assert.equal(c.podeGerarPedidos({ statusCotacao: "ABERTA", respostasAceitas: 1 }).ok, true);
  assert.equal(c.podeGerarPedidos({ statusCotacao: "FECHADA", respostasAceitas: 3 }).ok, true);
});
await caso("podeGerarPedidos recusa sem resposta aceita, com motivo", () => {
  const r = c.podeGerarPedidos({ statusCotacao: "ABERTA", respostasAceitas: 0 });
  assert.equal(r.ok, false);
  assert.match(r.motivo, /Aceite/);
});
await caso("podeGerarPedidos recusa RASCUNHO e CANCELADA com motivo em portugues", () => {
  const r = c.podeGerarPedidos({ statusCotacao: "RASCUNHO", respostasAceitas: 5 });
  const x = c.podeGerarPedidos({ statusCotacao: "CANCELADA", respostasAceitas: 5 });
  assert.equal(r.ok, false);
  assert.equal(x.ok, false);
  assert.ok(r.motivo && x.motivo);
});
await caso("podeEnviarCotacao so com ABERTA; podeEnviarPedido com ABERTA ou FECHADA", () => {
  assert.equal(c.podeEnviarCotacao("ABERTA").ok, true);
  assert.equal(c.podeEnviarCotacao("FECHADA").ok, false);
  assert.equal(c.podeEnviarPedido("FECHADA").ok, true);
  assert.equal(c.podeEnviarPedido("CANCELADA").ok, false);
});

// ---------------------------------------------------------------------------------------------- podeEnviarPor
const fornecedor = { whatsappValido: true, emailValido: true };
await caso("podeEnviarPor com canal desligado devolve o motivo do servidor", () => {
  const r = c.podeEnviarPor({
    canalEstado: { ativo: false, motivo: "Falta COTACAO_SMTP_HOST." },
    fornecedor,
    canal: "email",
  });
  assert.deepEqual(r, { ok: false, motivo: "Falta COTACAO_SMTP_HOST." });
});
await caso("podeEnviarPor sem WhatsApp valido", () => {
  const r = c.podeEnviarPor({ canalEstado: { ativo: true }, fornecedor: { whatsappValido: false, emailValido: true }, canal: "chatwoot" });
  assert.equal(r.ok, false);
  assert.equal(r.motivo, "Fornecedor sem WhatsApp válido");
});
await caso("podeEnviarPor sem e-mail valido", () => {
  const r = c.podeEnviarPor({ canalEstado: { ativo: true }, fornecedor: { whatsappValido: true, emailValido: false }, canal: "email" });
  assert.equal(r.ok, false);
  assert.equal(r.motivo, "Fornecedor sem e-mail válido");
});
await caso("podeEnviarPor libera canal ativo com contato valido", () => {
  assert.equal(c.podeEnviarPor({ canalEstado: { ativo: true }, fornecedor, canal: "chatwoot" }).ok, true);
  assert.equal(c.podeEnviarPor({ canalEstado: { ativo: true }, fornecedor, canal: "email" }).ok, true);
});

// ---------------------------------------------------------------------------------------------- rotuloErroEnvio
await caso("rotuloErroEnvio mapeia os quatro codigos e o desconhecido", () => {
  assert.equal(c.rotuloErroEnvio("CANAL_INDISPONIVEL"), "Canal desligado ou não configurado");
  assert.equal(c.rotuloErroEnvio("CONTATO_AUSENTE"), "Fornecedor sem contato para este canal");
  assert.equal(c.rotuloErroEnvio("JA_ENVIADO"), "Já enviado antes (marque Reenviar)");
  assert.equal(c.rotuloErroEnvio("ENVIO_FALHOU"), "Falha no envio");
  assert.equal(c.rotuloErroEnvio("QUALQUER"), "Erro no envio");
  assert.equal(c.rotuloErroEnvio(null), "Erro no envio");
});

// ---------------------------------------------------------------------------------------------- textoResultadoEnvio
await caso("textoResultadoEnvio enviado", () => {
  assert.deepEqual(c.textoResultadoEnvio({ canal: "chatwoot", status: "enviado", avisos: [] }), ["WhatsApp: enviado"]);
});
await caso("textoResultadoEnvio erro usa o rotulo do codigo", () => {
  const [linha] = c.textoResultadoEnvio({ canal: "email", status: "erro", codigo: "ENVIO_FALHOU", avisos: [] });
  assert.equal(linha, "E-mail: erro - Falha no envio");
});
await caso("textoResultadoEnvio ignorado traz o motivo", () => {
  const [linha] = c.textoResultadoEnvio({ canal: "chatwoot", status: "ignorado", codigo: "JA_ENVIADO", mensagem: "Ja foi enviado.", avisos: [] });
  assert.match(linha, /não enviado - Ja foi enviado\./);
  const [outra] = c.textoResultadoEnvio({ canal: "chatwoot", status: "ignorado", codigo: "JA_ENVIADO", avisos: [] });
  assert.match(outra, /Já enviado antes/);
});
await caso("textoResultadoEnvio traduz os tres avisos da cotacao", () => {
  const linhas = c.textoResultadoEnvio({
    canal: "chatwoot",
    status: "enviado",
    avisos: ["link_indisponivel", "planilha_nao_enviada", "planilha_indisponivel"],
  });
  assert.ok(linhas.includes("WhatsApp: Enviado sem o link (APP_BASE_URL não configurada)"));
  assert.ok(linhas.includes("WhatsApp: A planilha não foi entregue; o texto e o link foram enviados"));
  assert.ok(linhas.includes("WhatsApp: Enviado sem a planilha"));
});
await caso("textoResultadoEnvio ignora aviso desconhecido (nunca mostra texto cru)", () => {
  const linhas = c.textoResultadoEnvio({ canal: "email", status: "enviado", avisos: ["+5512999999999"] });
  assert.deepEqual(linhas, ["E-mail: enviado"]);
});

// ---------------------------------------------------------------------------------------------- fila um a um
const fila = [
  { fornecedorId: "a", codigo: "F01", nome: "A", estado: "aguardando" },
  { fornecedorId: "b", codigo: "F02", nome: "B", estado: "aguardando" },
];
await caso("proximaFila devolve a primeira entrada aguardando ou null", () => {
  assert.equal(c.proximaFila(fila).fornecedorId, "a");
  assert.equal(c.proximaFila([]), null);
  assert.equal(c.proximaFila([{ fornecedorId: "a", estado: "enviado" }]), null);
});
await caso("iniciarEnvioFila devolve novo array e nao muta o original", () => {
  const nova = c.iniciarEnvioFila(fila, "a");
  assert.notEqual(nova, fila);
  assert.equal(nova[0].estado, "enviando");
  assert.equal(fila[0].estado, "aguardando");
});
await caso("iniciarEnvioFila lanca ao iniciar um segundo envio simultaneo", () => {
  const nova = c.iniciarEnvioFila(fila, "a");
  assert.throws(() => c.iniciarEnvioFila(nova, "b"), /em andamento/);
  assert.equal(nova.filter((e) => e.estado === "enviando").length, 1);
});
await caso("proximaFila nao libera outra entrada enquanto uma esta enviando", () => {
  assert.equal(c.proximaFila(c.iniciarEnvioFila(fila, "a")), null);
});
await caso("concluirEnvioFila libera a fila para a proxima confirmacao", () => {
  const feita = c.concluirEnvioFila(c.iniciarEnvioFila(fila, "a"), "a", "enviado");
  assert.equal(feita[0].estado, "enviado");
  assert.equal(c.proximaFila(feita).fornecedorId, "b");
});
await caso("pararFila cancela so o que aguardava", () => {
  const feita = c.concluirEnvioFila(c.iniciarEnvioFila(fila, "a"), "a", "erro");
  const parada = c.pararFila(feita);
  assert.deepEqual(parada.map((e) => e.estado), ["erro", "cancelado"]);
  assert.equal(c.proximaFila(parada), null);
});

// ---------------------------------------------------------------------------------------------- varreduras estaticas
function ler(rel) {
  const url = new URL(rel, base);
  return existsSync(url) ? readFileSync(url, "utf8") : null;
}

await caso("modulos compartilhados novos nao usam parseFloat, toFixed nem Number()", () => {
  for (const rel of ["_shared/comparacao.ts", "_shared/tipos-comparacao.ts"]) {
    const texto = ler(rel);
    assert.ok(texto, `${rel} existe`);
    assert.doesNotMatch(texto, /parseFloat|toFixed|\bNumber\(/, rel);
  }
});
await caso("comparacao.ts tem um unico import (o comparador de ./precos)", () => {
  const imports = ler("_shared/comparacao.ts").split("\n").filter((l) => l.startsWith("import"));
  assert.equal(imports.length, 1);
  assert.match(imports[0], /\.\/precos/);
});
await caso("componentes da comparacao nao fazem conta com dinheiro", () => {
  for (const rel of ["_componentes/comparacao-tabela.tsx", "_componentes/pedidos-painel.tsx"]) {
    const texto = ler(rel);
    if (texto === null) continue;
    assert.doesNotMatch(texto, /parseFloat|toFixed|\bNumber\(|\.reduce\(/, rel);
  }
});
await caso("dialogo de envio nao tem campo de destinatario (so ids, canais e confirmacao)", () => {
  for (const rel of ["_componentes/confirmar-envio.tsx", "_componentes/envio-painel.tsx"]) {
    const texto = ler(rel);
    if (texto === null) continue;
    assert.doesNotMatch(texto, /type="tel"|type="email"|name="telefone"|name="whatsapp"|name="email"/i, rel);
    assert.doesNotMatch(texto, /\btelefone\b/i, rel);
    assert.doesNotMatch(texto, /console\./, rel);
    assert.doesNotMatch(texto, /dangerouslySetInnerHTML/, rel);
  }
  const dialogo = ler("_componentes/confirmar-envio.tsx");
  if (dialogo !== null) {
    assert.doesNotMatch(dialogo, /type="text"|<textarea/i);
    assert.match(dialogo, /confirmar: true/);
  }
});

console.log(falhas === 0 ? "\nTudo certo." : `\n${falhas} falha(s).`);
process.exit(falhas === 0 ? 0 : 1);
