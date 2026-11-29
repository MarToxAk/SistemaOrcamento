import { Injectable, Logger } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { ChatwootService } from "../integrations/chatwoot/chatwoot.service";
import { PropostaError } from "./propostas.errors";
import { numeroExibicaoProposta } from "./propostas-numero.util";
import { LimitadorEnvio } from "./propostas-envio-limite.util";
import { PropostasPdfService } from "./propostas-pdf.service";

export interface PropostaEnviadaChatwoot {
  enviada: true;
  mensagem: string;
  enviadaChatwootEm: string;
  conversationId: number;
}

/** D-24: nao enviam RASCUNHO nem CANCELADA. Lista de recusa (nunca de permissao): LANCANDO, ENVIADA e FECHADA passam. */
const STATUS_SEM_ENVIO: readonly string[] = ["RASCUNHO", "CANCELADA"];

/**
 * Envio do PDF oficial da proposta para a conversa atual do Chatwoot (Fase 58, D-17). Le somente o objeto ja
 * armazenado (nunca regenera) e o entrega pelo ChatwootService existente. A rota e aberta (so chave interna), entao
 * as travas ficam aqui: limite de envios, status e PDF, verificacao da conversa e checagem do resultado do envio.
 * Os logs levam somente ids e o resultado: nunca os bytes do PDF, o nome do arquivo nem o texto da mensagem.
 */
@Injectable()
export class PropostasChatwootService {
  private readonly logger = new Logger(PropostasChatwootService.name);
  private readonly limitador = new LimitadorEnvio({ porChave: 3, global: 20, janelaMs: 60_000 });

  constructor(
    private readonly prisma: PrismaService,
    private readonly propostasPdf: PropostasPdfService,
    private readonly chatwoot: ChatwootService,
  ) {}

  async enviar(id: string, conversationId: number): Promise<PropostaEnviadaChatwoot> {
    // 1. Limite primeiro: tentativas recusadas pelas demais travas tambem contam.
    const limite = this.limitador.tentar(id);
    if (!limite.permitido) {
      this.logger.warn(`Envio recusado por limite (${limite.motivo}): proposta ${id}, conversa ${conversationId}.`);
      throw new PropostaError("ENVIO_LIMITE", "Muitos envios em sequencia. Aguarde um minuto e tente de novo.", 429);
    }

    // 2. Proposta, PDF e status (D-24).
    const proposta = await this.prisma.proposta.findUnique({ where: { id } });
    if (!proposta) {
      throw new PropostaError("PROPOSTA_NAO_ENCONTRADA", "Proposta nao encontrada.", 404);
    }
    if (!proposta.pdfObjectName) {
      throw new PropostaError("PDF_INDISPONIVEL", "Gere o PDF antes de enviar.", 409);
    }
    if (STATUS_SEM_ENVIO.includes(proposta.status)) {
      throw new PropostaError(
        "ENVIO_NAO_PERMITIDO",
        "Somente propostas geradas e nao canceladas podem ser enviadas pelo Chatwoot.",
        409,
      );
    }
    if (!(await this.propostasPdf.existeOficial(proposta.pdfObjectName))) {
      throw new PropostaError(
        "PDF_INDISPONIVEL",
        "O arquivo do PDF oficial nao esta disponivel. Baixe o PDF oficial da proposta para gera-lo de novo e tente enviar outra vez.",
        409,
      );
    }

    // 3. A conversa precisa existir (D-25a).
    await this.verificarConversa(id, conversationId);

    // 4. Envio do objeto armazenado (nunca regenera).
    const buffer = await this.propostasPdf.baixarOficial(proposta.pdfObjectName);
    const numero = numeroExibicaoProposta(proposta);
    let resultado: { enabled?: boolean } | undefined;
    try {
      resultado = (await this.chatwoot.sendAttachment(String(conversationId), buffer, `Proposta-${numero}.pdf`, "application/pdf", {
        content: `Segue a proposta ${numero}.`,
      })) as { enabled?: boolean } | undefined;
    } catch {
      this.logger.warn(`Falha no envio ao Chatwoot: proposta ${id}, conversa ${conversationId}.`);
      throw new PropostaError("CHATWOOT_FALHA", "Nao foi possivel falar com o Chatwoot.", 502);
    }
    if (resultado?.enabled === false) {
      this.logger.warn(`Chatwoot nao configurado no envio: proposta ${id}, conversa ${conversationId}.`);
      throw new PropostaError("CHATWOOT_INDISPONIVEL", "Chatwoot nao esta configurado.", 503);
    }

    // 5. Trilha de auditoria (D-26): falha aqui nao desfaz a mensagem ja entregue.
    const agora = new Date();
    try {
      await this.prisma.proposta.update({
        where: { id },
        data: { chatwootConversationId: conversationId, enviadaChatwootEm: agora },
      });
    } catch {
      this.logger.warn(`Envio entregue, mas nao foi possivel gravar o registro: proposta ${id}, conversa ${conversationId}.`);
    }
    this.logger.log(`PDF enviado: proposta ${id}, conversa ${conversationId}.`);
    return { enviada: true, mensagem: "PDF enviado ao Chatwoot.", enviadaChatwootEm: agora.toISOString(), conversationId };
  }

  private async verificarConversa(id: string, conversationId: number): Promise<void> {
    let conversa: unknown;
    try {
      conversa = await this.chatwoot.getConversation(String(conversationId));
    } catch (e) {
      const http = (e as { response?: { status?: number } } | null)?.response?.status;
      if (http === 404) {
        this.logger.warn(`Conversa nao encontrada: proposta ${id}, conversa ${conversationId}.`);
        throw new PropostaError("CONVERSA_NAO_ENCONTRADA", "Conversa do Chatwoot nao encontrada.", 404);
      }
      this.logger.warn(`Falha ao verificar a conversa: proposta ${id}, conversa ${conversationId}.`);
      throw new PropostaError("CHATWOOT_FALHA", "Nao foi possivel falar com o Chatwoot.", 502);
    }
    if (conversa === null || conversa === undefined) {
      this.logger.warn(`Chatwoot nao configurado: proposta ${id}, conversa ${conversationId}.`);
      throw new PropostaError("CHATWOOT_INDISPONIVEL", "Chatwoot nao esta configurado.", 503);
    }
  }
}
