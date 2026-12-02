import "reflect-metadata";

import {
  BadGatewayException,
  BadRequestException,
  NotFoundException,
  RequestMethod,
  ValidationPipe,
} from "@nestjs/common";
import type { ArgumentMetadata } from "@nestjs/common";

import { IS_PUBLIC_KEY } from "../security/security.constants";
import { CobrancaNotasController } from "./cobranca-notas.controller";
import { CobrancaNotasService } from "./cobranca-notas.service";
import { BaixarNotasZipDto } from "./dto/baixar-notas-zip.dto";
import * as zipStore from "./zip-store.util";

// Colaboradores falsos: nenhuma rede, nenhum Prisma, nenhum Athos, nenhum renderizador (Fase 59, D-07/D-16).
function montar() {
  const prisma = {};
  const cobrancaService = { baixarDanfsePdf: jest.fn() };
  const athos = { buscarNfesParaDownload: jest.fn().mockResolvedValue([]), buscarNotasFiscaisXmlPorTitulos: jest.fn() };
  const danfe = { gerarDanfe: jest.fn() };
  const service = new CobrancaNotasService(prisma as any, cobrancaService as any, athos as any, danfe as any);
  const logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
  (service as any).logger = logger;
  return { service, athos, danfe, logger };
}

function nota(idnota: number, extra: Record<string, unknown> = {}) {
  return {
    idnota,
    numero: "45533",
    chave: "35260000000000000000550010000455331000000000",
    xml: "<nfeProc/>",
    cancelada: false,
    ...extra,
  };
}

