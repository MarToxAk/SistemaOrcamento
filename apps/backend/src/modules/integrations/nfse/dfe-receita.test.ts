import "reflect-metadata";

import { CHAVE_TRAVA_RETENCAO, CHAVE_TRAVA_RETRY } from "../../pesquisa/pesquisa-trava";
import { DfeReceitaJob } from "./dfe-receita.job";
import { CHAVE_TRAVA_DFE_RECEITA, DfeReceitaService, FONTE_VINCULO } from "./dfe-receita.service";

const RESUMO_ADN = { lotes: 1, documentos: 3, prestadorCriadas: 2, prestadorAtualizadas: 1, ultimoNsu: 7 };
const RESUMO_NFE = {
  status: "ok",
  ambiente: "homologacao",
  parouPor: "sem_mais",
  lotes: 1,
  documentos: 2,
  entradasCriadas: 2,
  entradasCompletadas: 0,
  resumosPendentesCiencia: 2,
  eventosCancelamento: 0,
  ignorados: 0,
  invalidos: 0,
  ultimoNsu: "2",
  esperaAte: "2026-12-03T13:00:00.000Z",
};
const RESUMO_CIENCIAS = { status: "ok", enviadas: 2, duplicadas: 0, rejeitadas: 0, ignoradas: 0, interrompidoPorRede: false };
const RESUMO_VINCULO = { avaliadas: 3, vinculadas: 1, sugestoes: 2, clientesIdentificados: 2, semCliente: 1, erros: 0 };

function prismaComTrava(valor: unknown = true) {
  const $queryRaw = jest.fn(async (..._args: unknown[]) => [{ trava: valor }]);
  const $transaction = jest.fn(async (fn: (tx: { $queryRaw: typeof $queryRaw }) => Promise<unknown>) =>
    fn({ $queryRaw }),
  );
  return { $transaction, $queryRaw };
}

function prismaSemTrava() {
  const $transaction = jest.fn(async () => ({ executou: false }));
  return { $transaction };
}

function montarServico(
  opcoes: {
    adn?: () => Promise<unknown>;
    vinculo?: () => Promise<unknown>;
    prisma?: Record<string, unknown>;
    env?: Record<string, string | undefined>;
    linhas?: Record<string, unknown>;
    pendentes?: number;
    nfe?: () => Promise<unknown>;
    cienciasHom?: number;
    ciencia?: () => Promise<unknown>;
  } = {},
) {
  const importar = jest.fn(opcoes.adn ?? (async () => RESUMO_ADN));
  const processarPendentes = jest.fn(opcoes.vinculo ?? (async () => RESUMO_VINCULO));
  const upsert = jest.fn(async () => ({}));
  const findUnique = jest.fn(async ({ where }: { where: { fonte: string } }) => opcoes.linhas?.[where.fonte] ?? null);
  const count = jest.fn(async () => opcoes.pendentes ?? 0);
  const consultar = jest.fn(opcoes.nfe ?? (async () => RESUMO_NFE));
  const registrarCienciasPendentes = jest.fn(opcoes.ciencia ?? (async () => RESUMO_CIENCIAS));
  const countNota = jest.fn(async (_args: unknown) => opcoes.cienciasHom ?? 0);
  const prisma = {
    ...(opcoes.prisma ?? prismaComTrava()),
    dfeSincronizacao: { upsert, findUnique },
    nfseSugestaoVinculo: { count },
    notaEntrada: { count: countNota },
  };
  const env = opcoes.env ?? {};
  const config = { get: jest.fn((chave: string) => env[chave]) };
  const servico = new DfeReceitaService(
    { importar } as never,
    { processarPendentes } as never,
    prisma as never,
    config as never,
    { consultar } as never,
    { registrarCienciasPendentes } as never,
  );
  const logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
  (servico as any).logger = logger;
  return { servico, importar, processarPendentes, upsert, findUnique, count, logger, prisma, consultar, countNota, registrarCienciasPendentes };
}

