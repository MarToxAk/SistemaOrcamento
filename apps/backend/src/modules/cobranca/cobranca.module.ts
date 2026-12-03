import { Module } from "@nestjs/common";

import { AthosModule } from "../integrations/athos/athos.module";
import { EfiModule } from "../integrations/efi/efi.module";
import { NfseModule } from "../integrations/nfse/nfse.module";
import { CobrancaAvisoVencimentoJob } from "./cobranca-aviso-vencimento.job";
import { CobrancaAvisoVencimentoService } from "./cobranca-aviso-vencimento.service";
import { CobrancaBaixaAthosRetryJob } from "./cobranca-baixa-athos-retry.job";
import { CobrancaBaixaAthosService } from "./cobranca-baixa-athos.service";
import { CobrancaBoletoAtualizadoController } from "./cobranca-boleto-atualizado.controller";
import { CobrancaBoletoAtualizadoService } from "./cobranca-boleto-atualizado.service";
import { CobrancaEncargosConfigController } from "./cobranca-encargos-config.controller";
import { CobrancaEncargosConfigService } from "./cobranca-encargos-config.service";
import { CobrancaNotasEntradaController } from "./cobranca-notas-entrada.controller";
import { CobrancaNotasEntradaService } from "./cobranca-notas-entrada.service";
import { CobrancaNotasController } from "./cobranca-notas.controller";
import { CobrancaNotasService } from "./cobranca-notas.service";
import { CobrancaNotasTitulosController } from "./cobranca-notas-titulos.controller";
import { CobrancaNotasTitulosService } from "./cobranca-notas-titulos.service";
import { CobrancaReceitaController } from "./cobranca-receita.controller";
import { CobrancaSugestoesVinculoController } from "./cobranca-sugestoes-vinculo.controller";
import { CobrancaReconciliationJob } from "./cobranca-reconciliation.job";
import { CobrancaVencimentoAthosController } from "./cobranca-vencimento-athos.controller";
import { CobrancaVencimentoAthosService } from "./cobranca-vencimento-athos.service";
import { CobrancaController } from "./cobranca.controller";
import { CobrancaService } from "./cobranca.service";
import { EmailEnvioService } from "./email-envio.service";

@Module({
  imports: [EfiModule, AthosModule, NfseModule],
  controllers: [CobrancaController, CobrancaNotasController, CobrancaNotasTitulosController, CobrancaBoletoAtualizadoController, CobrancaEncargosConfigController, CobrancaVencimentoAthosController, CobrancaReceitaController, CobrancaSugestoesVinculoController, CobrancaNotasEntradaController],
  providers: [
    CobrancaService,
    CobrancaNotasService,
    CobrancaNotasEntradaService,
    CobrancaNotasTitulosService,
    EmailEnvioService,
    CobrancaReconciliationJob,
    CobrancaBaixaAthosService,
    CobrancaBaixaAthosRetryJob,
    CobrancaAvisoVencimentoService,
    CobrancaAvisoVencimentoJob,
    CobrancaBoletoAtualizadoService,
    CobrancaEncargosConfigService,
    CobrancaVencimentoAthosService,
  ],
})
export class CobrancaModule {}

