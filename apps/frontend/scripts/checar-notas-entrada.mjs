// Checagem executavel das notas de entrada (Fase 60, plano 60-08): funcoes puras e contrato dos proxies.
// Requer Node >= 22.18 (type stripping de .ts). Uso: node apps/frontend/scripts/checar-notas-entrada.mjs
import assert from "node:assert/strict";
import fs from "node:fs";

const [maior, menor] = process.versions.node.split(".").map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) {
  console.log("SKIP: requer Node >= 22.18 (type stripping)");
  process.exit(0);
}

const n = await import(new URL("../src/app/notas-entrada/notas-entrada-util.ts", import.meta.url).href);

function caso(nome, fn) {
  fn();
  console.log(`OK ${nome}`);
}

const base = {
  id: 1,
  tipo: "nfse",
  numero: "239",
  serie: "1",
  emitenteDocumento: "12345678000199",
  emitenteNome: "ENOTEC",
  dataEmissao: "2026-12-01T12:00:00.000Z",
  valorTotal: 150.5,
  cienciaStatus: null,
  cancelada: false,
  xmlCompleto: true,
};

caso("normalizarRespostaEntradas mantem so itens bem formados", () => {
  const r = n.normalizarRespostaEntradas({
    itens: [
      base,
      { ...base, id: "x" },
      { ...base, id: 2, tipo: "outro" },
      null,
      "texto",
      { ...base, id: 3, tipo: "nfe", valorTotal: "abc", cienciaStatus: "pendente", cancelada: 1, xmlCompleto: undefined },
    ],
    total: 9,
    truncado: true,
  });
  assert.equal(r.itens.length, 2);
  assert.equal(r.itens[0].id, 1);
  assert.equal(r.itens[0].valorTotal, 150.5);
  assert.equal(r.itens[0].cienciaStatus, null);
  assert.equal(r.itens[1].id, 3);
  assert.equal(r.itens[1].valorTotal, null);
  assert.equal(r.itens[1].cienciaStatus, "pendente");
  assert.equal(r.itens[1].cancelada, false);
  assert.equal(r.itens[1].xmlCompleto, false);
  assert.equal(r.total, 9);
  assert.equal(r.truncado, true);
});

caso("normalizarRespostaEntradas tolera corpo invalido", () => {
  for (const corpo of [null, undefined, "x", 5, [], { itens: "x" }]) {
    assert.deepEqual(n.normalizarRespostaEntradas(corpo), {
      itens: [],
      manifestacao: { disponivel: false, motivo: "Manifestação indisponível.", ambiente: null },
      total: 0,
      truncado: false,
    });
  }
});

caso("normalizarRespostaEntradas: campos de manifestacao com defaults e bloco da loja", () => {
  const r = n.normalizarRespostaEntradas({
    itens: [
      base,
      {
        ...base,
        id: 2,
        tipo: "nfe",
        origem: "sefaz-hom",
        manifestacaoTipo: "nao_realizada",
        manifestacaoStatus: "erro",
        manifestacaoUltimoErro: "cStat 489: x",
        podeManifestar: true,
        motivoSemManifestar: null,
      },
      { ...base, id: 3, manifestacaoTipo: "ciencia", manifestacaoStatus: "qualquer", podeManifestar: "sim", motivoSemManifestar: 5 },
    ],
    manifestacao: { disponivel: true, motivo: "", ambiente: "homologacao", cnpj: "62391927000157" },
    total: 3,
    truncado: false,
  });
  // payload antigo: tudo nulo e botoes sem permissao
  assert.equal(r.itens[0].origem, null);
  assert.equal(r.itens[0].manifestacaoTipo, null);
  assert.equal(r.itens[0].manifestacaoStatus, null);
  assert.equal(r.itens[0].manifestacaoUltimoErro, null);
  assert.equal(r.itens[0].podeManifestar, false);
  assert.equal(r.itens[0].motivoSemManifestar, null);
  assert.equal(r.itens[1].origem, "sefaz-hom");
  assert.equal(r.itens[1].manifestacaoTipo, "nao_realizada");
  assert.equal(r.itens[1].manifestacaoStatus, "erro");
  assert.equal(r.itens[1].manifestacaoUltimoErro, "cStat 489: x");
  assert.equal(r.itens[1].podeManifestar, true);
  // valores fora da lista fechada viram nulo / falso
  assert.equal(r.itens[2].manifestacaoTipo, null);
  assert.equal(r.itens[2].manifestacaoStatus, null);
  assert.equal(r.itens[2].podeManifestar, false);
  assert.equal(r.itens[2].motivoSemManifestar, null);
  // o bloco da loja so carrega os tres campos conhecidos
  assert.deepEqual(r.manifestacao, { disponivel: true, motivo: "", ambiente: "homologacao" });
  assert.deepEqual(n.normalizarRespostaEntradas({ itens: [], manifestacao: { disponivel: "sim" } }).manifestacao, {
    disponivel: false,
    motivo: "Manifestação indisponível.",
    ambiente: null,
  });
  assert.equal(n.normalizarRespostaEntradas({ itens: [] }).manifestacao.disponivel, false);
});

