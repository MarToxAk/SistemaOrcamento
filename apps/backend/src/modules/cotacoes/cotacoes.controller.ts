import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from "@nestjs/common";
import { ApiOperation, ApiSecurity, ApiTags } from "@nestjs/swagger";

import { AdminOnly } from "../security/admin.decorator";
import { CotacoesService } from "./cotacoes.service";
import type { CotacaoDetalhe, CotacaoListagem } from "./cotacoes.service";
import { CriarCotacaoDto, ListarCotacoesQueryDto } from "./dto/cotacoes.dto";

/**
 * Cotacao de precos (Fase 61). Admin-only no nivel da classe (ASVS V4): toda rota acrescentada por planos
 * posteriores neste controller herda a restricao; controllers novos devem repetir @AdminOnly() na classe.
 */
@ApiTags("Cotacoes")
@ApiSecurity("InternalApiKey")
@AdminOnly()
@Controller("cotacoes")
export class CotacoesController {
  constructor(private readonly cotacoes: CotacoesService) {}

  @Post()
  @ApiOperation({ summary: "Cria uma cotacao em rascunho (numero C-NNNN)" })
  criar(@Body() dto: CriarCotacaoDto): Promise<CotacaoDetalhe> {
    return this.cotacoes.criar(dto);
  }

  @Get()
  @ApiOperation({ summary: "Lista cotacoes (mais recentes primeiro)" })
  listar(@Query() query: ListarCotacoesQueryDto): Promise<CotacaoListagem> {
    return this.cotacoes.listar(query);
  }

  @Get(":id")
  @ApiOperation({ summary: "Detalhe da cotacao (sem token de link de fornecedor)" })
  obter(@Param("id", new ParseUUIDPipe()) id: string): Promise<CotacaoDetalhe> {
    return this.cotacoes.obter(id);
  }
}
