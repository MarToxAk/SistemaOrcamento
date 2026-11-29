/**
 * Fixture de teste da assinatura digital (Fase 57): certificado/cadeia DESCARTAVEIS gerados em
 * tempo de execucao, construtor de PDF simples e verificador de assinatura em JS puro (sem openssl,
 * sem poppler). NUNCA e importado por codigo de producao e NUNCA le o certificado real: nenhum
 * PEM ou chave e commitado, tudo nasce aqui a cada execucao.
 */
import { createHash, createPublicKey, generateKeyPairSync, randomBytes, verify as rsaVerify, X509Certificate } from "node:crypto";

import forge from "node-forge";
import { PDFDocument, StandardFonts } from "pdf-lib";

export interface OpcoesCertificadoTeste {
  /** Numero de ACs intermediarias entre a raiz e a folha (0 a 2). Padrao 1. */
  intermediarias?: 0 | 1 | 2;
  /** Inicio da validade da folha. Padrao: ontem. */
  validoDe?: Date;
  /** Fim da validade da folha. Padrao: daqui a 365 dias. */
  validoAte?: Date;
  /** Tamanho do modulo RSA da folha. Padrao 2048. */
  modulusLength?: number;
  /** Tamanho do modulo RSA das ACs. Padrao 2048. */
  modulusLengthCadeia?: number;
  /** Common name da folha. */
  commonName?: string;
  /** Folha autoassinada (emissor = titular, assinada pela propria chave); ignora `intermediarias`. */
  autoassinado?: boolean;
}

export interface CertificadoTeste {
  /** PEM da folha. */
  certPem: string;
  /** PEM da chave privada (PKCS#8) da folha. */
  keyPem: string;
  /** PEM das intermediarias concatenadas (folha NAO inclusa, raiz NAO inclusa). */
  cadeiaPem: string;
}

interface ParChaves {
  keyPem: string;
  forgePublica: forge.pki.PublicKey;
}

function gerarChaves(modulusLength: number): ParChaves {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength });
  return {
    keyPem: privateKey.export({ type: "pkcs8", format: "pem" }) as string,
    forgePublica: forge.pki.publicKeyFromPem(publicKey.export({ type: "spki", format: "pem" }) as string),
  };
}

function emitirCertificado(o: {
  commonName: string;
  emissorCn: string;
  chaveEmissorPem: string;
  publica: forge.pki.PublicKey;
  validoDe: Date;
  validoAte: Date;
  ca: boolean;
}): string {
  const cert = forge.pki.createCertificate();
  cert.publicKey = o.publica;
  // primeiro byte < 0x80: serial positivo
  cert.serialNumber = "01" + randomBytes(8).toString("hex");
  cert.validity.notBefore = o.validoDe;
  cert.validity.notAfter = o.validoAte;
  cert.setSubject([{ name: "commonName", value: o.commonName }]);
  cert.setIssuer([{ name: "commonName", value: o.emissorCn }]);
  cert.setExtensions(
    o.ca
      ? [
          { name: "basicConstraints", cA: true },
          { name: "keyUsage", keyCertSign: true, cRLSign: true },
        ]
      : [
          { name: "basicConstraints", cA: false },
          { name: "keyUsage", digitalSignature: true },
        ],
  );
  cert.sign(forge.pki.privateKeyFromPem(o.chaveEmissorPem), forge.md.sha256.create());
  return forge.pki.certificateToPem(cert);
}

/** Gera raiz + intermediarias + folha, tudo descartavel. */
export function gerarCertificadoTeste(opcoes: OpcoesCertificadoTeste = {}): CertificadoTeste {
  const intermediarias = opcoes.autoassinado ? 0 : (opcoes.intermediarias ?? 1);
  const agora = Date.now();
  const validoDe = opcoes.validoDe ?? new Date(agora - 86_400_000);
  const validoAte = opcoes.validoAte ?? new Date(agora + 365 * 86_400_000);
  const modCadeia = opcoes.modulusLengthCadeia ?? 2048;
  const commonName = opcoes.commonName ?? "EMPRESA TESTE LTDA:00000000000191";

  // As ACs valem por um periodo largo, independente do que o teste fizer com a folha.
  const caDe = new Date(agora - 2 * 365 * 86_400_000);
  const caAte = new Date(agora + 5 * 365 * 86_400_000);

  const raiz = gerarChaves(modCadeia);
  let emissorKey = raiz.keyPem;
  // A raiz so assina; o certificado dela nao entra na cadeia devolvida (como no A1 real).
  let emissorCn = "AC Raiz Teste";

  const intermediariasPem: string[] = [];
  for (let i = 1; i <= intermediarias; i++) {
    const par = gerarChaves(modCadeia);
    const cn = `AC Intermediaria Teste ${i}`;
    intermediariasPem.push(
      emitirCertificado({
        commonName: cn,
        emissorCn,
        chaveEmissorPem: emissorKey,
        publica: par.forgePublica,
        validoDe: caDe,
        validoAte: caAte,
        ca: true,
      }),
    );
    emissorKey = par.keyPem;
    emissorCn = cn;
  }

  const folha = gerarChaves(opcoes.modulusLength ?? 2048);
  const certPem = emitirCertificado({
    commonName,
    emissorCn: opcoes.autoassinado ? commonName : emissorCn,
    chaveEmissorPem: opcoes.autoassinado ? folha.keyPem : emissorKey,
    publica: folha.forgePublica,
    validoDe,
    validoAte,
    ca: false,
  });

  return { certPem, keyPem: folha.keyPem, cadeiaPem: intermediariasPem.join("") };
}

