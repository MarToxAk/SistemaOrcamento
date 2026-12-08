import { compararComUltimo, diaBrasilia, escolherUltimo } from "./cotacao-ultimo-preco.util";
import type { UltimoPrecoFonte } from "./cotacao-ultimo-preco.util";

function fonte(extra: Partial<UltimoPrecoFonte> & Pick<UltimoPrecoFonte, "fonte">): UltimoPrecoFonte {
  return {
    preco: "10.0000",
    unidade: "UN",
    dia: "2026-11-10",
    fornecedorNome: "Fornecedor Exemplo",
    fornecedorDocumento: "11222333000181",
    numeroNota: null,
    ...extra,
  };
}

describe("diaBrasilia", () => {
  it("02:30Z ainda e o dia anterior em Sao Paulo (UTC-3)", () => {
    expect(diaBrasilia(new Date("2026-12-08T02:30:00Z"))).toBe("2026-12-07");
  });

  it("03:00Z ja e o novo dia", () => {
    expect(diaBrasilia(new Date("2026-12-08T03:00:00Z"))).toBe("2026-12-08");
  });

  it("02:59:59.999Z ainda e o dia anterior", () => {
    expect(diaBrasilia(new Date("2026-12-08T02:59:59.999Z"))).toBe("2026-12-07");
  });

  it("virada do ano: 01 jan 01:00Z ainda e 31 dez", () => {
    expect(diaBrasilia(new Date("2027-01-01T01:00:00Z"))).toBe("2026-12-31");
  });

  it("uma string YYYY-MM-DD volta sem alteracao", () => {
    expect(diaBrasilia("2026-03-05")).toBe("2026-03-05");
  });

  it("valores invalidos devolvem null", () => {
    expect(diaBrasilia(null)).toBeNull();
    expect(diaBrasilia(undefined)).toBeNull();
    expect(diaBrasilia(new Date("nao-e-data"))).toBeNull();
    expect(diaBrasilia("05/03/2026")).toBeNull();
    expect(diaBrasilia("2026-02-30")).toBeNull();
    expect(diaBrasilia("")).toBeNull();
  });
});

describe("escolherUltimo", () => {
  it("sem nenhuma fonte devolve null", () => {
    expect(escolherUltimo(null, null)).toBeNull();
  });

  it("so Athos presente", () => {
    const athos = fonte({ fonte: "athos" });
    const r = escolherUltimo(athos, null)!;
    expect(r.fonte).toBe("athos");
    expect(r.ultimo).toBe(athos);
    expect(r.athos).toBe(athos);
    expect(r.nfe).toBeNull();
    expect(r.outras).toEqual([]);
  });

  it("so NF-e presente", () => {
    const nfe = fonte({ fonte: "nfe" });
    const r = escolherUltimo(null, nfe)!;
    expect(r.fonte).toBe("nfe");
    expect(r.ultimo).toBe(nfe);
    expect(r.athos).toBeNull();
  });

  it("o dia mais recente vence: Athos depois da NF-e", () => {
    const athos = fonte({ fonte: "athos", dia: "2026-11-20" });
    const nfe = fonte({ fonte: "nfe", dia: "2026-11-10" });
    const r = escolherUltimo(athos, nfe)!;
    expect(r.fonte).toBe("athos");
    expect(r.outras).toEqual([nfe]);
  });

  it("o dia mais recente vence: NF-e depois do Athos", () => {
    const athos = fonte({ fonte: "athos", dia: "2026-11-10" });
    const nfe = fonte({ fonte: "nfe", dia: "2026-11-20" });
    const r = escolherUltimo(athos, nfe)!;
    expect(r.fonte).toBe("nfe");
    expect(r.outras).toEqual([athos]);
  });

  it("no empate do dia a NF-e vence e o Athos continua visivel (D-21)", () => {
    const athos = fonte({ fonte: "athos", dia: "2026-11-15", preco: "9.0000" });
    const nfe = fonte({ fonte: "nfe", dia: "2026-11-15", preco: "9.5000" });
    const r = escolherUltimo(athos, nfe)!;
    expect(r.fonte).toBe("nfe");
    expect(r.ultimo.preco).toBe("9.5000");
    expect(r.athos).toBe(athos);
    expect(r.nfe).toBe(nfe);
    expect(r.outras).toEqual([athos]);
  });
});