describe("DfeReceitaService.executar", () => {
  it("chama importar e depois processarPendentes e devolve o resultado", async () => {
    const { servico, importar, processarPendentes } = montarServico();
    const ordem: string[] = [];
    importar.mockImplementation(async () => (ordem.push("adn"), RESUMO_ADN));
    processarPendentes.mockImplementation(async () => (ordem.push("vinculo"), RESUMO_VINCULO));

    const r = await servico.executar("manual");

    expect(r).toEqual({
      executou: true,
      resultado: { adn: RESUMO_ADN, vinculo: RESUMO_VINCULO, nfe: null, erros: [] },
    });
    expect(ordem).toEqual(["adn", "vinculo"]);
    expect(processarPendentes).toHaveBeenCalledWith({ limite: 200 });
  });

  it("falha do ADN nao impede o vinculo e nao escapa", async () => {
    const { servico, processarPendentes } = montarServico({
      adn: async () => {
        throw new Error("ADN fora do ar");
      },
    });
    const r = await servico.executar("job");
    expect(r).toEqual({
      executou: true,
      resultado: { adn: null, vinculo: RESUMO_VINCULO, nfe: null, erros: ["adn"] },
    });
    expect(processarPendentes).toHaveBeenCalledTimes(1);
  });

  it("falha do vinculo mantem o resultado do ADN, grava o erro truncado e nao escapa", async () => {
    const longo = "x".repeat(500) + "-----BEGIN PRIVATE KEY-----";
    const { servico, upsert } = montarServico({
      vinculo: async () => {
        throw new Error(longo);
      },
    });
    const r = await servico.executar("manual");
    expect(r).toEqual({
      executou: true,
      resultado: { adn: RESUMO_ADN, vinculo: null, nfe: null, erros: ["vinculo"] },
    });
    const chamada = (upsert.mock.calls[0] as any)[0];
    expect(chamada.where).toEqual({ fonte: FONTE_VINCULO });
    expect(chamada.update.ultimoErro.length).toBeLessThanOrEqual(300);
    expect(chamada.update.ultimoErro).not.toContain("-----BEGIN");
    expect(chamada.create.ultimoErro.length).toBeLessThanOrEqual(300);
  });

  it("falha das duas etapas devolve adn e vinculo nulos com os dois erros", async () => {
    const { servico } = montarServico({
      adn: async () => {
        throw new Error("a");
      },
      vinculo: async () => {
        throw new Error("b");
      },
    });
    const r = await servico.executar("manual");
    expect(r).toEqual({ executou: true, resultado: { adn: null, vinculo: null, nfe: null, erros: ["adn", "vinculo"] } });
  });

  it("segunda chamada enquanto a primeira roda nao executa; depois de terminar (mesmo com erro) executa", async () => {
    let liberar!: (v: unknown) => void;
    const { servico, importar, processarPendentes } = montarServico();
    importar.mockImplementationOnce(() => new Promise((resolve) => (liberar = resolve)) as never);

    const primeira = servico.executar("manual");
    await Promise.resolve();
    const segunda = await servico.executar("job");
    expect(segunda).toEqual({ executou: false, motivo: "em_andamento" });
    expect(importar).toHaveBeenCalledTimes(1);

    liberar(RESUMO_ADN);
    await expect(primeira).resolves.toMatchObject({ executou: true });

    importar.mockRejectedValueOnce(new Error("falhou"));
    await expect(servico.executar("manual")).resolves.toMatchObject({ executou: true });
    await expect(servico.executar("manual")).resolves.toMatchObject({ executou: true });
    expect(processarPendentes).toHaveBeenCalledTimes(3);
  });

  it("trava advisory nao obtida (outro processo) nao chama nenhum servico", async () => {
    for (const prisma of [prismaSemTrava(), prismaComTrava(false)]) {
      const { servico, importar, processarPendentes } = montarServico({ prisma });
      const r = await servico.executar("job");
      expect(r).toEqual({ executou: false, motivo: "em_andamento" });
      expect(importar).not.toHaveBeenCalled();
      expect(processarPendentes).not.toHaveBeenCalled();
      // a guarda local volta ao normal
      expect((servico as any).emAndamento).toBe(false);
    }
  });

  it("usa a chave 600101, distinta das chaves da pesquisa", async () => {
    expect(CHAVE_TRAVA_DFE_RECEITA).toBe(600101);
    expect(CHAVE_TRAVA_DFE_RECEITA).not.toBe(CHAVE_TRAVA_RETRY);
    expect(CHAVE_TRAVA_DFE_RECEITA).not.toBe(CHAVE_TRAVA_RETENCAO);
    expect(CHAVE_TRAVA_DFE_RECEITA).not.toBe(520101);
    expect(CHAVE_TRAVA_DFE_RECEITA).not.toBe(520102);

    const prisma = prismaComTrava();
    const { servico } = montarServico({ prisma });
    await servico.executar("manual");
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect((prisma.$queryRaw.mock.calls[0] as unknown[]).slice(1)).toContain(600101);
  });

  it("grava a linha FONTE_VINCULO com sucesso (ultimoErro nulo, resumo igual, ultimoNsu BigInt)", async () => {
    const { servico, upsert } = montarServico();
    await servico.executar("manual");
    const chamada = (upsert.mock.calls[0] as any)[0];
    expect(chamada.where).toEqual({ fonte: "vinculo" });
    expect(chamada.update.ultimoErro).toBeNull();
    expect(chamada.update.ultimoResumo).toEqual(RESUMO_VINCULO);
    expect(chamada.update.ultimaExecucaoEm).toBeInstanceOf(Date);
    expect(chamada.create.ultimoNsu).toBe(BigInt(0));
  });

  it("falha ao gravar a linha de vinculo nao escapa", async () => {
    const { servico, upsert } = montarServico();
    upsert.mockRejectedValueOnce(new Error("db"));
    await expect(servico.executar("manual")).resolves.toMatchObject({ executou: true });
  });

  it("logs so com contagens (sem documento, nome ou PEM)", async () => {
    const { servico, logger } = montarServico({
      adn: async () => {
        throw new Error("cpf 12345678901 -----BEGIN CERTIFICATE-----");
      },
    });
    await servico.executar("manual");
    const todos = JSON.stringify([...logger.log.mock.calls, ...logger.warn.mock.calls, ...logger.error.mock.calls]);
    expect(todos).not.toContain("-----BEGIN");
  });
});

