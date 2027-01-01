import {
  agruparConjuntos,
  CAMPOS_FISCAIS_NOVOS,
  COLUNAS_CONJUNTO,
  CONJUNTO_GERAL,
  escolherConjunto,
  GrupoFiscal,
  lerPadraoIbsCbs,
  NCM_COBERTURA_MINIMA,
  NCM_MINIMO_PRODUTOS,
  padroesFiscais,
  problemaReducao,
} from "./athos-produto-fiscal.util";

const NCM = "99000001";

/** Conjunto coerente com substituicao tributaria. */
const ST = {
  icms: "FF",
  icmsnfe: "FF",
  tributacao: "60",
  tributacaonfe: "60",
  codigocsosn: "500",
  codigocsosnnfe: "500",
  idcfopsaida: "5405",
  cfopsat: "5405",
};

type Campos = Partial<Record<(typeof COLUNAS_CONJUNTO)[number], string | null>> & {
  ncm?: string | null;
};

const linhas = (campos: Campos, total: number) =>
  Array.from({ length: total }, () => ({ ...campos }));

const grupos = (...partes: ReturnType<typeof linhas>[]): GrupoFiscal[] =>
  agruparConjuntos(partes.flat());

describe("constantes do conjunto fiscal", () => {
  it("lista as 8 colunas na ordem da especificacao", () => {
    expect([...COLUNAS_CONJUNTO]).toEqual([
      "icms",
      "icmsnfe",
      "tributacao",
      "tributacaonfe",
      "codigocsosn",
      "codigocsosnnfe",
      "idcfopsaida",
      "cfopsat",
    ]);
  });

  it("conjunto geral sem substituicao tributaria e limites do NCM", () => {
    expect(CONJUNTO_GERAL).toEqual({
      icms: "FF",
      icmsnfe: "FF",
      tributacao: "00",
      tributacaonfe: "00",
      codigocsosn: "102",
      codigocsosnnfe: "102",
      idcfopsaida: "5102",
      cfopsat: "5102",
    });
    expect(NCM_MINIMO_PRODUTOS).toBe(5);
    expect(NCM_COBERTURA_MINIMA).toBe(0.8);
  });
});

describe("agruparConjuntos", () => {
  it("conta por ncm e pelas 8 colunas, com string vazia igual a null", () => {
    const resultado = agruparConjuntos([
      { ...ST, ncm: NCM },
      { ...ST, ncm: NCM },
      { ...ST, ncm: "" },
      { ...ST, ncm: null },
      { ...ST, ncm: NCM, icms: "" },
      { ...ST, ncm: NCM, icms: null },
    ]);

    expect(resultado).toHaveLength(3);
    expect(resultado).toContainEqual({ ...ST, ncm: NCM, total: 2 });
    expect(resultado).toContainEqual({ ...ST, ncm: null, total: 2 });
    expect(resultado).toContainEqual({ ...ST, ncm: NCM, icms: null, total: 2 });
  });
});

describe("referencia: so conjunto completo e coerente", () => {
  const referenciaDe = (campos: Campos) =>
    escolherConjunto({}, NCM, grupos(linhas({ ...campos, ncm: NCM }, 5))).origem === "ncm";

  it("aceita o conjunto com substituicao e o conjunto geral", () => {
    expect(referenciaDe(ST)).toBe(true);
    expect(referenciaDe(CONJUNTO_GERAL)).toBe(true);
  });

  it.each(COLUNAS_CONJUNTO)("recusa %s vazio", (coluna) => {
    expect(referenciaDe({ ...ST, [coluna]: "" })).toBe(false);
    expect(referenciaDe({ ...ST, [coluna]: null })).toBe(false);
  });

  it.each([
    ["CSOSN diferente entre os lados", { codigocsosnnfe: "201" }],
    ["tributacao diferente entre os lados", { tributacaonfe: "70" }],
    ["CFOP diferente entre os lados", { cfopsat: "5403" }],
    ["CSOSN 500 com tributacao 00", { tributacao: "00", tributacaonfe: "00" }],
    ["CSOSN 500 com CFOP 5102", { idcfopsaida: "5102", cfopsat: "5102" }],
    ["CSOSN 102 com CFOP 5405", { codigocsosn: "102", codigocsosnnfe: "102" }],
  ])("recusa %s", (_nome, campos) => {
    expect(referenciaDe({ ...ST, ...campos })).toBe(false);
  });

  it("recusa CSOSN 900 mesmo com o resto coerente", () => {
    expect(referenciaDe({ ...CONJUNTO_GERAL, codigocsosn: "900", codigocsosnnfe: "900" })).toBe(false);
  });

  it.each(["201", "202", "203", "500"])("CSOSN %s e de substituicao", (csosn) => {
    expect(referenciaDe({ ...ST, codigocsosn: csosn, codigocsosnnfe: csosn })).toBe(true);
  });

  it.each(["10", "30", "60", "70"])("tributacao %s e de substituicao", (trib) => {
    expect(referenciaDe({ ...ST, tributacao: trib, tributacaonfe: trib })).toBe(true);
  });
});