caso("montarQueryEntradas monta na ordem fixa", () => {
  assert.equal(
    n.montarQueryEntradas({ tipo: "nfe", de: "2026-12-01", ate: "2026-12-31", busca: "ENOTEC", canceladas: true }),
    "tipo=nfe&de=2026-12-01&ate=2026-12-31&busca=ENOTEC&incluirCanceladas=true",
  );
});

caso("montarQueryEntradas omite o invalido e fora da lista branca", () => {
  assert.equal(n.montarQueryEntradas({ tipo: "x", de: "01/12/2026", ate: "2026-12-1", busca: "a", canceladas: false }), "");
  assert.equal(n.montarQueryEntradas({ busca: "a".repeat(61) }), "");
  assert.equal(n.montarQueryEntradas({ busca: "  ab  " }), "busca=ab");
  assert.equal(n.montarQueryEntradas({ busca: "a b&c" }), "busca=a%20b%26c");
  assert.equal(n.montarQueryEntradas({ tipo: "nfse" }), "tipo=nfse");
  assert.equal(n.montarQueryEntradas({ evil: "1", limite: 9 }), "");
  assert.equal(n.montarQueryEntradas({}), "");
});

caso("situacaoEntrada: cancelada e somente resumo", () => {
  assert.deepEqual(n.situacaoEntrada({ ...base, cancelada: true }), [{ rotulo: "Cancelada", classe: "pa-pill-danger" }]);
  assert.deepEqual(n.situacaoEntrada({ ...base, xmlCompleto: false }), [
    { rotulo: "Somente resumo", classe: "pa-pill-warning" },
  ]);
  assert.deepEqual(n.situacaoEntrada(base), []);
});

caso("situacaoEntrada: ciencia so para NF-e", () => {
  const nfe = { ...base, tipo: "nfe" };
  assert.deepEqual(n.situacaoEntrada({ ...nfe, cienciaStatus: "pendente" }), [
    { rotulo: "Ciência pendente", classe: "pa-pill-warning" },
  ]);
  assert.deepEqual(n.situacaoEntrada({ ...nfe, cienciaStatus: "enviada" }), [
    { rotulo: "Ciência registrada", classe: "pa-pill-success" },
  ]);
  assert.deepEqual(n.situacaoEntrada({ ...nfe, cienciaStatus: "erro" }), [
    { rotulo: "Ciência com erro", classe: "pa-pill-danger" },
  ]);
  assert.deepEqual(n.situacaoEntrada({ ...base, cienciaStatus: "pendente" }), []);
  assert.deepEqual(n.situacaoEntrada({ ...nfe, cienciaStatus: "pendente", xmlCompleto: false }), [
    { rotulo: "Somente resumo", classe: "pa-pill-warning" },
    { rotulo: "Ciência pendente", classe: "pa-pill-warning" },
  ]);
});

caso("podeBaixarEntrada so com XML completo", () => {
  assert.equal(n.podeBaixarEntrada(base), true);
  assert.equal(n.podeBaixarEntrada({ ...base, xmlCompleto: false }), false);
});

caso("nomePadraoEntrada saneia o numero", () => {
  assert.equal(n.nomePadraoEntrada(base, "xml"), "Entrada-NFSe-239.xml");
  assert.equal(n.nomePadraoEntrada({ ...base, tipo: "nfe", numero: "12345" }, "pdf"), "Entrada-NFe-12345.pdf");
  assert.equal(n.nomePadraoEntrada({ ...base, numero: "../a b/9" }, "xml"), "Entrada-NFSe-ab9.xml");
  assert.equal(n.nomePadraoEntrada({ ...base, id: 77, numero: null }, "xml"), "Entrada-77.xml");
  assert.equal(n.nomePadraoEntrada({ ...base, id: 78, numero: "///" }, "pdf"), "Entrada-78.pdf");
});

