import { createHash, createPrivateKey, KeyObject, sign as rsaSign, X509Certificate } from "node:crypto";

import { SignPdf } from "@signpdf/signpdf";
import { ANNOTATION_FLAGS, DEFAULT_BYTE_RANGE_PLACEHOLDER, SIG_FLAGS, Signer } from "@signpdf/utils";
import forge from "node-forge";
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFFont,
  PDFHexString,
  PDFInvalidObject,
  PDFName,
  PDFNumber,
  PDFPage,
  PDFString,
  StandardFonts,
  rgb,
} from "pdf-lib";

import { carregarParPemNfseNacional, lerPemOpcional } from "../integrations/nfse/nfse-nacional-cert.util";

// ---------------------------------------------------------------------------
// Assinatura digital PAdES (ICP-Brasil) do PDF oficial da proposta (Fase 57).
//
// Todo erro lancado aqui carrega mensagem FIXA e generica: nunca repassa a mensagem da biblioteca,
// PEM, caminho de arquivo ou qualquer parte da chave (T-57-01). Nao ha chamada de rede (D-05) e o
// CMS nao leva signingTime (o instante fica no /M do dicionario da assinatura).
// ---------------------------------------------------------------------------

const { asn1 } = forge;
const { Class, Type } = asn1;

const OID = {
  data: "1.2.840.113549.1.7.1",
  signedData: "1.2.840.113549.1.7.2",
  contentType: "1.2.840.113549.1.9.3",
  messageDigest: "1.2.840.113549.1.9.4",
  signingCertificateV2: "1.2.840.113549.1.9.16.2.47",
  sigPolicyId: "1.2.840.113549.1.9.16.2.15",
  spqUri: "1.2.840.113549.1.9.16.5.1",
  sha256: "2.16.840.1.101.3.4.2.1",
  sha256WithRSA: "1.2.840.113549.1.1.11",
} as const;

/** Tamanho do placeholder do /Contents em CARACTERES hex (16 KB de CMS): cabe uma cadeia ICP-Brasil de 3 niveis. */
export const TAMANHO_PLACEHOLDER_HEX = 32768;

export interface PoliticaAssinatura {
  oid: string;
  hashHex: string;
  uri: string;
}

/**
 * AD-RB PAdES v1.1 (DOC-ICP-15.03). `hashHex` e o hash INTERNO da politica (SHA-256 dos bytes do .der
 * sem o cabecalho), nao o hash publicado na LPA.
 */
export const POLITICA_AD_RB_PADES_V1_1: PoliticaAssinatura = {
  oid: "2.16.76.1.7.1.11.1.1",
  hashHex: "44FC5816EB2D705D8C8F022A7F93B3FB49EDFAE1A7B9149EF6FAB833E9BB63F8",
  uri: "http://politicas.icpbrasil.gov.br/PA_PAdES_AD_RB_v1_1.der",
};

export interface PerfilAssinatura {
  filter: string;
  subFilter: string;
  politica: PoliticaAssinatura | null;
}

export type NomePerfilAssinatura = "padrao" | "sem-politica" | "pbad";

/** Perfis de assinatura (D-12). O seletor por variavel de ambiente entra no plano 57-02. */
export const PERFIS: Record<NomePerfilAssinatura, PerfilAssinatura> = {
  padrao: { filter: "Adobe.PPKLite", subFilter: "ETSI.CAdES.detached", politica: POLITICA_AD_RB_PADES_V1_1 },
  "sem-politica": { filter: "Adobe.PPKLite", subFilter: "ETSI.CAdES.detached", politica: null },
  pbad: { filter: "PBAD_PAdES", subFilter: "PBAD.PAdES", politica: POLITICA_AD_RB_PADES_V1_1 },
};

/** Erro com mensagem fixa: o chamador loga so o `name`, nunca texto de biblioteca. */
export class AssinaturaPdfError extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = "AssinaturaPdfError";
  }
}

