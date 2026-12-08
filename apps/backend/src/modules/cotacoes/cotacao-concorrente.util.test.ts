import {
  CABECALHO_MODELO_CONCORRENTES,
  interpretarCsvConcorrentes,
  interpretarDataConsulta,
  montarModeloConcorrentes,
  normalizarFonte,
  urlHttpOuNula,
  validarLinhasConcorrentes,
} from "./cotacao-concorrente.util";
import type { LinhaConcorrenteBruta } from "./cotacao-concorrente.util";
import { tokenizarCsv } from "./cotacao-csv.util";

const CAB = "cotacao;item;descricao;fonte;preco_unitario;url;data_consulta;observacao";
const CTX = {
  numeroCotacao: 7,
  itens: new Map([
    ["I01", { id: "id-i01" }],
    ["I02", { id: "id-i02" }],
  ]),
};

function bruta(extra: Partial<LinhaConcorrenteBruta> = {}): LinhaConcorrenteBruta {
  return {
    linha: 2,
    cotacao: "C-0007",
    item: "I01",
    fonte: "Kalunga",
    preco: "23,90",
    url: "",
    dataConsulta: "",
    observacao: "",
    ...extra,
  };
}

describe("montarModeloConcorrentes", () => {
  const texto = montarModeloConcorrentes({
    numero: "C-0007",
    itens: [
      { codigo: "I01", nome: "Papel A4 75g" },
      { codigo: "I02", nome: "=cmd|' /C calc'!A0" },
    ],
  });
  const registros = tokenizarCsv(texto).registros;

  it("comeca com instrucoes # para a IA: fontes, repeticao por site, virgula, http, data, nao inventar", () => {
    const instrucoes = registros.filter((r) => r.campos[0].startsWith("#")).map((r) => r.campos[0]);
    expect(instrucoes.length).toBeGreaterThanOrEqual(8);
    const todo = instrucoes.join("\n");
    expect(todo).toMatch(/Kalunga|kalunga/);
    expect(todo).toMatch(/mercado livre/);
    expect(todo).toMatch(/amazon/);
    expect(todo).toMatch(/repetida/);
    expect(todo).toMatch(/vírgula/);
    expect(todo).toMatch(/http:\/\/ ou https:\/\//);
    expect(todo).toMatch(/AAAA-MM-DD/);
    expect(todo).toMatch(/Não invente/);
  });

  it("tem o cabecalho e uma linha por item com as colunas de preenchimento vazias", () => {
    const dados = registros.filter((r) => !r.campos[0].startsWith("#"));
    expect(dados[0].campos).toEqual([...CABECALHO_MODELO_CONCORRENTES]);
    expect(dados[0].campos.join(";")).toBe(CAB);
    expect(dados).toHaveLength(3);
    expect(dados[1].campos).toEqual(["C-0007", "I01", "Papel A4 75g", "", "", "", "", ""]);
  });

  it("escapa descricao que comeca com formula", () => {
    const dados = registros.filter((r) => !r.campos[0].startsWith("#"));
    expect(dados[2].campos[2]).toBe("'=cmd|' /C calc'!A0");
  });
});

describe("interpretarCsvConcorrentes", () => {
  it("ignora # e registros em branco, le as colunas e a linha fisica", () => {
    const csv = ["# instrucao, com virgula", "", CAB, "C-0007;I01;Papel;Kalunga;23,90;https://x.com/a;2026-12-08;ok", "", "C-0007;I02;Caneta;Amazon;1,5;;;"].join("\n");
    const r = interpretarCsvConcorrentes(csv);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.linhas).toHaveLength(2);
    expect(r.linhas[0]).toEqual({
      linha: 4,
      cotacao: "C-0007",
      item: "I01",
      fonte: "Kalunga",
      preco: "23,90",
      url: "https://x.com/a",
      dataConsulta: "2026-12-08",
      observacao: "ok",
    });
    expect(r.linhas[1].linha).toBe(6);
  });

  it("exige as colunas item, fonte e preco_unitario", () => {
    for (const cab of ["cotacao;fonte;preco_unitario", "cotacao;item;preco_unitario", "cotacao;item;fonte"]) {
      const r = interpretarCsvConcorrentes(`${cab}\nC-0007;I01;x`);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.erro).toMatch(/item, fonte e preco_unitario/);
    }
  });

  it("vazio, so cabecalho e aspas sem fechamento", () => {
    expect(interpretarCsvConcorrentes("   ")).toEqual({ ok: false, erro: expect.stringMatching(/vazio/) });
    const semLinhas = interpretarCsvConcorrentes(CAB);
    expect(semLinhas.ok).toBe(false);
    const aspas = interpretarCsvConcorrentes(`${CAB}\nC-0007;I01;"Papel;Kalunga;1;;;`);
    expect(aspas.ok).toBe(false);
    if (!aspas.ok) expect(aspas.erro).toMatch(/aspas sem fechamento \(a partir da linha 2\)/);
  });

  it("aplica o limite de 200 linhas e de 40000 caracteres", () => {
    const l = (i: number) => `C-0007;I01;x;fonte${i};1,00;;;`;
    const duzentas = [CAB, ...Array.from({ length: 200 }, (_, i) => l(i))].join("\n");
    expect(interpretarCsvConcorrentes(duzentas).ok).toBe(true);
    const demais = interpretarCsvConcorrentes([CAB, ...Array.from({ length: 201 }, (_, i) => l(i))].join("\n"));
    expect(demais.ok).toBe(false);
    if (!demais.ok) expect(demais.erro).toMatch(/passa de 200 linhas/);
    const grande = interpretarCsvConcorrentes(`${CAB}\nC-0007;I01;${"x".repeat(40001)};k;1;;;`);
    expect(grande.ok).toBe(false);
    if (!grande.ok) expect(grande.erro).toMatch(/40\.000 caracteres/);
  });
});

