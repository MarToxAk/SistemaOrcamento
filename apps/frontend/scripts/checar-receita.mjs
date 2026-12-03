// Checagem executavel das funcoes puras da revisao de vinculos e do status da busca na Receita (Fase 60, plano 60-06).
// Requer Node >= 22.18 (type stripping de .ts). Uso: node apps/frontend/scripts/checar-receita.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const [maior, menor] = process.versions.node.split(".").map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) {
  console.log("SKIP: requer Node >= 22.18 (type stripping)");
  process.exit(0);
}

const r = await import(new URL("../src/app/contas-receber/_shared/receita-util.ts", import.meta.url).href);

function caso(nome, fn) {
  fn();
  console.log(`OK ${nome}`);
}

const itemValido = (extra = {}) => ({
  id: 7,
  status: "pendente",
  motivo: "unico",
  criadoEm: "2026-12-03T10:00:00.000Z",
  idclienteAthos: 55,
  nomeCliente: "Maria Silva",
  nota: {
    id: 12,
    numero: "239",
    valor: 39,
    dataEmissao: "2026-12-01T15:00:00.000Z",
    tomadorNome: "Maria S.",
    tomadorDocumento: "12345678901",
  },
  titulo: { idcontareceber: 1234, valor: 39, vencimento: "2026-12-05" },
  ...extra,
});

// ---------- sugestoes ----------

caso("normalizarSugestoes devolve itens bem formados", () => {
  const lista = r.normalizarSugestoes({ itens: [itemValido()] });
  assert.equal(lista.length, 1);
  assert.equal(lista[0].id, 7);
  assert.equal(lista[0].nota.id, 12);
  assert.equal(lista[0].titulo.idcontareceber, 1234);
  assert.equal(lista[0].titulo.vencimento, "2026-12-05");
});

caso("normalizarSugestoes descarta malformados e corpos invalidos sem lancar", () => {
  assert.deepEqual(r.normalizarSugestoes(null), []);
  assert.deepEqual(r.normalizarSugestoes([itemValido()]), []);
  assert.deepEqual(r.normalizarSugestoes("texto"), []);
  assert.deepEqual(r.normalizarSugestoes({ itens: "x" }), []);
  const lista = r.normalizarSugestoes({
    itens: [
      itemValido({ id: "7" }),
      itemValido({ status: 3 }),
      itemValido({ nota: null }),
      itemValido({ nota: { id: "x" } }),
      itemValido({ titulo: { idcontareceber: "1" } }),
      null,
      42,
      itemValido({ id: 9 }),
    ],
  });
  assert.equal(lista.length, 1);
  assert.equal(lista[0].id, 9);
});

caso("normalizarSugestoes transforma campos opcionais ausentes em null", () => {
  const [item] = r.normalizarSugestoes({
    itens: [
      {
        id: 1,
        status: "pendente",
        nota: { id: 2 },
        titulo: { idcontareceber: 3 },
      },
    ],
  });
  assert.equal(item.motivo, null);
  assert.equal(item.nomeCliente, null);
  assert.equal(item.idclienteAthos, null);
  assert.equal(item.nota.numero, null);
  assert.equal(item.nota.valor, null);
  assert.equal(item.nota.dataEmissao, null);
  assert.equal(item.nota.tomadorNome, null);
  assert.equal(item.nota.tomadorDocumento, null);
  assert.equal(item.titulo.valor, null);
  assert.equal(item.titulo.vencimento, null);
});

caso("textoMotivo traduz os quatro motivos e cai em Revisar manualmente", () => {
  assert.equal(r.textoMotivo("unico"), "Único candidato");
  assert.equal(r.textoMotivo("varios_titulos"), "Vários títulos com valor parecido");
  assert.equal(r.textoMotivo("varios_clientes"), "Documento em mais de um cadastro");
  assert.equal(r.textoMotivo("data_distante"), "Valor confere, mas a data está distante");
  assert.equal(r.textoMotivo("qualquer"), "Revisar manualmente");
  assert.equal(r.textoMotivo(null), "Revisar manualmente");
  assert.equal(r.textoMotivo(undefined), "Revisar manualmente");
});

