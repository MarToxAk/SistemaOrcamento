import { Module } from "@nestjs/common";

import { DatabaseModule } from "../../database/database.module";
import { AthosModule } from "../athos/athos.module";
import { ChatwootModule } from "../chatwoot/chatwoot.module";
import { DfeReceitaJob } from "./dfe-receita.job";
import { DfeReceitaService } from "./dfe-receita.service";
import { DanfseNacionalPdfService } from "./danfse-nacional-pdf.service";
import { DanfePdfService } from "./danfe-pdf.service";
import { DanfsePdfService } from "./danfse-pdf.service";
import { NfeDistribuicaoService } from "./nfe-distribuicao.service";
import { NfeItensService } from "./nfe-itens.service";
import { NfeManifestacaoConclusivaService } from "./nfe-manifestacao-conclusiva.service";
import { NfeManifestacaoService } from "./nfe-manifestacao.service";
import { NfseController } from "./nfse.controller";
import { NfseAdnImportacaoService } from "./nfse-adn-importacao.service";
import { NfseNacionalDistribuicaoService } from "./nfse-nacional-distribuicao.service";
import { NfseNacionalService } from "./nfse-nacional.service";
import { NfseVinculoService } from "./nfse-vinculo.service";
import { NfseService } from "./nfse.service";

@Module({
  imports: [DatabaseModule, AthosModule, ChatwootModule],
  controllers: [NfseController],
  providers: [
    NfseService,
    NfseNacionalService,
    DanfsePdfService,
    DanfePdfService,
    DanfseNacionalPdfService,
    NfseNacionalDistribuicaoService,
    NfseAdnImportacaoService,
    NfseVinculoService,
    NfeDistribuicaoService,
    NfeItensService,
    NfeManifestacaoService,
    NfeManifestacaoConclusivaService,
    DfeReceitaService,
    DfeReceitaJob,
  ],
  exports: [
    NfseService,
    NfseNacionalService,
    DanfsePdfService,
    DanfePdfService,
    DanfseNacionalPdfService,
    NfseNacionalDistribuicaoService,
    NfseAdnImportacaoService,
    NfseVinculoService,
    NfeDistribuicaoService,
    NfeItensService,
    NfeManifestacaoService,
    NfeManifestacaoConclusivaService,
    DfeReceitaService,
  ],
})
export class NfseModule {}