describe("normalizarFonte, urlHttpOuNula e interpretarDataConsulta", () => {
  it("fonte: apara, minuscula, 1 a 40 caracteres do conjunto permitido", () => {
    expect(normalizarFonte("  Mercado Livre ")).toEqual({ ok: true, valor: "mercado livre" });
    expect(normalizarFonte("loja-2.com_br")).toEqual({ ok: true, valor: "loja-2.com_br" });
    expect(normalizarFonte("x".repeat(40)).ok).toBe(true);
    expect(normalizarFonte("x".repeat(41)).ok).toBe(false);
    expect(normalizarFonte("").ok).toBe(false);
    expect(normalizarFonte("a;b").ok).toBe(false);
    expect(normalizarFonte("<script>").ok).toBe(false);
  });

  it("url: so http e https e ate 500 caracteres", () => {
    expect(urlHttpOuNula("https://exemplo.com/p?id=1")).toBe("https://exemplo.com/p?id=1");
    expect(urlHttpOuNula("http://exemplo.com")).toBe("http://exemplo.com/");
    expect(urlHttpOuNula("javascript:alert(1)")).toBeNull();
    expect(urlHttpOuNula("data:text/html,<b>x</b>")).toBeNull();
    expect(urlHttpOuNula("ftp://exemplo.com/a")).toBeNull();
    expect(urlHttpOuNula("exemplo.com/sem-protocolo")).toBeNull();
    expect(urlHttpOuNula(`https://exemplo.com/${"a".repeat(500)}`)).toBeNull();
    expect(urlHttpOuNula("")).toBeNull();
  });

  it("data: AAAA-MM-DD e DD/MM/AAAA, branco vira null, data impossivel e erro", () => {
    expect(interpretarDataConsulta("2026-12-08")).toEqual({ ok: true, valor: "2026-12-08" });
    expect(interpretarDataConsulta("08/12/2026")).toEqual({ ok: true, valor: "2026-12-08" });
    expect(interpretarDataConsulta("8/2/2026")).toEqual({ ok: true, valor: "2026-02-08" });
    expect(interpretarDataConsulta("")).toEqual({ ok: true, valor: null });
    expect(interpretarDataConsulta("2026-02-30").ok).toBe(false);
    expect(interpretarDataConsulta("31/04/2026").ok).toBe(false);
    expect(interpretarDataConsulta("2026-13-01").ok).toBe(false);
    expect(interpretarDataConsulta("ontem").ok).toBe(false);
    expect(interpretarDataConsulta("2028-02-29").ok).toBe(true);
    expect(interpretarDataConsulta("2026-02-29").ok).toBe(false);
  });
});

