import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import { ApiHeader, ApiOperation, ApiSecurity, ApiTags } from "@nestjs/swagger";

import { BuscarProdutosOrcamentoQueryDto } from "../integrations/athos/dto/buscar-produtos-orcamento.dto";
import { AdminOnly } from "../security/admin.decorator";
import { CotacaoItensService } from "./cotacao-itens.service";
import { AdicionarItemDto, AssociarProdutoDto, AtualizarItemDto } from "./dto/cotacao-itens.dto";

/**
 * Itens da cotacao de precos (Fase 61). Todas as rotas sao AdminOnly. Este controller ainda nao esta registrado em
 * nenhum modulo: o plano 61-18 faz a ligacao no CotacoesModule.
 */
@ApiTags("Cotacoes")
@ApiSecurity("InternalApiKey")
@ApiHeader({ name: "x-admin-api-key", required: true })
@AdminOnly()
@Controller("cotacoes")
export class CotacaoItensController {
  constructor(private readonly itens: CotacaoItensService) {}

  @Get("busca/produtos")
  @ApiOperation({ summary: "Buscar produtos do Athos para adicionar como item da cotacao (somente leitura)" })
  buscarProdutos(@Query() query: BuscarProdutosOrcamentoQueryDto) {
    return this.itens.buscarProdutos(query.q, query.limit);
  }

  @Post(":id/itens")
  @ApiOperation({ summary: "Adicionar item (produto do Athos ou avulso)" })
  adicionar(@Param("id", ParseUUIDPipe) id: string, @Body() dto: AdicionarItemDto) {
    return this.itens.adicionar(id, dto);
  }

  @Patch(":id/itens/:itemId")
  @ApiOperation({ summary: "Editar nome, unidade, quantidade ou observacao do item (somente dentro da cotacao)" })
  atualizar(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("itemId", ParseUUIDPipe) itemId: string,
    @Body() dto: AtualizarItemDto,
  ) {
    return this.itens.atualizar(id, itemId, dto);
  }

  @Delete(":id/itens/:itemId")
  @ApiOperation({ summary: "Remover item (o codigo nao e reaproveitado)" })
  remover(@Param("id", ParseUUIDPipe) id: string, @Param("itemId", ParseUUIDPipe) itemId: string) {
    return this.itens.remover(id, itemId);
  }

  @Patch(":id/itens/:itemId/produto")
  @ApiOperation({ summary: "Associar o item a um produto do Athos, ou desfazer com idproduto null" })
  associarProduto(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("itemId", ParseUUIDPipe) itemId: string,
    @Body() dto: AssociarProdutoDto,
  ) {
    return this.itens.associarProduto(id, itemId, dto.idproduto);
  }
}
