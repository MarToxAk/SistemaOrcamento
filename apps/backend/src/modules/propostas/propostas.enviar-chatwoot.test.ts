/**
 * Fase 58 (plano 58-07): PropostasChatwootService.enviar com ChatwootService, armazenamento do PDF e Prisma
 * simulados. axios e falso: qualquer chamada HTTP acidental deve falhar o teste. Nenhum Chatwoot real e alcancado.
 */
jest.mock("axios", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), put: jest.fn() } }));

import { Logger } from "@nestjs/common";
import axios from "axios";

import { PropostaError } from "./propostas.errors";
import { montarDetalhe } from "./propostas.service";
import { PropostasChatwootService } from "./propostas-chatwoot.service";

const CONVERSA = 999999001;
const ID = "11111111-1111-4111-8111-111111111111";
const OBJETO = "propostas/P-0012/Proposta-P-0012.pdf";
const PDF = Buffer.from("%PDF-1.7 conteudo-sigiloso-do-cliente");
const TELEFONE_CLIENTE = "+5513999990001";

function conversaDo(telefone: string | null, extra: { email?: string | null; identifier?: string | null } = {}) {
  return { status: "open", meta: { sender: { id: 7, phone_number: telefone, email: extra.email ?? null, identifier: extra.identifier ?? null } } };
}

type Mocks = {
  prisma: { proposta: { findUnique: jest.Mock; update: jest.Mock } };
  pdf: { existeOficial: jest.Mock; baixarOficial: jest.Mock };
  chatwoot: { getConversation: jest.Mock; sendAttachment: jest.Mock };
};

function criar(): { service: PropostasChatwootService; m: Mocks } {
  const m: Mocks = {
    prisma: { proposta: { findUnique: jest.fn(), update: jest.fn() } },
    pdf: { existeOficial: jest.fn(), baixarOficial: jest.fn() },
    chatwoot: { getConversation: jest.fn(), sendAttachment: jest.fn() },
  };
  m.prisma.proposta.update.mockResolvedValue({});
  m.pdf.existeOficial.mockResolvedValue(true);
  m.pdf.baixarOficial.mockResolvedValue(PDF);
  m.chatwoot.getConversation.mockResolvedValue(conversaDo(TELEFONE_CLIENTE));
  m.chatwoot.sendAttachment.mockResolvedValue({ enabled: true, response: { id: 1 } });
  const service = new PropostasChatwootService(m.prisma as any, m.pdf as any, m.chatwoot as any);
  return { service, m };
}

function proposta(extra: Record<string, unknown> = {}) {
  return {
    id: ID,
    status: "ENVIADA",
    numeroProposta: 12,
    idorcamentoAthos: null,
    pdfObjectName: OBJETO,
    contatoTelefone: "(13) 99999-0001",
    contatoEmail: null,
    clienteSnapshot: null,
    clienteOverride: null,
    ...extra,
  };
}

async function falha(promessa: Promise<unknown>): Promise<PropostaError> {
  try {
    await promessa;
  } catch (e) {
    expect(e).toBeInstanceOf(PropostaError);
    return e as PropostaError;
  }
  throw new Error("era esperado um PropostaError");
}

function semEnvio(m: Mocks) {
  expect(m.chatwoot.sendAttachment).not.toHaveBeenCalled();
  expect(m.prisma.proposta.update).not.toHaveBeenCalled();
}

