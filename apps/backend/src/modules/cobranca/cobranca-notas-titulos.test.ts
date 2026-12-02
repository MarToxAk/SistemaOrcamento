import "reflect-metadata";

import { HttpStatus, RequestMethod, ValidationPipe } from "@nestjs/common";
import { HTTP_CODE_METADATA, METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";

import { IS_PUBLIC_KEY } from "../security/security.constants";
import { CobrancaNotasController } from "./cobranca-notas.controller";
import { CobrancaNotasTitulosController } from "./cobranca-notas-titulos.controller";
import {
  AVISO_NFE_INDISPONIVEL,
  CobrancaNotasTitulosService,
  LIMITE_CANDIDATOS_SEM_NOTA,
} from "./cobranca-notas-titulos.service";
import { CobrancaModule } from "./cobranca.module";
import { NotasPorTitulosDto } from "./dto/notas-por-titulos.dto";

const AVISO = "Não foi possível consultar as NF-e no Athos agora.";

function situ(over: Record<string, unknown>) {
  return {
    idcontareceber: 0,
    idcliente: 1,
    statusconta: "AVC",
    valor: 100,
    lotenfse: false,
    nfeAtivas: 0,
    nfeCanceladas: 0,
    ...over,
  };
}

function nfeRow(over: Record<string, unknown>) {
  return {
    idcontareceber: 10,
    idnota: 900,
    modelo: 55,
    numero: "123",
    serie: 1,
    chave: "35260100000000000000550010000001231000000010",
    dataemissao: "2026-01-02",
    valor: 100,
    cancelada: false,
    temXml: true,
    ...over,
  };
}

function montar() {
  const athos = {
    buscarSituacaoNotasTitulos: jest.fn().mockResolvedValue([]),
    buscarNfesDosTitulos: jest.fn().mockResolvedValue([]),
    buscarTitulosAbertosSemNfeAtiva: jest.fn().mockResolvedValue([]),
  };
  const prisma = {
    nfseEmitidaTitulo: { findMany: jest.fn().mockResolvedValue([]) },
    nfseEmitida: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const service = new CobrancaNotasTitulosService(prisma as any, athos as any);
  (service as any).logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
  return { service, athos, prisma };
}

describe("CobrancaNotasTitulosService.notasPorTitulos (Fase 59, D-08/D-10/D-11)", () => {
  it("P1 classifica com_nota, sem_nota, nfe_cancelada e isento (CAN) na ordem do pedido", async () => {
    const { service, athos } = montar();
    athos.buscarSituacaoNotasTitulos.mockResolvedValue([
      situ({ idcontareceber: 13, statusconta: "CAN", valor: 20 }),
      situ({ idcontareceber: 12, statusconta: "VEN", valor: 70, nfeCanceladas: 1 }),
      situ({ idcontareceber: 11, valor: 50 }),
      situ({ idcontareceber: 10, nfeAtivas: 1 }),
    ]);
    athos.buscarNfesDosTitulos.mockResolvedValue([
      nfeRow({ idcontareceber: 10, idnota: 900, modelo: 65 }),
      nfeRow({ idcontareceber: 12, idnota: 901, cancelada: true }),
    ]);

    const r = await service.notasPorTitulos([10, 11, 12, 13]);

    expect(r.avisoNfe).toBeNull();
    expect(r.titulos.map((t) => [t.idcontareceber, t.situacao, t.semNota])).toEqual([
      [10, "com_nota", false],
      [11, "sem_nota", true],
      [12, "nfe_cancelada", true],
      [13, "isento", false],
    ]);
    expect(r.titulos[0].nfe).toEqual([
      {
        idnota: 900,
        modelo: 65,
        numero: "123",
        serie: 1,
        chave: "35260100000000000000550010000001231000000010",
        dataEmissao: "2026-01-02",
        valor: 100,
        cancelada: false,
        temXml: true,
      },
    ]);
    expect(r.titulos[0].nfse).toEqual([]);
    expect(r.titulos[2].nfe).toHaveLength(1);
    expect(r.titulos[2].nfe[0].cancelada).toBe(true);
  });

  it("P2 NFS-e local: consulta unica, sem xmlNacional no select, flag salvo/link/indisponivel", async () => {
    const { service, athos, prisma } = montar();
    athos.buscarSituacaoNotasTitulos.mockResolvedValue([
      situ({ idcontareceber: 10 }),
      situ({ idcontareceber: 11 }),
      situ({ idcontareceber: 12 }),
    ]);
    const data = new Date("2026-03-04T12:00:00.000Z");
    prisma.nfseEmitidaTitulo.findMany.mockResolvedValue([
      {
        idcontareceber: 10,
        nfseEmitida: { id: 1, numeroNfse: "77", valorServico: "150.25", dataEmissao: data, linkNfse: null },
      },
      {
        idcontareceber: 11,
        nfseEmitida: { id: 2, numeroNfse: "78", valorServico: 10, dataEmissao: data, linkNfse: "https://x" },
      },
      {
        idcontareceber: 12,
        nfseEmitida: { id: 3, numeroNfse: "79", valorServico: 5, dataEmissao: data, linkNfse: null },
      },
    ]);
    prisma.nfseEmitida.findMany.mockResolvedValue([{ id: 1 }]);

    const r = await service.notasPorTitulos([10, 11, 12]);

    expect(prisma.nfseEmitidaTitulo.findMany).toHaveBeenCalledTimes(1);
    const arg = prisma.nfseEmitidaTitulo.findMany.mock.calls[0][0];
    expect(arg.where).toEqual({
      idcontareceber: { in: [10, 11, 12] },
      nfseEmitida: { numeroNfse: { not: null } },
    });
    expect(arg.select.idcontareceber).toBe(true);
    expect(Object.keys(arg.select.nfseEmitida.select).sort()).toEqual(
      ["dataEmissao", "id", "linkNfse", "numeroNfse", "valorServico"],
    );
    expect(prisma.nfseEmitida.findMany).toHaveBeenCalledWith({
      where: { id: { in: [1, 2, 3] }, xmlNacional: { not: null } },
      select: { id: true },
    });
    expect(r.titulos[0]).toMatchObject({ situacao: "com_nota", semNota: false });
    expect(r.titulos[0].nfse).toEqual([
      { id: 1, numero: "77", valor: 150.25, dataEmissao: data.toISOString(), xml: "salvo" },
    ]);
    expect(r.titulos[1].nfse[0].xml).toBe("link");
    expect(r.titulos[2].nfse[0].xml).toBe("indisponivel");
  });

  it("P2b sem NFS-e a segunda consulta (xml) e pulada", async () => {
    const { service, athos, prisma } = montar();
    athos.buscarSituacaoNotasTitulos.mockResolvedValue([situ({ idcontareceber: 10 })]);
    await service.notasPorTitulos([10]);
    expect(prisma.nfseEmitida.findMany).not.toHaveBeenCalled();
  });

  it("P3 lote NFS-e sem notas vira com_nota com listas vazias e lotenfse true", async () => {
    const { service, athos } = montar();
    athos.buscarSituacaoNotasTitulos.mockResolvedValue([situ({ idcontareceber: 10, lotenfse: true })]);
    const r = await service.notasPorTitulos([10]);
    expect(r.titulos[0]).toMatchObject({ situacao: "com_nota", semNota: false, lotenfse: true, nfe: [], nfse: [] });
  });

  it("P4 duplicatas: [5, 5, 6] devolve 2 entradas e consulta o Athos uma vez com [5, 6]", async () => {
    const { service, athos } = montar();
    athos.buscarSituacaoNotasTitulos.mockResolvedValue([situ({ idcontareceber: 5 }), situ({ idcontareceber: 6 })]);
    const r = await service.notasPorTitulos([5, 5, 6]);
    expect(r.titulos.map((t) => t.idcontareceber)).toEqual([5, 6]);
    expect(athos.buscarSituacaoNotasTitulos).toHaveBeenCalledTimes(1);
    expect(athos.buscarSituacaoNotasTitulos).toHaveBeenCalledWith([5, 6]);
    expect(athos.buscarNfesDosTitulos).toHaveBeenCalledTimes(1);
    expect(athos.buscarNfesDosTitulos).toHaveBeenCalledWith([5, 6]);
  });

  it("P5 id que o Athos nao devolve vira indisponivel sem semNota", async () => {
    const { service, athos } = montar();
    athos.buscarSituacaoNotasTitulos.mockResolvedValue([situ({ idcontareceber: 5 })]);
    const r = await service.notasPorTitulos([5, 6]);
    expect(r.titulos[1]).toEqual({
      idcontareceber: 6,
      situacao: "indisponivel",
      semNota: false,
      lotenfse: false,
      nfe: [],
      nfse: [],
    });
  });

  it.each([["situacao"], ["nfes"]])("P6 falha do leitor Athos (%s) -> indisponivel + aviso, NFS-e local mantida", async (qual) => {
    const { service, athos, prisma } = montar();
    const erro = new Error("fora");
    if (qual === "situacao") athos.buscarSituacaoNotasTitulos.mockRejectedValue(erro);
    else athos.buscarNfesDosTitulos.mockRejectedValue(erro);
    prisma.nfseEmitidaTitulo.findMany.mockResolvedValue([
      {
        idcontareceber: 10,
        nfseEmitida: { id: 1, numeroNfse: "77", valorServico: 1, dataEmissao: new Date(0), linkNfse: null },
      },
    ]);

    const r = await service.notasPorTitulos([10, 11]);

    expect(r.avisoNfe).toBe(AVISO);
    expect(AVISO_NFE_INDISPONIVEL).toBe(AVISO);
    for (const t of r.titulos) {
      expect(t.situacao).toBe("indisponivel");
      expect(t.semNota).toBe(false);
      expect(t.nfe).toEqual([]);
    }
    expect(r.titulos[0].nfse).toHaveLength(1);
    expect(r.titulos[1].nfse).toEqual([]);
  });
});

describe("CobrancaNotasTitulosService.resumoSemNota (Fase 59, D-12)", () => {
  it("R1 conta por cliente, remove NFS-e local e ordena por contagem desc e cliente asc", async () => {
    const { service, athos, prisma } = montar();
    athos.buscarTitulosAbertosSemNfeAtiva.mockResolvedValue([
      { idcontareceber: 1, idcliente: 100 },
      { idcontareceber: 2, idcliente: 100 },
      { idcontareceber: 3, idcliente: 200 },
      { idcontareceber: 4, idcliente: 200 },
      { idcontareceber: 5, idcliente: 300 },
    ]);
    prisma.nfseEmitidaTitulo.findMany.mockResolvedValue([{ idcontareceber: 4 }]);

    const r = await service.resumoSemNota();

    expect(r).toEqual({
      total: 4,
      porCliente: [
        { idclienteAthos: 100, titulosSemNota: 2 },
        { idclienteAthos: 200, titulosSemNota: 1 },
        { idclienteAthos: 300, titulosSemNota: 1 },
      ],
      truncado: false,
      avisoNfe: null,
    });
    expect(athos.buscarTitulosAbertosSemNfeAtiva).toHaveBeenCalledWith(LIMITE_CANDIDATOS_SEM_NOTA + 1);
    expect(prisma.nfseEmitidaTitulo.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.nfseEmitidaTitulo.findMany.mock.calls[0][0].where).toEqual({
      idcontareceber: { in: [1, 2, 3, 4, 5] },
      nfseEmitida: { numeroNfse: { not: null } },
    });
  });

  it("R2 sem candidatos -> zeros e nenhuma chamada ao Prisma", async () => {
    const { service, prisma } = montar();
    expect(await service.resumoSemNota()).toEqual({ total: 0, porCliente: [], truncado: false, avisoNfe: null });
    expect(prisma.nfseEmitidaTitulo.findMany).not.toHaveBeenCalled();
  });

  it("R3 LIMITE+1 candidatos -> conta so 5000 e truncado", async () => {
    const { service, athos } = montar();
    athos.buscarTitulosAbertosSemNfeAtiva.mockResolvedValue(
      Array.from({ length: LIMITE_CANDIDATOS_SEM_NOTA + 1 }, (_, i) => ({ idcontareceber: i + 1, idcliente: 7 })),
    );
    const r = await service.resumoSemNota();
    expect(r.total).toBe(5000);
    expect(r.truncado).toBe(true);
    expect(r.porCliente).toEqual([{ idclienteAthos: 7, titulosSemNota: 5000 }]);
  });

  it("R4 falha do Athos -> zeros com aviso, sem lancar", async () => {
    const { service, athos } = montar();
    athos.buscarTitulosAbertosSemNfeAtiva.mockRejectedValue(new Error("fora"));
    expect(await service.resumoSemNota()).toEqual({ total: 0, porCliente: [], truncado: false, avisoNfe: AVISO });
  });
});

describe("NotasPorTitulosDto (V1)", () => {
  const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
  const meta = { type: "body" as const, metatype: NotasPorTitulosDto };

  it("aceita { idcontasReceber: [1, 2] } e o maximo de 200", async () => {
    const r = (await pipe.transform({ idcontasReceber: [1, 2] }, meta)) as NotasPorTitulosDto;
    expect(r.idcontasReceber).toEqual([1, 2]);
    const cem = Array.from({ length: 200 }, (_, i) => i + 1);
    await expect(pipe.transform({ idcontasReceber: cem }, meta)).resolves.toBeDefined();
  });

  it.each([
    ["vazio", { idcontasReceber: [] }],
    ["201 itens", { idcontasReceber: Array.from({ length: 201 }, (_, i) => i + 1) }],
    ["zero", { idcontasReceber: [0] }],
    ["negativo", { idcontasReceber: [-1] }],
    ["string", { idcontasReceber: ["1"] }],
    ["decimal", { idcontasReceber: [1.5] }],
    ["acima de int4", { idcontasReceber: [2147483648] }],
    ["campo ausente", {}],
    ["campo extra", { idcontasReceber: [1], extra: 1 }],
    ["nao array", { idcontasReceber: 5 }],
  ])("rejeita %s", async (_nome, corpo) => {
    await expect(pipe.transform(corpo, meta)).rejects.toBeDefined();
  });
});

describe("CobrancaNotasTitulosController (C1) e CobrancaModule (M1)", () => {
  const proto = CobrancaNotasTitulosController.prototype as unknown as Record<string, any>;

  it("C1 rotas, codigo HTTP, sem @Public e delegacao ao servico", async () => {
    expect(Reflect.getMetadata(PATH_METADATA, CobrancaNotasTitulosController)).toBe("cobranca");
    const handlers = Object.getOwnPropertyNames(proto).filter(
      (n) => n !== "constructor" && typeof proto[n] === "function",
    );
    const porCaminho = new Map(handlers.map((n) => [Reflect.getMetadata(PATH_METADATA, proto[n]), n]));
    const post = proto[porCaminho.get("notas/por-titulos") as string];
    const get = proto[porCaminho.get("notas/sem-nota/resumo") as string];
    expect(Reflect.getMetadata(METHOD_METADATA, post)).toBe(RequestMethod.POST);
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, post)).toBe(HttpStatus.OK);
    expect(Reflect.getMetadata(METHOD_METADATA, get)).toBe(RequestMethod.GET);
    expect(handlers).toHaveLength(2);
    for (const n of handlers) expect(Reflect.getMetadata(IS_PUBLIC_KEY, proto[n])).toBeUndefined();
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, CobrancaNotasTitulosController)).toBeUndefined();

    const svc = {
      notasPorTitulos: jest.fn().mockResolvedValue({ titulos: [], avisoNfe: null }),
      resumoSemNota: jest.fn().mockResolvedValue({ total: 0 }),
    };
    const controller = new CobrancaNotasTitulosController(svc as any);
    const dto = { idcontasReceber: [1, 2] } as NotasPorTitulosDto;
    await (controller as any)[porCaminho.get("notas/por-titulos") as string](dto);
    expect(svc.notasPorTitulos).toHaveBeenCalledWith([1, 2]);
    await (controller as any)[porCaminho.get("notas/sem-nota/resumo") as string]();
    expect(svc.resumoSemNota).toHaveBeenCalledTimes(1);
  });

  it("M1 o modulo registra controller e servico e mantem os anteriores", () => {
    const controllers = Reflect.getMetadata("controllers", CobrancaModule) as unknown[];
    const providers = Reflect.getMetadata("providers", CobrancaModule) as unknown[];
    expect(controllers).toContain(CobrancaNotasTitulosController);
    expect(controllers).toContain(CobrancaNotasController);
    expect(providers).toContain(CobrancaNotasTitulosService);
  });
});
