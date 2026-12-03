import fs from "node:fs";
import path from "node:path";

import {
  FONTE_ADN,
  FONTE_ADN_TOMADOR,
  NfseAdnImportacaoService,
  TAMANHO_MAXIMO_XML_BYTES,
  TIPOS_EVENTO_CANCELAMENTO,
} from "./nfse-adn-importacao.service";

jest.mock("nfse-node/cliente", () => ({ criarClienteSefin: jest.fn() }), { virtual: true });

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { criarClienteSefin } = require("nfse-node/cliente") as { criarClienteSefin: jest.Mock };

const XML_239 = fs.readFileSync(path.join(__dirname, "__fixtures__", "nfse-nacional-239.xml"), "utf8");
const CHAVE_239 = "35204001262391927000157000000000023926082610841077";
const ALVO = "62391927000157";

function makeService() {
  const prisma = {
    nfseEmitida: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn(), update: jest.fn() },
    notaEntrada: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
      update: jest.fn(),
    },
    dfeSincronizacao: { findUnique: jest.fn().mockResolvedValue(null), upsert: jest.fn() },
    nfseEventoAdn: {
      upsert: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
    },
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

/** Chamadas de upsert de cursor (com ultimoNsu) de uma fonte. */
function upsertDe(prisma: any, fonte: string) {
  return prisma.dfeSincronizacao.upsert.mock.calls.filter(
    (c: any[]) => c[0].where.fonte === fonte && c[0].update.ultimoNsu !== undefined,
  );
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
    const up = upsertDe(prisma, FONTE_ADN)[0][0];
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

    expect(upsertDe(prisma, FONTE_ADN)[0][0].update.ultimoNsu).toBe(BigInt(12));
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

// ---------------------------------------------------------------------------
// Laco completo, dedupe e cursor (tarefa 2)
// ---------------------------------------------------------------------------
const DIA = 24 * 60 * 60 * 1000;

function xmlComNumero(numero: string, chave: string, dataIso: string, valor = "10.00"): string {
  return XML_239.replace(/<nNFSe>239<\/nNFSe>/, `<nNFSe>${numero}</nNFSe>`)
    .replace(CHAVE_239, chave)
    .replace(/<dhProc>[^<]*<\/dhProc>/, `<dhProc>${dataIso}</dhProc>`)
    .replace(/<vServ>[^<]*<\/vServ>/, `<vServ>${valor}</vServ>`);
}

function chaveFalsa(n: number): string {
  return String(n).padStart(50, "0");
}

/** nfseEmitida em memoria + findFirst que avalia so os filtros usados pelo importador. */
function nfseEmitidaComLinhas(linhas: Array<Record<string, any>>) {
  const findFirst = jest.fn(async ({ where }: { where: Record<string, any> }) => {
    return (
      linhas.find((l) => {
        if (typeof where.chaveAcesso === "string") return l.chaveAcesso === where.chaveAcesso;
        if (where.numeroNfse !== undefined) {
          if (l.numeroNfse !== where.numeroNfse) return false;
          if (where.chaveAcesso === null && l.chaveAcesso != null) return false;
          const t = l.dataEmissao.getTime();
          return t >= where.dataEmissao.gte.getTime() && t <= where.dataEmissao.lte.getTime();
        }
        return false;
      }) ?? null
    );
  });
  return { findFirst, create: jest.fn(), update: jest.fn() };
}

describe("NfseAdnImportacaoService.importar - laco, dedupe e cursor", () => {
  let cliente: { baixarDfe: jest.Mock };

  beforeEach(() => {
    cliente = { baixarDfe: jest.fn() };
    criarClienteSefin.mockReset();
    criarClienteSefin.mockReturnValue(cliente);
  });

  /** Chamadas de upsert que mexem no cursor (update com ultimoNsu), ignorando as de estado/erro. */
  const upsertsDeCursor = (prisma: any) => upsertDe(prisma, FONTE_ADN);

  it("dois lotes e depois E2220: para por E2220 e o cursor final e o ultimo NSU", async () => {
    const { service, prisma } = makeService();
    cliente.baixarDfe
      .mockResolvedValueOnce({
        statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
        documentos: [{ nsu: 3, tipoDocumento: "NFSE", xml: xmlComNumero("1", chaveFalsa(1), "2026-01-10T10:00:00-03:00") }],
      })
      .mockResolvedValueOnce({
        statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
        documentos: [{ nsu: 9, tipoDocumento: "NFSE", xml: xmlComNumero("2", chaveFalsa(2), "2026-01-11T10:00:00-03:00") }],
      })
      .mockRejectedValueOnce(e2220());

    const resumo = await service.importar();

    expect(resumo.parouPor).toBe("E2220");
    expect(resumo.lotes).toBe(2);
    expect(resumo.prestadorCriadas).toBe(2);
    expect(resumo.ultimoNsu).toBe(9);
    expect(cliente.baixarDfe.mock.calls.map((c) => c[0])).toEqual([0, 4, 10]);
    const cursores = upsertsDeCursor(prisma);
    expect(cursores).toHaveLength(2);
    expect(cursores[1][0].update.ultimoNsu).toBe(BigInt(9));
    // resumo persistido ao final
    const ultimo = prisma.dfeSincronizacao.upsert.mock.calls.at(-1)[0];
    expect(ultimo.update.ultimoErro).toBeNull();
    expect(ultimo.update.ultimoResumo).toMatchObject({ lotes: 2, parouPor: "E2220" });
  });

  it("falha ao gravar no lote 2: cursor fica no lote 1, ultimoErro persistido sem PEM e excecao relancada", async () => {
    const { service, prisma } = makeService();
    cliente.baixarDfe
      .mockResolvedValueOnce({
        statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
        documentos: [{ nsu: 3, tipoDocumento: "NFSE", xml: xmlComNumero("1", chaveFalsa(1), "2026-01-10T10:00:00-03:00") }],
      })
      .mockResolvedValueOnce({
        statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
        documentos: [{ nsu: 9, tipoDocumento: "NFSE", xml: xmlComNumero("2", chaveFalsa(2), "2026-01-11T10:00:00-03:00") }],
      });
    const longo = "falha " + "x".repeat(400) + " -----BEGIN PRIVATE KEY----- segredo";
    prisma.nfseEmitida.create.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error(longo));

    await expect(service.importar()).rejects.toThrow("falha");

    const cursores = upsertsDeCursor(prisma);
    expect(cursores).toHaveLength(1);
    expect(cursores[0][0].update.ultimoNsu).toBe(BigInt(3));
    const registro = prisma.dfeSincronizacao.upsert.mock.calls.at(-1)[0];
    expect(registro.update.ultimoErro.length).toBeLessThanOrEqual(300);
    expect(registro.update.ultimoErro).not.toContain("BEGIN");
    expect(registro.update.ultimoErro).not.toContain("segredo");
  });

  it("releitura com a mesma chave: completa so campos nulos; sem lacunas conta ja existente", async () => {
    const { service, prisma } = makeService();
    const linhas = [
      { id: 1, numeroNfse: "239", chaveAcesso: CHAVE_239, xmlNacional: null, tomadorDocumento: null, tomadorNome: null, dataEmissao: new Date("2026-08-27T17:16:31-03:00") },
      { id: 2, numeroNfse: "300", chaveAcesso: chaveFalsa(300), xmlNacional: "<x/>", tomadorDocumento: "1", tomadorNome: "N", dataEmissao: new Date("2026-08-28T10:00:00-03:00") },
    ];
    (prisma as any).nfseEmitida = nfseEmitidaComLinhas(linhas);
    cliente.baixarDfe
      .mockResolvedValueOnce({
        statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
        documentos: [
          { nsu: 1, tipoDocumento: "NFSE", xml: XML_239 },
          { nsu: 2, tipoDocumento: "NFSE", xml: xmlComNumero("300", chaveFalsa(300), "2026-08-28T10:00:00-03:00") },
        ],
      })
      .mockRejectedValueOnce(e2220());

    const resumo = await service.importar();

    expect(resumo.prestadorCriadas).toBe(0);
    expect(resumo.prestadorAtualizadas).toBe(1);
    expect(resumo.prestadorJaExistentes).toBe(1);
    const nfse = (prisma as any).nfseEmitida;
    expect(nfse.create).not.toHaveBeenCalled();
    expect(nfse.update).toHaveBeenCalledTimes(1);
    const upd = nfse.update.mock.calls[0][0];
    expect(upd.where).toEqual({ id: 1 });
    expect(Object.keys(upd.data).sort()).toEqual(["tomadorDocumento", "tomadorNome", "xmlNacional"]);
  });

  it("match por numero: linha sem chave com data a 2 dias recebe a chave; a 10 dias cria nova", async () => {
    const base = new Date("2026-08-27T17:16:31-03:00");
    const mkLinha = (dias: number) => ({
      id: 5,
      numeroNfse: "239",
      chaveAcesso: null,
      xmlNacional: null,
      tomadorDocumento: null,
      tomadorNome: null,
      dataEmissao: new Date(base.getTime() - dias * DIA),
    });

    // 2 dias: casa
    let ctx = makeService();
    (ctx.prisma as any).nfseEmitida = nfseEmitidaComLinhas([mkLinha(2)]);
    cliente.baixarDfe
      .mockResolvedValueOnce({ statusProcessamento: "DOCUMENTOS_LOCALIZADOS", documentos: [{ nsu: 1, tipoDocumento: "NFSE", xml: XML_239 }] })
      .mockRejectedValueOnce(e2220());
    await ctx.service.importar();
    expect((ctx.prisma as any).nfseEmitida.create).not.toHaveBeenCalled();
    const upd = (ctx.prisma as any).nfseEmitida.update.mock.calls[0][0];
    expect(upd.where).toEqual({ id: 5 });
    expect(upd.data.chaveAcesso).toBe(CHAVE_239);
    expect(upd.data.xmlNacional).toBe(XML_239);

    // 10 dias: nao casa, cria linha nova
    ctx = makeService();
    (ctx.prisma as any).nfseEmitida = nfseEmitidaComLinhas([mkLinha(10)]);
    cliente.baixarDfe
      .mockResolvedValueOnce({ statusProcessamento: "DOCUMENTOS_LOCALIZADOS", documentos: [{ nsu: 1, tipoDocumento: "NFSE", xml: XML_239 }] })
      .mockRejectedValueOnce(e2220());
    const resumo = await ctx.service.importar();
    expect((ctx.prisma as any).nfseEmitida.update).not.toHaveBeenCalled();
    expect((ctx.prisma as any).nfseEmitida.create).toHaveBeenCalledTimes(1);
    expect(resumo.prestadorCriadas).toBe(1);
  });

  it("lote vazio ou NENHUM_DOCUMENTO_LOCALIZADO para com SEM_DOCUMENTOS", async () => {
    const { service } = makeService();
    cliente.baixarDfe.mockResolvedValueOnce({ statusProcessamento: "NENHUM_DOCUMENTO_LOCALIZADO", documentos: [] });
    const resumo = await service.importar();
    expect(resumo.parouPor).toBe("SEM_DOCUMENTOS");
    expect(resumo.lotes).toBe(1);
  });

  it("lote cujo maior NSU nao supera o cursor para com SEM_PROGRESSO", async () => {
    const { service, prisma } = makeService();
    prisma.dfeSincronizacao.findUnique.mockResolvedValue({ ultimoNsu: BigInt(50) });
    cliente.baixarDfe.mockResolvedValueOnce({
      statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
      documentos: [{ nsu: 40, tipoDocumento: "EVENTO", xml: "<evt/>" }],
    });
    const resumo = await service.importar();
    expect(resumo.parouPor).toBe("SEM_PROGRESSO");
    expect(cliente.baixarDfe).toHaveBeenCalledTimes(1);
    expect(cliente.baixarDfe).toHaveBeenCalledWith(51, { cnpjConsulta: ALVO });
    expect(upsertsDeCursor(prisma)).toHaveLength(0);
  });

  it("100 lotes cheios param com LIMITE_LOTES", async () => {
    const { service } = makeService();
    let n = 0;
    cliente.baixarDfe.mockImplementation(async () => {
      n += 1;
      return { statusProcessamento: "DOCUMENTOS_LOCALIZADOS", documentos: [{ nsu: n, tipoDocumento: "EVENTO", xml: "<evt/>" }] };
    });
    const resumo = await service.importar();
    expect(resumo.parouPor).toBe("LIMITE_LOTES");
    expect(resumo.lotes).toBe(100);
    expect(resumo.ultimoNsu).toBe(100);
  });

  it("XML ausente, maior que 5 MiB, sem numero ou sem valor conta invalidos e nao cria linha", async () => {
    const { service, prisma } = makeService();
    const gigante = "a".repeat(5 * 1024 * 1024 + 1);
    cliente.baixarDfe
      .mockResolvedValueOnce({
        statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
        documentos: [
          { nsu: 1, tipoDocumento: "NFSE" },
          { nsu: 2, tipoDocumento: "NFSE", xml: gigante },
          { nsu: 3, tipoDocumento: "NFSE", xml: XML_239.replace(/<nNFSe>239<\/nNFSe>/, "") },
          { nsu: 4, tipoDocumento: "NFSE", xml: XML_239.replace(/<vServ>[^<]*<\/vServ>/, "").replace(/<vLiq>[^<]*<\/vLiq>/, "") },
        ],
      })
      .mockRejectedValueOnce(e2220());
    const resumo = await service.importar();
    expect(resumo.invalidos).toBe(4);
    expect(prisma.nfseEmitida.create).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Eventos de cancelamento (60-03)
// ---------------------------------------------------------------------------
function xmlEventoCancelamento(chave: string, dhEvento = "2026-11-30T10:00:00-03:00", marcador = true): string {
  return (
    "<evento><infEvento><dhProc>2026-11-30T14:00:00Z</dhProc><pedRegEvento><infPedReg>" +
    `<dhEvento>${dhEvento}</dhEvento><chNFSe>${chave}</chNFSe>` +
    (marcador ? "<e101101><xDesc>Cancelamento de NFS-e</xDesc><cMotivo>1</cMotivo></e101101>" : "<e105102><xDesc>Confirmacao</xDesc></e105102>") +
    "</infPedReg></pedRegEvento></infEvento></evento>"
  );
}

/** Prisma em memoria so com o que o tratamento de eventos usa (sem nfseEmitida.delete de proposito). */
function prismaComEventos(
  notas: Array<Record<string, any>> = [],
  titulos: Array<{ nfseEmitidaId: number }> = [],
  entradas: Array<Record<string, any>> = [],
) {
  const eventos = new Map<string, Record<string, any>>();
  const chaveNsu = (n: bigint | number) => String(n);
  const prisma: Record<string, any> = {
    nfseEmitida: {
      findFirst: jest.fn(async ({ where }: any) =>
        typeof where.chaveAcesso === "string" ? (notas.find((n) => n.chaveAcesso === where.chaveAcesso) ?? null) : null,
      ),
      findMany: jest.fn(async ({ where }: any) => notas.filter((n) => n.chaveAcesso === where.chaveAcesso)),
      create: jest.fn(async ({ data }: any) => {
        const n = { id: notas.length + 1, canceladaEm: null, ...data };
        notas.push(n);
        return n;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        Object.assign(notas.find((n) => n.id === where.id)!, data);
      }),
    },
    nfseEmitidaTitulo: {
      deleteMany: jest.fn(async ({ where }: any) => {
        const ids: number[] = where.nfseEmitidaId.in;
        let count = 0;
        for (let i = titulos.length - 1; i >= 0; i--) {
          if (ids.includes(titulos[i].nfseEmitidaId)) {
            titulos.splice(i, 1);
            count++;
          }
        }
        return { count };
      }),
    },
    nfseEventoAdn: {
      upsert: jest.fn(async ({ where, create }: any) => {
        if (!eventos.has(chaveNsu(where.nsu))) eventos.set(chaveNsu(where.nsu), { ...create });
      }),
      findMany: jest.fn(async () =>
        [...eventos.values()].filter((e) => e.aplicadoEm == null).sort((a, b) => Number(a.nsu - b.nsu)),
      ),
      update: jest.fn(async ({ where, data }: any) => {
        Object.assign(eventos.get(chaveNsu(where.nsu))!, data);
      }),
      count: jest.fn(async () => [...eventos.values()].filter((e) => e.aplicadoEm == null).length),
    },
    notaEntrada: {
      findMany: jest.fn(async ({ where }: any) => entradas.filter((n) => n.chaveAcesso === where.chaveAcesso)),
      findUnique: jest.fn(async ({ where }: any) => entradas.find((n) => n.chaveAcesso === where.chaveAcesso) ?? null),
      create: jest.fn(async ({ data }: any) => {
        const n = { id: entradas.length + 1, canceladaEm: null, ...data };
        entradas.push(n);
        return n;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        Object.assign(entradas.find((n) => n.id === where.id)!, data);
      }),
    },
    dfeSincronizacao: { findUnique: jest.fn().mockResolvedValue(null), upsert: jest.fn() },
  };
  prisma.$transaction = jest.fn(async (cb: (tx: any) => Promise<unknown>) => cb(prisma));
  return { prisma, notas, titulos, eventos, entradas };
}

function serviceCom(prisma: Record<string, any>) {
  const { service } = makeService();
  (service as any).prisma = prisma;
  return service;
}

describe("NfseAdnImportacaoService.importar - eventos de cancelamento", () => {
  let cliente: { baixarDfe: jest.Mock };

  beforeEach(() => {
    cliente = { baixarDfe: jest.fn() };
    criarClienteSefin.mockReset();
    criarClienteSefin.mockReturnValue(cliente);
  });

  const loteComNotaECancelamento = () => ({
    statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
    documentos: [
      { nsu: 1, chaveAcesso: CHAVE_239, tipoDocumento: "NFSE", xml: XML_239 },
      { nsu: 2, chaveAcesso: CHAVE_239, tipoDocumento: "EVENTO", tipoEvento: "CANCELAMENTO", xml: xmlEventoCancelamento(CHAVE_239) },
    ],
  });

  it("exporta os quatro tipos de cancelamento do nfse-node", () => {
    expect([...TIPOS_EVENTO_CANCELAMENTO].sort()).toEqual(
      ["CANCELAMENTO", "CANCELAMENTO_DEFERIDO_ANALISE_FISCAL", "CANCELAMENTO_POR_OFICIO", "CANCELAMENTO_POR_SUBSTITUICAO"].sort(),
    );
  });

  it("NFS-e seguida de EVENTO CANCELAMENTO: marca canceladaEm, libera os titulos e nao apaga a nota", async () => {
    const ctx = prismaComEventos([], [{ nfseEmitidaId: 1 }, { nfseEmitidaId: 1 }, { nfseEmitidaId: 99 }]);
    cliente.baixarDfe.mockResolvedValueOnce(loteComNotaECancelamento()).mockRejectedValueOnce(e2220());

    const resumo = await serviceCom(ctx.prisma).importar();

    expect(ctx.notas).toHaveLength(1);
    expect(ctx.notas[0].canceladaEm).toEqual(new Date("2026-11-30T10:00:00-03:00"));
    expect(ctx.titulos).toEqual([{ nfseEmitidaId: 99 }]);
    expect(ctx.eventos.get("2")).toMatchObject({ chaveNfse: CHAVE_239, tipoEvento: "CANCELAMENTO" });
    expect(ctx.eventos.get("2")!.aplicadoEm).toBeInstanceOf(Date);
    expect(resumo).toMatchObject({
      eventosCancelamento: 1,
      eventosIgnorados: 0,
      eventosInvalidos: 0,
      canceladasAplicadas: 1,
      titulosLiberados: 2,
      eventosPendentes: 0,
    });
    expect(resumo.outrosDocumentos).toBe(0);
  });

  it("evento antes da nota fica pendente e e aplicado numa execucao posterior", async () => {
    const ctx = prismaComEventos([], [{ nfseEmitidaId: 1 }]);
    const service = serviceCom(ctx.prisma);

    cliente.baixarDfe
      .mockResolvedValueOnce({
        statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
        documentos: [{ nsu: 2, chaveAcesso: CHAVE_239, tipoDocumento: "EVENTO", tipoEvento: "CANCELAMENTO", xml: xmlEventoCancelamento(CHAVE_239) }],
      })
      .mockRejectedValueOnce(e2220());
    const primeiro = await service.importar();
    expect(primeiro.eventosPendentes).toBe(1);
    expect(primeiro.canceladasAplicadas).toBe(0);
    expect(ctx.eventos.get("2")!.aplicadoEm).toBeUndefined();

    cliente.baixarDfe
      .mockResolvedValueOnce({
        statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
        documentos: [{ nsu: 3, chaveAcesso: CHAVE_239, tipoDocumento: "NFSE", xml: XML_239 }],
      })
      .mockRejectedValueOnce(e2220());
    const segundo = await service.importar();
    expect(segundo.canceladasAplicadas).toBe(1);
    expect(segundo.titulosLiberados).toBe(1);
    expect(segundo.eventosPendentes).toBe(0);
    expect(ctx.notas[0].canceladaEm).toEqual(new Date("2026-11-30T10:00:00-03:00"));
  });

  it("rodar o mesmo lote duas vezes nao duplica evento nem reaplica", async () => {
    const ctx = prismaComEventos([], [{ nfseEmitidaId: 1 }]);
    const service = serviceCom(ctx.prisma);

    cliente.baixarDfe.mockResolvedValueOnce(loteComNotaECancelamento()).mockRejectedValueOnce(e2220());
    await service.importar();
    const canceladaEm = ctx.notas[0].canceladaEm;

    cliente.baixarDfe.mockResolvedValueOnce(loteComNotaECancelamento()).mockRejectedValueOnce(e2220());
    const segundo = await service.importar();

    expect(ctx.eventos.size).toBe(1);
    expect(ctx.notas).toHaveLength(1);
    expect(ctx.notas[0].canceladaEm).toBe(canceladaEm);
    expect(segundo.canceladasAplicadas).toBe(0);
    expect(segundo.titulosLiberados).toBe(0);
    expect(segundo.eventosPendentes).toBe(0);
  });

  it("eventos que nao sao cancelamento sao ignorados; sem tipoEvento vale o marcador e101101; chave invalida e invalido", async () => {
    const ctx = prismaComEventos();
    cliente.baixarDfe
      .mockResolvedValueOnce({
        statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
        documentos: [
          { nsu: 1, tipoDocumento: "EVENTO", tipoEvento: "CONFIRMACAO_TOMADOR", chaveAcesso: CHAVE_239, xml: xmlEventoCancelamento(CHAVE_239, undefined, false) },
          { nsu: 2, tipoDocumento: "EVENTO", chaveAcesso: CHAVE_239, xml: xmlEventoCancelamento(CHAVE_239, undefined, false) },
          { nsu: 3, tipoDocumento: "EVENTO", chaveAcesso: CHAVE_239, xml: xmlEventoCancelamento(CHAVE_239) },
          { nsu: 4, tipoDocumento: "EVENTO", tipoEvento: "CANCELAMENTO", chaveAcesso: "X", xml: xmlEventoCancelamento("123") },
          // chave do evento ausente no XML: cai na chaveAcesso do documento
          { nsu: 5, tipoDocumento: "EVENTO", tipoEvento: "CANCELAMENTO_POR_OFICIO", chaveAcesso: chaveFalsa(5), xml: "<evento><e101101/></evento>" },
        ],
      })
      .mockRejectedValueOnce(e2220());

    const resumo = await serviceCom(ctx.prisma).importar();

    expect(resumo.eventosIgnorados).toBe(2);
    expect(resumo.eventosInvalidos).toBe(1);
    expect(resumo.eventosCancelamento).toBe(2);
    expect([...ctx.eventos.keys()].sort()).toEqual(["3", "5"]);
    expect(ctx.eventos.get("3")!.tipoEvento).toBe("CANCELAMENTO");
    expect(ctx.eventos.get("5")!.chaveNfse).toBe(chaveFalsa(5));
    expect(resumo.eventosPendentes).toBe(2);
  });

  it("falha ao gravar o evento nao avanca o cursor", async () => {
    const ctx = prismaComEventos();
    ctx.prisma.nfseEventoAdn.upsert.mockRejectedValueOnce(new Error("db caiu"));
    cliente.baixarDfe.mockResolvedValueOnce(loteComNotaECancelamento());

    await expect(serviceCom(ctx.prisma).importar()).rejects.toThrow("db caiu");

    expect(upsertDe(ctx.prisma, FONTE_ADN)).toHaveLength(0);
    expect(upsertDe(ctx.prisma, FONTE_ADN_TOMADOR)).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Notas de entrada (60-07): somos TOMADOR; cursor proprio do tomador
// ---------------------------------------------------------------------------
const CHAVE_ENTRADA = "35204011111111000111550010000000771000000771000000";

/** XML em que o emitente e outro CNPJ e o tomador (toma) e o alvo. */
function xmlTomador(numero = "77", chave = CHAVE_ENTRADA): string {
  return xmlComNumero(numero, chave, "2026-09-10T10:00:00-03:00", "250.00")
    .replace("<emit><CNPJ>62391927000157</CNPJ>", "<emit><CNPJ>11111111000111</CNPJ>")
    .replace(/(<toma>\s*)<CNPJ>[^<]*<\/CNPJ>/, `$1<CNPJ>${ALVO}</CNPJ>`);
}

describe("NfseAdnImportacaoService.importar - notas de entrada (tomador)", () => {
  let cliente: { baixarDfe: jest.Mock };

  beforeEach(() => {
    cliente = { baixarDfe: jest.fn() };
    criarClienteSefin.mockReset();
    criarClienteSefin.mockReturnValue(cliente);
  });

  it("a fixture de tomador realmente tem emitente externo e tomador alvo", () => {
    const xml = xmlTomador();
    expect(xml).toContain("<emit><CNPJ>11111111000111</CNPJ>");
    expect(xml).toMatch(new RegExp(`<toma>\\s*<CNPJ>${ALVO}</CNPJ>`));
  });

  it("documento em que somos tomador cria UMA NotaEntrada e reimportar nao duplica", async () => {
    const ctx = prismaComEventos();
    const service = serviceCom(ctx.prisma);
    const doc = { nsu: 5, chaveAcesso: CHAVE_ENTRADA, tipoDocumento: "NFSE", xml: xmlTomador() };

    cliente.baixarDfe.mockResolvedValueOnce({ statusProcessamento: "DOCUMENTOS_LOCALIZADOS", documentos: [doc] }).mockRejectedValueOnce(e2220());
    const primeiro = await service.importar();

    expect(ctx.entradas).toHaveLength(1);
    expect(ctx.entradas[0]).toMatchObject({
      tipo: "nfse",
      origem: "adn",
      chaveAcesso: CHAVE_ENTRADA,
      numero: "77",
      emitenteDocumento: "11111111000111",
      valorTotal: 250,
      xmlCompleto: true,
      nsu: BigInt(5),
    });
    expect(ctx.entradas[0].xml).toBe(doc.xml);
    expect(ctx.entradas[0].dataEmissao).toEqual(new Date("2026-09-10T10:00:00-03:00"));
    expect(primeiro).toMatchObject({ entradasCriadas: 1, entradasJaExistentes: 0, outrosDocumentos: 0, prestadorCriadas: 0 });
    expect(ctx.notas).toHaveLength(0);

    cliente.baixarDfe.mockResolvedValueOnce({ statusProcessamento: "DOCUMENTOS_LOCALIZADOS", documentos: [doc] }).mockRejectedValueOnce(e2220());
    const segundo = await service.importar();
    expect(ctx.entradas).toHaveLength(1);
    expect(ctx.prisma.notaEntrada.create).toHaveBeenCalledTimes(1);
    expect(ctx.prisma.notaEntrada.update).not.toHaveBeenCalled();
    expect(segundo).toMatchObject({ entradasCriadas: 0, entradasJaExistentes: 1 });
  });

  it("emitente alvo continua sendo prestador; terceiros sem relacao e chave invalida seguem as regras", async () => {
    const ctx = prismaComEventos();
    const terceiros = XML_239.replace("<emit><CNPJ>62391927000157</CNPJ>", "<emit><CNPJ>11111111000111</CNPJ>");
    cliente.baixarDfe
      .mockResolvedValueOnce({
        statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
        documentos: [
          { nsu: 1, chaveAcesso: CHAVE_239, tipoDocumento: "NFSE", xml: XML_239 },
          { nsu: 2, chaveAcesso: "X", tipoDocumento: "NFSE", xml: terceiros },
          { nsu: 3, chaveAcesso: "curta", tipoDocumento: "NFSE", xml: xmlTomador("78", "curta") },
        ],
      })
      .mockRejectedValueOnce(e2220());
    const resumo = await serviceCom(ctx.prisma).importar();
    expect(resumo.prestadorCriadas).toBe(1);
    expect(resumo.outrosDocumentos).toBe(1);
    expect(resumo.invalidos).toBe(1);
    expect(resumo.entradasCriadas).toBe(0);
    expect(ctx.entradas).toHaveLength(0);
  });

  it("XML de tomador acima de 5 MiB: linha criada sem texto e xmlCompleto false", async () => {
    const ctx = prismaComEventos();
    const grande = xmlTomador().replace("</infNFSe>", `<pad>${"a".repeat(TAMANHO_MAXIMO_XML_BYTES)}</pad></infNFSe>`);
    cliente.baixarDfe
      .mockResolvedValueOnce({ statusProcessamento: "DOCUMENTOS_LOCALIZADOS", documentos: [{ nsu: 1, chaveAcesso: CHAVE_ENTRADA, tipoDocumento: "NFSE", xml: grande }] })
      .mockRejectedValueOnce(e2220());
    const resumo = await serviceCom(ctx.prisma).importar();
    expect(ctx.entradas).toHaveLength(1);
    expect(ctx.entradas[0].xml).toBeNull();
    expect(ctx.entradas[0].xmlCompleto).toBe(false);
    expect(resumo.entradasCriadas).toBe(1);
  });

  it("evento de cancelamento marca canceladaEm em NotaEntrada, nunca apaga, e evento sem nota fica pendente", async () => {
    const ctx = prismaComEventos();
    cliente.baixarDfe
      .mockResolvedValueOnce({
        statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
        documentos: [
          { nsu: 1, chaveAcesso: CHAVE_ENTRADA, tipoDocumento: "NFSE", xml: xmlTomador() },
          { nsu: 2, chaveAcesso: CHAVE_ENTRADA, tipoDocumento: "EVENTO", tipoEvento: "CANCELAMENTO", xml: xmlEventoCancelamento(CHAVE_ENTRADA) },
          { nsu: 3, chaveAcesso: chaveFalsa(9), tipoDocumento: "EVENTO", tipoEvento: "CANCELAMENTO", xml: xmlEventoCancelamento(chaveFalsa(9)) },
        ],
      })
      .mockRejectedValueOnce(e2220());
    const resumo = await serviceCom(ctx.prisma).importar();
    expect(ctx.entradas[0].canceladaEm).toEqual(new Date("2026-11-30T10:00:00-03:00"));
    expect(ctx.eventos.get("2")!.aplicadoEm).toBeInstanceOf(Date);
    expect(ctx.eventos.get("3")!.aplicadoEm).toBeUndefined();
    expect(resumo).toMatchObject({ entradasCanceladas: 1, canceladasAplicadas: 0, eventosPendentes: 1 });
    expect((ctx.prisma.notaEntrada as any).delete).toBeUndefined();
    expect((ctx.prisma.nfseEmitida as any).delete).toBeUndefined();
  });

  it("evento cuja chave existe nas duas tabelas marca as duas", async () => {
    const ctx = prismaComEventos(
      [{ id: 1, chaveAcesso: CHAVE_ENTRADA, canceladaEm: null }],
      [],
      [{ id: 1, chaveAcesso: CHAVE_ENTRADA, canceladaEm: null }],
    );
    cliente.baixarDfe
      .mockResolvedValueOnce({
        statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
        documentos: [{ nsu: 2, chaveAcesso: CHAVE_ENTRADA, tipoDocumento: "EVENTO", tipoEvento: "CANCELAMENTO", xml: xmlEventoCancelamento(CHAVE_ENTRADA) }],
      })
      .mockRejectedValueOnce(e2220());
    const resumo = await serviceCom(ctx.prisma).importar();
    expect(ctx.notas[0].canceladaEm).toBeInstanceOf(Date);
    expect(ctx.entradas[0].canceladaEm).toBeInstanceOf(Date);
    expect(resumo).toMatchObject({ canceladasAplicadas: 1, entradasCanceladas: 1, eventosPendentes: 0 });
  });
});

describe("NfseAdnImportacaoService.importar - cursor proprio do tomador", () => {
  let cliente: { baixarDfe: jest.Mock };

  beforeEach(() => {
    cliente = { baixarDfe: jest.fn() };
    criarClienteSefin.mockReset();
    criarClienteSefin.mockReturnValue(cliente);
  });

  function comCursores(ctx: ReturnType<typeof prismaComEventos>, prestador: number | null, tomador: number | null) {
    ctx.prisma.dfeSincronizacao.findUnique.mockImplementation(async ({ where }: any) => {
      const v = where.fonte === FONTE_ADN ? prestador : where.fonte === FONTE_ADN_TOMADOR ? tomador : null;
      return v == null ? null : { fonte: where.fonte, ultimoNsu: BigInt(v) };
    });
  }

  it("ZERO LINHAS de tomador com prestador em 500: parte do NSU 0, captura tomador antigo e nao rebobina o prestador", async () => {
    const ctx = prismaComEventos([
      { id: 1, chaveAcesso: CHAVE_239, canceladaEm: null, numeroNfse: "239", xmlNacional: XML_239, tomadorDocumento: "1", tomadorNome: "N" },
    ]);
    comCursores(ctx, 500, null);
    cliente.baixarDfe
      .mockResolvedValueOnce({
        statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
        documentos: [
          { nsu: 10, chaveAcesso: CHAVE_239, tipoDocumento: "NFSE", xml: XML_239 },
          { nsu: 20, chaveAcesso: CHAVE_ENTRADA, tipoDocumento: "NFSE", xml: xmlTomador() },
        ],
      })
      .mockResolvedValueOnce({
        statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
        ultimoNsu: 600,
        documentos: [{ nsu: 600, tipoDocumento: "EVENTO", xml: "<evt/>" }],
      })
      .mockRejectedValueOnce(e2220());

    const resumo = await serviceCom(ctx.prisma).importar();

    expect(cliente.baixarDfe.mock.calls.map((c) => c[0])).toEqual([0, 21, 601]);
    expect(resumo.tomadorCursorCriado).toBe(true);
    expect(resumo.prestadorJaExistentes).toBe(1);
    expect(ctx.notas).toHaveLength(1);
    expect(ctx.entradas).toHaveLength(1);

    // o cursor do prestador nunca recebe valor menor que 500
    for (const c of upsertDe(ctx.prisma, FONTE_ADN)) {
      expect(Number(c[0].update.ultimoNsu)).toBeGreaterThanOrEqual(500);
    }
    const tomador = upsertDe(ctx.prisma, FONTE_ADN_TOMADOR);
    expect(tomador.length).toBeGreaterThan(0);
    expect(tomador[0][0].create).toMatchObject({ fonte: FONTE_ADN_TOMADOR });
    expect(tomador.at(-1)[0].update.ultimoNsu).toBe(BigInt(600));
    expect(upsertDe(ctx.prisma, FONTE_ADN).at(-1)[0].update.ultimoNsu).toBe(BigInt(600));
  });

  it("os dois cursores em 500: leitura normal a partir do NSU 501 e tomadorCursorCriado false", async () => {
    const ctx = prismaComEventos();
    comCursores(ctx, 500, 500);
    cliente.baixarDfe.mockRejectedValueOnce(e2220());
    const resumo = await serviceCom(ctx.prisma).importar();
    expect(cliente.baixarDfe.mock.calls.map((c) => c[0])).toEqual([501]);
    expect(resumo.tomadorCursorCriado).toBe(false);
  });

  it("tomador em 300 e prestador em 500: parte do NSU 301 e o prestador nunca diminui", async () => {
    const ctx = prismaComEventos();
    comCursores(ctx, 500, 300);
    cliente.baixarDfe
      .mockResolvedValueOnce({
        statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
        documentos: [{ nsu: 400, tipoDocumento: "EVENTO", xml: "<evt/>" }],
      })
      .mockRejectedValueOnce(e2220());
    await serviceCom(ctx.prisma).importar();
    expect(cliente.baixarDfe.mock.calls.map((c) => c[0])).toEqual([301, 401]);
    expect(upsertDe(ctx.prisma, FONTE_ADN)).toHaveLength(0);
    expect(upsertDe(ctx.prisma, FONTE_ADN_TOMADOR).at(-1)[0].update.ultimoNsu).toBe(BigInt(400));
  });

  it("falha no meio do lote nao move nenhum dos dois cursores", async () => {
    const ctx = prismaComEventos();
    comCursores(ctx, 500, null);
    ctx.prisma.notaEntrada.create.mockRejectedValueOnce(new Error("db caiu"));
    cliente.baixarDfe.mockResolvedValueOnce({
      statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
      documentos: [{ nsu: 20, chaveAcesso: CHAVE_ENTRADA, tipoDocumento: "NFSE", xml: xmlTomador() }],
    });
    await expect(serviceCom(ctx.prisma).importar()).rejects.toThrow("db caiu");
    expect(upsertDe(ctx.prisma, FONTE_ADN)).toHaveLength(0);
    expect(upsertDe(ctx.prisma, FONTE_ADN_TOMADOR)).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Queda de conexao com o ADN (ECONNRESET visto em producao em 2026-12-03)
// ---------------------------------------------------------------------------
describe("NfseAdnImportacaoService.importar - retentativa em falha de rede", () => {
  let cliente: { baixarDfe: jest.Mock };

  /** Mesmo formato do ErroComunicacaoSefin do nfse-node: erro do Node em `causa`. */
  const falhaRede = (code = "ECONNRESET") =>
    Object.assign(new Error("Falha de rede ao comunicar com o SEFIN Nacional."), {
      causa: Object.assign(new Error("read"), { code }),
    });
  const lote = (nsu: number) => ({
    statusProcessamento: "DOCUMENTOS_LOCALIZADOS",
    documentos: [{ nsu, chaveAcesso: CHAVE_239, tipoDocumento: "NFSE", xml: XML_239 }],
  });

  function preparar() {
    const ctx = makeService();
    const aguardar = jest.fn().mockResolvedValue(undefined);
    (ctx.service as any).aguardar = aguardar;
    return { ...ctx, aguardar };
  }

  beforeEach(() => {
    cliente = { baixarDfe: jest.fn() };
    criarClienteSefin.mockReset();
    criarClienteSefin.mockReturnValue(cliente);
  });

  it("queda de conexao e 503 sao repetidos no mesmo NSU e a importacao termina sem erro", async () => {
    const { service, prisma, aguardar } = preparar();
    cliente.baixarDfe
      .mockRejectedValueOnce(falhaRede())
      .mockRejectedValueOnce(Object.assign(new Error("HTTP 503"), { status: 503, erros: [] }))
      .mockResolvedValueOnce(lote(7))
      .mockRejectedValueOnce(e2220());

    const resumo = await service.importar();

    expect(cliente.baixarDfe.mock.calls.map((c) => c[0])).toEqual([0, 0, 0, 8]);
    expect(aguardar.mock.calls.map((c) => c[0])).toEqual([1000, 3000]);
    expect(prisma.nfseEmitida.create).toHaveBeenCalledTimes(1);
    expect(resumo).toMatchObject({ lotes: 1, parouPor: "E2220" });
  });

  it("queda persistente desiste apos 5 tentativas e grava o codigo da falha", async () => {
    const { service, prisma } = preparar();
    cliente.baixarDfe.mockRejectedValue(falhaRede());

    await expect(service.importar()).rejects.toThrow("Falha de rede");

    expect(cliente.baixarDfe).toHaveBeenCalledTimes(5);
    const ultimo = prisma.dfeSincronizacao.upsert.mock.calls.at(-1)![0];
    expect(ultimo.update.ultimoErro).toBe("Falha de rede ao comunicar com o SEFIN Nacional. (ECONNRESET)");
  });

  it("o teto de 8 retentativas vale para a importacao inteira, nao por lote", async () => {
    const { service, aguardar } = preparar();
    let chamadas = 0;
    // Cada lote cai 3 vezes antes de responder.
    cliente.baixarDfe.mockImplementation(async (nsu: number) => {
      if (++chamadas % 4 !== 0) throw falhaRede();
      return lote(nsu + 1);
    });

    await expect(service.importar()).rejects.toThrow("Falha de rede");
    expect(aguardar).toHaveBeenCalledTimes(8);
  });

  it.each([
    ["rejeicao HTTP 403", Object.assign(new Error("HTTP 403"), { status: 403, erros: [] })],
    ["certificado invalido", falhaRede("CERT_HAS_EXPIRED")],
    ["tempo limite sem causa", new Error("Tempo limite excedido")],
  ])("%s nao e repetido", async (_nome, erro) => {
    const { service, aguardar } = preparar();
    cliente.baixarDfe.mockRejectedValue(erro);

    await expect(service.importar()).rejects.toBe(erro);
    expect(cliente.baixarDfe).toHaveBeenCalledTimes(1);
    expect(aguardar).not.toHaveBeenCalled();
  });
});
