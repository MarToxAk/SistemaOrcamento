import { Body, Controller, Delete, HttpCode, Param, ParseUUIDPipe, Post } from "@nestjs/common";
import { ApiOperation, ApiSecurity, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";

import { AdminOnly } from "../security/admin.decorator";
import { THROTTLE_SENSITIVE } from "../security/throttle.config";
import { CotacaoLinkService } from "./cotacao-link.service";
import type { LinkGerado } from "./cotacao-link.service";
import { GerarLinkDto } from "./dto/cotacao-link.dto";

/**
 * Link publico por fornecedor (Fase 61, D-17): gerar/renovar e revogar. Admin-only no nivel da classe (ASVS V4).
 * O token so aparece aqui, na URL devolvida ao operador; nenhuma listagem ou detalhe o devolve.
 */
@ApiTags("Cotacoes")
@ApiSecurity("InternalApiKey")
@AdminOnly()
@Controller("cotacoes")
export class CotacaoLinkAdminController {
  constructor(private readonly links: CotacaoLinkService) {}

  @Post(":id/fornecedores/:fornecedorId/link")
  @HttpCode(201)
  @Throttle({ default: THROTTLE_SENSITIVE })
  @ApiOperation({ summary: "Gera (ou renova) o link publico do fornecedor; o link anterior deixa de funcionar" })
  gerar(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("fornecedorId", new ParseUUIDPipe()) fornecedorId: string,
    @Body() dto: GerarLinkDto,
  ): Promise<LinkGerado> {
    return this.links.gerar(id, fornecedorId, { validadeDias: dto?.validadeDias });
  }

  @Delete(":id/fornecedores/:fornecedorId/link")
  @HttpCode(200)
  @ApiOperation({ summary: "Revoga o link publico do fornecedor" })
  revogar(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("fornecedorId", new ParseUUIDPipe()) fornecedorId: string,
  ): Promise<{ revogado: true }> {
    return this.links.revogar(id, fornecedorId);
  }
}
