import "reflect-metadata";

import { BadGatewayException, BadRequestException, NotFoundException, RequestMethod, ValidationPipe } from "@nestjs/common";
import { GUARDS_METADATA, HTTP_CODE_METADATA, METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";

import { IS_PUBLIC_KEY } from "../security/security.constants";
import { CobrancaNotasEntradaController } from "./cobranca-notas-entrada.controller";
import { CobrancaNotasEntradaService } from "./cobranca-notas-entrada.service";
import { ListarNotasEntradaQueryDto } from "./dto/listar-notas-entrada.query.dto";
import { ManifestarNotaEntradaDto } from "./dto/manifestar-nota-entrada.dto";

const CNPJ_PROPRIO = "62391927000157";
const CHAVE = "35260856096886000173550010000005731763559432";
const CHAVE_PROPRIA = `352608${CNPJ_PROPRIO}55001${"0".repeat(9)}1${"0".repeat(8)}2`;
const AGORA = new Date("2026-12-12T15:00:00.000Z").getTime();

/** Loja sem manifestacao (flag desligada), ambiente producao: o padrao dos testes antigos. */
const INDISPONIVEL = { disponivel: false, motivo: "A manifestação do destinatário está desligada nesta loja.", ambiente: "producao", origemAmbiente: "sefaz", cnpj: "" };
const DISPONIVEL_PROD = { disponivel: true, motivo: "", ambiente: "producao", origemAmbiente: "sefaz", cnpj: CNPJ_PROPRIO };
const DISPONIVEL_HOM = { disponivel: true, motivo: "", ambiente: "homologacao", origemAmbiente: "sefaz-hom", cnpj: CNPJ_PROPRIO };

function montar(linhas: Array<Record<string, any>> = [], total = linhas.length, disponibilidade: Record<string, any> = INDISPONIVEL) {
  const prisma = {
    notaEntrada: {
      findMany: jest.fn().mockResolvedValue(linhas),
      count: jest.fn().mockResolvedValue(total),
      findFirst: jest.fn().mockResolvedValue(null),
    },
  };
  const danfse = { gerar: jest.fn().mockResolvedValue(Buffer.from("PDF-NFSE")) };
  const danfe = { gerarDanfe: jest.fn().mockResolvedValue(Buffer.from("PDF-NFE")) };
  const manifestacao = {
    disponibilidade: jest.fn().mockReturnValue(disponibilidade),
    manifestar: jest.fn().mockResolvedValue({ ok: true, tipo: "confirmacao", duplicada: false }),
  };
  const service = new CobrancaNotasEntradaService(prisma as any, danfse as any, danfe as any, manifestacao as any);
  (service as any).logger = { warn: jest.fn(), log: jest.fn() };
  return { service, prisma, danfse, danfe, manifestacao };
}

const linha = (id: number, extra: Record<string, any> = {}) => ({
  id,
  tipo: "nfse",
  origem: "adn",
  numero: String(id),
  serie: null,
  emitenteDocumento: "11111111000111",
  emitenteNome: "Fornecedor",
  valorTotal: { toString: () => "12.50" },
  dataEmissao: new Date("2026-09-10T13:00:00.000Z"),
  canceladaEm: null,
  xmlCompleto: true,
  cienciaStatus: null,
  chaveAcesso: CHAVE,
  manifestacaoTipo: null,
  manifestacaoStatus: null,
  manifestacaoUltimoErro: null,
  atualizadoEm: new Date("2026-12-12T10:00:00.000Z"),
  ...extra,
});

describe("CobrancaNotasEntradaService.listar", () => {
  it("sem filtros: ordena por dataEmissao e id desc, nao seleciona xml, exclui canceladas e homologacao", async () => {
    const { service, prisma } = montar([linha(2), linha(1, { canceladaEm: new Date() })]);
    const r = await service.listar({});

    const args = prisma.notaEntrada.findMany.mock.calls[0][0];
    expect(Object.keys(args.select)).not.toContain("xml");
    expect(args.select.xml).toBeUndefined();
    expect(args.select.chaveAcesso).toBe(true);
    expect(args.orderBy).toEqual([{ dataEmissao: "desc" }, { id: "desc" }]);
    expect(args.take).toBe(201);
    expect(args.where).toMatchObject({ origem: { not: "sefaz-hom" }, canceladaEm: null });
    expect(prisma.notaEntrada.count.mock.calls[0][0].where).toEqual(args.where);

    expect(r.truncado).toBe(false);
    expect(r.itens[0]).toEqual({
      id: 2,
      tipo: "nfse",
      origem: "adn",
      numero: "2",
      serie: null,
      emitenteDocumento: "11111111000111",
      emitenteNome: "Fornecedor",
      valorTotal: 12.5,
      dataEmissao: "2026-09-10T13:00:00.000Z",
      cancelada: false,
      xmlCompleto: true,
      cienciaStatus: null,
      manifestacaoTipo: null,
      manifestacaoStatus: null,
      manifestacaoUltimoErro: null,
      podeManifestar: false,
      motivoSemManifestar: "A manifestação do destinatário só vale para NF-e.",
    });
    expect(Object.keys(r.itens[0])).not.toContain("chaveAcesso");
    expect(r.manifestacao).toEqual({ disponivel: false, motivo: INDISPONIVEL.motivo, ambiente: "producao" });
    expect(r.itens[1].cancelada).toBe(true);
    expect(JSON.stringify(r)).not.toContain('"xml"');
  });

  it("limite: trunca em limite itens e sinaliza truncado; maximo 500", async () => {
    const { service, prisma } = montar([linha(3), linha(2), linha(1)], 9);
    const r = await service.listar({ limite: 2 });
    expect(prisma.notaEntrada.findMany.mock.calls[0][0].take).toBe(3);
    expect(r.itens).toHaveLength(2);
    expect(r.truncado).toBe(true);
    expect(r.total).toBe(9);

    await service.listar({ limite: 5000 });
    expect(prisma.notaEntrada.findMany.mock.calls[1][0].take).toBe(501);
  });

  it("filtros: tipo, periodo (dia de Sao Paulo, inclusive), canceladas e busca", async () => {
    const { service, prisma } = montar();
    await service.listar({ tipo: "nfe", de: "2026-09-01", ate: "2026-09-30", incluirCanceladas: "true", busca: "forn" });
    const where = prisma.notaEntrada.findMany.mock.calls[0][0].where;
    expect(where.tipo).toBe("nfe");
    expect(where.canceladaEm).toBeUndefined();
    expect(where.dataEmissao).toEqual({ gte: new Date("2026-09-01T03:00:00.000Z"), lt: new Date("2026-10-01T03:00:00.000Z") });
    expect(where.OR).toEqual([
      { numero: { contains: "forn", mode: "insensitive" } },
      { emitenteNome: { contains: "forn", mode: "insensitive" } },
    ]);
    expect(where.origem).toEqual({ not: "sefaz-hom" });
  });

  it("busca numerica tambem procura o documento do emitente", async () => {
    const { service, prisma } = montar();
    await service.listar({ busca: "11111111" });
    const ou = prisma.notaEntrada.findMany.mock.calls[0][0].where.OR;
    expect(ou).toContainEqual({ emitenteDocumento: { contains: "11111111" } });
  });

  describe("manifestacao na lista", () => {
    beforeEach(() => {
      jest.spyOn(Date, "now").mockReturnValue(AGORA);
    });
    afterEach(() => jest.restoreAllMocks());

    it("producao com loja disponivel: NF-e sefaz pode manifestar", async () => {
      const { service } = montar([linha(1, { tipo: "nfe", origem: "sefaz" })], 1, DISPONIVEL_PROD);
      const r = await service.listar({});
      expect(r.manifestacao).toEqual({ disponivel: true, motivo: "", ambiente: "producao" });
      expect(r.itens[0]).toMatchObject({ podeManifestar: true, motivoSemManifestar: null });
    });

    it("mesma nota em homologacao: so notas sefaz-hom podem; sefaz mostra o motivo de outro ambiente", async () => {
      const { service } = montar([linha(1, { tipo: "nfe", origem: "sefaz" }), linha(2, { tipo: "nfe", origem: "sefaz-hom" })], 2, DISPONIVEL_HOM);
      const r = await service.listar({});
      expect(r.itens[0].podeManifestar).toBe(false);
      expect(r.itens[0].motivoSemManifestar).toMatch(/outro ambiente/);
      expect(r.itens[1].podeManifestar).toBe(true);
    });

    it("NFS-e, cancelada, registrada e chave da propria empresa vem bloqueadas com motivo", async () => {
      const { service } = montar(
        [
          linha(1, { tipo: "nfse", origem: "sefaz" }),
          linha(2, { tipo: "nfe", origem: "sefaz", canceladaEm: new Date() }),
          linha(3, { tipo: "nfe", origem: "sefaz", manifestacaoStatus: "registrada", manifestacaoTipo: "confirmacao" }),
          linha(4, { tipo: "nfe", origem: "sefaz", chaveAcesso: CHAVE_PROPRIA }),
        ],
        4,
        DISPONIVEL_PROD,
      );
      const r = await service.listar({});
      for (const item of r.itens) {
        expect(item.podeManifestar).toBe(false);
        expect(item.motivoSemManifestar).toBeTruthy();
      }
      expect(r.itens[2]).toMatchObject({ manifestacaoStatus: "registrada", manifestacaoTipo: "confirmacao" });
    });

    it("manifestacaoUltimoErro so aparece quando o status e erro", async () => {
      const { service } = montar(
        [
          linha(1, { tipo: "nfe", origem: "sefaz", manifestacaoStatus: "erro", manifestacaoUltimoErro: "cStat 489: x" }),
          linha(2, { tipo: "nfe", origem: "sefaz", manifestacaoStatus: "registrada", manifestacaoUltimoErro: "resto" }),
        ],
        2,
        DISPONIVEL_PROD,
      );
      const r = await service.listar({});
      expect(r.itens[0].manifestacaoUltimoErro).toBe("cStat 489: x");
      expect(r.itens[1].manifestacaoUltimoErro).toBeNull();
    });

    it("loja indisponivel lista normalmente com os botoes bloqueados e o motivo", async () => {
      const { service } = montar([linha(1, { tipo: "nfe", origem: "sefaz" })]);
      const r = await service.listar({});
      expect(r.manifestacao.disponivel).toBe(false);
      expect(r.itens[0]).toMatchObject({ podeManifestar: false, motivoSemManifestar: INDISPONIVEL.motivo });
    });

    it("a resposta nunca carrega a chave de acesso nem o CNPJ da empresa", async () => {
      const { service } = montar([linha(1, { tipo: "nfe", origem: "sefaz" })], 1, DISPONIVEL_PROD);
      const json = JSON.stringify(await service.listar({}));
      expect(json).not.toContain(CHAVE);
      expect(json).not.toContain(CNPJ_PROPRIO);
      expect(json).not.toContain("chaveAcesso");
    });

    it("em homologacao as notas sefaz-hom tambem entram na lista (sem filtro de origem); em producao continuam ocultas", async () => {
      const hom = montar([], 0, DISPONIVEL_HOM);
      await hom.service.listar({});
      expect(hom.prisma.notaEntrada.findMany.mock.calls[0][0].where.origem).toBeUndefined();
      expect(hom.prisma.notaEntrada.count.mock.calls[0][0].where.origem).toBeUndefined();

      const prod = montar([], 0, DISPONIVEL_PROD);
      await prod.service.listar({});
      expect(prod.prisma.notaEntrada.findMany.mock.calls[0][0].where.origem).toEqual({ not: "sefaz-hom" });
      expect(prod.prisma.notaEntrada.count.mock.calls[0][0].where.origem).toEqual({ not: "sefaz-hom" });
    });

    it("em homologacao o xml tambem enxerga notas sefaz-hom", async () => {
      const { service, prisma } = montar([], 0, DISPONIVEL_HOM);
      prisma.notaEntrada.findFirst.mockResolvedValue({ id: 9, tipo: "nfe", numero: "9", xml: "<nfe/>", xmlCompleto: true, canceladaEm: null });
      await service.baixarXml(9);
      expect(prisma.notaEntrada.findFirst.mock.calls[0][0].where).toEqual({ id: 9 });
    });
  });

  it("manifestar delega ao servico de manifestacao e devolve o resultado", async () => {
    const { service, manifestacao } = montar();
    const r = await service.manifestar(7, { tipo: "nao_realizada", justificativa: "Mercadoria não recebida" });
    expect(manifestacao.manifestar).toHaveBeenCalledWith(7, "nao_realizada", "Mercadoria não recebida");
    expect(r).toEqual({ ok: true, tipo: "confirmacao", duplicada: false });
  });

  it("data inexistente e 400", async () => {
    const { service } = montar();
    await expect(service.listar({ de: "2026-02-31" })).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe("CobrancaNotasEntradaService.baixarXml", () => {
  it("devolve os bytes exatos e nome saneado (quebra de linha e barras viram _)", async () => {
    const { service, prisma } = montar();
    prisma.notaEntrada.findFirst.mockResolvedValue({ id: 4, tipo: "nfse", numero: "12/3\r\nX", xml: "<a>é</a>", xmlCompleto: true, canceladaEm: null });
    const r = await service.baixarXml(4);
    expect(r.xml.equals(Buffer.from("<a>é</a>", "utf8"))).toBe(true);
    expect(r.nomeArquivo).toBe("Entrada-NFSe-12_3__X.xml");
    expect(r.nomeArquivo).not.toMatch(/[\r\n/\\]/);
    expect(prisma.notaEntrada.findFirst.mock.calls[0][0].where).toEqual({ id: 4, origem: { not: "sefaz-hom" } });
  });

  it("NF-e usa o prefixo Entrada-NFe", async () => {
    const { service, prisma } = montar();
    prisma.notaEntrada.findFirst.mockResolvedValue({ id: 5, tipo: "nfe", numero: "99", xml: "<nfe/>", xmlCompleto: true, canceladaEm: null });
    expect((await service.baixarXml(5)).nomeArquivo).toBe("Entrada-NFe-99.xml");
  });

  it("inexistente (ou de homologacao) e 404 com a mensagem esperada", async () => {
    const { service } = montar();
    await expect(service.baixarXml(77)).rejects.toThrow(new NotFoundException("Nota de entrada 77 não encontrada."));
  });

  it("xml nulo ou vazio e 404 de somente resumo", async () => {
    const { service, prisma } = montar();
    for (const xml of [null, "  "]) {
      prisma.notaEntrada.findFirst.mockResolvedValue({ id: 6, tipo: "nfse", numero: "1", xml, xmlCompleto: false, canceladaEm: null });
      await expect(service.baixarXml(6)).rejects.toThrow("XML completo indisponível para esta nota de entrada (somente resumo).");
    }
  });
});

describe("CobrancaNotasEntradaService.gerarPdf", () => {
  it("NFS-e usa DanfseNacionalPdfService.gerar", async () => {
    const { service, prisma, danfse, danfe } = montar();
    prisma.notaEntrada.findFirst.mockResolvedValue({ id: 1, tipo: "nfse", numero: "10", xml: "<n/>", xmlCompleto: true, canceladaEm: null });
    const r = await service.gerarPdf(1);
    expect(danfse.gerar).toHaveBeenCalledWith("<n/>");
    expect(danfe.gerarDanfe).not.toHaveBeenCalled();
    expect(r.nomeArquivo).toBe("Entrada-NFSe-10.pdf");
    expect(r.pdf.toString()).toBe("PDF-NFSE");
  });

  it("NF-e com XML completo usa DanfePdfService.gerarDanfe com cancelada", async () => {
    const { service, prisma, danfe } = montar();
    prisma.notaEntrada.findFirst.mockResolvedValue({ id: 2, tipo: "nfe", numero: "20", xml: "<nfe/>", xmlCompleto: true, canceladaEm: new Date() });
    await service.gerarPdf(2);
    expect(danfe.gerarDanfe).toHaveBeenCalledWith({ xml: "<nfe/>", cancelada: true });
  });

  it("NF-e sem XML completo e 404 e nao chama gerador", async () => {
    const { service, prisma, danfe } = montar();
    prisma.notaEntrada.findFirst.mockResolvedValue({ id: 3, tipo: "nfe", numero: "30", xml: "<resNFe/>", xmlCompleto: false, canceladaEm: null });
    await expect(service.gerarPdf(3)).rejects.toBeInstanceOf(NotFoundException);
    expect(danfe.gerarDanfe).not.toHaveBeenCalled();
  });

  it("falha do gerador vira BadGateway generico e o log so tem id e mensagem", async () => {
    const { service, prisma, danfse } = montar();
    prisma.notaEntrada.findFirst.mockResolvedValue({ id: 8, tipo: "nfse", numero: "1", xml: "<SEGREDO/>", xmlCompleto: true, canceladaEm: null });
    danfse.gerar.mockRejectedValue(new Error("boom"));
    const erro = await service.gerarPdf(8).catch((e) => e);
    expect(erro).toBeInstanceOf(BadGatewayException);
    expect(erro.message).toBe("Não foi possível gerar o PDF agora. Tente novamente.");
    const log = (service as any).logger.warn.mock.calls[0][0] as string;
    expect(log).toContain("8");
    expect(log).toContain("boom");
    expect(log).not.toContain("SEGREDO");
  });
});

describe("CobrancaNotasEntradaController", () => {
  const proto = CobrancaNotasEntradaController.prototype as any;
  const rota = (m: string) => ({
    path: Reflect.getMetadata(PATH_METADATA, proto[m]),
    method: Reflect.getMetadata(METHOD_METADATA, proto[m]),
  });

  it("rotas GET sob /cobranca e nenhum handler publico", () => {
    expect(Reflect.getMetadata(PATH_METADATA, CobrancaNotasEntradaController)).toBe("cobranca");
    expect(rota("listar")).toEqual({ path: "notas-entrada", method: RequestMethod.GET });
    expect(rota("baixarXml")).toEqual({ path: "notas-entrada/:id/xml", method: RequestMethod.GET });
    expect(rota("baixarPdf")).toEqual({ path: "notas-entrada/:id/pdf", method: RequestMethod.GET });
    for (const m of ["listar", "baixarXml", "baixarPdf"]) {
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, proto[m])).toBeUndefined();
    }
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, CobrancaNotasEntradaController)).toBeUndefined();
  });

  it("POST manifestacao: caminho, HTTP 200, sem handler publico e sem guards extras", () => {
    expect(rota("manifestar")).toEqual({ path: "notas-entrada/:id/manifestacao", method: RequestMethod.POST });
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, proto.manifestar)).toBe(200);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, proto.manifestar)).toBeUndefined();
    for (const alvo of [proto.manifestar, proto.listar, proto.baixarXml, proto.baixarPdf, CobrancaNotasEntradaController]) {
      expect(Reflect.getMetadata(GUARDS_METADATA, alvo)).toBeUndefined();
    }
  });

  it("controller delega o POST ao servico", async () => {
    const service = { manifestar: jest.fn().mockResolvedValue({ ok: true }) };
    const controller = new CobrancaNotasEntradaController(service as any);
    const dto = { tipo: "confirmacao" } as ManifestarNotaEntradaDto;
    await expect(controller.manifestar(5, dto)).resolves.toEqual({ ok: true });
    expect(service.manifestar).toHaveBeenCalledWith(5, dto);
  });

  it("download envia os cabecalhos e os bytes", async () => {
    const service = {
      baixarXml: jest.fn().mockResolvedValue({ xml: Buffer.from("<a/>"), nomeArquivo: "Entrada-NFSe-1.xml" }),
      gerarPdf: jest.fn().mockResolvedValue({ pdf: Buffer.from("P"), nomeArquivo: "Entrada-NFSe-1.pdf" }),
    };
    const controller = new CobrancaNotasEntradaController(service as any);
    const res = { setHeader: jest.fn(), send: jest.fn() };
    await controller.baixarXml(1, res);
    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "application/xml; charset=utf-8");
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", 'attachment; filename="Entrada-NFSe-1.xml"');
    expect(res.send).toHaveBeenCalledWith(Buffer.from("<a/>"));
    const res2 = { setHeader: jest.fn(), send: jest.fn() };
    await controller.baixarPdf(1, res2);
    expect(res2.setHeader).toHaveBeenCalledWith("Content-Type", "application/pdf");
  });

  it("ValidationPipe real: filtros invalidos sao 400; validos e vazio passam", async () => {
    const pipe = new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true });
    const meta = { type: "query" as const, metatype: ListarNotasEntradaQueryDto };
    for (const ruim of [
      { tipo: "cte" },
      { de: "01/09/2026" },
      { ate: "2026-9-1" },
      { busca: "a" },
      { busca: "x".repeat(61) },
      { incluirCanceladas: "sim" },
      { limite: "0" },
      { limite: "501" },
      { extra: "1" },
    ]) {
      await expect(pipe.transform(ruim, meta)).rejects.toBeInstanceOf(BadRequestException);
    }
    await expect(pipe.transform({}, meta)).resolves.toBeDefined();
    const ok = (await pipe.transform({ tipo: "nfse", de: "2026-09-01", busca: "ab", incluirCanceladas: "true", limite: "50" }, meta)) as any;
    expect(ok.limite).toBe(50);
  });
});

describe("ManifestarNotaEntradaDto (ValidationPipe real)", () => {
  const pipe = new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true });
  const meta = { type: "body" as const, metatype: ManifestarNotaEntradaDto };

  it("corpos invalidos sao 400", async () => {
    for (const ruim of [
      {},
      { tipo: "ciencia" },
      { tipo: "" },
      { tipo: "nao_realizada" },
      { tipo: "nao_realizada", justificativa: "a".repeat(14) },
      { tipo: "nao_realizada", justificativa: "a".repeat(256) },
      { tipo: "nao_realizada", justificativa: 123456789012345 },
      { tipo: "confirmacao", extra: "1" },
    ]) {
      await expect(pipe.transform(ruim, meta)).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it("corpos validos passam", async () => {
    await expect(pipe.transform({ tipo: "confirmacao" }, meta)).resolves.toBeDefined();
    await expect(pipe.transform({ tipo: "desconhecimento" }, meta)).resolves.toBeDefined();
    await expect(pipe.transform({ tipo: "nao_realizada", justificativa: "a".repeat(15) }, meta)).resolves.toBeDefined();
    await expect(pipe.transform({ tipo: "nao_realizada", justificativa: "a".repeat(255) }, meta)).resolves.toBeDefined();
  });
});