const oid = (s: string): forge.asn1.Asn1 => asn1.create(Class.UNIVERSAL, Type.OID, false, asn1.oidToDer(s).getBytes());
const seq = (c: forge.asn1.Asn1[]): forge.asn1.Asn1 => asn1.create(Class.UNIVERSAL, Type.SEQUENCE, true, c);
const set = (c: forge.asn1.Asn1[]): forge.asn1.Asn1 => asn1.create(Class.UNIVERSAL, Type.SET, true, c);
const octets = (bin: string): forge.asn1.Asn1 => asn1.create(Class.UNIVERSAL, Type.OCTETSTRING, false, bin);
const int1 = (): forge.asn1.Asn1 => asn1.create(Class.UNIVERSAL, Type.INTEGER, false, String.fromCharCode(1));
const nul = (): forge.asn1.Asn1 => asn1.create(Class.UNIVERSAL, Type.NULL, false, "");
const algSha256 = (): forge.asn1.Asn1 => seq([oid(OID.sha256), nul()]);
const toDer = (n: forge.asn1.Asn1): Buffer => Buffer.from(asn1.toDer(n).getBytes(), "binary");
const bin = (b: Buffer): string => b.toString("binary");

/**
 * Extrai SOMENTE os blocos CERTIFICATE de um texto PEM. Qualquer outro bloco (inclusive uma chave
 * privada colada por engano) e ignorado.
 */
export function separarCertificadosPem(pem: string): X509Certificate[] {
  const blocos = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? [];
  try {
    return blocos.map((b) => new X509Certificate(b));
  } catch {
    throw new AssinaturaPdfError("Certificado digital invalido.");
  }
}

/**
 * Assinador CMS/CAdES-BES a partir de chave RSA + certificados. Atributos assinados: contentType,
 * messageDigest, signingCertificateV2 e (so com politica) sigPolicyId. SEM signingTime (ND na AD-RB
 * PAdES). SHA-256; certificados no CMS = folha + cadeia.
 */
export class CadesPemSigner extends Signer {
  readonly folha: X509Certificate;
  readonly cadeia: X509Certificate[];

  constructor(
    private readonly chave: KeyObject,
    certificados: X509Certificate[],
    private readonly politica?: PoliticaAssinatura,
  ) {
    super();
    if (chave.asymmetricKeyType !== "rsa") {
      throw new AssinaturaPdfError("Somente chave RSA e suportada para assinar.");
    }
    const folha = certificados.find((c) => c.checkPrivateKey(chave));
    if (!folha) {
      throw new AssinaturaPdfError("Nenhum certificado informado corresponde a chave privada.");
    }
    this.folha = folha;
    this.cadeia = certificados.filter((c) => c !== folha);
  }

  async sign(pdfBuffer: Buffer): Promise<Buffer> {
    try {
      return this.montarCms(pdfBuffer);
    } catch (err) {
      if (err instanceof AssinaturaPdfError) throw err;
      throw new AssinaturaPdfError("Falha ao montar a assinatura digital.");
    }
  }

  /**
   * Tamanho exato (bytes) do CMS que este signer produz. Independe do conteudo do PDF (o digest tem
   * tamanho fixo), entao serve para checar a capacidade do placeholder antes de assinar (IN-01).
   */
  tamanhoCms(): number {
    return this.montarCms(Buffer.alloc(0)).length;
  }

