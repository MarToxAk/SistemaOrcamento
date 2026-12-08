// Checagem executavel dos helpers de arquivo, preco e matriz da cotacao (Fase 61, plano 61-14).
// Requer Node >= 22.18 (type stripping de .ts). Uso: node apps/frontend/scripts/checar-cotacao-csv.mjs
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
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

const base = new URL("../src/app/cotacoes/_shared/", import.meta.url);
const arquivo = await import(new URL("arquivo.ts", base).href);
const precos = await import(new URL("precos.ts", base).href);
const matriz = await import(new URL("matriz.ts", base).href);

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

const enc = (s) => new TextEncoder().encode(s);
const arquivoDe = (nome, bytes) => new File([bytes], nome);

// ---------------------------------------------------------------------------------------------- formatoDoArquivo
await caso("formatoDoArquivo reconhece csv em maiusculas", () => {
  assert.equal(arquivo.formatoDoArquivo("C-0007-F02.CSV"), "csv");
});
await caso("formatoDoArquivo reconhece xlsx", () => {
  assert.equal(arquivo.formatoDoArquivo("resposta.xlsx"), "xlsx");
});
await caso("formatoDoArquivo recusa xls, pdf, sem extensao e vazio", () => {
  for (const nome of ["x.xls", "x.pdf", "x", "", "csv"]) assert.equal(arquivo.formatoDoArquivo(nome), null, nome);
});

// ---------------------------------------------------------------------------------------------- validarArquivo
await caso("limites de bytes sao 120000 e 60000", () => {
  assert.equal(arquivo.LIMITE_BYTES_CSV, 120000);
  assert.equal(arquivo.LIMITE_BYTES_XLSX, 60000);
});
await caso("csv de 120000 bytes e aceito", () => {
  assert.deepEqual(arquivo.validarArquivo({ nome: "a.csv", tamanho: 120000 }), { ok: true, formato: "csv" });
});
await caso("csv de 120001 bytes e recusado e pede para dividir o arquivo", () => {
  const r = arquivo.validarArquivo({ nome: "a.csv", tamanho: 120001 });
  assert.equal(r.ok, false);
  assert.match(r.erro, /Divida o arquivo/);
});
await caso("xlsx de 60000 bytes e aceito", () => {
  assert.deepEqual(arquivo.validarArquivo({ nome: "a.xlsx", tamanho: 60000 }), { ok: true, formato: "xlsx" });
});
await caso("xlsx de 60001 bytes e recusado", () => {
  assert.equal(arquivo.validarArquivo({ nome: "a.xlsx", tamanho: 60001 }).ok, false);
});
await caso("arquivo vazio e recusado", () => {
  assert.equal(arquivo.validarArquivo({ nome: "a.csv", tamanho: 0 }).ok, false);
});
await caso("extensao invalida e recusada", () => {
  const r = arquivo.validarArquivo({ nome: "a.pdf", tamanho: 10 });
  assert.equal(r.ok, false);
  assert.match(r.erro, /\.csv ou \.xlsx/);
});

