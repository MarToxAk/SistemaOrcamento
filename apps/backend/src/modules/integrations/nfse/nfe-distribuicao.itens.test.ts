/**
 * Fase 61 (plano 61-09): gancho opcional de itens na distribuicao de NF-e (Fase 60).
 * Sem rede, sem certificado real, sem Prisma real: axios falso, PEM de teste, Prisma falso e NfeItensService falso.
 */
import "reflect-metadata";

import axios from "axios";
import * as zlib from "node:zlib";

jest.mock("axios", () => ({ __esModule: true, default: { post: jest.fn() } }));
jest.mock("./nfse-nacional-cert.util", () => ({
  carregarCertNfseNacional: jest.fn(),
  lerPemOpcional: jest.fn(),
}));

import { NfeDistribuicaoService } from "./nfe-distribuicao.service";
import { carregarCertNfseNacional, lerPemOpcional } from "./nfse-nacional-cert.util";

const ALVO = "62391927000157";
const OUTRO = "56096886000173";
const CHAVE = "35260856096886000173550010000005731763559432";
const T0 = Date.parse("2026-12-03T12:00:00.000Z");

const gz = (texto: string) => zlib.gzipSync(texto).toString("base64");

function resNFe(chave = CHAVE) {
  return (
    `<resNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01"><chNFe>${chave}</chNFe>` +
    `<CNPJ>${OUTRO}</CNPJ><xNome>FORNECEDOR TESTE LTDA</xNome><IE>123</IE>` +
    `<dhEmi>2026-08-26T12:08:53-03:00</dhEmi><tpNF>1</tpNF><vNF>1234.56</vNF><digVal>x</digVal>` +
    `<dhRecbto>2026-08-26T12:09:00-03:00</dhRecbto><nProt>135260000000001</nProt><cSitNFe>1</cSitNFe></resNFe>`
  );
}

function procNFe(chave = CHAVE) {
  return (
    `<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe><infNFe Id="NFe${chave}" versao="4.00">` +
    `<ide><nNF>573</nNF><dhEmi>2026-08-26T12:08:53-03:00</dhEmi></ide>` +
    `<emit><CNPJ>${OUTRO}</CNPJ><xNome>FORNECEDOR TESTE LTDA</xNome></emit>` +
    `<dest><CNPJ>${ALVO}</CNPJ><xNome>BOM CUSTO</xNome></dest>` +
    `<total><ICMSTot><vNF>99.90</vNF></ICMSTot></total></infNFe></NFe>` +
    `<protNFe><infProt><chNFe>${chave}</chNFe></infProt></protNFe></nfeProc>`
  );
}

function resEvento(tp: string, chave = CHAVE) {
  return `<resEvento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01"><chNFe>${chave}</chNFe><CNPJ>${OUTRO}</CNPJ><tpEvento>${tp}</tpEvento><nSeqEvento>1</nSeqEvento></resEvento>`;
}

function lote(docs: Array<{ nsu: number; schema: string; xml: string }>) {
  const zips = docs
    .map((d) => `<docZip NSU="${String(d.nsu).padStart(15, "0")}" schema="${d.schema}">${gz(d.xml)}</docZip>`)
    .join("");
  const n = docs.length;
  return (
    `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body>` +
    `<nfeDistDFeInteresseResponse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe"><nfeDistDFeInteresseResult>` +
    `<retDistDFeInt xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01"><tpAmb>1</tpAmb><cStat>138</cStat><xMotivo>ok</xMotivo>` +
    `<ultNSU>${String(n).padStart(15, "0")}</ultNSU><maxNSU>${String(n).padStart(15, "0")}</maxNSU><loteDistDFe>${zips}</loteDistDFe>` +
    `</retDistDFeInt></nfeDistDFeInteresseResult></nfeDistDFeInteresseResponse></soap:Body></soap:Envelope>`
  );
}

type Linha = Record<string, unknown>;

