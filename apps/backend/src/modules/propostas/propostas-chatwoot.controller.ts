import { Body, Controller, HttpCode, Param, ParseUUIDPipe, Post } from "@nestjs/common";
import { ApiOperation, ApiSecurity, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";

import { THROTTLE_SENSITIVE } from "../security/throttle.config";
import { EnviarPropostaChatwootDto } from "./dto/propostas.dto";
import { PropostaEnviadaChatwoot, PropostasChatwootService } from "./propostas-chatwoot.service";

/**
 * Envio do PDF da proposta ao Chatwoot (Fase 58, D-17). Rota aberta (so a chave interna, como o restante das
 * propostas): a pagina e usada dentro do Chatwoot sem chave admin (D-25). As protecoes sao a verificacao da conversa,
 * o limite de envios e as travas de status e PDF no servico. Fica em controller proprio para nao alterar o
 * construtor do PropostasController.
 */
@ApiTags("Propostas")
@ApiSecurity("InternalApiKey")
@Controller("propostas")
export class PropostasChatwootController {
  constructor(private readonly propostasChatwoot: PropostasChatwootService) {}

  @Post(":id/enviar-chatwoot")
  @HttpCode(200)
  @Throttle({ default: THROTTLE_SENSITIVE })
  @ApiOperation({ summary: "Enviar o PDF oficial da proposta para uma conversa do Chatwoot" })
  async enviar(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: EnviarPropostaChatwootDto,
  ): Promise<PropostaEnviadaChatwoot> {
    return this.propostasChatwoot.enviar(id, dto.conversationId);
  }
}
