import { BadGatewayException, ConflictException, Controller, HttpCode, HttpStatus, Logger, Post } from "@nestjs/common";

import { NfseAdnImportacaoService, ResumoImportacaoAdn } from "../integrations/nfse/nfse-adn-importacao.service";

export interface ResumoBuscaReceita {
  adn: ResumoImportacaoAdn;
  vinculo: unknown | null;
  nfe: unknown | null;
}

/**
 * Busca de notas na Receita (Fase 60). Sem @Public: o InternalAuthGuard global exige x-internal-api-key.
 * O formato { ok, resumo: { adn, vinculo, nfe } } e o contrato estavel: o plano 60-05 troca a fonte por
 * um orquestrador sem mudar a forma da resposta e preenche vinculo/nfe.
 */
@Controller("cobranca")
export class CobrancaReceitaController {
  private readonly logger = new Logger(CobrancaReceitaController.name);
  private emAndamento = false;

  constructor(private readonly importacao: NfseAdnImportacaoService) {}

  @Post("notas/buscar-receita")
  @HttpCode(HttpStatus.OK)
  async buscar(): Promise<{ ok: true; resumo: ResumoBuscaReceita }> {
    if (this.emAndamento) {
      throw new ConflictException("Já existe uma busca em andamento.");
    }
    this.emAndamento = true;
    try {
      const adn = await this.importacao.importar();
      return { ok: true, resumo: { adn, vinculo: null, nfe: null } };
    } catch (err) {
      this.logger.warn(`Busca na Receita falhou: ${err instanceof Error ? err.message : String(err)}`);
      throw new BadGatewayException("Não foi possível consultar a Receita agora. Tente novamente em alguns minutos.");
    } finally {
      this.emAndamento = false;
    }
  }
}
