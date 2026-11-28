import { createPrivateKey, generateKeyPairSync, X509Certificate } from "node:crypto";
import http from "node:http";
import https from "node:https";
import net from "node:net";

import forge from "node-forge";
import { PDFArray, PDFDocument, PDFRawStream, PDFRef, StandardFonts, decodePDFRawStream } from "pdf-lib";

import { carregarParPemNfseNacional } from "../integrations/nfse/nfse-nacional-cert.util";
import {
  CertificadoTeste,
  criarPdfSimples,
  gerarCertificadoTeste,
  verificarAssinaturaPdf,
} from "./__fixtures__/certificado-teste";
import {
  AssinaturaPdfError,
  CadesPemSigner,
  PERFIS,
  PerfilAssinatura,
  POLITICA_AD_RB_PADES_V1_1,
  assinarPdf,
  formatarBrasilia,
  montarTextoAssinatura,
  separarCertificadosPem,
  textoWinAnsi,
} from "./propostas-assinatura.util";

const OID_SIGNING_CERT_V2 = "1.2.840.113549.1.9.16.2.47";
const OID_SIG_POLICY = "1.2.840.113549.1.9.16.2.15";
const OID_CONTENT_TYPE = "1.2.840.113549.1.9.3";
const OID_MESSAGE_DIGEST = "1.2.840.113549.1.9.4";
const OID_SIGNING_TIME = "1.2.840.113549.1.9.5";

// Marcadores montados por concatenacao: nenhum literal de chave privada PEM no repositorio.
const MARCADOR_CHAVE = ["PRIVATE", "KEY"].join(" ");
const MARCADOR_PEM = ["-----", "BEGIN"].join("");

const EMPRESA = "EMPRESA TESTE LTDA";
const CNPJ = "00.000.000/0001-91";
const QUANDO = new Date("2026-11-28T15:07:00Z");

jest.setTimeout(90000);

// Gerar RSA e custoso: os casos que nao dependem do formato do certificado reaproveitam este.
let certCompartilhado: CertificadoTeste;
beforeAll(() => {
  certCompartilhado = gerarCertificadoTeste({ intermediarias: 1 });
});

function criarSigner(cert: CertificadoTeste, perfil: PerfilAssinatura = PERFIS.padrao): CadesPemSigner {
  return new CadesPemSigner(
    createPrivateKey(cert.keyPem),
    separarCertificadosPem(cert.certPem + cert.cadeiaPem),
    perfil.politica ?? undefined,
  );
}

async function assinar(
  cert: CertificadoTeste,
  o: { perfil?: PerfilAssinatura; paginas?: number; empresa?: string; quando?: Date } = {},
): Promise<Buffer> {
  const perfil = o.perfil ?? PERFIS.padrao;
  return assinarPdf(await criarPdfSimples(o.paginas ?? 2), criarSigner(cert, perfil), perfil, {
    empresa: o.empresa ?? EMPRESA,
    cnpj: CNPJ,
    motivo: "Proposta comercial P-0001",
    quando: o.quando ?? QUANDO,
  });
}

describe("tracer: assinatura ponta a ponta", () => {
  it("par PEM da NFS-e -> signer CAdES -> PDF assinado em PAdES verificavel (digest, RSA, cadeia, DocMDP)", async () => {
    const cert = gerarCertificadoTeste({ intermediarias: 1 });
    const valores: Record<string, string> = {
      // como o PEM da NFS-e: folha + cadeia no mesmo texto
      NFSE_NACIONAL_CERT_PEM: cert.certPem + cert.cadeiaPem,
      NFSE_NACIONAL_KEY_PEM: cert.keyPem,
    };
    const config = { get: (k: string) => valores[k] };

    const par = carregarParPemNfseNacional(config as never);
    expect(par).not.toBeNull();

    const chave = createPrivateKey(par!.keyPem);
    const certificados = separarCertificadosPem(par!.certPem);
    const signer = new CadesPemSigner(chave, certificados, PERFIS.padrao.politica ?? undefined);

    const pdf = await criarPdfSimples(2);
    const assinado = await assinarPdf(pdf, signer, PERFIS.padrao, {
      empresa: "EMPRESA TESTE LTDA",
      cnpj: "00.000.000/0001-91",
      motivo: "Proposta comercial P-0001",
      quando: new Date("2026-11-28T15:07:00Z"),
    });

    const r = verificarAssinaturaPdf(assinado);
    expect(r.digestOk).toBe(true);
    expect(r.assinaturaOk).toBe(true);
    expect(r.cobreTudo).toBe(true);
    expect(r.numCerts).toBe(2);
    expect(r.oids).toContain(OID_SIGNING_CERT_V2);
    expect(r.oids).not.toContain(OID_SIGNING_TIME);

    const texto = assinado.toString("latin1");
    expect(texto).toContain("/ETSI.CAdES.detached");
    expect(texto).toContain("/DocMDP");
    expect(texto).toContain("/Perms");
  });
});

