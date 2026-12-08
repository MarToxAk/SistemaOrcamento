/**
 * Fase 60 (plano 60-10): Ciencia da Operacao (210210) da NF-e.
 * Nenhum teste faz chamada de rede (nem homologacao nem producao) nem usa certificado real:
 * certificado descartavel gerado em memoria, axios falso e Prisma falso.
 */
import "reflect-metadata";

import axios from "axios";
import { SignedXml } from "xml-crypto";

jest.mock("axios", () => ({ __esModule: true, default: { post: jest.fn() } }));
jest.mock("./nfse-nacional-cert.util", () => ({
  carregarCertNfseNacional: jest.fn(),
  lerPemOpcional: jest.fn(),
}));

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
import { MAX_EVENTOS_POR_CICLO, MAX_TENTATIVAS_CIENCIA, NfeManifestacaoService } from "./nfe-manifestacao.service";
import { carregarCertNfseNacional, lerPemOpcional } from "./nfse-nacional-cert.util";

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
      xMotivoLote: "Lote processado",
      eventos: [{ cStat: 135, xMotivo: "Evento registrado e vinculado a NF-e", chave: CHAVE }],
    });
  });

  it("aceita prefixo de namespace", () => {
    const r = interpretarRetEnvEvento(soapRet(128, [{ cStat: 573, xMotivo: "Duplicidade de evento" }], "ns"));
    expect(r?.cStatLote).toBe(128);
    expect(r?.eventos[0].cStat).toBe(573);
  });

  it("lote rejeitado sem retEvento", () => {
    expect(interpretarRetEnvEvento(soapRet(215, []))).toEqual({ cStatLote: 215, xMotivoLote: "Lote processado", eventos: [] });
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
    expect(urlRecepcaoEvento("homologacao")).toBe("https://hom1.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx");
    for (const v of ["", "PRODUCAO", "production", " producao"]) {
      expect(urlRecepcaoEvento(v)).toBe("https://hom1.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx");
    }
  });
});

// ---------------------------------------------------------------------------
// NfeManifestacaoService
// ---------------------------------------------------------------------------

const URL_HOM = "https://hom1.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx";
const URL_PROD = "https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx";
const AGORA = new Date("2026-12-03T13:05:09.000Z").getTime();
const CORPO_CHAVE_PRIVADA = cert.keyPem.replace(/-----[A-Z ]+-----|\s/g, "");

const post = axios.post as unknown as jest.Mock;

function chaveDe(n: number, emitente = "56096886000173") {
  // 6 (UF+AAMM) + 14 (emitente) + 2 (modelo) + 3 (serie) + 9 (numero) + 1 (tpEmis) + 8 (cNF) + 1 (DV) = 44
  return `352608${emitente}55001${String(n).padStart(9, "0")}1${String(n).padStart(8, "0")}2`;
}

function nota(n: number, extra: Record<string, unknown> = {}) {
  return { id: n, chaveAcesso: chaveDe(n), cienciaStatus: "pendente", cienciaTentativas: 0, ...extra };
}

function resposta(cStatLote: number, cStat?: number, xMotivo = "Evento registrado e vinculado a NF-e") {
  return {
    status: 200,
    data: soapRet(cStatLote, cStat === undefined ? [] : [{ cStat, xMotivo }]),
  };
}

function montar(
  opcoes: {
    env?: Record<string, string | undefined>;
    candidatas?: unknown[];
    updateFalha?: boolean;
  } = {},
) {
  const env = opcoes.env ?? { NFE_DISTRIBUICAO_ATIVA: "true" };
  const config = { get: jest.fn((chave: string) => env[chave]) };
  const findMany = jest.fn(async (_args: unknown) => opcoes.candidatas ?? []);
  const update = jest.fn(async (_args: unknown) => {
    if (opcoes.updateFalha) throw Object.assign(new Error(cert.keyPem), { code: "P2002" });
    return {};
  });
  const prisma = { notaEntrada: { findMany, update } };
  const servico = new NfeManifestacaoService(prisma as never, config as never);
  const logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
  (servico as any).logger = logger;
  return { servico, findMany, update, logger, config, prisma };
}

function corpoDoPost(i = 0): string {
  return post.mock.calls[i][1] as string;
}

function textoDosLogs(logger: { log: jest.Mock; warn: jest.Mock; error: jest.Mock }): string {
  return JSON.stringify([...logger.log.mock.calls, ...logger.warn.mock.calls, ...logger.error.mock.calls]);
}