  private montarCms(pdfBuffer: Buffer): Buffer {
    const folhaDer = this.folha.raw;
    const tbs = (asn1.fromDer(bin(folhaDer)).value as forge.asn1.Asn1[])[0];
    const campos = tbs.value as forge.asn1.Asn1[];
    // [0] version explicito (X.509 v3) desloca os campos em 1
    const base = campos[0].tagClass === Class.CONTEXT_SPECIFIC ? 1 : 0;
    const serial = campos[base];
    const issuer = campos[base + 2];

    // hashAlgorithm omitido: DEFAULT sha256 em DER
    const essCertIdV2 = seq([
      octets(bin(createHash("sha256").update(folhaDer).digest())),
      seq([seq([asn1.create(Class.CONTEXT_SPECIFIC, 4, true, [issuer])]), serial]),
    ]);
    const atributos: forge.asn1.Asn1[] = [
      seq([oid(OID.contentType), set([oid(OID.data)])]),
      seq([oid(OID.messageDigest), set([octets(bin(createHash("sha256").update(pdfBuffer).digest()))])]),
      seq([oid(OID.signingCertificateV2), set([seq([seq([essCertIdV2])])])]),
      // SEM signingTime: o instante vai no /M do dicionario da assinatura
    ];
    if (this.politica) {
      atributos.push(
        seq([
          oid(OID.sigPolicyId),
          set([
            seq([
              oid(this.politica.oid),
              seq([algSha256(), octets(bin(Buffer.from(this.politica.hashHex, "hex")))]),
              seq([seq([oid(OID.spqUri), asn1.create(Class.UNIVERSAL, Type.IA5STRING, false, this.politica.uri)])]),
            ]),
          ]),
        ]),
      );
    }
    // DER: SET OF ordenado pelos bytes codificados
    const ordenados = atributos
      .map((a) => ({ a, b: toDer(a) }))
      .sort((x, y) => Buffer.compare(x.b, y.b))
      .map((x) => x.a);
    const assinatura = rsaSign("sha256", toDer(set(ordenados)), this.chave); // RSASSA-PKCS1-v1_5

    const signerInfo = seq([
      int1(),
      seq([issuer, serial]),
      algSha256(),
      asn1.create(Class.CONTEXT_SPECIFIC, 0, true, ordenados),
      seq([oid(OID.sha256WithRSA), nul()]),
      octets(bin(assinatura)),
    ]);
    const certs = [this.folha, ...this.cadeia].map((c) => asn1.fromDer(bin(c.raw)));
    const signedData = seq([
      int1(),
      set([algSha256()]),
      seq([oid(OID.data)]),
      asn1.create(Class.CONTEXT_SPECIFIC, 0, true, certs),
      set([signerInfo]),
    ]);
    return toDer(seq([oid(OID.signedData), asn1.create(Class.CONTEXT_SPECIFIC, 0, true, [signedData])]));
  }
}

/**
 * Texto do dicionario da assinatura (/Reason, /Name). Sempre em hex UTF-16BE: `PDFString.of` do pdf-lib
 * nao escapa `(`, `)` nem `\`, e um valor ASCII com parentese solto corromperia o dicionario (que e
 * serializado como bytes crus, sem reanalise) mesmo com a assinatura "valida" sobre os bytes quebrados.
 */
const texto = (t: string): PDFHexString => PDFHexString.fromText(t);

export interface OpcoesPlaceholder {
  page: PDFPage;
  reason: string;
  name: string;
  signingTime: Date;
  signatureLength: number;
  widgetRect: [number, number, number, number];
  filter: string;
  subFilter: string;
}

/**
 * Placeholder de assinatura (adaptado de @signpdf/placeholder-pdf-lib 3.3.0, MIT) com a referencia
 * DocMDP (P=1: nenhuma alteracao permitida) e /Perms no catalogo. Sem DocMDP o VALIDAR do ITI pode
 * responder "assinatura indeterminada". Widget com aparencia vazia evita o bug do Acrobat.
 */
