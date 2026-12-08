/**
 * Fase 60 (plano 60-09): distribuicao de NF-e de compra pela SEFAZ.
 * Nenhum teste faz chamada de rede (nem homologacao nem producao) nem usa certificado real:
 * XML sinteticos, axios falso, PEM de teste e Prisma falso.
 */
import "reflect-metadata";

import axios from "axios";
import { X509Certificate } from "node:crypto";
import * as tls from "node:tls";
import * as zlib from "node:zlib";

jest.mock("axios", () => ({ __esModule: true, default: { post: jest.fn() } }));
jest.mock("./nfse-nacional-cert.util", () => ({
  carregarCertNfseNacional: jest.fn(),
  lerPemOpcional: jest.fn(),
}));

import { carregarCertNfseNacional, lerPemOpcional } from "./nfse-nacional-cert.util";
import { CA_ISRG_ROOT_YR, CAS_SEFAZ } from "./sefaz-ca.util";
import { FONTE_SEFAZ_NFE, FONTE_SEFAZ_NFE_HOM, MAX_LOTES_NFE, NfeDistribuicaoService } from "./nfe-distribuicao.service";

import {
  LIMITE_DOCZIP_BYTES,
  cabecalhosSoap,
  chaveNfeValida,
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

  it("fornecedor com CNPJ alfanumerico: resumo, completa e cancelamento sao lidos, nunca invalidos", () => {
    const emit = "12ABC34501DE35";
    const chave = `352608${emit}550010000005731763559432`;
    expect(chave).toHaveLength(44);
    const esperado = { entrada: true, chave, emitenteDocumento: emit, numero: "573", serie: "001" };
    expect(classificarDocumentoNfe(resNFe({ chave, emit }), "resNFe_v1.01.xsd", ALVO)).toMatchObject({ tipo: "resumo", ...esperado });
    expect(classificarDocumentoNfe(procNFe({ chave, emit }), "procNFe_v4.00.xsd", ALVO)).toMatchObject({ tipo: "completa", ...esperado });
    const evento = `<resEvento><chNFe>${chave}</chNFe><tpEvento>110111</tpEvento></resEvento>`;
    expect(classificarDocumentoNfe(evento, "resEvento_v1.01.xsd", ALVO)).toEqual({ tipo: "evento", cancelamento: true, chave });
  });

  it("letra so e aceita na raiz/ordem do CNPJ; fora dali, minuscula ou marcacao XML e invalida", () => {
    const validas = [CHAVE, "35260812ABC34501DE35550010000005731763559432"];
    const invalidas = [
      "A5260812ABC34501DE35550010000005731763559432",
      "35260812ABC34501DEA5550010000005731763559432",
      "35260812ABC34501DE3555001000000573176355943Z",
      "35260812abc34501DE35550010000005731763559432",
      "35260812<BC34501DE35550010000005731763559432",
      "",
    ];
    for (const c of validas) expect(chaveNfeValida(c)).toBe(true);
    for (const c of invalidas) expect(chaveNfeValida(c)).toBe(false);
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
    expect(o.ca).toEqual([...tls.rootCertificates, ...CAS_SEFAZ]);
  });

  it("com caPem usa raizes do Node, as CAs da SEFAZ e a cadeia informada", () => {
    const o = montarOpcoesTls({ certPem: "C", keyPem: "K", caPem: "CA-PEM" });
    expect(o.rejectUnauthorized).toBe(true);
    expect(o.ca).toEqual([...tls.rootCertificates, ...CAS_SEFAZ, "CA-PEM"]);
  });

  it("CAs da SEFAZ sao certificados validos: ISRG Root YR e o intermediario SERPRO", () => {
    const nomes = CAS_SEFAZ.map((pem) => new X509Certificate(pem).subject);
    expect(nomes[0]).toContain("CN=Root YR");
    expect(nomes[1]).toContain("CN=AC SERPRO AR46 OV TLS CA 2025");
    const yr = new X509Certificate(CA_ISRG_ROOT_YR);
    expect(yr.fingerprint256).toBe(
      "E5:7B:7E:6F:15:0C:41:91:02:E8:D5:C0:55:72:9F:F9:67:B9:D1:A8:29:BF:00:CE:C8:9C:A6:04:EB:F4:A8:6F",
    );
    expect(yr.ca).toBe(true);
  });
});

