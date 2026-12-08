import {
  LIMITE_FORNECEDORES_COTACAO,
  LIMITE_ITENS_COTACAO,
  codigoFornecedor,
  codigoItem,
  formatarNumeroCotacao,
  formatarNumeroPedido,
  parseCodigoFornecedor,
  parseCodigoItem,
  parseNumeroCotacao,
  parseNumeroPedido,
} from "./cotacao-numero.util";
import { CotacaoError } from "./cotacoes.errors";

describe("numeracao da cotacao (D-23)", () => {
  it("formata C-NNNN com zeros e sem truncar", () => {
    expect(formatarNumeroCotacao(7)).toBe("C-0007");
    expect(formatarNumeroCotacao(12345)).toBe("C-12345");
  });

  it("formata PC-NNNN", () => {
    expect(formatarNumeroPedido(3)).toBe("PC-0003");
    expect(formatarNumeroPedido(10000)).toBe("PC-10000");
  });

  it("parseNumeroCotacao aceita C- sem diferenciar maiuscula", () => {
    expect(parseNumeroCotacao("C-0012")).toBe(12);
    expect(parseNumeroCotacao("c-12")).toBe(12);
    expect(parseNumeroCotacao("  C-5 ")).toBe(5);
    expect(parseNumeroCotacao("C-2147483647")).toBe(2147483647);
  });

  it("parseNumeroCotacao rejeita formas invalidas", () => {
    for (const ruim of ["P-0012", "PC-0012", "C-0", "C-", "C-12x", "C-2147483648", "12", "", "C--1"]) {
      expect(parseNumeroCotacao(ruim)).toBeNull();
    }
    expect(parseNumeroCotacao(undefined as unknown as string)).toBeNull();
  });

  it("parseNumeroPedido aceita so o prefixo PC-", () => {
    expect(parseNumeroPedido("PC-0012")).toBe(12);
    expect(parseNumeroPedido("pc-7")).toBe(7);
    for (const ruim of ["C-0012", "P-0012", "PC-0", "PC-", "PC-1x", "PC-2147483648"]) {
      expect(parseNumeroPedido(ruim)).toBeNull();
    }
  });

  it("formata os codigos estaveis do CSV", () => {
    expect(codigoItem(1)).toBe("I01");
    expect(codigoItem(100)).toBe("I100");
    expect(codigoFornecedor(2)).toBe("F02");
    expect(codigoFornecedor(50)).toBe("F50");
  });

  it("le os codigos do CSV (round trip, case-insensitive)", () => {
    expect(parseCodigoItem("i01")).toBe(1);
    expect(parseCodigoItem("I100")).toBe(100);
    expect(parseCodigoFornecedor("F02")).toBe(2);
    expect(parseCodigoFornecedor("f10")).toBe(10);
    for (const n of [1, 9, 10, 99, 100, 200]) {
      expect(parseCodigoItem(codigoItem(n))).toBe(n);
      expect(parseCodigoFornecedor(codigoFornecedor(n))).toBe(n);
    }
  });

  it("rejeita codigos invalidos e nao texto", () => {
    expect(parseCodigoItem("I1")).toBeNull();
    expect(parseCodigoItem("F01")).toBeNull();
    expect(parseCodigoItem("I00")).toBeNull();
    expect(parseCodigoItem("I0x")).toBeNull();
    expect(parseCodigoFornecedor("I01")).toBeNull();
    expect(parseCodigoFornecedor("F1")).toBeNull();
    expect(parseCodigoItem(1)).toBeNull();
    expect(parseCodigoItem(null)).toBeNull();
    expect(parseCodigoFornecedor(undefined)).toBeNull();
  });

  it("round trip de cotacao e pedido, inclusive acima de 4 digitos", () => {
    for (const n of [1, 9999, 10000, 2147483647]) {
      expect(parseNumeroCotacao(formatarNumeroCotacao(n))).toBe(n);
      expect(parseNumeroPedido(formatarNumeroPedido(n))).toBe(n);
    }
  });

  it("prefixos nao se confundem entre cotacao e pedido", () => {
    expect(parseNumeroCotacao(formatarNumeroPedido(1))).toBeNull();
    expect(parseNumeroPedido(formatarNumeroCotacao(1))).toBeNull();
  });

  it("codigos de item e fornecedor nao se confundem", () => {
    expect(parseCodigoItem(codigoFornecedor(1))).toBeNull();
    expect(parseCodigoFornecedor(codigoItem(1))).toBeNull();
  });

  it("exporta os limites", () => {
    expect(LIMITE_ITENS_COTACAO).toBe(200);
    expect(LIMITE_FORNECEDORES_COTACAO).toBe(50);
  });
});

describe("CotacaoError", () => {
  it("carrega codigo e corpo { statusCode, codigo, mensagem }", () => {
    const e = new CotacaoError("COTACAO_NAO_ENCONTRADA", "Cotacao nao encontrada.", 404);
    expect(e.getStatus()).toBe(404);
    expect(e.codigo).toBe("COTACAO_NAO_ENCONTRADA");
    expect(e.getResponse()).toEqual({ statusCode: 404, codigo: "COTACAO_NAO_ENCONTRADA", mensagem: "Cotacao nao encontrada." });
    expect(e.name).toBe("CotacaoError");
  });
});