export function adicionarPlaceholderCertificacao(doc: PDFDocument, o: OpcoesPlaceholder): void {
  const ctx = doc.context;
  const byteRange = PDFArray.withContext(ctx);
  byteRange.push(PDFNumber.of(0));
  for (let i = 0; i < 3; i++) byteRange.push(PDFName.of(DEFAULT_BYTE_RANGE_PLACEHOLDER));

  const sigRef = ctx.obj({
    Type: "SigRef",
    TransformMethod: "DocMDP",
    TransformParams: { Type: "TransformParams", P: 1, V: "1.2" },
    Data: ctx.trailerInfo.Root,
  });
  const signatureDict = ctx.obj({
    Type: "Sig",
    Filter: o.filter,
    SubFilter: o.subFilter,
    ByteRange: byteRange,
    Contents: PDFHexString.of(String.fromCharCode(0).repeat(o.signatureLength)),
    Reference: [sigRef],
    Reason: texto(o.reason),
    M: PDFString.fromDate(o.signingTime),
    Name: texto(o.name),
  });
  // PDFInvalidObject: o pdf-lib nao re-serializa o dicionario (preserva os bytes do placeholder)
  const buf = new Uint8Array(signatureDict.sizeInBytes());
  signatureDict.copyBytesInto(buf, 0);
  const sigDictRef = ctx.register(PDFInvalidObject.of(buf));

  const apStream = ctx.formXObject([], { BBox: o.widgetRect, Resources: {} });
  const widgetRef = ctx.register(
    ctx.obj({
      Type: "Annot",
      Subtype: "Widget",
      FT: "Sig",
      Rect: o.widgetRect,
      V: sigDictRef,
      T: PDFString.of("Signature1"),
      F: ANNOTATION_FLAGS.PRINT,
      P: o.page.ref,
      AP: { N: ctx.register(apStream) },
    }),
  );
  let annots = o.page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
  if (!annots) {
    annots = ctx.obj([]);
    o.page.node.set(PDFName.of("Annots"), annots);
  }
  annots.push(widgetRef);

  doc.catalog.set(
    PDFName.of("AcroForm"),
    ctx.register(ctx.obj({ Fields: [widgetRef], SigFlags: SIG_FLAGS.SIGNATURES_EXIST | SIG_FLAGS.APPEND_ONLY })),
  );
  const perms = doc.catalog.lookupMaybe(PDFName.of("Perms"), PDFDict) ?? ctx.obj({});
  perms.set(PDFName.of("DocMDP"), sigDictRef);
  doc.catalog.set(PDFName.of("Perms"), perms);
}

const DOIS = (n: number): string => String(n).padStart(2, "0");

/** DD/MM/AAAA HH:MM em Brasilia (UTC-3, sem horario de verao desde 2019). */
export function formatarBrasilia(d: Date): string {
  const b = new Date(d.getTime() - 3 * 3600 * 1000);
  return `${DOIS(b.getUTCDate())}/${DOIS(b.getUTCMonth() + 1)}/${b.getUTCFullYear()} ${DOIS(b.getUTCHours())}:${DOIS(b.getUTCMinutes())}`;
}

/** Texto visivel do rodape da ultima pagina (D-04). */
export function montarTextoAssinatura(empresa: string, cnpj: string, quando: Date): string {
  return `Assinado digitalmente por ${empresa} - CNPJ ${cnpj} em ${formatarBrasilia(quando)} (horário de Brasília)`;
}

/**
 * Devolve um texto que a Helvetica (WinAnsi) consegue codificar. Caractere por caractere: se nao
 * codifica, tenta a letra sem diacritico; senao troca por "?". Nunca lanca.
 */
export function textoWinAnsi(fonte: PDFFont, entrada: string): string {
  const codifica = (t: string): boolean => {
    try {
      fonte.encodeText(t);
      return true;
    } catch {
      return false;
    }
  };
  if (codifica(entrada)) return entrada;
  let saida = "";
  for (const ch of entrada) {
    if (codifica(ch)) {
      saida += ch;
      continue;
    }
    const base = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    saida += base !== ch && base.length > 0 && codifica(base) ? base : "?";
  }
  return saida;
}

export interface OpcoesAssinarPdf {
  empresa: string;
  cnpj: string;
  motivo: string;
  quando: Date;
}

/**
 * Desenha o texto visivel na ULTIMA pagina, adiciona o placeholder e assina. Tudo antes de assinar,
 * numa unica passada do pdf-lib, salvo sem object streams (o @signpdf precisa de xref classico).
 */
export async function assinarPdf(
  pdf: Buffer,
  signer: CadesPemSigner,
  perfil: PerfilAssinatura,
  o: OpcoesAssinarPdf,
): Promise<Buffer> {
  let comPlaceholder: Buffer;
  try {
    const doc = await PDFDocument.load(pdf);
    const paginas = doc.getPages();
    const ultima = paginas[paginas.length - 1];
    const fonte = await doc.embedFont(StandardFonts.Helvetica);
    // y = 34pt: dentro da margem inferior, acima do rodape do Chromium
    ultima.drawText(textoWinAnsi(fonte, montarTextoAssinatura(o.empresa, o.cnpj, o.quando)), {
      x: 40,
      y: 34,
      size: 6.5,
      font: fonte,
      color: rgb(0.33, 0.33, 0.33),
    });
    adicionarPlaceholderCertificacao(doc, {
      page: ultima,
      reason: o.motivo,
      name: o.empresa,
      signingTime: o.quando,
      signatureLength: TAMANHO_PLACEHOLDER_HEX,
      widgetRect: [36, 28, 560, 44],
      filter: perfil.filter,
      subFilter: perfil.subFilter,
    });
    comPlaceholder = Buffer.from(await doc.save({ useObjectStreams: false }));
  } catch {
    throw new AssinaturaPdfError("Nao foi possivel preparar o PDF para assinatura.");
  }
  try {
    return await new SignPdf().sign(comPlaceholder, signer);
  } catch (err) {
    if (err instanceof AssinaturaPdfError) throw err;
    throw new AssinaturaPdfError("Nao foi possivel assinar o PDF.");
  }
}

