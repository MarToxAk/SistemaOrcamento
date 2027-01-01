import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Logger,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from "@nestjs/common";
import {
  ApiBody,
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiSecurity,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import { AthosProdutoCompostoService } from "./athos-produto-composto.service";
import { CreateProdutoCompostoDto } from "./dto/create-produto-composto.dto";
import { UpdateProdutoCompostoDto } from "./dto/update-produto-composto.dto";
import {
  AplicarRecalculoCompostosDto,
  PreviaRecalculoCompostosDto,
} from "./dto/recalculo-compostos.dto";

@ApiTags("Athos")
@ApiSecurity("InternalApiKey")
@Controller("athos/produtos")
export class ProdutoCompostoController {
  private readonly logger = new Logger(ProdutoCompostoController.name);

  constructor(
    private readonly athosProdutoCompostoService: AthosProdutoCompostoService,
  ) {}

  // Rota de dois segmentos ":idprodutomaster/composicao" nao colide com a rota
  // de um segmento ":idproduto" do ProdutoController (D-03).
  // Guard x-internal-api-key aplicado pelo @ApiSecurity de classe (T-39-03-02).
  @ApiOperation({
    summary: "Listar componentes de um kit por produto master",
    description:
      "Retorna lista plana de componentes (produto_composto) do produto master indicado, " +
      "enriquecida com descricaoproduto e statusproduto do produto detail via JOIN unico (sem N+1). " +
      "Inclui componentes cujo detail esteja inativo (statusproduto=false) — sem filtro (D-04). " +
      "404 quando o produto master nao existe no catalogo; [] (HTTP 200) quando existe mas nao tem componentes (D-03).",
  })
  @ApiParam({
    name: "idprodutomaster",
    example: "42",
    description: "ID do produto master (kit) no Athos",
  })
  @ApiOkResponse({
    description:
      "Array de componentes: { idprodutocomposto, idprodutodetail, descricaoproduto, statusproduto, quantidade }[]. " +
      "descricaoproduto e statusproduto sao null para linhas orfas (detail deletado do produto).",
  })
  @Get(":idprodutomaster/composicao")
  async listarComposicao(
    @Param("idprodutomaster", ParseIntPipe) idprodutomaster: number,
  ) {
    this.logger.log(`listarComposicao idprodutomaster=${idprodutomaster}`);
    return this.athosProdutoCompostoService.listarPorMaster(idprodutomaster);
  }

  // POST :idprodutomaster/composicao — adicionar componente ao kit
  // Guard x-internal-api-key herdado do @ApiSecurity("InternalApiKey") de classe (T-40-02).
  // Rota de dois segmentos nao colide com a rota ":idproduto" de ProdutoController (D-03).
  @ApiOperation({
    summary: "Adicionar componente a um kit (produto composto)",
    description:
      "Insere um novo componente (produto detail) na composicao do kit (produto master). " +
      "Valida existencia de master e detail, rejeita auto-referencia (422), detail inativo (422) " +
      "e par duplicado (409). No primeiro componente, ativa usaprodutocomposto=true no master " +
      "na mesma transacao (COMP-05). Retorna { idprodutocomposto } gerado pelo banco via RETURNING. " +
      "Na mesma transacao recalcula o custo do master e dos compostos acima (recalculoCompostos).",
  })
  @ApiParam({
    name: "idprodutomaster",
    example: "42",
    description: "ID do produto master (kit) no Athos",
  })
  @ApiBody({ type: CreateProdutoCompostoDto })
  @ApiOkResponse({
    description:
      "Componente criado com sucesso. Retorna { idprodutocomposto: number, recalculoCompostos: [] }.",
  })
  @ApiServiceUnavailableResponse({
    description: "Produtos em uso no Athos: nada foi gravado, tentar de novo em instantes",
  })
  @Post(":idprodutomaster/composicao")
  async adicionarComponente(
    @Param("idprodutomaster", ParseIntPipe) idprodutomaster: number,
    @Body() dto: CreateProdutoCompostoDto,
  ) {
    this.logger.log(
      `adicionarComponente idprodutomaster=${idprodutomaster} idprodutodetail=${dto.idprodutodetail}`,
    );
    return this.athosProdutoCompostoService.adicionarComponente(idprodutomaster, dto);
  }

  // PATCH :idprodutomaster/composicao/:idprodutodetail — atualizar quantidade do componente
  // Guard x-internal-api-key herdado do @ApiSecurity("InternalApiKey") de classe (T-40-07).
  @ApiOperation({
    summary: "Atualizar quantidade de um componente no kit",
    description:
      "Atualiza a quantidade do componente (produto detail) na composicao do kit (produto master). " +
      "404 quando o par (idprodutomaster, idprodutodetail) nao existe em produto_composto. " +
      "422 quando a quantidade esta fora do dominio numeric(9,3) (pg 22003). " +
      "Na mesma transacao recalcula o custo do master e dos compostos acima (recalculoCompostos). " +
      "Guard x-internal-api-key herdado do @ApiSecurity de classe (T-40-07).",
  })
  @ApiParam({
    name: "idprodutomaster",
    example: "42",
    description: "ID do produto master (kit) no Athos",
  })
  @ApiParam({
    name: "idprodutodetail",
    example: "10",
    description: "ID do produto detail (componente) no Athos",
  })
  @ApiBody({ type: UpdateProdutoCompostoDto })
  @ApiOkResponse({
    description: "Componente atualizado. Retorna { idprodutocomposto: number, recalculoCompostos: [] }.",
  })
  @ApiServiceUnavailableResponse({
    description: "Produtos em uso no Athos: nada foi gravado, tentar de novo em instantes",
  })
  @Patch(":idprodutomaster/composicao/:idprodutodetail")
  async atualizarQuantidade(
    @Param("idprodutomaster", ParseIntPipe) idprodutomaster: number,
    @Param("idprodutodetail", ParseIntPipe) idprodutodetail: number,
    @Body() dto: UpdateProdutoCompostoDto,
  ) {
    this.logger.log(
      `atualizarQuantidade idprodutomaster=${idprodutomaster} idprodutodetail=${idprodutodetail}`,
    );
    return this.athosProdutoCompostoService.atualizarQuantidade(idprodutomaster, idprodutodetail, dto);
  }

  // DELETE :idprodutomaster/composicao/:idprodutodetail — remover componente do kit
  // DELETE FÍSICO em produto_composto + flag-off transacional quando ultimo componente (COMP-05).
  // Guard x-internal-api-key herdado do @ApiSecurity("InternalApiKey") de classe (T-40-07).
  @ApiOperation({
    summary: "Remover componente de um kit (produto composto)",
    description:
      "Remove fisicamente o componente (produto detail) da composicao do kit (produto master). " +
      "404 quando o par (idprodutomaster, idprodutodetail) nao existe em produto_composto. " +
      "Ao remover o ULTIMO componente, desativa usaprodutocomposto=false no master na mesma transacao (COMP-05). " +
      "DELETE FISICO — produto_composto e tabela de composicao, nao usa soft-delete. " +
      "Na mesma transacao recalcula o custo do master e dos compostos acima (recalculoCompostos); " +
      "ao remover o ultimo componente o custo do master e mantido e nada acima muda.",
  })
  @ApiParam({
    name: "idprodutomaster",
    example: "42",
    description: "ID do produto master (kit) no Athos",
  })
  @ApiParam({
    name: "idprodutodetail",
    example: "10",
    description: "ID do produto detail (componente) no Athos",
  })
  @ApiOkResponse({
    description: "Componente removido. Retorna { removed: true, recalculoCompostos: [] }.",
  })
  @ApiServiceUnavailableResponse({
    description: "Produtos em uso no Athos: nada foi gravado, tentar de novo em instantes",
  })
  @Delete(":idprodutomaster/composicao/:idprodutodetail")
  async removerComponente(
    @Param("idprodutomaster", ParseIntPipe) idprodutomaster: number,
    @Param("idprodutodetail", ParseIntPipe) idprodutodetail: number,
  ) {
    this.logger.log(
      `removerComponente idprodutomaster=${idprodutomaster} idprodutodetail=${idprodutodetail}`,
    );
    return this.athosProdutoCompostoService.removerComponente(idprodutomaster, idprodutodetail);
  }

  // POST :idproduto/recalculo-compostos/previa — somente leitura
  @ApiOperation({
    summary: "Previa do recalculo de custo dos compostos (nao grava)",
    description:
      "Lista, para cada composto afetado, custo atual, custo novo, diferenca, precos com margem " +
      "atual e nova, e os itens. Corpo com campos de custo simula a edicao do produto e mostra os " +
      "compostos acima; com composicao simula a nova composicao; vazio avalia o produto e os de cima. " +
      "custoNovo e o custo da CAIXA. A soma dos itens pode ser o custo de uma unidade (base " +
      "unidade: caixa = soma x quantidadecaixa) ou da caixa inteira (base caixa: caixa = soma). " +
      "A base e deduzida do custo gravado; quando nao da para deduzir, base e custoNovo vem null, " +
      "custoNovoPorBase mostra os dois valores e a base escolhida vai em confirmar. " +
      "status: atualizar (seria " +
      "gravado), sem_mudanca, divergente (o custo gravado ja nao batia com a soma: so grava com " +
      "confirmacao), incompleto (item sem custo ou valor fora do limite) e ciclo (nunca gravam). " +
      "O campo divergente indica a diferenca mesmo em outros status; aguardando lista os compostos " +
      "abaixo que ainda estao pendentes. Preco de venda nunca muda.",
  })
  @ApiParam({ name: "idproduto", example: "28460", description: "ID do produto no Athos" })
  @ApiBody({ type: PreviaRecalculoCompostosDto })
  @ApiOkResponse({ description: "{ idproduto: number, recalculoCompostos: [] }" })
  @Post(":idproduto/recalculo-compostos/previa")
  @HttpCode(200)
  async previaRecalculoCompostos(
    @Param("idproduto", ParseIntPipe) idproduto: number,
    @Body() dto: PreviaRecalculoCompostosDto,
  ) {
    this.logger.log(`previaRecalculoCompostos idproduto=${idproduto}`);
    return this.athosProdutoCompostoService.previaRecalculoCompostos(idproduto, dto);
  }

  // POST :idproduto/recalculo-compostos — grava o que foi confirmado
  @ApiOperation({
    summary: "Confirmar o recalculo de compostos divergentes",
    description:
      "Fluxo: chame a previa e envie em confirmacoes o idproduto e o custoNovo exibido de cada " +
      "composto a gravar, com base (unidade ou caixa) quando a previa trouxer base null (422 sem " +
      "ela). Para confirmar varios niveis de uma vez, passe os mesmos ids (e bases) em confirmar " +
      "na previa, para os valores de cima ja considerarem os de baixo. Grava os confirmados e os " +
      "compostos consistentes acima deles. Nao ha simulacao aqui: faca antes a mudanca real de " +
      "custo ou composicao. 409 se o custo calculado mudou desde a previa (nada e gravado).",
  })
  @ApiParam({ name: "idproduto", example: "29562", description: "ID do produto no Athos" })
  @ApiBody({ type: AplicarRecalculoCompostosDto })
  @ApiOkResponse({ description: "{ idproduto: number, recalculoCompostos: [] }" })
  @ApiConflictResponse({ description: "custoNovo confirmado difere do calculado" })
  @ApiServiceUnavailableResponse({
    description: "Produtos em uso no Athos: nada foi gravado, tentar de novo em instantes",
  })
  @Post(":idproduto/recalculo-compostos")
  @HttpCode(200)
  async aplicarRecalculoCompostos(
    @Param("idproduto", ParseIntPipe) idproduto: number,
    @Body() dto: AplicarRecalculoCompostosDto,
  ) {
    this.logger.log(`aplicarRecalculoCompostos idproduto=${idproduto}`);
    return this.athosProdutoCompostoService.aplicarRecalculoCompostos(idproduto, dto);
  }
}