describe("CobrancaNotasService.baixarNfeDanfe / baixarNfeXml (D1-D3, X1)", () => {
  it("D1. gera o DANFE do XML salvo e nomeia NF-e-<numero>.pdf; sem numero usa o idnota", async () => {
    const { service, athos, danfe } = montar();
    athos.buscarNfesParaDownload.mockResolvedValue([nota(701)]);
    danfe.gerarDanfe.mockResolvedValue(Buffer.from("%PDF-1"));

    const r = await service.baixarNfeDanfe(701);

    expect(athos.buscarNfesParaDownload).toHaveBeenCalledWith([701]);
    expect(danfe.gerarDanfe).toHaveBeenCalledWith({ xml: "<nfeProc/>", cancelada: false });
    expect(r.nomeArquivo).toBe("NF-e-45533.pdf");
    expect(r.pdf.toString()).toBe("%PDF-1");

    athos.buscarNfesParaDownload.mockResolvedValue([nota(702, { numero: null })]);
    const r2 = await service.baixarNfeDanfe(702);
    expect(r2.nomeArquivo).toBe("NF-e-702.pdf");
  });

  it("D2. nota cancelada chama o DANFE com cancelada true", async () => {
    const { service, athos, danfe } = montar();
    athos.buscarNfesParaDownload.mockResolvedValue([nota(701, { cancelada: true })]);
    danfe.gerarDanfe.mockResolvedValue(Buffer.from("%PDF-1"));

    await service.baixarNfeDanfe(701);

    expect(danfe.gerarDanfe).toHaveBeenCalledWith({ xml: "<nfeProc/>", cancelada: true });
  });

  it("D3. ausente, sem XML, id invalido e falha do renderizador", async () => {
    const { service, athos, danfe, logger } = montar();

    athos.buscarNfesParaDownload.mockResolvedValue([]);
    await expect(service.baixarNfeDanfe(701)).rejects.toThrow(new NotFoundException("NF-e 701 não encontrada."));

    athos.buscarNfesParaDownload.mockResolvedValue([nota(701, { xml: null })]);
    await expect(service.baixarNfeDanfe(701)).rejects.toThrow(/XML indisponível/);
    athos.buscarNfesParaDownload.mockResolvedValue([nota(701, { xml: "   " })]);
    await expect(service.baixarNfeDanfe(701)).rejects.toBeInstanceOf(NotFoundException);

    athos.buscarNfesParaDownload.mockClear();
    for (const invalido of [0, -5, 2147483648, 1.5]) {
      await expect(service.baixarNfeDanfe(invalido)).rejects.toBeInstanceOf(NotFoundException);
    }
    expect(athos.buscarNfesParaDownload).not.toHaveBeenCalled();

    athos.buscarNfesParaDownload.mockResolvedValue([nota(701, { xml: "<segredo-xml/>" })]);
    danfe.gerarDanfe.mockRejectedValue(new Error("render quebrou"));
    await expect(service.baixarNfeDanfe(701)).rejects.toBeInstanceOf(BadGatewayException);
    expect(logger.warn).toHaveBeenCalled();
    for (const chamada of logger.warn.mock.calls) {
      expect(String(chamada[0])).not.toContain("segredo-xml");
      expect(String(chamada[0])).not.toContain("35260000000000000000550010000455331000000000");
    }
  });

  it("X1. XML entregue byte a byte como salvo, com nome NF-e-<numero>.xml; mesmos 404", async () => {
    const { service, athos } = montar();
    const texto = '<?xml version="1.0" encoding="UTF-8"?>\n<nfeProc><x>ação  </x></nfeProc>\n';
    athos.buscarNfesParaDownload.mockResolvedValue([nota(701, { xml: texto })]);

    const r = await service.baixarNfeXml(701);

    expect(r.nomeArquivo).toBe("NF-e-45533.xml");
    expect(r.xml.equals(Buffer.from(texto, "utf8"))).toBe(true);
    expect(r.xml.length).toBe(Buffer.byteLength(texto, "utf8"));

    athos.buscarNfesParaDownload.mockResolvedValue([nota(701, { xml: "" })]);
    await expect(service.baixarNfeXml(701)).rejects.toThrow(/XML indisponível/);
    athos.buscarNfesParaDownload.mockResolvedValue([]);
    await expect(service.baixarNfeXml(701)).rejects.toThrow(new NotFoundException("NF-e 701 não encontrada."));
    await expect(service.baixarNfeXml(0)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe("CobrancaNotasService.gerarZipNotas por idnota (Z-I1..Z-I3)", () => {
  let spy: jest.SpyInstance;

  beforeEach(() => {
    spy = jest.spyOn(zipStore, "criarZipStore");
  });
  afterEach(() => {
    spy.mockRestore();
  });

  const nomes = () =>
    (spy.mock.calls[spy.mock.calls.length - 1][0] as Array<{ nome: string }>).map((e) => e.nome);
  const conteudo = (nome: string) =>
    (spy.mock.calls[spy.mock.calls.length - 1][0] as Array<{ nome: string; conteudo: Buffer }>)
      .find((e) => e.nome === nome)!
      .conteudo.toString("utf8");

  it("Z-I1. uma nota por idnota: PDF e XML, sem LEIA-ME, nome NF-e-45533.zip; leitura unica e deduplicada", async () => {
    const { service, athos, danfe } = montar();
    athos.buscarNfesParaDownload.mockResolvedValue([nota(701)]);
    danfe.gerarDanfe.mockResolvedValue(Buffer.from("%PDF-1"));

    const r = await service.gerarZipNotas({ nfe: [{ idnota: 701 }] } as BaixarNotasZipDto);

    expect(nomes()).toEqual(["NF-e-45533.pdf", "NF-e-45533.xml"]);
    expect(r.nomeArquivo).toBe("NF-e-45533.zip");

    athos.buscarNfesParaDownload.mockClear();
    athos.buscarNfesParaDownload.mockResolvedValue([nota(701), nota(702, { numero: "45534" })]);
    await service.gerarZipNotas({ nfe: [{ idnota: 701 }, { idnota: 702 }, { idnota: 701 }] } as BaixarNotasZipDto);
    expect(athos.buscarNfesParaDownload).toHaveBeenCalledTimes(1);
    expect(athos.buscarNfesParaDownload).toHaveBeenCalledWith([701, 702]);
    expect(nomes()).toEqual(["NF-e-45533.pdf", "NF-e-45533.xml", "NF-e-45534.pdf", "NF-e-45534.xml"]);
  });

  it("Z-I2. desconhecida, sem XML e PDF com falha vao para o LEIA-ME; falha do leitor nao lanca se ha arquivos", async () => {
    const { service, athos, danfe } = montar();
    athos.buscarNfesParaDownload.mockResolvedValue([
      nota(701),
      nota(702, { numero: "45534", xml: null }),
      nota(703, { numero: "45535" }),
    ]);
    danfe.gerarDanfe
      .mockResolvedValueOnce(Buffer.from("%PDF-1"))
      .mockRejectedValueOnce(new Error("render quebrou"));

    await service.gerarZipNotas({ nfe: [{ idnota: 701 }, { idnota: 702 }, { idnota: 703 }, { idnota: 999 }] } as BaixarNotasZipDto);

    expect(nomes()).toEqual(["NF-e-45533.pdf", "NF-e-45533.xml", "NF-e-45535.xml", "LEIA-ME.txt"]);
    const leia = conteudo("LEIA-ME.txt");
    expect(leia).toContain("45534");
    expect(leia).toContain("45535");
    expect(leia).toContain("999");

    // Leitor rejeita: uma pendencia por idnota pedido; legado ainda gera arquivo, entao nao lanca.
    spy.mockClear();
    athos.buscarNfesParaDownload.mockRejectedValue(new Error("athos fora"));
    const cobranca = (service as any).cobrancaService;
    cobranca.baixarDanfsePdf.mockResolvedValue({
      pdfBuffer: Buffer.from("%PDF-nfse"),
      nomeArquivo: "NFSe-239.pdf",
      xml: "<NFSe/>",
      xmlNomeArquivo: "NFSe-239.xml",
    });
    await service.gerarZipNotas({ nfseIds: [239], nfe: [{ idnota: 701 }, { idnota: 702 }] } as BaixarNotasZipDto);
    const leia2 = conteudo("LEIA-ME.txt");
    expect(leia2).toContain("701");
    expect(leia2).toContain("702");
    expect(nomes()).toContain("NFSe-239.pdf");

    // Sem nenhum arquivo: NotFoundException.
    await expect(service.gerarZipNotas({ nfe: [{ idnota: 701 }] } as BaixarNotasZipDto)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it("Z-I3. legado continua; idnota soma com nfseIds e legado no limite de 50 (51 -> 400 citando 50)", async () => {
    const { service, athos } = montar();
    const nfe = [
      ...Array.from({ length: 20 }, (_, i) => ({ idnota: i + 1 })),
      ...Array.from({ length: 20 }, (_, i) => ({ cobrancaBoletoId: 7, numero: String(100 + i) })),
    ];
    const nfseIds = Array.from({ length: 11 }, (_, i) => i + 1);
    await expect(service.gerarZipNotas({ nfseIds, nfe } as BaixarNotasZipDto)).rejects.toThrow(/50/);
    await expect(service.gerarZipNotas({ nfseIds, nfe } as BaixarNotasZipDto)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(athos.buscarNfesParaDownload).not.toHaveBeenCalled();

    // Duplicadas contam uma vez: 50 idnotas iguais + 1 legado = 2 notas.
    const prisma = (service as any).prisma;
    prisma.cobrancaBoleto = { findUnique: jest.fn().mockResolvedValue(null) };
    athos.buscarNfesParaDownload.mockResolvedValue([nota(701)]);
    (service as any).danfePdfService.gerarDanfe.mockResolvedValue(Buffer.from("%PDF-1"));
    await expect(
      service.gerarZipNotas({
        nfe: [...Array.from({ length: 50 }, () => ({ idnota: 701 })), { cobrancaBoletoId: 9, numero: "1" }],
      } as BaixarNotasZipDto),
    ).resolves.toBeDefined();
    expect(nomes()).toContain("NF-e-45533.pdf");
  });
});

describe("NotaNfeZipDto com idnota (DTO)", () => {
  const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
  const meta: ArgumentMetadata = { type: "body", metatype: BaixarNotasZipDto, data: "" };

  it("aceita idnota e o par legado", async () => {
    const a = (await pipe.transform({ nfe: [{ idnota: 701 }] }, meta)) as BaixarNotasZipDto;
    expect(a.nfe?.[0].idnota).toBe(701);
    await expect(
      pipe.transform({ nfe: [{ cobrancaBoletoId: 45, numero: "4521" }] }, meta),
    ).resolves.toBeDefined();
  });

  it("rejeita idnota 0, textual, objeto vazio e legado invalido", async () => {
    await expect(pipe.transform({ nfe: [{ idnota: 0 }] }, meta)).rejects.toBeDefined();
    await expect(pipe.transform({ nfe: [{ idnota: "7" }] }, meta)).rejects.toBeDefined();
    await expect(pipe.transform({ nfe: [{}] }, meta)).rejects.toBeDefined();
    await expect(pipe.transform({ nfe: [{ cobrancaBoletoId: 0, numero: "1" }] }, meta)).rejects.toBeDefined();
    await expect(pipe.transform({ nfe: [{ idnota: 2147483648 }] }, meta)).rejects.toBeDefined();
  });
});

describe("CobrancaNotasController - rotas nfe/:idnota (C-1)", () => {
  const proto = CobrancaNotasController.prototype;

  it("C-1. GET nfe/:idnota/danfe e nfe/:idnota/xml, nao publicas, com os headers certos", async () => {
    expect(Reflect.getMetadata("path", proto.baixarNfeDanfe)).toBe("nfe/:idnota/danfe");
    expect(Reflect.getMetadata("method", proto.baixarNfeDanfe)).toBe(RequestMethod.GET);
    expect(Reflect.getMetadata("path", proto.baixarNfeXml)).toBe("nfe/:idnota/xml");
    expect(Reflect.getMetadata("method", proto.baixarNfeXml)).toBe(RequestMethod.GET);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, proto.baixarNfeDanfe)).toBeUndefined();
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, proto.baixarNfeXml)).toBeUndefined();

    const pdf = Buffer.from("%PDF-1");
    const xml = Buffer.from("<nfeProc/>");
    const notas = {
      baixarNfeDanfe: jest.fn().mockResolvedValue({ pdf, nomeArquivo: "NF-e-45533.pdf" }),
      baixarNfeXml: jest.fn().mockResolvedValue({ xml, nomeArquivo: "NF-e-45533.xml" }),
    };
    const controller = new CobrancaNotasController(notas as any);

    const res1 = { setHeader: jest.fn(), send: jest.fn() };
    await controller.baixarNfeDanfe(701, res1);
    expect(notas.baixarNfeDanfe).toHaveBeenCalledWith(701);
    expect(res1.setHeader).toHaveBeenCalledWith("Content-Type", "application/pdf");
    expect(res1.setHeader).toHaveBeenCalledWith("Content-Disposition", 'attachment; filename="NF-e-45533.pdf"');
    expect(res1.send).toHaveBeenCalledWith(pdf);

    const res2 = { setHeader: jest.fn(), send: jest.fn() };
    await controller.baixarNfeXml(701, res2);
    expect(notas.baixarNfeXml).toHaveBeenCalledWith(701);
    expect(res2.setHeader).toHaveBeenCalledWith("Content-Type", "application/xml; charset=utf-8");
    expect(res2.setHeader).toHaveBeenCalledWith("Content-Disposition", 'attachment; filename="NF-e-45533.xml"');
    expect(res2.send).toHaveBeenCalledWith(xml);
  });
});
