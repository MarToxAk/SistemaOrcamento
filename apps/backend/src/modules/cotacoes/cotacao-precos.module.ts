import { Module } from "@nestjs/common";

import { AthosModule } from "../integrations/athos/athos.module";
import { NfseModule } from "../integrations/nfse/nfse.module";
import { CotacaoCasamentoService } from "./cotacao-casamento.service";
import { CotacaoPrecosController } from "./cotacao-precos.controller";
import { CotacaoPrecosService } from "./cotacao-precos.service";
import { CotacaoSugestaoService } from "./cotacao-sugestao.service";
import { CotacoesModule } from "./cotacoes.module";

/**
 * Precos da cotacao (Fase 61, plano 61-12): ultimo preco pago, alertas, casamento de NF-e e sugestao de
 * fornecedores. AthosModule exporta a leitura de compras e NfseModule exporta NfeItensService (plano 61-09).
 * CotacoesModule nunca importa este modulo (sem ciclo).
 */
@Module({
  imports: [CotacoesModule, AthosModule, NfseModule],
  controllers: [CotacaoPrecosController],
  providers: [CotacaoCasamentoService, CotacaoPrecosService, CotacaoSugestaoService],
  exports: [CotacaoCasamentoService, CotacaoPrecosService, CotacaoSugestaoService],
})
export class CotacaoPrecosModule {}
