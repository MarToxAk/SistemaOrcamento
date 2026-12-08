import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from "@nestjs/common";
import { ApiHeader, ApiOperation, ApiSecurity, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";

import { AdminOnly } from "../security/admin.decorator";
import { THROTTLE_SENSITIVE } from "../security/throttle.config";
import { CotacaoEnvioService } from "./cotacao-envio.service";
import type { CanaisCotacao, EnvioListado, ResultadoEnvio } from "./cotacao-envio.service";
import { EnviarDto } from "./dto/cotacao-envio.dto";

/**
 * Envio da cotacao e do pedido de compra aos fornecedores (Fase 61, plano 61-13). Admin-only no nivel da classe.
 * Um fornecedor por requisicao, sempre com confirmar true; nada e agendado nem automatico.
 */
@ApiTags("Cotacoes")
@ApiSecurity("InternalApiKey")
@ApiHeader({ name: "x-admin-api-key", required: true })
@AdminOnly()
@Controller("cotacoes")
export class CotacaoEnvioController {
  constructor(private readonly envio: CotacaoEnvioService) {}

  @Get(":id/canais")
  @ApiOperation({ summary: "Estado dos canais de envio, validade do link e contatos validos por fornecedor" })
  canais(@Param("id", new ParseUUIDPipe()) id: string): Promise<CanaisCotacao> {
    return this.envio.canais(id);
  }

  @Get(":id/envios")
  @ApiOperation({ summary: "Auditoria dos envios (sem telefone nem e-mail)" })
  envios(@Param("id", new ParseUUIDPipe()) id: string): Promise<EnvioListado[]> {
    return this.envio.listarEnvios(id);
  }

  @Throttle({ default: THROTTLE_SENSITIVE })
  @Post(":id/fornecedores/:fornecedorId/enviar")
  @HttpCode(200)
  @ApiOperation({ summary: "Envia a cotacao a um fornecedor por WhatsApp e/ou e-mail (confirmar true)" })
  enviarCotacao(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("fornecedorId", new ParseUUIDPipe()) fornecedorId: string,
    @Body() dto: EnviarDto,
  ): Promise<{ resultados: ResultadoEnvio[] }> {
    return this.envio.enviarCotacao(id, fornecedorId, dto);
  }

  @Throttle({ default: THROTTLE_SENSITIVE })
  @Post("pedidos/:pedidoId/enviar")
  @HttpCode(200)
  @ApiOperation({ summary: "Envia o pedido de compra (com o PDF) ao fornecedor vencedor (confirmar true)" })
  enviarPedido(
    @Param("pedidoId", new ParseUUIDPipe()) pedidoId: string,
    @Body() dto: EnviarDto,
  ): Promise<{ resultados: ResultadoEnvio[] }> {
    return this.envio.enviarPedido(pedidoId, dto);
  }
}
