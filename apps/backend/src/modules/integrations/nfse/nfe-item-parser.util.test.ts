import { readFileSync } from "node:fs";
import { join } from "node:path";

import { LIMITE_DOCZIP_BYTES } from "./nfe-distribuicao.util";
import { decodificarEntidadesXml, extrairItensNfe, normalizarGtin } from "./nfe-item-parser.util";

const FIXTURE = readFileSync(join(__dirname, "__fixtures__", "nfe-compra-sintetica.xml"), "utf8");

function det(nItem: string, prod: string, extra = ""): string {
  return `<det nItem="${nItem}"><prod>${prod}</prod>${extra}</det>`;
}

function prodOk(extra: Partial<Record<string, string>> = {}): string {
  const campos: Record<string, string> = {
    cProd: "P1",
    cEAN: "SEM GTIN",
    xProd: "ITEM",
    NCM: "12345678",
    CFOP: "5102",
    uCom: "UN",
    qCom: "1.0000",
    vUnCom: "2.5000000000",
    vProd: "2.50",
    ...extra,
  };
  return Object.entries(campos)
    .map(([k, v]) => `<${k}>${v}</${k}>`)
    .join("");
}

function itensDe(xml: string) {
  const r = extrairItensNfe(xml);
  if (!r.ok) throw new Error(`esperava ok, veio ${r.motivo}`);
  return r;
}

describe("extrairItensNfe - fixture sintetica", () => {
  it("devolve 4 itens em ordem de nItem", () => {
    const r = itensDe(FIXTURE);
    expect(r.itens.map((i) => i.nItem)).toEqual([1, 2, 3, 4]);
    expect(r.descartados).toEqual([]);
  });

  it("item 1 tem GTIN valido", () => {
    const [i1] = itensDe(FIXTURE).itens;
    expect(i1.cEAN).toBe("7891234567895");
    expect(i1.gtin).toBe("7891234567895");
    expect(i1.cProd).toBe("CAN-001");
    expect(i1.ncm).toBe("96081000");
    expect(i1.cfop).toBe("5102");
    expect(i1.uCom).toBe("UN");
    expect(i1.qCom).toBe("10.0000");
    expect(i1.vUnCom).toBe("2.5000000000");
    expect(i1.vProd).toBe("25.00");
    expect(i1.vDesc).toBeNull();
  });

  it("item 2 e SEM GTIN: gtin null, texto decodificado e desconto lido", () => {
    const i2 = itensDe(FIXTURE).itens[1];
    expect(i2.cEAN).toBe("SEM GTIN");
    expect(i2.cEANTrib).toBe("SEM GTIN");
    expect(i2.gtin).toBeNull();
    expect(i2.xProd).toBe("PAPEL A4 & ENVELOPE");
    expect(i2.vDesc).toBe("5.00");
  });

  it("itens 3 e 4 dividem o cProd com precos diferentes mantidos como texto", () => {
    const [, , i3, i4] = itensDe(FIXTURE).itens;
    expect(i3.cProd).toBe("ABC-100");
    expect(i4.cProd).toBe("ABC-100");
    expect(i3.vUnCom).toBe("12.5000000000");
    expect(i4.vUnCom).toBe("13.2000000000");
    expect(i3.nItem).not.toBe(i4.nItem);
  });

  it("nao deixa vProd nem cEAN de outro bloco vazarem para o item", () => {
    const [i1, i2] = itensDe(FIXTURE).itens;
    // o <imposto> do fixture repete vProd (9999.99, 8888.88) e cEAN (1234567890123) fora do <prod>
    expect(i1.vProd).toBe("25.00");
    expect(i2.vProd).toBe("99.50");
    expect(i2.cEAN).toBe("SEM GTIN");
    expect(i2.gtin).toBeNull();
  });

  it("le documento com prefixo de namespace", () => {
    const xml = `<nfe:nfeProc><nfe:det nItem="1"><nfe:prod><nfe:cProd>X1</nfe:cProd><nfe:cEAN>7891234567895</nfe:cEAN><nfe:xProd>COISA</nfe:xProd><nfe:uCom>UN</nfe:uCom><nfe:qCom>2.0000</nfe:qCom><nfe:vUnCom>1.0000000000</nfe:vUnCom><nfe:vProd>2.00</nfe:vProd></nfe:prod></nfe:det></nfe:nfeProc>`;
    const r = itensDe(xml);
    expect(r.itens).toHaveLength(1);
    expect(r.itens[0].cProd).toBe("X1");
    expect(r.itens[0].gtin).toBe("7891234567895");
  });
});

