// Checagem executavel do leitor de CSV de itens de proposta (Fase 58, D-18, D-19, D-27, D-28).
// Requer Node >= 22.18 (type stripping de .ts). Uso: node apps/frontend/scripts/checar-csv-itens.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const [maior, menor] = process.versions.node.split(".").map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) {
  console.log("SKIP: requer Node >= 22.18 (type stripping)");
  process.exit(0);
}

const csv = await import(new URL("../src/app/propostas/_shared/importar-csv.ts", import.meta.url).href);
const fmt = await import(new URL("../src/app/propostas/_shared/formatadores.ts", import.meta.url).href);

function caso(nome, fn) {
  fn();
  console.log(`OK ${nome}`);
}

const enc = (s) => new TextEncoder().encode(s);

// decodificarBytes
caso("decodificarBytes remove o BOM UTF-8", () => {
  const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...enc("item;quantidade\r\nCaneta;5")]);
  const texto = csv.decodificarBytes(bytes);
  assert.equal(texto, "item;quantidade\r\nCaneta;5");
  assert.ok(!texto.includes("﻿"));
});
caso("decodificarBytes cai para windows-1252 quando o UTF-8 e invalido", () => {
  assert.equal(csv.decodificarBytes(new Uint8Array([0x63, 0x61, 0x66, 0xe9])), "café");
});
caso("decodificarBytes mantem UTF-8 valido com acento", () => {
  assert.equal(csv.decodificarBytes(enc("Pasta suspensão")), "Pasta suspensão");
});

// caminho feliz
caso("cabecalho item;quantidade;unidade gera texto do analisador e linhas de origem", () => {
  const r = csv.interpretarCsvItens("item;quantidade;unidade\r\nPapel A4;10;RESMA\r\nCaneta;5,5;UN\r\n");
  assert.equal(r.ok, true);
  assert.equal(r.texto, "Papel A4;10;RESMA\nCaneta;5,5;UN");
  assert.deepEqual(r.linhasOrigem, [2, 3]);
  assert.deepEqual(r.avisos, []);
});

// virgula e aspas
caso("separador virgula com campo entre aspas e aspas escapadas", () => {
  const r = csv.interpretarCsvItens('item,quantidade\n"Fita, larga",3\n"Pasta ""A4""",2');
  assert.equal(r.ok, true);
  assert.equal(r.texto, 'Fita, larga;3;UN\nPasta "A4";2;UN');
});
caso("empate entre ; e , no cabecalho resolve para ;", () => {
  const r = csv.interpretarCsvItens("item;quantidade,x\nCaneta;5");
  // com ; como separador as colunas sao "item" e "quantidade,x": falta a coluna quantidade
  assert.equal(r.ok, false);
  const r2 = csv.interpretarCsvItens("item;quantidade\nCaneta, azul;5");
  assert.equal(r2.ok, true);
  assert.equal(r2.texto, "Caneta, azul;5;UN");
});

// cabecalho
caso("cabecalho sem diferenca de caixa e acento", () => {
  const r = csv.interpretarCsvItens("Item;QUANTIDADE;Unidade\nCaneta;5;CX");
  assert.equal(r.ok, true);
  assert.equal(r.texto, "Caneta;5;CX");
});
caso("sem as colunas item e quantidade e recusado", () => {
  const msg = "O CSV precisa de cabeçalho com as colunas item e quantidade.";
  assert.deepEqual(csv.interpretarCsvItens("nome;qtd\nCaneta;5"), { ok: false, erro: msg });
  assert.deepEqual(csv.interpretarCsvItens("item;unidade\nCaneta;UN"), { ok: false, erro: msg });
});
caso("arquivo so com cabecalho", () => {
  assert.deepEqual(csv.interpretarCsvItens("item;quantidade\r\n"), { ok: false, erro: "O CSV não tem linhas de itens." });
});
caso("arquivo vazio", () => {
  assert.deepEqual(csv.interpretarCsvItens(""), { ok: false, erro: "O CSV está vazio." });
  assert.deepEqual(csv.interpretarCsvItens("  \r\n \n"), { ok: false, erro: "O CSV está vazio." });
});