caso("diferencaValor calcula em centavos inteiros", () => {
  const base = r.normalizarSugestoes({ itens: [itemValido()] })[0];
  const com = (nota, titulo) => ({
    ...base,
    nota: { ...base.nota, valor: nota },
    titulo: { ...base.titulo, valor: titulo },
  });
  assert.equal(r.diferencaValor(com(100, 99.5)), 0.5);
  assert.equal(r.diferencaValor(com(100, 100)), 0);
  assert.equal(r.diferencaValor(com(0.3, 0.1 + 0.2)), 0);
  assert.equal(r.diferencaValor(com(99.5, 100)), 0.5);
  assert.equal(r.diferencaValor(com(null, 10)), 0);
  assert.equal(r.diferencaValor(com(10.07, 10)), 0.07);
});

caso("descricaoSugestao gera uma linha legivel e tolera nulos", () => {
  const item = r.normalizarSugestoes({ itens: [itemValido()] })[0];
  const texto = r.descricaoSugestao(item);
  assert.match(texto, /NFS-e 239 de 01\/12\/2026/);
  assert.match(texto, /R\$\s39,00/);
  assert.match(texto, /título 1234/);
  assert.match(texto, /vence 05\/12\/2026/);
  const vazio = r.descricaoSugestao({
    ...item,
    nota: { ...item.nota, numero: null, dataEmissao: null, valor: null },
    titulo: { ...item.titulo, valor: null, vencimento: null },
  });
  assert.equal(typeof vazio, "string");
  assert.match(vazio, /título 1234/);
  assert.ok(!/undefined|null|NaN/.test(vazio));
});

caso("mensagemAcaoSugestao cobre sucesso, 404, 409 e outros status", () => {
  assert.deepEqual(r.mensagemAcaoSugestao("confirmar", 200, { ok: true }), {
    tipo: "sucesso",
    texto: "Nota vinculada ao título.",
  });
  assert.equal(r.mensagemAcaoSugestao("rejeitar", 200, null).texto, "Sugestão descartada.");
  assert.equal(r.mensagemAcaoSugestao("desfazer", 200, null).texto, "Vínculo desfeito.");
  const nf = r.mensagemAcaoSugestao("confirmar", 404, null);
  assert.equal(nf.tipo, "erro");
  assert.equal(nf.texto, "Sugestão não encontrada. A lista foi atualizada.");
  const conflito = r.mensagemAcaoSugestao("confirmar", 409, { message: "Título já vinculado a outra nota." });
  assert.equal(conflito.tipo, "erro");
  assert.equal(conflito.texto, "Título já vinculado a outra nota.");
  assert.equal(
    r.mensagemAcaoSugestao("confirmar", 409, { message: "x".repeat(201) }).texto,
    "A situação mudou. A lista foi atualizada.",
  );
  assert.equal(r.mensagemAcaoSugestao("confirmar", 409, null).texto, "A situação mudou. A lista foi atualizada.");
  assert.equal(r.mensagemAcaoSugestao("confirmar", 500, null).texto, "Não foi possível concluir a ação (HTTP 500).");
  assert.equal(r.mensagemAcaoSugestao("desfazer", 502, { error: "x" }).tipo, "erro");
});

// ---------- status da busca ----------

const statusValido = (extra = {}) => ({
  emAndamento: false,
  jobAtivo: true,
  sugestoesPendentes: 3,
  adn: {
    ultimaExecucaoEm: "2026-12-03T07:10:00.000Z",
    ultimoErro: null,
    resumo: { prestadorCriadas: 5, prestadorAtualizadas: 1 },
    ultimoNsu: "123",
  },
  vinculo: {
    ultimaExecucaoEm: "2026-12-03T07:10:05.000Z",
    ultimoErro: null,
    resumo: { vinculadas: 2 },
  },
  nfe: null,
  ...extra,
});

caso("normalizarStatusBusca le o corpo valido com tipos seguros", () => {
  const s = r.normalizarStatusBusca(statusValido());
  assert.equal(s.emAndamento, false);
  assert.equal(s.jobAtivo, true);
  assert.equal(s.sugestoesPendentes, 3);
  assert.ok(s.ultimaExecucaoEm instanceof Date);
  assert.equal(s.novas, 5);
  assert.equal(s.atualizadas, 1);
  assert.equal(s.ultimoErro, null);
  assert.equal(s.vinculadas, 2);
  assert.equal(s.nfe, null);
});

caso("normalizarStatusBusca saneia numeros e datas invalidos", () => {
  const s = r.normalizarStatusBusca(
    statusValido({
      sugestoesPendentes: -4,
      adn: {
        ultimaExecucaoEm: "nao-e-data",
        ultimoErro: "falha qualquer",
        resumo: { prestadorCriadas: "x", prestadorAtualizadas: 2.7 },
      },
      vinculo: null,
    }),
  );
  assert.equal(s.sugestoesPendentes, 0);
  assert.equal(s.ultimaExecucaoEm, null);
  assert.equal(s.novas, 0);
  assert.equal(s.atualizadas, 2);
  assert.equal(s.vinculadas, 0);
  assert.notEqual(s.ultimoErro, null);
});

