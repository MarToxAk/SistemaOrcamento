import "reflect-metadata";

import { RequestMethod, ValidationPipe } from "@nestjs/common";
import { METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";

import { CobrancaNotasController } from "./cobranca-notas.controller";
import { CobrancaNotasService, LIMITE_LISTA_NFSE } from "./cobranca-notas.service";
import { ListarNotasQueryDto } from "./dto/listar-notas.query.dto";

// Colaboradores falsos: nenhuma rede, nenhum Prisma, nenhum Athos (Fase 47, plano 03, D-01/D-09).
function montar() {
  const prisma = {
    nfseEmitida: { findMany: jest.fn() },
    cobrancaBoletoTitulo: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const cobrancaService = {};
  const athos = {
    buscarNomesClientes: jest.fn().mockResolvedValue([]),
    listarNfesEmitidas: jest.fn().mockResolvedValue([]),
    buscarTitulosDasNotas: jest.fn().mockResolvedValue([]),
  };
  const danfe = {};
  const service = new CobrancaNotasService(prisma as any, cobrancaService as any, athos as any, danfe as any);
  (service as any).logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
  return { service, prisma, athos };
}

function linhaNfse(id: number, extra: Record<string, unknown> = {}) {
  return {
    id,
    numeroNfse: String(200 + id),
    idclienteAthos: 12,
    valorServico: "150.50",
    dataEmissao: new Date("2026-11-03T15:00:00.000Z"),
    linkNfse: null,
    titulos: [{ idcontareceber: 1000 + id }],
    ...extra,
  };
}

describe("CobrancaNotasService.listarNotas - NFS-e (D-01, D-09, D-04)", () => {
  it("L1. situacao do XML (salvo/link/indisponivel), sem carregar o texto do XML", async () => {
    const { service, prisma, athos } = montar();
    prisma.nfseEmitida.findMany
      .mockResolvedValueOnce([
        linhaNfse(74),
        linhaNfse(75, { linkNfse: "https://exemplo/75" }),
        linhaNfse(76),
      ])
      .mockResolvedValueOnce([{ id: 74 }]);
    athos.buscarNomesClientes.mockResolvedValue([{ idcliente: 12, nome_cliente: "Cliente Teste" }]);

    const r = await service.listarNotas({});

    expect(r.nfse.map((n) => n.xml)).toEqual(["salvo", "link", "indisponivel"]);
    expect(r.nfse[0]).toEqual({
      tipo: "NFS-e",
      id: 74,
      numero: "274",
      idclienteAthos: 12,
      nomeCliente: "Cliente Teste",
      valor: 150.5,
      dataEmissao: "2026-11-03T15:00:00.000Z",
      titulos: [1074],
      xml: "salvo",
      origem: "sistema",
      cancelada: false,
      tomadorNome: null,
    });

    const primeira = prisma.nfseEmitida.findMany.mock.calls[0][0];
    expect(primeira.select).toBeDefined();
    expect(Object.keys(primeira.select)).not.toContain("xmlNacional");
    expect(primeira.select).toEqual(
      expect.objectContaining({ origem: true, canceladaEm: true, tomadorNome: true }),
    );
    expect(primeira.orderBy).toEqual({ dataEmissao: "desc" });
    expect(primeira.take).toBe(LIMITE_LISTA_NFSE + 1);
    expect(primeira.take).toBe(501);

    const segunda = prisma.nfseEmitida.findMany.mock.calls[1][0];
    expect(segunda.where).toEqual({ id: { in: [74, 75, 76] }, xmlNacional: { not: null } });
    expect(segunda.select).toEqual({ id: true });
  });

  it("L1b. NFS-e importada da Receita sem cliente: origem adn, cancelada e nome do tomador", async () => {
    const { service, prisma, athos } = montar();
    prisma.nfseEmitida.findMany
      .mockResolvedValueOnce([
        linhaNfse(80, {
          idclienteAthos: 0,
          origem: "adn",
          canceladaEm: new Date("2026-11-20T12:00:00.000Z"),
          tomadorNome: "ENOTEC",
        }),
        linhaNfse(81, { idclienteAthos: 0, origem: "adn", canceladaEm: null, tomadorNome: null }),
        linhaNfse(82, { origem: "qualquer", canceladaEm: undefined, tomadorNome: undefined }),
      ])
      .mockResolvedValueOnce([]);
    athos.buscarNomesClientes.mockResolvedValue([{ idcliente: 12, nome_cliente: "Cliente Teste" }]);

    const r = await service.listarNotas({});

    expect(r.nfse[0]).toEqual(
      expect.objectContaining({
        origem: "adn",
        cancelada: true,
        tomadorNome: "ENOTEC",
        nomeCliente: "ENOTEC",
        idclienteAthos: 0,
      }),
    );
    expect(r.nfse[1]).toEqual(
      expect.objectContaining({ origem: "adn", cancelada: false, tomadorNome: null, nomeCliente: "Sem cliente" }),
    );
    // Valor desconhecido de origem vira "sistema"; cliente real continua com o nome do Athos.
    expect(r.nfse[2]).toEqual(
      expect.objectContaining({ origem: "sistema", cancelada: false, tomadorNome: null, nomeCliente: "Cliente Teste" }),
    );
    expect(athos.buscarNomesClientes).toHaveBeenCalledWith([12]);
  });

  it("L2. filtros de cliente e periodo viram meia-noite de Sao Paulo", async () => {
    const { service, prisma } = montar();
    prisma.nfseEmitida.findMany.mockResolvedValue([]);

    await service.listarNotas({ idclienteAthos: 12, de: "2026-11-01", ate: "2026-11-13" });

    const where = prisma.nfseEmitida.findMany.mock.calls[0][0].where;
    expect(where.idclienteAthos).toBe(12);
    expect(where.dataEmissao.gte).toEqual(new Date("2026-11-01T03:00:00.000Z"));
    expect(where.dataEmissao.lt).toEqual(new Date("2026-11-14T03:00:00.000Z"));
  });

  it("L2b. sem filtros: where vazio; so 'de' ou so 'ate' montam um lado do intervalo", async () => {
    const { service, prisma } = montar();
    prisma.nfseEmitida.findMany.mockResolvedValue([]);

    await service.listarNotas({});
    await service.listarNotas({ de: "2026-11-01" });
    await service.listarNotas({ ate: "2026-12-31" });

    expect(prisma.nfseEmitida.findMany.mock.calls[0][0].where).toEqual({});
    expect(prisma.nfseEmitida.findMany.mock.calls[1][0].where.dataEmissao).toEqual({
      gte: new Date("2026-11-01T03:00:00.000Z"),
    });
    // Virada de ano: 31/12 -> lt 01/01 03:00Z.
    expect(prisma.nfseEmitida.findMany.mock.calls[2][0].where.dataEmissao).toEqual({
      lt: new Date("2027-01-01T03:00:00.000Z"),
    });
  });

  it("L2c. data inexistente (2026-13-45) vira BadRequestException", async () => {
    const { service } = montar();
    await expect(service.listarNotas({ de: "2026-13-45" })).rejects.toThrow("Data inválida");
  });

  it("L3. 501 linhas: devolve 500 e truncado true; a 2a consulta usa so os 500", async () => {
    const { service, prisma } = montar();
    const linhas = Array.from({ length: 501 }, (_, i) => linhaNfse(i + 1));
    prisma.nfseEmitida.findMany.mockResolvedValueOnce(linhas).mockResolvedValueOnce([]);

    const r = await service.listarNotas({});

    expect(r.nfse).toHaveLength(500);
    expect(r.truncado).toBe(true);
    expect(prisma.nfseEmitida.findMany.mock.calls[1][0].where.id.in).toHaveLength(500);
  });

  it("L3b. ate 500 linhas: truncado false", async () => {
    const { service, prisma } = montar();
    prisma.nfseEmitida.findMany
      .mockResolvedValueOnce(Array.from({ length: 500 }, (_, i) => linhaNfse(i + 1)))
      .mockResolvedValueOnce([]);

    const r = await service.listarNotas({});

    expect(r.nfse).toHaveLength(500);
    expect(r.truncado).toBe(false);
  });

  it("L4. buscarNomesClientes rejeita: nome 'Cliente #12', sem lancar", async () => {
    const { service, prisma, athos } = montar();
    prisma.nfseEmitida.findMany.mockResolvedValueOnce([linhaNfse(74)]).mockResolvedValueOnce([]);
    athos.buscarNomesClientes.mockRejectedValue(new Error("athos fora"));

    const r = await service.listarNotas({});

    expect(r.nfse[0].nomeCliente).toBe("Cliente #12");
  });

  it("L5. lista vazia: nao faz a 2a consulta de NFS-e; nfe [] e avisoNfe null", async () => {
    const { service, prisma } = montar();
    prisma.nfseEmitida.findMany.mockResolvedValueOnce([]);

    const r = await service.listarNotas({});

    expect(r).toEqual({
      nfse: [],
      nfe: [],
      truncado: false,
      truncadoNfse: false,
      truncadoNfe: false,
      avisoNfe: null,
    });
    expect(prisma.nfseEmitida.findMany).toHaveBeenCalledTimes(1);
  });
});

function notaAthos(idnota: number, extra: Record<string, unknown> = {}) {
  return {
    idnota,
    modelo: 55,
    numero: String(45000 + idnota),
    serie: 1,
    idcliente: 12,
    dataemissao: "2026-11-05",
    valor: 853.28,
    cancelada: false,
    temXml: true,
    chave: `3526${idnota}`,
    vinculadaPorTitulo: false,
    ...extra,
  };
}

describe("CobrancaNotasService.listarNotas - NF-e da tabela nota do Athos (D-01, D-04, D-05, D-06, D-15, D-18)", () => {
  it("L6. lista NF-e e NFC-e na ordem do Athos com o contrato aditivo; uma unica consulta de nomes", async () => {
    const { service, prisma, athos } = montar();
    prisma.nfseEmitida.findMany.mockResolvedValueOnce([linhaNfse(74)]).mockResolvedValueOnce([]);
    athos.listarNfesEmitidas.mockResolvedValue([
      notaAthos(701, { chave: "3526701" }),
      notaAthos(702, { modelo: 65, idcliente: 13, cancelada: true, temXml: false, serie: 2, valor: null }),
      notaAthos(703, { idcliente: null, numero: null, dataemissao: null }),
    ]);
    athos.buscarNomesClientes.mockResolvedValue([
      { idcliente: 12, nome_cliente: "Cliente Doze" },
      { idcliente: 13, nome_cliente: "Cliente Treze" },
    ]);

    const r = await service.listarNotas({});

    expect(r.nfe).toEqual([
      {
        tipo: "NF-e",
        idnota: 701,
        modelo: 55,
        cobrancaBoletoId: null,
        boletoStatus: null,
        origem: "athos",
        numero: "45701",
        serie: 1,
        chave: "3526701",
        cancelada: false,
        temXml: true,
        idclienteAthos: 12,
        nomeCliente: "Cliente Doze",
        valor: 853.28,
        dataEmissao: "2026-11-05",
        titulos: [],
        vinculadaPorTitulo: false,
      },
      expect.objectContaining({
        idnota: 702,
        modelo: 65,
        cancelada: true,
        temXml: false,
        serie: 2,
        valor: null,
        idclienteAthos: 13,
        nomeCliente: "Cliente Treze",
        origem: "athos",
      }),
      expect.objectContaining({
        idnota: 703,
        numero: null,
        dataEmissao: null,
        idclienteAthos: 0,
        nomeCliente: "Sem cliente",
      }),
    ]);
    expect(r.nfse).toHaveLength(1);
    expect(r.avisoNfe).toBeNull();
    // Uma unica consulta de nomes, com NFS-e e NF-e juntos; id 0 nao e consultado.
    expect(athos.buscarNomesClientes).toHaveBeenCalledTimes(1);
    expect([...athos.buscarNomesClientes.mock.calls[0][0]].sort()).toEqual([12, 13]);
  });

  it("L6a. sem nome no Athos: 'Cliente #id'", async () => {
    const { service, prisma, athos } = montar();
    prisma.nfseEmitida.findMany.mockResolvedValueOnce([]);
    athos.listarNfesEmitidas.mockResolvedValue([notaAthos(701)]);

    const r = await service.listarNotas({});

    expect(r.nfe[0].nomeCliente).toBe("Cliente #12");
  });

  it("L6b. filtros de cliente e periodo vao para o leitor do Athos; sem filtros so o limite 501", async () => {
    const { service, prisma, athos } = montar();
    prisma.nfseEmitida.findMany.mockResolvedValue([]);

    await service.listarNotas({ idclienteAthos: 12, de: "2026-11-01", ate: "2026-11-13" });
    await service.listarNotas({});

    expect(athos.listarNfesEmitidas).toHaveBeenNthCalledWith(1, {
      limite: 501,
      idcliente: 12,
      de: "2026-11-01",
      ate: "2026-11-13",
    });
    expect(athos.listarNfesEmitidas).toHaveBeenNthCalledWith(2, { limite: 501 });
  });

  it("L7. 501 notas: devolve 500, truncadoNfe e truncado true; exatamente 500: truncadoNfe false", async () => {
    const { service, prisma, athos } = montar();
    prisma.nfseEmitida.findMany.mockResolvedValue([]);
    athos.listarNfesEmitidas.mockResolvedValueOnce(Array.from({ length: 501 }, (_, i) => notaAthos(i + 1)));

    const r = await service.listarNotas({});

    expect(r.nfe).toHaveLength(500);
    expect(r.truncadoNfe).toBe(true);
    expect(r.truncado).toBe(true);
    expect(r.truncadoNfse).toBe(false);
    // Sem reordenar em JavaScript: a ordem do SQL e o contrato.
    expect(r.nfe.map((n) => n.idnota)).toEqual(Array.from({ length: 500 }, (_, i) => i + 1));

    athos.listarNfesEmitidas.mockResolvedValueOnce(Array.from({ length: 500 }, (_, i) => notaAthos(i + 1)));
    const r2 = await service.listarNotas({});
    expect(r2.nfe).toHaveLength(500);
    expect(r2.truncadoNfe).toBe(false);
    expect(r2.truncado).toBe(false);
  });

  it("L7b. NFS-e truncada marca truncadoNfse e truncado, sem marcar truncadoNfe", async () => {
    const { service, prisma } = montar();
    prisma.nfseEmitida.findMany
      .mockResolvedValueOnce(Array.from({ length: 501 }, (_, i) => linhaNfse(i + 1)))
      .mockResolvedValueOnce([]);

    const r = await service.listarNotas({});

    expect(r.truncadoNfse).toBe(true);
    expect(r.truncadoNfe).toBe(false);
    expect(r.truncado).toBe(true);
  });

  it("L8. Athos lanca: nfe [], avisoNfe e as NFS-e continuam na resposta", async () => {
    const { service, prisma, athos } = montar();
    prisma.nfseEmitida.findMany.mockResolvedValueOnce([linhaNfse(74)]).mockResolvedValueOnce([]);
    athos.listarNfesEmitidas.mockRejectedValue(new Error("Athos fora"));

    const r = await service.listarNotas({});

    expect(r.nfe).toEqual([]);
    expect(r.avisoNfe).toBe("Não foi possível consultar as NF-e no Athos agora.");
    expect(r.nfse).toHaveLength(1);
    expect(r.truncadoNfe).toBe(false);
  });
});

describe("CobrancaNotasService.listarNotas - titulos, boleto e numero (D-02, D-04, D-06, D-09, D-13)", () => {
  it("L10. titulos unicos e ascendentes por nota; origem boleto com o maior boleto nao cancelado; sem vinculo origem athos", async () => {
    const { service, prisma, athos } = montar();
    prisma.nfseEmitida.findMany.mockResolvedValueOnce([]);
    athos.listarNfesEmitidas.mockResolvedValue([
      notaAthos(701, { idcliente: 12 }),
      notaAthos(702, { idcliente: 12 }),
      notaAthos(703, { idcliente: 12 }),
    ]);
    athos.buscarTitulosDasNotas.mockResolvedValue([
      { idnota: 701, idcontareceber: 1364, idcliente: 12 },
      { idnota: 701, idcontareceber: 1363, idcliente: 12 },
      { idnota: 701, idcontareceber: 1363, idcliente: 12 },
      { idnota: 702, idcontareceber: 1400, idcliente: 12 },
    ]);
    prisma.cobrancaBoletoTitulo.findMany.mockResolvedValue([
      { idcontareceber: 1363, cobrancaBoleto: { id: 45, status: "pago" } },
      { idcontareceber: 1364, cobrancaBoleto: { id: 46, status: "pendente" } },
    ]);

    const r = await service.listarNotas({});

    const por = new Map(r.nfe.map((n) => [n.idnota, n]));
    expect(por.get(701)).toEqual(
      expect.objectContaining({
        titulos: [1363, 1364],
        origem: "boleto",
        cobrancaBoletoId: 46,
        boletoStatus: "pendente",
      }),
    );
    expect(por.get(702)).toEqual(
      expect.objectContaining({ titulos: [1400], origem: "athos", cobrancaBoletoId: null, boletoStatus: null }),
    );
    expect(por.get(703)).toEqual(
      expect.objectContaining({ titulos: [], origem: "athos", cobrancaBoletoId: null, boletoStatus: null }),
    );
    expect(athos.buscarTitulosDasNotas).toHaveBeenCalledTimes(1);
    expect(athos.buscarTitulosDasNotas).toHaveBeenCalledWith([701, 702, 703]);
    expect(prisma.cobrancaBoletoTitulo.findMany).toHaveBeenCalledTimes(1);
    const consulta = prisma.cobrancaBoletoTitulo.findMany.mock.calls[0][0];
    expect(consulta.where).toEqual({
      idcontareceber: { in: [1363, 1364, 1400] },
      cobrancaBoleto: { status: { not: "cancelado" } },
    });
    expect(consulta.select).toEqual({
      idcontareceber: true,
      cobrancaBoleto: { select: { id: true, status: true } },
    });
  });

  it("L10b. sem nenhum titulo: nao consulta boletos; sem notas: nao consulta titulos", async () => {
    const { service, prisma, athos } = montar();
    prisma.nfseEmitida.findMany.mockResolvedValue([]);
    athos.listarNfesEmitidas.mockResolvedValueOnce([notaAthos(701)]);

    const r = await service.listarNotas({});

    expect(r.nfe[0].titulos).toEqual([]);
    expect(athos.buscarTitulosDasNotas).toHaveBeenCalledTimes(1);
    expect(prisma.cobrancaBoletoTitulo.findMany).not.toHaveBeenCalled();

    athos.buscarTitulosDasNotas.mockClear();
    athos.listarNfesEmitidas.mockResolvedValueOnce([]);
    await service.listarNotas({});
    expect(athos.buscarTitulosDasNotas).not.toHaveBeenCalled();
    expect(prisma.cobrancaBoletoTitulo.findMany).not.toHaveBeenCalled();
  });

  it("L11. cliente da nota nulo: usa o cliente do primeiro titulo; sem titulo fica 0 e 'Sem cliente'", async () => {
    const { service, prisma, athos } = montar();
    prisma.nfseEmitida.findMany.mockResolvedValueOnce([]);
    athos.listarNfesEmitidas.mockResolvedValue([
      notaAthos(701, { idcliente: null }),
      notaAthos(702, { idcliente: null }),
    ]);
    athos.buscarTitulosDasNotas.mockResolvedValue([{ idnota: 701, idcontareceber: 1363, idcliente: 55 }]);
    athos.buscarNomesClientes.mockResolvedValue([{ idcliente: 55, nome_cliente: "Cliente Cinquenta" }]);

    const r = await service.listarNotas({});

    expect(r.nfe[0]).toEqual(
      expect.objectContaining({ idclienteAthos: 55, nomeCliente: "Cliente Cinquenta" }),
    );
    expect(r.nfe[1]).toEqual(expect.objectContaining({ idclienteAthos: 0, nomeCliente: "Sem cliente" }));
  });

  it("L12. numero vai para o leitor de NF-e e para a NFS-e (exato) junto dos demais filtros; sem numero nada e enviado", async () => {
    const { service, prisma, athos } = montar();
    prisma.nfseEmitida.findMany.mockResolvedValue([]);

    await service.listarNotas({ numero: "45533", idclienteAthos: 12, de: "2026-11-01", ate: "2026-11-13" });
    await service.listarNotas({});

    const where1 = prisma.nfseEmitida.findMany.mock.calls[0][0].where;
    expect(where1.numeroNfse).toBe("45533");
    expect(where1.idclienteAthos).toBe(12);
    expect(where1.dataEmissao.gte).toEqual(new Date("2026-11-01T03:00:00.000Z"));
    expect(athos.listarNfesEmitidas).toHaveBeenNthCalledWith(1, {
      limite: 501,
      idcliente: 12,
      numero: "45533",
      de: "2026-11-01",
      ate: "2026-11-13",
    });
    const where2 = prisma.nfseEmitida.findMany.mock.calls[1][0].where;
    expect(where2).toEqual({});
    expect(athos.listarNfesEmitidas).toHaveBeenNthCalledWith(2, { limite: 501 });
  });

  it("L13. vinculadaPorTitulo do Athos chega ao item sem alteracao", async () => {
    const { service, prisma, athos } = montar();
    prisma.nfseEmitida.findMany.mockResolvedValueOnce([]);
    athos.listarNfesEmitidas.mockResolvedValue([
      notaAthos(701, { vinculadaPorTitulo: true }),
      notaAthos(702, { vinculadaPorTitulo: false }),
    ]);

    const r = await service.listarNotas({ idclienteAthos: 12 });

    expect(r.nfe.map((n) => n.vinculadaPorTitulo)).toEqual([true, false]);
  });

  it("L14. falha em buscarTitulosDasNotas ou na consulta de boletos: nfe [], avisoNfe e NFS-e mantida", async () => {
    const { service, prisma, athos } = montar();
    prisma.nfseEmitida.findMany.mockResolvedValue([linhaNfse(74)]);
    athos.listarNfesEmitidas.mockResolvedValue([notaAthos(701)]);
    athos.buscarTitulosDasNotas.mockRejectedValueOnce(new Error("titulos fora"));

    const r1 = await service.listarNotas({});

    expect(r1.nfe).toEqual([]);
    expect(r1.truncadoNfe).toBe(false);
    expect(r1.avisoNfe).toBe("Não foi possível consultar as NF-e no Athos agora.");
    expect(r1.nfse).toHaveLength(1);

    athos.buscarTitulosDasNotas.mockResolvedValueOnce([{ idnota: 701, idcontareceber: 1363, idcliente: 12 }]);
    prisma.cobrancaBoletoTitulo.findMany.mockRejectedValueOnce(new Error("banco fora"));

    const r2 = await service.listarNotas({});

    expect(r2.nfe).toEqual([]);
    expect(r2.truncadoNfe).toBe(false);
    expect(r2.avisoNfe).toBe("Não foi possível consultar as NF-e no Athos agora.");
    expect(r2.nfse).toHaveLength(1);
  });

  it("L15. ordem do Athos preservada; 501 notas dao 500 itens e a consulta de titulos recebe so os 500 ids mantidos", async () => {
    const { service, prisma, athos } = montar();
    prisma.nfseEmitida.findMany.mockResolvedValue([]);
    athos.listarNfesEmitidas.mockResolvedValueOnce(
      Array.from({ length: 501 }, (_, i) => notaAthos(1000 - i)),
    );

    const r = await service.listarNotas({});

    const esperados = Array.from({ length: 500 }, (_, i) => 1000 - i);
    expect(r.nfe.map((n) => n.idnota)).toEqual(esperados);
    expect(r.truncadoNfe).toBe(true);
    expect(athos.buscarTitulosDasNotas).toHaveBeenCalledTimes(1);
    expect(athos.buscarTitulosDasNotas).toHaveBeenCalledWith(esperados);
  });
});

describe("CobrancaNotasController.listar (C3)", () => {
  it("C3. rota GET 'notas' delega para listarNotas com a query", async () => {
    expect(Reflect.getMetadata(PATH_METADATA, CobrancaNotasController.prototype.listar)).toBe("notas");
    expect(Reflect.getMetadata(METHOD_METADATA, CobrancaNotasController.prototype.listar)).toBe(
      RequestMethod.GET,
    );
    const notas = { listarNotas: jest.fn().mockResolvedValue({ nfse: [] }) };
    const controller = new CobrancaNotasController(notas as any);
    const query = { idclienteAthos: 12 } as ListarNotasQueryDto;

    await controller.listar(query);

    expect(notas.listarNotas).toHaveBeenCalledWith(query);
  });

  describe("ValidationPipe (opcoes do main.ts) sobre ListarNotasQueryDto", () => {
    const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
    const meta = { type: "query" as const, metatype: ListarNotasQueryDto };

    it("converte idclienteAthos '12' em 12 e aceita datas AAAA-MM-DD", async () => {
      const r = (await pipe.transform({ idclienteAthos: "12", de: "2026-11-01", ate: "2026-11-13" }, meta)) as any;
      expect(r.idclienteAthos).toBe(12);
      expect(r.de).toBe("2026-11-01");
      expect(r.ate).toBe("2026-11-13");
    });

    it("aceita query vazia", async () => {
      await expect(pipe.transform({}, meta)).resolves.toBeDefined();
    });

    it("rejeita idclienteAthos 'abc'", async () => {
      await expect(pipe.transform({ idclienteAthos: "abc" }, meta)).rejects.toThrow();
    });

    it("rejeita idclienteAthos 0 e acima do maximo", async () => {
      await expect(pipe.transform({ idclienteAthos: "0" }, meta)).rejects.toThrow();
      await expect(pipe.transform({ idclienteAthos: "2147483648" }, meta)).rejects.toThrow();
    });

    it("rejeita data no formato DD/MM/AAAA", async () => {
      await expect(pipe.transform({ de: "13/11/2026" }, meta)).rejects.toThrow();
    });

    it("D1. numero: aceita digitos (ate 15); rejeita letras, vazio e 16 digitos", async () => {
      const r = (await pipe.transform({ numero: "45533" }, meta)) as any;
      expect(r.numero).toBe("45533");
      await expect(pipe.transform({ numero: "123456789012345" }, meta)).resolves.toBeDefined();
      await expect(pipe.transform({ numero: "12a" }, meta)).rejects.toThrow();
      await expect(pipe.transform({ numero: "" }, meta)).rejects.toThrow();
      await expect(pipe.transform({ numero: "1234567890123456" }, meta)).rejects.toThrow();
    });

    it("rejeita parametro desconhecido", async () => {
      await expect(pipe.transform({ outro: "x" }, meta)).rejects.toThrow();
    });
  });
});