describe("DfeReceitaService.status", () => {
  it("sem linhas devolve adn/vinculo nulos, nfe nulo e sugestoes pendentes", async () => {
    const { servico, count } = montarServico({ pendentes: 4 });
    const s = await servico.status();
    expect(s).toEqual({ emAndamento: false, jobAtivo: false, adn: null, vinculo: null, nfe: null, sugestoesPendentes: 4 });
    expect(count).toHaveBeenCalledWith({ where: { status: "pendente" } });
  });

  it("converte ultimoNsu BigInt em texto e nao deixa BigInt cru no JSON", async () => {
    const quando = new Date("2026-12-03T07:10:00.000Z");
    const { servico } = montarServico({
      env: { NFSE_ADN_SYNC_ATIVA: "true" },
      linhas: {
        "adn-nfse": { ultimoNsu: BigInt("9007199254740993"), ultimaExecucaoEm: quando, ultimoErro: null, ultimoResumo: RESUMO_ADN },
        vinculo: { ultimoNsu: BigInt(0), ultimaExecucaoEm: quando, ultimoErro: "erro", ultimoResumo: RESUMO_VINCULO },
      },
    });
    const s = await servico.status();
    expect(s.jobAtivo).toBe(true);
    expect(s.adn).toEqual({
      ultimaExecucaoEm: quando.toISOString(),
      ultimoErro: null,
      resumo: RESUMO_ADN,
      ultimoNsu: "9007199254740993",
    });
    expect(s.vinculo).toEqual({ ultimaExecucaoEm: quando.toISOString(), ultimoErro: "erro", resumo: RESUMO_VINCULO });
    expect(() => JSON.stringify(s)).not.toThrow();
  });

  it("emAndamento reflete a execucao em curso", async () => {
    let liberar!: (v: unknown) => void;
    const { servico, importar } = montarServico();
    importar.mockImplementationOnce(() => new Promise((resolve) => (liberar = resolve)) as never);
    const execucao = servico.executar("manual");
    await Promise.resolve();
    expect((await servico.status()).emAndamento).toBe(true);
    liberar(RESUMO_ADN);
    await execucao;
    expect((await servico.status()).emAndamento).toBe(false);
  });

  it.each([undefined, "TRUE", "1", " true", "false"])("jobAtivo e false para %p", async (valor) => {
    const { servico } = montarServico({ env: { NFSE_ADN_SYNC_ATIVA: valor } });
    expect((await servico.status()).jobAtivo).toBe(false);
  });
});

