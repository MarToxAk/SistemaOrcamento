import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Res } from "@nestjs/common";
import { ApiOperation, ApiSecurity, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";

import { AdminOnly } from "../security/admin.decorator";
import { THROTTLE_SENSITIVE } from "../security/throttle.config";
import { CotacaoImportacaoService } from "./cotacao-importacao.service";
import { CONTENT_TYPE_XLSX } from "./cotacao-planilha.util";
import type { ConcorrenteRevisao, ResultadoImportacao } from "./cotacao-importacao.service";
import { CotacaoRevisaoService } from "./cotacao-revisao.service";
import type { MatrizRespostas, RespostaRevisao } from "./cotacao-revisao.service";
import {
  AceitarConcorrentesDto,
  AceitarRespostasDto,
  AtualizarConcorrenteDto,
  AtualizarRespostaDto,
  ImportarArquivoDto,
  LancarRespostaManualDto,
  ModeloQueryDto,
  ModeloXlsxQueryDto,
} from "./dto/cotacao-importacao.dto";

// Resposta crua do Express: a lib de tipos nao e dependencia direta (mesmo padrao do controller de propostas).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ExpressResponse = any;

/**
 * Respostas de fornecedores da cotacao (Fase 61, D-03, D-06, COT-04, COT-05): modelo CSV, importacao e revisao.
 * Admin-only no nivel da classe (ASVS V4), como o CotacoesController.
 */
@ApiTags("Cotacoes")
@ApiSecurity("InternalApiKey")
@AdminOnly()
@Controller("cotacoes")
export class CotacaoImportacaoController {
  constructor(
    private readonly importacao: CotacaoImportacaoService,
    private readonly revisao: CotacaoRevisaoService,
  ) {}

  @Get(":id/modelo-csv")
  @ApiOperation({ summary: "Baixa o CSV modelo (instrucoes para IA externa e ids estaveis), de um fornecedor ou de todos" })
  async modeloCsv(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() query: ModeloQueryDto,
    @Res() res: ExpressResponse,
  ): Promise<void> {
    const modelo = await this.importacao.gerarModeloCsv(id, query.fornecedor);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${modelo.nomeArquivo}"`);
    res.setHeader("Content-Length", modelo.conteudo.length);
    res.send(modelo.conteudo);
  }

  @Get(":id/modelo-xlsx")
  @ApiOperation({ summary: "Baixa o .xlsx modelo de UM fornecedor (fornecedor obrigatorio)" })
  async modeloXlsx(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() query: ModeloXlsxQueryDto,
    @Res() res: ExpressResponse,
  ): Promise<void> {
    const modelo = await this.importacao.gerarModeloXlsx(id, query.fornecedor);
    res.setHeader("Content-Type", CONTENT_TYPE_XLSX);
    res.setHeader("Content-Disposition", `attachment; filename="${modelo.nomeArquivo}"`);
    res.setHeader("Content-Length", modelo.conteudo.length);
    res.send(modelo.conteudo);
  }

  @Get(":id/modelo-concorrentes")
  @ApiOperation({ summary: "Baixa o CSV modelo de precos de concorrentes e sites (instrucoes para IA externa)" })
  async modeloConcorrentes(@Param("id", new ParseUUIDPipe()) id: string, @Res() res: ExpressResponse): Promise<void> {
    const modelo = await this.importacao.gerarModeloConcorrentes(id);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${modelo.nomeArquivo}"`);
    res.setHeader("Content-Length", modelo.conteudo.length);
    res.send(modelo.conteudo);
  }

  @Get(":id/concorrentes")
  @ApiOperation({ summary: "Precos de concorrentes da cotacao (separados das respostas de fornecedores)" })
  listarConcorrentes(@Param("id", new ParseUUIDPipe()) id: string): Promise<{ itens: ConcorrenteRevisao[] }> {
    return this.importacao.listarConcorrentes(id);
  }

  @Post(":id/concorrentes/aceitar")
  @HttpCode(200)
  @ApiOperation({ summary: "Aceita precos de concorrentes pelos ids (ate 200) ou todos os pendentes" })
  aceitarConcorrentes(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: AceitarConcorrentesDto,
  ): Promise<{ aceitas: number }> {
    return this.importacao.aceitarConcorrentes(id, dto);
  }

  @Patch(":id/concorrentes/:concorrenteId")
  @ApiOperation({ summary: "Edita preco, url, data, observacao ou situacao de um preco de concorrente" })
  atualizarConcorrente(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("concorrenteId", new ParseUUIDPipe()) concorrenteId: string,
    @Body() dto: AtualizarConcorrenteDto,
  ): Promise<ConcorrenteRevisao> {
    return this.importacao.atualizarConcorrente(id, concorrenteId, dto);
  }

  @Post(":id/importar")
  @Throttle({ default: THROTTLE_SENSITIVE })
  @ApiOperation({ summary: "Importa respostas de fornecedor (CSV ou xlsx) ou precos de concorrentes (CSV); tudo entra PENDENTE para revisao" })
  importar(@Param("id", new ParseUUIDPipe()) id: string, @Body() dto: ImportarArquivoDto): Promise<ResultadoImportacao> {
    return this.importacao.importar(id, dto);
  }

  @Get(":id/respostas")
  @ApiOperation({ summary: "Matriz item x fornecedor com as respostas e o resumo por situacao" })
  listar(@Param("id", new ParseUUIDPipe()) id: string): Promise<MatrizRespostas> {
    return this.revisao.listar(id);
  }

  @Post(":id/respostas/aceitar")
  @HttpCode(200)
  @ApiOperation({ summary: "Aceita respostas pelos ids (ate 200) ou todas as pendentes" })
  aceitar(@Param("id", new ParseUUIDPipe()) id: string, @Body() dto: AceitarRespostasDto): Promise<{ aceitas: number }> {
    return this.revisao.aceitar(id, dto);
  }

  @Post(":id/respostas")
  @Throttle({ default: THROTTLE_SENSITIVE })
  @ApiOperation({ summary: "Lanca um preco digitado a mao (origem MANUAL, ja ACEITA)" })
  lancarManual(@Param("id", new ParseUUIDPipe()) id: string, @Body() dto: LancarRespostaManualDto): Promise<RespostaRevisao> {
    return this.revisao.lancarManual(id, dto);
  }

  @Patch(":id/respostas/:respostaId")
  @ApiOperation({ summary: "Edita preco, prazo, observacao ou situacao de uma resposta" })
  atualizar(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("respostaId", new ParseUUIDPipe()) respostaId: string,
    @Body() dto: AtualizarRespostaDto,
  ): Promise<RespostaRevisao> {
    return this.revisao.atualizar(id, respostaId, dto);
  }
}