// D-28 numeracao
caso("linhas em branco sao puladas mas contadas (D-28)", () => {
  const r = csv.interpretarCsvItens("item;quantidade\nCaneta;5\n\nPapel;2");
  assert.equal(r.ok, true);
  assert.deepEqual(r.linhasOrigem, [2, 4]);
});
caso("campo entre aspas com quebra de linha conta as linhas fisicas", () => {
  const r = csv.interpretarCsvItens('item;quantidade\n"Caneta\nazul";5\nPapel;2');
  assert.equal(r.ok, true);
  assert.deepEqual(r.linhasOrigem, [2, 4]);
  assert.equal(r.texto, "Caneta azul;5;UN\nPapel;2;UN");
});

// quantidade, unidade, nome
caso("quantidade 1.234,56 vira 1234,56; 2,5 e 1.000 ficam", () => {
  const r = csv.interpretarCsvItens("item;quantidade\nA;1.234,56\nB;2,5\nC;1.000");
  assert.equal(r.ok, true);
  assert.equal(r.texto, "A;1234,56;UN\nB;2,5;UN\nC;1.000;UN");
});
caso("unidade ausente ou vazia vira UN", () => {
  const r = csv.interpretarCsvItens("item;quantidade;unidade\nA;1;\nB;2");
  assert.equal(r.ok, true);
  assert.equal(r.texto, "A;1;UN\nB;2;UN");
});
caso("; e TAB no nome viram espaco (T-58-09)", () => {
  const r = csv.interpretarCsvItens('item,quantidade,unidade\n"A;B\tC",1,"U;N"');
  assert.equal(r.ok, true);
  assert.equal(r.texto, "A B C;1;U N");
  assert.equal(r.texto.split("\n")[0].split(";").length, 3);
});

// D-27 custo
caso("coluna custo e ignorada com um unico aviso (D-27)", () => {
  const r = csv.interpretarCsvItens("item;quantidade;unidade;custo\nA;1;UN;3,50\nB;2;CX;9,90");
  assert.equal(r.ok, true);
  assert.deepEqual(r.avisos, ["A coluna custo foi ignorada; preencha o custo na tabela."]);
  assert.equal(r.texto, "A;1;UN\nB;2;CX");
  assert.ok(!r.texto.includes("3,50") && !r.texto.includes("9,90"));
});

// limites
caso("201 linhas de dados e recusado; 200 passa", () => {
  const corpo = (n) => Array.from({ length: n }, (_, i) => `Item ${i};1`).join("\n");
  assert.deepEqual(csv.interpretarCsvItens(`item;quantidade\n${corpo(201)}`), {
    ok: false,
    erro: "O arquivo passa de 200 linhas. Divida o arquivo em partes menores.",
  });
  assert.equal(csv.interpretarCsvItens(`item;quantidade\n${corpo(200)}`).ok, true);
});
caso("texto passa de 20.000 caracteres e recusado", () => {
  const nome = "x".repeat(150);
  const corpo = Array.from({ length: 190 }, () => `${nome};1`).join("\n");
  const r = csv.interpretarCsvItens(`item;quantidade\n${corpo}`);
  assert.deepEqual(r, { ok: false, erro: "O arquivo passa de 20.000 caracteres. Divida o arquivo em partes menores." });
});
caso("linha de dados com item ou quantidade vazios continua emitida", () => {
  const r = csv.interpretarCsvItens("item;quantidade\n;5\nCaneta;");
  assert.equal(r.ok, true);
  assert.equal(r.texto, ";5;UN\nCaneta;;UN");
  assert.deepEqual(r.linhasOrigem, [2, 3]);
});

