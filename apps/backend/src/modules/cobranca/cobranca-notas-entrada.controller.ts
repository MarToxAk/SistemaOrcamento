import { Controller, Get, Param, ParseIntPipe, Query, Res } from "@nestjs/common";

import { CobrancaNotasEntradaService } from "./cobranca-notas-entrada.service";
import { ListarNotasEntradaQueryDto } from "./dto/listar-notas-entrada.query.dto";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ExpressResponse = any;

/**
 * Notas de entrada (Fase 60): NFS-e tomadas e NF-e de compra. Sem @Public: a protecao e o InternalAuthGuard
 * global (x-internal-api-key). Somente leitura; nao toca o Athos.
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
}