describe("validarLinhasConcorrentes", () => {
  it("aceita uma linha completa, normaliza a fonte e o preco e converte a data", () => {
    const r = validarLinhasConcorrentes(
      [bruta({ fonte: " Kalunga ", url: "https://x.com/p", dataConsulta: "08/12/2026", observacao: " frete gratis " })],
      CTX,
    );
    expect(r.erros).toEqual([]);
    expect(r.validas).toEqual([
      {
        linha: 2,
        cotacaoItemId: "id-i01",
        itemCodigo: "I01",
        fonte: "kalunga",
        preco: "23.90",
        url: "https://x.com/p",
        dataConsulta: "2026-12-08",
        observacao: "frete gratis",
      },
    ]);
  });

  it("item inexistente nesta cotacao e coluna cotacao de outra cotacao sao erros de linha", () => {
    const r = validarLinhasConcorrentes(
      [bruta({ linha: 2, item: "I09" }), bruta({ linha: 3, cotacao: "C-0008" }), bruta({ linha: 4, item: "" }), bruta({ linha: 5, cotacao: "" })],
      CTX,
    );
    expect(r.erros.map((e) => e.linha)).toEqual([2, 3, 4]);
    expect(r.erros[0].mensagem).toMatch(/I09/);
    expect(r.erros[1].mensagem).toMatch(/C-0008.*não é esta cotação/);
    expect(r.validas.map((v) => v.linha)).toEqual([5]);
  });

  it("fonte invalida ou em branco com preco e erro", () => {
    const r = validarLinhasConcorrentes(
      [bruta({ linha: 2, fonte: "" }), bruta({ linha: 3, fonte: "a;b" }), bruta({ linha: 4, fonte: "y".repeat(41) })],
      CTX,
    );
    expect(r.erros.map((e) => e.linha)).toEqual([2, 3, 4]);
    expect(r.validas).toEqual([]);
  });

  it("preco em branco conta como semPreco, inclusive a linha intocada do modelo", () => {
    const r = validarLinhasConcorrentes(
      [bruta({ linha: 2, fonte: "amazon", preco: "" }), bruta({ linha: 3, item: "I02", fonte: "", preco: "" }), bruta({ linha: 4 })],
      CTX,
    );
    expect(r.semPreco).toBe(2);
    expect(r.erros).toEqual([]);
    expect(r.validas).toHaveLength(1);
  });

  it("preco invalido usa a gramatica unica (1.250 ambiguo e zero)", () => {
    const r = validarLinhasConcorrentes([bruta({ linha: 2, fonte: "a", preco: "1.250" }), bruta({ linha: 3, fonte: "b", preco: "0" }), bruta({ linha: 4, fonte: "c", preco: "abc" })], CTX);
    expect(r.erros.map((e) => e.linha)).toEqual([2, 3, 4]);
    expect(r.erros[0].mensagem).toMatch(/ambíguo/);
  });

  it("url javascript: vira null com aviso da linha e a linha continua valida", () => {
    const r = validarLinhasConcorrentes(
      [bruta({ linha: 2, url: "javascript:alert(1)" }), bruta({ linha: 3, item: "I02", url: "data:text/html;base64,AAAA" }), bruta({ linha: 4, item: "I02", fonte: "amazon", url: "https://a.com/x" })],
      CTX,
    );
    expect(r.erros).toEqual([]);
    expect(r.validas.map((v) => v.url)).toEqual([null, null, "https://a.com/x"]);
    expect(r.avisos.map((a) => a.linha)).toEqual([2, 3]);
    expect(r.avisos[0].mensagem).toMatch(/http:\/\/ ou https:\/\//);
  });

  it("url em branco nao gera aviso", () => {
    const r = validarLinhasConcorrentes([bruta({ url: "" })], CTX);
    expect(r.avisos).toEqual([]);
    expect(r.validas[0].url).toBeNull();
  });

  it("data impossivel e erro; as duas formas de data validas sao aceitas", () => {
    const r = validarLinhasConcorrentes(
      [bruta({ linha: 2, dataConsulta: "2026-02-30" }), bruta({ linha: 3, item: "I02", dataConsulta: "31/12/2026" })],
      CTX,
    );
    expect(r.erros.map((e) => e.linha)).toEqual([2]);
    expect(r.validas[0].dataConsulta).toBe("2026-12-31");
  });

  it("o mesmo item e fonte duas vezes marca as duas linhas (fonte comparada normalizada)", () => {
    const r = validarLinhasConcorrentes(
      [bruta({ linha: 2, fonte: "Kalunga" }), bruta({ linha: 3, fonte: " kalunga " }), bruta({ linha: 4, fonte: "amazon" }), bruta({ linha: 5, item: "I02", fonte: "Kalunga" })],
      CTX,
    );
    expect(r.erros.map((e) => e.linha)).toEqual([2, 3]);
    expect(r.erros[0].mensagem).toMatch(/linhas 2, 3/);
    expect(r.validas.map((v) => v.linha)).toEqual([4, 5]);
  });

  it("observacao com mais de 500 caracteres e erro e NUL e removido", () => {
    const r = validarLinhasConcorrentes([bruta({ linha: 2, observacao: "x".repeat(501) }), bruta({ linha: 3, item: "I02", observacao: "a\0b" })], CTX);
    expect(r.erros.map((e) => e.linha)).toEqual([2]);
    expect(r.validas[0].observacao).toBe("ab");
  });
});