describe("DfeReceitaJob", () => {
  function montarJob(valor: string | undefined, executar?: jest.Mock) {
    const job = Object.create(DfeReceitaJob.prototype) as DfeReceitaJob;
    const logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
    const dfe = { executar: executar ?? jest.fn(async () => ({ executou: true, resultado: RESULTADO })) };
    const config = { get: jest.fn((chave: string) => (chave === "NFSE_ADN_SYNC_ATIVA" ? valor : undefined)) };
    (job as any).logger = logger;
    (job as any).dfe = dfe;
    (job as any).config = config;
    return { job, logger, dfe };
  }

  const RESULTADO = { adn: RESUMO_ADN, vinculo: RESUMO_VINCULO, nfe: null, erros: [] };

  it.each([undefined, "TRUE", "1", " true", "false", "true "])("desligado com %p: nao chama o servico", async (valor) => {
    const { job, dfe, logger } = montarJob(valor);
    await expect(job.executar()).resolves.toBeNull();
    expect(dfe.executar).not.toHaveBeenCalled();
    expect(logger.log).toHaveBeenCalledWith(expect.stringContaining("desligad"));
  });

  it("ligado com exatamente 'true' chama executar('job') e loga so contagens", async () => {
    const { job, dfe, logger } = montarJob("true");
    await expect(job.executar()).resolves.toEqual(RESULTADO);
    expect(dfe.executar).toHaveBeenCalledWith("job");
    const logs = JSON.stringify(logger.log.mock.calls);
    expect(logs).toContain("criadas=2");
    expect(logs).toContain("atualizadas=1");
    expect(logs).toContain("vinculadas=1");
    expect(logs).toContain("sugestoes=2");
    expect(logs).toContain("erros=0");
  });

  it("busca em andamento: loga e devolve null", async () => {
    const { job, logger } = montarJob("true", jest.fn(async () => ({ executou: false, motivo: "em_andamento" })));
    await expect(job.executar()).resolves.toBeNull();
    expect(JSON.stringify([...logger.log.mock.calls, ...logger.warn.mock.calls])).toContain("andamento");
  });

  it("excecao inesperada e capturada e logada so com a mensagem", async () => {
    const { job, logger } = montarJob("true", jest.fn(async () => {
      throw new Error("boom");
    }));
    await expect(job.executar()).resolves.toBeNull();
    const logs = JSON.stringify(logger.error.mock.calls);
    expect(logs).toContain("boom");
    expect(logs).not.toContain("stack");
  });

  it("@Cron 10 4 * * * em America/Sao_Paulo com nome dfe-receita", () => {
    const opcoes = Reflect.getMetadata("SCHEDULE_CRON_OPTIONS", DfeReceitaJob.prototype.executar);
    expect(opcoes).toMatchObject({ name: "dfe-receita", timeZone: "America/Sao_Paulo", cronTime: "10 4 * * *" });
  });
});