// --- Manifestacao conclusiva (quick 261212-cmy) ---
const nfe = {
  ...base,
  tipo: "nfe",
  origem: "sefaz",
  manifestacaoTipo: null,
  manifestacaoStatus: null,
  manifestacaoUltimoErro: null,
  podeManifestar: true,
  motivoSemManifestar: null,
};
const lojaOk = { disponivel: true, motivo: "", ambiente: "producao" };
const lojaOff = { disponivel: false, motivo: "A manifestação do destinatário está desligada nesta loja.", ambiente: "producao" };

caso("OPCOES_MANIFESTACAO lista exatamente as tres respostas", () => {
  assert.deepEqual(n.OPCOES_MANIFESTACAO, [
    { rotulo: "Confirmar", tipo: "confirmacao" },
    { rotulo: "Desconheço", tipo: "desconhecimento" },
    { rotulo: "Não realizada", tipo: "nao_realizada" },
  ]);
  assert.equal(n.JUSTIFICATIVA_MIN, 15);
  assert.equal(n.JUSTIFICATIVA_MAX, 255);
});

caso("normalizarJustificativa e validarJustificativa espelham o backend", () => {
  assert.equal(n.normalizarJustificativa("Mercadoria não recebida"), "Mercadoria nao recebida");
  assert.equal(n.normalizarJustificativa("  a\tb\nc  😀  d  "), "a b c d");
  assert.equal(n.normalizarJustificativa(undefined), "");
  assert.equal(n.normalizarJustificativa(12), "");
  const ok = n.validarJustificativa("Mercadoria não recebida");
  assert.deepEqual(ok, { ok: true, texto: "Mercadoria nao recebida" });
  assert.equal("Mercadoria nao recebida".length, 23);
  assert.equal(n.validarJustificativa("a".repeat(15)).ok, true);
  assert.equal(n.validarJustificativa("a".repeat(255)).ok, true);
  for (const ruim of ["a".repeat(14), "a".repeat(256), "", "   abc   ", `${" ".repeat(10)}${"a".repeat(10)}${"😀".repeat(10)}`, 42]) {
    const r = n.validarJustificativa(ruim);
    assert.equal(r.ok, false);
    assert.match(r.mensagem, /15 a 255 caracteres/);
  }
});

caso("montarCorpoManifestacao: so tipo, ou tipo + justificativa aparada para nao_realizada", () => {
  assert.deepEqual(n.montarCorpoManifestacao("confirmacao"), { tipo: "confirmacao" });
  assert.deepEqual(n.montarCorpoManifestacao("desconhecimento", "ignorada"), { tipo: "desconhecimento" });
  assert.deepEqual(n.montarCorpoManifestacao("nao_realizada", "  Mercadoria não recebida  "), {
    tipo: "nao_realizada",
    justificativa: "Mercadoria não recebida",
  });
  assert.equal(n.montarCorpoManifestacao("ciencia"), null);
  assert.equal(n.montarCorpoManifestacao(undefined), null);
  assert.equal(n.montarCorpoManifestacao("nao_realizada"), null);
});

caso("acoesManifestacao: NFS-e e cancelada escondem tudo", () => {
  const nada = { botoes: false, habilitado: false, motivo: null, selo: null, ultimoErro: null };
  assert.deepEqual(n.acoesManifestacao({ ...nfe, tipo: "nfse" }, lojaOk), nada);
  assert.deepEqual(n.acoesManifestacao({ ...nfe, cancelada: true }, lojaOk), nada);
});

caso("acoesManifestacao: registrada esconde os botoes e mostra o selo", () => {
  const mostra = (tipo) => n.acoesManifestacao({ ...nfe, manifestacaoStatus: "registrada", manifestacaoTipo: tipo }, lojaOk);
  assert.deepEqual(mostra("confirmacao").selo, { rotulo: "Confirmada", classe: "pa-pill-success" });
  assert.deepEqual(mostra("desconhecimento").selo, { rotulo: "Desconhecida", classe: "pa-pill-danger" });
  assert.deepEqual(mostra("nao_realizada").selo, { rotulo: "Não realizada", classe: "pa-pill-warning" });
  assert.equal(mostra("confirmacao").botoes, false);
  assert.equal(n.acoesManifestacao({ ...nfe, manifestacaoStatus: "registrada", manifestacaoTipo: "confirmacao" }, lojaOff).botoes, false);
});

