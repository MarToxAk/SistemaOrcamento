// Checagem executavel das funcoes puras de notas por titulo (Fase 59, D-03, D-10..D-13).
// Requer Node >= 22.18 (type stripping de .ts). Uso: node apps/frontend/scripts/checar-notas-titulo.mjs
import assert from "node:assert/strict";

const [maior, menor] = process.versions.node.split(".").map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) {
  console.log("SKIP: requer Node >= 22.18 (type stripping)");
  process.exit(0);
}

const n = await import(new URL("../src/app/contas-receber/_shared/notas-titulo-util.ts", import.meta.url).href);

function caso(nome, fn) {
  fn();
  console.log(`OK ${nome}`);
}

caso("dividirEmLotes divide em lotes preservando a ordem", () => {
  assert.equal(n.LIMITE_TITULOS_POR_CONSULTA, 200);
  const ids = Array.from({ length: 450 }, (_, i) => i + 1);
  const lotes = n.dividirEmLotes(ids, 200);
  assert.deepEqual(
    lotes.map((l) => l.length),
    [200, 200, 50],
  );
  assert.deepEqual(lotes.flat(), ids);
  assert.deepEqual(n.dividirEmLotes([], 200), []);
  assert.deepEqual(n.dividirEmLotes([1, 2, 3], 0), [[1, 2, 3]]);
  assert.deepEqual(n.dividirEmLotes([1, 2, 3], -5), [[1, 2, 3]]);
});

caso("normalizarRespostaPorTitulos tolera corpo invalido e deriva semNota so da situacao", () => {
  const vazio = { titulos: [], avisoNfe: null };
  assert.deepEqual(n.normalizarRespostaPorTitulos(null), vazio);
  assert.deepEqual(n.normalizarRespostaPorTitulos("x"), vazio);
  assert.deepEqual(n.normalizarRespostaPorTitulos({}), vazio);

  const nfe = { idnota: 7, modelo: 65, numero: "10", serie: 1, chave: null, dataEmissao: "2026-01-02", valor: 5, cancelada: false, temXml: true };
  const nfse = { id: 3, numero: "9", valor: 1, dataEmissao: "2026-01-03", xml: "salvo" };
  const r = n.normalizarRespostaPorTitulos({
    avisoNfe: 42,
    titulos: [
      { idcontareceber: "x", situacao: "sem_nota", semNota: true },
      { situacao: "sem_nota" },
      { idcontareceber: 1, situacao: "sem_nota", semNota: false },
      { idcontareceber: 2, situacao: "nfe_cancelada", semNota: false },
      { idcontareceber: 3, situacao: "com_nota", semNota: true, nfe: [nfe], nfse: [nfse] },
      { idcontareceber: 4, situacao: "isento", semNota: true, lotenfse: true },
      { idcontareceber: 5, situacao: "coisa_estranha", semNota: true },
    ],
  });
  assert.equal(r.avisoNfe, null);
  assert.deepEqual(
    r.titulos.map((t) => t.idcontareceber),
    [1, 2, 3, 4, 5],
  );
  assert.deepEqual(
    r.titulos.map((t) => t.semNota),
    [true, true, false, false, false],
  );
  assert.equal(r.titulos[4].situacao, "indisponivel");
  assert.deepEqual(r.titulos[0].nfe, []);
  assert.deepEqual(r.titulos[0].nfse, []);
  assert.deepEqual(r.titulos[2].nfe, [nfe]);
  assert.equal(r.titulos[2].nfe[0].modelo, 65);
  assert.deepEqual(r.titulos[2].nfse, [nfse]);
  assert.equal(r.titulos[3].lotenfse, true);
  assert.equal(n.normalizarRespostaPorTitulos({ titulos: [], avisoNfe: "Athos fora" }).avisoNfe, "Athos fora");
});

caso("indexarPorTitulo indexa por idcontareceber (o ultimo vence)", () => {
  const a = { idcontareceber: 1, situacao: "sem_nota", semNota: true, lotenfse: false, nfe: [], nfse: [] };
  const b = { ...a, situacao: "com_nota", semNota: false };
  const c = { ...a, idcontareceber: 2 };
  const idx = n.indexarPorTitulo([a, c, b]);
  assert.equal(idx[1], b);
  assert.equal(idx[2], c);
  assert.deepEqual(n.indexarPorTitulo([]), {});
});

caso("contarSemNota e filtrarSemNota", () => {
  const lista = [{ notasTitulo: { semNota: true } }, { notasTitulo: { semNota: false } }, { notasTitulo: null }, {}];
  assert.equal(n.contarSemNota(lista), 1);
  assert.deepEqual(n.filtrarSemNota(lista, true), [lista[0]]);
  assert.deepEqual(n.filtrarSemNota(lista, false), lista);
});

caso("rotuloSituacaoNota", () => {
  assert.deepEqual(n.rotuloSituacaoNota("sem_nota"), { rotulo: "Sem Nota", variante: "danger" });
  assert.deepEqual(n.rotuloSituacaoNota("nfe_cancelada"), { rotulo: "NF-e Cancelada", variante: "warning" });
  assert.deepEqual(n.rotuloSituacaoNota("isento"), { rotulo: "Não Exige Nota", variante: "secondary" });
  assert.deepEqual(n.rotuloSituacaoNota("com_nota"), { rotulo: "Com Nota", variante: "success" });
  assert.equal(n.rotuloSituacaoNota("indisponivel"), null);
  assert.equal(n.rotuloSituacaoNota(undefined), null);
  assert.equal(n.rotuloSituacaoNota(null), null);
});