describe("DfeReceitaService: etapa de NF-e (Fase 60, plano 60-09)", () => {
  it("flag desligada (ausente ou diferente de true): nao chama o servico de NF-e, nfe nulo", async () => {
    for (const valor of [undefined, "", "TRUE", "1", " true", "false"]) {
      const { servico, consultar } = montarServico({ env: { NFE_DISTRIBUICAO_ATIVA: valor } });
      const r = await servico.executar("manual");
      expect(consultar).not.toHaveBeenCalled();
      expect(r).toEqual({ executou: true, resultado: { adn: RESUMO_ADN, vinculo: RESUMO_VINCULO, nfe: null, erros: [] } });
    }
  });

  it("ligada: ordem ADN, NF-e, vinculo e resultado.nfe recebe o resumo", async () => {
    const { servico, importar, consultar, processarPendentes } = montarServico({ env: { NFE_DISTRIBUICAO_ATIVA: "true" } });
    const ordem: string[] = [];
    importar.mockImplementation(async () => (ordem.push("adn"), RESUMO_ADN));
    consultar.mockImplementation(async () => (ordem.push("nfe"), RESUMO_NFE));
    processarPendentes.mockImplementation(async () => (ordem.push("vinculo"), RESUMO_VINCULO));
    const r = await servico.executar("job");
    expect(ordem).toEqual(["adn", "nfe", "vinculo"]); // (a ciencia entra entre nfe e vinculo: ver o bloco do plano 60-10)
    expect(r).toEqual({ executou: true, resultado: { adn: RESUMO_ADN, vinculo: RESUMO_VINCULO, nfe: { ...RESUMO_NFE, ciencias: RESUMO_CIENCIAS }, erros: [] } });
  });

  it("excecao da NF-e entra em erros como nfe, nfe fica nulo e ADN e vinculo seguem", async () => {
    const { servico, logger } = montarServico({
      env: { NFE_DISTRIBUICAO_ATIVA: "true" },
      nfe: async () => {
        throw new Error("sefaz caiu -----BEGIN PRIVATE KEY----- abc");
      },
    });
    const r = await servico.executar("manual");
    expect(r).toEqual({ executou: true, resultado: { adn: RESUMO_ADN, vinculo: RESUMO_VINCULO, nfe: null, erros: ["nfe"] } });
    const logs = JSON.stringify([...logger.log.mock.calls, ...logger.warn.mock.calls, ...logger.error.mock.calls]);
    expect(logs).not.toContain("-----BEGIN");
  });

  it.each(["aguarde", "desligada"])("status %s da NF-e nao e erro", async (status) => {
    const { servico } = montarServico({ env: { NFE_DISTRIBUICAO_ATIVA: "true" }, nfe: async () => ({ ...RESUMO_NFE, status }) });
    const r = await servico.executar("manual");
    expect(r).toMatchObject({ executou: true, resultado: { erros: [], nfe: { status } } });
  });

  it("falha do ADN com NF-e ligada ainda consulta a NF-e e roda o vinculo", async () => {
    const { servico, consultar, processarPendentes } = montarServico({
      env: { NFE_DISTRIBUICAO_ATIVA: "true" },
      adn: async () => {
        throw new Error("adn fora");
      },
    });
    const r = await servico.executar("manual");
    expect(consultar).toHaveBeenCalledTimes(1);
    expect(processarPendentes).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ resultado: { adn: null, nfe: RESUMO_NFE, erros: ["adn"] } });
  });

  it("status().nfe e nulo com a flag desligada e nao consulta notaEntrada", async () => {
    const { servico, countNota } = montarServico({ cienciasHom: 5 });
    expect((await servico.status()).nfe).toBeNull();
    expect(countNota).not.toHaveBeenCalled();
  });

  it("status().nfe ligada le a linha do ambiente atual (homologacao por padrao) e conta cienciasHomologacao", async () => {
    const quando = new Date("2026-12-03T10:00:00.000Z");
    const espera = new Date("2026-12-03T11:00:00.000Z");
    const { servico, findUnique, countNota } = montarServico({
      env: { NFE_DISTRIBUICAO_ATIVA: "true" },
      cienciasHom: 2,
      linhas: {
        "sefaz-nfe-hom": { ultimoNsu: BigInt("9007199254740993"), esperaAte: espera, ultimaExecucaoEm: quando, ultimoErro: "x".repeat(400), ultimoResumo: RESUMO_NFE },
        "sefaz-nfe": { ultimoNsu: BigInt(1), esperaAte: null, ultimaExecucaoEm: null, ultimoErro: "producao", ultimoResumo: null },
      },
    });
    const s = await servico.status();
    expect(findUnique).toHaveBeenCalledWith({ where: { fonte: "sefaz-nfe-hom" } });
    expect(findUnique).not.toHaveBeenCalledWith({ where: { fonte: "sefaz-nfe" } });
    expect(s.nfe).toEqual({
      ambiente: "homologacao",
      ultimaExecucaoEm: quando.toISOString(),
      esperaAte: espera.toISOString(),
      ultimoErro: "x".repeat(300),
      resumo: RESUMO_NFE,
      cienciasHomologacao: 2,
    });
    expect(countNota).toHaveBeenCalledWith({ where: { origem: "sefaz-hom", cienciaStatus: "enviada" } });
    expect(() => JSON.stringify(s)).not.toThrow();
  });

  it("status().nfe com NFE_DISTRIBUICAO_AMBIENTE=producao le a linha sefaz-nfe", async () => {
    const { servico, findUnique } = montarServico({
      env: { NFE_DISTRIBUICAO_ATIVA: "true", NFE_DISTRIBUICAO_AMBIENTE: "producao" },
      linhas: { "sefaz-nfe": { ultimoNsu: BigInt(3), esperaAte: null, ultimaExecucaoEm: null, ultimoErro: null, ultimoResumo: null } },
    });
    const s = await servico.status();
    expect(findUnique).toHaveBeenCalledWith({ where: { fonte: "sefaz-nfe" } });
    expect(s.nfe).toMatchObject({ ambiente: "producao", esperaAte: null, resumo: null });
  });

  it("status().nfe com linha ausente devolve nulos mas ambiente preenchido", async () => {
    const { servico } = montarServico({ env: { NFE_DISTRIBUICAO_ATIVA: "true" } });
    const s = await servico.status();
    expect(s.nfe).toEqual({ ambiente: "homologacao", ultimaExecucaoEm: null, esperaAte: null, ultimoErro: null, resumo: null, cienciasHomologacao: 0 });
  });
});