// ---------------------------------------------------------------------------------------------- lerArquivoImportacao
await caso("lerArquivoImportacao remove o BOM UTF-8 do csv", async () => {
  const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...enc("cotacao;item;preco\r\n7;I01;12,50")]);
  const r = await arquivo.lerArquivoImportacao(arquivoDe("resposta.csv", bytes));
  assert.equal(r.ok, true);
  assert.equal(r.formato, "csv");
  assert.equal(r.texto, "cotacao;item;preco\r\n7;I01;12,50");
  assert.equal(r.arquivoNome, "resposta.csv");
});
await caso("lerArquivoImportacao cai para windows-1252 quando o UTF-8 e invalido", async () => {
  const bytes = new Uint8Array([...enc("fonte;obs\r\nCaf"), 0xe9]);
  const r = await arquivo.lerArquivoImportacao(arquivoDe("c.csv", bytes));
  assert.equal(r.ok, true);
  assert.equal(r.texto, "fonte;obs\r\nCafé");
});
await caso("lerArquivoImportacao mantem UTF-8 simples com acento", async () => {
  const r = await arquivo.lerArquivoImportacao(arquivoDe("c.csv", enc("Pasta suspensão;5")));
  assert.equal(r.ok, true);
  assert.equal(r.texto, "Pasta suspensão;5");
});
await caso("lerArquivoImportacao envia o xlsx em base64 igual ao Buffer", async () => {
  const bytes = new Uint8Array(70000);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = (i * 31 + 7) % 256;
  const cortado = bytes.slice(0, arquivo.LIMITE_BYTES_XLSX);
  const r = await arquivo.lerArquivoImportacao(arquivoDe("p.xlsx", cortado));
  assert.equal(r.ok, true);
  assert.equal(r.formato, "xlsx");
  assert.equal(r.conteudoBase64, Buffer.from(cortado).toString("base64"));
  assert.equal(r.texto, undefined);
});
await caso("lerArquivoImportacao recusa xlsx acima do limite", async () => {
  const r = await arquivo.lerArquivoImportacao(arquivoDe("p.xlsx", new Uint8Array(70000)));
  assert.equal(r.ok, false);
});
await caso("lerArquivoImportacao nao le o arquivo quando a extensao ou o tamanho e invalido", async () => {
  let leituras = 0;
  const falso = (name, size) => ({
    name,
    size,
    arrayBuffer: async () => {
      leituras += 1;
      return new ArrayBuffer(0);
    },
  });
  assert.equal((await arquivo.lerArquivoImportacao(falso("a.pdf", 10))).ok, false);
  assert.equal((await arquivo.lerArquivoImportacao(falso("a.csv", 120001))).ok, false);
  assert.equal((await arquivo.lerArquivoImportacao(falso("a.xlsx", 0))).ok, false);
  assert.equal(leituras, 0);
});
await caso("bytesParaBase64 cobre varios blocos", () => {
  const bytes = new Uint8Array(100000).map((_, i) => i % 251);
  assert.equal(arquivo.bytesParaBase64(bytes), Buffer.from(bytes).toString("base64"));
});

// ---------------------------------------------------------------------------------------------- precos
await caso("formatarPrecoTexto mostra de 2 a 4 casas", () => {
  assert.equal(precos.formatarPrecoTexto("12.5000"), "R$ 12,50");
  assert.equal(precos.formatarPrecoTexto("0.3333"), "R$ 0,3333");
  assert.equal(precos.formatarPrecoTexto("1234.5"), "R$ 1.234,50");
  assert.equal(precos.formatarPrecoTexto("12.3400"), "R$ 12,34");
  assert.equal(precos.formatarPrecoTexto("12.3450"), "R$ 12,345");
});
await caso("formatarPrecoTexto arredonda half-up em 4 casas (ultimo preco da NF-e)", () => {
  assert.equal(precos.formatarPrecoTexto("3.12345"), "R$ 3,1235");
  assert.equal(precos.formatarPrecoTexto("3.12344999"), "R$ 3,1234");
  assert.equal(precos.formatarPrecoTexto("0.99999"), "R$ 1,00");
});
await caso("formatarPrecoTexto devolve traco para vazio, nulo e invalido", () => {
  for (const v of [null, undefined, "", "abc", "1,5", "12.5.1"]) assert.equal(precos.formatarPrecoTexto(v), "—", String(v));
});
await caso("compararDecimais alinha as casas", () => {
  assert.equal(precos.compararDecimais("12.5", "12.50"), 0);
  assert.equal(precos.compararDecimais("12.4999", "12.5"), -1);
  assert.equal(precos.compararDecimais("1000", "999.9999"), 1);
  assert.equal(precos.compararDecimais("-1", "0"), -1);
});
await caso("compararDecimais devolve null para entrada invalida", () => {
  assert.equal(precos.compararDecimais("abc", "1"), null);
  assert.equal(precos.compararDecimais("1", null), null);
});
await caso("selecionarMenorEMaior escolhe por texto e ignora invalidos", () => {
  assert.deepEqual(precos.selecionarMenorEMaior(["12.5", "9.9", "30"]), { menor: "9.9", maior: "30" });
  assert.deepEqual(precos.selecionarMenorEMaior(["x", null, "5.0000", undefined, "5"]), { menor: "5.0000", maior: "5.0000" });
  assert.deepEqual(precos.selecionarMenorEMaior([]), { menor: null, maior: null });
});
await caso("formatarDiferenca mostra sinal e virgula", () => {
  assert.equal(precos.formatarDiferenca("4.2"), "+4,2%");
  assert.equal(precos.formatarDiferenca("-3.1"), "-3,1%");
  assert.equal(precos.formatarDiferenca(null), "");
});