describe("extrairItensNfe - entradas hostis e invalidas", () => {
  it("recusa DOCTYPE com entidade externa", () => {
    const xml = `<?xml version="1.0"?><!DOCTYPE nfeProc [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><nfeProc>${det("1", prodOk({ xProd: "&xxe;" }))}</nfeProc>`;
    expect(extrairItensNfe(xml)).toEqual({ ok: false, motivo: "dtd" });
  });

  it("recusa ENTITY e DOCTYPE em qualquer caixa", () => {
    expect(extrairItensNfe(`<!doctype a><a/>`)).toEqual({ ok: false, motivo: "dtd" });
    expect(extrairItensNfe(`<a><!entity x "y"></a>`)).toEqual({ ok: false, motivo: "dtd" });
  });

  it("recusa XML acima de 5 MiB e aceita exatamente no limite", () => {
    const base = `<nfeProc></nfeProc>`;
    const grande = base + " ".repeat(LIMITE_DOCZIP_BYTES + 1 - base.length);
    expect(Buffer.byteLength(grande)).toBe(LIMITE_DOCZIP_BYTES + 1);
    expect(extrairItensNfe(grande)).toEqual({ ok: false, motivo: "grande" });
    const limite = base + " ".repeat(LIMITE_DOCZIP_BYTES - base.length);
    expect(extrairItensNfe(limite).ok).toBe(true);
  });

  it("texto vazio retorna vazio e texto sem det retorna lista vazia", () => {
    expect(extrairItensNfe("")).toEqual({ ok: false, motivo: "vazio" });
    expect(extrairItensNfe("   ")).toEqual({ ok: false, motivo: "vazio" });
    const r = itensDe("<nfeProc><NFe><infNFe></infNFe></NFe></nfeProc>");
    expect(r.itens).toEqual([]);
    expect(r.descartados).toEqual([]);
  });

  it("descarta det sem prod", () => {
    const r = itensDe(`<nfeProc><det nItem="1"><imposto></imposto></det>${det("2", prodOk())}</nfeProc>`);
    expect(r.itens.map((i) => i.nItem)).toEqual([2]);
    expect(r.descartados).toEqual([{ nItem: "1", motivo: "sem_prod" }]);
  });

  it.each([["0"], ["991"], ["abc"], [""], ["-1"]])("descarta nItem invalido %p", (n) => {
    const r = itensDe(`<nfeProc>${det(n, prodOk())}</nfeProc>`);
    expect(r.itens).toEqual([]);
    expect(r.descartados).toHaveLength(1);
    expect(r.descartados[0].motivo).toBe("nItem_invalido");
  });

  it.each([
    ["qCom", "0"],
    ["qCom", "0.0000"],
    ["qCom", "-1.0000"],
    ["qCom", "abc"],
    ["qCom", "1.00001"],
    ["vUnCom", "0.0000000000"],
    ["vUnCom", "-3"],
    ["vUnCom", "1,50"],
    ["vUnCom", "1.12345678901"],
  ])("descarta %s invalido %p", (campo, valor) => {
    const r = itensDe(`<nfeProc>${det("1", prodOk({ [campo]: valor }))}</nfeProc>`);
    expect(r.itens).toEqual([]);
    expect(r.descartados).toEqual([{ nItem: "1", motivo: `${campo}_invalido` }]);
  });

  it("limita a 990 itens com 1000 blocos det", () => {
    const blocos = Array.from({ length: 1000 }, (_, i) => det(String(i + 1), prodOk({ cProd: `P${i + 1}` }))).join("");
    const r = itensDe(`<nfeProc>${blocos}</nfeProc>`);
    expect(r.itens).toHaveLength(990);
    expect(r.itens[989].nItem).toBe(990);
    expect(r.totalDescartados).toBe(10);
  });

  it("descarta nItem repetido (primeiro vence)", () => {
    const r = itensDe(`<nfeProc>${det("1", prodOk({ cProd: "A" }))}${det("1", prodOk({ cProd: "B" }))}</nfeProc>`);
    expect(r.itens.map((i) => i.cProd)).toEqual(["A"]);
    expect(r.descartados[0].motivo).toBe("nItem_duplicado");
  });

  it("det sem fechamento nao trava nem lanca", () => {
    const xml = `<nfeProc>${"<det nItem=\"1\"><prod>".repeat(20000)}</nfeProc>`;
    const inicio = Date.now();
    const r = itensDe(xml);
    expect(r.itens).toEqual([]);
    expect(Date.now() - inicio).toBeLessThan(2000);
  });

  it("trunca campos de texto acima do limite em vez de rejeitar", () => {
    const r = itensDe(
      `<nfeProc>${det(
        "1",
        prodOk({ cProd: "C".repeat(80), xProd: "X".repeat(200), uCom: "UNIDADE-LONGA", NCM: "123456789012", CFOP: "510299" }),
      )}</nfeProc>`,
    );
    const [i] = r.itens;
    expect(i.cProd).toHaveLength(60);
    expect(i.xProd).toHaveLength(120);
    expect(i.uCom).toHaveLength(6);
    expect(i.ncm).toHaveLength(8);
    expect(i.cfop).toHaveLength(4);
  });

  it("vDesc malformado vira null sem descartar o item", () => {
    const r = itensDe(`<nfeProc>${det("1", prodOk({ vDesc: "abc" }))}</nfeProc>`);
    expect(r.itens).toHaveLength(1);
    expect(r.itens[0].vDesc).toBeNull();
  });
});

