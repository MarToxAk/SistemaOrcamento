/**
 * Fase 61 (plano 61-03): CotacaoEmailService. nodemailer sempre simulado; nenhum SMTP real, nenhum .env lido.
 */
import { Logger } from "@nestjs/common";
import * as nodemailer from "nodemailer";

import { CotacaoEmailService } from "./cotacao-email.service";
import { CotacaoError } from "./cotacoes.errors";

jest.mock("nodemailer");

const CONFIG_COTACAO: Record<string, string> = {
  COTACAO_SMTP_HOST: "smtp.comercial.invalid",
  COTACAO_SMTP_PORT: "465",
  COTACAO_SMTP_USER: "comercial@exemplo.invalid",
  COTACAO_SMTP_PASS: "senha-comercial-secreta",
  COTACAO_SMTP_FROM: "Comercial Bom Custo <comercial@exemplo.invalid>",
};

// valores das SMTP_* da cobranca: nunca podem ser lidos pelo servico de cotacao
const CONFIG_COBRANCA: Record<string, string> = {
  SMTP_HOST: "smtp.cobranca.invalid",
  SMTP_PORT: "587",
  SMTP_USER: "financeiro@exemplo.invalid",
  SMTP_PASS: "senha-cobranca-secreta",
  SMTP_FROM: "Financeiro <financeiro@exemplo.invalid>",
};

const DESTINO = "vendas@fornecedor.exemplo.test";

function criar(valores: Record<string, string | undefined>) {
  const chavesLidas: string[] = [];
  const config = {
    get: (chave: string) => {
      chavesLidas.push(chave);
      return valores[chave];
    },
  };
  return { service: new CotacaoEmailService(config as any), chavesLidas };
}

