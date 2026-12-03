// Checagem executavel das funcoes puras de notas fiscais (Fase 47, D-10..D-12).
// Requer Node >= 22.18 (type stripping de .ts). Uso: node apps/frontend/scripts/checar-notas.mjs
import assert from "node:assert/strict";

const [maior, menor] = process.versions.node.split(".").map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) {
  console.log("SKIP: requer Node >= 22.18 (type stripping)");
  process.exit(0);
}

const n = await import(new URL("../src/app/contas-receber/_shared/notas-util.ts", import.meta.url).href);

function caso(nome, fn) {
  fn();
  console.log(`OK ${nome}`);
}

caso("LIMITE_NOTAS_ZIP e 50", () => {
  assert.equal(n.LIMITE_NOTAS_ZIP, 50);
});

caso("chaveNota gera a chave dos dois tipos (NF-e por idnota)", () => {
  assert.equal(n.chaveNota({ tipo: "NFS-e", id: 74 }), "nfse:74");
  assert.equal(n.chaveNota({ tipo: "NF-e", idnota: 701 }), "nfe:701");
});

caso("montarPayloadZip separa os tipos, remove repetidos e envia NF-e por idnota", () => {
  const payload = n.montarPayloadZip([
    { tipo: "NFS-e", id: 1 },
    { tipo: "NF-e", idnota: 701 },
    { tipo: "NFS-e", id: 1 },
    { tipo: "NFS-e", id: 2 },
    { tipo: "NF-e", idnota: 701 },
    { tipo: "NF-e", idnota: 702 },
  ]);
  assert.deepEqual(payload, {
    nfseIds: [1, 2],
    nfe: [{ idnota: 701 }, { idnota: 702 }],
  });
});

caso("rotuloModeloNota rotula NF-e (55), NFC-e (65) e outros modelos (D-18)", () => {
  assert.equal(n.rotuloModeloNota(55), "NF-e");
  assert.equal(n.rotuloModeloNota(65), "NFC-e");
  assert.equal(n.rotuloModeloNota(59), "Modelo 59");
  assert.equal(n.rotuloModeloNota(null), "Modelo —");
  assert.equal(n.rotuloModeloNota(undefined), "Modelo —");
});

caso("extrairNomeArquivo le filename entre aspas", () => {
  assert.equal(n.extrairNomeArquivo('attachment; filename="NFSe-239.xml"', "x"), "NFSe-239.xml");
});

caso("extrairNomeArquivo le filename* UTF-8", () => {
  assert.equal(n.extrairNomeArquivo("attachment; filename*=UTF-8''Relat%C3%B3rio.zip", "x"), "Relatório.zip");
});

caso("extrairNomeArquivo ignora diretorios (../../a/b.zip -> b.zip)", () => {
  assert.equal(n.extrairNomeArquivo('attachment; filename="../../a/b.zip"', "x"), "b.zip");
  assert.equal(n.extrairNomeArquivo('attachment; filename="C:\\temp\\c.pdf"', "x"), "c.pdf");
});

caso("extrairNomeArquivo remove caracteres de controle", () => {
  assert.equal(n.extrairNomeArquivo('attachment; filename="a\u0000b\nc.xml"', "x"), "abc.xml");
});

caso("extrairNomeArquivo com cabecalho nulo ou vazio devolve o padrao", () => {
  assert.equal(n.extrairNomeArquivo(null, "padrao.pdf"), "padrao.pdf");
  assert.equal(n.extrairNomeArquivo('attachment; filename=""', "padrao.pdf"), "padrao.pdf");
  assert.equal(n.extrairNomeArquivo('attachment; filename="../"', "padrao.pdf"), "padrao.pdf");
});

