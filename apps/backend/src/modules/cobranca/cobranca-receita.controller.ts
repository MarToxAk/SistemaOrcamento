import {
  BadGatewayException,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
} from "@nestjs/common";

import { DfeReceitaService, StatusBuscaReceita } from "../integrations/nfse/dfe-receita.service";
import { ResumoNfe } from "../integrations/nfse/nfe-distribuicao.service";
import { ResumoImportacaoAdn } from "../integrations/nfse/nfse-adn-importacao.service";
import { ResumoVinculo } from "../integrations/nfse/nfse-vinculo.service";

export interface ResumoBuscaReceita {
  adn: ResumoImportacaoAdn;
  vinculo: ResumoVinculo | null;
  nfe: ResumoNfe | null;
}

/**
 * Busca de notas na Receita (Fase 60). Sem @Public: o InternalAuthGuard global exige x-internal-api-key.
 * O botao e o job diario passam pelo mesmo orquestrador (DfeReceitaService), que garante execucao unica.
 * O formato { ok, resumo: { adn, vinculo, nfe } } e o contrato estavel do plano 60-01.
 */
@Controller("cobranca")
export class CobrancaReceitaController {
  private readonly logger = new Logger(CobrancaReceitaController.name);

  constructor(private readonly dfe: DfeReceitaService) {}

  @Post("notas/buscar-receita")
  @HttpCode(HttpStatus.OK)
  async buscar(): Promise<{ ok: true; resumo: ResumoBuscaReceita }> {
    let execucao: Awaited<ReturnType<DfeReceitaService["executar"]>>;
    try {
      execucao = await this.dfe.executar("manual");
    } catch (err) {
      this.logger.warn(`Busca na Receita falhou: ${err instanceof Error ? err.message : String(err)}`);
      throw new BadGatewayException("Não foi possível consultar a Receita agora. Tente novamente em alguns minutos.");
    }

    if (!execucao.executou) {
      throw new ConflictException("Já existe uma busca em andamento.");
    }

    const { adn, vinculo, nfe } = execucao.resultado;
    if (!adn) {
      throw new BadGatewayException("Não foi possível consultar a Receita agora. Tente novamente em alguns minutos.");
    }
    return { ok: true, resumo: { adn, vinculo, nfe } };
  }

  @Get("notas/buscar-receita/status")
  async status(): Promise<StatusBuscaReceita> {
    return this.dfe.status();
  }
}