// ---------------------------------------------------------------------------
// Configuracao, validade do certificado e estado descritivo (Fase 57, plano 02).
//
// Funcoes PURAS sobre o ConfigService: nunca logam e nunca lancam; devolvem dados e o service decide
// o que registrar. Todo motivo, aviso e mensagem devolvido e uma string FIXA de um vocabulario
// fechado: nenhum texto de excecao, PEM ou caminho de arquivo entra em um valor retornado (T-57-05).
// ---------------------------------------------------------------------------

/** Limite (em dias) abaixo do qual o certificado ainda assina mas gera aviso (D-09). */
export const DIAS_AVISO_VENCIMENTO = 30;
const MS_DIA = 86_400_000;

export type SituacaoCertificado = "OK" | "VENCENDO" | "VENCIDO" | "AINDA_NAO_VALIDO";

export interface InspecaoCertificado {
  /** Titular do certificado (subject, como o Node o entrega). */
  titular: string;
  validoDe: Date;
  validoAte: Date;
  /** Dias inteiros que faltam para vencer (arredondado para baixo); negativo quando ja venceu. */
  diasRestantes: number;
  situacao: SituacaoCertificado;
}

/** Le a validade do certificado e classifica em relacao a `agora` (D-09). Lanca AssinaturaPdfError se as datas forem ilegiveis. */
export function inspecionarCertificado(folha: X509Certificate, agora: Date): InspecaoCertificado {
  const validoDe = new Date(folha.validFrom);
  const validoAte = new Date(folha.validTo);
  if (Number.isNaN(validoDe.getTime()) || Number.isNaN(validoAte.getTime())) {
    throw new AssinaturaPdfError("Validade do certificado ilegivel.");
  }
  const restanteMs = validoAte.getTime() - agora.getTime();
  const diasRestantes = Math.floor(restanteMs / MS_DIA);
  let situacao: SituacaoCertificado = "OK";
  if (agora.getTime() < validoDe.getTime()) situacao = "AINDA_NAO_VALIDO";
  else if (restanteMs < 0) situacao = "VENCIDO";
  else if (restanteMs < DIAS_AVISO_VENCIMENTO * MS_DIA) situacao = "VENCENDO";
  return { titular: folha.subject, validoDe, validoAte, diasRestantes, situacao };
}

/** Leitura minima de configuracao: o `ConfigService` do Nest satisfaz este formato. */
export interface FonteConfig {
  get<T = string>(chave: string): T | undefined;
}

/** Motivos (fragmentos) fixos quando a assinatura esta ligada, ha certificado, e ele nao serve (D-08). */
export const MOTIVO = {
  vencido: "certificado A1 vencido",
  aindaNaoValido: "certificado A1 ainda nao e valido",
  ilegivel: "certificado A1 ilegivel",
  chaveIlegivel: "chave privada do certificado A1 ilegivel",
  chaveFraca: "a chave do certificado A1 precisa ser RSA de 2048 bits ou mais",
  naoConfere: "o certificado A1 nao corresponde a chave privada",
  falhaPreparo: "falha ao preparar o certificado A1",
  incompleto: "certificado A1 incompleto ou arquivo nao encontrado",
  cadeiaGrande: "certificado A1 e cadeia grandes demais para caber na assinatura",
} as const;