describe("escolherConjunto: valores enviados", () => {
  const outro = { ...ST, idcfopsaida: "5403", cfopsat: "5403" };

  it("os enviados filtram as referencias e o maior total vence", () => {
    const base = grupos(
      linhas({ ...ST, ncm: "1" }, 2),
      linhas({ ...outro, ncm: "2" }, 3),
      linhas({ ...CONJUNTO_GERAL, ncm: "1" }, 10),
    );

    expect(escolherConjunto({ codigocsosn: "500" }, null, base)).toEqual({
      valores: outro,
      origem: "enviado",
      semReferencia: false,
    });
    expect(escolherConjunto({ idcfopsaida: "5405" }, null, base).valores).toEqual(ST);
  });

  it("soma o mesmo conjunto de NCMs diferentes antes de comparar", () => {
    const base = grupos(
      linhas({ ...ST, ncm: "1" }, 2),
      linhas({ ...ST, ncm: "2" }, 2),
      linhas({ ...outro, ncm: "3" }, 3),
    );

    expect(escolherConjunto({ codigocsosn: "500" }, null, base).valores).toEqual(ST);
  });

  it("empate vai para a menor chave", () => {
    const base = grupos(linhas({ ...ST, ncm: "1" }, 2), linhas({ ...outro, ncm: "1" }, 2));
    const invertida = [...base].reverse();

    expect(escolherConjunto({ codigocsosn: "500" }, null, base).valores).toEqual(outro);
    expect(escolherConjunto({ codigocsosn: "500" }, null, invertida).valores).toEqual(outro);
  });

  it("enviado tem prioridade sobre o NCM", () => {
    const base = grupos(linhas({ ...ST, ncm: NCM }, 8), linhas({ ...CONJUNTO_GERAL, ncm: "1" }, 1));

    expect(escolherConjunto({ tributacao: "00" }, NCM, base)).toEqual({
      valores: CONJUNTO_GERAL,
      origem: "enviado",
      semReferencia: false,
    });
  });

  it.each([
    ["codigocsosn", "codigocsosnnfe"],
    ["codigocsosnnfe", "codigocsosn"],
  ])("CSOSN so em %s vale para os dois, mesmo sem referencia", (enviado, espelhado) => {
    expect(escolherConjunto({ [enviado]: "500" }, null, [])).toEqual({
      valores: { [enviado]: "500", [espelhado]: "500" },
      origem: "enviado",
      semReferencia: true,
    });
  });

  it("sem referencia nao preenche mais nada do conjunto", () => {
    const base = grupos(linhas({ ...ST, ncm: NCM }, 9));

    expect(escolherConjunto({ tributacao: "90" }, NCM, base)).toEqual({
      valores: {},
      origem: "enviado",
      semReferencia: true,
    });
  });

  it("CSOSN diferente nos dois lados nao casa com referencia alguma", () => {
    const base = grupos(linhas(ST, 9));

    expect(escolherConjunto({ codigocsosn: "500", codigocsosnnfe: "102" }, null, base)).toEqual({
      valores: { codigocsosn: "500", codigocsosnnfe: "102" },
      origem: "enviado",
      semReferencia: true,
    });
  });
});

