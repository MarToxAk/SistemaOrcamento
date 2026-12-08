import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import { ApiHeader, ApiOperation, ApiSecurity, ApiTags } from "@nestjs/swagger";

import { AdminOnly } from "../security/admin.decorator";
import { CotacaoFornecedoresService } from "./cotacao-fornecedores.service";
import { AdicionarFornecedorDto, AtualizarFornecedorDto, BuscarFornecedoresQueryDto } from "./dto/cotacao-fornecedores.dto";

/**
 * Fornecedores da cotacao de precos (Fase 61). Todas as rotas sao AdminOnly. Este controller ainda nao esta
 * registrado em nenhum modulo: o plano 61-18 faz a ligacao no CotacoesModule.
 */
@ApiTags("Cotacoes")
@ApiSecurity("InternalApiKey")
@ApiHeader({ name: "x-admin-api-key", required: true })
@AdminOnly()
@Controller("cotacoes")
export class CotacaoFornecedoresController {
  constructor(private readonly fornecedores: CotacaoFornecedoresService) {}

  @Get("busca/fornecedores")
  @ApiOperation({ summary: "Buscar fornecedores no cadastro proprio, no Athos (leitura) e nos emitentes de NF-e da SEFAZ" })
  buscar(@Query() query: BuscarFornecedoresQueryDto) {
    return this.fornecedores.buscar(query.q);
  }

  @Post(":id/fornecedores")
  @ApiOperation({ summary: "Adicionar fornecedor (athos, registro, sefaz ou manual) completando o cadastro proprio" })
  adicionar(@Param("id", ParseUUIDPipe) id: string, @Body() dto: AdicionarFornecedorDto) {
    return this.fornecedores.adicionar(id, dto);
  }

  @Patch(":id/fornecedores/:fornecedorId")
  @ApiOperation({ summary: "Editar nome, WhatsApp, e-mail ou observacao do fornecedor na cotacao" })
  atualizar(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("fornecedorId", ParseUUIDPipe) fornecedorId: string,
    @Body() dto: AtualizarFornecedorDto,
  ) {
    return this.fornecedores.atualizar(id, fornecedorId, dto);
  }

  @Delete(":id/fornecedores/:fornecedorId")
  @ApiOperation({ summary: "Remover fornecedor e as respostas dele (o codigo nao e reaproveitado)" })
  remover(@Param("id", ParseUUIDPipe) id: string, @Param("fornecedorId", ParseUUIDPipe) fornecedorId: string) {
    return this.fornecedores.remover(id, fornecedorId);
  }
}