describe("leitura do par PEM da NFS-e (aditivo)", () => {
  it("carregarParPemNfseNacional nao exige CNPJ, aceita \\n literal e devolve null se faltar uma metade", () => {
    const cert = gerarCertificadoTeste({ intermediarias: 0 });
    const comBarraN = (t: string): string => t.replace(/\n/g, "\\n");
    const completo = { NFSE_NACIONAL_CERT_PEM: comBarraN(cert.certPem), NFSE_NACIONAL_KEY_PEM: comBarraN(cert.keyPem) };
    const par = carregarParPemNfseNacional({ get: (k: string) => (completo as Record<string, string>)[k] } as never);
    expect(par?.certPem).toBe(cert.certPem);
    expect(par?.keyPem).toBe(cert.keyPem);

    const semChave = carregarParPemNfseNacional({
      get: (k: string) => (k === "NFSE_NACIONAL_CERT_PEM" ? cert.certPem : undefined),
    } as never);
    expect(semChave).toBeNull();
  });
});

describe("(a) separarCertificadosPem", () => {
  it("devolve um X509Certificate por bloco CERTIFICATE e ignora a chave privada no mesmo texto", () => {
    const cert = gerarCertificadoTeste({ intermediarias: 1 });
    const lista = separarCertificadosPem(cert.certPem + cert.keyPem + cert.cadeiaPem);
    expect(lista).toHaveLength(2);
    expect(lista.every((c) => c instanceof X509Certificate)).toBe(true);
    expect(separarCertificadosPem(cert.keyPem)).toEqual([]);
  });

  it("texto vazio devolve lista vazia", () => {
    expect(separarCertificadosPem("")).toEqual([]);
  });
});

describe("(b) CadesPemSigner", () => {
  it("escolhe a folha por checkPrivateKey mesmo com a cadeia listada primeiro", () => {
    const cert = gerarCertificadoTeste({ intermediarias: 2 });
    const certificados = separarCertificadosPem(cert.cadeiaPem + cert.certPem);
    expect(certificados).toHaveLength(3);
    const signer = new CadesPemSigner(createPrivateKey(cert.keyPem), certificados);
    expect(signer.folha.checkPrivateKey(createPrivateKey(cert.keyPem))).toBe(true);
    expect(signer.folha.raw.equals(separarCertificadosPem(cert.certPem)[0].raw)).toBe(true);
    expect(signer.cadeia).toHaveLength(2);
  });

  it("lanca erro generico quando nenhum certificado casa com a chave", () => {
    const a = gerarCertificadoTeste({ intermediarias: 0 });
    const b = gerarCertificadoTeste({ intermediarias: 0 });
    let erro: unknown;
    try {
      new CadesPemSigner(createPrivateKey(b.keyPem), separarCertificadosPem(a.certPem));
    } catch (e) {
      erro = e;
    }
    expect(erro).toBeInstanceOf(AssinaturaPdfError);
    const msg = (erro as Error).message;
    expect(msg).not.toContain(MARCADOR_CHAVE);
    expect(msg).not.toContain(MARCADOR_PEM);
  });

  it("lanca erro generico quando a chave nao e RSA", () => {
    const cert = gerarCertificadoTeste({ intermediarias: 0 });
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    let erro: unknown;
    try {
      new CadesPemSigner(privateKey, separarCertificadosPem(cert.certPem));
    } catch (e) {
      erro = e;
    }
    expect(erro).toBeInstanceOf(AssinaturaPdfError);
    const msg = (erro as Error).message;
    expect(msg).not.toContain(MARCADOR_CHAVE);
    expect(msg).not.toContain(MARCADOR_PEM);
  });
});

