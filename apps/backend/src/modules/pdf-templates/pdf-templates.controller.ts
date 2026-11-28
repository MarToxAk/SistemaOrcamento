import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from "@nestjs/common";
import { PdfTemplateFamilia } from "@prisma/client";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ExpressResponse = any;

import { AdminOnly } from "../security/admin.decorator";
import { QuotesPdfStorageService } from "../quotes/quotes-pdf-storage.service";
import { gerarTemplateBase, MOCK_QUOTE_PAYLOAD } from "./pdf-templates.base";
import { PdfTemplatesService } from "./pdf-templates.service";
import { PdfTemplateSummary } from "./pdf-templates.types";

/**
 * Converte o texto recebido (query/body) para o enum PdfTemplateFamilia.
 * Ausente => ORCAMENTO (a tela atual de templates segue igual). Valor fora
 * do enum => 400 (D-22).
 */
function resolverFamilia(valor?: string): PdfTemplateFamilia {
  if (valor === undefined || valor === null || valor === "") {
    return PdfTemplateFamilia.ORCAMENTO;
  }
  const validas = Object.values(PdfTemplateFamilia) as string[];
  if (!validas.includes(valor)) {
    throw new BadRequestException(
      `Família de template inválida: "${valor}". Use ${validas.join(" ou ")}.`,
    );
  }
  return valor as PdfTemplateFamilia;
}

@Controller("pdf-templates")
export class PdfTemplatesController {
  constructor(
    private readonly pdfTemplatesService: PdfTemplatesService,
    private readonly quotesPdfStorageService: QuotesPdfStorageService,
  ) {}

  @Get()
  @AdminOnly()
  list(@Query("familia") familia?: string): Promise<PdfTemplateSummary[]> {
    return this.pdfTemplatesService.list(resolverFamilia(familia));
  }

  // ---------------------------------------------------------------------------
  // GET /pdf-templates/base?familia=ORCAMENTO|PROPOSTA
  //
  // Baixa o template base (.hbs) da familia: instrucoes para IA + template padrao anotado +
  // dados de exemplo. Apenas dados ficticios; nao toca em banco, ConfigService nem Athos.
  // ---------------------------------------------------------------------------
  @Get("base")
  @AdminOnly()
  baixarBase(@Query("familia") familia: string | undefined, @Res() res: ExpressResponse): void {
    const resolvida = resolverFamilia(familia);
    const texto = gerarTemplateBase(resolvida);

    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="template-base-${resolvida.toLowerCase()}.hbs"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.send(texto);
  }

  @Post()
  @AdminOnly()
  upload(
    @Body() body: { name: string; source: string; familia?: string },
  ): Promise<PdfTemplateSummary> {
    const familia = resolverFamilia(body.familia);
    return this.pdfTemplatesService.create({ name: body.name, source: body.source, familia });
  }

  @Patch(":id/activate")
  @AdminOnly()
  activate(@Param("id") id: string): Promise<PdfTemplateSummary> {
    return this.pdfTemplatesService.activate(id);
  }

  @Delete(":id")
  @AdminOnly()
  async remove(@Param("id") id: string): Promise<{ success: true }> {
    await this.pdfTemplatesService.remove(id);
    return { success: true };
  }

  // ---------------------------------------------------------------------------
  // POST /pdf-templates/preview — D-08
  //
  // Renderiza um PDF a partir de um `source` Handlebars/HTML explícito OU de
  // um `templateId` de um template já salvo (galeria), usando dados de
  // orçamento MOCK. Usa o caminho de render hardened (compile restrito +
  // rede bloqueada) — nunca persiste nada (sem MinIO, sem Prisma write).
  // ---------------------------------------------------------------------------
  @Post("preview")
  @AdminOnly()
  async preview(
    @Body() body: { source?: string; templateId?: string },
    @Res() res: ExpressResponse,
  ): Promise<void> {
    // Templates da família PROPOSTA não usam o payload mock de orçamento:
    // recusa e orienta o preview próprio de propostas (T-55-18).
    if (body.templateId) {
      const familia = await this.pdfTemplatesService.getFamilia(body.templateId);
      if (familia === PdfTemplateFamilia.PROPOSTA) {
        res.status(400).json({
          error:
            "Templates de proposta são pré-visualizados em /propostas/templates/preview; o payload de exemplo de orçamento não se aplica.",
        });
        return;
      }
    }

    const source = body.templateId
      ? await this.pdfTemplatesService.getSource(body.templateId)
      : body.source;

    if (!source) {
      res.status(400).json({ error: "Informe 'source' ou 'templateId' para gerar o preview." });
      return;
    }

    const pdfBuffer = await this.quotesPdfStorageService.renderPreviewPdf(MOCK_QUOTE_PAYLOAD, source);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Length", pdfBuffer.length);
    res.send(pdfBuffer);
  }
}
