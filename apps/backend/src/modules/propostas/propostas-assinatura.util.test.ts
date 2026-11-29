import { createPrivateKey, generateKeyPairSync, X509Certificate } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import os from "node:os";
import path from "node:path";

import forge from "node-forge";
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRawStream,
  PDFRef,
  StandardFonts,
  decodePDFRawStream,
} from "pdf-lib";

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
  descreverEstadoAssinatura,
  formatarBrasilia,
  inspecionarCertificado,
  montarTextoAssinatura,
  resolverConfigAssinatura,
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

describe("(h2) empresa e motivo com parentese solto e barra invertida (WR-01)", () => {
  it("o PDF assinado continua parseavel, o dicionario preserva o texto e a assinatura verifica", async () => {
    const empresa = "Foo (ME";
    const motivo = "Proposta \\ P-0001 )";
    const perfil = PERFIS.padrao;
    const pdf = await assinarPdf(await criarPdfSimples(1), criarSigner(certCompartilhado, perfil), perfil, {
      empresa,
      cnpj: CNPJ,
      motivo,
      quando: QUANDO,
    });

    const r = verificarAssinaturaPdf(pdf);
    expect(r.digestOk && r.assinaturaOk && r.cobreTudo).toBe(true);

    // o pdf-lib reanalisa o arquivo inteiro: um literal de string quebrado derrubaria o carregamento
    const doc = await PDFDocument.load(pdf);
    const perms = doc.catalog.lookup(PDFName.of("Perms"), PDFDict);
    const sig = perms.lookup(PDFName.of("DocMDP"), PDFDict);
    expect(sig.lookup(PDFName.of("Name"), PDFHexString).decodeText()).toBe(empresa);
    expect(sig.lookup(PDFName.of("Reason"), PDFHexString).decodeText()).toBe(motivo);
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

// ---------------------------------------------------------------------------
// Fase 57 plano 02: configuracao, validade, perfis, cadeia e estado descritivo
// ---------------------------------------------------------------------------

const LOTE_SENTINELA = "LIXO_SENTINELA_XYZ_123";
const DIA = 86_400_000;

function cfg(env: Record<string, string | undefined>): { get: <T = string>(k: string) => T | undefined } {
  return { get: <T = string>(k: string) => env[k] as T | undefined };
}

function envCom(cert: CertificadoTeste, extra: Record<string, string | undefined> = {}): Record<string, string | undefined> {
  return {
    PROPOSTA_ASSINATURA_ATIVA: "true",
    NFSE_NACIONAL_CERT_PEM: cert.certPem + cert.cadeiaPem,
    NFSE_NACIONAL_KEY_PEM: cert.keyPem,
    ...extra,
  };
}

/** Nada devolvido pode conter marcador PEM, a sentinela de lixo ou texto de caminho. */
function semVazamento(valor: unknown): void {
  const txt = JSON.stringify(valor);
  expect(txt).not.toContain(MARCADOR_PEM);
  expect(txt).not.toContain(MARCADOR_CHAVE);
  expect(txt).not.toContain(LOTE_SENTINELA);
  expect(txt).not.toContain("/tmp");
}

describe("inspecionarCertificado (D-09, assuncao A7)", () => {
  it("le validFrom/validTo, calcula dias inteiros e classifica a situacao", () => {
    const base = new Date(Math.floor(Date.now() / 1000) * 1000);
    const cert = gerarCertificadoTeste({
      intermediarias: 0,
      validoDe: new Date(base.getTime() - DIA),
      validoAte: new Date(base.getTime() + 12 * DIA),
    });
    const folha = new X509Certificate(cert.certPem);
    const r = inspecionarCertificado(folha, base);
    expect(r.validoAte.getTime()).toBe(base.getTime() + 12 * DIA);
    expect(r.validoDe.getTime()).toBe(base.getTime() - DIA);
    expect(r.diasRestantes).toBe(12);
    expect(r.situacao).toBe("VENCENDO");
    expect(r.titular).toContain("EMPRESA TESTE LTDA");
    expect(inspecionarCertificado(folha, new Date(base.getTime() + 40 * DIA)).situacao).toBe("VENCIDO");
    expect(inspecionarCertificado(folha, new Date(base.getTime() - 5 * DIA)).situacao).toBe("AINDA_NAO_VALIDO");
    expect(inspecionarCertificado(folha, new Date(base.getTime() - DIA + 1)).situacao).toBe("VENCENDO");
  });

  it("com folga de 30 dias ou mais a situacao e OK", () => {
    const base = new Date(Math.floor(Date.now() / 1000) * 1000);
    const cert = gerarCertificadoTeste({
      intermediarias: 0,
      validoDe: new Date(base.getTime() - DIA),
      validoAte: new Date(base.getTime() + 30 * DIA),
    });
    const r = inspecionarCertificado(new X509Certificate(cert.certPem), base);
    expect(r.situacao).toBe("OK");
    expect(r.diasRestantes).toBe(30);
  });
});

describe("resolverConfigAssinatura (D-02)", () => {
  it("so o texto exato 'true' liga; qualquer outro valor e DESLIGADA", () => {
    for (const v of [undefined, "", "TRUE", "True", "1", "yes", "false", " true", "true "]) {
      const r = resolverConfigAssinatura(cfg(envCom(certCompartilhado, { PROPOSTA_ASSINATURA_ATIVA: v })), new Date());
      expect(r.tipo).toBe("DESLIGADA");
    }
    expect(resolverConfigAssinatura(cfg(envCom(certCompartilhado)), new Date()).tipo).toBe("PRONTA");
  });

  it("flag ligada sem nenhuma variavel do certificado (ou so vazias/espacos) e SEM_CERTIFICADO", () => {
    expect(resolverConfigAssinatura(cfg({ PROPOSTA_ASSINATURA_ATIVA: "true" }), new Date()).tipo).toBe("SEM_CERTIFICADO");
    const vazias = {
      PROPOSTA_ASSINATURA_ATIVA: "true",
      NFSE_NACIONAL_CERT_PEM: "",
      NFSE_NACIONAL_CERT_PATH: "   ",
      NFSE_NACIONAL_KEY_PEM: "",
      NFSE_NACIONAL_KEY_PATH: "",
    };
    expect(resolverConfigAssinatura(cfg(vazias), new Date()).tipo).toBe("SEM_CERTIFICADO");
  });

  it("so metade do par (so certificado ou so chave) e INVALIDA com motivo fixo, nunca SEM_CERTIFICADO (WR-02)", () => {
    const soCert = { PROPOSTA_ASSINATURA_ATIVA: "true", NFSE_NACIONAL_CERT_PEM: certCompartilhado.certPem };
    const soChave = { PROPOSTA_ASSINATURA_ATIVA: "true", NFSE_NACIONAL_KEY_PEM: certCompartilhado.keyPem };
    for (const env of [soCert, soChave]) {
      const r = resolverConfigAssinatura(cfg(env), new Date());
      expect(r).toEqual({ tipo: "INVALIDA", motivo: "certificado A1 incompleto ou arquivo nao encontrado" });
      semVazamento(r);
    }
    expect(descreverEstadoAssinatura(cfg(soCert), new Date())).toEqual({
      ativa: true,
      assinavel: false,
      motivo: "Nao foi possivel assinar: certificado A1 incompleto ou arquivo nao encontrado.",
      avisoCertificado: null,
    });
  });

  it("_PATH apontando para arquivo inexistente e INVALIDA e nao vaza o caminho (WR-02)", () => {
    const caminho = path.join(os.tmpdir(), "assinatura-inexistente-xyz", "cert.pem");
    const env = {
      PROPOSTA_ASSINATURA_ATIVA: "true",
      NFSE_NACIONAL_CERT_PATH: caminho,
      NFSE_NACIONAL_KEY_PEM: certCompartilhado.keyPem,
    };
    const r = resolverConfigAssinatura(cfg(env), new Date());
    expect(r).toEqual({ tipo: "INVALIDA", motivo: "certificado A1 incompleto ou arquivo nao encontrado" });
    expect(JSON.stringify(r)).not.toContain("assinatura-inexistente-xyz");

    const soPath = resolverConfigAssinatura(cfg({ PROPOSTA_ASSINATURA_ATIVA: "true", NFSE_NACIONAL_KEY_PATH: caminho }), new Date());
    expect(soPath.tipo).toBe("INVALIDA");
  });

  it("aceita o PEM de uma linha com \\n literal (como a NFS-e)", () => {
    const env = envCom(certCompartilhado, {
      NFSE_NACIONAL_CERT_PEM: (certCompartilhado.certPem + certCompartilhado.cadeiaPem).replace(/\n/g, "\\n"),
      NFSE_NACIONAL_KEY_PEM: certCompartilhado.keyPem.replace(/\n/g, "\\n"),
    });
    expect(resolverConfigAssinatura(cfg(env), new Date()).tipo).toBe("PRONTA");
  });

  it("certificado vencido: INVALIDA com o fragmento 'certificado A1 vencido'", () => {
    const vencido = gerarCertificadoTeste({
      intermediarias: 0,
      validoDe: new Date(Date.now() - 400 * DIA),
      validoAte: new Date(Date.now() - 10 * DIA),
    });
    const r = resolverConfigAssinatura(cfg(envCom(vencido)), new Date());
    expect(r).toEqual({ tipo: "INVALIDA", motivo: "certificado A1 vencido" });
    semVazamento(r);
  });

  it("certificado ainda nao valido: INVALIDA", () => {
    const futuro = gerarCertificadoTeste({
      intermediarias: 0,
      validoDe: new Date(Date.now() + 10 * DIA),
      validoAte: new Date(Date.now() + 400 * DIA),
    });
    const r = resolverConfigAssinatura(cfg(envCom(futuro)), new Date());
    expect(r.tipo).toBe("INVALIDA");
    expect((r as { motivo: string }).motivo).toContain("ainda nao e valido");
    semVazamento(r);
  });

  it("chave que nao confere com o certificado: INVALIDA", () => {
    const outro = gerarCertificadoTeste({ intermediarias: 0 });
    const r = resolverConfigAssinatura(cfg(envCom(certCompartilhado, { NFSE_NACIONAL_KEY_PEM: outro.keyPem })), new Date());
    expect(r.tipo).toBe("INVALIDA");
    expect((r as { motivo: string }).motivo).toContain("nao corresponde");
    semVazamento(r);
  });

  it("chave RSA de 1024 bits: INVALIDA (minimo 2048)", () => {
    const fraco = gerarCertificadoTeste({ intermediarias: 0, modulusLength: 1024 });
    const r = resolverConfigAssinatura(cfg(envCom(fraco)), new Date());
    expect(r.tipo).toBe("INVALIDA");
    expect((r as { motivo: string }).motivo).toContain("2048");
    semVazamento(r);
  });

  it("chave EC: INVALIDA (so RSA)", () => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const keyPem = privateKey.export({ type: "pkcs8", format: "pem" }) as string;
    const r = resolverConfigAssinatura(cfg(envCom(certCompartilhado, { NFSE_NACIONAL_KEY_PEM: keyPem })), new Date());
    expect(r.tipo).toBe("INVALIDA");
    expect((r as { motivo: string }).motivo).toContain("RSA");
    semVazamento(r);
  });

  it("PEM ilegivel (chave ou certificado): INVALIDA sem repassar o texto", () => {
    const lixoChave = resolverConfigAssinatura(cfg(envCom(certCompartilhado, { NFSE_NACIONAL_KEY_PEM: LOTE_SENTINELA })), new Date());
    expect(lixoChave.tipo).toBe("INVALIDA");
    semVazamento(lixoChave);

    const lixoCert = resolverConfigAssinatura(cfg(envCom(certCompartilhado, { NFSE_NACIONAL_CERT_PEM: LOTE_SENTINELA })), new Date());
    expect(lixoCert.tipo).toBe("INVALIDA");
    semVazamento(lixoCert);

    const certQuebrado = [MARCADOR_PEM, " CERTIFICATE-----\n", LOTE_SENTINELA, "\n-----END CERTIFICATE-----\n"].join("");
    const quebrado = resolverConfigAssinatura(cfg(envCom(certCompartilhado, { NFSE_NACIONAL_CERT_PEM: certQuebrado })), new Date());
    expect(quebrado.tipo).toBe("INVALIDA");
    semVazamento(quebrado);
  });

  it("arquivo _PATH ilegivel (diretorio) nao lanca e nao vaza o caminho", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "assinatura-"));
    try {
      const env = {
        PROPOSTA_ASSINATURA_ATIVA: "true",
        NFSE_NACIONAL_CERT_PATH: dir,
        NFSE_NACIONAL_KEY_PEM: certCompartilhado.keyPem,
      };
      const r = resolverConfigAssinatura(cfg(env), new Date());
      expect(r.tipo).toBe("INVALIDA");
      expect(JSON.stringify(r)).not.toContain(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("certificado + cadeia maiores que o placeholder: INVALIDA com motivo fixo e detalhe nao assinavel (IN-01)", () => {
    // titular gigante estoura os 16 KB de CMS sem precisar gerar dezenas de chaves
    const grande = gerarCertificadoTeste({ intermediarias: 0, commonName: "A".repeat(17000) });
    const r = resolverConfigAssinatura(cfg(envCom(grande)), new Date());
    expect(r).toEqual({ tipo: "INVALIDA", motivo: "certificado A1 e cadeia grandes demais para caber na assinatura" });
    semVazamento(r);
    const estado = descreverEstadoAssinatura(cfg(envCom(grande)), new Date());
    expect(estado.assinavel).toBe(false);
    expect(estado.motivo).toBe("Nao foi possivel assinar: certificado A1 e cadeia grandes demais para caber na assinatura.");
  });

  it("4096 bits com 2 intermediarias ainda cabe: PRONTA (IN-01)", () => {
    const cheio = gerarCertificadoTeste({ intermediarias: 2, modulusLength: 4096 });
    const r = resolverConfigAssinatura(cfg(envCom(cheio)), new Date());
    expect(r.tipo).toBe("PRONTA");
    if (r.tipo !== "PRONTA") return;
    expect(r.signer.tamanhoCms() * 2).toBeLessThanOrEqual(32768);
  });

  it("12 dias de folga: PRONTA com diasRestantes 12 e aviso exato; 400 dias: sem aviso", () => {
    const base = new Date(Math.floor(Date.now() / 1000) * 1000);
    const perto = gerarCertificadoTeste({
      intermediarias: 0,
      validoDe: new Date(base.getTime() - DIA),
      validoAte: new Date(base.getTime() + 12 * DIA),
    });
    const r = resolverConfigAssinatura(cfg(envCom(perto)), base);
    expect(r.tipo).toBe("PRONTA");
    if (r.tipo !== "PRONTA") return;
    expect(r.diasRestantes).toBe(12);
    expect(r.avisoVencimento).toBe("Certificado A1 vence em 12 dia(s).");

    const longe = gerarCertificadoTeste({
      intermediarias: 0,
      validoDe: new Date(base.getTime() - DIA),
      validoAte: new Date(base.getTime() + 400 * DIA),
    });
    const r2 = resolverConfigAssinatura(cfg(envCom(longe)), base);
    expect(r2.tipo).toBe("PRONTA");
    if (r2.tipo !== "PRONTA") return;
    expect(r2.diasRestantes).toBe(400);
    expect(r2.avisoVencimento).toBeNull();
  });

  describe("perfil (D-12)", () => {
    it.each([
      [undefined, "padrao"],
      ["", "padrao"],
      ["   ", "padrao"],
      ["padrao", "padrao"],
      ["sem-politica", "sem-politica"],
      ["PBAD", "pbad"],
      [" pbad ", "pbad"],
    ])("PROPOSTA_ASSINATURA_PERFIL=%j escolhe %s sem aviso de perfil", (valor, esperado) => {
      const r = resolverConfigAssinatura(cfg(envCom(certCompartilhado, { PROPOSTA_ASSINATURA_PERFIL: valor })), new Date());
      expect(r.tipo).toBe("PRONTA");
      if (r.tipo !== "PRONTA") return;
      expect(r.nomePerfil).toBe(esperado);
      expect(r.perfil).toBe(PERFIS[esperado as keyof typeof PERFIS]);
      expect(r.avisos.filter((a) => a.includes("PROPOSTA_ASSINATURA_PERFIL"))).toEqual([]);
    });

    it("valor desconhecido cai em padrao com aviso fixo (sem repetir o valor)", () => {
      const r = resolverConfigAssinatura(cfg(envCom(certCompartilhado, { PROPOSTA_ASSINATURA_PERFIL: "inventado-xyz" })), new Date());
      expect(r.tipo).toBe("PRONTA");
      if (r.tipo !== "PRONTA") return;
      expect(r.nomePerfil).toBe("padrao");
      expect(r.avisos.some((a) => a.includes("PROPOSTA_ASSINATURA_PERFIL"))).toBe(true);
      expect(JSON.stringify(r.avisos)).not.toContain("inventado-xyz");
    });
  });

  describe("cadeia (D-13)", () => {
    it("so a folha e emissor diferente do titular: aviso de cadeia incompleta", () => {
      const env = envCom(certCompartilhado, { NFSE_NACIONAL_CERT_PEM: certCompartilhado.certPem });
      const r = resolverConfigAssinatura(cfg(env), new Date());
      expect(r.tipo).toBe("PRONTA");
      if (r.tipo !== "PRONTA") return;
      expect(r.signer.cadeia).toHaveLength(0);
      expect(r.avisos.some((a) => a.includes("Cadeia de certificados incompleta"))).toBe(true);
    });

    it("folha autoassinada sozinha nao gera aviso de cadeia", () => {
      const auto = gerarCertificadoTeste({ autoassinado: true });
      const r = resolverConfigAssinatura(cfg(envCom(auto)), new Date());
      expect(r.tipo).toBe("PRONTA");
      if (r.tipo !== "PRONTA") return;
      expect(r.avisos).toEqual([]);
    });

    it("intermediarias vindas de PROPOSTA_ASSINATURA_CADEIA_PEM entram no CMS e a folha nao duplica", () => {
      const env = envCom(certCompartilhado, {
        NFSE_NACIONAL_CERT_PEM: certCompartilhado.certPem,
        // a folha repetida na cadeia e descartada por impressao digital
        PROPOSTA_ASSINATURA_CADEIA_PEM: certCompartilhado.certPem + certCompartilhado.cadeiaPem,
      });
      const r = resolverConfigAssinatura(cfg(env), new Date());
      expect(r.tipo).toBe("PRONTA");
      if (r.tipo !== "PRONTA") return;
      expect(r.signer.cadeia).toHaveLength(1);
      expect(r.avisos.filter((a) => a.includes("Cadeia de certificados incompleta"))).toEqual([]);
    });

    it("le a cadeia de PROPOSTA_ASSINATURA_CADEIA_PATH", () => {
      const dir = mkdtempSync(path.join(os.tmpdir(), "assinatura-"));
      try {
        const arquivo = path.join(dir, "cadeia.pem");
        writeFileSync(arquivo, certCompartilhado.cadeiaPem);
        const env = envCom(certCompartilhado, {
          NFSE_NACIONAL_CERT_PEM: certCompartilhado.certPem,
          PROPOSTA_ASSINATURA_CADEIA_PATH: arquivo,
        });
        const r = resolverConfigAssinatura(cfg(env), new Date());
        expect(r.tipo).toBe("PRONTA");
        if (r.tipo !== "PRONTA") return;
        expect(r.signer.cadeia).toHaveLength(1);
        expect(r.avisos).toEqual([]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("so blocos CERTIFICATE da cadeia sao usados (uma chave colada por engano e ignorada)", () => {
      const env = envCom(certCompartilhado, {
        NFSE_NACIONAL_CERT_PEM: certCompartilhado.certPem,
        PROPOSTA_ASSINATURA_CADEIA_PEM: certCompartilhado.keyPem + certCompartilhado.cadeiaPem,
      });
      const r = resolverConfigAssinatura(cfg(env), new Date());
      expect(r.tipo).toBe("PRONTA");
      if (r.tipo !== "PRONTA") return;
      expect(r.signer.cadeia).toHaveLength(1);
    });

    it("cadeia ilegivel vira aviso fixo e a assinatura segue sem ela", () => {
      const quebrada = [MARCADOR_PEM, " CERTIFICATE-----\n", LOTE_SENTINELA, "\n-----END CERTIFICATE-----\n"].join("");
      const env = envCom(certCompartilhado, {
        NFSE_NACIONAL_CERT_PEM: certCompartilhado.certPem,
        PROPOSTA_ASSINATURA_CADEIA_PEM: quebrada,
      });
      const r = resolverConfigAssinatura(cfg(env), new Date());
      expect(r.tipo).toBe("PRONTA");
      if (r.tipo !== "PRONTA") return;
      semVazamento(r.avisos);
    });
  });

  it("o signer devolvido assina de verdade (PRONTA nao e so um rotulo)", async () => {
    const r = resolverConfigAssinatura(cfg(envCom(certCompartilhado)), new Date());
    expect(r.tipo).toBe("PRONTA");
    if (r.tipo !== "PRONTA") return;
    const pdf = await assinarPdf(await criarPdfSimples(1), r.signer, r.perfil, {
      empresa: EMPRESA,
      cnpj: CNPJ,
      motivo: "Proposta comercial P-0001",
      quando: new Date(),
    });
    const v = verificarAssinaturaPdf(pdf);
    expect(v.digestOk && v.assinaturaOk && v.cobreTudo).toBe(true);
    expect(v.numCerts).toBe(2);
  });
});

describe("descreverEstadoAssinatura", () => {
  const agora = new Date();

  it("DESLIGADA, SEM_CERTIFICADO, INVALIDA e PRONTA com os textos fixos", () => {
    expect(descreverEstadoAssinatura(cfg({}), agora)).toEqual({
      ativa: false,
      assinavel: false,
      motivo: "Assinatura digital desligada no servidor.",
      avisoCertificado: null,
    });
    expect(descreverEstadoAssinatura(cfg({ PROPOSTA_ASSINATURA_ATIVA: "true" }), agora)).toEqual({
      ativa: true,
      assinavel: false,
      motivo: "Certificado A1 nao configurado no servidor.",
      avisoCertificado: null,
    });
    const vencido = gerarCertificadoTeste({
      intermediarias: 0,
      validoDe: new Date(Date.now() - 400 * DIA),
      validoAte: new Date(Date.now() - 10 * DIA),
    });
    expect(descreverEstadoAssinatura(cfg(envCom(vencido)), agora)).toEqual({
      ativa: true,
      assinavel: false,
      motivo: "Nao foi possivel assinar: certificado A1 vencido.",
      avisoCertificado: null,
    });
    expect(descreverEstadoAssinatura(cfg(envCom(certCompartilhado)), agora)).toEqual({
      ativa: true,
      assinavel: true,
      motivo: null,
      avisoCertificado: null,
    });
  });

  it("PRONTA com vencimento proximo carrega o aviso", () => {
    const base = new Date(Math.floor(Date.now() / 1000) * 1000);
    const perto = gerarCertificadoTeste({
      intermediarias: 0,
      validoDe: new Date(base.getTime() - DIA),
      validoAte: new Date(base.getTime() + 12 * DIA),
    });
    expect(descreverEstadoAssinatura(cfg(envCom(perto)), base).avisoCertificado).toBe("Certificado A1 vence em 12 dia(s).");
  });

  it("nunca lanca nem vaza, mesmo com lixo no lugar do PEM ou configuracao que explode", () => {
    const lixo = descreverEstadoAssinatura(
      cfg(envCom(certCompartilhado, { NFSE_NACIONAL_KEY_PEM: LOTE_SENTINELA, NFSE_NACIONAL_CERT_PEM: LOTE_SENTINELA })),
      agora,
    );
    expect(lixo.assinavel).toBe(false);
    semVazamento(lixo);

    const explode = { get: () => { throw new Error(`falha em ${LOTE_SENTINELA}`); } };
    const estado = descreverEstadoAssinatura(explode as never, agora);
    expect(estado.assinavel).toBe(false);
    semVazamento(estado);
  });
});