describe("escolherConjunto: NCM e geral", () => {
  const geral = { valores: CONJUNTO_GERAL, origem: "geral", semReferencia: false };

  it("5 produtos com 4 no mesmo conjunto qualifica", () => {
    const base = grupos(linhas({ ...ST, ncm: NCM }, 4), linhas({ ...CONJUNTO_GERAL, ncm: NCM }, 1));

    expect(escolherConjunto({}, NCM, base)).toEqual({
      valores: ST,
      origem: "ncm",
      semReferencia: false,
    });
  });

  it("4 produtos nao qualifica", () => {
    expect(escolherConjunto({}, NCM, grupos(linhas({ ...ST, ncm: NCM }, 4)))).toEqual(geral);
  });

  it("5 produtos com 3 no mesmo conjunto nao qualifica", () => {
    const base = grupos(linhas({ ...ST, ncm: NCM }, 3), linhas({ ...CONJUNTO_GERAL, ncm: NCM }, 2));

    expect(escolherConjunto({}, NCM, base)).toEqual(geral);
  });

  it("produtos incompletos ou incoerentes ficam fora da conta dos 80%", () => {
    const base = grupos(
      linhas({ ...ST, ncm: NCM }, 4),
      linhas({ ...CONJUNTO_GERAL, ncm: NCM }, 1),
      linhas({ ...ST, ncm: NCM, cfopsat: null }, 6),
      linhas({ ...ST, ncm: NCM, tributacao: "00" }, 6),
    );

    expect(escolherConjunto({}, NCM, base)).toEqual({
      valores: ST,
      origem: "ncm",
      semReferencia: false,
    });
  });

  it("produtos incompletos ou incoerentes nao completam o minimo de 5", () => {
    const base = grupos(
      linhas({ ...ST, ncm: NCM }, 4),
      linhas({ ...ST, ncm: NCM, cfopsat: null }, 3),
      linhas({ ...ST, ncm: NCM, tributacao: "00" }, 3),
    );

    expect(escolherConjunto({}, NCM, base)).toEqual(geral);
  });

  it("entre os coerentes, 3 de 5 continua sem qualificar", () => {
    const base = grupos(
      linhas({ ...ST, ncm: NCM }, 3),
      linhas({ ...CONJUNTO_GERAL, ncm: NCM }, 2),
      linhas({ ...ST, ncm: NCM, cfopsat: null }, 9),
    );

    expect(escolherConjunto({}, NCM, base)).toEqual(geral);
  });

  it("outro NCM nao conta e NCM nao enviado usa o geral", () => {
    const base = grupos(linhas({ ...ST, ncm: NCM }, 9));

    expect(escolherConjunto({}, "99000002", base)).toEqual(geral);
    expect(escolherConjunto({}, undefined, base)).toEqual(geral);
    expect(escolherConjunto({}, null, base)).toEqual(geral);
  });

  it("valor null ou ausente nao conta como enviado", () => {
    const base = grupos(linhas({ ...ST, ncm: NCM }, 9));

    expect(escolherConjunto({ codigocsosn: null, icms: undefined }, NCM, base).origem).toBe("ncm");
  });
});

describe("CAMPOS_FISCAIS_NOVOS", () => {
  it("lista as colunas novas, sem repetir", () => {
    expect([...CAMPOS_FISCAIS_NOVOS].sort()).toEqual(
      [
        "cstibscbs",
        "cclasstribibscbs",
        "ibsaliquota",
        "cbsaliquota",
        "utilizareducaoibscbs",
        "porcreducaoibs",
        "porcreducaocbs",
        "cest",
        "ncmex",
        "ncmtipo",
        "idcfopsaidaiterestadual",
        "cfoptroca",
        "piscstnfe",
        "cofinscstnfe",
        "pisaliquota",
        "pisaliquotanfe",
        "cofinsaliquota",
        "cofinsaliquotanfe",
        "ipi",
        "ipicst",
        "ipisaida",
        "codigoenquadramentoipi",
        "codigobeneficiofiscal",
        "codigobeneficiofiscalnfe",
        "tributacaonfesimples",
        "tributacaonfelucro",
      ].sort(),
    );
  });
});

describe("padroesFiscais", () => {
  const fixos = {
    pisaliquota: 0,
    pisaliquotanfe: 0,
    cofinsaliquota: 0,
    cofinsaliquotanfe: 0,
    ipi: 0,
    ncmtipo: 0,
    utilizareducaoibscbs: false,
    porcreducaoibs: 0,
    porcreducaocbs: 0,
  };

  it("espelha PIS, COFINS e tributacao e preenche o CFOP interestadual da venda 5102", () => {
    const resultado = padroesFiscais({
      piscst: "91",
      cofinscst: "92",
      tributacaonfe: "90",
      idcfopsaida: "5102",
    });

    expect(resultado).toEqual({
      valores: {
        ...fixos,
        piscstnfe: "91",
        cofinscstnfe: "92",
        tributacaonfesimples: "90",
        tributacaonfelucro: "90",
        idcfopsaidaiterestadual: "6102",
      },
      semCfopInterestadual: false,
    });
  });

  it("sem origem do espelho nao inventa valor; outro CFOP fica sem interestadual", () => {
    expect(padroesFiscais({ idcfopsaida: "5405" })).toEqual({
      valores: fixos,
      semCfopInterestadual: true,
    });
    expect(padroesFiscais({ piscst: null }).valores).toEqual(fixos);
  });

  it("CFOP interestadual informado nao gera aviso", () => {
    const resultado = padroesFiscais({ idcfopsaida: "5405", idcfopsaidaiterestadual: "6999" });

    expect(resultado.semCfopInterestadual).toBe(false);
  });

  it("nunca da padrao aos campos que e melhor deixar vazios nem a IBS/CBS", () => {
    const { valores } = padroesFiscais({ idcfopsaida: "5102", piscst: "91" });

    for (const campo of [
      "cest",
      "ncmex",
      "ipicst",
      "ipisaida",
      "codigoenquadramentoipi",
      "codigobeneficiofiscal",
      "codigobeneficiofiscalnfe",
      "cfoptroca",
      "cstibscbs",
      "cclasstribibscbs",
      "ibsaliquota",
      "cbsaliquota",
    ]) {
      expect(valores).not.toHaveProperty(campo);
    }
  });
});