describe("gtin escolhido entre cEAN e cEANTrib", () => {
  const um = (cEAN: string, cEANTrib: string) =>
    itensDe(`<nfeProc>${det("1", prodOk({ cEAN, cEANTrib }))}</nfeProc>`).itens[0];

  it("cEAN valido vence o cEANTrib valido", () => {
    expect(um("7891234567895", "17891234567892").gtin).toBe("7891234567895");
  });

  it("cEAN invalido cai para o cEANTrib valido", () => {
    expect(um("SEM GTIN", "17891234567892").gtin).toBe("17891234567892");
  });

  it("os dois invalidos resultam em null", () => {
    expect(um("SEM GTIN", "0000000000000").gtin).toBeNull();
  });
});

describe("normalizarGtin", () => {
  it.each([
    ["7891234567895", "7891234567895"],
    [" 7891234567895 ", "7891234567895"],
    ["12345670", "12345670"],
    ["123456789012", "123456789012"],
    ["12345678901234", "12345678901234"],
  ])("aceita %p", (entrada, esperado) => {
    expect(normalizarGtin(entrada)).toBe(esperado);
  });

  it.each([["SEM GTIN"], ["sem gtin"], [""], [null], [undefined], ["0000000000000"], ["00000000"], ["123"], ["78912345678951234"], ["7891234ABC567"], ["7891234 567895"]])(
    "rejeita %p",
    (entrada) => {
      expect(normalizarGtin(entrada as string | null | undefined)).toBeNull();
    },
  );
});

describe("decodificarEntidadesXml", () => {
  it("decodifica as cinco predefinidas", () => {
    expect(decodificarEntidadesXml("a &amp; b &lt;c&gt; &quot;d&quot; &apos;e&apos;")).toBe(`a & b <c> "d" 'e'`);
  });

  it("decodifica referencias numericas decimais e hexadecimais", () => {
    expect(decodificarEntidadesXml("CAF&#233; &#xE9; &#x41;")).toBe("CAFé é A");
  });

  it("mantem entidade desconhecida e referencia invalida como texto literal", () => {
    expect(decodificarEntidadesXml("a &foo; b &#0; &#xD800; &#1114112;")).toBe("a &foo; b &#0; &#xD800; &#1114112;");
  });

  it("nao decodifica duas vezes", () => {
    expect(decodificarEntidadesXml("&amp;lt;")).toBe("&lt;");
  });
});
