/**
 * Fase 60 (plano 60-09): distribuicao de NF-e de compra pela SEFAZ.
 * Nenhum teste faz chamada de rede (nem homologacao nem producao) nem usa certificado real:
 * XML sinteticos, axios falso, PEM de teste e Prisma falso.
 */
import "reflect-metadata";

import * as tls from "node:tls";
import * as zlib from "node:zlib";

import {
  LIMITE_DOCZIP_BYTES,
  cabecalhosSoap,
  classificarDocumentoNfe,
  descompactarDocZip,
  fonteNfe,
  lerAmbienteNfe,
  montarEnvelopeDistNsu,
  montarOpcoesTls,
  origemNfe,
  parsearRetDistDFeInt,
  tpAmbNfe,
  urlDistribuicao,
} from "./nfe-distribuicao.util";

const ALVO = "62391927000157";
const OUTRO = "56096886000173";
const CHAVE = "35260856096886000173550010000005731763559432";
const CHAVE2 = "35260811222333000181550010000000121234567890";

const gz = (texto: string | Buffer) => zlib.gzipSync(texto).toString("base64");

function resNFe(opts: { chave?: string; emit?: string; sit?: number } = {}) {
  return (
    `<resNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01"><chNFe>${opts.chave ?? CHAVE}</chNFe>` +
    `<CNPJ>${opts.emit ?? OUTRO}</CNPJ><xNome>FORNECEDOR TESTE LTDA</xNome><IE>123</IE>` +
    `<dhEmi>2026-08-26T12:08:53-03:00</dhEmi><tpNF>1</tpNF><vNF>1234.56</vNF><digVal>x</digVal>` +
    `<dhRecbto>2026-08-26T12:09:00-03:00</dhRecbto><nProt>135260000000001</nProt><cSitNFe>${opts.sit ?? 1}</cSitNFe></resNFe>`
  );
}

function procNFe(opts: { chave?: string; emit?: string; dest?: string } = {}) {
  const chave = opts.chave ?? CHAVE;
  return (
    `<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe><infNFe Id="NFe${chave}" versao="4.00">` +
    `<ide><nNF>573</nNF><dhEmi>2026-08-26T12:08:53-03:00</dhEmi></ide>` +
    `<emit><CNPJ>${opts.emit ?? OUTRO}</CNPJ><xNome>FORNECEDOR &amp; CIA</xNome></emit>` +
    `<dest><CNPJ>${opts.dest ?? ALVO}</CNPJ><xNome>BOM CUSTO</xNome></dest>` +
    `<total><ICMSTot><vNF>99.90</vNF></ICMSTot></total></infNFe></NFe>` +
    `<protNFe><infProt><chNFe>${chave}</chNFe></infProt></protNFe></nfeProc>`
  );
}

function resEvento(tp: string, chave = CHAVE) {
  return `<resEvento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01"><chNFe>${chave}</chNFe><CNPJ>${OUTRO}</CNPJ><tpEvento>${tp}</tpEvento><nSeqEvento>1</nSeqEvento></resEvento>`;
}

function soapRet(corpo: string, prefixo = "") {
  const p = prefixo ? `${prefixo}:` : "";
  return (
    `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body>` +
    `<nfeDistDFeInteresseResponse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe"><nfeDistDFeInteresseResult>` +
    `<${p}retDistDFeInt xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01">${corpo}</${p}retDistDFeInt>` +
    `</nfeDistDFeInteresseResult></nfeDistDFeInteresseResponse></soap:Body></soap:Envelope>`
  );
}