describe("compararComUltimo", () => {
  const ultimo = { preco: "12.0000000000", unidade: "un" };

  it("12.5 contra 12 e alerta com 4.2 por cento", () => {
    expect(compararComUltimo({ precoCotado: "12.5000", unidadeCotada: "UN" }, ultimo)).toEqual({
      alerta: true,
      motivo: "maior",
      diferencaPercentual: "4.2",
    });
  });

  it("preco igual nao alerta", () => {
    expect(compararComUltimo({ precoCotado: "12.0000", unidadeCotada: "UN" }, ultimo)).toEqual({
      alerta: false,
      motivo: "igual_ou_menor",
      diferencaPercentual: null,
    });
  });

  it("preco menor nao alerta", () => {
    expect(compararComUltimo({ precoCotado: "11.9999", unidadeCotada: "UN" }, ultimo).alerta).toBe(false);
  });

  it("uma unidade na 4a casa ja alerta, sem tolerancia (D-22)", () => {
    const r = compararComUltimo({ precoCotado: "12.0001", unidadeCotada: "UN" }, ultimo);
    expect(r.alerta).toBe(true);
    expect(r.motivo).toBe("maior");
    expect(r.diferencaPercentual).toBe("0.0");
  });

  it("unidades diferentes nao alertam", () => {
    expect(compararComUltimo({ precoCotado: "99.0000", unidadeCotada: "CX" }, ultimo)).toEqual({
      alerta: false,
      motivo: "unidade_diferente",
      diferencaPercentual: null,
    });
  });

  it("unidade ausente em qualquer lado nao alerta", () => {
    expect(compararComUltimo({ precoCotado: "99.0000", unidadeCotada: null }, ultimo).motivo).toBe("unidade_diferente");
    expect(compararComUltimo({ precoCotado: "99.0000", unidadeCotada: "UN" }, { preco: "1", unidade: null }).motivo).toBe(
      "unidade_diferente",
    );
    expect(compararComUltimo({ precoCotado: "99.0000", unidadeCotada: "  " }, ultimo).motivo).toBe("unidade_diferente");
  });

  it("a unidade ignora caixa e espacos nas pontas", () => {
    expect(compararComUltimo({ precoCotado: "13", unidadeCotada: " Un " }, ultimo).alerta).toBe(true);
  });

  it("sem ultimo preco: sem referencia", () => {
    expect(compararComUltimo({ precoCotado: "13", unidadeCotada: "UN" }, null)).toEqual({
      alerta: false,
      motivo: "sem_referencia",
      diferencaPercentual: null,
    });
  });

  it("preco ilegivel: sem referencia (nunca alerta por engano)", () => {
    expect(compararComUltimo({ precoCotado: "abc", unidadeCotada: "UN" }, ultimo).motivo).toBe("sem_referencia");
    expect(compararComUltimo({ precoCotado: "1", unidadeCotada: "UN" }, { preco: "1e3", unidade: "UN" }).motivo).toBe(
      "sem_referencia",
    );
  });

  it("ultimo com 10 casas e comparado exatamente", () => {
    const u = { preco: "12.3456789012", unidade: "UN" };
    expect(compararComUltimo({ precoCotado: "12.3456", unidadeCotada: "UN" }, u).alerta).toBe(false);
    expect(compararComUltimo({ precoCotado: "12.3457", unidadeCotada: "UN" }, u).alerta).toBe(true);
  });

  const tabela: Array<[string, string, string, boolean, string | null]> = [
    ["10.0000", "10.0000", "igual_ou_menor", false, null],
    ["10.0001", "10.0000", "maior", true, "0.0"],
    ["10.5000", "10", "maior", true, "5.0"],
    ["10.0500", "10", "maior", true, "0.5"],
    ["0.0100", "0.0099", "maior", true, "1.0"],
    ["100", "99.9999999999", "maior", true, "0.0"],
    ["3.0000", "3.0000000001", "igual_ou_menor", false, null],
    ["20", "10", "maior", true, "100.0"],
    ["1.0050", "1", "maior", true, "0.5"],
    ["1.0049", "1", "maior", true, "0.5"],
  ];
  it.each(tabela)("tabela: cotado %s contra ultimo %s", (cotado, ult, motivo, alerta, percentual) => {
    const r = compararComUltimo({ precoCotado: cotado, unidadeCotada: "UN" }, { preco: ult, unidade: "UN" });
    expect(r.motivo).toBe(motivo);
    expect(r.alerta).toBe(alerta);
    expect(r.diferencaPercentual).toBe(percentual);
  });

  it("arredonda meio para cima em decimos de por cento (0.25 por cento vira 0.3)", () => {
    expect(compararComUltimo({ precoCotado: "100.25", unidadeCotada: "UN" }, { preco: "100", unidade: "UN" }).diferencaPercentual).toBe(
      "0.3",
    );
    expect(compararComUltimo({ precoCotado: "100.24", unidadeCotada: "UN" }, { preco: "100", unidade: "UN" }).diferencaPercentual).toBe(
      "0.2",
    );
  });

  it("ultimo zero: alerta sem percentual", () => {
    expect(compararComUltimo({ precoCotado: "1", unidadeCotada: "UN" }, { preco: "0", unidade: "UN" })).toEqual({
      alerta: true,
      motivo: "maior",
      diferencaPercentual: null,
    });
  });
});
