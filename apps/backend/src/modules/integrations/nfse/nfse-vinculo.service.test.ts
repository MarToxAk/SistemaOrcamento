import { ConflictException, NotFoundException } from "@nestjs/common";

import { NfseVinculoService } from "./nfse-vinculo.service";

// ---------------------------------------------------------------------------
// Prisma falso em memoria (so o que o servico usa) e Athos falso que expoe
// SOMENTE as tres funcoes de leitura permitidas (T-60-14).
// ---------------------------------------------------------------------------
type Linha = Record<string, any>;

function casa(linha: Linha, where: Linha | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([campo, cond]) => {
    const valor = linha[campo];
    if (cond && typeof cond === "object" && !(cond instanceof Date)) {
      if ("in" in cond) return (cond.in as unknown[]).includes(valor);
      if ("gte" in cond) return valor instanceof Date && valor.getTime() >= (cond.gte as Date).getTime();
      if ("not" in cond) return valor !== cond.not;
    }
    return valor === cond;
  });
}

function criarPrismaFalso(estado: { notas: Linha[]; vinculos: Linha[]; sugestoes: Linha[] }) {
  let proximoId = 1000;
  const prisma: any = {
    nfseEmitida: {
      findMany: jest.fn(async (args: Linha = {}) => {
        const where = args.where ?? {};
        if (where.id) return estado.notas.filter((n) => casa(n, { id: where.id }));
        return estado.notas.filter((n) => !n.canceladaEm && n.origem === "adn");
      }),
      findUnique: jest.fn(async ({ where }: Linha) => estado.notas.find((n) => n.id === where.id) ?? null),
      update: jest.fn(async ({ where, data }: Linha) => {
        const nota = estado.notas.find((n) => n.id === where.id);
        Object.assign(nota as Linha, data);
        return nota;
      }),
    },
    nfseEmitidaTitulo: {
      findMany: jest.fn(async ({ where }: Linha) => estado.vinculos.filter((v) => casa(v, where))),
      findFirst: jest.fn(async ({ where }: Linha) => estado.vinculos.find((v) => casa(v, where)) ?? null),
      create: jest.fn(async ({ data }: Linha) => {
        const linha = { id: proximoId++, ...data };
        estado.vinculos.push(linha);
        return linha;
      }),
      deleteMany: jest.fn(async ({ where }: Linha) => {
        const antes = estado.vinculos.length;
        estado.vinculos = estado.vinculos.filter((v) => !casa(v, where));
        return { count: antes - estado.vinculos.length };
      }),
    },
    nfseSugestaoVinculo: {
      findMany: jest.fn(async (args: Linha = {}) => {
        const lista = estado.sugestoes.filter((s) => casa(s, args.where));
        return args.take ? lista.slice(0, args.take) : lista;
      }),
      findUnique: jest.fn(async ({ where }: Linha) => estado.sugestoes.find((s) => s.id === where.id) ?? null),
      create: jest.fn(async ({ data }: Linha) => {
        const linha = { id: proximoId++, criadoEm: new Date(), resolvidoEm: null, status: "pendente", ...data };
        estado.sugestoes.push(linha);
        return linha;
      }),
      createMany: jest.fn(async ({ data }: Linha) => {
        let count = 0;
        for (const d of data as Linha[]) {
          const dup = estado.sugestoes.some(
            (s) => s.nfseEmitidaId === d.nfseEmitidaId && s.idcontareceber === d.idcontareceber,
          );
          if (dup) continue;
          estado.sugestoes.push({ id: proximoId++, criadoEm: new Date(), resolvidoEm: null, status: "pendente", ...d });
          count++;
        }
        return { count };
      }),
      updateMany: jest.fn(async ({ where, data }: Linha) => {
        let count = 0;
        for (const s of estado.sugestoes) {
          const w: Linha = { ...where };
          const statusIn = w.status && typeof w.status === "object" ? (w.status.in as string[]) : null;
          const idNot = w.id && typeof w.id === "object" ? w.id.not : undefined;
          delete w.status;
          delete w.id;
          if (statusIn ? !statusIn.includes(s.status) : where.status !== undefined && s.status !== where.status) continue;
          if (where.id !== undefined && typeof where.id !== "object" && s.id !== where.id) continue;
          if (idNot !== undefined && s.id === idNot) continue;
          if (!casa(s, w)) continue;
          Object.assign(s, data);
          count++;
        }
        return { count };
      }),
    },
    $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
  };
  return prisma;
}

