import fs from "node:fs";
import path from "node:path";

import { extrairEventoNfse, parseNfseXml } from "./nfse-xml-parser.util";

const fixture = fs.readFileSync(path.join(__dirname, "__fixtures__", "nfse-nacional-239.xml"), "utf8");

describe("parseNfseXml - emitente e tomador (Fase 60)", () => {
  it("le emitente e tomador da fixture 239 e mantem os campos antigos", () => {
    const p = parseNfseXml(fixture);
    expect(p.emitenteDocumento).toBe("62391927000157");
    expect(p.emitenteNome).toContain("BOM CUSTO");
    expect(p.tomadorDocumento).toBe("56096886000173");
    expect(p.tomadorNome).toBe("ENOTEC ENGENHARIA OBRAS E TECNOLOGIA LTDA");
    expect(p.numeroNfse).toBe("239");
    expect(p.chaveAcesso).toBe("35204001262391927000157000000000023926082610841077");
    expect(p.valorServico).toBe(39);
    expect(p.dataEmissao?.toISOString()).toBe(new Date("2026-08-27T17:16:31-03:00").toISOString());
  });

  it("sem bloco toma devolve tomador nulo", () => {
    const xml = fixture.replace(/<toma>[\s\S]*?<\/toma>/, "");
    const p = parseNfseXml(xml);
    expect(p.tomadorDocumento).toBeNull();
    expect(p.tomadorNome).toBeNull();
    expect(p.emitenteDocumento).toBe("62391927000157");
  });

  it("tomador pessoa fisica (CPF) devolve os 11 digitos", () => {
    const xml = fixture.replace(/<toma><CNPJ>56096886000173<\/CNPJ>/, "<toma><CPF>123.456.789-09</CPF>");
    expect(parseNfseXml(xml).tomadorDocumento).toBe("12345678909");
  });

  it("decodifica entidades XML no nome", () => {
    const xml = fixture.replace(
      "ENOTEC ENGENHARIA OBRAS E TECNOLOGIA LTDA",
      "A &amp; B &lt;X&gt; &quot;Y&quot; &apos;Z&apos;",
    );
    expect(parseNfseXml(xml).tomadorNome).toBe("A & B <X> \"Y\" 'Z'");
  });

  it("xml sem emit/toma devolve nulos", () => {
    const p = parseNfseXml('<NFSe><infNFSe Id="NFS123"><nNFSe>1</nNFSe></infNFSe></NFSe>');
    expect(p.emitenteDocumento).toBeNull();
    expect(p.emitenteNome).toBeNull();
    expect(p.tomadorDocumento).toBeNull();
    expect(p.tomadorNome).toBeNull();
  });
});

describe("extrairEventoNfse (Fase 60)", () => {
  const CHAVE = "35204001262391927000157000000000023926082610841077";

  function xmlEvento(opcoes: { chave?: string; dhEvento?: string; dhProc?: string; cancelamento?: boolean } = {}): string {
    const { chave = CHAVE, dhEvento, dhProc, cancelamento = true } = opcoes;
    return (
      "<evento><infEvento>" +
      (dhProc ? `<dhProc>${dhProc}</dhProc>` : "") +
      "<pedRegEvento><infPedReg>" +
      (dhEvento ? `<dhEvento>${dhEvento}</dhEvento>` : "") +
      (chave ? `<chNFSe>${chave}</chNFSe>` : "") +
      (cancelamento ? "<e101101><xDesc>Cancelamento de NFS-e</xDesc><cMotivo>1</cMotivo></e101101>" : "<e105102><xDesc>Confirmacao</xDesc></e105102>") +
      "</infPedReg></pedRegEvento></infEvento></evento>"
    );
  }

  it("le chave, dhEvento e marcador de cancelamento", () => {
    const e = extrairEventoNfse(xmlEvento({ dhEvento: "2026-11-30T10:00:00-03:00" }));
    expect(e.chaveNfse).toBe(CHAVE);
    expect(e.dataEvento?.toISOString()).toBe(new Date("2026-11-30T10:00:00-03:00").toISOString());
    expect(e.ehCancelamentoXml).toBe(true);
  });

  it("sem dhEvento usa dhProc; sem nenhum devolve data nula", () => {
    const comProc = extrairEventoNfse(xmlEvento({ dhProc: "2026-12-01T12:00:00Z" }));
    expect(comProc.dataEvento?.toISOString()).toBe("2026-12-01T12:00:00.000Z");
    expect(extrairEventoNfse(xmlEvento()).dataEvento).toBeNull();
  });

  it("chNFSe ausente ou com tamanho diferente de 50 digitos devolve chave nula", () => {
    expect(extrairEventoNfse(xmlEvento({ chave: "" })).chaveNfse).toBeNull();
    expect(extrairEventoNfse(xmlEvento({ chave: CHAVE.slice(1) })).chaveNfse).toBeNull();
    expect(extrairEventoNfse(xmlEvento({ chave: CHAVE + "1" })).chaveNfse).toBeNull();
    expect(extrairEventoNfse(xmlEvento({ chave: "A".repeat(50) })).chaveNfse).toBeNull();
  });

  it("evento sem e101101 nao e cancelamento; texto vazio ou invalido nunca lanca", () => {
    expect(extrairEventoNfse(xmlEvento({ cancelamento: false })).ehCancelamentoXml).toBe(false);
    for (const lixo of ["", "nao e xml", "<a><b>"]) {
      expect(extrairEventoNfse(lixo)).toEqual({ chaveNfse: null, dataEvento: null, ehCancelamentoXml: false });
    }
  });
});
