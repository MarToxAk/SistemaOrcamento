import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UseInterceptors,
} from "@nestjs/common";
import { ApiHeader, ApiOperation, ApiSecurity, ApiTags } from "@nestjs/swagger";
import { PdfTemplateFamilia } from "@prisma/client";
import { Throttle } from "@nestjs/throttler";

// Resposta crua do Express: a lib de tipos nao e dependencia direta (mesmo padrao do controller de templates).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ExpressResponse = any;

import { PdfTemplatesService } from "../pdf-templates/pdf-templates.service";
import { BuscarProdutosOrcamentoQueryDto } from "../integrations/athos/dto/buscar-produtos-orcamento.dto";
import { AdminOnly } from "../security/admin.decorator";
import { THROTTLE_SENSITIVE } from "../security/throttle.config";
import {
  AddItemPropostaDto,
  AddItensLoteDto,
  AnalisarListaDto,
  AplicarMargemDto,
  AssociarProdutoItemDto,
  AtualizarStatusPropostaDto,
  CreatePropostaDto,
  GerarPropostaDto,
  ImportarOrcamentoAthosDto,
  LancarNoAthosDto,
  ListarPropostasQueryDto,
  PreviewTemplatePropostaDto,
  SalvarConfigBancariaDto,
  UpdateItemPropostaDto,
  UpdatePropostaDto,
} from "./dto/propostas.dto";
import { OcultarSenhaBalcaoInterceptor } from "./propostas-acesso.interceptor";
import type { AnaliseLista } from "./propostas-lista.util";
import { PropostasPdfService } from "./propostas-pdf.service";
import {
  AssinanteRecente,
  ConfigBancariaProposta,
  PropostaComImportacao,
  PropostaComPulados,
  PropostaDetalhe,
  PropostaGerada,
  PropostaLancadaNoAthos,
  PropostaListagem,
  PropostaRecuperada,
  PropostasService,
} from "./propostas.service";

/**
 * Propostas comerciais (Fase 55, acesso aberto na Fase 56).
 *
 * As rotas exigem so a chave interna (InternalAuthGuard global), como /orcamento e /status. Custo e margem ficam
 * visiveis nas respostas por decisao do usuario (o vendedor digita o custo). A senhaBalcao do Athos e ocultada
 * pelo OcultarSenhaBalcaoInterceptor sem chave admin valida (T-56-15). Somente GET config, PATCH config e
 * POST templates/preview continuam com @AdminOnly() por metodo (T-56-16). Nenhuma rota e da IA.
 * Rotas estaticas sao declaradas ANTES de `:id` para o Nest nao tentar parsear "produtos" como UUID.
 */
@ApiTags("Propostas")
@ApiSecurity("InternalApiKey")
@UseInterceptors(OcultarSenhaBalcaoInterceptor)
@Controller("propostas")
export class PropostasController {
  constructor(
    private readonly propostasService: PropostasService,
    private readonly propostasPdf: PropostasPdfService,
    private readonly pdfTemplates: PdfTemplatesService,
  ) {}

  // --- Rotas estaticas (antes de :id) ---------------------------------------

  @Get("produtos")
  @ApiOperation({ summary: "Buscar produtos do Athos com preco e custo (montagem da proposta)" })
  async buscarProdutos(@Query() query: BuscarProdutosOrcamentoQueryDto) {
    return this.propostasService.buscarProdutos(query.q, query.limit);
  }

  @Get("config")
  @AdminOnly()
  @ApiHeader({ name: "x-admin-api-key", required: true })
  @ApiOperation({ summary: "Dados bancarios impressos no PDF da proposta (Configuracoes > Propostas)" })
  async obterConfig(): Promise<ConfigBancariaProposta> {
    return this.propostasService.obterConfigBancaria();
  }