// ---------------------------------------------------------------------------------------------- matriz
const itens = [
  { id: "i1", codigo: "I01", nome: "Papel A4", unidade: "RESMA", quantidade: "10.000" },
  { id: "i2", codigo: "I02", nome: "Caneta", unidade: "UN", quantidade: "5.000" },
];
const fornecedores = [
  { id: "f1", codigo: "F01", nome: "Alfa" },
  { id: "f2", codigo: "F02", nome: "Beta" },
];
const resp = (id, item, forn, preco, situacao = "PENDENTE") => ({
  id,
  itemCodigo: item,
  fornecedorCodigo: forn,
  precoUnitario: preco,
  prazoDias: 3,
  observacao: null,
  situacao,
  origem: "CSV",
  atualizadoEm: "2026-12-08T10:00:00.000Z",
});
const alerta = {
  itemCodigo: "I01",
  fornecedorCodigo: "F01",
  respostaId: "r1",
  situacao: "PENDENTE",
  precoCotado: "12.5000",
  unidade: "RESMA",
  ultimoPreco: "12.0000",
  ultimaUnidade: "RESMA",
  ultimaFonte: "nfe",
  ultimaData: "2026-11-05",
  diferencaPercentual: "4.2",
};
const ultimos = {
  itens: [{ itemId: "i1", itemCodigo: "I01", idprodutoAthos: 1, ultimo: null, athos: null, nfe: null, custoCadastrado: null, precoVenda: "20.0000", precoVendaEmPromocao: false, semReferencia: false }],
  alertas: [alerta],
};
const linhas = matriz.montarMatriz({
  itens,
  fornecedores,
  respostas: [resp("r1", "I01", "F01", "12.5000"), resp("r2", "I02", "F02", "3.0000", "ACEITA"), resp("rx", "I99", "F01", "1.0000"), resp("ry", "I01", "F77", "1.0000")],
  ultimos,
});
await caso("montarMatriz devolve uma linha por item na ordem dos itens", () => {
  assert.deepEqual(linhas.map((l) => l.item.codigo), ["I01", "I02"]);
});
await caso("montarMatriz devolve uma celula por fornecedor na ordem dos fornecedores", () => {
  for (const l of linhas) assert.deepEqual(l.celulas.map((c) => c.fornecedor.codigo), ["F01", "F02"]);
});
await caso("montarMatriz marca a celula sem resposta", () => {
  assert.deepEqual(linhas[0].celulas[1].celula, { situacao: "SEM_RESPOSTA" });
  assert.deepEqual(linhas[1].celulas[0].celula, { situacao: "SEM_RESPOSTA" });
});
await caso("montarMatriz leva o alerta do servidor para a celula certa", () => {
  const c = linhas[0].celulas[0].celula;
  assert.equal(c.respostaId, "r1");
  assert.equal(c.precoUnitario, "12.5000");
  assert.deepEqual(c.alerta, alerta);
  assert.equal(linhas[1].celulas[1].celula.alerta, null);
});
await caso("montarMatriz entrega o ultimo preco do servidor sem alteracao", () => {
  assert.equal(linhas[0].ultimo, ultimos.itens[0]);
  assert.equal(linhas[1].ultimo, null);
});
await caso("montarMatriz ignora codigos desconhecidos nas respostas", () => {
  const todas = linhas.flatMap((l) => l.celulas.map((c) => c.celula));
  assert.equal(todas.filter((c) => c.situacao !== "SEM_RESPOSTA").length, 2);
});
await caso("montarMatriz funciona sem o payload de ultimos precos", () => {
  const l = matriz.montarMatriz({ itens, fornecedores, respostas: [resp("r1", "I01", "F01", "1.0000")] });
  assert.equal(l[0].ultimo, null);
  assert.equal(l[0].celulas[0].celula.alerta, null);
});