caso("acoesManifestacao: enviando, loja indisponivel, nota bloqueada e habilitado", () => {
  const enviando = n.acoesManifestacao({ ...nfe, manifestacaoStatus: "enviando", podeManifestar: false }, lojaOk);
  assert.deepEqual(
    { b: enviando.botoes, h: enviando.habilitado, m: enviando.motivo, s: enviando.selo?.classe },
    { b: true, h: false, m: "Envio em andamento.", s: "pa-pill-warning" },
  );

  const off = n.acoesManifestacao({ ...nfe, podeManifestar: false }, lojaOff);
  assert.deepEqual({ b: off.botoes, h: off.habilitado, m: off.motivo }, { b: true, h: false, m: lojaOff.motivo });

  const bloq = n.acoesManifestacao({ ...nfe, podeManifestar: false, motivoSemManifestar: "Esta nota é de outro ambiente." }, lojaOk);
  assert.deepEqual({ b: bloq.botoes, h: bloq.habilitado, m: bloq.motivo }, { b: true, h: false, m: "Esta nota é de outro ambiente." });

  const livre = n.acoesManifestacao(nfe, lojaOk);
  assert.deepEqual(livre, { botoes: true, habilitado: true, motivo: null, selo: null, ultimoErro: null });

  const erro = n.acoesManifestacao({ ...nfe, manifestacaoStatus: "erro", manifestacaoUltimoErro: "cStat 489: x" }, lojaOk);
  assert.equal(erro.habilitado, true);
  assert.equal(erro.ultimoErro, "cStat 489: x");
});

caso("situacaoEntrada: selo da manifestacao e selo Homologacao, sem mudar os anteriores", () => {
  assert.deepEqual(n.situacaoEntrada({ ...nfe, manifestacaoStatus: "registrada", manifestacaoTipo: "confirmacao" }), [
    { rotulo: "Confirmada", classe: "pa-pill-success" },
  ]);
  assert.deepEqual(n.situacaoEntrada({ ...nfe, cienciaStatus: "enviada", manifestacaoStatus: "registrada", manifestacaoTipo: "nao_realizada" }), [
    { rotulo: "Ciência registrada", classe: "pa-pill-success" },
    { rotulo: "Não realizada", classe: "pa-pill-warning" },
  ]);
  assert.deepEqual(n.situacaoEntrada({ ...nfe, manifestacaoStatus: "erro" }), []);
  assert.deepEqual(n.situacaoEntrada({ ...nfe, origem: "sefaz-hom" }), [{ rotulo: "Homologação", classe: "pa-pill-warning" }]);
  assert.deepEqual(n.situacaoEntrada({ ...base, origem: "adn" }), []);
});

caso("mensagemErroManifestacao: message do Nest antes de error, depois texto padrao", () => {
  assert.equal(n.mensagemErroManifestacao(0, null), "Falha na conexão.");
  assert.equal(n.mensagemErroManifestacao(401, { error: "x" }), "Sessão de administrador necessária.");
  assert.equal(n.mensagemErroManifestacao(422, { message: "A SEFAZ rejeitou o evento: cStat 489", error: "Unprocessable" }), "A SEFAZ rejeitou o evento: cStat 489");
  assert.equal(n.mensagemErroManifestacao(400, { message: ["a", "", "b"], error: "Bad Request" }), "a; b");
  assert.equal(n.mensagemErroManifestacao(502, { error: "Falha ao conectar no backend." }), "Falha ao conectar no backend.");
  assert.equal(n.mensagemErroManifestacao(500, null), "Erro ao enviar a manifestação (HTTP 500).");
  assert.equal(n.mensagemErroManifestacao(500, { message: "   " }), "Erro ao enviar a manifestação (HTTP 500).");
});

caso("montarPayloadZipEntrada: so ids inteiros positivos sem repeticao", () => {
  assert.equal(n.LIMITE_NOTAS_ZIP_ENTRADA, 50);
  assert.deepEqual(n.montarPayloadZipEntrada([3, 1, 3, 0, -2, 1.5, "7", null, 2147483648, 2]), { ids: [3, 1, 2] });
  assert.deepEqual(n.montarPayloadZipEntrada([]), { ids: [] });
  assert.deepEqual(n.montarPayloadZipEntrada(undefined), { ids: [] });
});