  @Patch("config")
  @AdminOnly()
  @ApiHeader({ name: "x-admin-api-key", required: true })
  @Throttle({ default: THROTTLE_SENSITIVE })
  @ApiOperation({ summary: "Gravar os dados bancarios do PDF da proposta (somente no banco do Sistema)" })
  async salvarConfig(@Body() dto: SalvarConfigBancariaDto): Promise<ConfigBancariaProposta> {
    return this.propostasService.salvarConfigBancaria(dto);
  }

  @Get("assinantes")
  @ApiOperation({ summary: "Assinantes recentes distintos para reuso (D-19)" })
  async listarAssinantes(): Promise<AssinanteRecente[]> {
    return this.propostasService.listarAssinantesRecentes();
  }

  @Get("clientes/:idcliente")
  @ApiOperation({ summary: "Cliente do Athos com razao social real e endereco por campo" })
  async buscarCliente(@Param("idcliente", ParseIntPipe) idcliente: number) {
    return this.propostasService.buscarCliente(idcliente);
  }

  /** Previa da colagem: so interpreta o texto, nunca grava (T-56-23). Estatica, antes de :id. */
  @Post("lista/analisar")
  @HttpCode(200)
  @Throttle({ default: THROTTLE_SENSITIVE })
  @ApiOperation({ summary: "Analisar o texto colado e devolver a previa dos itens (nao grava)" })
  analisarLista(@Body() dto: AnalisarListaDto): AnaliseLista {
    return this.propostasService.analisarLista(dto);
  }

  @Get()
  @ApiOperation({ summary: "Listar propostas (filtro por status, busca por numero do orcamento ou cliente, paginada)" })
  async listar(@Query() query: ListarPropostasQueryDto): Promise<PropostaListagem> {
    return this.propostasService.listar(query);
  }

  @Post()
  @ApiOperation({ summary: "Criar rascunho de proposta (cabecalho opcional)" })
  async criar(@Body() dto: CreatePropostaDto): Promise<PropostaDetalhe> {
    return this.propostasService.criarRascunho(dto);
  }

  /**
   * Preview de template da familia PROPOSTA com dados de exemplo (PROPOSTA_MOCK). `source` direto passa por
   * validateUpload (T-55-57); `templateId` exige template PROPOSTA. Nunca gera o oficial nem armazena.
   */
  @Post("templates/preview")
  @AdminOnly()
  @ApiHeader({ name: "x-admin-api-key", required: true })
  @HttpCode(200)
  @Throttle({ default: THROTTLE_SENSITIVE })
  @ApiOperation({ summary: "Previa de template da familia PROPOSTA com dados de exemplo (nao armazena)" })
  async previewTemplate(@Body() dto: PreviewTemplatePropostaDto, @Res() res: ExpressResponse): Promise<void> {
    let source: string;
    if (dto.templateId) {
      const familia = await this.pdfTemplates.getFamilia(dto.templateId);
      if (familia !== PdfTemplateFamilia.PROPOSTA) {
        throw new BadRequestException(
          "Este template e de orcamento. Use o preview de orcamento em /pdf-templates/preview; aqui so templates de proposta.",
        );
      }
      source = await this.pdfTemplates.getSource(dto.templateId);
    } else if (dto.source) {
      source = dto.source;
    } else {
      throw new BadRequestException("Informe 'source' ou 'templateId' para gerar a previa do template.");
    }
    const validado = this.pdfTemplates.validateUpload(source);
    const buffer = await this.propostasPdf.gerarPreviaTemplate(validado);
    this.enviarPdf(res, buffer, "Previa-Template-Proposta.pdf");
  }

  // --- Rotas parametricas ----------------------------------------------------

