import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from "@nestjs/common";
import { ApiHeader, ApiOperation, ApiSecurity, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";

import { AdminOnly } from "../security/admin.decorator";
import { THROTTLE_SENSITIVE } from "../security/throttle.config";
import { CotacaoComparacaoService } from "./cotacao-comparacao.service";
import type { ComparacaoResposta } from "./cotacao-comparacao.service";
import { PedidoCompraService } from "./pedido-compra.service";
import type { PedidoResumo, PedidosGerados } from "./pedido-compra.service";
import { GerarPedidosDto } from "./dto/cotacao-pedido.dto";

/**
 * Comparacao de precos e pedidos de compra (Fase 61, plano 61-10). Admin-only no nivel da classe.
 */
@ApiTags("Cotacoes")
@ApiSecurity("InternalApiKey")
@ApiHeader({ name: "x-admin-api-key", required: true })
@AdminOnly()
@Controller("cotacoes")
export class CotacaoPedidoController {
  constructor(
    private readonly comparacao: CotacaoComparacaoService,
    private readonly pedidos: PedidoCompraService,
  ) {}

  @Get(":id/comparacao")
  @ApiOperation({ summary: "Comparacao item x fornecedor (so respostas aceitas) e compra otimizada" })
  comparar(@Param("id", new ParseUUIDPipe()) id: string): Promise<ComparacaoResposta> {
    return this.comparacao.obter(id);
  }

  @Get(":id/pedidos")
  @ApiOperation({ summary: "Lista os pedidos de compra da cotacao" })
  listar(@Param("id", new ParseUUIDPipe()) id: string): Promise<PedidoResumo[]> {
    return this.pedidos.listar(id);
  }

  @Throttle({ default: THROTTLE_SENSITIVE })
  @Post(":id/pedidos")
  @HttpCode(201)
  @ApiOperation({ summary: "Gera um pedido de compra por fornecedor vencedor (otimizada ou manual)" })
  gerar(@Param("id", new ParseUUIDPipe()) id: string, @Body() dto: GerarPedidosDto): Promise<PedidosGerados> {
    return this.pedidos.gerar(id, dto);
  }

  @Post("pedidos/:pedidoId/cancelar")
  @HttpCode(200)
  @ApiOperation({ summary: "Cancela um pedido de compra e libera seus itens" })
  cancelar(@Param("pedidoId", new ParseUUIDPipe()) pedidoId: string): Promise<PedidoResumo> {
    return this.pedidos.cancelar(pedidoId);
  }
}
