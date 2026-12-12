import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query, Res } from "@nestjs/common";

import { CobrancaNotasEntradaService } from "./cobranca-notas-entrada.service";
import { BaixarNotasEntradaZipDto } from "./dto/baixar-notas-entrada-zip.dto";
import { ListarNotasEntradaQueryDto } from "./dto/listar-notas-entrada.query.dto";
import { ManifestarNotaEntradaDto } from "./dto/manifestar-nota-entrada.dto";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ExpressResponse = any;

/**
 * Notas de entrada (Fase 60): NFS-e tomadas e NF-e de compra. Sem @Public: a protecao e o InternalAuthGuard
 * global (x-internal-api-key); a mesma protecao vale para a manifestacao (qualquer usuario da tela, sem papel
 * extra). Leitura do banco proprio (lista, XML, PDF e ZIP em lote), mais a manifestacao conclusiva do
 * destinatario, que fala com a SEFAZ e grava so em NotaEntrada; nao toca o Athos.
 */
@Controller("cobranca")
export class CobrancaNotasEntradaController {
  constructor(private readonly entradaService: CobrancaNotasEntradaService) {}

  @Get("notas-entrada")
  async listar(@Query() query: ListarNotasEntradaQueryDto) {
    return this.entradaService.listar(query);
  }

  /** Bytes exatos do XML salvo. 404 quando so ha resumo. */
  @Get("notas-entrada/:id/xml")
  async baixarXml(@Param("id", ParseIntPipe) id: number, @Res() res: ExpressResponse) {
    const { xml, nomeArquivo } = await this.entradaService.baixarXml(id);
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${nomeArquivo}"`);
    res.send(xml);
  }

  /** DANFSe (NFS-e) ou DANFE (NF-e com XML completo) gerado do XML salvo. */
  @Get("notas-entrada/:id/pdf")
  async baixarPdf(@Param("id", ParseIntPipe) id: number, @Res() res: ExpressResponse) {
    const { pdf, nomeArquivo } = await this.entradaService.gerarPdf(id);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${nomeArquivo}"`);
    res.send(pdf);
  }

  /** ZIP com XML + PDF das notas de entrada marcadas (maximo 50), com LEIA-ME.txt das pendencias. */
  @Post("notas-entrada/zip")
  @HttpCode(200)
  async gerarZip(@Body() dto: BaixarNotasEntradaZipDto, @Res() res: ExpressResponse) {
    const { zip, nomeArquivo } = await this.entradaService.gerarZip(dto);
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${nomeArquivo}"`);
    res.setHeader("Content-Length", zip.length);
    res.send(zip);
  }

  /** Confirmacao, Desconhecimento ou Operacao nao Realizada na SEFAZ. Irreversivel depois de aceita. */
  @Post("notas-entrada/:id/manifestacao")
  @HttpCode(200)
  async manifestar(@Param("id", ParseIntPipe) id: number, @Body() dto: ManifestarNotaEntradaDto) {
    return this.entradaService.manifestar(id, dto);
  }
}