function criarAthosFalso() {
  return {
    buscarClientesPorDocumentos: jest.fn(async (_docs: string[]) => [] as Array<{ documento: string; idcliente: number }>),
    buscarTitulosClienteContasReceber: jest.fn(async (_id: number) => [] as Linha[]),
    buscarNomesClientes: jest.fn(async (_ids: number[]) => [] as Linha[]),
  };
}

function nota(parcial: Linha = {}): Linha {
  return {
    id: 1,
    origem: "adn",
    canceladaEm: null,
    numeroNfse: "123",
    valorServico: 150,
    idclienteAthos: 0,
    tomadorDocumento: "12345678000190",
    tomadorNome: "Cliente Teste",
    dataEmissao: new Date("2026-12-03T12:00:00.000Z"),
    vinculoVerificadoEm: null,
    ...parcial,
  };
}

function tituloAthos(parcial: Linha = {}): Linha {
  return {
    idcontareceber: 500,
    numerotitulo: "500",
    datavencimento: "2026-12-13",
    valor: 150,
    observacao: null,
    idvenda: null,
    dataemissao: null,
    numeroordem: null,
    ...parcial,
  };
}

function montar(estado: Partial<{ notas: Linha[]; vinculos: Linha[]; sugestoes: Linha[] }> = {}) {
  const dados = { notas: [], vinculos: [], sugestoes: [], ...estado } as {
    notas: Linha[];
    vinculos: Linha[];
    sugestoes: Linha[];
  };
  const prisma = criarPrismaFalso(dados);
  const athos = criarAthosFalso();
  const service = new NfseVinculoService(prisma, athos as any);
  return { service, prisma, athos, dados };
}

