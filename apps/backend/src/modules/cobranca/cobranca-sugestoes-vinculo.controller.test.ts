import "reflect-metadata";

import { BadRequestException, ConflictException, HttpStatus, ParseIntPipe, RequestMethod, ValidationPipe } from "@nestjs/common";
import { HTTP_CODE_METADATA, METHOD_METADATA, PATH_METADATA, ROUTE_ARGS_METADATA } from "@nestjs/common/constants";

import { IS_PUBLIC_KEY } from "../security/security.constants";
import {
  CobrancaSugestoesVinculoController,
  ListarSugestoesVinculoQueryDto,
} from "./cobranca-sugestoes-vinculo.controller";

function montar() {
  const service = {
    listar: jest.fn().mockResolvedValue({ itens: [] }),
    confirmar: jest.fn().mockResolvedValue(undefined),
    rejeitar: jest.fn().mockResolvedValue(undefined),
    desfazer: jest.fn().mockResolvedValue(undefined),
  };
  const controller = new CobrancaSugestoesVinculoController(service as any);
  return { controller, service };
}

const proto = CobrancaSugestoesVinculoController.prototype as any;

function rota(metodo: string) {
  return {
    path: Reflect.getMetadata(PATH_METADATA, proto[metodo]),
    method: Reflect.getMetadata(METHOD_METADATA, proto[metodo]),
    http: Reflect.getMetadata(HTTP_CODE_METADATA, proto[metodo]),
  };
}

describe("CobrancaSugestoesVinculoController", () => {
  it("rotas: GET e POST sob /cobranca/notas/sugestoes-vinculo, POST com 200", () => {
    expect(Reflect.getMetadata(PATH_METADATA, CobrancaSugestoesVinculoController)).toBe("cobranca");
    expect(rota("listar")).toMatchObject({ path: "notas/sugestoes-vinculo", method: RequestMethod.GET });
    expect(rota("confirmar")).toEqual({ path: "notas/sugestoes-vinculo/:id/confirmar", method: RequestMethod.POST, http: HttpStatus.OK });
    expect(rota("rejeitar")).toEqual({ path: "notas/sugestoes-vinculo/:id/rejeitar", method: RequestMethod.POST, http: HttpStatus.OK });
    expect(rota("desfazer")).toEqual({ path: "notas/sugestoes-vinculo/:id/desfazer", method: RequestMethod.POST, http: HttpStatus.OK });
  });

  it("nenhum handler (nem a classe) e publico", () => {
    for (const m of ["listar", "confirmar", "rejeitar", "desfazer"]) {
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, proto[m])).toBeUndefined();
    }
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, CobrancaSugestoesVinculoController)).toBeUndefined();
  });

  it("GET sem query usa status pendente; com status=automatica repassa", async () => {
    const { controller, service } = montar();
    await controller.listar({} as any);
    expect(service.listar).toHaveBeenLastCalledWith("pendente");
    await controller.listar({ status: "automatica" } as any);
    expect(service.listar).toHaveBeenLastCalledWith("automatica");
  });

  it("ValidationPipe real: status invalido e 400; pendente/automatica/ausente passam", async () => {
    const pipe = new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true });
    const meta = { type: "query" as const, metatype: ListarSugestoesVinculoQueryDto };
    await expect(pipe.transform({ status: "resolvida" }, meta)).rejects.toBeInstanceOf(BadRequestException);
    await expect(pipe.transform({ status: "pendente" }, meta)).resolves.toMatchObject({ status: "pendente" });
    await expect(pipe.transform({ status: "automatica" }, meta)).resolves.toMatchObject({ status: "automatica" });
    await expect(pipe.transform({}, meta)).resolves.toBeDefined();
    await expect(pipe.transform({ outro: "x" }, meta)).rejects.toBeInstanceOf(BadRequestException);
  });

  it("POSTs respondem { ok: true } e repassam o id inteiro", async () => {
    const { controller, service } = montar();
    await expect(controller.confirmar(7)).resolves.toEqual({ ok: true });
    await expect(controller.rejeitar(8)).resolves.toEqual({ ok: true });
    await expect(controller.desfazer(9)).resolves.toEqual({ ok: true });
    expect(service.confirmar).toHaveBeenCalledWith(7);
    expect(service.rejeitar).toHaveBeenCalledWith(8);
    expect(service.desfazer).toHaveBeenCalledWith(9);
  });

  it("id usa ParseIntPipe: nao numerico e 400", async () => {
    for (const m of ["confirmar", "rejeitar", "desfazer"]) {
      const args = Reflect.getMetadata(ROUTE_ARGS_METADATA, CobrancaSugestoesVinculoController, m);
      const param = Object.values(args as Record<string, { data: string; pipes: unknown[] }>).find((a) => a.data === "id");
      expect(param?.pipes).toContain(ParseIntPipe);
    }
    await expect(new ParseIntPipe().transform("abc", { type: "param" })).rejects.toBeInstanceOf(BadRequestException);
  });

  it("erros 404/409 do servico passam sem alteracao", async () => {
    const { controller, service } = montar();
    const erro = new ConflictException("ja resolvida");
    service.confirmar.mockRejectedValue(erro);
    await expect(controller.confirmar(1)).rejects.toBe(erro);
  });
});
