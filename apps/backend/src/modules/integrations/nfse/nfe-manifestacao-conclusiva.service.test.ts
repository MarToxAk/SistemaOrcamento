/**
 * Quick 261212-cmy: NfeManifestacaoConclusivaService (210200, 210220, 210240).
 * Nenhum teste faz chamada de rede (nem homologacao nem producao) nem usa certificado real:
 * certificado descartavel gerado em memoria, axios falso, Prisma falso e Date.now fixo.
 */
import "reflect-metadata";

import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from "@nestjs/common";
import axios from "axios";
import { SignedXml } from "xml-crypto";

jest.mock("axios", () => ({ __esModule: true, default: { post: jest.fn() } }));
jest.mock("./nfse-nacional-cert.util", () => ({
  carregarCertNfseNacional: jest.fn(),
  lerPemOpcional: jest.fn(),
}));

import { gerarCertificadoTeste } from "../../propostas/__fixtures__/certificado-teste";
import { NfeManifestacaoConclusivaService } from "./nfe-manifestacao-conclusiva.service";
import { carregarCertNfseNacional, lerPemOpcional } from "./nfse-nacional-cert.util";

const ALVO = "62391927000157";
const CHAVE = "35260856096886000173550010000005731763559432";
const CHAVE_PROPRIA = `352608${ALVO}55001${"0".repeat(9)}1${"0".repeat(8)}2`;
const URL_HOM = "https://hom1.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx";
const URL_PROD = "https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx";
const AGORA = new Date("2026-12-12T15:00:00.000Z").getTime();
const NPROT = "891260000012345";

const cert = gerarCertificadoTeste({ autoassinado: true });
const CORPO_PEM = cert.keyPem.replace(/-----[A-Z ]+-----|\s/g, "");
const post = axios.post as unknown as jest.Mock;

function soapRet(cStatLote: number, evs: Array<{ cStat: number; xMotivo: string; nProt?: string }>) {
  const retEventos = evs
    .map(
      (e) =>
        `<retEvento versao="1.00"><infEvento><tpAmb>2</tpAmb><cStat>${e.cStat}</cStat><xMotivo>${e.xMotivo}</xMotivo>` +
        `<chNFe>${CHAVE}</chNFe>${e.nProt ? `<nProt>${e.nProt}</nProt>` : ""}</infEvento></retEvento>`,
    )
    .join("");
  return (
    `<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><nfeResultMsg>` +
    `<retEnvEvento versao="1.00"><idLote>1</idLote><cStat>${cStatLote}</cStat><xMotivo>Lote processado</xMotivo>${retEventos}</retEnvEvento>` +
    `</nfeResultMsg></soap:Body></soap:Envelope>`
  );
}

function ok(cStat = 135) {
  return { status: 200, data: soapRet(128, [{ cStat, xMotivo: "Evento registrado", nProt: NPROT }]) };
}

function linha(extra: Record<string, unknown> = {}) {
  return {
    id: 7,
    tipo: "nfe",
    origem: "sefaz-hom",
    chaveAcesso: CHAVE,
    canceladaEm: null,
    manifestacaoStatus: null,
    atualizadoEm: new Date(AGORA - 3_600_000),
    ...extra,
  };
}

function montar(
  opcoes: {
    env?: Record<string, string | undefined>;
    nota?: Record<string, unknown> | null;
    claims?: number[];
    finalFalha?: boolean;
  } = {},
) {
  const env = opcoes.env ?? { NFE_DISTRIBUICAO_ATIVA: "true" };
  const config = { get: jest.fn((chave: string) => env[chave]) };
  const claims = [...(opcoes.claims ?? [1])];
  const findFirst = jest.fn(async (_args: unknown) => (opcoes.nota === null ? null : (opcoes.nota ?? linha())));
  const updateMany = jest.fn(async (args: any) => {
    if (args.where.OR) return { count: claims.length > 0 ? claims.shift()! : 1 };
    if (opcoes.finalFalha && args.data.manifestacaoStatus === "registrada") {
      throw Object.assign(new Error(cert.keyPem), { code: "P2002" });
    }
    return { count: 1 };
  });
  const prisma = { notaEntrada: { findFirst, updateMany } };
  const servico = new NfeManifestacaoConclusivaService(prisma as never, config as never);
  const logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
  (servico as any).logger = logger;
  return { servico, findFirst, updateMany, logger };
}