/** Variaveis do A1 compartilhado com a NFS-e Nacional (D-01): se qualquer uma tem valor, ha certificado "configurado". */
const CHAVES_CERTIFICADO = [
  "NFSE_NACIONAL_CERT_PEM",
  "NFSE_NACIONAL_CERT_PATH",
  "NFSE_NACIONAL_KEY_PEM",
  "NFSE_NACIONAL_KEY_PATH",
] as const;

/**
 * Inspecao somente-leitura (nao toca o leitor da NFS-e): ha algum valor nao vazio nas variaveis do
 * certificado? Distingue "nada configurado" (D-02) de "configurado mas inutilizavel" (D-08).
 */
function algumCertificadoConfigurado(config: FonteConfig): boolean {
  return CHAVES_CERTIFICADO.some((chave) => {
    const valor = config.get<unknown>(chave);
    return typeof valor === "string" && valor.trim() !== "";
  });
}

const AVISO = {
  perfilDesconhecido: "Perfil de assinatura desconhecido em PROPOSTA_ASSINATURA_PERFIL; usando o perfil padrao.",
  cadeiaIncompleta:
    "Cadeia de certificados incompleta: so o certificado do titular foi encontrado. Informe as autoridades intermediarias em PROPOSTA_ASSINATURA_CADEIA_PEM.",
  cadeiaIlegivel: "A cadeia configurada em PROPOSTA_ASSINATURA_CADEIA_PEM nao pode ser lida; assinando sem ela.",
} as const;

export type ConfigAssinatura =
  | { tipo: "DESLIGADA" }
  | { tipo: "SEM_CERTIFICADO" }
  | { tipo: "INVALIDA"; motivo: string }
  | {
      tipo: "PRONTA";
      signer: CadesPemSigner;
      perfil: PerfilAssinatura;
      nomePerfil: NomePerfilAssinatura;
      avisos: string[];
      avisoVencimento: string | null;
      diasRestantes: number;
    };

function escolherPerfil(config: FonteConfig): { nome: NomePerfilAssinatura; aviso: string | null } {
  const bruto = config.get<unknown>("PROPOSTA_ASSINATURA_PERFIL");
  const valor = (typeof bruto === "string" ? bruto : "").trim().toLowerCase();
  if (valor === "") return { nome: "padrao", aviso: null };
  if (valor === "padrao" || valor === "sem-politica" || valor === "pbad") return { nome: valor, aviso: null };
  return { nome: "padrao", aviso: AVISO.perfilDesconhecido };
}

/** Acrescenta a `destino` os certificados de `origem` ainda nao presentes (impressao digital SHA-256). */
function juntarCertificados(destino: X509Certificate[], origem: X509Certificate[]): void {
  const vistos = new Set(destino.map((c) => c.fingerprint256));
  for (const c of origem) {
    if (vistos.has(c.fingerprint256)) continue;
    vistos.add(c.fingerprint256);
    destino.push(c);
  }
}

/**
 * Resolve a configuracao de assinatura a partir do ConfigService. So o texto exato "true" em
 * PROPOSTA_ASSINATURA_ATIVA liga (D-02). Nunca lanca.
 */
