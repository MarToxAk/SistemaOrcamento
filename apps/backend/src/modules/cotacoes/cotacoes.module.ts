import { Module } from "@nestjs/common";

import { AthosModule } from "../integrations/athos/athos.module";
import { CotacaoFornecedoresController } from "./cotacao-fornecedores.controller";
import { CotacaoFornecedoresService } from "./cotacao-fornecedores.service";
import { CotacaoImportacaoController } from "./cotacao-importacao.controller";
import { CotacaoImportacaoService } from "./cotacao-importacao.service";
import { CotacaoItensController } from "./cotacao-itens.controller";
import { CotacaoItensService } from "./cotacao-itens.service";
import { CotacaoRevisaoService } from "./cotacao-revisao.service";
import { CotacoesController } from "./cotacoes.controller";
import { CotacoesService } from "./cotacoes.service";
import { FornecedorRegistroService } from "./fornecedor-registro.service";

/**
 * Cotacao de precos (Fase 61). O DatabaseModule e global (PrismaService). O AthosModule entra so para a leitura
 * (AthosOrcamentoService e AthosComprasService); cotacoes-athos.guard.test.ts impede qualquer caminho de escrita
 * no Athos (COT-12). Este modulo NUNCA importa os quatro modulos reservados da fase (link, pedido, precos e
 * envio): eles importam este, e nao o contrario, para que nao haja ciclo.
 * As rotas estaticas busca/produtos e busca/fornecedores tem dois segmentos e nao colidem com :id.
 */
@Module({
  imports: [AthosModule],
  controllers: [CotacoesController, CotacaoItensController, CotacaoFornecedoresController, CotacaoImportacaoController],
  providers: [
    CotacoesService,
    CotacaoItensService,
    CotacaoFornecedoresService,
    FornecedorRegistroService,
    CotacaoImportacaoService,
    CotacaoRevisaoService,
  ],
  exports: [
    CotacoesService,
    CotacaoItensService,
    CotacaoFornecedoresService,
    FornecedorRegistroService,
    CotacaoImportacaoService,
    CotacaoRevisaoService,
  ],
})
export class CotacoesModule {}
