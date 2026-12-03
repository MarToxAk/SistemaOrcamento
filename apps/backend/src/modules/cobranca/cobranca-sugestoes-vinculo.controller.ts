import { Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Query } from "@nestjs/common";
import { IsIn, IsOptional } from "class-validator";

import { NfseVinculoService } from "../integrations/nfse/nfse-vinculo.service";

/** Query do GET /cobranca/notas/sugestoes-vinculo. Qualquer outro valor de status da 400. */
export class ListarSugestoesVinculoQueryDto {
  @IsOptional()
  @IsIn(["pendente", "automatica"])
  status?: "pendente" | "automatica";
}

/**
 * Sugestoes e vinculos automaticos de NFS-e importada -> titulo (Fase 60, plano 04). Sem @Public: o
 * InternalAuthGuard global exige x-internal-api-key. Arquivo separado para nao tocar nas rotas de
 * notas, boleto e baixa. Erros 404/409 do NfseVinculoService passam sem alteracao.
 */
@Controller("cobranca")
export class CobrancaSugestoesVinculoController {
  constructor(private readonly vinculoService: NfseVinculoService) {}

  /** Sugestoes pendentes (padrao) ou vinculos automaticos dos ultimos 30 dias. */
  @Get("notas/sugestoes-vinculo")
  async listar(@Query() query: ListarSugestoesVinculoQueryDto) {
    return this.vinculoService.listar(query.status ?? "pendente");
  }

  @Post("notas/sugestoes-vinculo/:id/confirmar")
  @HttpCode(HttpStatus.OK)
  async confirmar(@Param("id", ParseIntPipe) id: number) {
    await this.vinculoService.confirmar(id);
    return { ok: true };
  }

  @Post("notas/sugestoes-vinculo/:id/rejeitar")
  @HttpCode(HttpStatus.OK)
  async rejeitar(@Param("id", ParseIntPipe) id: number) {
    await this.vinculoService.rejeitar(id);
    return { ok: true };
  }

  @Post("notas/sugestoes-vinculo/:id/desfazer")
  @HttpCode(HttpStatus.OK)
  async desfazer(@Param("id", ParseIntPipe) id: number) {
    await this.vinculoService.desfazer(id);
    return { ok: true };
  }
}
