/**
 * Webhook PIX: a EFI acrescenta "/pix" ao endereco cadastrado (desde 09/12/2026 as notificacoes chegavam em
 * ".../webhook/payment/pix/pix" e caiam em 404). E o cadastro do webhook so roda depois que o servidor sobe.
 */
import { RequestMethod } from "@nestjs/common";
import { METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";

import { EfiController } from "./efi.controller";
import { EfiService, REGISTRO_WEBHOOK_PIX_ESPERAS_MS } from "./efi.service";

describe("EfiController - rota do webhook PIX", () => {
  it("aceita POST em webhook/payment/pix e em webhook/payment/pix/pix no mesmo handler", () => {
    const handler = EfiController.prototype.handleWebhookPix;
    const caminhos = Reflect.getMetadata(PATH_METADATA, handler);
    expect(caminhos).toEqual(expect.arrayContaining(["webhook/payment/pix", "webhook/payment/pix/pix"]));
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.POST);
  });

  it("encaminha o payload de /pix/pix para processWebhook", async () => {
    const efi = { processWebhook: jest.fn().mockResolvedValue({ received: true }) };
    const controller = new EfiController(efi as unknown as EfiService);
    const payload = { pix: [{ endToEndId: "E123", txid: "orc1", valor: "1.00" }] };
    await controller.handleWebhookPix(payload, undefined, "assinatura");
    expect(efi.processWebhook).toHaveBeenCalledWith(payload, "assinatura");
  });
});

describe("EfiService - cadastro do webhook PIX depois do boot", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  function criar(resultados: Array<{ registered: boolean; reason: string } | Error>) {
    const service = new EfiService({ get: () => undefined } as never, {} as never, {} as never, {} as never);
    const spy = jest.spyOn(service, "registerPixWebhook").mockImplementation(async () => {
      const r = resultados.shift() ?? { registered: true, reason: "ok" };
      if (r instanceof Error) throw r;
      return r;
    });
    return { service, spy };
  }

  async function avancar(ms: number) {
    await jest.advanceTimersByTimeAsync(ms);
  }

  it("onModuleInit nao cadastra na hora (servidor ainda nao escuta)", async () => {
    const { service, spy } = criar([{ registered: true, reason: "ok" }]);
    await service.onModuleInit();
    expect(spy).not.toHaveBeenCalled();
    await avancar(REGISTRO_WEBHOOK_PIX_ESPERAS_MS[0]);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("tenta de novo quando a EFI recusa (ex.: 502 na validacao) e para no limite", async () => {
    const erro = { registered: false, reason: "efi_api_error" };
    const { service, spy } = criar([erro, erro, erro, erro]);
    await service.onModuleInit();
    for (const espera of REGISTRO_WEBHOOK_PIX_ESPERAS_MS) await avancar(espera);
    await avancar(600_000);
    expect(spy).toHaveBeenCalledTimes(REGISTRO_WEBHOOK_PIX_ESPERAS_MS.length);
  });

  it("nao repete quando falta configuracao (motivo diferente de erro da EFI)", async () => {
    const { service, spy } = criar([{ registered: false, reason: "missing_pix_key" }]);
    await service.onModuleInit();
    await avancar(600_000);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("excecao inesperada tambem agenda nova tentativa", async () => {
    const { service, spy } = criar([new Error("rede"), { registered: true, reason: "ok" }]);
    await service.onModuleInit();
    await avancar(REGISTRO_WEBHOOK_PIX_ESPERAS_MS[0]);
    await avancar(REGISTRO_WEBHOOK_PIX_ESPERAS_MS[1]);
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
