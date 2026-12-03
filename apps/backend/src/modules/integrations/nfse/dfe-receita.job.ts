/**
 * Fase 60 (plano 60-05): job diario da busca de notas na Receita (ADN + vinculo).
 *
 * Roda uma vez por dia as 04:10 em America/Sao_Paulo e so liga com NFSE_ADN_SYNC_ATIVA exatamente igual
 * a "true" (kill-switch estrito, como PESQUISA_RETENCAO_ATIVA: ausente, "TRUE", "1", " true" e qualquer
 * outro texto deixam desligado). A execucao unica (processo + replicas) vive em DfeReceitaService.
 * Logs so com contagens; o job nunca derruba o processo.
 */
import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Cron } from "@nestjs/schedule";

import { DfeReceitaService, ResultadoBuscaReceita } from "./dfe-receita.service";

@Injectable()
export class DfeReceitaJob {
  private readonly logger = new Logger(DfeReceitaJob.name);

  constructor(
    private readonly dfe: DfeReceitaService,
    private readonly config: ConfigService,
  ) {}

  @Cron("10 4 * * *", { name: "dfe-receita", timeZone: "America/Sao_Paulo" })
  async executar(): Promise<ResultadoBuscaReceita | null> {
    if (this.config.get<string>("NFSE_ADN_SYNC_ATIVA") !== "true") {
      this.logger.log("Busca diaria na Receita desligada (NFSE_ADN_SYNC_ATIVA diferente de true) - ignorada.");
      return null;
    }

    try {
      const execucao = await this.dfe.executar("job");
      if (!execucao.executou) {
        this.logger.log("dfe-receita: ja ha uma busca em andamento - pulando este ciclo.");
        return null;
      }

      const { adn, vinculo, erros } = execucao.resultado;
      this.logger.log(
        `dfe-receita: concluido criadas=${adn?.prestadorCriadas ?? 0} atualizadas=${adn?.prestadorAtualizadas ?? 0} ` +
          `vinculadas=${vinculo?.vinculadas ?? 0} sugestoes=${vinculo?.sugestoes ?? 0} erros=${erros.length}.`,
      );
      return execucao.resultado;
    } catch (err) {
      this.logger.error(`dfe-receita: ciclo falhou: ${err instanceof Error ? err.message : "erro"}`);
      return null;
    }
  }
}
