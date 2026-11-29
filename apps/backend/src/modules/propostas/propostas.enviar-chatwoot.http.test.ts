/**
 * Teste HTTP da rota de envio do PDF da proposta ao Chatwoot (Fase 58, plano 58-07): guard real da chave interna e
 * ValidationPipe igual ao main.ts. O servico e simulado: nenhum Chatwoot real e alcancado.
 */
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";

import { InternalAuthGuard } from "../security/internal-auth.guard";
import { PropostasChatwootController } from "./propostas-chatwoot.controller";
import { PropostasChatwootService } from "./propostas-chatwoot.service";

const CHAVE_INTERNA = "chave-interna-teste-58";
const ID = "3f2b8c1e-4d5a-4b6c-9d7e-1a2b3c4d5e6f";

describe("PropostasChatwootController (HTTP, 58-07)", () => {
  let app: INestApplication;
  let base = "";
  let anterior: string | undefined;
  const enviar = jest.fn();

  async function chamar(caminho: string, corpo: unknown, chave: string | null = CHAVE_INTERNA) {
    const h: Record<string, string> = { "content-type": "application/json" };
    if (chave) h["x-internal-api-key"] = chave;
    const res = await fetch(`${base}/api${caminho}`, { method: "POST", headers: h, body: JSON.stringify(corpo) });
    const json = (await res.json()) as Record<string, unknown>;
    return { status: res.status, json };
  }

  beforeAll(async () => {
    anterior = process.env.INTERNAL_API_KEY;
    process.env.INTERNAL_API_KEY = CHAVE_INTERNA;
    const modulo = await Test.createTestingModule({
      controllers: [PropostasChatwootController],
      providers: [
        { provide: PropostasChatwootService, useValue: { enviar } },
        { provide: ConfigService, useValue: { get: (k: string) => process.env[k] } },
        { provide: APP_GUARD, useClass: InternalAuthGuard },
      ],
    }).compile();
    app = modulo.createNestApplication();
    app.setGlobalPrefix("api");
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    await app.listen(0, "127.0.0.1");
    base = (await app.getUrl()).replace("[::1]", "127.0.0.1");
  });

  afterAll(async () => {
    if (app) await app.close();
    if (anterior === undefined) delete process.env.INTERNAL_API_KEY;
    else process.env.INTERNAL_API_KEY = anterior;
  });

  beforeEach(() => {
    enviar.mockReset().mockResolvedValue({ enviada: true, mensagem: "PDF enviado ao Chatwoot.", conversationId: 999999001 });
  });

  it("id UUID e conversationId valido -> 200 e chama enviar uma vez", async () => {
    const r = await chamar(`/propostas/${ID}/enviar-chatwoot`, { conversationId: 999999001 });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ enviada: true });
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(enviar).toHaveBeenCalledWith(ID, 999999001);
  });

  it.each([
    ["zero", { conversationId: 0 }],
    ["ausente", {}],
    ["texto", { conversationId: "abc" }],
    ["propriedade extra", { conversationId: 999999001, extra: 1 }],
    ["acima do INT4", { conversationId: 2147483648 }],
  ])("corpo invalido (%s) -> 400 sem chamar o servico", async (_nome, corpo) => {
    const r = await chamar(`/propostas/${ID}/enviar-chatwoot`, corpo);
    expect(r.status).toBe(400);
    expect(enviar).not.toHaveBeenCalled();
  });

  it("sem a chave interna -> 401", async () => {
    const r = await chamar(`/propostas/${ID}/enviar-chatwoot`, { conversationId: 999999001 }, null);
    expect(r.status).toBe(401);
    expect(enviar).not.toHaveBeenCalled();
  });

  it("id que nao e UUID -> 400", async () => {
    const r = await chamar("/propostas/nao-e-uuid/enviar-chatwoot", { conversationId: 999999001 });
    expect(r.status).toBe(400);
    expect(enviar).not.toHaveBeenCalled();
  });
});