// ---------------------------------------------------------------------------------------------- acoes
const SITUACOES = ["PENDENTE", "ACEITA", "DESCARTADA", "SEM_RESPOSTA"];
const ESPERADO = {
  PENDENTE: { aceitar: true, descartar: true, editar: true, digitar: false },
  ACEITA: { aceitar: false, descartar: true, editar: true, digitar: false },
  DESCARTADA: { aceitar: true, descartar: false, editar: true, digitar: false },
  SEM_RESPOSTA: { aceitar: false, descartar: false, editar: false, digitar: true },
};
for (const status of ["RASCUNHO", "ABERTA"]) {
  for (const situacao of SITUACOES) {
    await caso(`acaoDaResposta ${status} ${situacao}`, () => {
      assert.deepEqual(matriz.acaoDaResposta(status, situacao), ESPERADO[situacao]);
    });
  }
}
await caso("acaoDaResposta nao permite nada em FECHADA, CANCELADA e status desconhecido", () => {
  const nada = { aceitar: false, descartar: false, editar: false, digitar: false };
  for (const status of ["FECHADA", "CANCELADA", "", null, undefined, "XYZ"]) {
    for (const situacao of SITUACOES) assert.deepEqual(matriz.acaoDaResposta(status, situacao), nada, `${status}/${situacao}`);
  }
});
await caso("acoesDaResposta e o mesmo nome da regra", () => {
  assert.equal(matriz.acoesDaResposta, matriz.acaoDaResposta);
});

// ---------------------------------------------------------------------------------------------- texto do alerta
await caso("textoAlerta monta a frase so com valores do servidor", () => {
  assert.equal(
    matriz.textoAlerta({ precoCotado: "12.5000", ultimoPreco: "12.0000", ultimaUnidade: "UN", ultimaFonte: "nfe", ultimaData: "2026-11-05", diferencaPercentual: "4.2" }),
    "Mais caro que o último pago (R$ 12,00 / UN, NF-e, 05/11/2026): +4,2%",
  );
});
await caso("textoAlerta aceita Athos, sem unidade e sem percentual", () => {
  assert.equal(
    matriz.textoAlerta({ precoCotado: "5.0000", ultimoPreco: "3.5000", ultimaUnidade: null, ultimaFonte: "athos", ultimaData: "2026-01-02", diferencaPercentual: null }),
    "Mais caro que o último pago (R$ 3,50, Athos, 02/01/2026)",
  );
});

// ---------------------------------------------------------------------------------------------- varredura estatica
const dirShared = new URL("../src/app/cotacoes/_shared/", import.meta.url);
const fontes = readdirSync(dirShared).filter((n) => /\.tsx?$/.test(n));
await caso("a pasta _shared tem os helpers deste plano", () => {
  for (const nome of ["tipos-respostas.ts", "arquivo.ts", "precos.ts", "matriz.ts", "download.ts"]) {
    assert.ok(fontes.includes(nome), nome);
  }
});
for (const nome of fontes) {
  await caso(`${nome} nao usa leitura flutuante nem formatacao de casas fixas`, () => {
    const texto = readFileSync(new URL(nome, dirShared), "utf8");
    const semComentarios = texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    assert.ok(!/parseFloat|\.toFixed\(|Number\.parseFloat/.test(semComentarios), "float");
  });
}
await caso("precos.ts nao tem imports (modulo puro)", () => {
  const texto = readFileSync(new URL("precos.ts", dirShared), "utf8");
  assert.equal((texto.match(/^import/gm) ?? []).length, 0);
});
await caso("arquivo.ts importa so decodificarBytes e nao toca o DOM", () => {
  const texto = readFileSync(new URL("arquivo.ts", dirShared), "utf8");
  const imports = texto.match(/^import .*$/gm) ?? [];
  assert.equal(imports.length, 1);
  assert.match(imports[0], /decodificarBytes/);
  assert.ok(!/\bdocument\b|\bwindow\b/.test(texto.replace(/\/\*[\s\S]*?\*\//g, "")));
});

if (falhas > 0) {
  console.log(`FALHA: ${falhas} caso(s) falharam`);
  process.exit(1);
}
