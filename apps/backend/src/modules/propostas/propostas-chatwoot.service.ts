import { Injectable, Logger } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { ChatwootService } from "../integrations/chatwoot/chatwoot.service";
import { PropostaError } from "./propostas.errors";
import { numeroExibicaoProposta } from "./propostas-numero.util";
import { PropostasPdfService } from "./propostas-pdf.service";

export interface PropostaEnviadaChatwoot {
  enviada: true;
  mensagem: string;
  conversationId: number;
}

/**
 * Envio do PDF oficial da proposta para a conversa atual do Chatwoot (Fase 58, D-17). Le somente o objeto ja
 * armazenado (nunca regenera) e o entrega pelo ChatwootService existente.
 */
@Injectable()
export class PropostasChatwootService {
  private readonly logger = new Logger(PropostasChatwootService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly propostasPdf: PropostasPdfService,
    private readonly chatwoot: ChatwootService,
  ) {}

  async enviar(id: string, conversationId: number): Promise<PropostaEnviadaChatwoot> {
    const proposta = await this.prisma.proposta.findUnique({ where: { id } });
    if (!proposta) {
      throw new PropostaError("PROPOSTA_NAO_ENCONTRADA", "Proposta nao encontrada.", 404);
    }
    if (!proposta.pdfObjectName) {
      throw new PropostaError("PDF_INDISPONIVEL", "Gere o PDF antes de enviar.", 409);
    }
    const buffer = await this.propostasPdf.baixarOficial(proposta.pdfObjectName);
    const numero = numeroExibicaoProposta(proposta);
    await this.chatwoot.sendAttachment(String(conversationId), buffer, `Proposta-${numero}.pdf`, "application/pdf", {
      content: `Segue a proposta ${numero}.`,
    });
    return { enviada: true, mensagem: "PDF enviado ao Chatwoot.", conversationId };
  }
}
