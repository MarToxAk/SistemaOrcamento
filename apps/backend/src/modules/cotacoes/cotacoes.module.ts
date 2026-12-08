import { Module } from "@nestjs/common";

import { CotacaoImportacaoController } from "./cotacao-importacao.controller";
import { CotacaoImportacaoService } from "./cotacao-importacao.service";
import { CotacaoRevisaoService } from "./cotacao-revisao.service";
import { CotacoesController } from "./cotacoes.controller";
import { CotacoesService } from "./cotacoes.service";

/**
 * Cotacao de precos (Fase 61). O DatabaseModule e global (PrismaService). Este modulo NUNCA importa os
 * quatro modulos reservados da fase (link, pedido, precos e envio): eles importam este, e nao o contrario,
 * para que nao haja ciclo.
 */
@Module({
  controllers: [CotacoesController, CotacaoImportacaoController],
  providers: [CotacoesService, CotacaoImportacaoService, CotacaoRevisaoService],
  exports: [CotacoesService, CotacaoImportacaoService, CotacaoRevisaoService],
})
export class CotacoesModule {}
