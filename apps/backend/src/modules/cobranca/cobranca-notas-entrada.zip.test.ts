/**
 * Quick 261212-cmy (D-16): ZIP em lote das notas de entrada. Colaboradores falsos: nenhum SEFAZ, nenhum
 * Athos, nenhum renderizador de PDF real.
 */
import "reflect-metadata";

import { BadRequestException, NotFoundException, RequestMethod, ValidationPipe } from "@nestjs/common";
import { GUARDS_METADATA, HTTP_CODE_METADATA, METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";

import { IS_PUBLIC_KEY } from "../security/security.constants";
import { CobrancaNotasEntradaController } from "./cobranca-notas-entrada.controller";
import { CobrancaNotasEntradaService } from "./cobranca-notas-entrada.service";
import { BaixarNotasEntradaZipDto } from "./dto/baixar-notas-entrada-zip.dto";
import * as zipStore from "./zip-store.util";

const AGORA = new Date("2026-12-12T01:30:00.000Z").getTime(); // 22:30 de 11/12 em Sao Paulo
const CHAVE = "35260856096886000173550010000005731763559432";

function nota(id: number, extra: Record<string, unknown> = {}) {
  return { id, tipo: "nfse", numero: String(id), xml: `<n id="${id}">é</n>`, xmlCompleto: true, canceladaEm: null, ...extra };
}

function montar(linhas: Array<Record<string, unknown>> = []) {
  const prisma = { notaEntrada: { findMany: jest.fn().mockResolvedValue(linhas) } };
  let emVoo = 0;
  let maxEmVoo = 0;
  const gerarEmSerie = (rotulo: string) =>
    jest.fn(async (_x: unknown) => {
      emVoo += 1;
      maxEmVoo = Math.max(maxEmVoo, emVoo);
      await new Promise((r) => setImmediate(r));
      emVoo -= 1;
      return Buffer.from(`PDF-${rotulo}`);
    });
  const danfse = { gerar: gerarEmSerie("NFSE") };
  const danfe = { gerarDanfe: gerarEmSerie("NFE") };
  const manifestacao = { disponibilidade: jest.fn().mockReturnValue({ ambiente: "producao", disponivel: false, motivo: "", origemAmbiente: "sefaz", cnpj: "" }), manifestar: jest.fn() };
  const service = new CobrancaNotasEntradaService(prisma as any, danfse as any, danfe as any, manifestacao as any);
  const logger = { warn: jest.fn(), log: jest.fn(), error: jest.fn() };
  (service as any).logger = logger;
  return { service, prisma, danfse, danfe, logger, maxEmVoo: () => maxEmVoo };
}

function entradasDe(spy: jest.SpyInstance): Array<{ nome: string; conteudo: Buffer }> {
  return spy.mock.calls[spy.mock.calls.length - 1][0];
}
const nomesDe = (spy: jest.SpyInstance) => entradasDe(spy).map((e) => e.nome);
const textoDe = (spy: jest.SpyInstance, nome: string) => entradasDe(spy).find((e) => e.nome === nome)!.conteudo.toString("utf8");

describe("CobrancaNotasEntradaService.gerarZip", () => {
  let spy: jest.SpyInstance;
  beforeEach(() => {
    jest.spyOn(Date, "now").mockReturnValue(AGORA);
    spy = jest.spyOn(zipStore, "criarZipStore");
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("Z1. uma NFS-e com XML completo: pdf e xml, sem LEIA-ME, nome Entrada-NFSe-10.zip", async () => {
    const { service, danfse } = montar([nota(1, { numero: "10" })]);
    const r = await service.gerarZip({ ids: [1] });
    expect(nomesDe(spy)).toEqual(["Entrada-NFSe-10.pdf", "Entrada-NFSe-10.xml"]);
    expect(r.nomeArquivo).toBe("Entrada-NFSe-10.zip");
    expect(r.zip.subarray(0, 2).toString("latin1")).toBe("PK");
    expect(danfse.gerar).toHaveBeenCalledWith('<n id="1">é</n>');
  });

  it("Z2. NF-e e NFS-e: quatro arquivos, DANFE com xml e cancelada, nome com o dia de Sao Paulo", async () => {
    const { service, danfe, danfse } = montar([
      nota(1, { numero: "10" }),
      nota(2, { tipo: "nfe", numero: "20", xml: "<nfe/>", canceladaEm: new Date() }),
    ]);
    const r = await service.gerarZip({ ids: [2, 1] });
    expect(nomesDe(spy)).toEqual(["Entrada-NFe-20.pdf", "Entrada-NFe-20.xml", "Entrada-NFSe-10.pdf", "Entrada-NFSe-10.xml"]);
    expect(r.nomeArquivo).toBe("notas-entrada-2026-12-11.zip");
    expect(danfe.gerarDanfe).toHaveBeenCalledWith({ xml: "<nfe/>", cancelada: true });
    expect(danfse.gerar).toHaveBeenCalledWith('<n id="1">é</n>');
  });

  it("Z3. NF-e somente resumo e nota sem xml ficam fora, listadas no LEIA-ME, sem gerar PDF", async () => {
    const { service, danfe } = montar([
      nota(1, { tipo: "nfe", numero: "30", xml: "<resNFe/>", xmlCompleto: false }),
      nota(2, { numero: "11", xml: null }),
      nota(3, { numero: "12", xml: "  " }),
      nota(4, { tipo: "nfe", numero: "40", xml: "<nfe/>" }),
    ]);
    await service.gerarZip({ ids: [1, 2, 3, 4] });
    expect(nomesDe(spy)).toEqual(["Entrada-NFe-40.pdf", "Entrada-NFe-40.xml", "LEIA-ME.txt"]);
    expect(danfe.gerarDanfe).toHaveBeenCalledTimes(1);
    const leia = textoDe(spy, "LEIA-ME.txt");
    expect(leia).toContain("Itens não incluídos neste arquivo");
    expect(leia).toContain("- NF-e 30: somente resumo (XML completo indisponível).");
    expect(leia).toContain("- NFS-e 11: somente resumo");
    expect(leia).toContain("- NFS-e 12: somente resumo");
  });

  it("Z4. id ausente (ou de homologacao em producao) vai para o LEIA-ME; a consulta nao seleciona a chave", async () => {
    const { service, prisma } = montar([nota(1, { numero: "10" })]);
    await service.gerarZip({ ids: [1, 99, 1] });
    expect(textoDe(spy, "LEIA-ME.txt")).toContain("- Nota de entrada 99: não encontrada.");
    const args = prisma.notaEntrada.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ id: { in: [1, 99] }, origem: { not: "sefaz-hom" } });
    expect(args.select.chaveAcesso).toBeUndefined();
    expect(Object.keys(args.select).sort()).toEqual(["canceladaEm", "id", "numero", "tipo", "xml", "xmlCompleto"]);
  });

  it("Z5. falha do DANFE: o XML segue no ZIP, o LEIA-ME avisa e o log so tem o id", async () => {
    const { service, danfe, logger } = montar([nota(1, { tipo: "nfe", numero: "50", xml: `<nfe>${CHAVE}</nfe>` })]);
    danfe.gerarDanfe.mockRejectedValue(new Error(`falhou ${CHAVE} <nfe/>`));
    await service.gerarZip({ ids: [1] });
    expect(nomesDe(spy)).toEqual(["Entrada-NFe-50.xml", "LEIA-ME.txt"]);
    expect(textoDe(spy, "LEIA-ME.txt")).toContain("- NF-e 50: PDF não pôde ser gerado; o XML foi incluído.");
    const logs = JSON.stringify([...logger.warn.mock.calls, ...logger.log.mock.calls]);
    expect(logs).not.toContain(CHAVE);
    expect(logs).not.toContain("<nfe");
    expect(logs).toContain("nota 1");
  });

  it("Z6. numeros iguais ganham sufixo; ids repetidos contam uma vez", async () => {
    const { service } = montar([nota(1, { tipo: "nfe", numero: "5", xml: "<a/>" }), nota(2, { tipo: "nfe", numero: "5", xml: "<b/>" })]);
    await service.gerarZip({ ids: [1, 2, 2, 1] });
    expect(nomesDe(spy)).toEqual(["Entrada-NFe-5.pdf", "Entrada-NFe-5.xml", "Entrada-NFe-5-2.pdf", "Entrada-NFe-5-2.xml"]);
  });

  it("Z7. lista vazia, mais de 50 ids ou nada disponivel", async () => {
    const { service } = montar([]);
    await expect(service.gerarZip({ ids: [] })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.gerarZip({ ids: Array.from({ length: 51 }, (_, i) => i + 1) })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.gerarZip({ ids: [1, 1] })).rejects.toThrow(new NotFoundException("Nenhum arquivo disponível para as notas selecionadas."));
    // 51 ids com repeticoes que se reduzem a 50 passam da validacao de tamanho
    const cinquenta = Array.from({ length: 50 }, (_, i) => i + 1);
    await expect(service.gerarZip({ ids: [...cinquenta, 1] })).rejects.toBeInstanceOf(NotFoundException);
  });

  it("Z8. bytes do XML sao exatamente o texto salvo em utf8; PDF um por vez; log so com contagens", async () => {
    const linhas = [1, 2, 3].map((i) => nota(i, { tipo: i === 2 ? "nfe" : "nfse", numero: String(i), xml: `<x>ação ${i}</x>` }));
    const { service, logger, maxEmVoo } = montar(linhas);
    await service.gerarZip({ ids: [1, 2, 3] });
    const xml1 = entradasDe(spy).find((e) => e.nome === "Entrada-NFSe-1.xml")!;
    expect(xml1.conteudo.equals(Buffer.from("<x>ação 1</x>", "utf8"))).toBe(true);
    expect(maxEmVoo()).toBe(1);
    const log = logger.log.mock.calls.map((c) => c[0]).join("\n");
    expect(log).toContain("3 pedidas");
    expect(log).not.toContain("ação");
  });

  it("em homologacao a consulta do ZIP tambem inclui notas sefaz-hom", async () => {
    const { service, prisma } = montar([nota(1, { numero: "10" })]);
    (service as any).manifestacaoService.disponibilidade.mockReturnValue({ ambiente: "homologacao" });
    await service.gerarZip({ ids: [1] });
    expect(prisma.notaEntrada.findMany.mock.calls[0][0].where).toEqual({ id: { in: [1] } });
  });
});

describe("CobrancaNotasEntradaController.gerarZip", () => {
  const proto = CobrancaNotasEntradaController.prototype as any;

  it("POST notas-entrada/zip, 200, publico nao, sem guards", () => {
    expect(Reflect.getMetadata(PATH_METADATA, proto.gerarZip)).toBe("notas-entrada/zip");
    expect(Reflect.getMetadata(METHOD_METADATA, proto.gerarZip)).toBe(RequestMethod.POST);
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, proto.gerarZip)).toBe(200);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, proto.gerarZip)).toBeUndefined();
    expect(Reflect.getMetadata(GUARDS_METADATA, proto.gerarZip)).toBeUndefined();
    expect(Reflect.getMetadata(GUARDS_METADATA, CobrancaNotasEntradaController)).toBeUndefined();
  });

  it("envia o ZIP com os cabecalhos esperados", async () => {
    const zip = Buffer.from("PK-zip");
    const service = { gerarZip: jest.fn().mockResolvedValue({ zip, nomeArquivo: "notas-entrada-2026-12-11.zip" }) };
    const controller = new CobrancaNotasEntradaController(service as any);
    const res = { setHeader: jest.fn(), send: jest.fn() };
    await controller.gerarZip({ ids: [1, 2] }, res);
    expect(service.gerarZip).toHaveBeenCalledWith({ ids: [1, 2] });
    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "application/zip");
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", 'attachment; filename="notas-entrada-2026-12-11.zip"');
    expect(res.setHeader).toHaveBeenCalledWith("Content-Length", zip.length);
    expect(res.send).toHaveBeenCalledWith(zip);
  });

  it("ValidationPipe real: ids invalidos sao 400; de 1 a 50 passam", async () => {
    const pipe = new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true });
    const meta = { type: "body" as const, metatype: BaixarNotasEntradaZipDto };
    for (const ruim of [
      {},
      { ids: [] },
      { ids: "1" },
      { ids: Array.from({ length: 51 }, (_, i) => i + 1) },
      { ids: [0] },
      { ids: [-1] },
      { ids: [1.5] },
      { ids: [2147483648] },
      { ids: ["a"] },
      { ids: [1], extra: true },
    ]) {
      await expect(pipe.transform(ruim, meta)).rejects.toBeInstanceOf(BadRequestException);
    }
    await expect(pipe.transform({ ids: [1] }, meta)).resolves.toBeDefined();
    await expect(pipe.transform({ ids: Array.from({ length: 50 }, (_, i) => i + 1) }, meta)).resolves.toBeDefined();
    await expect(pipe.transform({ ids: [2147483647] }, meta)).resolves.toBeDefined();
  });
});
