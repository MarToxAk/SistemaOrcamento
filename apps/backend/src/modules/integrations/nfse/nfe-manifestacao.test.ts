/**
 * Fase 60 (plano 60-10): Ciencia da Operacao (210210) da NF-e.
 * Nenhum teste faz chamada de rede (nem homologacao nem producao) nem usa certificado real:
 * certificado descartavel gerado em memoria, axios falso e Prisma falso.
 */
import "reflect-metadata";

import { SignedXml } from "xml-crypto";

import { gerarCertificadoTeste } from "../../propostas/__fixtures__/certificado-teste";
import {
  assinarEvento,
  cabecalhosEvento,
  formatarDhEvento,
  interpretarRetEnvEvento,
  montarEnvelopeEvento,
  montarEventoCiencia,
  registradoOuDuplicado,
  urlRecepcaoEvento,
} from "./nfe-manifestacao.util";

const ALVO = "62391927000157";
const CHAVE = "35260856096886000173550010000005731763559432";
const DH = "2026-12-03T10:05:09-03:00";

const cert = gerarCertificadoTeste({ autoassinado: true });

function evento(tpAmb: 1 | 2 = 2, chave = CHAVE) {
  return montarEventoCiencia({ chave, cnpj: ALVO, tpAmb, dhEvento: DH, idLote: "1234567890" });
}

function verificar(xmlAssinado: string, certPem: string): boolean {
  const m = /<Signature[\s\S]*<\/Signature>/.exec(xmlAssinado);
  if (!m) return false;
  const v = new SignedXml({ publicCert: certPem });
  v.loadSignature(m[0]);
  try {
    return v.checkSignature(xmlAssinado);
  } catch {
    return false;
  }
}

describe("montarEventoCiencia", () => {
  it("monta envEvento com o infEvento esperado", () => {
    const xml = evento();
    expect(xml).toContain('<envEvento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00">');
    expect(xml).toContain("<idLote>1234567890</idLote>");
    expect(xml).toContain('<evento versao="1.00">');
    expect(xml).toContain(`<infEvento Id="ID210210${CHAVE}01">`);
    expect(xml).toContain("<cOrgao>91</cOrgao>");
    expect(xml).toContain("<tpAmb>2</tpAmb>");
    expect(xml).toContain(`<CNPJ>${ALVO}</CNPJ>`);
    expect(xml).toContain(`<chNFe>${CHAVE}</chNFe>`);
    expect(xml).toContain(`<dhEvento>${DH}</dhEvento>`);
    expect(xml).toContain("<tpEvento>210210</tpEvento>");
    expect(xml).toContain("<nSeqEvento>1</nSeqEvento>");
    expect(xml).toContain("<verEvento>1.00</verEvento>");
    expect(xml).toContain('<detEvento versao="1.00"><descEvento>Ciencia da Operacao</descEvento></detEvento>');
  });

  it("so o tpEvento 210210 e montado", () => {
    expect(evento().match(/<tpEvento>(\d+)<\/tpEvento>/g)).toEqual(["<tpEvento>210210</tpEvento>"]);
  });

  it("tpAmb 1 e 2 sao gravados como informados", () => {
    expect(evento(1)).toContain("<tpAmb>1</tpAmb>");
    expect(evento(1)).not.toContain("<tpAmb>2</tpAmb>");
    expect(evento(2)).toContain("<tpAmb>2</tpAmb>");
  });

  it("chave, cnpj, idLote e dhEvento invalidos lancam erro", () => {
    const base = { chave: CHAVE, cnpj: ALVO, tpAmb: 2 as const, dhEvento: DH, idLote: "1" };
    expect(() => montarEventoCiencia({ ...base, chave: CHAVE.slice(1) })).toThrow();
    expect(() => montarEventoCiencia({ ...base, chave: CHAVE + "1" })).toThrow();
    expect(() => montarEventoCiencia({ ...base, chave: "A".repeat(44) })).toThrow();
    expect(() => montarEventoCiencia({ ...base, cnpj: "62.391.927/0001-57" })).toThrow();
    expect(() => montarEventoCiencia({ ...base, cnpj: "123" })).toThrow();
    expect(() => montarEventoCiencia({ ...base, idLote: "<x/>" })).toThrow();
    expect(() => montarEventoCiencia({ ...base, dhEvento: "ontem</dhEvento>" })).toThrow();
  });
});

