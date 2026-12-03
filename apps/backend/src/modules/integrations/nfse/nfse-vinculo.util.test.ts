import {
  JANELA_DIAS_VINCULO,
  MAX_SUGESTOES_POR_NOTA,
  TOLERANCIA_VALOR_VINCULO,
  TituloCandidato,
  classificarVinculo,
} from "./nfse-vinculo.util";

// Nota emitida em 2026-12-03 12:00 UTC (09:00 em Sao Paulo)
const NOTA = { valor: 150, dataEmissao: new Date("2026-12-03T12:00:00.000Z") };

function titulo(parcial: Partial<TituloCandidato> & { idcontareceber: number }): TituloCandidato {
  return {
    idcliente: 10,
    valor: 150,
    datavencimento: "2026-12-13",
    dataemissao: null,
    ...parcial,
  };
}

describe("classificarVinculo", () => {
  it("expoe as constantes da decisao 6a", () => {
    expect(TOLERANCIA_VALOR_VINCULO).toBe(2.0);
    expect(JANELA_DIAS_VINCULO).toBe(30);
    expect(MAX_SUGESTOES_POR_NOTA).toBe(5);
  });

  it("um cliente e um titulo a R$1,99 e 10 dias: automatico", () => {
    const t = titulo({ idcontareceber: 1, valor: 151.99 });
    expect(classificarVinculo(NOTA, [10], [t])).toEqual({ tipo: "automatico", titulo: t });
  });

  it("R$2,00 exatos ainda casa (centavos inteiros, sem erro de ponto flutuante)", () => {
    const t = titulo({ idcontareceber: 1, valor: 152.0 });
    expect(classificarVinculo(NOTA, [10], [t]).tipo).toBe("automatico");
    const t2 = titulo({ idcontareceber: 2, valor: 148.0 });
    expect(classificarVinculo(NOTA, [10], [t2]).tipo).toBe("automatico");
  });

  it("R$2,01 de diferenca nao e candidato: nenhum", () => {
    const t = titulo({ idcontareceber: 1, valor: 152.01 });
    expect(classificarVinculo(NOTA, [10], [t])).toEqual({ tipo: "nenhum" });
  });

  it("dois titulos dentro da tolerancia e da janela: sugestoes varios_titulos, mais proximo primeiro", () => {
    const longe = titulo({ idcontareceber: 1, datavencimento: "2026-12-25" });
    const perto = titulo({ idcontareceber: 2, datavencimento: "2026-12-05" });
    const decisao = classificarVinculo(NOTA, [10], [longe, perto]);
    expect(decisao.tipo).toBe("sugestoes");
    if (decisao.tipo !== "sugestoes") return;
    expect(decisao.motivo).toBe("varios_titulos");
    expect(decisao.titulos.map((t) => t.idcontareceber)).toEqual([2, 1]);
  });

  it("um titulo com valor casando mas a 45 dias: sugestoes data_distante", () => {
    const t = titulo({ idcontareceber: 1, datavencimento: "2027-01-17" });
    const decisao = classificarVinculo(NOTA, [10], [t]);
    expect(decisao).toEqual({ tipo: "sugestoes", motivo: "data_distante", titulos: [t] });
  });

  it("exatamente 30 dias ainda esta na janela; 31 nao", () => {
    const dentro = titulo({ idcontareceber: 1, datavencimento: "2027-01-02" });
    expect(classificarVinculo(NOTA, [10], [dentro]).tipo).toBe("automatico");
    const fora = titulo({ idcontareceber: 2, datavencimento: "2027-01-03" });
    expect(classificarVinculo(NOTA, [10], [fora]).tipo).toBe("sugestoes");
  });

  it("usa dataemissao do titulo quando existir, senao datavencimento", () => {
    // vencimento distante, mas emissao do titulo proxima da nota
    const t = titulo({ idcontareceber: 1, datavencimento: "2027-03-01", dataemissao: "2026-12-01" });
    expect(classificarVinculo(NOTA, [10], [t]).tipo).toBe("automatico");
  });

  it("a data da nota e o dia em Sao Paulo (UTC-3)", () => {
    // 2026-12-04 01:00 UTC = 2026-12-03 22:00 em Sao Paulo
    const nota = { valor: 150, dataEmissao: new Date("2026-12-04T01:00:00.000Z") };
    const t = titulo({ idcontareceber: 1, datavencimento: "2027-01-02" }); // 30 dias de 2026-12-03
    expect(classificarVinculo(nota, [10], [t]).tipo).toBe("automatico");
  });

  it("dois clientes com um titulo casando em cada: varios_clientes, nunca automatico", () => {
    const a = titulo({ idcontareceber: 1, idcliente: 10 });
    const b = titulo({ idcontareceber: 2, idcliente: 11 });
    const decisao = classificarVinculo(NOTA, [10, 11], [a, b]);
    expect(decisao.tipo).toBe("sugestoes");
    if (decisao.tipo !== "sugestoes") return;
    expect(decisao.motivo).toBe("varios_clientes");
    expect(decisao.titulos).toHaveLength(2);
  });

  it("dois clientes e so um titulo casando ainda nao e automatico", () => {
    const a = titulo({ idcontareceber: 1, idcliente: 10 });
    expect(classificarVinculo(NOTA, [10, 11], [a]).tipo).toBe("sugestoes");
  });

  it("zero clientes: nenhum", () => {
    expect(classificarVinculo(NOTA, [], [titulo({ idcontareceber: 1 })])).toEqual({ tipo: "nenhum" });
  });

  it("titulo de cliente nao identificado e ignorado", () => {
    expect(classificarVinculo(NOTA, [10], [titulo({ idcontareceber: 1, idcliente: 99 })])).toEqual({
      tipo: "nenhum",
    });
  });

  it("mais de 5 candidatos: devolve so os 5 mais proximos", () => {
    const titulos = Array.from({ length: 7 }, (_, i) =>
      titulo({ idcontareceber: i + 1, datavencimento: `2026-12-${String(4 + i).padStart(2, "0")}` }),
    );
    const decisao = classificarVinculo(NOTA, [10], titulos);
    expect(decisao.tipo).toBe("sugestoes");
    if (decisao.tipo !== "sugestoes") return;
    expect(decisao.titulos.map((t) => t.idcontareceber)).toEqual([1, 2, 3, 4, 5]);
  });
});