export function resolverConfigAssinatura(config: FonteConfig, agora: Date): ConfigAssinatura {
  try {
    if (config.get<unknown>("PROPOSTA_ASSINATURA_ATIVA") !== "true") return { tipo: "DESLIGADA" };
    const par = carregarParPemNfseNacional(config);
    const invalida = (motivo: string): ConfigAssinatura => ({ tipo: "INVALIDA", motivo });
    // Sem par utilizavel: so e "sem certificado" (D-02) se NADA foi configurado. Metade do par ou um
    // _PATH que nao existe e um certificado configurado e quebrado: falha fechada (D-08).
    if (!par) return algumCertificadoConfigurado(config) ? invalida(MOTIVO.incompleto) : { tipo: "SEM_CERTIFICADO" };

    let chave: KeyObject;
    try {
      chave = createPrivateKey(par.keyPem);
    } catch {
      return invalida(MOTIVO.chaveIlegivel);
    }
    if (chave.asymmetricKeyType !== "rsa" || (chave.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) {
      return invalida(MOTIVO.chaveFraca);
    }

    let doPar: X509Certificate[];
    try {
      doPar = separarCertificadosPem(par.certPem);
    } catch {
      return invalida(MOTIVO.ilegivel);
    }
    if (doPar.length === 0) return invalida(MOTIVO.ilegivel);
    const folha = doPar.find((c) => c.checkPrivateKey(chave));
    if (!folha) return invalida(MOTIVO.naoConfere);

    const avisos: string[] = [];
    const certificados: X509Certificate[] = [];
    juntarCertificados(certificados, doPar);
    try {
      const pemCadeia = lerPemOpcional(config, "PROPOSTA_ASSINATURA_CADEIA_PEM", "PROPOSTA_ASSINATURA_CADEIA_PATH");
      if (pemCadeia) juntarCertificados(certificados, separarCertificadosPem(pemCadeia));
    } catch {
      avisos.push(AVISO.cadeiaIlegivel);
    }
    if (certificados.length === 1 && folha.issuer !== folha.subject) avisos.push(AVISO.cadeiaIncompleta);

    const { nome: nomePerfil, aviso: avisoPerfil } = escolherPerfil(config);
    if (avisoPerfil) avisos.push(avisoPerfil);
    const perfil = PERFIS[nomePerfil];

    let signer: CadesPemSigner;
    try {
      signer = new CadesPemSigner(chave, certificados, perfil.politica ?? undefined);
    } catch {
      return invalida(MOTIVO.falhaPreparo);
    }
    // O CMS precisa caber no placeholder do /Contents (IN-01): sem isso toda assinatura falharia depois.
    try {
      if (signer.tamanhoCms() * 2 > TAMANHO_PLACEHOLDER_HEX) return invalida(MOTIVO.cadeiaGrande);
    } catch {
      return invalida(MOTIVO.falhaPreparo);
    }

    let inspecao: InspecaoCertificado;
    try {
      inspecao = inspecionarCertificado(folha, agora);
    } catch {
      return invalida(MOTIVO.ilegivel);
    }
    if (inspecao.situacao === "VENCIDO") return invalida(MOTIVO.vencido);
    if (inspecao.situacao === "AINDA_NAO_VALIDO") return invalida(MOTIVO.aindaNaoValido);

    return {
      tipo: "PRONTA",
      signer,
      perfil,
      nomePerfil,
      avisos,
      avisoVencimento:
        inspecao.situacao === "VENCENDO" ? `Certificado A1 vence em ${inspecao.diasRestantes} dia(s).` : null,
      diasRestantes: inspecao.diasRestantes,
    };
  } catch {
    // Falha inesperada (leitura de arquivo, biblioteca): motivo generico, sem repassar texto.
    return { tipo: "INVALIDA", motivo: MOTIVO.falhaPreparo };
  }
}

/** Estado da assinatura calculado so da configuracao do servidor, para a tela de detalhe (plano 04). */
export interface EstadoAssinaturaServidor {
  /** A flag PROPOSTA_ASSINATURA_ATIVA esta ligada. */
  ativa: boolean;
  /** Ha certificado valido e a proxima proposta oficial sera assinada. */
  assinavel: boolean;
  /** Por que nao e assinavel (ou desligada); null quando assinavel. */
  motivo: string | null;
  /** Aviso de certificado perto do vencimento; null caso contrario. */
  avisoCertificado: string | null;
}

/** Descreve o estado para a tela. Nunca lanca (resolverConfigAssinatura ja absorve qualquer falha). */
export function descreverEstadoAssinatura(config: FonteConfig, agora: Date): EstadoAssinaturaServidor {
  const r = resolverConfigAssinatura(config, agora);
  switch (r.tipo) {
    case "DESLIGADA":
      return { ativa: false, assinavel: false, motivo: "Assinatura digital desligada no servidor.", avisoCertificado: null };
    case "SEM_CERTIFICADO":
      return { ativa: true, assinavel: false, motivo: "Certificado A1 nao configurado no servidor.", avisoCertificado: null };
    case "INVALIDA":
      return { ativa: true, assinavel: false, motivo: `Nao foi possivel assinar: ${r.motivo}.`, avisoCertificado: null };
    case "PRONTA":
      return { ativa: true, assinavel: true, motivo: null, avisoCertificado: r.avisoVencimento };
  }
}
