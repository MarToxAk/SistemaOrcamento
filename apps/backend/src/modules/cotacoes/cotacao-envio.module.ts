import { Module } from "@nestjs/common";

import { ChatwootModule } from "../integrations/chatwoot/chatwoot.module";
import { CotacaoEmailService } from "./cotacao-email.service";
import { CotacaoEnvioController } from "./cotacao-envio.controller";
import { CotacaoEnvioService } from "./cotacao-envio.service";
import { CotacaoLinkModule } from "./cotacao-link.module";
import { CotacaoPedidoModule } from "./cotacao-pedido.module";
import { CotacoesModule } from "./cotacoes.module";

/**
 * Envio da cotacao e do pedido aos fornecedores (Fase 61, plano 61-13; D-13, D-15, D-16, D-17, D-19).
 * Importa CotacoesModule (planilha), CotacaoLinkModule (link publico), CotacaoPedidoModule (pedido e PDF) e
 * ChatwootModule (contato, conversa e mensagem); nenhum deles importa este modulo (sem ciclo). O e-mail usa a conta
 * COTACAO_SMTP_* pelo CotacaoEmailService. DatabaseModule e ConfigModule sao globais.
 */
@Module({
  imports: [CotacoesModule, CotacaoLinkModule, CotacaoPedidoModule, ChatwootModule],
  controllers: [CotacaoEnvioController],
  providers: [CotacaoEmailService, CotacaoEnvioService],
  exports: [CotacaoEnvioService],
})
export class CotacaoEnvioModule {}