describe("NfseVinculoService.processarPendentes", () => {
  it("cliente unico + titulo unico: vincula, grava auditoria automatica e preenche idclienteAthos", async () => {
    const { service, athos, dados } = montar({ notas: [nota()] });
    athos.buscarClientesPorDocumentos.mockResolvedValue([{ documento: "12345678000190", idcliente: 10 }]);
    athos.buscarTitulosClienteContasReceber.mockResolvedValue([tituloAthos()]);

    const resumo = await service.processarPendentes();

    expect(resumo).toEqual({ avaliadas: 1, vinculadas: 1, sugestoes: 0, clientesIdentificados: 1, semCliente: 0, erros: 0 });
    expect(dados.vinculos).toEqual([expect.objectContaining({ nfseEmitidaId: 1, idcontareceber: 500, valor: 150 })]);
    expect(dados.sugestoes).toEqual([
      expect.objectContaining({
        nfseEmitidaId: 1,
        idcontareceber: 500,
        idclienteAthos: 10,
        status: "automatica",
        motivo: "unico",
        resolvidoEm: expect.any(Date),
      }),
    ]);
    expect(dados.notas[0].idclienteAthos).toBe(10);
    expect(dados.notas[0].vinculoVerificadoEm).toBeInstanceOf(Date);
  });

  it("seleciona so notas adn, nao canceladas, sem titulos, nao verificadas ou recentes (limite 200)", async () => {
    const { service, prisma } = montar();
    await service.processarPendentes();
    const args = prisma.nfseEmitida.findMany.mock.calls[0][0];
    expect(args.where).toMatchObject({ origem: "adn", canceladaEm: null, titulos: { none: {} } });
    expect(args.where.OR).toEqual([
      { vinculoVerificadoEm: null },
      { dataEmissao: { gte: expect.any(Date) } },
    ]);
    expect(args.orderBy).toEqual({ dataEmissao: "desc" });
    expect(args.take).toBe(200);
  });

  it("varios titulos: cria sugestoes pendentes, nenhum vinculo, e cliente unico preenche idclienteAthos", async () => {
    const { service, athos, dados } = montar({ notas: [nota()] });
    athos.buscarClientesPorDocumentos.mockResolvedValue([{ documento: "12345678000190", idcliente: 10 }]);
    athos.buscarTitulosClienteContasReceber.mockResolvedValue([
      tituloAthos({ idcontareceber: 501 }),
      tituloAthos({ idcontareceber: 502, datavencimento: "2026-12-20" }),
    ]);

    const resumo = await service.processarPendentes();

    expect(resumo).toMatchObject({ avaliadas: 1, vinculadas: 0, sugestoes: 2, clientesIdentificados: 1 });
    expect(dados.vinculos).toHaveLength(0);
    expect(dados.sugestoes.map((s) => [s.idcontareceber, s.status, s.motivo])).toEqual([
      [501, "pendente", "varios_titulos"],
      [502, "pendente", "varios_titulos"],
    ]);
    expect(dados.notas[0].idclienteAthos).toBe(10);
  });

  it("cliente unico sem titulo candidato: preenche idclienteAthos e marca verificada", async () => {
    const { service, athos, dados } = montar({ notas: [nota()] });
    athos.buscarClientesPorDocumentos.mockResolvedValue([{ documento: "12345678000190", idcliente: 10 }]);
    athos.buscarTitulosClienteContasReceber.mockResolvedValue([tituloAthos({ valor: 999 })]);

    const resumo = await service.processarPendentes();

    expect(resumo).toMatchObject({ avaliadas: 1, vinculadas: 0, sugestoes: 0, clientesIdentificados: 1 });
    expect(dados.notas[0].idclienteAthos).toBe(10);
    expect(dados.notas[0].vinculoVerificadoEm).toBeInstanceOf(Date);
  });

  it("dois clientes com o mesmo documento: nunca automatico, nao preenche idclienteAthos", async () => {
    const { service, athos, dados } = montar({ notas: [nota()] });
    athos.buscarClientesPorDocumentos.mockResolvedValue([
      { documento: "12345678000190", idcliente: 10 },
      { documento: "12345678000190", idcliente: 11 },
    ]);
    athos.buscarTitulosClienteContasReceber.mockImplementation(async (id: number) => [
      tituloAthos({ idcontareceber: id * 100 }),
    ]);

    const resumo = await service.processarPendentes();

    expect(resumo).toMatchObject({ vinculadas: 0, sugestoes: 2, clientesIdentificados: 0 });
    expect(dados.sugestoes.every((s) => s.motivo === "varios_clientes" && s.status === "pendente")).toBe(true);
    expect(dados.notas[0].idclienteAthos).toBe(0);
  });

  it("par ja registrado em qualquer status e titulo ja vinculado saem dos candidatos", async () => {
    const { service, athos, dados } = montar({
      notas: [nota()],
      vinculos: [{ id: 1, nfseEmitidaId: 99, idcontareceber: 502, valor: 150 }],
      sugestoes: [
        { id: 1, nfseEmitidaId: 1, idcontareceber: 501, idclienteAthos: 10, status: "rejeitada", motivo: "unico" },
      ],
    });
    athos.buscarClientesPorDocumentos.mockResolvedValue([{ documento: "12345678000190", idcliente: 10 }]);
    athos.buscarTitulosClienteContasReceber.mockResolvedValue([
      tituloAthos({ idcontareceber: 501 }),
      tituloAthos({ idcontareceber: 502 }),
    ]);

    const resumo = await service.processarPendentes();

    expect(resumo).toMatchObject({ vinculadas: 0, sugestoes: 0, avaliadas: 1 });
    expect(dados.vinculos).toHaveLength(1);
    expect(dados.sugestoes).toHaveLength(1);
  });

  it("nota com idclienteAthos > 0 vale por si e nao consulta documentos", async () => {
    const { service, athos, dados } = montar({ notas: [nota({ idclienteAthos: 10 })] });
    athos.buscarTitulosClienteContasReceber.mockResolvedValue([tituloAthos()]);

    const resumo = await service.processarPendentes();

    expect(athos.buscarClientesPorDocumentos).not.toHaveBeenCalled();
    expect(resumo).toMatchObject({ vinculadas: 1, clientesIdentificados: 0 });
    expect(dados.sugestoes[0].status).toBe("automatica");
  });

  it("tomador sem cliente no Athos conta semCliente e marca verificada", async () => {
    const { service, dados } = montar({ notas: [nota()] });
    const resumo = await service.processarPendentes();
    expect(resumo).toMatchObject({ avaliadas: 1, semCliente: 1, vinculadas: 0 });
    expect(dados.notas[0].vinculoVerificadoEm).toBeInstanceOf(Date);
  });

  it("falha do Athos na busca de clientes: erros 1 e nenhuma nota marcada como verificada", async () => {
    const { service, athos, dados } = montar({ notas: [nota(), nota({ id: 2 })] });
    athos.buscarClientesPorDocumentos.mockRejectedValue(new Error("Athos fora do ar"));

    const resumo = await service.processarPendentes();

    expect(resumo).toEqual({ avaliadas: 0, vinculadas: 0, sugestoes: 0, clientesIdentificados: 0, semCliente: 0, erros: 1 });
    expect(dados.notas.every((n) => n.vinculoVerificadoEm === null)).toBe(true);
  });

  it("falha do Athos nos titulos: para o laco; so as notas ja avaliadas sao marcadas", async () => {
    const { service, athos, dados } = montar({
      notas: [
        nota({ id: 2, idclienteAthos: 20, dataEmissao: new Date("2026-12-03T12:00:00.000Z") }),
        nota({ id: 1, idclienteAthos: 10, dataEmissao: new Date("2026-12-02T12:00:00.000Z") }),
      ],
    });
    athos.buscarTitulosClienteContasReceber.mockImplementation(async (id: number) => {
      if (id === 10) throw new Error("timeout");
      return [];
    });

    const resumo = await service.processarPendentes();

    expect(resumo).toMatchObject({ avaliadas: 1, erros: 1 });
    expect(dados.notas.find((n) => n.id === 2)?.vinculoVerificadoEm).toBeInstanceOf(Date);
    expect(dados.notas.find((n) => n.id === 1)?.vinculoVerificadoEm).toBeNull();
  });

  it("cacheia titulos por cliente na execucao", async () => {
    const { service, athos } = montar({
      notas: [nota({ id: 1, idclienteAthos: 10 }), nota({ id: 2, idclienteAthos: 10 })],
    });
    await service.processarPendentes();
    expect(athos.buscarTitulosClienteContasReceber).toHaveBeenCalledTimes(1);
  });

  it("o Athos falso so expoe as tres funcoes de leitura (nada escreve no Athos)", () => {
    const { athos } = montar();
    expect(Object.keys(athos).sort()).toEqual([
      "buscarClientesPorDocumentos",
      "buscarNomesClientes",
      "buscarTitulosClienteContasReceber",
    ]);
  });
});