/** PDF pequeno de varias paginas, salvo sem object streams (xref classico, como o do Chromium). */
export async function criarPdfSimples(paginas: number): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const fonte = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= paginas; i++) {
    const pagina = doc.addPage([595, 842]);
    pagina.drawText(`Pagina de teste ${i} de ${paginas}`, { x: 50, y: 780, size: 12, font: fonte });
  }
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}

export interface ResultadoVerificacao {
  /** OIDs dos atributos assinados, na ordem em que estao no CMS. */
  oids: string[];
  /** OID da politica (sigPolicyId), ou null. */
  politicaOid: string | null;
  digestOk: boolean;
  assinaturaOk: boolean;
  numCerts: number;
  cobreTudo: boolean;
  /** DER do CMS ja cortado pelo comprimento DER (sem zeros de preenchimento). */
  cmsDer: Buffer;
}

const OID_MESSAGE_DIGEST = "1.2.840.113549.1.9.4";
const OID_SIG_POLICY = "1.2.840.113549.1.9.16.2.15";

type No = forge.asn1.Asn1;
const filhos = (n: No): No[] => n.value as No[];
const oidDe = (n: No): string => forge.asn1.derToOid(filhos(n)[0].value as string);

/**
 * Verificador de PDF assinado em JS puro: confere o digest do ByteRange contra o messageDigest do
 * CMS, a assinatura RSA dos atributos com a chave da folha, a quantidade de certificados e se o
 * ByteRange cobre o arquivo inteiro. Corta o CMS pelo comprimento DER (e nao por regex de zeros finais).
 */
export function verificarAssinaturaPdf(pdf: Buffer): ResultadoVerificacao {
  const achado = /\/ByteRange \[(\d+) (\d+) (\d+) (\d+) *\]/.exec(pdf.toString("latin1"));
  if (!achado) throw new Error("ByteRange nao encontrado");
  const [a, b, c, d] = achado.slice(1).map(Number);
  const assinado = Buffer.concat([pdf.subarray(a, a + b), pdf.subarray(c, c + d)]);
  const raw = Buffer.from(pdf.subarray(b + 1, c - 1).toString("latin1"), "hex");

  const l = raw[1];
  const n = l & 0x80 ? l & 0x7f : 0;
  const total = n ? 2 + n + raw.readUIntBE(2, n) : 2 + l;
  const cmsDer = Buffer.from(raw.subarray(0, total));
  const cms = forge.asn1.fromDer(cmsDer.toString("binary"));

  const signedData = filhos(filhos(cms)[1])[0];
  const [, , , certsNode, signerInfos] = filhos(signedData);
  const si = filhos(filhos(signerInfos)[0]);
  const attrs = filhos(si[3]);
  // o [0] IMPLICIT dos atributos assinados volta a ser SET (0x31) para recompor os bytes assinados
  const attrsSet = forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SET, true, attrs);
  const oids = attrs.map(oidDe);

  const md = attrs.find((x) => oidDe(x) === OID_MESSAGE_DIGEST);
  if (!md) throw new Error("messageDigest ausente");
  const digestBytes = filhos(filhos(md)[1])[0].value as string;

  const pol = attrs.find((x) => oidDe(x) === OID_SIG_POLICY);
  let politicaOid: string | null = null;
  if (pol) {
    const sigPolicyId = filhos(filhos(filhos(pol)[1])[0])[0];
    politicaOid = forge.asn1.derToOid(sigPolicyId.value as string);
  }

  const folhaDer = Buffer.from(forge.asn1.toDer(filhos(certsNode)[0]).getBytes(), "binary");
  const chavePublica = createPublicKey(new X509Certificate(folhaDer).publicKey.export({ type: "spki", format: "pem" }));

  return {
    oids,
    politicaOid,
    digestOk: Buffer.from(digestBytes, "binary").equals(createHash("sha256").update(assinado).digest()),
    assinaturaOk: rsaVerify(
      "sha256",
      Buffer.from(forge.asn1.toDer(attrsSet).getBytes(), "binary"),
      chavePublica,
      Buffer.from(si[5].value as string, "binary"),
    ),
    numCerts: filhos(certsNode).length,
    cobreTudo: a === 0 && c + d === pdf.length,
    cmsDer,
  };
}