describe("PropostasChatwootService.enviar (Fase 58, D-17 D-24 D-25 D-26)", () => {
  let logSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;
  const axiosMock = axios as unknown as { get: jest.Mock; post: jest.Mock; put: jest.Mock };

  beforeEach(() => {
    jest.useRealTimers();
    logSpy = jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
    warnSpy = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    errorSpy = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    axiosMock.get.mockReset();
    axiosMock.post.mockReset();
    axiosMock.put.mockReset();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
    expect(axiosMock.get).not.toHaveBeenCalled();
    expect(axiosMock.post).not.toHaveBeenCalled();
    expect(axiosMock.put).not.toHaveBeenCalled();
  });

  describe("caminho feliz", () => {
    it("ENVIADA: envia o PDF armazenado uma vez e grava a conversa e a data", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta());

      const r = await service.enviar(ID, CONVERSA);

      expect(m.chatwoot.getConversation).toHaveBeenCalledWith(String(CONVERSA));
      expect(m.pdf.baixarOficial).toHaveBeenCalledWith(OBJETO);
      expect(m.chatwoot.sendAttachment).toHaveBeenCalledTimes(1);
      expect(m.chatwoot.sendAttachment).toHaveBeenCalledWith(
        String(CONVERSA),
        PDF,
        "Proposta-P-0012.pdf",
        "application/pdf",
        { content: "Segue a proposta P-0012." },
      );
      const chamada = m.prisma.proposta.update.mock.calls[0][0];
      expect(chamada.where).toEqual({ id: ID });
      expect(chamada.data.chatwootConversationId).toBe(CONVERSA);
      expect(chamada.data.enviadaChatwootEm).toBeInstanceOf(Date);
      expect(r.enviada).toBe(true);
      expect(r.mensagem).toBe("PDF enviado ao Chatwoot.");
      expect(r.conversationId).toBe(CONVERSA);
      expect(r.enviadaChatwootEm).toBe((chamada.data.enviadaChatwootEm as Date).toISOString());
    });

    it("FECHADA tambem pode ser enviada", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta({ status: "FECHADA" }));
      await service.enviar(ID, CONVERSA);
      expect(m.chatwoot.sendAttachment).toHaveBeenCalledTimes(1);
    });

    it("LANCANDO com PDF armazenado NAO e recusada (D-24) e envia como ENVIADA", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta({ status: "LANCANDO" }));
      const r = await service.enviar(ID, CONVERSA);
      expect(m.chatwoot.sendAttachment).toHaveBeenCalledTimes(1);
      expect(r.enviada).toBe(true);
    });

    it("proposta legada sem numeroProposta usa o numero do Athos como texto", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta({ numeroProposta: null, idorcamentoAthos: 4321 }));
      await service.enviar(ID, CONVERSA);
      expect(m.chatwoot.sendAttachment).toHaveBeenCalledWith(String(CONVERSA), PDF, "Proposta-4321.pdf", "application/pdf", {
        content: "Segue a proposta 4321.",
      });
    });

    it("reenviar e permitido: a segunda chamada tambem envia", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta({ chatwootConversationId: 5, enviadaChatwootEm: new Date() }));
      await service.enviar(ID, CONVERSA);
      await service.enviar(ID, CONVERSA);
      expect(m.chatwoot.sendAttachment).toHaveBeenCalledTimes(2);
    });
  });

  describe("proposta e PDF (D-24)", () => {
    it("id desconhecido: 404 PROPOSTA_NAO_ENCONTRADA sem chamar o Chatwoot", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(null);
      const e = await falha(service.enviar(ID, CONVERSA));
      expect(e.codigo).toBe("PROPOSTA_NAO_ENCONTRADA");
      expect(e.getStatus()).toBe(404);
      expect(m.chatwoot.getConversation).not.toHaveBeenCalled();
      semEnvio(m);
    });

    it("RASCUNHO sem PDF: 409 PDF_INDISPONIVEL 'Gere o PDF antes de enviar.'", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta({ status: "RASCUNHO", pdfObjectName: null }));
      const e = await falha(service.enviar(ID, CONVERSA));
      expect(e.codigo).toBe("PDF_INDISPONIVEL");
      expect(e.getStatus()).toBe(409);
      expect((e.getResponse() as any).mensagem).toBe("Gere o PDF antes de enviar.");
      expect(m.chatwoot.getConversation).not.toHaveBeenCalled();
      semEnvio(m);
    });

    it.each(["RASCUNHO", "CANCELADA"])("%s com PDF armazenado: 409 ENVIO_NAO_PERMITIDO", async (status) => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta({ status }));
      const e = await falha(service.enviar(ID, CONVERSA));
      expect(e.codigo).toBe("ENVIO_NAO_PERMITIDO");
      expect(e.getStatus()).toBe(409);
      expect(m.chatwoot.getConversation).not.toHaveBeenCalled();
      semEnvio(m);
    });

    it("existeOficial falso: 409 PDF_INDISPONIVEL e baixarOficial nao e chamado (sem regerar)", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta());
      m.pdf.existeOficial.mockResolvedValue(false);
      const e = await falha(service.enviar(ID, CONVERSA));
      expect(e.codigo).toBe("PDF_INDISPONIVEL");
      expect(e.getStatus()).toBe(409);
      expect(m.pdf.baixarOficial).not.toHaveBeenCalled();
      expect(m.chatwoot.getConversation).not.toHaveBeenCalled();
      semEnvio(m);
    });
  });

  describe("verificacao da conversa (D-25a)", () => {
    it("getConversation devolve null: 503 CHATWOOT_INDISPONIVEL", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta());
      m.chatwoot.getConversation.mockResolvedValue(null);
      const e = await falha(service.enviar(ID, CONVERSA));
      expect(e.codigo).toBe("CHATWOOT_INDISPONIVEL");
      expect(e.getStatus()).toBe(503);
      semEnvio(m);
    });

    it("getConversation rejeita com HTTP 404: 404 CONVERSA_NAO_ENCONTRADA", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta());
      m.chatwoot.getConversation.mockRejectedValue({ response: { status: 404 } });
      const e = await falha(service.enviar(ID, CONVERSA));
      expect(e.codigo).toBe("CONVERSA_NAO_ENCONTRADA");
      expect(e.getStatus()).toBe(404);
      semEnvio(m);
    });

    it("getConversation rejeita por timeout: 502 CHATWOOT_FALHA", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta());
      m.chatwoot.getConversation.mockRejectedValue(Object.assign(new Error("timeout of 10000ms exceeded"), { code: "ECONNABORTED" }));
      const e = await falha(service.enviar(ID, CONVERSA));
      expect(e.codigo).toBe("CHATWOOT_FALHA");
      expect(e.getStatus()).toBe(502);
      semEnvio(m);
    });
  });

  describe("envio (D-25c)", () => {
    it("sendAttachment com { enabled: false }: 503 CHATWOOT_INDISPONIVEL e nada gravado", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta());
      m.chatwoot.sendAttachment.mockResolvedValue({ enabled: false, message: "Configuração do Chatwoot ausente." });
      const e = await falha(service.enviar(ID, CONVERSA));
      expect(e.codigo).toBe("CHATWOOT_INDISPONIVEL");
      expect(e.getStatus()).toBe(503);
      expect(m.prisma.proposta.update).not.toHaveBeenCalled();
    });

    it("sendAttachment rejeita: 502 CHATWOOT_FALHA sem expor o detalhe e nada gravado", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta());
      m.chatwoot.sendAttachment.mockRejectedValue(new Error("segredo-interno-do-upstream"));
      const e = await falha(service.enviar(ID, CONVERSA));
      expect(e.codigo).toBe("CHATWOOT_FALHA");
      expect(e.getStatus()).toBe(502);
      expect(JSON.stringify(e.getResponse())).not.toContain("segredo-interno");
      expect(m.prisma.proposta.update).not.toHaveBeenCalled();
    });

    it("update falha depois do envio: ainda responde sucesso e registra aviso (D-26)", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta());
      m.prisma.proposta.update.mockRejectedValue(new Error("db fora"));
      const r = await service.enviar(ID, CONVERSA);
      expect(r.enviada).toBe(true);
      expect(warnSpy).toHaveBeenCalled();
      const aviso = String(warnSpy.mock.calls[0][0]);
      expect(aviso).toContain(ID);
      expect(aviso).toContain(String(CONVERSA));
    });
  });

  describe("vinculo da conversa com o cliente (CR-01)", () => {
    it("casa pelo telefone: +55, mascara e 9o digito nao atrapalham", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta({ contatoTelefone: "13 9999-90001" }));
      m.chatwoot.getConversation.mockResolvedValue(conversaDo("+55 13 99999-0001"));
      const r = await service.enviar(ID, CONVERSA);
      expect(r.enviada).toBe(true);
      expect(m.chatwoot.sendAttachment).toHaveBeenCalledTimes(1);
    });

    it("casa pelo telefone do snapshot do Athos", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(
        proposta({ contatoTelefone: null, clienteSnapshot: { razaoSocial: "X", telefone: "(13) 3333-4444 / (13) 99999-0001" } }),
      );
      const r = await service.enviar(ID, CONVERSA);
      expect(r.enviada).toBe(true);
    });

    it("casa pelo e-mail (sem caixa e sem espacos), inclusive quando o telefone da conversa e outro", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(
        proposta({ contatoTelefone: null, contatoEmail: "Compras@Orgao.gov.br" }),
      );
      m.chatwoot.getConversation.mockResolvedValue(conversaDo("+5511988887777", { email: "  compras@orgao.GOV.br " }));
      const r = await service.enviar(ID, CONVERSA);
      expect(r.enviada).toBe(true);
      expect(m.chatwoot.sendAttachment).toHaveBeenCalledTimes(1);
    });

    it("casa pelo e-mail do clienteOverride e pelo identifier do WhatsApp", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(
        proposta({ contatoTelefone: null, clienteOverride: { email: "x@y.com", telefone: "13999990001" } }),
      );
      m.chatwoot.getConversation.mockResolvedValue(conversaDo(null, { identifier: "5513999990001@s.whatsapp.net" }));
      const r = await service.enviar(ID, CONVERSA);
      expect(r.enviada).toBe(true);
    });

    it("conversa de outro cliente: 409 CONVERSA_DE_OUTRO_CLIENTE sem envio", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta());
      m.chatwoot.getConversation.mockResolvedValue(conversaDo("+5511977776666", { email: "outro@cliente.com" }));
      const e = await falha(service.enviar(ID, CONVERSA));
      expect(e.codigo).toBe("CONVERSA_DE_OUTRO_CLIENTE");
      expect(e.getStatus()).toBe(409);
      expect((e.getResponse() as any).mensagem).toBe("Esta conversa do Chatwoot não é do cliente desta proposta.");
      expect(m.pdf.baixarOficial).not.toHaveBeenCalled();
      semEnvio(m);
    });

    it("conversa sem telefone nem e-mail do remetente: recusa (fecha por padrao)", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta());
      m.chatwoot.getConversation.mockResolvedValue({ status: "open" });
      const e = await falha(service.enviar(ID, CONVERSA));
      expect(e.codigo).toBe("CONVERSA_DE_OUTRO_CLIENTE");
      semEnvio(m);
    });

    it("proposta sem telefone nem e-mail: 409 CLIENTE_SEM_CONTATO sem envio", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta({ contatoTelefone: null, contatoEmail: null }));
      const e = await falha(service.enviar(ID, CONVERSA));
      expect(e.codigo).toBe("CLIENTE_SEM_CONTATO");
      expect(e.getStatus()).toBe(409);
      expect((e.getResponse() as any).mensagem).toBe("Informe o telefone ou o e-mail do cliente na proposta para enviar pelo Chatwoot.");
      semEnvio(m);
    });

    it("conversa inexistente continua 404, antes do vinculo", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta({ contatoTelefone: null }));
      m.chatwoot.getConversation.mockRejectedValue({ response: { status: 404 } });
      const e = await falha(service.enviar(ID, CONVERSA));
      expect(e.codigo).toBe("CONVERSA_NAO_ENCONTRADA");
    });

    it("o log da recusa nao carrega telefone nem e-mail", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta({ contatoEmail: "privado@cliente.com" }));
      m.chatwoot.getConversation.mockResolvedValue(conversaDo("+5511977776666", { email: "outro@cliente.com" }));
      await falha(service.enviar(ID, CONVERSA));
      const linhas = warnSpy.mock.calls.map((c) => c.map(String).join(" ")).join("\n");
      expect(linhas).not.toContain("99999-0001");
      expect(linhas).not.toContain("977776666");
      expect(linhas).not.toContain("@cliente.com");
    });
  });

  describe("limite de envios (D-25b, WR-01)", () => {
    beforeEach(() => {
      jest.useFakeTimers().setSystemTime(new Date("2026-06-01T12:00:00Z"));
    });

    it("a 4a chamada da mesma proposta em 60 s: 429 ENVIO_LIMITE sem getConversation nem envio; outra proposta passa", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta());
      for (let i = 0; i < 3; i += 1) await service.enviar(ID, CONVERSA);
      m.chatwoot.getConversation.mockClear();
      m.chatwoot.sendAttachment.mockClear();

      const e = await falha(service.enviar(ID, CONVERSA));
      expect(e.codigo).toBe("ENVIO_LIMITE");
      expect(e.getStatus()).toBe(429);
      expect(m.chatwoot.getConversation).not.toHaveBeenCalled();
      expect(m.chatwoot.sendAttachment).not.toHaveBeenCalled();

      const outro = "22222222-2222-4222-8222-222222222222";
      m.prisma.proposta.findUnique.mockResolvedValue(proposta({ id: outro }));
      await service.enviar(outro, CONVERSA);
      expect(m.chatwoot.sendAttachment).toHaveBeenCalledTimes(1);
    });

    it("a 61a chamada global em 60 s e recusada (limite global alto: 60)", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockImplementation(async ({ where }: any) => proposta({ id: where.id }));
      const ids = Array.from({ length: 21 }, (_, i) => `00000000-0000-4000-8000-0000000000${String(i).padStart(2, "0")}`);
      let feitas = 0;
      for (const id of ids) {
        for (let j = 0; j < 3 && feitas < 60; j += 1) {
          await service.enviar(id, CONVERSA);
          feitas += 1;
        }
      }
      expect(feitas).toBe(60);
      const e = await falha(service.enviar(ids[20], CONVERSA));
      expect(e.codigo).toBe("ENVIO_LIMITE");
      expect(e.getStatus()).toBe(429);
    });

    it("UUIDs inexistentes contam no limite global mas nao consomem o limite de nenhuma proposta", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockImplementation(async ({ where }: any) => (where.id === ID ? proposta() : null));
      for (let i = 0; i < 59; i += 1) {
        const e = await falha(service.enviar(`aaaaaaaa-aaaa-4aaa-8aaa-${String(i).padStart(12, "0")}`, CONVERSA));
        expect(e.codigo).toBe("PROPOSTA_NAO_ENCONTRADA");
      }
      // a 60a tentativa global ainda cabe e uma proposta valida nao perdeu nenhuma das suas 3
      const r = await service.enviar(ID, CONVERSA);
      expect(r.enviada).toBe(true);
      // a 61a tentativa global e recusada, mesmo sendo de uma proposta valida
      const e = await falha(service.enviar(ID, CONVERSA));
      expect(e.codigo).toBe("ENVIO_LIMITE");
    });

    it("depois de 60 s a janela libera", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta());
      for (let i = 0; i < 3; i += 1) await service.enviar(ID, CONVERSA);
      await falha(service.enviar(ID, CONVERSA));
      jest.setSystemTime(new Date("2026-06-01T12:01:01Z"));
      const r = await service.enviar(ID, CONVERSA);
      expect(r.enviada).toBe(true);
    });

    it("tentativas recusadas pelas travas de status e PDF tambem contam no limite da proposta", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta({ status: "CANCELADA" }));
      for (let i = 0; i < 3; i += 1) {
        const e = await falha(service.enviar(ID, CONVERSA));
        expect(e.codigo).toBe("ENVIO_NAO_PERMITIDO");
      }
      const e = await falha(service.enviar(ID, CONVERSA));
      expect(e.codigo).toBe("ENVIO_LIMITE");
    });
  });

  describe("logs (D-25d)", () => {
    it("nenhum log contem os bytes do PDF e o log do resultado leva so ids", async () => {
      const { service, m } = criar();
      m.prisma.proposta.findUnique.mockResolvedValue(proposta());
      m.prisma.proposta.update.mockRejectedValue(new Error("db fora"));
      await service.enviar(ID, CONVERSA);
      m.chatwoot.sendAttachment.mockRejectedValue(new Error("falha"));
      await falha(service.enviar(ID, CONVERSA)).catch(() => undefined);

      const todas = [...logSpy.mock.calls, ...warnSpy.mock.calls, ...errorSpy.mock.calls].map((c) => c.map(String).join(" "));
      expect(todas.length).toBeGreaterThan(0);
      for (const linha of todas) {
        expect(linha).not.toContain("%PDF");
        expect(linha).not.toContain("conteudo-sigiloso");
        expect(linha).not.toContain("Proposta-P-0012.pdf");
        expect(linha).not.toContain("Segue a proposta");
      }
      expect(todas.some((l) => l.includes(ID) && l.includes(String(CONVERSA)))).toBe(true);
    });
  });
});

describe("montarDetalhe expoe a trilha do envio (D-26)", () => {
  const base = {
    id: ID, status: "ENVIADA", totalValor: "10.00", itens: [], validadeDias: 1, prazoEntregaDias: 15,
    criadoEm: new Date(), atualizadoEm: new Date(),
  } as any;

  it("campos nulos antes do primeiro envio", () => {
    const d = montarDetalhe(base);
    expect(d.chatwootConversationId).toBeNull();
    expect(d.enviadaChatwootEm).toBeNull();
  });

  it("devolve conversa e data depois do envio", () => {
    const quando = new Date("2026-11-29T12:00:00Z");
    const d = montarDetalhe({ ...base, chatwootConversationId: CONVERSA, enviadaChatwootEm: quando });
    expect(d.chatwootConversationId).toBe(CONVERSA);
    expect(d.enviadaChatwootEm).toBe(quando);
  });
});
