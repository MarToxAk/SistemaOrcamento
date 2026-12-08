import {
  LIMITES_COTACAO_PUBLICA,
  classificarLink,
  gerarTokenLink,
  montarLinhasDoLink,
  montarUrlLink,
  tokenLinkValido,
} from "./cotacao-link.util";
import { CotacaoError } from "./cotacoes.errors";

const AGORA = new Date("2026-12-08T15:00:00.000Z");
const TOKEN = "a".repeat(48);

function fornecedor(parcial: Partial<Parameters<typeof classificarLink>[0]["fornecedor"]> = {}) {
  return {
    linkToken: TOKEN,
    linkExpiraEm: new Date(AGORA.getTime() + 60_000),
    linkRevogadoEm: null,
    ...parcial,
  };
}

describe("gerarTokenLink e tokenLinkValido", () => {
  it("gera 48 caracteres hexadecimais minusculos, diferentes a cada chamada", () => {
    const a = gerarTokenLink();
    const b = gerarTokenLink();
    expect(a).toMatch(/^[0-9a-f]{48}$/);
    expect(b).toMatch(/^[0-9a-f]{48}$/);
    expect(a).not.toBe(b);
  });

  it.each([
    ["48 hex minusculos", "0123456789abcdef".repeat(3), true],
    ["token gerado", gerarTokenLink(), true],
    ["maiusculas", "A".repeat(48), false],
    ["47 caracteres", "a".repeat(47), false],
    ["49 caracteres", "a".repeat(49), false],
    ["caractere fora do hex", `${"a".repeat(47)}g`, false],
    ["texto de caminho", "../../etc/passwd", false],
    ["com quebra de linha no fim", `${"a".repeat(48)}\n`, false],
    ["vazio", "", false],
    ["undefined", undefined, false],
    ["numero", 123, false],
    ["objeto", {}, false],
    ["array", [TOKEN], false],
  ])("%s", (_nome, valor, esperado) => {
    expect(tokenLinkValido(valor)).toBe(esperado);
  });
});

describe("classificarLink", () => {
  it("OK com token, sem revogacao, expiracao futura e cotacao ABERTA", () => {
    expect(classificarLink({ fornecedor: fornecedor(), cotacao: { status: "ABERTA" }, agora: AGORA })).toBe("OK");
  });

  it("INDISPONIVEL sem token", () => {
    expect(classificarLink({ fornecedor: fornecedor({ linkToken: null }), cotacao: { status: "ABERTA" }, agora: AGORA })).toBe("INDISPONIVEL");
  });

  it("INDISPONIVEL revogado", () => {
    expect(classificarLink({ fornecedor: fornecedor({ linkRevogadoEm: AGORA }), cotacao: { status: "ABERTA" }, agora: AGORA })).toBe("INDISPONIVEL");
  });

  it("INDISPONIVEL sem data de expiracao", () => {
    expect(classificarLink({ fornecedor: fornecedor({ linkExpiraEm: null }), cotacao: { status: "ABERTA" }, agora: AGORA })).toBe("INDISPONIVEL");
  });

  it("expiracao: 1 ms antes ainda vale, no instante exato ja esta indisponivel", () => {
    const antes = fornecedor({ linkExpiraEm: new Date(AGORA.getTime() + 1) });
    const exato = fornecedor({ linkExpiraEm: new Date(AGORA.getTime()) });
    const depois = fornecedor({ linkExpiraEm: new Date(AGORA.getTime() - 1) });
    expect(classificarLink({ fornecedor: antes, cotacao: { status: "ABERTA" }, agora: AGORA })).toBe("OK");
    expect(classificarLink({ fornecedor: exato, cotacao: { status: "ABERTA" }, agora: AGORA })).toBe("INDISPONIVEL");
    expect(classificarLink({ fornecedor: depois, cotacao: { status: "ABERTA" }, agora: AGORA })).toBe("INDISPONIVEL");
  });

  it.each(["RASCUNHO", "FECHADA", "CANCELADA", "QUALQUER"])("INDISPONIVEL com cotacao %s", (status) => {
    expect(classificarLink({ fornecedor: fornecedor(), cotacao: { status }, agora: AGORA })).toBe("INDISPONIVEL");
  });
});

describe("montarUrlLink", () => {
  it("junta base e token", () => {
    expect(montarUrlLink("https://app.exemplo.test", TOKEN)).toBe(`https://app.exemplo.test/cotacao/${TOKEN}`);
  });

  it("remove barras finais da base", () => {
    expect(montarUrlLink("https://app.exemplo.test///", TOKEN)).toBe(`https://app.exemplo.test/cotacao/${TOKEN}`);
  });

  it.each(["", "   ", undefined, null])("base vazia (%p) e LINK_INDISPONIVEL e cita APP_BASE_URL sem o token", (base) => {
    let erro: unknown;
    try {
      montarUrlLink(base as string, TOKEN);
    } catch (e) {
      erro = e;
    }
    expect(erro).toBeInstanceOf(CotacaoError);
    expect((erro as CotacaoError).codigo).toBe("LINK_INDISPONIVEL");
    expect(JSON.stringify((erro as CotacaoError).getResponse())).toContain("APP_BASE_URL");
    expect(JSON.stringify((erro as CotacaoError).getResponse())).not.toContain(TOKEN);
  });
});

describe("montarLinhasDoLink", () => {
  it("usa a posicao como linha fisica, o fornecedor do token e a cotacao informada", () => {
    const linhas = montarLinhasDoLink(
      [
        { codigo: "I01", preco: "12,50", prazoDias: "3", observacao: "ok" },
        { codigo: "I02", preco: "" },
      ],
      { numeroCotacao: "C-0007", fornecedorCodigo: "F02" },
    );
    expect(linhas).toEqual([
      { linha: 1, cotacao: "C-0007", fornecedor: "F02", item: "I01", preco: "12,50", prazo: "3", observacao: "ok" },
      { linha: 2, cotacao: "C-0007", fornecedor: "F02", item: "I02", preco: "", prazo: "", observacao: "" },
    ]);
  });
});

describe("LIMITES_COTACAO_PUBLICA", () => {
  it("tem os quatro baldes definidos pelo plano", () => {
    expect(LIMITES_COTACAO_PUBLICA).toEqual({
      porIpReal: { max: 60, janelaMs: 60_000 },
      porIpSocketCompartilhado: { max: 20, janelaMs: 60_000 },
      porToken: { max: 120, janelaMs: 3_600_000 },
      tetoDaRota: { max: 300, janelaMs: 60_000 },
    });
  });
});
