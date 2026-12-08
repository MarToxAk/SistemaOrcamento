import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from "@nestjs/common";
import { ApiOperation, ApiSecurity, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";

import { AdminOnly } from "../security/admin.decorator";
import { THROTTLE_SENSITIVE } from "../security/throttle.config";
import { CotacaoCasamentoService } from "./cotacao-casamento.service";
import type { ResultadoCandidatos, ResultadoSincronizacaoTudo } from "./cotacao-casamento.service";
import { CotacaoPrecosService } from "./cotacao-precos.service";
import type { UltimosPrecosResultado } from "./cotacao-precos.service";
import { CotacaoSugestaoService } from "./cotacao-sugestao.service";
import type { SugestoesFornecedoresResultado } from "./cotacao-sugestao.service";
import { SincronizarNfeDto, VincularNfeDto } from "./dto/cotacao-precos.dto";

/**
 * Ultimo preco pago, alertas, casamento de NF-e e sugestao de fornecedores (Fase 61, plano 61-12). Todas as
 * rotas sao AdminOnly. A rota estatica nfe-itens/sincronizar nao colide com as rotas :id dos demais controllers.
 */
@ApiTags("Cotacoes")
@ApiSecurity("InternalApiKey")
@AdminOnly()
@Controller("cotacoes")
export class CotacaoPrecosController {
  constructor(
    private readonly precos: CotacaoPrecosService,
    private readonly casamento: CotacaoCasamentoService,
    private readonly sugestao: CotacaoSugestaoService,
  ) {}

  @Post("nfe-itens/sincronizar")
  @Throttle({ default: THROTTLE_SENSITIVE })
  @ApiOperation({ summary: "Le os itens das NF-e que faltam e roda o casamento com produtos do Athos" })
  sincronizar(@Body() dto: SincronizarNfeDto): Promise<ResultadoSincronizacaoTudo> {
    return this.casamento.sincronizarTudo({ reprocessar: dto.reprocessar === true });
  }

  @Get(":id/ultimos-precos")
  @ApiOperation({ summary: "Ultimo preco pago por item (Athos e NF-e), preco de venda e alertas de preco" })
  ultimosPrecos(@Param("id", new ParseUUIDPipe()) id: string): Promise<UltimosPrecosResultado> {
    return this.precos.ultimosPrecos(id);
  }

  @Get(":id/sugestoes-fornecedores")
  @ApiOperation({ summary: "Fornecedores que ja venderam os itens (Athos e NF-e), para o operador confirmar" })
  sugestoes(@Param("id", new ParseUUIDPipe()) id: string): Promise<SugestoesFornecedoresResultado> {
    return this.sugestao.sugerir(id);
  }

  @Get(":id/itens/:itemId/candidatos-nfe")
  @ApiOperation({ summary: "Linhas de NF-e sem produto parecidas com o item (somente sugestao)" })
  candidatos(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("itemId", new ParseUUIDPipe()) itemId: string,
  ): Promise<ResultadoCandidatos> {
    return this.casamento.candidatos(id, itemId);
  }

  @Post(":id/itens/:itemId/vincular-nfe")
  @ApiOperation({ summary: "Confirma que uma linha de NF-e e o produto do item (grava a memoria so neste sistema)" })
  vincular(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("itemId", new ParseUUIDPipe()) itemId: string,
    @Body() dto: VincularNfeDto,
  ): Promise<{ aplicadas: number }> {
    return this.casamento.vincular(id, itemId, dto.notaEntradaItemId);
  }
}