describe("DfeReceitaService: ciencia da NF-e (Fase 60, plano 60-10)", () => {
  const LIGADA = { NFE_DISTRIBUICAO_ATIVA: "true" };

  it("flag desligada (ausente ou diferente de true): a ciencia nao e chamada e nfe e nulo", async () => {
    for (const valor of [undefined, "", "TRUE", "1", " true", "false"]) {
      const { servico, registrarCienciasPendentes } = montarServico({ env: { NFE_DISTRIBUICAO_ATIVA: valor } });
      const r = await servico.executar("manual");
      expect(registrarCienciasPendentes).not.toHaveBeenCalled();
      expect(r).toMatchObject({ executou: true, resultado: { nfe: null, erros: [] } });
    }
  });

  it("ligada: ordem ADN, NF-e, ciencia, vinculo e nfe.ciencias recebe o resumo", async () => {
    const { servico, importar, consultar, registrarCienciasPendentes, processarPendentes } = montarServico({ env: LIGADA });
    const ordem: string[] = [];
    importar.mockImplementation(async () => (ordem.push("adn"), RESUMO_ADN));
    consultar.mockImplementation(async () => (ordem.push("nfe"), RESUMO_NFE));
    registrarCienciasPendentes.mockImplementation(async () => (ordem.push("ciencia"), RESUMO_CIENCIAS));
    processarPendentes.mockImplementation(async () => (ordem.push("vinculo"), RESUMO_VINCULO));
    const r = await servico.executar("job");
    expect(ordem).toEqual(["adn", "nfe", "ciencia", "vinculo"]);
    expect(r).toEqual({
      executou: true,
      resultado: { adn: RESUMO_ADN, vinculo: RESUMO_VINCULO, nfe: { ...RESUMO_NFE, ciencias: RESUMO_CIENCIAS }, erros: [] },
    });
  });

  it("a ciencia roda mesmo quando a consulta de NF-e devolveu aguarde", async () => {
    const { servico, registrarCienciasPendentes } = montarServico({ env: LIGADA, nfe: async () => ({ ...RESUMO_NFE, status: "aguarde" }) });
    const r = await servico.executar("manual");
    expect(registrarCienciasPendentes).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ resultado: { erros: [], nfe: { status: "aguarde", ciencias: RESUMO_CIENCIAS } } });
  });

  it("excecao da ciencia entra em erros como ciencia, sem derrubar ADN, NF-e nem vinculo; log truncado e sem PEM", async () => {
    const { servico, logger } = montarServico({
      env: LIGADA,
      ciencia: async () => {
        throw new Error("x".repeat(500) + "-----BEGIN PRIVATE KEY----- abc");
      },
    });
    const r = await servico.executar("manual");
    expect(r).toEqual({
      executou: true,
      resultado: { adn: RESUMO_ADN, vinculo: RESUMO_VINCULO, nfe: { ...RESUMO_NFE, ciencias: null }, erros: ["ciencia"] },
    });
    const avisos = logger.warn.mock.calls.map((c: unknown[]) => String(c[0]));
    expect(avisos.some((m: string) => m.includes("ciencia"))).toBe(true);
    expect(avisos.every((m: string) => m.length <= 400)).toBe(true);
    expect(JSON.stringify([...logger.log.mock.calls, ...logger.warn.mock.calls])).not.toContain("-----BEGIN");
  });

  it("consulta de NF-e com excecao (nfe nulo): a ciencia ainda e tentada e so vai para o log", async () => {
    const { servico, registrarCienciasPendentes, logger } = montarServico({
      env: LIGADA,
      nfe: async () => {
        throw new Error("sefaz caiu");
      },
    });
    const r = await servico.executar("manual");
    expect(registrarCienciasPendentes).toHaveBeenCalledTimes(1);
    expect(r).toEqual({ executou: true, resultado: { adn: RESUMO_ADN, vinculo: RESUMO_VINCULO, nfe: null, erros: ["nfe"] } });
    const logs = JSON.stringify(logger.log.mock.calls);
    expect(logs).toContain("ciencias=");
  });
});