caso("agruparNotasDoBoleto junta notas repetidas e separa sem nota e indisponiveis", () => {
  const nfe7 = { idnota: 7, modelo: 55, numero: "70", serie: 1, chave: null, dataEmissao: null, valor: 1, cancelada: true, temXml: false };
  const nfse3 = { id: 3, numero: "33", valor: 2, dataEmissao: "2026-02-01", xml: "link" };
  const base = { lotenfse: false, nfe: [], nfse: [] };
  const g = n.agruparNotasDoBoleto([
    { idcontareceber: 1, situacao: "nfe_cancelada", semNota: true, ...base, nfe: [nfe7] },
    { idcontareceber: 2, situacao: "com_nota", semNota: false, ...base, nfe: [nfe7], nfse: [nfse3] },
    { idcontareceber: 4, situacao: "sem_nota", semNota: true, ...base },
    { idcontareceber: 5, situacao: "indisponivel", semNota: false, ...base },
  ]);
  assert.equal(g.nfe.length, 1);
  assert.equal(g.nfe[0].idnota, 7);
  assert.equal(g.nfe[0].cancelada, true);
  assert.deepEqual(g.nfe[0].titulos, [1, 2]);
  assert.equal(g.nfse.length, 1);
  assert.equal(g.nfse[0].id, 3);
  assert.deepEqual(g.nfse[0].titulos, [2]);
  assert.deepEqual(g.titulosSemNota, [1, 4]);
  assert.deepEqual(g.titulosIndisponiveis, [5]);
});

caso("coletarIdsUnicos respeita limite, ordem e descarta ids invalidos", () => {
  assert.equal(n.LIMITE_TITULOS_LOTE_LISTA, 1000);
  assert.deepEqual(n.coletarIdsUnicos([[1, 2], [2, 3], [4]], 3), [1, 2, 3]);
  assert.deepEqual(n.coletarIdsUnicos([[1.5, 0, -1, 2, NaN, 2]], 10), [2]);
  assert.deepEqual(n.coletarIdsUnicos([[1, 2]], 0), []);
  assert.deepEqual(n.coletarIdsUnicos([[1, 2]], -1), []);
});

caso("selecionarNotasDosTitulos separa encontrados e faltantes", () => {
  const e1 = { idcontareceber: 1, situacao: "com_nota", semNota: false, lotenfse: false, nfe: [], nfse: [] };
  const e3 = { ...e1, idcontareceber: 3 };
  const idx = { 1: e1, 3: e3 };
  const r = n.selecionarNotasDosTitulos([1, 2, 2, 3, 0, 1.5], idx);
  assert.deepEqual(r.encontrados, [e1, e3]);
  assert.deepEqual(r.faltantes, [2]);

  const ind = n.selecionarNotasDosTitulos([1], { 1: { ...e1, situacao: "indisponivel" } });
  assert.deepEqual(ind.encontrados, []);
  assert.deepEqual(ind.faltantes, [1]);

  const vazio = n.selecionarNotasDosTitulos([5, 6, 5], {});
  assert.deepEqual(vazio.encontrados, []);
  assert.deepEqual(vazio.faltantes, [5, 6]);

  assert.deepEqual(n.selecionarNotasDosTitulos([], idx), { encontrados: [], faltantes: [] });
});

caso("normalizarResumoSemNota e semNotaDoCliente", () => {
  assert.deepEqual(n.normalizarResumoSemNota(null), { total: 0, porCliente: [], truncado: false, avisoNfe: null });
  assert.deepEqual(n.normalizarResumoSemNota("x"), { total: 0, porCliente: [], truncado: false, avisoNfe: null });
  const r = n.normalizarResumoSemNota({
    total: 5,
    truncado: true,
    avisoNfe: "aviso",
    porCliente: [
      { idclienteAthos: 12, titulosSemNota: 3 },
      { idclienteAthos: 1.5, titulosSemNota: 1 },
      { idclienteAthos: 13, titulosSemNota: -2 },
      { idclienteAthos: 14, titulosSemNota: 2 },
    ],
  });
  assert.equal(r.total, 5);
  assert.equal(r.truncado, true);
  assert.equal(r.avisoNfe, "aviso");
  assert.deepEqual(r.porCliente, [
    { idclienteAthos: 12, titulosSemNota: 3 },
    { idclienteAthos: 14, titulosSemNota: 2 },
  ]);
  assert.equal(n.semNotaDoCliente(r, 12), 3);
  assert.equal(n.semNotaDoCliente(r, 99), 0);
});

caso("urlClienteSemNota", () => {
  assert.equal(n.urlClienteSemNota(12), "/contas-receber/12?semnota=1");
  for (const ruim of [0, -3, 1.5, NaN]) assert.equal(n.urlClienteSemNota(ruim), "/contas-receber");
});