caso("mensagemErroDownload 404 com mensagem do backend e xmlIndisponivel", () => {
  const mensagem = n.mensagemErroDownload(404, { message: "XML indisponível para a NFS-e 239: sem XML salvo." });
  assert.ok(mensagem.includes("XML indisponível"));
  assert.equal(n.xmlIndisponivel(404, mensagem), true);
  assert.equal(n.xmlIndisponivel(500, mensagem), false);
  assert.equal(n.xmlIndisponivel(404, "Nota não encontrada."), false);
});

caso("mensagemErroDownload cobre 401, status 0, lista de mensagens e padroes", () => {
  assert.ok(n.mensagemErroDownload(401, null).includes("Sessão de administrador"));
  assert.equal(n.mensagemErroDownload(0, null), "Falha na conexão.");
  assert.equal(n.mensagemErroDownload(400, { message: ["a", "b"] }), "a; b");
  assert.equal(n.mensagemErroDownload(400, { error: "Selecione ao menos uma nota." }), "Selecione ao menos uma nota.");
  assert.equal(n.mensagemErroDownload(404, null), "Arquivo indisponível.");
  assert.equal(n.mensagemErroDownload(500, null), "Erro ao baixar (HTTP 500).");
});

caso("filtrarNotasExibicao filtra por tipo e busca sem acento", () => {
  const lista = [
    { tipo: "NFS-e", numero: "239", nomeCliente: "JOÃO LTDA", idclienteAthos: 10 },
    { tipo: "NF-e", numero: "4521", nomeCliente: "Maria Papelaria", idclienteAthos: 20 },
  ];
  const soNfe = n.filtrarNotasExibicao(lista, { tipo: "nfe", busca: "" });
  assert.deepEqual(soNfe.map((x) => x.numero), ["4521"]);
  const joao = n.filtrarNotasExibicao(lista, { tipo: "", busca: "joao" });
  assert.deepEqual(joao.map((x) => x.nomeCliente), ["JOÃO LTDA"]);
  assert.equal(n.filtrarNotasExibicao(lista, { tipo: "", busca: "4521" }).length, 1);
  assert.equal(n.filtrarNotasExibicao(lista, { tipo: "", busca: "20" }).length, 1);
  assert.equal(n.filtrarNotasExibicao(lista, { tipo: "nfse", busca: "maria" }).length, 0);
  assert.equal(n.filtrarNotasExibicao(lista, { tipo: "", busca: "" }).length, 2);
});

caso("filtrarNotasExibicao aceita nota com numero nulo", () => {
  const lista = [
    { tipo: "NF-e", numero: null, nomeCliente: "Sem cliente", idclienteAthos: 0 },
    { tipo: "NF-e", numero: "45533", nomeCliente: "Maria", idclienteAthos: 5 },
  ];
  assert.equal(n.filtrarNotasExibicao(lista, { tipo: "", busca: "" }).length, 2);
  assert.deepEqual(n.filtrarNotasExibicao(lista, { tipo: "nfe", busca: "45533" }).map((x) => x.numero), ["45533"]);
  assert.equal(n.filtrarNotasExibicao(lista, { tipo: "", busca: "sem cliente" }).length, 1);
});

caso("paginar 120 itens na pagina 3 com 50 por pagina devolve 20 itens e 3 paginas", () => {
  const lista = Array.from({ length: 120 }, (_, i) => i);
  const r = n.paginar(lista, 3, 50);
  assert.equal(r.itens.length, 20);
  assert.equal(r.totalPaginas, 3);
  assert.equal(r.pagina, 3);
});

caso("paginar leva pagina fora do intervalo para a mais proxima e aceita lista vazia", () => {
  const lista = Array.from({ length: 120 }, (_, i) => i);
  assert.equal(n.paginar(lista, 99, 50).pagina, 3);
  assert.equal(n.paginar(lista, 0, 50).pagina, 1);
  assert.equal(n.paginar(lista, Number.NaN, 50).pagina, 1);
  const vazia = n.paginar([], 5, 50);
  assert.deepEqual(vazia, { itens: [], totalPaginas: 1, pagina: 1 });
});