describe("(c) CMS com perfil padrao e uma intermediaria", () => {
  it("verifica digest, RSA, cadeia e cobertura; atributos de politica sem signingTime", async () => {
    const cert = certCompartilhado;
    const pdf = await assinar(cert);
    const r = verificarAssinaturaPdf(pdf);

    expect(r.digestOk).toBe(true);
    expect(r.assinaturaOk).toBe(true);
    expect(r.cobreTudo).toBe(true);
    expect(r.numCerts).toBe(2);

    expect(r.oids).toEqual(
      expect.arrayContaining([OID_SIGNING_CERT_V2, OID_SIG_POLICY, OID_CONTENT_TYPE, OID_MESSAGE_DIGEST]),
    );
    expect(r.oids).not.toContain(OID_SIGNING_TIME);

    // D-11: o OID da politica AD-RB PAdES v1.1 esta presente nos bytes do CMS
    expect(r.politicaOid).toBe(POLITICA_AD_RB_PADES_V1_1.oid);
    expect(r.politicaOid).toBe("2.16.76.1.7.1.11.1.1");
    const oidDer = Buffer.from(forge.asn1.oidToDer("2.16.76.1.7.1.11.1.1").getBytes(), "binary");
    expect(r.cmsDer.indexOf(oidDer)).toBeGreaterThan(-1);
  });
});

describe("(d) perfis", () => {
  it("sem-politica nao grava sigPolicyId", async () => {
    const cert = certCompartilhado;
    const pdf = await assinar(cert, { perfil: PERFIS["sem-politica"] });
    const r = verificarAssinaturaPdf(pdf);
    expect(r.oids).not.toContain(OID_SIG_POLICY);
    expect(r.politicaOid).toBeNull();
    expect(r.oids).toContain(OID_SIGNING_CERT_V2);
    expect(r.digestOk && r.assinaturaOk).toBe(true);
    expect(pdf.toString("latin1")).toContain("/SubFilter /ETSI.CAdES.detached");
  });

  it("pbad grava /Filter /PBAD_PAdES e /SubFilter /PBAD.PAdES", async () => {
    const cert = certCompartilhado;
    const pdf = await assinar(cert, { perfil: PERFIS.pbad });
    const texto = pdf.toString("latin1");
    expect(texto).toContain("/Filter /PBAD_PAdES");
    expect(texto).toContain("/SubFilter /PBAD.PAdES");
    expect(texto).not.toContain("/ETSI.CAdES.detached");
    const r = verificarAssinaturaPdf(pdf);
    expect(r.digestOk && r.assinaturaOk).toBe(true);
    expect(r.politicaOid).toBe("2.16.76.1.7.1.11.1.1");
  });

  it("padrao grava /Filter /Adobe.PPKLite e /SubFilter /ETSI.CAdES.detached", async () => {
    const cert = certCompartilhado;
    const texto = (await assinar(cert, { perfil: PERFIS.padrao })).toString("latin1");
    expect(texto).toContain("/Filter /Adobe.PPKLite");
    expect(texto).toContain("/SubFilter /ETSI.CAdES.detached");
  });
});

describe("(e) estrutura do PDF assinado", () => {
  it("DocMDP P=1, /Perms, /SigFlags 3, sem object streams e ByteRange cobrindo o arquivo", async () => {
    const cert = certCompartilhado;
    const pdf = await assinar(cert);
    const texto = pdf.toString("latin1");

    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(texto).toContain("/DocMDP");
    expect(texto).toContain("/TransformMethod /DocMDP");
    expect(texto).toMatch(/\/P 1(?![0-9])/);
    expect(texto).toContain("/Perms");
    expect(texto).toContain("/SigFlags 3");
    expect(texto).not.toContain("/ObjStm");

    const br = /\/ByteRange \[(\d+) (\d+) (\d+) (\d+) *\]/.exec(texto);
    expect(br).not.toBeNull();
    const [a, b, c, d] = br!.slice(1).map(Number);
    expect(a).toBe(0);
    expect(c + d).toBe(pdf.length);
    // o placeholder (entre os colchetes angulares) tem 32768 caracteres hex
    expect(c - b - 2).toBe(32768);
  });
});

describe("(f) adulteracao", () => {
  it("mudar um byte da regiao assinada quebra o digest (a assinatura dos atributos segue valida)", async () => {
    const cert = certCompartilhado;
    const pdf = await assinar(cert);
    expect(verificarAssinaturaPdf(pdf).digestOk).toBe(true);

    const adulterado = Buffer.from(pdf);
    adulterado[10] = adulterado[10] ^ 0x01;
    const r = verificarAssinaturaPdf(adulterado);
    expect(r.digestOk).toBe(false);
    expect(r.assinaturaOk).toBe(true);
  });
});

