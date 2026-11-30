import { Controller, HttpCode, HttpStatus, Param, ParseIntPipe, Post } from "@nestjs/common";

import { CobrancaVencimentoAthosService } from "./cobranca-vencimento-athos.service";

@Controller("cobranca")
export class CobrancaVencimentoAthosController {
  constructor(private readonly vencimentoAthos: CobrancaVencimentoAthosService) {}

  /**
   * Repete SOMENTE a troca do vencimento dos titulos do boleto no Athos (botao "Tentar de novo").
   * Idempotente: titulos ja na data sao pulados. Recusa boleto atualizado e boleto nao pendente.
   * Sem @Public e sem AdminOnly: protegido pelo guard global (x-internal-api-key), como criarBoleto,
   * porque carrega o mesmo privilegio do opt-in feito na criacao do boleto.
   */
  @Post("boleto/:id/trocar-vencimento-athos")
  @HttpCode(HttpStatus.OK)
  async trocarVencimentoAthos(@Param("id", ParseIntPipe) id: number) {
    return this.vencimentoAthos.retentar(id);
  }
}
