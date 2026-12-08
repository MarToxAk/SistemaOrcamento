import { Module, forwardRef } from "@nestjs/common";

import { DatabaseModule } from "../../database/database.module";
import { EventsModule } from "../../events/events.module";
import { QuotesModule } from "../../quotes/quotes.module";
import { AthosController } from "./athos.controller";
import { AthosListenerService } from "./athos-listener.service";
import { AthosService } from "./athos.service";
import { AthosProdutoService } from "./athos-produto.service";
import { ProdutoController } from "./athos-produto.controller";
import { AthosDefaultsService } from "./athos-defaults.service";
// Phase 39 — produto_composto read API
import { AthosProdutoCompostoService } from "./athos-produto-composto.service";
import { ProdutoCompostoController } from "./athos-produto-composto.controller";
// Phase 43 — baixa automatica de contas a receber
import { AthosContaReceberBaixaService } from "./athos-conta-receber-baixa.service";
// Phase 44 — criacao de orcamento no Athos para IA
import { AthosOrcamentoService } from "./athos-orcamento.service";
import { AthosOrcamentoController } from "./athos-orcamento.controller";
import { AthosOrcamentoIdempotenciaService } from "./athos-orcamento-idempotencia.service";
// Phase 61 — leitura de compras e fornecedores para a cotacao de precos
import { AthosComprasService } from "./athos-compras.service";
// Phase 53 — lancamento da venda do orcamento no caixa
import { AthosVendaService } from "./athos-venda.service";
import { AthosVendaController } from "./athos-venda.controller";

@Module({
  imports: [DatabaseModule, EventsModule, forwardRef(() => QuotesModule)],
  providers: [
    AthosService,
    AthosListenerService,
    AthosProdutoService,
    AthosDefaultsService,
    AthosProdutoCompostoService, // Phase 39
    AthosContaReceberBaixaService, // Phase 43
    AthosOrcamentoService, // Phase 44
    AthosOrcamentoIdempotenciaService, // Phase 44 — idempotencia + auditoria (Prisma)
    AthosVendaService, // Phase 53
    AthosComprasService, // Phase 61
  ],
  controllers: [
    AthosController,
    ProdutoController,
    ProdutoCompostoController, // Phase 39
    AthosOrcamentoController, // Phase 44
    AthosVendaController, // Phase 53
  ],
  exports: [AthosService, AthosProdutoService, AthosDefaultsService, AthosContaReceberBaixaService, AthosOrcamentoService, AthosVendaService, AthosComprasService],
  // AthosOrcamentoService exportado (Phase 55): o modulo de propostas le produto com custo (plano 55-06)
  // AthosProdutoCompostoService nao exportado — nenhum outro modulo precisa dele no v2.5
})
export class AthosModule {}
