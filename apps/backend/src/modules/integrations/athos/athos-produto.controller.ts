import {
  Body,
  Controller,
  Get,
  Logger,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import {
  ApiBody,
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiSecurity,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import { AthosService } from "./athos.service";
import { AthosProdutoService } from "./athos-produto.service";
import { CreateProdutoDto } from "./dto/create-produto.dto";
import { UpdateProdutoDto } from "./dto/update-produto.dto";
import { AlterarStatusProdutoDto } from "./dto/alterar-status-produto.dto";

@ApiTags("Athos")
@ApiSecurity("InternalApiKey")
@Controller("athos/produtos")
export class ProdutoController {
  private readonly logger = new Logger(ProdutoController.name);

  constructor(
    private readonly athosService: AthosService,
    private readonly athosProdutoService: AthosProdutoService,
  ) {}

  // Rotas estáticas declaradas ANTES da rota paramétrica (:idproduto)
  // para evitar que NestJS tente parsear "lookup" como inteiro (Pitfall 2)

  @ApiOperation({ summary: "Lookup de departamentos do Athos" })
  @ApiOkResponse({ description: "Array de departamentos { id, nome }[]" })
  @Get("lookup/departamentos")
  async lookupDepartamentos() {
    this.logger.log("lookupDepartamentos");
    return this.athosService.buscarDepartamentos();
  }

  @ApiOperation({ summary: "Lookup de grupos do Athos" })
  @ApiOkResponse({ description: "Array de grupos { id, nome }[]" })
  @Get("lookup/grupos")
  async lookupGrupos() {
    this.logger.log("lookupGrupos");
    return this.athosService.buscarGrupos();
  }

  @ApiOperation({ summary: "Lookup de marcas do Athos" })
  @ApiOkResponse({ description: "Array de marcas { id, nome }[]" })
  @Get("lookup/marcas")
  async lookupMarcas() {
    this.logger.log("lookupMarcas");
    return this.athosService.buscarMarcas();
  }

  @ApiOperation({ summary: "Lookup de CSTs e classificacoes de IBS/CBS do Athos" })
  @ApiOkResponse({
    description:
      "{ classificacoes: { cclasstrib, cst, descricao, nfe, nfce }[], csts: { cst, descricao }[] }, " +
      "somente classificacoes validas para NF-e ou NFC-e",
  })
  @Get("lookup/ibscbs")
  async lookupIbsCbs() {
    this.logger.log("lookupIbsCbs");
    return this.athosService.buscarIbsCbs();
  }

  @ApiOperation({
    summary: "Criar produto no Athos",
    description:
      "Os custos omitidos (valorcustocaixa, valorcustounitario, custorealcaixa, custorealunitario) sao " +
      "derivados do custo informado e de quantidadecaixa, e margemvendaN e margemliquidavendaN sao " +
      "calculadas para os precos valorvenda1 a valorvenda6 enviados. margemvenda1 enviada prevalece. " +
      "Sem nenhum custo informado, os custos sao gravados como 0.01 e nenhuma margem e gravada. " +
      "ICMS, tributacao, CSOSN e CFOP de saida sao escolhidos em conjunto: pelos valores enviados, " +
      "pelo conjunto dominante do NCM enviado ou pelo conjunto geral sem substituicao tributaria. " +
      "IBS/CBS so e preenchido quando enviado ou configurado no ambiente. A edicao nao aplica " +
      "padrao. CST e classificacao de IBS/CBS vao juntos e a classificacao deve ser do CST (422).",
  })
  @ApiBody({ type: CreateProdutoDto })
  @ApiOkResponse({
    description:
      "{ idproduto: number, padroesAplicados: {}, origemPadraoFiscal: enviado | ncm | geral, avisos: string[] }",
  })
  @ApiConflictResponse({ description: "Ja existe um produto com a mesma descricao (informa o idproduto)" })
  @Post()
  async criarProduto(@Body() dto: CreateProdutoDto) {
    this.logger.log(`criarProduto descricao="${dto.descricaoproduto}"`);
    return this.athosProdutoService.criarProduto(dto);
  }

  // PATCH :idproduto/status DEVE vir ANTES de PATCH :idproduto
  // (segmento literal "status" capturado antes do paramétrico — Pitfall 1)
  @ApiOperation({ summary: "Desativar ou reativar produto no Athos" })
  @ApiParam({ name: "idproduto", example: "123" })
  @ApiBody({ type: AlterarStatusProdutoDto })
  @ApiOkResponse({ description: "{ idproduto: number, ativo: boolean }" })
  @Patch(":idproduto/status")
  async alterarStatusProduto(
    @Param("idproduto", ParseIntPipe) id: number,
    @Body() body: AlterarStatusProdutoDto,
  ) {
    this.logger.log(`alterarStatusProduto idproduto=${id} ativo=${body.ativo}`);
    return this.athosProdutoService.alterarStatusProduto(id, body.ativo);
  }

  @ApiOperation({
    summary: "Editar produto no Athos (partial update)",
    description:
      "Partial update real: envie APENAS os campos que devem ser alterados. " +
      "Campos omitidos NAO sao tocados no banco (nao aplique defaults nem reenvie o produto inteiro). " +
      "Para desativar/reativar um produto, use o endpoint dedicado PATCH :idproduto/status. " +
      "Alterar preco ou custo tambem recalcula os custos e margens que dependem dele. " +
      "Quando o custo unitario muda, os compostos acima sao recalculados na mesma transacao e a " +
      "resposta traz recalculoCompostos (ver a previa em :idproduto/recalculo-compostos/previa). " +
      "Em produto composto consistente, mudar so quantidadecaixa: na base unidade (inclui todo " +
      "composto que tinha quantidadecaixa 1) o custo da caixa vira soma dos itens x " +
      "quantidadecaixa e o custo unitario nao muda; na base caixa o custo da caixa fica e o " +
      "unitario muda. Para uma folha que passa a render N pecas, envie valorcustocaixa junto com " +
      "quantidadecaixa.",
  })
  @ApiParam({ name: "idproduto", example: "123" })
  @ApiBody({ type: UpdateProdutoDto })
  @ApiOkResponse({ description: "{ idproduto: number, recalculoCompostos?: [] }" })
  @ApiConflictResponse({ description: "Outro produto ja usa a nova descricao (informa o idproduto)" })
  @ApiServiceUnavailableResponse({
    description: "Produtos em uso no Athos: nada foi gravado, tentar de novo em instantes",
  })
  @Patch(":idproduto")
  async editarProduto(
    @Param("idproduto", ParseIntPipe) id: number,
    @Body() dto: UpdateProdutoDto,
  ) {
    this.logger.log(`editarProduto idproduto=${id}`);
    return this.athosProdutoService.editarProduto(id, dto);
  }

  @ApiOperation({ summary: "Consultar produto por ID no Athos" })
  @ApiParam({ name: "idproduto", example: "123", description: "ID do produto no Athos" })
  @ApiOkResponse({ description: "Linha completa do produto ou 404 se não encontrado" })
  @Get(":idproduto")
  async buscarProdutoPorId(
    @Param("idproduto", ParseIntPipe) idproduto: number,
  ) {
    this.logger.log(`buscarProdutoPorId idproduto=${idproduto}`);
    const produto = await this.athosService.buscarProdutoPorId(idproduto);
    if (!produto) {
      throw new NotFoundException(`Produto ${idproduto} nao encontrado no Athos`);
    }
    return produto;
  }

  @ApiOperation({
    summary: "Buscar produtos no Athos",
    description:
      "Busca produtos com filtros opcionais. Sem filtro retorna todos os produtos paginados ordenados por descricaoproduto ASC.",
  })
  @ApiQuery({ name: "descricao", required: false, example: "papel" })
  @ApiQuery({ name: "codigobarra", required: false, example: "7891234567890" })
  @ApiQuery({ name: "iddepartamento", required: false, example: "1" })
  @ApiQuery({ name: "idgrupo", required: false, example: "2" })
  @ApiQuery({ name: "idmarca", required: false, example: "3" })
  @ApiQuery({ name: "page", required: false, example: "1" })
  @ApiQuery({ name: "take", required: false, example: "20" })
  @ApiOkResponse({ description: "Lista paginada de produtos { total, page, take, items }" })
  @Get()
  async buscarProdutos(
    @Query("descricao") descricao?: string,
    @Query("codigobarra") codigobarra?: string,
    @Query("iddepartamento") iddepartamento?: string,
    @Query("idgrupo") idgrupo?: string,
    @Query("idmarca") idmarca?: string,
    @Query("page") page?: string,
    @Query("take") take?: string,
  ) {
    this.logger.log(
      `buscarProdutos descricao="${descricao ?? ""}" codigobarra="${codigobarra ?? ""}"`,
    );
    return this.athosService.buscarProdutos({
      descricao,
      codigobarra,
      iddepartamento: iddepartamento ? Number(iddepartamento) : undefined,
      idgrupo: idgrupo ? Number(idgrupo) : undefined,
      idmarca: idmarca ? Number(idmarca) : undefined,
      page: page ? Number(page) : undefined,
      take: take ? Number(take) : undefined,
    });
  }
}
