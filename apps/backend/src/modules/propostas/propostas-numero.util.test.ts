/**
 * Tabela de casos do util do numero proprio da proposta (Fase 56, plano 56-14). Funcoes puras: sem mocks.
 */
import { formatarNumeroProposta, numeroExibicaoProposta, parseNumeroProposta } from "./propostas-numero.util";

describe("formatarNumeroProposta", () => {
  it.each([
    [1, "P-0001"],
    [12, "P-0012"],
    [999, "P-0999"],
    [9999, "P-9999"],
    [12345, "P-12345"],
    [2147483647, "P-2147483647"],
  ])("formatarNumeroProposta(%d) = %s", (n, esperado) => {
    expect(formatarNumeroProposta(n)).toBe(esperado);
  });
});

describe("parseNumeroProposta", () => {
  it.each([
    ["P-0001", 1],
    ["p-12", 12],
    ["P-12345", 12345],
    ["  P-0012  ", 12],
    ["P-2147483647", 2147483647],
  ])("parseNumeroProposta(%j) = %d", (texto, esperado) => {
    expect(parseNumeroProposta(texto)).toBe(esperado);
  });

  it.each([
    ["12"],
    ["P-"],
    ["P-0"],
    ["P-0000"],
    ["P-99999999999"],
    ["P-2147483648"],
    ["P-12a"],
    ["P-1.5"],
    ["P--1"],
    ["X-0001"],
    [""],
  ])("parseNumeroProposta(%j) = null", (texto) => {
    expect(parseNumeroProposta(texto)).toBeNull();
  });

  it("valor que nao e texto devolve null", () => {
    expect(parseNumeroProposta(undefined as unknown as string)).toBeNull();
    expect(parseNumeroProposta(12 as unknown as string)).toBeNull();
  });

  it("e o inverso de formatarNumeroProposta", () => {
    for (const n of [1, 7, 1234, 99999]) expect(parseNumeroProposta(formatarNumeroProposta(n))).toBe(n);
  });
});

describe("numeroExibicaoProposta", () => {
  it("numero proprio devolve P-NNNN, mesmo havendo idorcamentoAthos", () => {
    expect(numeroExibicaoProposta({ numeroProposta: 1, idorcamentoAthos: null })).toBe("P-0001");
    expect(numeroExibicaoProposta({ numeroProposta: 12, idorcamentoAthos: 777 })).toBe("P-0012");
    expect(numeroExibicaoProposta({ numeroProposta: 5 })).toBe("P-0005");
  });

  it("so idorcamentoAthos (proposta legada) devolve o numero do Athos como texto", () => {
    expect(numeroExibicaoProposta({ numeroProposta: null, idorcamentoAthos: 777 })).toBe("777");
    expect(numeroExibicaoProposta({ idorcamentoAthos: 777 })).toBe("777");
  });

  it("nenhum dos dois devolve null", () => {
    expect(numeroExibicaoProposta({})).toBeNull();
    expect(numeroExibicaoProposta({ numeroProposta: null, idorcamentoAthos: null })).toBeNull();
    expect(numeroExibicaoProposta({ numeroProposta: undefined, idorcamentoAthos: undefined })).toBeNull();
  });
});