// WR-03: separador pelo cabecalho (primeira linha com conteudo)
caso("WR-03: linha em branco antes do cabecalho com virgula", () => {
  const r = csv.interpretarCsvItens("\nitem,quantidade\nA,1\n");
  assert.equal(r.ok, true);
  assert.equal(r.texto, "A;1;UN");
  assert.deepEqual(r.linhasOrigem, [3]);
});
caso("WR-03: varias linhas em branco, so espacos e so separadores antes do cabecalho", () => {
  const r = csv.interpretarCsvItens("\r\n   \r\n,,\r\nitem,quantidade,unidade\r\nA,2,CX");
  assert.equal(r.ok, true);
  assert.equal(r.texto, "A;2;CX");
});
caso("WR-03: BOM seguido de linha em branco e cabecalho com virgula", () => {
  const texto = csv.decodificarBytes(new Uint8Array([0xef, 0xbb, 0xbf, ...enc("\nitem,quantidade\nA,1")]));
  assert.equal(csv.interpretarCsvItens(texto).ok, true);
});
caso("WR-03: cabecalho com ; continua valendo com linha em branco antes", () => {
  const r = csv.interpretarCsvItens("\n\nitem;quantidade\nCaneta, azul;5");
  assert.equal(r.ok, true);
  assert.equal(r.texto, "Caneta, azul;5;UN");
});

// IN-02: TAB, aspas sem fechamento e copy de arquivo
caso("IN-02: arquivo separado por TAB (texto do Excel)", () => {
  const r = csv.interpretarCsvItens("item\tquantidade\tunidade\nPapel, A4\t10\tRESMA\nCaneta\t5");
  assert.equal(r.ok, true);
  assert.equal(r.texto, "Papel, A4;10;RESMA\nCaneta;5;UN");
});
caso("IN-02: aspas sem fechamento viram erro explicito com a linha de abertura", () => {
  const r = csv.interpretarCsvItens('item;quantidade\nCaneta;5\n"Papel;2\nLapis;3');
  assert.deepEqual(r, {
    ok: false,
    erro: "O CSV tem aspas sem fechamento (a partir da linha 3). Feche as aspas e importe o arquivo de novo.",
  });
});
caso("IN-02: aspas bem fechadas (inclusive escapadas) nao disparam o erro", () => {
  assert.equal(csv.interpretarCsvItens('item;quantidade\n"Pasta ""A4""";2').ok, true);
});

// limites duplicados e instrucao
caso("limites duplicados iguais aos de formatadores.ts", () => {
  assert.equal(csv.LIMITE_LINHAS_CSV, fmt.LIMITE_LINHAS_COLAGEM);
  assert.equal(csv.LIMITE_CARACTERES_CSV, fmt.LIMITE_CARACTERES_COLAGEM);
  assert.equal(csv.LIMITE_LINHAS_CSV, 200);
  assert.equal(csv.LIMITE_CARACTERES_CSV, 20000);
});
caso("INSTRUCAO_IA_CSV (D-19)", () => {
  assert.ok(csv.INSTRUCAO_IA_CSV.includes("item;quantidade;unidade"));
  assert.ok(csv.INSTRUCAO_IA_CSV.includes("ponto e vírgula"));
  assert.match(csv.INSTRUCAO_IA_CSV, /sem pre[çc]os/i);
});

// arquivo modelo (D-19)
caso("arquivo modelo comeca com BOM e tem 4 itens", () => {
  const bytes = new Uint8Array(readFileSync(new URL("../public/modelo-itens-proposta.csv", import.meta.url)));
  assert.deepEqual(Array.from(bytes.slice(0, 3)), [0xef, 0xbb, 0xbf]);
  const r = csv.interpretarCsvItens(csv.decodificarBytes(bytes));
  assert.equal(r.ok, true);
  assert.equal(r.texto.split("\n").length, 4);
  assert.deepEqual(r.avisos, []);
});