  @Get(":id")
  @ApiOperation({ summary: "Detalhe da proposta com itens, total, custo e margem" })
  async obter(@Param("id", new ParseUUIDPipe()) id: string): Promise<PropostaDetalhe> {
    return this.propostasService.obter(id);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Atualizar cabecalho (cliente do Athos, dados de orgao, validade, prazo, observacao)" })
  async atualizarCabecalho(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdatePropostaDto,
  ): Promise<PropostaDetalhe> {
    return this.propostasService.atualizarCabecalho(id, dto);
  }

  @Delete(":id")
  @Throttle({ default: THROTTLE_SENSITIVE })
  @ApiOperation({
    summary: "Excluir a proposta (so RASCUNHO ou CANCELADA e sem PDF assinado; enviada e fechada nunca). So local.",
  })
  async excluir(@Param("id", new ParseUUIDPipe()) id: string): Promise<{ id: string; excluida: true }> {
    return this.propostasService.excluir(id);
  }

  @Post(":id/itens")
  @ApiOperation({ summary: "Adicionar item (idproduto e quantidade); o servidor busca preco e custo no Athos" })
  async adicionarItem(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: AddItemPropostaDto,
  ): Promise<PropostaDetalhe> {
    return this.propostasService.adicionarItem(id, dto);
  }

  @Post(":id/itens/lote")
  @Throttle({ default: THROTTLE_SENSITIVE })
  @ApiOperation({ summary: "Adicionar varios itens avulsos de uma vez (colar lista), em transacao unica" })
  async adicionarItensEmLote(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: AddItensLoteDto,
  ): Promise<PropostaDetalhe> {
    return this.propostasService.adicionarItensEmLote(id, dto);
  }

  @Post(":id/importar-orcamento")
  @HttpCode(200)
  @Throttle({ default: THROTTLE_SENSITIVE })
  @ApiOperation({ summary: "Importar os itens de um orcamento do Athos (por numero) no fim de uma proposta em rascunho" })
  async importarOrcamentoAthos(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: ImportarOrcamentoAthosDto,
  ): Promise<PropostaComImportacao> {
    return this.propostasService.importarOrcamentoAthos(id, dto);
  }

  @Patch(":id/itens/:itemId")
  @ApiOperation({ summary: "Editar item: quantidade, nome, descricao curta e ajuste (preco recalculado no servidor)" })
  async atualizarItem(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("itemId", new ParseUUIDPipe()) itemId: string,
    @Body() dto: UpdateItemPropostaDto,
  ): Promise<PropostaDetalhe> {
    return this.propostasService.atualizarItem(id, itemId, dto);
  }

  @Patch(":id/itens/:itemId/produto")
  @ApiOperation({
    summary:
      "Associar o item a um produto do Athos (ou desfazer com idproduto null) em rascunho ou enviada ainda nao lancada; nao altera preco, quantidade nem o PDF emitido",
  })
  async associarProdutoAoItem(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("itemId", new ParseUUIDPipe()) itemId: string,
    @Body() dto: AssociarProdutoItemDto,
  ): Promise<PropostaDetalhe> {
    return this.propostasService.associarProdutoAoItem(id, itemId, dto);
  }

  @Delete(":id/itens/:itemId")
  @ApiOperation({ summary: "Remover item e renumerar a sequencia" })
  async removerItem(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("itemId", new ParseUUIDPipe()) itemId: string,
  ): Promise<PropostaDetalhe> {
    return this.propostasService.removerItem(id, itemId);
  }

  @Post(":id/aplicar-margem")
  @ApiOperation({ summary: "Aplicar a mesma margem sobre o custo a todos os itens com custo (pula os sem custo)" })
  async aplicarMargem(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: AplicarMargemDto,
  ): Promise<PropostaComPulados> {
    return this.propostasService.aplicarMargemEmTodos(id, dto);
  }

  @Post(":id/gerar")
  @Throttle({ default: THROTTLE_SENSITIVE })
  @ApiOperation({ summary: "Gerar a proposta: emite o PDF oficial com numero proprio (sem Athos)" })
  async gerar(@Param("id", new ParseUUIDPipe()) id: string, @Body() dto: GerarPropostaDto): Promise<PropostaGerada> {
    return this.propostasService.gerar(id, dto);
  }

  /**
   * Lancar no Athos: acao OPCIONAL e posterior a gerar; cria o orcamento no Athos de PRODUCAO a partir de uma proposta
   * ja gerada (ENVIADA), uma unica vez, e NAO muda o PDF emitido, o numero proprio nem o snapshot.
   *
   * RISCO ACEITO PELO USUARIO (T-56-26): esta rota e propositalmente ABERTA (sem `@AdminOnly()` e sem senha) por decisao
   * explicita do usuario. Quem tiver o link da proposta e a chave interna consegue lancar no Athos de producao.
   * As guardas sao: a flag PROPOSTA_ESCRITA_ATIVA, `confirmar: true` (caixa de ciencia da tela), so proposta ENVIADA,
   * uma vez so (reserva por compare-and-set), so com cliente e itens do Athos, e o Throttle sensivel.
   * A senhaBalcao da resposta segue oculta sem chave admin (OcultarSenhaBalcaoInterceptor).
   */
  @Post(":id/lancar-no-athos")
  @Throttle({ default: THROTTLE_SENSITIVE })
  @ApiOperation({
    summary: "Lancar no Athos (opcional, uma vez): cria o orcamento a partir de uma proposta ja gerada; o PDF nao muda",
  })
  async lancarNoAthos(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: LancarNoAthosDto,
  ): Promise<PropostaLancadaNoAthos> {
    return this.propostasService.lancarNoAthos(id, dto);
  }

  @Post(":id/recuperar")
  @Throttle({ default: THROTTLE_SENSITIVE })
  @ApiOperation({
    summary:
      "Recuperar lancamento preso (LANCANDO legada ou reserva do Lancar no Athos; somente apos 120 s): finaliza pelo marcador ref sem novo INSERT, ou libera a reserva",
  })
  async recuperar(@Param("id", new ParseUUIDPipe()) id: string): Promise<PropostaRecuperada> {
    return this.propostasService.recuperarLancamento(id);
  }

  @Post(":id/duplicar")
  @Throttle({ default: THROTTLE_SENSITIVE })
  @ApiOperation({ summary: "Duplicar a proposta em um novo rascunho (sem consultar o Athos, sem numero nem PDF)" })
  async duplicar(@Param("id", new ParseUUIDPipe()) id: string): Promise<PropostaDetalhe> {
    return this.propostasService.duplicar(id);
  }

  @Patch(":id/status")
  @ApiOperation({
    summary: "Marcar FECHADA (so de ENVIADA) ou CANCELADA (de RASCUNHO, ENVIADA ou FECHADA); cancelar e so local",
  })
  async atualizarStatus(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: AtualizarStatusPropostaDto,
  ): Promise<{ id: string; status: string; aviso?: string }> {
    return this.propostasService.atualizarStatus(id, dto.status);
  }

  @Get(":id/pdf")
  @ApiOperation({ summary: "PDF oficial da proposta lancada (armazenado; regenerado so do snapshot gravado no lancamento)" })
  async baixarPdf(@Param("id", new ParseUUIDPipe()) id: string, @Res() res: ExpressResponse): Promise<void> {
    const { buffer, nomeArquivo } = await this.propostasService.obterPdf(id);
    this.enviarPdf(res, buffer, nomeArquivo);
  }

  @Get(":id/previa")
  @Throttle({ default: THROTTLE_SENSITIVE })
  @ApiOperation({ summary: "Previa do PDF (marca d'agua, sem numero) em qualquer status; nunca armazenada" })
  async previa(@Param("id", new ParseUUIDPipe()) id: string, @Res() res: ExpressResponse): Promise<void> {
    const buffer = await this.propostasService.obterPrevia(id);
    this.enviarPdf(res, buffer, "Previa-Proposta.pdf");
  }

  /** PDF inline pelo proprio buffer: sem URL publica (T-55-35). */
  private enviarPdf(res: ExpressResponse, buffer: Buffer, nomeArquivo: string): void {
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${nomeArquivo}"`);
    res.setHeader("Content-Length", buffer.length);
    res.send(buffer);
  }
}