describe("lerPadraoIbsCbs", () => {
  const CST_DE_TESTE = "999";
  const CLASSE_DE_TESTE = "999999";
  const completo = {
    ATHOS_PADRAO_IBSCBS_CST: CST_DE_TESTE,
    ATHOS_PADRAO_IBSCBS_CCLASSTRIB: CLASSE_DE_TESTE,
    ATHOS_PADRAO_IBS_ALIQUOTA: "1.5",
    ATHOS_PADRAO_CBS_ALIQUOTA: "2",
  };
  const variaveis = Object.keys(completo) as (keyof typeof completo)[];

  it("as quatro vazias ou ausentes: ausente", () => {
    expect(lerPadraoIbsCbs({})).toEqual({ estado: "ausente" });
    expect(
      lerPadraoIbsCbs(Object.fromEntries(variaveis.map((nome) => [nome, "  "]))),
    ).toEqual({ estado: "ausente" });
  });

  it.each(variaveis)("sem %s: parcial", (nome) => {
    expect(lerPadraoIbsCbs({ ...completo, [nome]: "" })).toEqual({ estado: "parcial" });
    expect(lerPadraoIbsCbs({ [nome]: completo[nome] })).toEqual({ estado: "parcial" });
  });

  it("completo: apara os espacos e converte as aliquotas", () => {
    expect(
      lerPadraoIbsCbs({ ...completo, ATHOS_PADRAO_IBSCBS_CST: ` ${CST_DE_TESTE} ` }),
    ).toEqual({
      estado: "ok",
      valores: {
        cstibscbs: CST_DE_TESTE,
        cclasstribibscbs: CLASSE_DE_TESTE,
        ibsaliquota: 1.5,
        cbsaliquota: 2,
      },
    });
    expect(
      lerPadraoIbsCbs({ ...completo, ATHOS_PADRAO_IBS_ALIQUOTA: "0", ATHOS_PADRAO_CBS_ALIQUOTA: "100" }),
    ).toMatchObject({ estado: "ok" });
  });

  it.each([
    ["ATHOS_PADRAO_IBSCBS_CST", "99"],
    ["ATHOS_PADRAO_IBSCBS_CST", "99A"],
    ["ATHOS_PADRAO_IBSCBS_CCLASSTRIB", "99999"],
    ["ATHOS_PADRAO_IBS_ALIQUOTA", "1,5"],
    ["ATHOS_PADRAO_IBS_ALIQUOTA", "-1"],
    ["ATHOS_PADRAO_CBS_ALIQUOTA", "100.001"],
    ["ATHOS_PADRAO_CBS_ALIQUOTA", "1e1"],
    ["ATHOS_PADRAO_CBS_ALIQUOTA", "1."],
  ])("%s = %s: invalido", (nome, valor) => {
    expect(lerPadraoIbsCbs({ ...completo, [nome]: valor })).toEqual({ estado: "invalido" });
  });
});

describe("problemaReducao", () => {
  it("reducao acima de 0 exige utilizar a reducao", () => {
    expect(problemaReducao(false, 10, 0)).toContain("utilizareducaoibscbs");
    expect(problemaReducao(null, 0, 10)).toContain("utilizareducaoibscbs");
    expect(problemaReducao(undefined, "10", null)).toContain("utilizareducaoibscbs");
  });

  it("aceita com a reducao ligada ou sem percentual", () => {
    expect(problemaReducao(true, 10, 20)).toBeNull();
    expect(problemaReducao(false, 0, 0)).toBeNull();
    expect(problemaReducao(null, null, undefined)).toBeNull();
  });
});
