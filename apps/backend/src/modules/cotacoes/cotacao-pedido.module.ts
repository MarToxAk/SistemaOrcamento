import { Module } from "@nestjs/common";

import { QuotesModule } from "../quotes/quotes.module";
import { CotacaoComparacaoService } from "./cotacao-comparacao.service";
import { CotacaoPedidoController } from "./cotacao-pedido.controller";
import { CotacaoPedidoPdfService } from "./cotacao-pedido-pdf.service";
import { CotacoesModule } from "./cotacoes.module";
import { PedidoCompraService } from "./pedido-compra.service";

/**
 * Comparacao e pedidos de compra (Fase 61). Dono: plano 61-10 (estendido pelo plano 61-19 com o PDF do pedido).
 * Importa o CotacoesModule e o QuotesModule (QuotesPdfStorageService: Chromium e bucket); este modulo nunca e importado por ele (sem ciclo). O DatabaseModule e global
 * (PrismaService) e o ConfigModule tambem (ConfigService).
 */
@Module({
  imports: [CotacoesModule, QuotesModule],
  controllers: [CotacaoPedidoController],
  providers: [CotacaoComparacaoService, PedidoCompraService, CotacaoPedidoPdfService],
  exports: [CotacaoComparacaoService, PedidoCompraService, CotacaoPedidoPdfService],
})
export class CotacaoPedidoModule {}