describe("assinarEvento", () => {
  const assinado = assinarEvento(evento(), cert.certPem, cert.keyPem);

  it("insere a Signature dentro de evento, logo depois de infEvento", () => {
    expect(assinado).toMatch(/<\/infEvento><Signature[^>]*>[\s\S]*<\/Signature><\/evento>/);
    expect((assinado.match(/<Signature[\s>]/g) ?? []).length).toBe(1);
  });

  it("usa RSA-SHA1, digest SHA1 e C14N 1.0 enveloped", () => {
    expect(assinado).toContain('SignatureMethod Algorithm="http://www.w3.org/2000/09/xmldsig#rsa-sha1"');
    expect(assinado).toContain('DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"');
    expect(assinado).toContain('CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"');
    expect(assinado).toContain('Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"');
    expect(assinado).toContain('Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"');
    expect(assinado).not.toContain("sha256");
    expect(assinado).toContain(`Reference URI="#ID210210${CHAVE}01"`);
    expect(assinado).toMatch(/<X509Certificate>[A-Za-z0-9+/=\s]+<\/X509Certificate>/);
  });

  it("a assinatura passa na verificacao com o certificado de teste", () => {
    expect(verificar(assinado, cert.certPem)).toBe(true);
  });

  it("a assinatura falha se um byte do infEvento for alterado", () => {
    const adulterado = assinado.replace(`<CNPJ>${ALVO}</CNPJ>`, "<CNPJ>62391927000158</CNPJ>");
    expect(adulterado).not.toBe(assinado);
    expect(verificar(adulterado, cert.certPem)).toBe(false);
  });

  it("nao carrega a chave privada no resultado", () => {
    const corpoChave = cert.keyPem.replace(/-----[A-Z ]+-----|\s/g, "");
    expect(assinado).not.toContain("PRIVATE KEY");
    expect(assinado).not.toContain(corpoChave.slice(0, 40));
  });

  it("XML sem infEvento nao e assinado", () => {
    expect(() => assinarEvento("<a/>", cert.certPem, cert.keyPem)).toThrow();
  });
});

describe("montarEnvelopeEvento / cabecalhosEvento", () => {
  const xml = "<envEvento>x</envEvento>";

  it("SOAP 1.2 por padrao, nfeDadosMsg direto no Body", () => {
    const env = montarEnvelopeEvento(xml);
    expect(env).toContain("http://www.w3.org/2003/05/soap-envelope");
    expect(env).not.toContain("http://schemas.xmlsoap.org/soap/envelope/");
    expect(env).toContain('<soap:Body><nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4"><envEvento>x</envEvento></nfeDadosMsg></soap:Body>');
    expect(env).not.toContain("nfeRecepcaoEvento");
  });

  it("SOAP 1.1 usa o envelope antigo", () => {
    const env = montarEnvelopeEvento(xml, "1.1");
    expect(env).toContain("http://schemas.xmlsoap.org/soap/envelope/");
    expect(env).not.toContain("http://www.w3.org/2003/05/soap-envelope");
  });

  it("cabecalhos coerentes com a versao e a acao", () => {
    const acao = "http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4/nfeRecepcaoEvento";
    expect(cabecalhosEvento("1.2")["Content-Type"]).toBe(`application/soap+xml; charset=utf-8; action="${acao}"`);
    expect(cabecalhosEvento()["Content-Type"]).toContain(acao);
    const h11 = cabecalhosEvento("1.1");
    expect(h11["Content-Type"]).toBe("text/xml; charset=utf-8");
    expect(h11.SOAPAction).toBe(`"${acao}"`);
  });
});