describe("NfseVinculoService.confirmar / rejeitar / desfazer", () => {
  function pendente(parcial: Linha = {}): Linha {
    return {
      id: 7,
      nfseEmitidaId: 1,
      idcontareceber: 500,
      idclienteAthos: 10,
      valorTitulo: 150,
      vencimentoTitulo: "2026-12-13",
      motivo: "varios_titulos",
      status: "pendente",
      criadoEm: new Date("2026-12-03T12:00:00.000Z"),
      resolvidoEm: null,
      ...parcial,
    };
  }

  it("confirmar cria o vinculo, marca confirmada, preenche cliente e torna obsoletas as outras do mesmo titulo", async () => {
    const { service, dados } = montar({
      notas: [nota()],
      sugestoes: [pendente(), pendente({ id: 8, nfseEmitidaId: 2, status: "pendente" }), pendente({ id: 9, nfseEmitidaId: 1, idcontareceber: 501 })],
    });

    await service.confirmar(7);

    expect(dados.vinculos).toEqual([expect.objectContaining({ nfseEmitidaId: 1, idcontareceber: 500, valor: 150 })]);
    expect(dados.sugestoes.find((s) => s.id === 7)).toMatchObject({ status: "confirmada", resolvidoEm: expect.any(Date) });
    expect(dados.sugestoes.find((s) => s.id === 8)?.status).toBe("obsoleta");
    expect(dados.sugestoes.find((s) => s.id === 9)?.status).toBe("pendente");
    expect(dados.notas[0].idclienteAthos).toBe(10);
  });

  it("confirmar: 404 se nao existe; 409 se ja resolvida, nota cancelada ou titulo ja vinculado", async () => {
    const a = montar();
    await expect(a.service.confirmar(1)).rejects.toBeInstanceOf(NotFoundException);

    const b = montar({ notas: [nota()], sugestoes: [pendente({ status: "rejeitada" })] });
    await expect(b.service.confirmar(7)).rejects.toBeInstanceOf(ConflictException);

    const c = montar({ notas: [nota({ canceladaEm: new Date() })], sugestoes: [pendente()] });
    await expect(c.service.confirmar(7)).rejects.toBeInstanceOf(ConflictException);
    expect(c.dados.vinculos).toHaveLength(0);

    const d = montar({
      notas: [nota()],
      sugestoes: [pendente()],
      vinculos: [{ id: 1, nfseEmitidaId: 55, idcontareceber: 500, valor: 150 }],
    });
    await expect(d.service.confirmar(7)).rejects.toBeInstanceOf(ConflictException);
    expect(d.dados.vinculos).toHaveLength(1);
  });

  it("rejeitar: pendente vira rejeitada; 409 caso contrario; 404 se nao existe", async () => {
    const { service, dados } = montar({ sugestoes: [pendente(), pendente({ id: 8, status: "confirmada" })] });
    await service.rejeitar(7);
    expect(dados.sugestoes.find((s) => s.id === 7)).toMatchObject({ status: "rejeitada", resolvidoEm: expect.any(Date) });
    await expect(service.rejeitar(8)).rejects.toBeInstanceOf(ConflictException);
    await expect(service.rejeitar(404)).rejects.toBeInstanceOf(NotFoundException);
  });

  it("desfazer: automatica ou confirmada vira desfeita e remove o vinculo do par; 409 caso contrario", async () => {
    const { service, dados } = montar({
      notas: [nota()],
      sugestoes: [pendente({ id: 7, status: "automatica" }), pendente({ id: 8, idcontareceber: 501, status: "pendente" })],
      vinculos: [
        { id: 1, nfseEmitidaId: 1, idcontareceber: 500, valor: 150 },
        { id: 2, nfseEmitidaId: 1, idcontareceber: 777, valor: 10 },
      ],
    });

    await service.desfazer(7);

    expect(dados.sugestoes.find((s) => s.id === 7)?.status).toBe("desfeita");
    expect(dados.vinculos.map((v) => v.idcontareceber)).toEqual([777]);
    await expect(service.desfazer(8)).rejects.toBeInstanceOf(ConflictException);
    await expect(service.desfazer(7)).rejects.toBeInstanceOf(ConflictException);
    await expect(service.desfazer(404)).rejects.toBeInstanceOf(NotFoundException);
  });

  it("par desfeito nao e recriado por processarPendentes", async () => {
    const { service, athos, dados } = montar({
      notas: [nota({ idclienteAthos: 10 })],
      sugestoes: [pendente({ status: "desfeita", motivo: "unico" })],
    });
    athos.buscarTitulosClienteContasReceber.mockResolvedValue([tituloAthos()]);
    const resumo = await service.processarPendentes();
    expect(resumo.vinculadas).toBe(0);
    expect(dados.vinculos).toHaveLength(0);
  });
});

