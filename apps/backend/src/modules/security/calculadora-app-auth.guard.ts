import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { timingSafeEqual } from "crypto";

import { CALCULADORA_APP_KEY_HEADER } from "./security.constants";

/** Chaves usadas por muitos clientes: a chave dedicada nao pode repetir nenhuma delas. */
const CHAVES_COMPARTILHADAS = ["INTERNAL_API_KEY", "ADMIN_API_KEY", "ATHOS_API_TOKEN"];

/** Chave dedicada da conferencia de IBS/CBS (CALCULADORA_RTC_APP_KEY). Sem ela, tudo e recusado. */
@Injectable()
export class CalculadoraAppAuthGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ headers: Record<string, string | string[] | undefined> }>();
    const headerValue = request.headers[CALCULADORA_APP_KEY_HEADER];

    const provided = Array.isArray(headerValue) ? headerValue[0] : headerValue;
    const expected = this.configService.get<string>("CALCULADORA_RTC_APP_KEY") ?? "";

    if (!provided || !expected) {
      throw new UnauthorizedException("Chave da calculadora ausente");
    }

    if (CHAVES_COMPARTILHADAS.some((nome) => this.configService.get<string>(nome) === expected)) {
      throw new UnauthorizedException("Chave da calculadora invalida");
    }

    const providedBuffer = Buffer.from(String(provided), "utf8");
    const expectedBuffer = Buffer.from(expected, "utf8");

    const sameLength = providedBuffer.length === expectedBuffer.length;
    const matches = sameLength && timingSafeEqual(providedBuffer, expectedBuffer);

    if (!matches) {
      throw new UnauthorizedException("Chave da calculadora invalida");
    }

    return true;
  }
}
