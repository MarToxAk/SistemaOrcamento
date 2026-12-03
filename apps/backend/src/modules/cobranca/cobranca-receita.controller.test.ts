import "reflect-metadata";

import { BadGatewayException, ConflictException, RequestMethod } from "@nestjs/common";
import { METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";

import { IS_PUBLIC_KEY } from "../security/security.constants";
import { CobrancaReceitaController } from "./cobranca-receita.controller";

const RESUMO = {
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

function montar(importar: jest.Mock) {
  const controller = new CobrancaReceitaController({ importar } as any);
  (controller as any).logger = { log: jest.fn(), warn: jest.fn() };
  return controller;
}

describe("CobrancaReceitaController", () => {
  it("expoe POST cobranca/notas/buscar-receita, sem @Public", () => {
    expect(Reflect.getMetadata(PATH_METADATA, CobrancaReceitaController)).toBe("cobranca");
    const handler = CobrancaReceitaController.prototype.buscar;
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe("notas/buscar-receita");
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.POST);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, CobrancaReceitaController)).toBeUndefined();
  });

  it("devolve { ok, resumo: { adn, vinculo, nfe } }", async () => {
    const controller = montar(jest.fn().mockResolvedValue(RESUMO));
    await expect(controller.buscar()).resolves.toEqual({ ok: true, resumo: { adn: RESUMO, vinculo: null, nfe: null } });
  });

  it("chamada concorrente recebe 409 e depois da primeira terminar a busca volta a funcionar", async () => {
    let liberar!: (v: typeof RESUMO) => void;
    const importar = jest.fn().mockImplementationOnce(() => new Promise((resolve) => (liberar = resolve)));
    importar.mockResolvedValue(RESUMO);
    const controller = montar(importar);

    const primeira = controller.buscar();
    await expect(controller.buscar()).rejects.toBeInstanceOf(ConflictException);
    liberar(RESUMO);
    await expect(primeira).resolves.toMatchObject({ ok: true });

    await expect(controller.buscar()).resolves.toMatchObject({ ok: true });
    expect(importar).toHaveBeenCalledTimes(2);
  });

  it("falha do importador vira 502 generico e libera a flag", async () => {
    const importar = jest.fn().mockRejectedValueOnce(new Error("segredo interno ADN")).mockResolvedValue(RESUMO);
    const controller = montar(importar);

    const erro = await controller.buscar().catch((e) => e);
    expect(erro).toBeInstanceOf(BadGatewayException);
    expect(String(erro.message)).not.toContain("segredo interno");
    expect((controller as any).logger.warn).toHaveBeenCalledWith(expect.stringContaining("segredo interno ADN"));

    await expect(controller.buscar()).resolves.toMatchObject({ ok: true });
  });
});