describe("NfeManifestacaoService.registrarCienciasPendentes", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(Date, "now").mockReturnValue(AGORA);
    post.mockReset();
    (carregarCertNfseNacional as jest.Mock).mockReset().mockReturnValue({
      certPem: cert.certPem,
      keyPem: cert.keyPem,
      ambiente: "producao",
      cnpjPrestador: "62.391.927/0001-57",
    });
    (lerPemOpcional as jest.Mock).mockReset().mockReturnValue(null);
  });

  it("constantes: 30 eventos por ciclo e 3 tentativas", () => {
    expect(MAX_EVENTOS_POR_CICLO).toBe(30);
    expect(MAX_TENTATIVAS_CIENCIA).toBe(3);
  });

  describe("flag", () => {
    for (const valor of [undefined, "", "false", "TRUE", "True", "1", " true"]) {
      it(`NFE_DISTRIBUICAO_ATIVA=${JSON.stringify(valor)}: nada e lido nem enviado`, async () => {
        const { servico, prisma } = montar({ env: { NFE_DISTRIBUICAO_ATIVA: valor }, candidatas: [nota(1)] });
        const r = await servico.registrarCienciasPendentes();
        expect(r).toEqual({ status: "desligada", enviadas: 0, duplicadas: 0, rejeitadas: 0, ignoradas: 0, interrompidoPorRede: false });
        expect(post).not.toHaveBeenCalled();
        expect(prisma.notaEntrada.findMany).not.toHaveBeenCalled();
        expect(prisma.notaEntrada.update).not.toHaveBeenCalled();
        expect(carregarCertNfseNacional).not.toHaveBeenCalled();
      });
    }
  });

  describe("ambiente", () => {
    it("padrao homologacao: URL de homologacao, tpAmb 2 e candidatas so de origem sefaz-hom", async () => {
      const { servico, findMany } = montar({ candidatas: [nota(1)] });
      post.mockResolvedValue(resposta(128, 135));
      await servico.registrarCienciasPendentes();
      expect(post.mock.calls[0][0]).toBe(URL_HOM);
      expect(corpoDoPost()).toContain("<tpAmb>2</tpAmb>");
      expect(corpoDoPost()).not.toContain("<tpAmb>1</tpAmb>");
      expect((findMany.mock.calls[0][0] as any).where.origem).toBe("sefaz-hom");
    });

    for (const valor of ["PRODUCAO", "production", " producao", "producao ", "homologacao", ""]) {
      it(`NFE_DISTRIBUICAO_AMBIENTE=${JSON.stringify(valor)} continua em homologacao`, async () => {
        const { servico, findMany } = montar({ env: { NFE_DISTRIBUICAO_ATIVA: "true", NFE_DISTRIBUICAO_AMBIENTE: valor }, candidatas: [nota(1)] });
        post.mockResolvedValue(resposta(128, 135));
        await servico.registrarCienciasPendentes();
        expect(post.mock.calls[0][0]).toBe(URL_HOM);
        expect(corpoDoPost()).toContain("<tpAmb>2</tpAmb>");
        expect((findMany.mock.calls[0][0] as any).where.origem).toBe("sefaz-hom");
      });
    }

    it("so o texto exato producao usa a URL de producao, tpAmb 1 e origem sefaz", async () => {
      const { servico, findMany } = montar({ env: { NFE_DISTRIBUICAO_ATIVA: "true", NFE_DISTRIBUICAO_AMBIENTE: "producao" }, candidatas: [nota(1)] });
      post.mockResolvedValue(resposta(128, 135));
      await servico.registrarCienciasPendentes();
      expect(post.mock.calls[0][0]).toBe(URL_PROD);
      expect(corpoDoPost()).toContain("<tpAmb>1</tpAmb>");
      expect(corpoDoPost()).not.toContain("<tpAmb>2</tpAmb>");
      expect((findMany.mock.calls[0][0] as any).where.origem).toBe("sefaz");
    });

    it("o ambiente da NFS-e nao participa", async () => {
      const { servico } = montar({ env: { NFE_DISTRIBUICAO_ATIVA: "true", NFSE_NACIONAL_AMBIENTE: "producao" }, candidatas: [nota(1)] });
      post.mockResolvedValue(resposta(128, 135));
      await servico.registrarCienciasPendentes();
      expect(post.mock.calls[0][0]).toBe(URL_HOM);
    });
  });

  describe("candidatas", () => {
    it("consulta so NF-e do ambiente, incompletas, nao canceladas, pendentes ou com erro abaixo do limite", async () => {
      const { servico, findMany } = montar();
      await servico.registrarCienciasPendentes();
      expect(findMany).toHaveBeenCalledTimes(1);
      expect(findMany.mock.calls[0][0]).toEqual({
        where: {
          tipo: "nfe",
          origem: "sefaz-hom",
          xmlCompleto: false,
          canceladaEm: null,
          OR: [{ cienciaStatus: "pendente" }, { cienciaStatus: "erro", cienciaTentativas: { lt: 3 } }],
        },
        orderBy: { dataEmissao: "asc" },
        take: 30,
      });
      expect(post).not.toHaveBeenCalled();
    });

    it("no maximo 30 eventos por execucao, enviados em sequencia", async () => {
      const candidatas = Array.from({ length: 35 }, (_, i) => nota(i + 1));
      const { servico } = montar({ candidatas });
      let emVoo = 0;
      let maxVoo = 0;
      post.mockImplementation(async () => {
        emVoo += 1;
        maxVoo = Math.max(maxVoo, emVoo);
        await Promise.resolve();
        emVoo -= 1;
        return resposta(128, 135);
      });
      const r = await servico.registrarCienciasPendentes();
      expect(post).toHaveBeenCalledTimes(30);
      expect(maxVoo).toBe(1);
      expect(r.enviadas).toBe(30);
    });

    it("nota cuja chave indica a propria empresa como emitente: sem envio, sem_necessidade, ignorada", async () => {
      const propria = { id: 7, chaveAcesso: chaveDe(7, "62391927000157"), cienciaStatus: "pendente", cienciaTentativas: 0 };
      const { servico, update } = montar({ candidatas: [propria, nota(8)] });
      post.mockResolvedValue(resposta(128, 135));
      const r = await servico.registrarCienciasPendentes();
      expect(post).toHaveBeenCalledTimes(1);
      expect(corpoDoPost()).not.toContain(propria.chaveAcesso);
      expect(update.mock.calls[0][0]).toEqual({ where: { chaveAcesso: propria.chaveAcesso }, data: { cienciaStatus: "sem_necessidade" } });
      expect(r).toMatchObject({ ignoradas: 1, enviadas: 1 });
    });

    it("fornecedor com CNPJ alfanumerico recebe a ciencia com a chave exata", async () => {
      const alfa = { id: 9, chaveAcesso: chaveDe(9, "12ABC34501DE35"), cienciaStatus: "pendente", cienciaTentativas: 0 };
      const { servico } = montar({ candidatas: [alfa] });
      post.mockResolvedValue(resposta(128, 135));
      const r = await servico.registrarCienciasPendentes();
      expect(corpoDoPost()).toContain(`<chNFe>${alfa.chaveAcesso}</chNFe>`);
      expect(r).toMatchObject({ enviadas: 1, ignoradas: 0 });
    });

    it("chave malformada nao gera evento: sem_necessidade e ignorada", async () => {
      const { servico, update } = montar({ candidatas: [{ id: 1, chaveAcesso: "123", cienciaStatus: "pendente", cienciaTentativas: 0 }] });
      const r = await servico.registrarCienciasPendentes();
      expect(post).not.toHaveBeenCalled();
      expect((update.mock.calls[0][0] as any).data).toEqual({ cienciaStatus: "sem_necessidade" });
      expect(r.ignoradas).toBe(1);
    });
  });

  describe("envio", () => {
    it("cStat 135 e 136: enviada com a data, tentativas +1 e erro limpo; so evento 210210 assinado sai", async () => {
      const { servico, update } = montar({ candidatas: [nota(1), nota(2, { cienciaStatus: "erro", cienciaTentativas: 2 })] });
      post.mockResolvedValueOnce(resposta(128, 135)).mockResolvedValueOnce(resposta(128, 136));
      const r = await servico.registrarCienciasPendentes();

      expect(r).toEqual({ status: "ok", enviadas: 2, duplicadas: 0, rejeitadas: 0, ignoradas: 0, interrompidoPorRede: false });
      expect(update).toHaveBeenCalledTimes(2);
      for (const [i, n] of [1, 2].entries()) {
        expect(update.mock.calls[i][0]).toEqual({
          where: { chaveAcesso: chaveDe(n) },
          data: { cienciaStatus: "enviada", cienciaEm: new Date(AGORA), cienciaTentativas: { increment: 1 }, cienciaUltimoErro: null },
        });
      }

      for (const [i, n] of [1, 2].entries()) {
        const corpo = corpoDoPost(i);
        expect(corpo.match(/<tpEvento>(\d+)<\/tpEvento>/g)).toEqual(["<tpEvento>210210</tpEvento>"]);
        expect(corpo).toContain(`Id="ID210210${chaveDe(n)}01"`);
        expect(corpo).toContain(`<CNPJ>${ALVO}</CNPJ>`);
        expect(corpo).toContain("<dhEvento>2026-12-03T10:05:09-03:00</dhEvento>");
        const env = /<envEvento[\s\S]*<\/envEvento>/.exec(corpo)![0];
        expect(verificar(env, cert.certPem)).toBe(true);
      }
      const lotes = [0, 1].map((i) => /<idLote>(\d+)<\/idLote>/.exec(corpoDoPost(i))![1]);
      expect(lotes[0]).not.toBe(lotes[1]);
    });

    it("cStat 573 (duplicidade) grava como enviada e conta duplicadas", async () => {
      const { servico, update } = montar({ candidatas: [nota(1)] });
      post.mockResolvedValue(resposta(128, 573, "Duplicidade de evento"));
      const r = await servico.registrarCienciasPendentes();
      expect(r).toMatchObject({ enviadas: 0, duplicadas: 1, rejeitadas: 0 });
      expect((update.mock.calls[0][0] as any).data).toMatchObject({ cienciaStatus: "enviada", cienciaTentativas: { increment: 1 }, cienciaUltimoErro: null });
    });

    it("TLS verificado, timeout de 30 s, limite de resposta e texto como resposta", async () => {
      const { servico } = montar({ candidatas: [nota(1)] });
      post.mockResolvedValue(resposta(128, 135));
      await servico.registrarCienciasPendentes();
      const opcoes = post.mock.calls[0][2];
      expect(opcoes.timeout).toBe(30_000);
      expect(opcoes.responseType).toBe("text");
      expect(opcoes.maxContentLength).toBe(20 * 1024 * 1024);
      expect(opcoes.httpsAgent.options.rejectUnauthorized).toBe(true);
      expect(opcoes.headers["Content-Type"]).toContain("application/soap+xml");
    });

    it("NFE_DISTRIBUICAO_SOAP_VERSAO=1.1 usa SOAP 1.1", async () => {
      const { servico } = montar({ env: { NFE_DISTRIBUICAO_ATIVA: "true", NFE_DISTRIBUICAO_SOAP_VERSAO: "1.1" }, candidatas: [nota(1)] });
      post.mockResolvedValue(resposta(128, 135));
      await servico.registrarCienciasPendentes();
      expect(corpoDoPost()).toContain("http://schemas.xmlsoap.org/soap/envelope/");
      expect(post.mock.calls[0][2].headers.SOAPAction).toBeDefined();
    });
  });

  describe("rejeicao", () => {
    it("retEvento com cStat de erro: tentativa +1, erro com cStat e motivo truncado, segue para a proxima", async () => {
      const motivo = "Rejeicao: " + "x".repeat(400);
      const { servico, update } = montar({ candidatas: [nota(1), nota(2)] });
      post.mockResolvedValueOnce(resposta(128, 489, motivo)).mockResolvedValueOnce(resposta(128, 135));
      const r = await servico.registrarCienciasPendentes();

      expect(post).toHaveBeenCalledTimes(2);
      expect(r).toMatchObject({ status: "ok", enviadas: 1, rejeitadas: 1, interrompidoPorRede: false });
      const dados = (update.mock.calls[0][0] as any).data;
      expect(dados.cienciaStatus).toBe("erro");
      expect(dados.cienciaTentativas).toEqual({ increment: 1 });
      expect(dados.cienciaUltimoErro.startsWith("cStat 489: Rejeicao: ")).toBe(true);
      expect(dados.cienciaUltimoErro.length).toBe(200);
      expect(dados.cienciaEm).toBeUndefined();
    });

    it("lote com cStat diferente de 128 tambem e rejeicao", async () => {
      const { servico, update } = montar({ candidatas: [nota(1)] });
      post.mockResolvedValue(resposta(215, undefined));
      const r = await servico.registrarCienciasPendentes();
      expect(r.rejeitadas).toBe(1);
      const dados = (update.mock.calls[0][0] as any).data;
      expect(dados).toMatchObject({ cienciaStatus: "erro", cienciaTentativas: { increment: 1 } });
      expect(dados.cienciaUltimoErro).toContain("cStat 215");
    });

    it("lote 128 sem retEvento e rejeicao", async () => {
      const { servico, update } = montar({ candidatas: [nota(1)] });
      post.mockResolvedValue(resposta(128, undefined));
      const r = await servico.registrarCienciasPendentes();
      expect(r.rejeitadas).toBe(1);
      expect((update.mock.calls[0][0] as any).data.cienciaStatus).toBe("erro");
    });

    it("a consulta so inclui nota em erro com menos de 3 tentativas (a de 3 deixa de ser candidata)", async () => {
      const { servico, findMany } = montar();
      await servico.registrarCienciasPendentes();
      const or = (findMany.mock.calls[0][0] as any).where.OR;
      expect(or).toContainEqual({ cienciaStatus: "erro", cienciaTentativas: { lt: MAX_TENTATIVAS_CIENCIA } });
    });
  });

  describe("falhas de comunicacao", () => {
    it("erro de rede/TLS: nao conta tentativa, nao altera a nota, interrompe o ciclo e nao vaza a chave", async () => {
      const { servico, update, logger } = montar({ candidatas: [nota(1), nota(2)] });
      post.mockRejectedValue({
        code: "ECONNRESET",
        message: `falhou ${cert.keyPem}`,
        config: { httpsAgent: { options: { key: cert.keyPem, cert: cert.certPem } }, data: cert.keyPem },
      });
      const r = await servico.registrarCienciasPendentes();

      expect(post).toHaveBeenCalledTimes(1);
      expect(update).not.toHaveBeenCalled();
      expect(r).toEqual({ status: "erro", enviadas: 0, duplicadas: 0, rejeitadas: 0, ignoradas: 0, interrompidoPorRede: true });

      const tudo = JSON.stringify([r, textoDosLogs(logger), update.mock.calls]);
      expect(tudo).not.toContain(CORPO_CHAVE_PRIVADA.slice(0, 40));
      expect(tudo).not.toContain("PRIVATE KEY");
      expect(textoDosLogs(logger)).toContain("ECONNRESET");
    });

    it("HTTP diferente de 200 ou resposta ilegivel: sem tentativa contada e ciclo interrompido", async () => {
      for (const resp of [{ status: 500, data: "erro" }, { status: 200, data: "<html>manutencao</html>" }, { status: 200, data: undefined }]) {
        post.mockReset();
        const { servico, update } = montar({ candidatas: [nota(1), nota(2)] });
        post.mockResolvedValue(resp);
        const r = await servico.registrarCienciasPendentes();
        expect(post).toHaveBeenCalledTimes(1);
        expect(update).not.toHaveBeenCalled();
        expect(r).toMatchObject({ status: "erro", interrompidoPorRede: true });
      }
    });

    it("certificado ausente: erro generico, sem consulta ao banco nem POST", async () => {
      (carregarCertNfseNacional as jest.Mock).mockImplementation(() => {
        throw new Error(`falta ${cert.keyPem}`);
      });
      const { servico, findMany, logger } = montar({ candidatas: [nota(1)] });
      const r = await servico.registrarCienciasPendentes();
      expect(r.status).toBe("erro");
      expect(post).not.toHaveBeenCalled();
      expect(findMany).not.toHaveBeenCalled();
      expect(textoDosLogs(logger)).not.toContain("PRIVATE KEY");
    });

    it("CNPJ do prestador invalido: erro, sem POST", async () => {
      (carregarCertNfseNacional as jest.Mock).mockReturnValue({ certPem: cert.certPem, keyPem: cert.keyPem, ambiente: "producao", cnpjPrestador: "123" });
      const { servico } = montar({ candidatas: [nota(1)] });
      const r = await servico.registrarCienciasPendentes();
      expect(r.status).toBe("erro");
      expect(post).not.toHaveBeenCalled();
    });

    it("falha ao gravar depois do envio interrompe o ciclo sem vazar o erro", async () => {
      const { servico, logger } = montar({ candidatas: [nota(1), nota(2)], updateFalha: true });
      post.mockResolvedValue(resposta(128, 135));
      const r = await servico.registrarCienciasPendentes();
      expect(post).toHaveBeenCalledTimes(1);
      expect(r.status).toBe("erro");
      expect(textoDosLogs(logger)).not.toContain("PRIVATE KEY");
      expect(textoDosLogs(logger)).toContain("P2002");
    });
  });

  describe("logs e retorno", () => {
    it("logs so com contagens: sem chave de acesso, CNPJ nem XML", async () => {
      const { servico, logger } = montar({ candidatas: [nota(1)] });
      post.mockResolvedValue(resposta(128, 135));
      await servico.registrarCienciasPendentes();
      const logs = textoDosLogs(logger);
      expect(logs).not.toContain(chaveDe(1));
      expect(logs).not.toContain(ALVO);
      expect(logs).not.toContain("<");
    });
  });
});