describe("(g) texto visivel", () => {
  it("monta a frase de D-04 com data/hora de Brasilia (UTC-3)", () => {
    expect(montarTextoAssinatura(EMPRESA, CNPJ, new Date("2026-11-28T15:07:00Z"))).toBe(
      "Assinado digitalmente por EMPRESA TESTE LTDA - CNPJ 00.000.000/0001-91 em 28/11/2026 12:07 (horário de Brasília)",
    );
  });

  it("um instante apos a meia-noite UTC volta o dia em Brasilia", () => {
    expect(formatarBrasilia(new Date("2026-11-29T01:30:00Z"))).toBe("28/11/2026 22:30");
  });

  it("o texto fica so na ULTIMA pagina (conteudo decodificado comparado ao hex WinAnsi)", async () => {
    const cert = certCompartilhado;
    const pdf = await assinar(cert, { paginas: 3 });

    // hex WinAnsi do mesmo texto, pela mesma fonte do pdf-lib
    const docRef = await PDFDocument.create();
    const fonte = await docRef.embedFont(StandardFonts.Helvetica);
    const esperado = fonte.encodeText(montarTextoAssinatura(EMPRESA, CNPJ, QUANDO)).toString().toUpperCase();
    expect(esperado.length).toBeGreaterThan(20);

    const doc = await PDFDocument.load(pdf);
    const conteudoDaPagina = (indice: number): string => {
      const contents = doc.getPage(indice).node.Contents();
      const refs: PDFRef[] = contents instanceof PDFArray ? (contents.asArray() as PDFRef[]) : [];
      const streams = refs.length > 0 ? refs.map((r) => doc.context.lookup(r)) : [contents];
      return streams
        .map((s) => Buffer.from(decodePDFRawStream(s as PDFRawStream).decode()).toString("latin1"))
        .join("\n")
        .toUpperCase();
    };

    expect(doc.getPageCount()).toBe(3);
    expect(conteudoDaPagina(2)).toContain(esperado);
    expect(conteudoDaPagina(1)).not.toContain(esperado);
    expect(conteudoDaPagina(0)).not.toContain(esperado);
  });
});

describe("(h) nome da empresa fora do WinAnsi", () => {
  it("nao lanca e produz um fallback legivel; acentos Latin-1 sao mantidos", async () => {
    const doc = await PDFDocument.create();
    const fonte = await doc.embedFont(StandardFonts.Helvetica);

    expect(textoWinAnsi(fonte, "Papelaria Ação Ltda")).toBe("Papelaria Ação Ltda");

    const adaptado = textoWinAnsi(fonte, "EMPRESA → TESTE \u{1F600} Ωmega LTDA");
    expect(adaptado).toBe("EMPRESA ? TESTE ? ?mega LTDA");

    const cert = certCompartilhado;
    const pdf = await assinar(cert, { empresa: "EMPRESA → TESTE \u{1F600} Ωmega LTDA" });
    const r = verificarAssinaturaPdf(pdf);
    expect(r.digestOk && r.assinaturaOk && r.cobreTudo).toBe(true);
  });
});

describe("(i) capacidade do placeholder", () => {
  it("folha de 4096 bits + 2 intermediarias cabem nos 32768 caracteres e verificam", async () => {
    const cert = gerarCertificadoTeste({ intermediarias: 2, modulusLength: 4096 });
    const pdf = await assinar(cert);
    const r = verificarAssinaturaPdf(pdf);
    expect(r.numCerts).toBe(3);
    expect(r.digestOk).toBe(true);
    expect(r.assinaturaOk).toBe(true);
    expect(r.cobreTudo).toBe(true);
    expect(r.cmsDer.length * 2).toBeLessThanOrEqual(32768);
  });
});

describe("(j) sem rede (D-05)", () => {
  it("assinar nao faz nenhuma chamada de rede", async () => {
    const falhar = (nome: string) => () => {
      throw new Error(`chamada de rede inesperada: ${nome}`);
    };
    const espioes = [
      jest.spyOn(https, "request").mockImplementation(falhar("https.request") as never),
      jest.spyOn(https, "get").mockImplementation(falhar("https.get") as never),
      jest.spyOn(http, "request").mockImplementation(falhar("http.request") as never),
      jest.spyOn(http, "get").mockImplementation(falhar("http.get") as never),
      jest.spyOn(net, "connect").mockImplementation(falhar("net.connect") as never),
    ];
    const fetchOriginal = globalThis.fetch;
    const fetchEspiao = jest.fn(falhar("fetch"));
    globalThis.fetch = fetchEspiao as never;

    try {
      const cert = certCompartilhado;
      const pdf = await assinar(cert);
      expect(verificarAssinaturaPdf(pdf).digestOk).toBe(true);
      for (const e of espioes) expect(e).not.toHaveBeenCalled();
      expect(fetchEspiao).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = fetchOriginal;
      for (const e of espioes) e.mockRestore();
    }
  });
});
