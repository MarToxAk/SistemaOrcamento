import "reflect-metadata";

import { BadGatewayException, ConflictException, RequestMethod } from "@nestjs/common";
import { METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";

import { IS_PUBLIC_KEY } from "../security/security.constants";
import { CobrancaReceitaController } from "./cobranca-receita.controller";

const ADN = {
  lotes: 1,
  documentos: 2,
  prestadorCriadas: 1,
  prestadorAtualizadas: 0,
  prestadorJaExistentes: 0,
  invalidos: 0,
  outrosDocumentos: 1,
  ultimoNsu: 2,
  parouPor: "E2220" as const,
};
const VINCULO = { avaliadas: 2, vinculadas: 1, sugestoes: 1, clientesIdentificados: 2, semCliente: 0, erros: 0 };

const STATUS = {
  emAndamento: false,
  jobAtivo: true,
  adn: { ultimaExecucaoEm: "2026-12-03T07:10:00.000Z", ultimoErro: null, resumo: ADN, ultimoNsu: "2" },
  vinculo: null,
  nfe: null,
  sugestoesPendentes: 3,
};

function montar(opcoes: { executar?: jest.Mock; status?: jest.Mock } = {}) {
  const dfe = {
    executar: opcoes.executar ?? jest.fn(),
    status: opcoes.status ?? jest.fn(async () => STATUS),
  };
  const controller = new CobrancaReceitaController(dfe as never);
  (controller as any).logger = { log: jest.fn(), warn: jest.fn() };
  return { controller, dfe };
}

describe("CobrancaReceitaController", () => {
  it("expoe POST notas/buscar-receita e GET notas/buscar-receita/status, sem @Public", () => {
    expect(Reflect.getMetadata(PATH_METADATA, CobrancaReceitaController)).toBe("cobranca");
    const post = CobrancaReceitaController.prototype.buscar;
    const get = CobrancaReceitaController.prototype.status;
    expect(Reflect.getMetadata(PATH_METADATA, post)).toBe("notas/buscar-receita");
    expect(Reflect.getMetadata(METHOD_METADATA, post)).toBe(RequestMethod.POST);
    expect(Reflect.getMetadata(PATH_METADATA, get)).toBe("notas/buscar-receita/status");
    expect(Reflect.getMetadata(METHOD_METADATA, get)).toBe(RequestMethod.GET);
    for (const handler of [post, get]) {
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
    }
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, CobrancaReceitaController)).toBeUndefined();
  });

  it("devolve { ok, resumo: { adn, vinculo, nfe } } via executar('manual')", async () => {
    const executar = jest.fn(async () => ({
      executou: true,
      resultado: { adn: ADN, vinculo: VINCULO, nfe: null, erros: [] },
    }));
    const { controller, dfe } = montar({ executar });
    await expect(controller.buscar()).resolves.toEqual({ ok: true, resumo: { adn: ADN, vinculo: VINCULO, nfe: null } });
    expect(dfe.executar).toHaveBeenCalledWith("manual");
  });

  it("vinculo nulo (etapa falhou) ainda responde 200", async () => {
    const executar = jest.fn(async () => ({
      executou: true,
      resultado: { adn: ADN, vinculo: null, nfe: null, erros: ["vinculo"] },
    }));
    const { controller } = montar({ executar });
    await expect(controller.buscar()).resolves.toEqual({ ok: true, resumo: { adn: ADN, vinculo: null, nfe: null } });
  });

  it("busca ja em andamento vira 409", async () => {
    const executar = jest.fn(async () => ({ executou: false, motivo: "em_andamento" }));
    const { controller } = montar({ executar });
    const erro = await controller.buscar().catch((e) => e);
    expect(erro).toBeInstanceOf(ConflictException);
    expect(erro.message).toBe("Já existe uma busca em andamento.");
  });

  it("ADN falhou (adn nulo) vira 502 generico", async () => {
    const executar = jest.fn(async () => ({
      executou: true,
      resultado: { adn: null, vinculo: VINCULO, nfe: null, erros: ["adn"] },
    }));
    const { controller } = montar({ executar });
    const erro = await controller.buscar().catch((e) => e);
    expect(erro).toBeInstanceOf(BadGatewayException);
    expect(String(erro.message)).toContain("Receita");
  });

  it("excecao inesperada do orquestrador vira 502 generico, sem texto interno", async () => {
    const executar = jest.fn().mockRejectedValue(new Error("segredo interno"));
    const { controller } = montar({ executar });
    const erro = await controller.buscar().catch((e) => e);
    expect(erro).toBeInstanceOf(BadGatewayException);
    expect(String(erro.message)).not.toContain("segredo interno");
    expect((controller as any).logger.warn).toHaveBeenCalledWith(expect.stringContaining("segredo interno"));
  });

  it("GET status devolve exatamente o objeto do servico", async () => {
    const { controller, dfe } = montar();
    await expect(controller.status()).resolves.toBe(STATUS);
    expect(dfe.status).toHaveBeenCalledTimes(1);
  });
});