const claimDe = (u: jest.Mock) => u.mock.calls.map((c) => c[0]).find((a: any) => a.where.OR);
const finalDe = (u: jest.Mock) => u.mock.calls.map((c) => c[0]).find((a: any) => a.data.manifestacaoStatus === "registrada");
const erroDe = (u: jest.Mock) => u.mock.calls.map((c) => c[0]).find((a: any) => a.data.manifestacaoStatus === "erro");
const corpoDoPost = (i = 0) => post.mock.calls[i][1] as string;

function textoDosLogs(logger: { log: jest.Mock; warn: jest.Mock; error: jest.Mock }): string {
  return JSON.stringify([...logger.log.mock.calls, ...logger.warn.mock.calls, ...logger.error.mock.calls]);
}

function verificar(xmlSoap: string): boolean {
  const m = /<Signature[\s\S]*<\/Signature>/.exec(xmlSoap);
  if (!m) return false;
  const doc = /<envEvento[\s\S]*<\/envEvento>/.exec(xmlSoap)![0];
  const v = new SignedXml({ publicCert: cert.certPem });
  v.loadSignature(m[0]);
  try {
    return v.checkSignature(doc);
  } catch {
    return false;
  }
}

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

describe("disponibilidade", () => {
  for (const valor of [undefined, "", "false", "TRUE", "1", " true"]) {
    it(`NFE_DISTRIBUICAO_ATIVA=${JSON.stringify(valor)}: indisponivel, sem ler certificado`, () => {
      const { servico } = montar({ env: { NFE_DISTRIBUICAO_ATIVA: valor } });
      const d = servico.disponibilidade();
      expect(d.disponivel).toBe(false);
      expect(d.motivo).toBe("A manifestação do destinatário está desligada nesta loja.");
      expect(carregarCertNfseNacional).not.toHaveBeenCalled();
    });
  }

  it("flag ligada sem certificado, com CNPJ ruim ou com loader que lanca PEM: indisponivel e motivo generico", () => {
    const { servico } = montar();
    (carregarCertNfseNacional as jest.Mock).mockReturnValueOnce(null);
    expect(servico.disponibilidade().disponivel).toBe(false);
    (carregarCertNfseNacional as jest.Mock).mockReturnValueOnce({ certPem: cert.certPem, keyPem: cert.keyPem, cnpjPrestador: "123" });
    expect(servico.disponibilidade()).toMatchObject({ disponivel: false, motivo: "Esta loja não tem o certificado digital A1 configurado." });
    (carregarCertNfseNacional as jest.Mock).mockImplementationOnce(() => {
      throw new Error(cert.keyPem);
    });
    const d = servico.disponibilidade();
    expect(d.disponivel).toBe(false);
    expect(JSON.stringify(d)).not.toContain("PRIVATE KEY");
    expect(JSON.stringify(d)).not.toContain(CORPO_PEM.slice(0, 30));
  });

  it("flag ligada com certificado: homologacao por padrao; so o texto exato producao vira producao", () => {
    expect(montar().servico.disponibilidade()).toMatchObject({
      disponivel: true,
      ambiente: "homologacao",
      origemAmbiente: "sefaz-hom",
    });
    const prod = montar({ env: { NFE_DISTRIBUICAO_ATIVA: "true", NFE_DISTRIBUICAO_AMBIENTE: "producao" } }).servico.disponibilidade();
    expect(prod).toMatchObject({ disponivel: true, ambiente: "producao", origemAmbiente: "sefaz" });
    for (const v of ["PRODUCAO", " producao", "production"]) {
      expect(montar({ env: { NFE_DISTRIBUICAO_ATIVA: "true", NFE_DISTRIBUICAO_AMBIENTE: v } }).servico.disponibilidade().ambiente).toBe(
        "homologacao",
      );
    }
  });
});

