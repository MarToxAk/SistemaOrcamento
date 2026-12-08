import { Module } from "@nestjs/common";

import { CotacaoLinkAdminController } from "./cotacao-link.admin.controller";
import { CotacaoLinkPublicController } from "./cotacao-link.public.controller";
import { CotacaoLinkService } from "./cotacao-link.service";
import { CotacoesModule } from "./cotacoes.module";

/**
 * Link publico de fornecedor (Fase 61, plano 61-08, D-17). Importa CotacoesModule (nunca o contrario, sem ciclo) e
 * exporta CotacaoLinkService: o plano 61-13 chama `garantirLink` ao enviar a cotacao.
 */
@Module({
  imports: [CotacoesModule],
  controllers: [CotacaoLinkAdminController, CotacaoLinkPublicController],
  providers: [CotacaoLinkService],
  exports: [CotacaoLinkService],
})
export class CotacaoLinkModule {}