describe("urlDistribuicao / ambiente", () => {
  it("URLs por ambiente", () => {
    expect(urlDistribuicao("producao")).toBe("https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx");
    expect(urlDistribuicao("homologacao")).toBe("https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx");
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

// ---------------------------------------------------------------------------
// NfeDistribuicaoService (axios, certificado e Prisma falsos; nenhuma rede)
// ---------------------------------------------------------------------------

const SEGREDO = "KEY-PEM-FAKE-SECRET-123";
const T0 = Date.parse("2026-12-03T12:00:00.000Z");
const HORA = 60 * 60 * 1000;

type Linha = Record<string, unknown>;

function lote(opts: { cStat?: number; ult?: number; max?: number; docs?: Array<{ nsu: number; schema: string; xml: string }>; motivo?: string }) {
  const docs = (opts.docs ?? [])
    .map((d) => `<docZip NSU="${String(d.nsu).padStart(15, "0")}" schema="${d.schema}">${gz(d.xml)}</docZip>`)
    .join("");
  return soapRet(
    `<tpAmb>2</tpAmb><cStat>${opts.cStat ?? 138}</cStat><xMotivo>${opts.motivo ?? "Documento localizado"}</xMotivo>` +
      `<ultNSU>${String(opts.ult ?? 0).padStart(15, "0")}</ultNSU><maxNSU>${String(opts.max ?? 0).padStart(15, "0")}</maxNSU>` +
      (docs ? `<loteDistDFe>${docs}</loteDistDFe>` : ""),
  );
}

function montar(
  opts: { env?: Record<string, string | undefined>; linhas?: Record<string, Linha>; notas?: Record<string, Linha> } = {},
) {
  const env: Record<string, string | undefined> = { NFE_DISTRIBUICAO_ATIVA: "true", ...(opts.env ?? {}) };
  const config = { get: jest.fn((k: string) => env[k]) };
  const linhas = opts.linhas ?? {};
  const notas: Record<string, Linha> = { ...(opts.notas ?? {}) };
  const upsert = jest.fn(async (_a: unknown) => ({}));
  const dfeFind = jest.fn(async ({ where }: { where: { fonte: string } }) => linhas[where.fonte] ?? null);
  const create = jest.fn(async ({ data }: { data: Linha }) => {
    notas[String(data.chaveAcesso)] = { id: Object.keys(notas).length + 1, ...data };
    return data;
  });
  const update = jest.fn(async ({ where, data }: { where: { chaveAcesso?: string; id?: number }; data: Linha }) => {
    const chave = where.chaveAcesso ?? Object.keys(notas).find((k) => notas[k].id === where.id)!;
    notas[chave] = { ...notas[chave], ...data };
    return notas[chave];
  });
  const notaFind = jest.fn(async ({ where }: { where: { chaveAcesso: string } }) => notas[where.chaveAcesso] ?? null);
  const prisma = {
    dfeSincronizacao: { findUnique: dfeFind, upsert },
    notaEntrada: { findUnique: notaFind, create, update },
  };
  const servico = new NfeDistribuicaoService(prisma as never, config as never);
  const logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
  (servico as any).logger = logger;
  return { servico, config, prisma, upsert, dfeFind, create, update, notaFind, notas, logger };
}

const post = axios.post as unknown as jest.Mock;

function serializar(valor: unknown): string {
  return JSON.stringify(valor, (_k, v) => (typeof v === "bigint" ? String(v) : v));
}

beforeEach(() => {
  post.mockReset();
  (carregarCertNfseNacional as jest.Mock).mockReset().mockReturnValue({
    certPem: "CERT-PEM-FAKE",
    keyPem: SEGREDO,
    ambiente: "producao",
    cnpjPrestador: ALVO,
  });
  (lerPemOpcional as jest.Mock).mockReset().mockReturnValue(null);
  jest.spyOn(Date, "now").mockReturnValue(T0);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("NfeDistribuicaoService: flag e ambiente", () => {
  it("flag diferente do texto exato true: desligada, sem certificado, sem banco, sem axios", async () => {
    for (const valor of [undefined, "", "TRUE", "1", " true", "false"]) {
      const { servico, dfeFind, upsert, notaFind } = montar({ env: { NFE_DISTRIBUICAO_ATIVA: valor } });
      const r = await servico.consultar();
      expect(r.status).toBe("desligada");
      expect(dfeFind).not.toHaveBeenCalled();
      expect(upsert).not.toHaveBeenCalled();
      expect(notaFind).not.toHaveBeenCalled();
    }
    expect(post).not.toHaveBeenCalled();
    expect(carregarCertNfseNacional).not.toHaveBeenCalled();
  });

  it("sem NFE_DISTRIBUICAO_AMBIENTE (ou PRODUCAO/production): homologacao, tpAmb 2, linha sefaz-nfe-hom, origem sefaz-hom", async () => {
    for (const valor of [undefined, "", "PRODUCAO", "production", "homologacao"]) {
      post.mockReset().mockResolvedValue({ status: 200, data: lote({ cStat: 138, ult: 1, max: 1, docs: [{ nsu: 1, schema: "resNFe_v1.01.xsd", xml: resNFe() }] }) });
      const { servico, dfeFind, create, upsert } = montar({ env: { NFE_DISTRIBUICAO_AMBIENTE: valor } });
      const r = await servico.consultar();
      expect(r.ambiente).toBe("homologacao");
      expect(post).toHaveBeenCalledTimes(1);
      const [url, envelope, cfg] = post.mock.calls[0];
      expect(url).toBe("https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx");
      expect(envelope).toContain("<tpAmb>2</tpAmb>");
      expect(cfg.httpsAgent.options.rejectUnauthorized).toBe(true);
      expect(dfeFind).toHaveBeenCalledWith({ where: { fonte: FONTE_SEFAZ_NFE_HOM } });
      expect(create.mock.calls[0][0].data.origem).toBe("sefaz-hom");
      expect(upsert.mock.calls.every((c) => (c[0] as any).where.fonte === FONTE_SEFAZ_NFE_HOM)).toBe(true);
    }
  });

  it("so o texto exato producao usa URL de producao, tpAmb 1, linha sefaz-nfe e origem sefaz", async () => {
    post.mockResolvedValue({ status: 200, data: lote({ cStat: 138, ult: 1, max: 1, docs: [{ nsu: 1, schema: "resNFe_v1.01.xsd", xml: resNFe() }] }) });
    const { servico, dfeFind, create } = montar({ env: { NFE_DISTRIBUICAO_AMBIENTE: "producao" } });
    const r = await servico.consultar();
    expect(r.ambiente).toBe("producao");
    expect(post.mock.calls[0][0]).toBe("https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx");
    expect(post.mock.calls[0][1]).toContain("<tpAmb>1</tpAmb>");
    expect(dfeFind).toHaveBeenCalledWith({ where: { fonte: FONTE_SEFAZ_NFE } });
    expect(create.mock.calls[0][0].data.origem).toBe("sefaz");
  });

  it("cursor e espera sao independentes por ambiente (esperar em homologacao nao bloqueia producao)", async () => {
    post.mockResolvedValue({ status: 200, data: lote({ cStat: 137, ult: 0, max: 0 }) });
    const linhas = { [FONTE_SEFAZ_NFE_HOM]: { ultimoNsu: BigInt(0), esperaAte: new Date(T0 + HORA) } };
    const hom = montar({ linhas });
    expect((await hom.servico.consultar()).status).toBe("aguarde");
    expect(post).not.toHaveBeenCalled();
    const prod = montar({ linhas, env: { NFE_DISTRIBUICAO_AMBIENTE: "producao" } });
    await prod.servico.consultar();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("usa cUFAutor derivado do municipio, soap 1.2 por padrao e 1.1 quando configurado", async () => {
    post.mockResolvedValue({ status: 200, data: lote({ cStat: 137 }) });
    await montar({ env: { NFSE_NACIONAL_CODIGO_MUNICIPIO: "3520400" } }).servico.consultar();
    expect(post.mock.calls[0][1]).toContain("<cUFAutor>35</cUFAutor>");
    expect(post.mock.calls[0][1]).toContain("http://www.w3.org/2003/05/soap-envelope");
    post.mockClear();
    await montar({ env: { NFSE_NACIONAL_CODIGO_MUNICIPIO: "3304557", NFE_DISTRIBUICAO_SOAP_VERSAO: "1.1" } }).servico.consultar();
    expect(post.mock.calls[0][1]).toContain("<cUFAutor>33</cUFAutor>");
    expect(post.mock.calls[0][1]).toContain("http://schemas.xmlsoap.org/soap/envelope/");
  });

  it("axios com timeout de 30 s, limite de resposta e CA opcional", async () => {
    post.mockResolvedValue({ status: 200, data: lote({ cStat: 137 }) });
    (lerPemOpcional as jest.Mock).mockReturnValue("CA-FAKE");
    await montar().servico.consultar();
    const cfg = post.mock.calls[0][2];
    expect(cfg.timeout).toBe(30000);
    expect(cfg.maxContentLength).toBe(20 * 1024 * 1024);
    expect(cfg.responseType).toBe("text");
    expect(cfg.httpsAgent.options.ca).toContain("CA-FAKE");
    expect(cfg.httpsAgent.options.rejectUnauthorized).toBe(true);
  });
});

describe("NfeDistribuicaoService: espera, cursor e lotes", () => {
  it("esperaAte no futuro: aguarde sem chamar axios", async () => {
    const futuro = new Date(T0 + 30 * 60 * 1000);
    const { servico } = montar({ linhas: { [FONTE_SEFAZ_NFE_HOM]: { ultimoNsu: BigInt(5), esperaAte: futuro } } });
    const r = await servico.consultar();
    expect(r).toMatchObject({ status: "aguarde", esperaAte: futuro.toISOString(), ultimoNsu: "5" });
    expect(post).not.toHaveBeenCalled();
  });

  it("espera vencida consulta de novo a partir do cursor", async () => {
    post.mockResolvedValue({ status: 200, data: lote({ cStat: 137 }) });
    const { servico } = montar({ linhas: { [FONTE_SEFAZ_NFE_HOM]: { ultimoNsu: BigInt(42), esperaAte: new Date(T0 - 1000) } } });
    await servico.consultar();
    expect(post.mock.calls[0][1]).toContain("<ultNSU>000000000000042</ultNSU>");
  });

  it("cursor 0 com dois lotes: grava, avanca, consulta o proximo e para em sem_mais com espera de 1 h", async () => {
    post
      .mockResolvedValueOnce({
        status: 200,
        data: lote({
          cStat: 138,
          ult: 2,
          max: 3,
          docs: [
            { nsu: 1, schema: "resNFe_v1.01.xsd", xml: resNFe() },
            { nsu: 2, schema: "resNFe_v1.01.xsd", xml: resNFe({ chave: CHAVE2 }) },
          ],
        }),
      })
      .mockResolvedValueOnce({ status: 200, data: lote({ cStat: 138, ult: 3, max: 3, docs: [{ nsu: 3, schema: "resEvento_v1.01.xsd", xml: resEvento("110110") }] }) });
    const { servico, upsert, create } = montar();
    const r = await servico.consultar();
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[0][1]).toContain("<ultNSU>000000000000000</ultNSU>");
    expect(post.mock.calls[1][1]).toContain("<ultNSU>000000000000002</ultNSU>");
    expect(create).toHaveBeenCalledTimes(2);
    expect(r).toMatchObject({
      status: "ok",
      parouPor: "sem_mais",
      lotes: 2,
      documentos: 3,
      entradasCriadas: 2,
      resumosPendentesCiencia: 2,
      ignorados: 1,
      ultimoNsu: "3",
      esperaAte: new Date(T0 + HORA).toISOString(),
    });
    const ultimo = upsert.mock.calls[upsert.mock.calls.length - 1][0] as any;
    expect(ultimo.update.ultimoNsu).toBe(BigInt(3));
    expect(ultimo.update.esperaAte).toEqual(new Date(T0 + HORA));
    expect(ultimo.update.ultimoErro).toBeNull();
    expect(ultimo.create.ultimoNsu).toBeDefined();
  });

  it("cStat 137: espera de 1 h, cursor inalterado", async () => {
    post.mockResolvedValue({ status: 200, data: lote({ cStat: 137, ult: 9, max: 9 }) });
    const { servico, upsert } = montar({ linhas: { [FONTE_SEFAZ_NFE_HOM]: { ultimoNsu: BigInt(9), esperaAte: null } } });
    const r = await servico.consultar();
    expect(r).toMatchObject({ status: "ok", parouPor: "137", ultimoNsu: "9", esperaAte: new Date(T0 + HORA).toISOString() });
    const u = (upsert.mock.calls[upsert.mock.calls.length - 1][0] as any).update;
    expect(u.ultimoNsu).toBe(BigInt(9));
    expect(u.esperaAte).toEqual(new Date(T0 + HORA));
    expect(u.ultimaExecucaoEm).toEqual(new Date(T0));
    expect(u.ultimoResumo).toBeDefined();
  });

  it("cStat 656: espera de 1 h, registra o ultNSU informado e NAO move o cursor", async () => {
    post.mockResolvedValue({ status: 200, data: lote({ cStat: 656, ult: 500, max: 900, motivo: "Consumo Indevido" }) });
    const { servico, upsert } = montar({ linhas: { [FONTE_SEFAZ_NFE_HOM]: { ultimoNsu: BigInt(10), esperaAte: null } } });
    const r = await servico.consultar();
    expect(r).toMatchObject({ parouPor: "656", ultimoNsu: "10", ultNsuInformado: "000000000000500", esperaAte: new Date(T0 + HORA).toISOString() });
    for (const c of upsert.mock.calls) expect((c[0] as any).update.ultimoNsu).toBe(BigInt(10));
  });

  it("outro cStat: ultimoErro com cStat e xMotivo truncado em 300 sem PEM, sem avanco e sem lancar", async () => {
    const motivo = "Rejeicao " + "x".repeat(400) + " -----BEGIN PRIVATE KEY----- abc";
    post.mockResolvedValue({ status: 200, data: lote({ cStat: 215, ult: 77, max: 77, motivo }) });
    const { servico, upsert } = montar();
    const r = await servico.consultar();
    expect(r).toMatchObject({ status: "erro", parouPor: "erro" });
    const u = (upsert.mock.calls[upsert.mock.calls.length - 1][0] as any).update;
    expect(u.ultimoErro).toMatch(/^cStat 215/);
    expect(u.ultimoErro.length).toBeLessThanOrEqual(300);
    expect(u.ultimoErro).not.toContain("BEGIN");
    expect(u.ultimoNsu).toBe(BigInt(0));
  });

  it("falha ao gravar um documento nao avanca o cursor e vira erro", async () => {
    post.mockResolvedValue({ status: 200, data: lote({ cStat: 138, ult: 5, max: 9, docs: [{ nsu: 5, schema: "resNFe_v1.01.xsd", xml: resNFe() }] }) });
    const { servico, upsert, create } = montar();
    create.mockRejectedValueOnce(new Error("db caiu"));
    const r = await servico.consultar();
    expect(r.status).toBe("erro");
    expect(post).toHaveBeenCalledTimes(1);
    for (const c of upsert.mock.calls) expect((c[0] as any).update.ultimoNsu).toBe(BigInt(0));
  });

  it("limite de lotes por execucao: limite_lotes sem espera", async () => {
    let n = 0;
    post.mockImplementation(async () => {
      n += 1;
      return { status: 200, data: lote({ cStat: 138, ult: n, max: 100000, docs: [] }) };
    });
    const { servico } = montar();
    const r = await servico.consultar();
    expect(MAX_LOTES_NFE).toBe(40);
    expect(post).toHaveBeenCalledTimes(40);
    expect(r).toMatchObject({ parouPor: "limite_lotes", lotes: 40, esperaAte: null, ultimoNsu: "40" });
  });

  it("HTTP diferente de 200 ou resposta sem retDistDFeInt vira erro generico sem corpo", async () => {
    post.mockResolvedValueOnce({ status: 503, data: `corpo secreto ${SEGREDO}` });
    const a = montar();
    expect((await a.servico.consultar()).status).toBe("erro");
    const ua = (a.upsert.mock.calls[a.upsert.mock.calls.length - 1][0] as any).update;
    expect(ua.ultimoErro).toBe("SEFAZ respondeu HTTP 503");
    expect(ua.ultimoErro).not.toContain(SEGREDO);

    post.mockResolvedValueOnce({ status: 200, data: "<html>nada</html>" });
    const b = montar();
    expect((await b.servico.consultar()).status).toBe("erro");
  });
});

describe("NfeDistribuicaoService: gravacao em NotaEntrada", () => {
  it("resumo autorizado cria nota pendente; cancelado cria sem_necessidade com canceladaEm", async () => {
    post.mockResolvedValue({
      status: 200,
      data: lote({
        cStat: 138,
        ult: 2,
        max: 2,
        docs: [
          { nsu: 1, schema: "resNFe_v1.01.xsd", xml: resNFe() },
          { nsu: 2, schema: "resNFe_v1.01.xsd", xml: resNFe({ chave: CHAVE2, sit: 3 }) },
        ],
      }),
    });
    const { servico, create } = montar();
    await servico.consultar();
    const a = create.mock.calls[0][0].data;
    expect(a).toMatchObject({
      tipo: "nfe",
      origem: "sefaz-hom",
      chaveAcesso: CHAVE,
      numero: "573",
      serie: "001",
      emitenteDocumento: OUTRO,
      emitenteNome: "FORNECEDOR TESTE LTDA",
      xml: null,
      xmlCompleto: false,
      nsu: BigInt(1),
      cienciaStatus: "pendente",
    });
    expect(Number(a.valorTotal)).toBe(1234.56);
    const b = create.mock.calls[1][0].data;
    expect(b).toMatchObject({ cienciaStatus: "sem_necessidade", canceladaEm: new Date(T0) });
  });

  it("procNFe cria com xml completo e sem_necessidade", async () => {
    const xml = procNFe();
    post.mockResolvedValue({ status: 200, data: lote({ cStat: 138, ult: 1, max: 1, docs: [{ nsu: 1, schema: "procNFe_v4.00.xsd", xml }] }) });
    const { servico, create } = montar();
    const r = await servico.consultar();
    expect(create.mock.calls[0][0].data).toMatchObject({ xml, xmlCompleto: true, cienciaStatus: "sem_necessidade", tipo: "nfe" });
    expect(r.entradasCriadas).toBe(1);
  });

  it("procNFe de nota ja gravada como resumo promove a linha (pendente vira sem_necessidade) sem duplicar", async () => {
    const xml = procNFe();
    post.mockResolvedValue({ status: 200, data: lote({ cStat: 138, ult: 1, max: 1, docs: [{ nsu: 1, schema: "procNFe_v4.00.xsd", xml }] }) });
    const { servico, create, update } = montar({
      notas: { [CHAVE]: { id: 7, chaveAcesso: CHAVE, xmlCompleto: false, cienciaStatus: "pendente", canceladaEm: null } },
    });
    const r = await servico.consultar();
    expect(create).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledTimes(1);
    expect((update.mock.calls[0][0] as any).data).toMatchObject({ xml, xmlCompleto: true, cienciaStatus: "sem_necessidade" });
    expect(r).toMatchObject({ entradasCompletadas: 1, entradasCriadas: 0 });
  });

  it("promocao mantem cienciaStatus enviada", async () => {
    post.mockResolvedValue({ status: 200, data: lote({ cStat: 138, ult: 1, max: 1, docs: [{ nsu: 1, schema: "procNFe_v4.00.xsd", xml: procNFe() }] }) });
    const { servico, update } = montar({
      notas: { [CHAVE]: { id: 7, chaveAcesso: CHAVE, xmlCompleto: false, cienciaStatus: "enviada", canceladaEm: null } },
    });
    await servico.consultar();
    expect((update.mock.calls[0][0] as any).data.cienciaStatus).toBe("enviada");
  });

  it("reler o mesmo resumo ou a mesma nota completa nao duplica nem atualiza", async () => {
    post.mockResolvedValue({
      status: 200,
      data: lote({
        cStat: 138,
        ult: 2,
        max: 2,
        docs: [
          { nsu: 1, schema: "resNFe_v1.01.xsd", xml: resNFe() },
          { nsu: 2, schema: "procNFe_v4.00.xsd", xml: procNFe() },
        ],
      }),
    });
    const { servico, create, update } = montar({
      notas: { [CHAVE]: { id: 7, chaveAcesso: CHAVE, xmlCompleto: true, cienciaStatus: "sem_necessidade", canceladaEm: null } },
    });
    const r = await servico.consultar();
    expect(create).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(r).toMatchObject({ entradasCriadas: 0, entradasCompletadas: 0 });
  });

  it("evento 110111 marca canceladaEm uma vez; reler nao marca de novo", async () => {
    post.mockResolvedValue({
      status: 200,
      data: lote({
        cStat: 138,
        ult: 2,
        max: 2,
        docs: [
          { nsu: 1, schema: "resEvento_v1.01.xsd", xml: resEvento("110111") },
          { nsu: 2, schema: "resEvento_v1.01.xsd", xml: resEvento("110111") },
        ],
      }),
    });
    const { servico, update } = montar({ notas: { [CHAVE]: { id: 7, chaveAcesso: CHAVE, canceladaEm: null } } });
    const r = await servico.consultar();
    expect(update).toHaveBeenCalledTimes(1);
    expect((update.mock.calls[0][0] as any).data).toEqual({ canceladaEm: new Date(T0) });
    expect(r.eventosCancelamento).toBe(1);
  });

  it("NF-e emitida pela propria empresa, de terceiros e chave invalida: ignorados / invalidos (Pitfall 8)", async () => {
    post.mockResolvedValue({
      status: 200,
      data: lote({
        cStat: 138,
        ult: 4,
        max: 4,
        docs: [
          { nsu: 1, schema: "resNFe_v1.01.xsd", xml: resNFe({ emit: ALVO }) },
          { nsu: 2, schema: "procNFe_v4.00.xsd", xml: procNFe({ dest: "11222333000181" }) },
          { nsu: 3, schema: "resNFe_v1.01.xsd", xml: resNFe({ chave: "123" }) },
          { nsu: 4, schema: "algo_v1.00.xsd", xml: "<x/>" },
        ],
      }),
    });
    const { servico, create } = montar();
    const r = await servico.consultar();
    expect(create).not.toHaveBeenCalled();
    expect(r).toMatchObject({ ignorados: 3, invalidos: 1, entradasCriadas: 0 });
  });
});

describe("NfeDistribuicaoService: erros nunca vazam segredo (T-60-32)", () => {
  const erroAxios = (extra: Record<string, unknown> = {}) => ({
    code: "ECONNRESET",
    message: `falha com ${SEGREDO}`,
    config: { httpsAgent: { options: { key: SEGREDO } } },
    request: { agent: { key: SEGREDO } },
    response: { data: `corpo ${SEGREDO}` },
    ...extra,
  });

  it("erro de rede usa so err.code", async () => {
    post.mockRejectedValue(erroAxios());
    const { servico, upsert, logger } = montar();
    const r = await servico.consultar();
    expect(r.status).toBe("erro");
    const u = (upsert.mock.calls[upsert.mock.calls.length - 1][0] as any).update;
    expect(u.ultimoErro).toBe("Falha de comunicacao com a SEFAZ (codigo ECONNRESET)");
    const tudo = serializar([r, upsert.mock.calls, logger.log.mock.calls, logger.warn.mock.calls, logger.error.mock.calls]);
    expect(tudo).not.toContain(SEGREDO);
    expect(tudo).not.toContain("CERT-PEM-FAKE");
  });

  it("erro de verificacao do certificado do servidor aponta NFE_DISTRIBUICAO_CA_PEM", async () => {
    post.mockRejectedValue(erroAxios({ code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE" }));
    const { servico, upsert } = montar();
    await servico.consultar();
    const u = (upsert.mock.calls[upsert.mock.calls.length - 1][0] as any).update;
    expect(u.ultimoErro).toBe("Falha TLS ao consultar a SEFAZ (configure NFE_DISTRIBUICAO_CA_PEM com a cadeia ICP-Brasil).");
  });

  it("codigo estranho ou ausente vira desconhecido", async () => {
    post.mockRejectedValue({ message: SEGREDO, code: `contem ${SEGREDO}` });
    const { servico, upsert } = montar();
    await servico.consultar();
    const u = (upsert.mock.calls[upsert.mock.calls.length - 1][0] as any).update;
    expect(u.ultimoErro).toBe("Falha de comunicacao com a SEFAZ (codigo desconhecido)");
  });

  it("certificado ausente vira erro sem chamar axios e sem lancar", async () => {
    (carregarCertNfseNacional as jest.Mock).mockImplementation(() => {
      throw new Error(`nao configurado ${SEGREDO}`);
    });
    const { servico, upsert } = montar();
    const r = await servico.consultar();
    expect(r.status).toBe("erro");
    expect(post).not.toHaveBeenCalled();
    expect(serializar(upsert.mock.calls)).not.toContain(SEGREDO);
  });
});