caso("normalizarStatusBusca devolve null para corpo invalido", () => {
  assert.equal(r.normalizarStatusBusca(null), null);
  assert.equal(r.normalizarStatusBusca("x"), null);
  assert.equal(r.normalizarStatusBusca([]), null);
  assert.equal(r.normalizarStatusBusca({ error: "falha" }), null);
});

caso("normalizarStatusBusca le o bloco nfe quando ligado e ignora quando malformado", () => {
  const futuro = new Date(Date.now() + 3600_000).toISOString();
  const s = r.normalizarStatusBusca(
    statusValido({
      nfe: {
        ambiente: "homologacao",
        ultimaExecucaoEm: "2026-12-03T07:10:00.000Z",
        esperaAte: futuro,
        ultimoErro: null,
        resumo: { entradasCriadas: 4, resumosPendentesCiencia: 2 },
      },
    }),
  );
  assert.ok(s.nfe.esperaAte instanceof Date);
  assert.equal(s.nfe.novas, 4);
  assert.equal(s.nfe.pendentesCiencia, 2);
  assert.equal(s.nfe.falhou, false);
  assert.equal(r.normalizarStatusBusca(statusValido({ nfe: { ultimoErro: "boom" } })).nfe.falhou, true);
  assert.equal(r.normalizarStatusBusca(statusValido({ nfe: "x" })).nfe, null);
  assert.equal(r.normalizarStatusBusca(statusValido({ nfe: [] })).nfe, null);
  const semResumo = r.normalizarStatusBusca(statusValido({ nfe: { esperaAte: "lixo", ultimoErro: null } }));
  assert.equal(semResumo.nfe.esperaAte, null);
  assert.equal(semResumo.nfe.novas, 0);
});

caso("linhaStatusBusca sem execucao", () => {
  const s = r.normalizarStatusBusca(
    statusValido({ adn: null, vinculo: null, sugestoesPendentes: 0, jobAtivo: false }),
  );
  assert.equal(r.linhaStatusBusca(s), "Ainda não houve busca na Receita.");
});

caso("linhaStatusBusca com execucao, plural e fuso de Sao Paulo", () => {
  const s = r.normalizarStatusBusca(
    statusValido({
      adn: { ultimaExecucaoEm: "2026-12-03T07:10:00.000Z", ultimoErro: null, resumo: { prestadorCriadas: 5, prestadorAtualizadas: 1 } },
      sugestoesPendentes: 0,
      jobAtivo: false,
    }),
  );
  assert.equal(r.linhaStatusBusca(s), "Última busca: 03/12/2026 04:10 — 5 novas, 1 atualizada.");
  const um = r.normalizarStatusBusca(
    statusValido({
      adn: { ultimaExecucaoEm: "2026-12-03T07:10:00.000Z", ultimoErro: null, resumo: { prestadorCriadas: 1, prestadorAtualizadas: 3 } },
      sugestoesPendentes: 0,
      jobAtivo: false,
    }),
  );
  assert.equal(r.linhaStatusBusca(um), "Última busca: 03/12/2026 04:10 — 1 nova, 3 atualizadas.");
});

caso("linhaStatusBusca acrescenta sugestoes, job ativo, andamento e erro sem vazar o texto", () => {
  const completo = r.linhaStatusBusca(r.normalizarStatusBusca(statusValido()));
  assert.ok(completo.includes(" 3 sugestões para revisar."));
  assert.ok(completo.includes(" Busca automática diária ativa."));
  assert.ok(!completo.includes("Busca em andamento"));
  const uma = r.linhaStatusBusca(r.normalizarStatusBusca(statusValido({ sugestoesPendentes: 1 })));
  assert.ok(uma.includes(" 1 sugestão para revisar."));
  const andando = r.linhaStatusBusca(r.normalizarStatusBusca(statusValido({ emAndamento: true })));
  assert.ok(andando.includes(" Busca em andamento..."));
  const segredo = "SEGREDO-INTERNO-XYZ";
  const comErro = r.linhaStatusBusca(
    r.normalizarStatusBusca(
      statusValido({
        adn: { ultimaExecucaoEm: "2026-12-03T07:10:00.000Z", ultimoErro: segredo, resumo: { prestadorCriadas: 0, prestadorAtualizadas: 0 } },
      }),
    ),
  );
  assert.ok(comErro.includes(" A última tentativa falhou."));
  assert.ok(!comErro.includes(segredo));
});