function montar(opts: { producao?: boolean; notas?: Record<string, Linha>; comItens?: boolean; itens?: Partial<{ sincronizarPorChave: jest.Mock }> } = {}) {
  const env: Record<string, string | undefined> = {
    NFE_DISTRIBUICAO_ATIVA: "true",
    NFE_DISTRIBUICAO_AMBIENTE: opts.producao === false ? undefined : "producao",
  };
  const config = { get: jest.fn((k: string) => env[k]) };
  const notas: Record<string, Linha> = { ...(opts.notas ?? {}) };
  const prisma = {
    dfeSincronizacao: { findUnique: jest.fn(async () => null), upsert: jest.fn(async () => ({})) },
    notaEntrada: {
      findUnique: jest.fn(async ({ where }: { where: { chaveAcesso: string } }) => notas[where.chaveAcesso] ?? null),
      create: jest.fn(async ({ data }: { data: Linha }) => {
        notas[String(data.chaveAcesso)] = { id: Object.keys(notas).length + 1, ...data };
        return data;
      }),
      update: jest.fn(async ({ where, data }: { where: { chaveAcesso: string }; data: Linha }) => {
        notas[where.chaveAcesso] = { ...notas[where.chaveAcesso], ...data };
        return notas[where.chaveAcesso];
      }),
    },
  };
  const itens = { sincronizarPorChave: jest.fn(async (_c: string) => ({ criados: 4, descartados: 0, motivo: null })), ...(opts.itens ?? {}) };
  const servico =
    opts.comItens === false
      ? new NfeDistribuicaoService(prisma as never, config as never)
      : new NfeDistribuicaoService(prisma as never, config as never, itens as never);
  const logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
  (servico as any).logger = logger;
  return { servico, itens, prisma, logger, notas };
}

const post = axios.post as unknown as jest.Mock;

beforeEach(() => {
  post.mockReset();
  (carregarCertNfseNacional as jest.Mock).mockReset().mockReturnValue({
    certPem: "CERT-PEM-FAKE",
    keyPem: "KEY-PEM-FAKE",
    ambiente: "producao",
    cnpjPrestador: ALVO,
  });
  (lerPemOpcional as jest.Mock).mockReset().mockReturnValue(null);
  jest.spyOn(Date, "now").mockReturnValue(T0);
});

afterEach(() => {
  jest.restoreAllMocks();
});

const responder = (docs: Array<{ nsu: number; schema: string; xml: string }>) =>
  post.mockResolvedValue({ status: 200, data: lote(docs) });