caso("formatarDataEmissao nao desloca data pura e trata nulos", () => {
  assert.equal(n.formatarDataEmissao("2026-11-13"), "13/11/2026");
  assert.equal(n.formatarDataEmissao(null), "—");
  assert.equal(n.formatarDataEmissao("lixo"), "—");
});

caso("lerNumeroNota aceita 1-15 digitos e rejeita o resto (D-06)", () => {
  assert.equal(n.lerNumeroNota("45533"), "45533");
  assert.equal(n.lerNumeroNota(" 45533 "), "45533");
  assert.equal(n.lerNumeroNota("123456789012345"), "123456789012345");
  for (const ruim of ["", null, undefined, "12a", "45.533", "-1", "0123456789012345"]) {
    assert.equal(n.lerNumeroNota(ruim), "");
  }
});

caso("normalizarRespostaNotas aplica padroes seguros (D-15)", () => {
  const vazio = { nfse: [], nfe: [], truncado: false, truncadoNfse: false, truncadoNfe: false, avisoNfe: null };
  assert.deepEqual(n.normalizarRespostaNotas(undefined), vazio);
  assert.deepEqual(n.normalizarRespostaNotas(null), vazio);
  assert.deepEqual(n.normalizarRespostaNotas({}), vazio);
  const completo = n.normalizarRespostaNotas({
    nfse: [{ id: 1 }],
    nfe: [{ idnota: 2 }],
    truncadoNfe: true,
    truncadoNfse: false,
    truncado: true,
    avisoNfe: "x",
  });
  assert.equal(completo.nfse.length, 1);
  assert.equal(completo.nfe.length, 1);
  assert.equal(completo.truncadoNfe, true);
  assert.equal(completo.truncadoNfse, false);
  assert.equal(completo.truncado, true);
  assert.equal(completo.avisoNfe, "x");
  const legado = n.normalizarRespostaNotas({ truncado: true });
  assert.equal(legado.truncadoNfse, true);
  assert.equal(legado.truncadoNfe, false);
  assert.equal(legado.truncado, true);
  const ruim = n.normalizarRespostaNotas({ nfse: "x", nfe: 3, avisoNfe: 5 });
  assert.deepEqual(ruim.nfse, []);
  assert.deepEqual(ruim.nfe, []);
  assert.equal(ruim.avisoNfe, null);
});

caso("textosTruncado separa NFS-e e NF-e e respeita o tipo (D-15)", () => {
  const ambos = { truncadoNfse: true, truncadoNfe: true };
  assert.deepEqual(n.textosTruncado(ambos, ""), [n.FRASE_LIMITE_NFSE, n.FRASE_LIMITE_NFE]);
  assert.deepEqual(n.textosTruncado(ambos, "nfe"), [n.FRASE_LIMITE_NFE]);
  assert.deepEqual(n.textosTruncado(ambos, "nfse"), [n.FRASE_LIMITE_NFSE]);
  assert.deepEqual(n.textosTruncado({ truncadoNfse: false, truncadoNfe: false }, ""), []);
  assert.ok(n.FRASE_LIMITE_NFSE.includes("NFS-e"));
  assert.ok(n.FRASE_LIMITE_NFE.includes("número da nota"));
});

caso("situacaoVisualNfe combina cancelada, temXml e sessao (D-16, D-17)", () => {
  const vazio = new Set();
  assert.deepEqual(n.situacaoVisualNfe({ idnota: 5, cancelada: true, temXml: true }, vazio), { cancelada: true, semXml: false });
  assert.deepEqual(n.situacaoVisualNfe({ idnota: 5, cancelada: false, temXml: false }, vazio), { cancelada: false, semXml: true });
  assert.deepEqual(n.situacaoVisualNfe({ idnota: 5, cancelada: false, temXml: true }, new Set([5])), { cancelada: false, semXml: true });
});