caso("linhaStatusBusca mostra a NF-e so quando ha bloco nfe", () => {
  const sem = r.linhaStatusBusca(r.normalizarStatusBusca(statusValido()));
  assert.ok(!sem.includes("NF-e"));
  const nfe = (extra) => ({
    ambiente: "producao",
    ultimaExecucaoEm: "2026-12-03T07:10:00.000Z",
    esperaAte: null,
    ultimoErro: null,
    resumo: { entradasCriadas: 0, resumosPendentesCiencia: 0 },
    ...extra,
  });
  const novas = r.linhaStatusBusca(
    r.normalizarStatusBusca(statusValido({ nfe: nfe({ resumo: { entradasCriadas: 4 } }) })),
  );
  assert.ok(novas.includes(" NF-e: 4 novas."));
  const uma = r.linhaStatusBusca(
    r.normalizarStatusBusca(statusValido({ nfe: nfe({ resumo: { entradasCriadas: 1 } }) })),
  );
  assert.ok(uma.includes(" NF-e: 1 nova."));
  const zero = r.linhaStatusBusca(r.normalizarStatusBusca(statusValido({ nfe: nfe() })));
  assert.ok(!zero.includes("NF-e: 0"));
  // 2099-12-03T15:30:00Z = 12:30 em Sao Paulo (UTC-3)
  const espera = r.linhaStatusBusca(
    r.normalizarStatusBusca(statusValido({ nfe: nfe({ esperaAte: "2099-12-03T15:30:00.000Z" }) })),
  );
  assert.ok(espera.includes(" NF-e: nova consulta liberada às 12:30."));
  const passado = r.linhaStatusBusca(
    r.normalizarStatusBusca(statusValido({ nfe: nfe({ esperaAte: "2020-01-01T00:00:00.000Z" }) })),
  );
  assert.ok(!passado.includes("liberada"));
  const falhou = r.linhaStatusBusca(
    r.normalizarStatusBusca(statusValido({ nfe: nfe({ ultimoErro: "SEGREDO-NFE" }) })),
  );
  assert.ok(falhou.includes(" A última consulta de NF-e falhou."));
  assert.ok(!falhou.includes("SEGREDO-NFE"));
});

// ---------- rotas (checagem estatica, T-60-25/T-60-26) ----------

const ROTAS = {
  status: "../src/app/api/cobranca/notas/buscar-receita/status/route.ts",
  listar: "../src/app/api/cobranca/notas/sugestoes-vinculo/route.ts",
  acao: "../src/app/api/cobranca/notas/sugestoes-vinculo/[id]/[acao]/route.ts",
};

function lerRota(chave) {
  return readFileSync(new URL(ROTAS[chave], import.meta.url), "utf8");
}

for (const chave of Object.keys(ROTAS)) {
  caso(`rota ${chave}: requireAdminSession antes do primeiro backendFetch`, () => {
    const src = lerRota(chave);
    const auth = src.indexOf("requireAdminSession(req)");
    const chamada = src.indexOf("backendFetch(");
    assert.ok(auth >= 0, "sem requireAdminSession(req)");
    assert.ok(chamada >= 0, "sem backendFetch");
    assert.ok(auth < chamada, "requireAdminSession deve vir antes de backendFetch");
  });

  caso(`rota ${chave}: nenhum corpo da requisicao e repassado ao backend`, () => {
    const src = lerRota(chave);
    assert.ok(!/req\.(json|text|formData|arrayBuffer)\s*\(/.test(src), "repassa corpo da requisicao");
  });
}

caso("rota acao: lista branca fechada de acoes e id so com digitos", () => {
  const src = lerRota("acao");
  assert.ok(/\["confirmar",\s*"rejeitar",\s*"desfazer"\]/.test(src), "lista de acoes fora do padrao");
  assert.ok(src.includes("/^\\d{1,10}$/"), "regex de id ausente");
  assert.ok(src.includes('method: "POST"'));
});

caso("rota listar: so repassa status pendente ou automatica", () => {
  const src = lerRota("listar");
  assert.ok(src.includes('"pendente"') && src.includes('"automatica"'));
});

console.log("Todas as checagens de receita passaram.");