describe("manifestar: validacoes antes de qualquer chamada", () => {
  it("loja indisponivel: 503 antes de prisma e axios", async () => {
    const { servico, findFirst, updateMany } = montar({ env: { NFE_DISTRIBUICAO_ATIVA: "false" } });
    await expect(servico.manifestar(7, "confirmacao")).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(findFirst).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it("nao_realizada sem justificativa ou com 14 caracteres: 400 antes de prisma", async () => {
    const { servico, findFirst, updateMany } = montar();
    await expect(servico.manifestar(7, "nao_realizada")).rejects.toBeInstanceOf(BadRequestException);
    await expect(servico.manifestar(7, "nao_realizada", "a".repeat(14))).rejects.toBeInstanceOf(BadRequestException);
    await expect(servico.manifestar(7, "nao_realizada", "a".repeat(256))).rejects.toBeInstanceOf(BadRequestException);
    expect(findFirst).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it("confirmacao ou desconhecimento com justificativa: 400; tipo desconhecido: 400", async () => {
    const { servico, findFirst } = montar();
    await expect(servico.manifestar(7, "confirmacao", "Mercadoria não recebida")).rejects.toBeInstanceOf(BadRequestException);
    await expect(servico.manifestar(7, "desconhecimento", "Mercadoria não recebida")).rejects.toBeInstanceOf(BadRequestException);
    await expect(servico.manifestar(7, "ciencia" as never)).rejects.toBeInstanceOf(BadRequestException);
    expect(findFirst).not.toHaveBeenCalled();
  });
});

describe("manifestar: caminho feliz", () => {
  for (const [tipo, cod] of [
    ["confirmacao", "210200"],
    ["desconhecimento", "210220"],
  ] as const) {
    it(`${tipo} em homologacao (${cod})`, async () => {
      const { servico, updateMany, logger } = montar();
      post.mockResolvedValue(ok());
      const r = await servico.manifestar(7, tipo);
      expect(r).toEqual({ ok: true, tipo, duplicada: false });

      const claim = claimDe(updateMany as unknown as jest.Mock);
      expect(claim.where).toEqual({
        id: 7,
        tipo: "nfe",
        origem: "sefaz-hom",
        canceladaEm: null,
        OR: [
          { manifestacaoStatus: null },
          { manifestacaoStatus: "erro" },
          { manifestacaoStatus: "enviando", atualizadoEm: { lt: new Date(AGORA - 300_000) } },
        ],
      });
      expect(claim.data).toEqual({
        manifestacaoStatus: "enviando",
        manifestacaoTipo: tipo,
        manifestacaoJustificativa: null,
        manifestacaoUltimoErro: null,
      });

      expect(post).toHaveBeenCalledTimes(1);
      expect(post.mock.calls[0][0]).toBe(URL_HOM);
      expect(corpoDoPost()).toContain("<tpAmb>2</tpAmb>");
      expect(corpoDoPost().match(/<tpEvento>(\d+)<\/tpEvento>/g)).toEqual([`<tpEvento>${cod}</tpEvento>`]);
      expect(verificar(corpoDoPost())).toBe(true);
      const opcoes = post.mock.calls[0][2];
      expect(opcoes.httpsAgent.options.rejectUnauthorized).toBe(true);
      expect(opcoes).toMatchObject({ timeout: 30000, responseType: "text", maxContentLength: 20 * 1024 * 1024 });

      const fim = finalDe(updateMany as unknown as jest.Mock);
      expect(fim.where).toEqual({ id: 7 });
      expect(fim.data).toMatchObject({
        manifestacaoStatus: "registrada",
        manifestacaoTipo: tipo,
        manifestacaoProtocolo: NPROT,
        manifestacaoUltimoErro: null,
      });
      expect(fim.data.manifestacaoEm).toEqual(new Date(AGORA));
      expect(textoDosLogs(logger)).toContain(cod);
    });
  }

  it("producao: URL de producao, tpAmb 1 e origem sefaz", async () => {
    const { servico, updateMany } = montar({
      env: { NFE_DISTRIBUICAO_ATIVA: "true", NFE_DISTRIBUICAO_AMBIENTE: "producao" },
      nota: linha({ origem: "sefaz" }),
    });
    post.mockResolvedValue(ok());
    await servico.manifestar(7, "confirmacao");
    expect(post.mock.calls[0][0]).toBe(URL_PROD);
    expect(corpoDoPost()).toContain("<tpAmb>1</tpAmb>");
    expect(claimDe(updateMany as unknown as jest.Mock).where.origem).toBe("sefaz");
  });

  it("cStat 136 e aceito", async () => {
    const { servico } = montar();
    post.mockResolvedValue(ok(136));
    await expect(servico.manifestar(7, "confirmacao")).resolves.toEqual({ ok: true, tipo: "confirmacao", duplicada: false });
  });

  it("cStat 573 e aceito como duplicada e fica registrada", async () => {
    const { servico, updateMany } = montar();
    post.mockResolvedValue({ status: 200, data: soapRet(128, [{ cStat: 573, xMotivo: "Duplicidade de evento" }]) });
    await expect(servico.manifestar(7, "desconhecimento")).resolves.toEqual({ ok: true, tipo: "desconhecimento", duplicada: true });
    const fim = finalDe(updateMany as unknown as jest.Mock);
    expect(fim.data.manifestacaoStatus).toBe("registrada");
    expect(fim.data.manifestacaoProtocolo).toBeNull();
  });

  it("nao_realizada envia xJust normalizado e grava a justificativa normalizada", async () => {
    const { servico, updateMany, logger } = montar();
    post.mockResolvedValue(ok());
    await servico.manifestar(7, "nao_realizada", "  Mercadoria não recebida & devolvida  ");
    expect(corpoDoPost()).toContain("<tpEvento>210240</tpEvento>");
    expect(corpoDoPost()).toContain("<xJust>Mercadoria nao recebida &amp; devolvida</xJust>");
    const fim = finalDe(updateMany as unknown as jest.Mock);
    expect(fim.data.manifestacaoJustificativa).toBe("Mercadoria nao recebida & devolvida");
    expect(claimDe(updateMany as unknown as jest.Mock).data.manifestacaoJustificativa).toBeNull();
    expect(textoDosLogs(logger)).not.toContain("Mercadoria");
    expect(textoDosLogs(logger)).not.toContain("devolvida");
  });
});

describe("manifestar: rejeicao da SEFAZ", () => {
  it("retEvento 489 com motivo longo e PEM: 422, status erro truncado em 200, nova tentativa possivel", async () => {
    const motivo = `${"Rejeicao motivo ".repeat(20)}-----BEGIN PRIVATE KEY----- ${CORPO_PEM}`;
    const { servico, updateMany, logger } = montar();
    post.mockResolvedValue({ status: 200, data: soapRet(128, [{ cStat: 489, xMotivo: motivo }]) });
    const erro = await servico.manifestar(7, "confirmacao").catch((e) => e);
    expect(erro).toBeInstanceOf(UnprocessableEntityException);
    expect(erro.message).toContain("cStat 489");
    expect(erro.message).toContain("Rejeicao motivo");
    expect(erro.message).not.toContain("PRIVATE KEY");
    expect(erro.message).not.toContain(CORPO_PEM.slice(0, 30));
    const marca = erroDe(updateMany as unknown as jest.Mock);
    expect(marca.where).toEqual({ id: 7, manifestacaoStatus: "enviando" });
    expect(marca.data.manifestacaoUltimoErro.length).toBe(200);
    expect(marca.data.manifestacaoUltimoErro.startsWith("cStat 489: ")).toBe(true);
    expect(finalDe(updateMany as unknown as jest.Mock)).toBeUndefined();
    // status erro esta no OR da reserva
    expect(claimDe(updateMany as unknown as jest.Mock).where.OR).toContainEqual({ manifestacaoStatus: "erro" });
    expect(textoDosLogs(logger)).not.toContain("Rejeicao motivo");
  });

  it("lote diferente de 128: 422 com o cStat do lote", async () => {
    const { servico, updateMany } = montar();
    post.mockResolvedValue({ status: 200, data: soapRet(215, []) });
    const erro = await servico.manifestar(7, "confirmacao").catch((e) => e);
    expect(erro).toBeInstanceOf(UnprocessableEntityException);
    expect(erro.message).toContain("cStat 215");
    expect(erroDe(updateMany as unknown as jest.Mock).data.manifestacaoStatus).toBe("erro");
  });

  it("lote 128 sem retEvento: 422", async () => {
    const { servico } = montar();
    post.mockResolvedValue({ status: 200, data: soapRet(128, []) });
    await expect(servico.manifestar(7, "confirmacao")).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
});

describe("manifestar: falha de comunicacao", () => {
  const casos: Array<[string, () => void]> = [
    [
      "axios rejeita com PEM no erro",
      () =>
        post.mockRejectedValue(
          Object.assign(new Error(`socket ${cert.keyPem}`), { code: "ECONNRESET", config: { httpsAgent: { key: cert.keyPem } } }),
        ),
    ],
    ["HTTP diferente de 200", () => post.mockResolvedValue({ status: 500, data: "erro" })],
    ["200 com corpo ilegivel", () => post.mockResolvedValue({ status: 200, data: "lixo <<<" })],
  ];
  for (const [nome, preparar] of casos) {
    it(`${nome}: 502 generico e reserva liberada`, async () => {
      const { servico, updateMany, logger } = montar();
      preparar();
      const erro = await servico.manifestar(7, "confirmacao").catch((e) => e);
      expect(erro).toBeInstanceOf(BadGatewayException);
      expect(erro.message).toBe("Falha de comunicação com a SEFAZ. Confira antes de tentar de novo.");
      const marca = erroDe(updateMany as unknown as jest.Mock);
      expect(marca.where).toEqual({ id: 7, manifestacaoStatus: "enviando" });
      expect(marca.data.manifestacaoUltimoErro).toBe("Falha de comunicação com a SEFAZ. Confira antes de tentar de novo.");
      const tudo = JSON.stringify([textoDosLogs(logger), erro.message, marca.data]);
      expect(tudo).not.toContain("PRIVATE KEY");
      expect(tudo).not.toContain(CORPO_PEM.slice(0, 30));
    });
  }

  it("so o err.code (e nunca o objeto) vai para o log", async () => {
    const { servico, logger } = montar();
    post.mockRejectedValue(Object.assign(new Error("x"), { code: "ECONNRESET" }));
    await servico.manifestar(7, "confirmacao").catch(() => undefined);
    expect(textoDosLogs(logger)).toContain("ECONNRESET");
  });
});

describe("manifestar: notas nao elegiveis", () => {
  it("nota inexistente: 404", async () => {
    const { servico, updateMany } = montar({ nota: null });
    await expect(servico.manifestar(7, "confirmacao")).rejects.toBeInstanceOf(NotFoundException);
    expect(updateMany).not.toHaveBeenCalled();
  });

  const bloqueios: Array<[string, Record<string, unknown>]> = [
    ["NFS-e", { tipo: "nfse" }],
    ["cancelada", { canceladaEm: new Date(AGORA - 1000) }],
    ["origem de outro ambiente", { origem: "sefaz" }],
    ["chave invalida", { chaveAcesso: "123" }],
    ["chave da propria empresa", { chaveAcesso: CHAVE_PROPRIA }],
  ];
  for (const [nome, extra] of bloqueios) {
    it(`${nome}: 422 sem reserva e sem envio`, async () => {
      const { servico, updateMany } = montar({ nota: linha(extra) });
      await expect(servico.manifestar(7, "confirmacao")).rejects.toBeInstanceOf(UnprocessableEntityException);
      expect(updateMany).not.toHaveBeenCalled();
      expect(post).not.toHaveBeenCalled();
    });
  }

  it("registrada e enviando recente: 409; enviando vencido segue", async () => {
    for (const extra of [
      { manifestacaoStatus: "registrada" },
      { manifestacaoStatus: "enviando", atualizadoEm: new Date(AGORA - 60_000) },
    ]) {
      const { servico, updateMany } = montar({ nota: linha(extra) });
      await expect(servico.manifestar(7, "confirmacao")).rejects.toBeInstanceOf(ConflictException);
      expect(updateMany).not.toHaveBeenCalled();
    }
    const { servico } = montar({ nota: linha({ manifestacaoStatus: "enviando", atualizadoEm: new Date(AGORA - 6 * 60_000) }) });
    post.mockResolvedValue(ok());
    await expect(servico.manifestar(7, "confirmacao")).resolves.toMatchObject({ ok: true });
  });
});

describe("manifestar: concorrencia", () => {
  it("reserva com count 0: 409 sem envio", async () => {
    const { servico } = montar({ claims: [0] });
    await expect(servico.manifestar(7, "confirmacao")).rejects.toBeInstanceOf(ConflictException);
    expect(post).not.toHaveBeenCalled();
  });

  it("duas chamadas simultaneas fazem um unico envio", async () => {
    const { servico } = montar({ claims: [1, 0] });
    post.mockResolvedValue(ok());
    const r = await Promise.allSettled([servico.manifestar(7, "confirmacao"), servico.manifestar(7, "confirmacao")]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(r.filter((x) => x.status === "rejected")).toHaveLength(1);
    expect(post).toHaveBeenCalledTimes(1);
  });
});

describe("manifestar: gravacao final falha apos aceite", () => {
  it("500 generico e log so com o codigo Prisma", async () => {
    const { servico, logger } = montar({ finalFalha: true });
    post.mockResolvedValue(ok());
    const erro = await servico.manifestar(7, "confirmacao").catch((e) => e);
    expect(erro).toBeInstanceOf(InternalServerErrorException);
    expect(erro.message).toContain("aceito pela SEFAZ");
    expect(erro.message).not.toContain("PRIVATE KEY");
    const logs = textoDosLogs(logger);
    expect(logs).toContain("P2002");
    expect(logs).not.toContain("PRIVATE KEY");
    expect(logs).not.toContain(CORPO_PEM.slice(0, 30));
  });
});

describe("higiene de logs", () => {
  it("nenhum log traz chave, CNPJ, justificativa, markup, PEM", async () => {
    const { servico, logger } = montar();
    post.mockResolvedValue({ status: 200, data: soapRet(128, [{ cStat: 489, xMotivo: "motivo <x> secreto" }]) });
    await servico.manifestar(7, "nao_realizada", "Mercadoria não recebida de jeito nenhum").catch(() => undefined);
    post.mockResolvedValue(ok());
    await servico.manifestar(7, "nao_realizada", "Mercadoria não recebida de jeito nenhum").catch(() => undefined);
    const logs = textoDosLogs(logger);
    expect(logs).toContain("210240");
    for (const proibido of [CHAVE, ALVO, "Mercadoria", "&lt;", "<", "PRIVATE KEY", CORPO_PEM.slice(0, 30), "secreto"]) {
      expect(logs).not.toContain(proibido);
    }
  });
});
