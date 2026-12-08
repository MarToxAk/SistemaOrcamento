import { HttpStatus, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as nodemailer from "nodemailer";

import { resolverCanalEmail, VARIAVEIS_EMAIL_COTACAO, type CanalEmailEstado } from "./cotacao-canais.util";
import { limparLinhaUnica, textoParaHtml } from "./cotacao-mensagem.util";
import { CotacaoError } from "./cotacoes.errors";

/**
 * Fase 61 (plano 61-03, D-19): e-mail ao fornecedor pela conta comercial@ com COTACAO_SMTP_* apenas
 * (COTACAO_SMTP_HOST, _PORT, _USER, _PASS e _FROM; lista em VARIAVEIS_EMAIL_COTACAO).
 * Nunca le as SMTP_* da cobranca nem usa o servico de e-mail de cobranca. Sem pixel de rastreio e sem
 * link de confirmacao. O endereco do destinatario nunca aparece em mensagem de erro nem em log.
 */

export interface AnexoCotacaoEmail {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export interface EnviarCotacaoEmailInput {
  para: string;
  assunto: string;
  texto: string;
  anexos?: AnexoCotacaoEmail[];
}

export const ANEXOS_MAX = 5;
export const ANEXOS_BYTES_MAX = 10 * 1024 * 1024;
const EMAIL_MAX = 200;
// endereco unico e conservador: sem espacos, CR, LF, virgula, ponto e virgula, aspas nem colchetes
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;

@Injectable()
export class CotacaoEmailService {
  private readonly logger = new Logger(CotacaoEmailService.name);

  constructor(private readonly config: ConfigService) {}

  /** Estado do canal a partir de COTACAO_SMTP_* (e so delas). */
  canal(): CanalEmailEstado {
    const env: Record<string, string | undefined> = {};
    for (const nome of VARIAVEIS_EMAIL_COTACAO) env[nome] = this.config.get<string>(nome);
    return resolverCanalEmail(env);
  }

  async enviar(input: EnviarCotacaoEmailInput): Promise<{ messageId: string | null }> {
    const canal = this.canal();
    if (!canal.ativo) {
      throw new CotacaoError("CANAL_INDISPONIVEL", canal.motivo, HttpStatus.SERVICE_UNAVAILABLE);
    }

    const para = typeof input.para === "string" ? input.para.trim() : "";
    if (para.length === 0 || para.length > EMAIL_MAX || !EMAIL_RE.test(para)) {
      throw new CotacaoError("EMAIL_INVALIDO", "E-mail do fornecedor invalido.", HttpStatus.BAD_REQUEST);
    }

    const anexos = input.anexos ?? [];
    const totalBytes = anexos.reduce((soma, a) => soma + (Buffer.isBuffer(a.content) ? a.content.length : 0), 0);
    if (anexos.length > ANEXOS_MAX || totalBytes > ANEXOS_BYTES_MAX) {
      throw new CotacaoError(
        "VALOR_INVALIDO",
        `Anexos acima do limite (maximo ${ANEXOS_MAX} arquivos e 10 MB no total).`,
        HttpStatus.BAD_REQUEST,
      );
    }

    const assunto = limparLinhaUnica(input.assunto);

    try {
      const transporte = nodemailer.createTransport({
        host: canal.host,
        port: canal.porta,
        secure: canal.porta === 465,
        auth: { user: canal.usuario, pass: canal.senha },
      });
      const info = await transporte.sendMail({
        from: canal.remetente,
        to: para,
        subject: assunto,
        text: input.texto,
        html: `<div>${textoParaHtml(input.texto)}</div>`,
        attachments: anexos.map((a) => ({
          filename: limparLinhaUnica(a.filename, 120).replace(/[\\/]/g, "_") || "anexo",
          content: a.content,
          ...(a.contentType ? { contentType: a.contentType } : {}),
        })),
      });
      return { messageId: typeof info?.messageId === "string" ? info.messageId : null };
    } catch (err) {
      // somente o codigo/nome do erro: a mensagem do transporte pode conter o destinatario
      const codigo = (err as { code?: unknown } | null)?.code;
      const nomeErro = err instanceof Error ? err.name : "Erro";
      this.logger.warn(`Falha ao enviar e-mail de cotacao (${typeof codigo === "string" ? codigo : nomeErro})`);
      throw new CotacaoError(
        "ENVIO_FALHOU",
        "Nao foi possivel enviar o e-mail ao fornecedor.",
        HttpStatus.BAD_GATEWAY,
      );
    }
  }
}
