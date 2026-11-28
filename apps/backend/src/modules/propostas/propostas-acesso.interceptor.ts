import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Observable } from "rxjs";
import { map } from "rxjs/operators";

import { ADMIN_API_KEY_HEADER } from "../security/security.constants";
import { chaveAdminValida, ocultarSenhaBalcao } from "./propostas-acesso.util";

/**
 * Oculta senhaBalcao (senha do orcamento no balcao do Athos) em toda resposta do modulo de propostas quando a
 * requisicao nao traz chave admin valida (T-56-15). Nao exige a chave admin e nao relaxa a chave interna, que
 * continua sendo exigida pelo InternalAuthGuard global. Handlers que respondem pelo `@Res()` (PDF) devolvem
 * undefined e passam intactos.
 */
@Injectable()
export class OcultarSenhaBalcaoInterceptor implements NestInterceptor {
  constructor(private readonly config: ConfigService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<{ headers?: Record<string, string | string[] | undefined> }>();
    const cabecalho = request.headers?.[ADMIN_API_KEY_HEADER];
    const ehAdmin = chaveAdminValida(cabecalho, this.config.get<string>("ADMIN_API_KEY"));
    return next.handle().pipe(map((corpo) => ocultarSenhaBalcao(corpo, ehAdmin)));
  }
}