// --- Contrato estatico dos proxies (Task 2) ---
const ROTA_LISTA = new URL("../src/app/api/cobranca/notas-entrada/route.ts", import.meta.url);
const ROTA_ARQUIVO = new URL("../src/app/api/cobranca/notas-entrada/[id]/[arquivo]/route.ts", import.meta.url);

function ler(url) {
  assert.ok(fs.existsSync(url), `arquivo inexistente: ${url.pathname}`);
  return fs.readFileSync(url, "utf8");
}

caso("proxies: requireAdminSession antes de backendFetch", () => {
  for (const url of [ROTA_LISTA, ROTA_ARQUIVO]) {
    const t = ler(url);
    const sessao = t.indexOf("requireAdminSession(");
    const backend = t.indexOf("backendFetch(");
    assert.ok(sessao >= 0 && backend >= 0 && sessao < backend, `ordem invalida em ${url.pathname}`);
    assert.ok(!/req\.(json|text|formData)/.test(t), `GET nao le corpo: ${url.pathname}`);
  }
});

caso("proxy de arquivo: id so digitos e arquivo xml|pdf", () => {
  const t = ler(ROTA_ARQUIVO);
  assert.ok(t.includes("/^\\d{1,10}$/"), "regex de id");
  assert.ok(/\["xml",\s*"pdf"\]/.test(t), "lista fechada xml/pdf");
  assert.ok(t.includes("application/pdf") && t.includes("application/xml; charset=utf-8"), "content types");
});

caso("proxy de lista: lista branca fechada de parametros", () => {
  const t = ler(ROTA_LISTA);
  for (const p of ["tipo", "de", "ate", "busca", "incluirCanceladas", "limite"]) {
    assert.ok(t.includes(`"${p}"`), `parametro ${p}`);
  }
  assert.ok(!/forEach|\.entries\(\)|Object\.fromEntries/.test(t), "nao repassa parametros em bloco");
});

// --- Proxies que leem o corpo JSON (quick 261212-cmy): fora do loop de proxies GET ---
const ROTA_MANIFESTACAO = new URL("../src/app/api/cobranca/notas-entrada/[id]/manifestacao/route.ts", import.meta.url);
const ROTA_ZIP = new URL("../src/app/api/cobranca/notas-entrada/zip/route.ts", import.meta.url);

caso("proxies POST: requireAdminSession antes de backendFetch, so POST e nunca repassa o corpo cru", () => {
  for (const url of [ROTA_MANIFESTACAO, ROTA_ZIP]) {
    const t = ler(url);
    const sessao = t.indexOf("requireAdminSession(");
    const backend = t.indexOf("backendFetch(");
    assert.ok(sessao >= 0 && backend >= 0 && sessao < backend, `ordem invalida em ${url.pathname}`);
    assert.ok(/export async function POST/.test(t), `exporta POST: ${url.pathname}`);
    assert.ok(!/export async function GET/.test(t), `sem GET: ${url.pathname}`);
    assert.ok(!/JSON\.stringify\((corpo|body|req)\b/.test(t), `nao repassa o corpo cru: ${url.pathname}`);
    assert.equal((t.match(/requireAdminSession\(/g) ?? []).length, 1);
  }
});

caso("proxy de manifestacao: id so digitos, tipo em lista fechada e so tipo + justificativa", () => {
  const t = ler(ROTA_MANIFESTACAO);
  assert.ok(t.includes("/^\\d{1,10}$/"), "regex de id");
  assert.ok(/\["confirmacao",\s*"desconhecimento",\s*"nao_realizada"\]/.test(t), "lista fechada de tipos");
  assert.ok(t.includes("repassar.justificativa"), "justificativa so para nao_realizada");
  assert.ok(t.includes("JSON.stringify(repassar)"), "corpo reconstruido");
  assert.ok(t.includes("/cobranca/notas-entrada/${id}/manifestacao"), "rota do backend");
});

caso("proxy do ZIP: limite de 50, so ids e resposta application/zip", () => {
  const t = ler(ROTA_ZIP);
  assert.ok(/LIMITE_NOTAS_ZIP\s*=\s*50/.test(t), "limite 50");
  assert.ok(t.includes("JSON.stringify({ ids })"), "so ids");
  assert.ok(t.includes("application/zip"), "content type zip");
  assert.ok(t.includes("/cobranca/notas-entrada/zip"), "rota do backend");
});
