import { Module } from "@nestjs/common";

import { CotacoesController } from "./cotacoes.controller";
import { CotacoesService } from "./cotacoes.service";

/**
 * Cotacao de precos (Fase 61). O DatabaseModule e global (PrismaService). Este modulo NUNCA importa os
 * modulos reservados (CotacaoLinkModule, CotacaoPedidoModule, CotacaoPrecosModule, CotacaoEnvioModule):
 * eles importam este, e nao o contrario, para que nao haja ciclo.
 */
@Module({
  controllers: [CotacoesController],
  providers: [CotacoesService],
  exports: [CotacoesService],
})
export class CotacoesModule {}