describe("NfseVinculoService.listar", () => {
  it("devolve itens com o contrato consumido pela UI e nome do cliente do Athos", async () => {
    const { service, athos } = montar({
      notas: [nota({ id: 1, numeroNfse: "123", valorServico: "150.5" })],
      sugestoes: [
        {
          id: 7,
          nfseEmitidaId: 1,
          idcontareceber: 500,
          idclienteAthos: 10,
          valorTitulo: "150.00",
          vencimentoTitulo: "2026-12-13",
          motivo: "varios_titulos",
          status: "pendente",
          criadoEm: new Date("2026-12-03T12:00:00.000Z"),
          resolvidoEm: null,
        },
      ],
    });
    athos.buscarNomesClientes.mockResolvedValue([{ idcliente: 10, nome_cliente: "Maria Silva" }]);

    const { itens } = await service.listar("pendente");

    expect(itens).toEqual([
      {
        id: 7,
        status: "pendente",
        motivo: "varios_titulos",
        criadoEm: "2026-12-03T12:00:00.000Z",
        idclienteAthos: 10,
        nomeCliente: "Maria Silva",
        nota: {
          id: 1,
          numero: "123",
          valor: 150.5,
          dataEmissao: "2026-12-03T12:00:00.000Z",
          tomadorNome: "Cliente Teste",
          tomadorDocumento: "12345678000190",
        },
        titulo: { idcontareceber: 500, valor: 150, vencimento: "2026-12-13" },
      },
    ]);
  });

  it("falha do Athos vira nome vazio, nunca erro", async () => {
    const { service, athos } = montar({
      notas: [nota()],
      sugestoes: [
        {
          id: 7,
          nfseEmitidaId: 1,
          idcontareceber: 500,
          idclienteAthos: 10,
          valorTitulo: 150,
          vencimentoTitulo: null,
          motivo: "unico",
          status: "automatica",
          criadoEm: new Date(),
          resolvidoEm: new Date(),
        },
      ],
    });
    athos.buscarNomesClientes.mockRejectedValue(new Error("fora do ar"));
    const { itens } = await service.listar("automatica");
    expect(itens[0].nomeCliente).toBe("");
    expect(itens[0].titulo.vencimento).toBeNull();
  });

  it("automatica so dos ultimos 30 dias, ate 200 itens, mais recentes primeiro", async () => {
    const { service, prisma } = montar();
    await service.listar("automatica");
    const args = prisma.nfseSugestaoVinculo.findMany.mock.calls[0][0];
    expect(args.where).toMatchObject({ status: "automatica", criadoEm: { gte: expect.any(Date) } });
    expect(args.orderBy).toEqual([{ criadoEm: "desc" }, { id: "desc" }]);
    expect(args.take).toBe(200);

    await service.listar("pendente");
    const args2 = prisma.nfseSugestaoVinculo.findMany.mock.calls[1][0];
    expect(args2.where).toEqual({ status: "pendente" });
  });

  it("ignora sugestoes cuja nota nao existe mais", async () => {
    const { service } = montar({
      sugestoes: [
        {
          id: 7,
          nfseEmitidaId: 1,
          idcontareceber: 500,
          idclienteAthos: 10,
          valorTitulo: 150,
          vencimentoTitulo: null,
          motivo: "unico",
          status: "pendente",
          criadoEm: new Date(),
          resolvidoEm: null,
        },
      ],
    });
    expect((await service.listar("pendente")).itens).toEqual([]);
  });
});
