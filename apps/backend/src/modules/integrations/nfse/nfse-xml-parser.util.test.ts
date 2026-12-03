import fs from "node:fs";
import path from "node:path";

import { parseNfseXml } from "./nfse-xml-parser.util";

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
