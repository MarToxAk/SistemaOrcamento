import fs from "node:fs";
import path from "node:path";

import { FONTE_ADN, NfseAdnImportacaoService } from "./nfse-adn-importacao.service";

jest.mock("nfse-node/cliente", () => ({ criarClienteSefin: jest.fn() }), { virtual: true });

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { criarClienteSefin } = require("nfse-node/cliente") as { criarClienteSefin: jest.Mock };

const XML_239 = fs.readFileSync(path.join(__dirname, "__fixtures__", "nfse-nacional-239.xml"), "utf8");
const CHAVE_239 = "35204001262391927000157000000000023926082610841077";
const ALVO = "62391927000157";

function makeService() {
  const prisma = {
    nfseEmitida: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn(), update: jest.fn() },
    dfeSincronizacao: { findUnique: jest.fn().mockResolvedValue(null), upsert: jest.fn() },
  };
  const service = Object.create(NfseAdnImportacaoService.prototype) as NfseAdnImportacaoService;
  (service as any).logger = { log: jest.fn(), warn: jest.fn() };
  (service as any).config = {
    get: (k: string) =>
      ({
        NFSE_NACIONAL_CERT_PEM: "CERT",
        NFSE_NACIONAL_KEY_PEM: "KEY",
        NFSE_NACIONAL_AMBIENTE: "producao",
        NFSE_NACIONAL_CNPJ_PRESTADOR: ALVO,
      } as Record<string, string>)[k],
  };
  (service as any).prisma = prisma;
  return { service, prisma };
}

function e2220() {
  return Object.assign(new Error("sefin"), { status: 404, erros: [{ codigo: "E2220" }] });
}

describe("NfseAdnImportacaoService.importar - tracer", () => {
  let cliente: { baixarDfe: jest.Mock };

  beforeEach(() => {
    cliente = { baixarDfe: jest.fn() };
    criarClienteSefin.mockReset();
    criarClienteSefin.mockReturnValue(cliente);
  });

  it("um lote com a NFS-e 239 cria UMA linha origem adn e depois grava o cursor", async () => {
    const { service, prisma } = makeService();
    cliente.baixarDfe
      .mockResolvedValueOnce({
        statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
        documentos: [{ nsu: 7, chaveAcesso: CHAVE_239, tipoDocumento: "NFSE", xml: XML_239 }],
      })
      .mockRejectedValueOnce(e2220());

    const resumo = await service.importar();

    expect(cliente.baixarDfe).toHaveBeenNthCalledWith(1, 0, { cnpjConsulta: ALVO });
    expect(prisma.nfseEmitida.create).toHaveBeenCalledTimes(1);
    const data = prisma.nfseEmitida.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      origem: "adn",
      idclienteAthos: 0,
      numeroNfse: "239",
      chaveAcesso: CHAVE_239,
      valorServico: 39,
      tomadorDocumento: "56096886000173",
      tomadorNome: "ENOTEC ENGENHARIA OBRAS E TECNOLOGIA LTDA",
      xmlNacional: XML_239,
    });
    expect(resumo.prestadorCriadas).toBe(1);

    // cursor so depois do create
    const ordemCreate = prisma.nfseEmitida.create.mock.invocationCallOrder[0];
    const ordemCursor = prisma.dfeSincronizacao.upsert.mock.invocationCallOrder[0];
    expect(ordemCursor).toBeGreaterThan(ordemCreate);
    const up = prisma.dfeSincronizacao.upsert.mock.calls[0][0];
    expect(up.where).toEqual({ fonte: FONTE_ADN });
    expect(up.update.ultimoNsu).toBe(BigInt(7));
  });

  it("usa lote.ultimoNsu quando maior que o maior NSU dos documentos", async () => {
    const { service, prisma } = makeService();
    cliente.baixarDfe
      .mockResolvedValueOnce({
        statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
        ultimoNsu: 12,
        documentos: [{ nsu: 7, chaveAcesso: CHAVE_239, tipoDocumento: "NFSE", xml: XML_239 }],
      })
      .mockRejectedValueOnce(e2220());

    await service.importar();

    expect(prisma.dfeSincronizacao.upsert.mock.calls[0][0].update.ultimoNsu).toBe(BigInt(12));
  });

  it("documento NFSE de outro emitente nao cria linha", async () => {
    const { service, prisma } = makeService();
    const xmlOutro = XML_239.replace("<emit><CNPJ>62391927000157</CNPJ>", "<emit><CNPJ>11111111000111</CNPJ>");
    cliente.baixarDfe
      .mockResolvedValueOnce({
        statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
        documentos: [{ nsu: 1, chaveAcesso: "X", tipoDocumento: "NFSE", xml: xmlOutro }],
      })
      .mockRejectedValueOnce(e2220());

    const resumo = await service.importar();

    expect(prisma.nfseEmitida.create).not.toHaveBeenCalled();
    expect(resumo.outrosDocumentos).toBe(1);
  });
});
