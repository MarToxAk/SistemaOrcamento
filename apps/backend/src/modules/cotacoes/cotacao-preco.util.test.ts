import { ehPrecoVazio, formatarPrecoParaCsv, interpretarPrazo, interpretarPreco } from "./cotacao-preco.util";

describe("interpretarPreco (aceitos)", () => {
  const aceitos: Array<[string, string]> = [
    ["12,50", "12.50"],
    ["1234,50", "1234.50"],
    ["1.234,50", "1234.50"],
    ["12.50", "12.50"],
    ["12", "12.00"],
    ["12,5", "12.50"],
    ["R$ 12,50", "12.50"],
    ["R$12,50", "12.50"],
    ["0,125", "0.125"],
    ["0.125", "0.125"],
    ["12.3456", "12.3456"],
    ["1.234.567,89", "1234567.89"],
    ["1.234.567", "1234567.00"],
    ["  7,9  ", "7.90"],
    ["007,5", "7.50"],
    ["99999999,9999", "99999999.9999"],
    ["0,0001", "0.0001"],
    ["12,3456", "12.3456"],
    ["1250,00", "1250.00"],
    ["1250.00", "1250.00"],
    ["10.5", "10.50"],
    ["1,234", "1.234"],
  ];
  it.each(aceitos)("%s -> %s", (entrada, esperado) => {
    expect(interpretarPreco(entrada)).toEqual({ ok: true, valor: esperado });
  });
});

describe("interpretarPreco (rejeitados)", () => {
  it('"1.250" e ambiguo e a mensagem sugere 1250,00 ou 1250.00', () => {
    const r = interpretarPreco("1.250");
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.erro).toContain("ambíguo");
      expect(r.erro).toContain("1250,00");
      expect(r.erro).toContain("1250.00");
    }
  });

  it('"100.500" e "999.999" tambem sao ambiguos; "0.125" nao e', () => {
    expect(interpretarPreco("100.500").ok).toBe(false);
    expect(interpretarPreco("999.999").ok).toBe(false);
    expect(interpretarPreco("0.125").ok).toBe(true);
  });

  it('"1.2500" (4 casas) e aceito: nao e a forma ambigua', () => {
    expect(interpretarPreco("1.2500")).toEqual({ ok: true, valor: "1.2500" });
  });

  it('"1,234.56" mistura separadores', () => {
    const r = interpretarPreco("1,234.56");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toContain("mistura");
  });

  it("mais de 4 decimais", () => {
    const r = interpretarPreco("12.34567");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toContain("4 casas");
    expect(interpretarPreco("12,34567").ok).toBe(false);
  });

  it.each(["0", "0,00", "0.0000", "000"])("zero (%s) e rejeitado", (entrada) => {
    const r = interpretarPreco(entrada);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toContain("maior que zero");
  });

  it.each(["-5", "-5,00", " -1"])("negativo (%s) e rejeitado", (entrada) => {
    const r = interpretarPreco(entrada);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toContain("negativo");
  });

  it.each(["abc", "12 reais", "R$", "1 234,50", "12,50,3", "1..2", "1.2.3", ",5", "12,"])(
    "texto invalido (%s) e rejeitado",
    (entrada) => {
      expect(interpretarPreco(entrada).ok).toBe(false);
    },
  );

  it.each(["1e3", "1E3", "2e-2", "1,5e2"])("notacao exponencial (%s) e rejeitada", (entrada) => {
    const r = interpretarPreco(entrada);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toContain("científica");
  });

  it("acima de 99999999,9999 e rejeitado", () => {
    const r = interpretarPreco("100000000");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toContain("alto demais");
    expect(interpretarPreco("100.000.000,00").ok).toBe(false);
  });

  it("vazio e rejeitado por interpretarPreco (o chamador usa ehPrecoVazio antes)", () => {
    expect(interpretarPreco("").ok).toBe(false);
    expect(interpretarPreco(null).ok).toBe(false);
    expect(interpretarPreco(undefined).ok).toBe(false);
  });

  it("a mensagem cita o texto recebido e corta textos longos", () => {
    const r = interpretarPreco("x".repeat(100));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro.length).toBeLessThan(200);
  });
});

describe("ehPrecoVazio", () => {
  it("branco, espacos, null e undefined sao vazios; valores nao", () => {
    expect(ehPrecoVazio("")).toBe(true);
    expect(ehPrecoVazio("   ")).toBe(true);
    expect(ehPrecoVazio(null)).toBe(true);
    expect(ehPrecoVazio(undefined)).toBe(true);
    expect(ehPrecoVazio("0")).toBe(false);
    expect(ehPrecoVazio("abc")).toBe(false);
  });
});

describe("interpretarPrazo", () => {
  it.each([
    ["", null],
    ["   ", null],
    ["7", 7],
    ["0", 0],
    ["365", 365],
    [" 30 ", 30],
  ])("%j -> %j", (entrada, esperado) => {
    expect(interpretarPrazo(entrada)).toEqual({ ok: true, valor: esperado });
  });

  it.each(["366", "-1", "7 dias", "1.5", "1,5", "abc", "99999"])("%s e erro", (entrada) => {
    const r = interpretarPrazo(entrada);
    expect(r.ok).toBe(false);
  });

  it("null e undefined sao vazios", () => {
    expect(interpretarPrazo(null)).toEqual({ ok: true, valor: null });
    expect(interpretarPrazo(undefined)).toEqual({ ok: true, valor: null });
  });
});

describe("formatarPrecoParaCsv", () => {
  it.each([
    ["12.50", "12,50"],
    ["12.5000", "12,50"],
    ["1234.5", "1234,50"],
    ["12", "12,00"],
    ["0.125", "0,125"],
    ["12.3456", "12,3456"],
    ["12.3400", "12,34"],
  ])("%s -> %s", (entrada, esperado) => {
    expect(formatarPrecoParaCsv(entrada)).toBe(esperado);
  });

  it("aceita number", () => {
    expect(formatarPrecoParaCsv(7.9)).toBe("7,90");
  });

  it("ida e volta: formatar e interpretar devolve o mesmo valor", () => {
    for (const canonico of ["12.50", "0.125", "1234567.89", "12.3456"]) {
      const r = interpretarPreco(formatarPrecoParaCsv(canonico));
      expect(r).toEqual({ ok: true, valor: canonico });
    }
  });
});
