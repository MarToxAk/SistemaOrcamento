import { ExecutionContext, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { CalculadoraAppAuthGuard } from "./calculadora-app-auth.guard";

function makeContext(headers: Record<string, string | string[] | undefined>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ headers }) }),
  } as unknown as ExecutionContext;
}

function makeGuard(env: Record<string, string | undefined>): CalculadoraAppAuthGuard {
  return new CalculadoraAppAuthGuard({ get: (key: string) => env[key] } as unknown as ConfigService);
}

const ENV = {
  CALCULADORA_RTC_APP_KEY: "chave-dedicada-valida",
  INTERNAL_API_KEY: "chave-interna",
  ADMIN_API_KEY: "chave-admin",
  ATHOS_API_TOKEN: "token-athos",
};
const HEADER = "x-calculadora-api-key";

describe("CalculadoraAppAuthGuard", () => {
  it("accepts the dedicated key", () => {
    expect(makeGuard(ENV).canActivate(makeContext({ [HEADER]: ENV.CALCULADORA_RTC_APP_KEY }))).toBe(true);
  });

  it.each([
    ["no header", {}],
    ["wrong key of the same size", { [HEADER]: "chave-dedicada-errada" }],
    ["wrong key of another size", { [HEADER]: "curta" }],
    ["the key in the internal header", { "x-internal-api-key": ENV.CALCULADORA_RTC_APP_KEY }],
    ["the key in the admin header", { "x-admin-api-key": ENV.CALCULADORA_RTC_APP_KEY }],
  ])("rejects %s", (_nome, headers) => {
    expect(() => makeGuard(ENV).canActivate(makeContext(headers))).toThrow(UnauthorizedException);
  });

  it.each([undefined, ""])("rejects everything with the env key %p", (valor) => {
    const guard = makeGuard({ ...ENV, CALCULADORA_RTC_APP_KEY: valor });
    expect(() => guard.canActivate(makeContext({ [HEADER]: valor }))).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(makeContext({ [HEADER]: "qualquer" }))).toThrow(UnauthorizedException);
  });

  it.each(["INTERNAL_API_KEY", "ADMIN_API_KEY", "ATHOS_API_TOKEN"] as const)("rejects when the dedicated key repeats %s", (nome) => {
    const guard = makeGuard({ ...ENV, CALCULADORA_RTC_APP_KEY: ENV[nome] });
    expect(() => guard.canActivate(makeContext({ [HEADER]: ENV[nome] }))).toThrow(UnauthorizedException);
  });
});