describe("CotacaoEmailService (Fase 61, D-19)", () => {
  const sendMail = jest.fn();
  let logs: jest.SpyInstance[];

  beforeEach(() => {
    sendMail.mockReset();
    sendMail.mockResolvedValue({ messageId: "<id-1@exemplo.invalid>" });
    (nodemailer.createTransport as jest.Mock).mockReset();
    (nodemailer.createTransport as jest.Mock).mockReturnValue({ sendMail });
    logs = (["warn", "error", "log", "debug"] as const).map((n) =>
      jest.spyOn(Logger.prototype, n).mockImplementation(() => undefined),
    );
  });

  afterEach(() => jest.restoreAllMocks());

  it("canal() fica ativo com as cinco COTACAO_SMTP_*", () => {
    const { service } = criar(CONFIG_COTACAO);
    expect(service.canal().ativo).toBe(true);
  });

  it("canal() desligado nomeia as variaveis faltantes sem mostrar valores", () => {
    const { service } = criar({ ...CONFIG_COTACAO, COTACAO_SMTP_PASS: undefined });
    const canal = service.canal();
    expect(canal.ativo).toBe(false);
    if (!canal.ativo) {
      expect(canal.motivo).toContain("COTACAO_SMTP_PASS");
      expect(canal.motivo).not.toContain("senha-comercial-secreta");
    }
  });

  it("canal() ignora as SMTP_* mesmo preenchidas e so le chaves COTACAO_SMTP_*", () => {
    const { service, chavesLidas } = criar({ ...CONFIG_COBRANCA });
    expect(service.canal().ativo).toBe(false);
    expect(chavesLidas.length).toBeGreaterThan(0);
    for (const chave of chavesLidas) expect(chave).toMatch(/^COTACAO_SMTP_/);
  });

  it("enviar() nunca le SMTP_* da cobranca, nem no caminho de sucesso", async () => {
    const { service, chavesLidas } = criar({ ...CONFIG_COTACAO, ...CONFIG_COBRANCA });
    await service.enviar({ para: DESTINO, assunto: "Cotacao", texto: "Ola" });
    for (const chave of chavesLidas) {
      expect(chave).toMatch(/^COTACAO_SMTP_/);
      expect(["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM"]).not.toContain(chave);
    }
    const transporte = (nodemailer.createTransport as jest.Mock).mock.calls[0][0];
    expect(transporte.host).toBe("smtp.comercial.invalid");
    expect(JSON.stringify(transporte)).not.toContain("cobranca");
  });

  it("canal desligado: enviar() lanca CANAL_INDISPONIVEL com o motivo e nao toca o transporte", async () => {
    const { service } = criar({});
    const erro = await service.enviar({ para: DESTINO, assunto: "a", texto: "b" }).catch((e) => e);
    expect(erro).toBeInstanceOf(CotacaoError);
    expect(erro.codigo).toBe("CANAL_INDISPONIVEL");
    expect(JSON.stringify(erro.getResponse())).toContain("COTACAO_SMTP_HOST");
    expect(nodemailer.createTransport).not.toHaveBeenCalled();
  });

  it.each(["", "sem-arroba", "a@b", "a b@c.com", "a@b.com,c@d.com", "a@b.com\r\nBcc: x@y.com", `${"a".repeat(200)}@b.com`])(
    "destinatario invalido %p lanca EMAIL_INVALIDO",
    async (para) => {
      const { service } = criar(CONFIG_COTACAO);
      const erro = await service.enviar({ para, assunto: "a", texto: "b" }).catch((e) => e);
      expect(erro).toBeInstanceOf(CotacaoError);
      expect(erro.codigo).toBe("EMAIL_INVALIDO");
      expect(sendMail).not.toHaveBeenCalled();
    },
  );

  it("sucesso: from da COTACAO_SMTP_FROM, assunto em linha unica, texto, html e anexos", async () => {
    const { service } = criar(CONFIG_COTACAO);
    const anexo = { filename: "itens.xlsx", content: Buffer.from("abc"), contentType: "application/vnd.ms-excel" };

    const r = await service.enviar({
      para: DESTINO,
      assunto: "Cotação C-0001\r\nBcc: invasor@x.test",
      texto: "Linha 1 & <b>\nLinha 2",
      anexos: [anexo],
    });

    expect(r.messageId).toBe("<id-1@exemplo.invalid>");
    expect(nodemailer.createTransport).toHaveBeenCalledWith({
      host: "smtp.comercial.invalid",
      port: 465,
      secure: true,
      auth: { user: "comercial@exemplo.invalid", pass: "senha-comercial-secreta" },
    });
    const msg = sendMail.mock.calls[0][0];
    expect(msg.from).toBe(CONFIG_COTACAO.COTACAO_SMTP_FROM);
    expect(msg.to).toBe(DESTINO);
    expect(msg.subject).not.toMatch(/[\r\n]/);
    expect(msg.subject).toBe("Cotação C-0001 Bcc: invasor@x.test");
    expect(msg.text).toBe("Linha 1 & <b>\nLinha 2");
    expect(msg.html).toBe("<div>Linha 1 &amp; &lt;b&gt;<br>Linha 2</div>");
    expect(msg.attachments).toEqual([
      { filename: "itens.xlsx", content: anexo.content, contentType: "application/vnd.ms-excel" },
    ]);
    // sem rastreio: nenhuma imagem nem link no html
    expect(msg.html).not.toMatch(/<img|href=/i);
  });

  it("porta diferente de 465 nao usa secure", async () => {
    const { service } = criar({ ...CONFIG_COTACAO, COTACAO_SMTP_PORT: "587" });
    await service.enviar({ para: DESTINO, assunto: "a", texto: "b" });
    expect((nodemailer.createTransport as jest.Mock).mock.calls[0][0]).toMatchObject({ port: 587, secure: false });
  });

  it("mais de 5 anexos ou mais de 10 MB lanca VALOR_INVALIDO", async () => {
    const { service } = criar(CONFIG_COTACAO);
    const pequeno = { filename: "a.txt", content: Buffer.from("x") };
    const seis = Array.from({ length: 6 }, () => pequeno);
    await expect(service.enviar({ para: DESTINO, assunto: "a", texto: "b", anexos: seis })).rejects.toMatchObject({
      codigo: "VALOR_INVALIDO",
    });
    const grande = { filename: "g.bin", content: Buffer.alloc(10 * 1024 * 1024 + 1) };
    await expect(
      service.enviar({ para: DESTINO, assunto: "a", texto: "b", anexos: [grande] }),
    ).rejects.toMatchObject({ codigo: "VALOR_INVALIDO" });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("falha do transporte vira ENVIO_FALHOU sem o destinatario na mensagem nem no log", async () => {
    sendMail.mockRejectedValue(Object.assign(new Error(`550 rejeitado para ${DESTINO}`), { code: "EENVELOPE" }));
    const { service } = criar(CONFIG_COTACAO);

    const erro = await service.enviar({ para: DESTINO, assunto: "a", texto: "b" }).catch((e) => e);

    expect(erro).toBeInstanceOf(CotacaoError);
    expect(erro.codigo).toBe("ENVIO_FALHOU");
    const visivel = [
      JSON.stringify(erro.getResponse()),
      ...logs.flatMap((s) => s.mock.calls.map((c) => c.map(String).join(" "))),
    ].join("\n");
    expect(logs.some((s) => s.mock.calls.length > 0)).toBe(true);
    expect(visivel).not.toContain(DESTINO);
    expect(visivel).not.toContain("fornecedor.exemplo");
    expect(visivel).not.toContain("senha-comercial-secreta");
    expect(visivel).toContain("EENVELOPE");
  });
});
