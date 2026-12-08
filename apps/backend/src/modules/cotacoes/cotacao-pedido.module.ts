import { Module } from "@nestjs/common";

import { CotacaoComparacaoService } from "./cotacao-comparacao.service";
import { CotacaoPedidoController } from "./cotacao-pedido.controller";
import { CotacoesModule } from "./cotacoes.module";
import { PedidoCompraService } from "./pedido-compra.service";

/**
 * Comparacao e pedidos de compra (Fase 61). Dono: plano 61-10 (estendido pelo plano 61-19 com o PDF do pedido).
 * Importa o CotacoesModule; este modulo nunca e importado por ele (sem ciclo). O DatabaseModule e global
 * (PrismaService) e o ConfigModule tambem (ConfigService).
 */
@Module({
  imports: [CotacoesModule],
  controllers: [CotacaoPedidoController],
  providers: [CotacaoComparacaoService, PedidoCompraService],
  exports: [CotacaoComparacaoService, PedidoCompraService],
})
export class CotacaoPedidoModule {}