describe("NfeDistribuicaoService: gancho de itens (Fase 61)", () => {
  it("nota completa nova de producao sincroniza os itens pela chave", async () => {
    responder([{ nsu: 1, schema: "procNFe_v4.00.xsd", xml: procNFe() }]);
    const { servico, itens } = montar();
    const r = await servico.consultar();
    expect(r).toMatchObject({ entradasCriadas: 1, status: "ok" });
    expect(itens.sincronizarPorChave).toHaveBeenCalledTimes(1);
    expect(itens.sincronizarPorChave).toHaveBeenCalledWith(CHAVE);
  });

  it("resumo completado com o XML completo sincroniza os itens", async () => {
    responder([{ nsu: 1, schema: "procNFe_v4.00.xsd", xml: procNFe() }]);
    const { servico, itens } = montar({
      notas: { [CHAVE]: { id: 1, chaveAcesso: CHAVE, xmlCompleto: false, xml: null, cienciaStatus: "pendente", origem: "sefaz" } },
    });
    const r = await servico.consultar();
    expect(r).toMatchObject({ entradasCompletadas: 1, entradasCriadas: 0 });
    expect(itens.sincronizarPorChave).toHaveBeenCalledTimes(1);
    expect(itens.sincronizarPorChave).toHaveBeenCalledWith(CHAVE);
  });

  it("resumo (sem XML completo) nao chama o gancho", async () => {
    responder([{ nsu: 1, schema: "resNFe_v1.01.xsd", xml: resNFe() }]);
    const { servico, itens } = montar();
    const r = await servico.consultar();
    expect(r.entradasCriadas).toBe(1);
    expect(itens.sincronizarPorChave).not.toHaveBeenCalled();
  });

  it("homologacao (origem sefaz-hom) nunca chama o gancho", async () => {
    responder([{ nsu: 1, schema: "procNFe_v4.00.xsd", xml: procNFe() }]);
    const { servico, itens, prisma } = montar({ producao: false });
    const r = await servico.consultar();
    expect(r.ambiente).toBe("homologacao");
    expect(prisma.notaEntrada.create.mock.calls[0][0].data.origem).toBe("sefaz-hom");
    expect(itens.sincronizarPorChave).not.toHaveBeenCalled();
  });

  it("evento de cancelamento nao chama o gancho", async () => {
    responder([{ nsu: 1, schema: "resEvento_v1.01.xsd", xml: resEvento("110111") }]);
    const { servico, itens } = montar({
      notas: { [CHAVE]: { id: 1, chaveAcesso: CHAVE, xmlCompleto: true, xml: "<x/>", origem: "sefaz", canceladaEm: null } },
    });
    const r = await servico.consultar();
    expect(r.eventosCancelamento).toBe(1);
    expect(itens.sincronizarPorChave).not.toHaveBeenCalled();
  });

  it("colaborador que lanca ou rejeita nao muda o resumo e so loga o nome do erro", async () => {
    responder([{ nsu: 1, schema: "procNFe_v4.00.xsd", xml: procNFe() }]);
    const limpo = montar();
    const base = await limpo.servico.consultar();

    post.mockClear();
    responder([{ nsu: 1, schema: "procNFe_v4.00.xsd", xml: procNFe() }]);
    const falha = Object.assign(new Error(`segredo-${CHAVE}`), { name: "ErroDoBanco" });
    const { servico, logger } = montar({ itens: { sincronizarPorChave: jest.fn().mockRejectedValue(falha) } });
    const r = await servico.consultar();
    expect(r).toEqual(base);
    expect(r.status).toBe("ok");
    const logs = JSON.stringify([logger.log.mock.calls, logger.warn.mock.calls, logger.error.mock.calls]);
    expect(logs).toContain("ErroDoBanco");
    expect(logs).not.toContain("segredo-");
    expect(logs).not.toContain(CHAVE);

    post.mockClear();
    responder([{ nsu: 1, schema: "procNFe_v4.00.xsd", xml: procNFe() }]);
    const sync = montar({
      itens: {
        sincronizarPorChave: jest.fn(() => {
          throw new Error("explodiu");
        }),
      },
    });
    await expect(sync.servico.consultar()).resolves.toMatchObject({ status: "ok", entradasCriadas: 1 });
  });

  it("sem o colaborador opcional nada e chamado e nada lanca", async () => {
    responder([{ nsu: 1, schema: "procNFe_v4.00.xsd", xml: procNFe() }]);
    const { servico } = montar({ comItens: false });
    await expect(servico.consultar()).resolves.toMatchObject({ status: "ok", entradasCriadas: 1 });
  });

  it("nota completa ja guardada (sem mudanca) nao chama o gancho de novo", async () => {
    responder([{ nsu: 1, schema: "procNFe_v4.00.xsd", xml: procNFe() }]);
    const { servico, itens } = montar({
      notas: { [CHAVE]: { id: 1, chaveAcesso: CHAVE, xmlCompleto: true, xml: procNFe(), origem: "sefaz" } },
    });
    const r = await servico.consultar();
    expect(r).toMatchObject({ entradasCriadas: 0, entradasCompletadas: 0 });
    expect(itens.sincronizarPorChave).not.toHaveBeenCalled();
  });
});