function soapRet(cStatLote: number, eventos: Array<{ cStat: number; xMotivo: string; chave?: string }>, prefixo = "") {
  const p = prefixo ? `${prefixo}:` : "";
  const evs = eventos
    .map(
      (e) =>
        `<${p}retEvento versao="1.00"><${p}infEvento><${p}tpAmb>2</${p}tpAmb><${p}cStat>${e.cStat}</${p}cStat>` +
        `<${p}xMotivo>${e.xMotivo}</${p}xMotivo><${p}chNFe>${e.chave ?? CHAVE}</${p}chNFe></${p}infEvento></${p}retEvento>`,
    )
    .join("");
  return (
    `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body>` +
    `<nfeResultMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4">` +
    `<${p}retEnvEvento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"><${p}idLote>1</${p}idLote><${p}tpAmb>2</${p}tpAmb>` +
    `<${p}cStat>${cStatLote}</${p}cStat><${p}xMotivo>Lote processado</${p}xMotivo>${evs}</${p}retEnvEvento>` +
    `</nfeResultMsg></soap:Body></soap:Envelope>`
  );
}

describe("interpretarRetEnvEvento / registradoOuDuplicado", () => {
  it("le o lote e cada retEvento", () => {
    const r = interpretarRetEnvEvento(soapRet(128, [{ cStat: 135, xMotivo: "Evento registrado e vinculado a NF-e" }]));
    expect(r).toEqual({
      cStatLote: 128,
      eventos: [{ cStat: 135, xMotivo: "Evento registrado e vinculado a NF-e", chave: CHAVE }],
    });
  });

  it("aceita prefixo de namespace", () => {
    const r = interpretarRetEnvEvento(soapRet(128, [{ cStat: 573, xMotivo: "Duplicidade de evento" }], "ns"));
    expect(r?.cStatLote).toBe(128);
    expect(r?.eventos[0].cStat).toBe(573);
  });

  it("lote rejeitado sem retEvento", () => {
    expect(interpretarRetEnvEvento(soapRet(215, []))).toEqual({ cStatLote: 215, eventos: [] });
  });

  it("sem retEnvEvento ou com Fault devolve null sem lancar", () => {
    const fault = `<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><soap:Fault><soap:Reason>x</soap:Reason></soap:Fault></soap:Body></soap:Envelope>`;
    expect(interpretarRetEnvEvento(fault)).toBeNull();
    expect(interpretarRetEnvEvento("")).toBeNull();
    expect(interpretarRetEnvEvento("lixo <<<")).toBeNull();
    expect(interpretarRetEnvEvento(undefined as never)).toBeNull();
  });

  it("registradoOuDuplicado: 135, 136 e 573 sim; os demais nao", () => {
    expect(registradoOuDuplicado(135)).toBe(true);
    expect(registradoOuDuplicado(136)).toBe(true);
    expect(registradoOuDuplicado(573)).toBe(true);
    for (const c of [128, 215, 489, 494, 0, null]) expect(registradoOuDuplicado(c)).toBe(false);
  });
});

describe("formatarDhEvento / urlRecepcaoEvento", () => {
  it("fuso de Brasilia fixo", () => {
    expect(formatarDhEvento(new Date("2026-12-03T13:05:09Z"))).toBe("2026-12-03T10:05:09-03:00");
    expect(formatarDhEvento(new Date("2026-12-03T01:00:00.999Z"))).toBe("2026-12-02T22:00:00-03:00");
  });

  it("URLs por ambiente; qualquer outro texto cai em homologacao", () => {
    expect(urlRecepcaoEvento("producao")).toBe("https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx");
    expect(urlRecepcaoEvento("homologacao")).toBe("https://hom.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx");
    for (const v of ["", "PRODUCAO", "production", " producao"]) {
      expect(urlRecepcaoEvento(v)).toBe("https://hom.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx");
    }
  });
});