caso("ehNotaDaReceita so e true para origem adn", () => {
  assert.equal(n.ehNotaDaReceita({ origem: "adn" }), true);
  assert.equal(n.ehNotaDaReceita({ origem: "sistema" }), false);
  assert.equal(n.ehNotaDaReceita({}), false);
  assert.equal(n.ehNotaDaReceita({ origem: "ADN" }), false);
  assert.equal(n.ehNotaDaReceita({ origem: 1 }), false);
});

caso("clienteIdentificado: 0 nao e cliente, id positivo e", () => {
  assert.equal(n.clienteIdentificado({ idclienteAthos: 0 }), false);
  assert.equal(n.clienteIdentificado({ idclienteAthos: 12 }), true);
});

caso("mensagemBuscaReceita: sucesso com plural correto", () => {
  const um = n.mensagemBuscaReceita(200, { ok: true, resumo: { adn: { prestadorCriadas: 1, prestadorAtualizadas: 1 } } });
  assert.deepEqual(um, { tipo: "sucesso", texto: "Busca concluída: 1 nova, 1 atualizada." });
  const varias = n.mensagemBuscaReceita(200, { ok: true, resumo: { adn: { prestadorCriadas: 5, prestadorAtualizadas: 2 } } });
  assert.deepEqual(varias, { tipo: "sucesso", texto: "Busca concluída: 5 novas, 2 atualizadas." });
  const exemplo = n.mensagemBuscaReceita(200, { ok: true, resumo: { adn: { prestadorCriadas: 5, prestadorAtualizadas: 1 } } });
  assert.equal(exemplo.texto, "Busca concluída: 5 novas, 1 atualizada.");
});

caso("mensagemBuscaReceita: vinculo opcional e null nao quebram", () => {
  const com = n.mensagemBuscaReceita(200, {
    ok: true,
    resumo: { adn: { prestadorCriadas: 0, prestadorAtualizadas: 0 }, vinculo: { vinculadas: 2, sugestoes: 3 } },
  });
  assert.equal(com.tipo, "sucesso");
  assert.equal(
    com.texto,
    "Busca concluída: 0 novas, 0 atualizadas. 2 vinculada(s) ao título e 3 sugestão(ões) para revisar.",
  );
  const nulo = n.mensagemBuscaReceita(200, {
    ok: true,
    resumo: { adn: { prestadorCriadas: 1, prestadorAtualizadas: 0 }, vinculo: null },
  });
  assert.equal(nulo.texto, "Busca concluída: 1 nova, 0 atualizadas.");
});

caso("mensagemBuscaReceita: erros 409, 502 e outros; corpo invalido nunca lanca", () => {
  assert.deepEqual(n.mensagemBuscaReceita(409, null), {
    tipo: "erro",
    texto: "Já existe uma busca em andamento. Aguarde terminar.",
  });
  assert.deepEqual(n.mensagemBuscaReceita(502, { message: "x" }), {
    tipo: "erro",
    texto: "Não foi possível consultar a Receita agora. Tente novamente em alguns minutos.",
  });
  assert.deepEqual(n.mensagemBuscaReceita(500, undefined), {
    tipo: "erro",
    texto: "Falha ao buscar notas na Receita (HTTP 500).",
  });
  for (const ruim of [null, undefined, "x", 3, [], { resumo: 5 }, { resumo: { adn: null } }]) {
    const r = n.mensagemBuscaReceita(200, ruim);
    assert.ok(r.texto.length > 0);
    n.mensagemBuscaReceita(500, ruim);
  }
});

caso("normalizarRespostaNotas preserva origem, cancelada e tomadorNome", () => {
  const nota = { tipo: "NFS-e", id: 1, origem: "adn", cancelada: true, tomadorNome: "ENOTEC" };
  const r = n.normalizarRespostaNotas({ nfse: [nota] });
  assert.deepEqual(r.nfse[0], nota);
});