describe("montarEnvelopeDistNsu / cabecalhosSoap", () => {
  const base = { cnpj: ALVO, ultNsu: 12, tpAmb: 2 as const, cUfAutor: "35" };

  it("SOAP 1.2: NSU com 15 digitos, CNPJ, tpAmb, cUFAutor, versao 1.01 e namespaces", () => {
    const xml = montarEnvelopeDistNsu({ ...base, soapVersao: "1.2" });
    expect(xml).toContain("<ultNSU>000000000000012</ultNSU>");
    expect(xml).toContain(`<CNPJ>${ALVO}</CNPJ>`);
    expect(xml).toContain("<tpAmb>2</tpAmb>");
    expect(xml).toContain("<cUFAutor>35</cUFAutor>");
    expect(xml).toContain('<distDFeInt xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01">');
    expect(xml).toContain("nfeDistDFeInteresse");
    expect(xml).toContain("http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe");
    expect(xml).toContain("http://www.w3.org/2003/05/soap-envelope");
    expect(xml).not.toContain("http://schemas.xmlsoap.org/soap/envelope/");
  });

  it("SOAP 1.1 usa o envelope antigo", () => {
    const xml = montarEnvelopeDistNsu({ ...base, tpAmb: 1, soapVersao: "1.1" });
    expect(xml).toContain("http://schemas.xmlsoap.org/soap/envelope/");
    expect(xml).not.toContain("http://www.w3.org/2003/05/soap-envelope");
    expect(xml).toContain("<tpAmb>1</tpAmb>");
  });

  it("aceita ultNsu como texto/bigint e zero", () => {
    expect(montarEnvelopeDistNsu({ ...base, ultNsu: "0", soapVersao: "1.2" })).toContain("<ultNSU>000000000000000</ultNSU>");
    expect(montarEnvelopeDistNsu({ ...base, ultNsu: BigInt(7), soapVersao: "1.2" })).toContain("<ultNSU>000000000000007</ultNSU>");
  });

  it("CNPJ invalido lanca erro", () => {
    expect(() => montarEnvelopeDistNsu({ ...base, cnpj: "62.391.927/0001-57", soapVersao: "1.2" })).toThrow();
    expect(() => montarEnvelopeDistNsu({ ...base, cnpj: "123", soapVersao: "1.2" })).toThrow();
  });

  it("cabecalhos por versao", () => {
    const h12 = cabecalhosSoap("1.2");
    expect(h12["Content-Type"]).toMatch(/^application\/soap\+xml; charset=utf-8; action="/);
    expect(h12["Content-Type"]).toContain("nfeDistDFeInteresse");
    const h11 = cabecalhosSoap("1.1");
    expect(h11["Content-Type"]).toBe("text/xml; charset=utf-8");
    expect(h11.SOAPAction).toContain("nfeDistDFeInteresse");
  });
});

describe("parsearRetDistDFeInt", () => {
  it("le cStat, ultNSU, maxNSU e os docZip", () => {
    const xml = soapRet(
      `<tpAmb>2</tpAmb><cStat>138</cStat><xMotivo>Documento localizado</xMotivo><ultNSU>000000000000002</ultNSU><maxNSU>000000000000009</maxNSU>` +
        `<loteDistDFe><docZip NSU="000000000000001" schema="resNFe_v1.01.xsd">${gz(resNFe())}</docZip>` +
        `<docZip NSU="000000000000002" schema="resEvento_v1.01.xsd">${gz(resEvento("110111"))}</docZip></loteDistDFe>`,
    );
    const r = parsearRetDistDFeInt(xml);
    expect(r.cStat).toBe(138);
    expect(r.xMotivo).toBe("Documento localizado");
    expect(r.ultNsu).toBe("000000000000002");
    expect(r.maxNsu).toBe("000000000000009");
    expect(r.documentos).toHaveLength(2);
    expect(r.documentos[0]).toMatchObject({ nsu: "000000000000001", schema: "resNFe_v1.01.xsd" });
    expect(descompactarDocZip(r.documentos[0].base64)).toContain("<resNFe");
  });

  it("aceita prefixos de namespace", () => {
    const xml = soapRet(`<ns:cStat>137</ns:cStat><ns:xMotivo>Nenhum</ns:xMotivo><ns:ultNSU>5</ns:ultNSU><ns:maxNSU>5</ns:maxNSU>`, "ns");
    const r = parsearRetDistDFeInt(xml);
    expect(r.cStat).toBe(137);
    expect(r.ultNsu).toBe("5");
    expect(r.documentos).toEqual([]);
  });

  it("Fault ou ausencia de retDistDFeInt devolve cStat null sem lancar", () => {
    const fault = `<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><soap:Fault><soap:Reason>x</soap:Reason></soap:Fault></soap:Body></soap:Envelope>`;
    expect(parsearRetDistDFeInt(fault).cStat).toBeNull();
    expect(parsearRetDistDFeInt("").cStat).toBeNull();
    expect(parsearRetDistDFeInt("lixo <<<").cStat).toBeNull();
  });

  it("ignora DOCTYPE/entidades externas (XXE)", () => {
    const xml =
      `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>` +
      soapRet(`<cStat>137</cStat><xMotivo>&xxe;</xMotivo><ultNSU>1</ultNSU><maxNSU>1</maxNSU>`);
    const r = parsearRetDistDFeInt(xml);
    expect(r.cStat).toBe(137);
    expect(JSON.stringify(r)).not.toContain("root:");
  });
});

describe("descompactarDocZip", () => {
  it("devolve o texto", () => {
    expect(descompactarDocZip(gz("<a>oi</a>"))).toBe("<a>oi</a>");
  });

  it("acima de 5 MiB lanca erro de limite", () => {
    const grande = gz(Buffer.alloc(LIMITE_DOCZIP_BYTES + 1024, 0x61));
    expect(() => descompactarDocZip(grande)).toThrow("docZip acima do limite");
  });

  it("base64/gzip invalido lanca erro generico", () => {
    expect(() => descompactarDocZip("nao-e-gzip")).toThrow("docZip invalido");
    expect(() => descompactarDocZip(Buffer.from("texto puro").toString("base64"))).toThrow("docZip invalido");
  });
});

describe("classificarDocumentoNfe", () => {
  it("resumo autorizado de outro emitente e entrada", () => {
    const r = classificarDocumentoNfe(resNFe(), "resNFe_v1.01.xsd", ALVO);
    expect(r).toMatchObject({
      tipo: "resumo",
      entrada: true,
      chave: CHAVE,
      emitenteDocumento: OUTRO,
      emitenteNome: "FORNECEDOR TESTE LTDA",
      valorTotal: 1234.56,
      numero: "573",
      serie: "001",
      situacao: 1,
    });
    expect((r as { dataEmissao: Date }).dataEmissao.toISOString()).toBe("2026-08-26T15:08:53.000Z");
  });

  it("resumo emitido pela propria empresa nao e entrada (Pitfall 8)", () => {
    const r = classificarDocumentoNfe(resNFe({ emit: ALVO }), "resNFe_v1.01.xsd", ALVO);
    expect(r).toMatchObject({ tipo: "resumo", entrada: false });
  });

  it("resumo cancelado (cSitNFe 3) segue como entrada com situacao 3", () => {
    expect(classificarDocumentoNfe(resNFe({ sit: 3 }), "resNFe_v1.01.xsd", ALVO)).toMatchObject({ entrada: true, situacao: 3 });
  });

  it("procNFe destinada a empresa por outro emitente e completa/entrada", () => {
    const r = classificarDocumentoNfe(procNFe(), "procNFe_v4.00.xsd", ALVO);
    expect(r).toMatchObject({
      tipo: "completa",
      entrada: true,
      chave: CHAVE,
      emitenteDocumento: OUTRO,
      emitenteNome: "FORNECEDOR & CIA",
      valorTotal: 99.9,
    });
  });

  it("procNFe com destinatario diferente ou emitente igual ao alvo nao e entrada", () => {
    expect(classificarDocumentoNfe(procNFe({ dest: "11222333000181" }), "procNFe_v4.00.xsd", ALVO)).toMatchObject({ tipo: "completa", entrada: false });
    expect(classificarDocumentoNfe(procNFe({ emit: ALVO, dest: ALVO }), "procNFe_v4.00.xsd", ALVO)).toMatchObject({ entrada: false });
  });

  it("evento 110111 e cancelamento; outros tpEvento nao", () => {
    expect(classificarDocumentoNfe(resEvento("110111"), "resEvento_v1.01.xsd", ALVO)).toEqual({ tipo: "evento", cancelamento: true, chave: CHAVE });
    expect(classificarDocumentoNfe(resEvento("110110"), "resEvento_v1.01.xsd", ALVO)).toEqual({ tipo: "evento", cancelamento: false, chave: CHAVE });
    const proc = `<procEventoNFe><evento><infEvento><chNFe>${CHAVE2}</chNFe><tpEvento>110111</tpEvento></infEvento></evento></procEventoNFe>`;
    expect(classificarDocumentoNfe(proc, "procEventoNFe_v1.00.xsd", ALVO)).toEqual({ tipo: "evento", cancelamento: true, chave: CHAVE2 });
  });

  it("chave que nao tem 44 digitos e invalida; schema desconhecido e outro", () => {
    expect(classificarDocumentoNfe(resNFe({ chave: "123" }), "resNFe_v1.01.xsd", ALVO).tipo).toBe("invalido");
    expect(classificarDocumentoNfe(procNFe({ chave: "123" }), "procNFe_v4.00.xsd", ALVO).tipo).toBe("invalido");
    expect(classificarDocumentoNfe("<x/>", "outroSchema_v1.00.xsd", ALVO).tipo).toBe("outro");
  });
});

describe("montarOpcoesTls", () => {
  it("sempre verifica o servidor e usa TLS >= 1.2", () => {
    const o = montarOpcoesTls({ certPem: "CERT", keyPem: "KEY" });
    expect(o).toMatchObject({ cert: "CERT", key: "KEY", rejectUnauthorized: true, minVersion: "TLSv1.2" });
    expect(o.ca).toBeUndefined();
  });

  it("com caPem usa raizes do Node mais a cadeia informada", () => {
    const o = montarOpcoesTls({ certPem: "C", keyPem: "K", caPem: "CA-PEM" });
    expect(o.rejectUnauthorized).toBe(true);
    expect(o.ca).toEqual([...tls.rootCertificates, "CA-PEM"]);
  });
});

describe("urlDistribuicao / ambiente", () => {
  it("URLs por ambiente", () => {
    expect(urlDistribuicao("producao")).toBe("https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx");
    expect(urlDistribuicao("homologacao")).toBe("https://hom.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx");
  });

  it("so o texto exato producao vira producao", () => {
    expect(lerAmbienteNfe("producao")).toBe("producao");
    for (const v of [undefined, "", "homologacao", "PRODUCAO", " producao", "production", "producao "]) {
      expect(lerAmbienteNfe(v)).toBe("homologacao");
    }
  });

  it("fonte, origem e tpAmb por ambiente", () => {
    expect(fonteNfe("producao")).toBe("sefaz-nfe");
    expect(fonteNfe("homologacao")).toBe("sefaz-nfe-hom");
    expect(origemNfe("producao")).toBe("sefaz");
    expect(origemNfe("homologacao")).toBe("sefaz-hom");
    expect(tpAmbNfe("producao")).toBe(1);
    expect(tpAmbNfe("homologacao")).toBe(2);
  });
});
