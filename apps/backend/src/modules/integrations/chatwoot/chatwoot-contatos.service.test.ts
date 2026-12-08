/**
 * Fase 61 (plano 61-03): ChatwootContatosService.garantirConversa. axios sempre falso; nenhuma chamada real.
 */
jest.mock("axios", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));

import { Logger } from "@nestjs/common";
import axios from "axios";

import { ChatwootContatosService, ChatwootSaidaError } from "./chatwoot-contatos.service";

const axiosGet = (axios as unknown as { get: jest.Mock }).get;
const axiosPost = (axios as unknown as { post: jest.Mock }).post;

const CONFIG = {
  CHATWOOT_BASE_URL: "https://chat.exemplo.test/",
  CHATWOOT_ACCOUNT_ID: "7",
  CHATWOOT_API_TOKEN: "token-secreto-xyz",
};
const BASE = "https://chat.exemplo.test/api/v1/accounts/7";
const INBOX = 33;
const TEL_ENTRADA = "(12) 99876-5432";
const TEL = "5512998765432";
const NOME = "Papelaria Fornecedora Ltda";

const criar = (valores: Record<string, string | undefined> = CONFIG) =>
  new ChatwootContatosService({ get: (k: string) => valores[k] } as any);

const input = { inboxId: INBOX, nome: NOME, telefone: TEL_ENTRADA };

const respostaBusca = (payload: unknown[]) => ({ data: { payload } });

function chamadasPost(sufixo: string) {
  return axiosPost.mock.calls.filter((c) => String(c[0]).endsWith(sufixo));
}

describe("ChatwootContatosService.garantirConversa (Fase 61, D-16)", () => {
  let warn: jest.SpyInstance;
  let logTudo: jest.SpyInstance[];

  beforeEach(() => {
    axiosGet.mockReset();
    axiosPost.mockReset();
    warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    logTudo = [
      warn,
      jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined),
      jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined),
      jest.spyOn(Logger.prototype, "debug").mockImplementation(() => undefined),
    ];
  });

  afterEach(() => jest.restoreAllMocks());

  it("telefone invalido falha com TELEFONE_INVALIDO antes de qualquer HTTP", async () => {
    await expect(criar().garantirConversa({ ...input, telefone: "123" })).rejects.toMatchObject({
      codigo: "TELEFONE_INVALIDO",
    });
    expect(axiosGet).not.toHaveBeenCalled();
    expect(axiosPost).not.toHaveBeenCalled();
  });

  it.each(["CHATWOOT_BASE_URL", "CHATWOOT_ACCOUNT_ID", "CHATWOOT_API_TOKEN"])(
    "sem %s falha com CHATWOOT_NAO_CONFIGURADO antes de qualquer HTTP",
    async (faltante) => {
      await expect(criar({ ...CONFIG, [faltante]: undefined }).garantirConversa(input)).rejects.toMatchObject({
        codigo: "CHATWOOT_NAO_CONFIGURADO",
      });
      expect(axiosGet).not.toHaveBeenCalled();
      expect(axiosPost).not.toHaveBeenCalled();
    },
  );

  it("busca por digitos e ignora contato com numero parcial ou diferente", async () => {
    axiosGet.mockResolvedValueOnce(
      respostaBusca([
        { id: 1, phone_number: "+551299876543" },
        { id: 2, phone_number: "+5512998765439" },
        { id: 3, phone_number: null },
      ]),
    );
    axiosPost.mockResolvedValueOnce({
      data: { payload: { contact: { id: 50 }, contact_inbox: { source_id: "src-novo" } } },
    });
    axiosGet.mockResolvedValueOnce(respostaBusca([]));
    axiosPost.mockResolvedValueOnce({ data: { id: 900 } });

    const r = await criar().garantirConversa(input);

    expect(axiosGet.mock.calls[0][0]).toBe(`${BASE}/contacts/search`);
    expect(axiosGet.mock.calls[0][1].params).toEqual({ q: TEL });
    expect(axiosGet.mock.calls[0][1].headers).toEqual({ api_access_token: "token-secreto-xyz" });
    expect(axiosGet.mock.calls[0][1].timeout).toBe(10000);
    expect(r.contactId).toBe(50);
  });

  it("sem contato: cria com inbox_id, nome e +telefone, usa o source_id da resposta e cria a conversa", async () => {
    axiosGet.mockResolvedValueOnce(respostaBusca([]));
    axiosPost.mockResolvedValueOnce({
      data: { payload: { contact: { id: 50 }, contact_inbox: { source_id: "src-novo" } } },
    });
    axiosGet.mockResolvedValueOnce(respostaBusca([]));
    axiosPost.mockResolvedValueOnce({ data: { id: 900 } });

    const r = await criar().garantirConversa(input);

    expect(r).toEqual({ conversationId: 900, contactId: 50, criouContato: true, criouConversa: true });
    expect(axiosPost.mock.calls[0][0]).toBe(`${BASE}/contacts`);
    expect(axiosPost.mock.calls[0][1]).toEqual({ inbox_id: INBOX, name: NOME, phone_number: `+${TEL}` });
    expect(axiosPost.mock.calls[1][0]).toBe(`${BASE}/conversations`);
    expect(axiosPost.mock.calls[1][1]).toEqual({ source_id: "src-novo", inbox_id: INBOX, contact_id: 50 });
  });

  it("limita o nome a 100 caracteres e apara espacos", async () => {
    axiosGet.mockResolvedValueOnce(respostaBusca([]));
    axiosPost.mockResolvedValueOnce({
      data: { payload: { contact: { id: 50 }, contact_inbox: { source_id: "s" } } },
    });
    axiosGet.mockResolvedValueOnce(respostaBusca([]));
    axiosPost.mockResolvedValueOnce({ data: { id: 1 } });

    await criar().garantirConversa({ ...input, nome: `  ${"A".repeat(150)}  ` });

    expect(axiosPost.mock.calls[0][1].name).toBe("A".repeat(100));
  });

  it("422 de telefone duplicado dispara uma unica nova busca em vez de falhar", async () => {
    axiosGet.mockResolvedValueOnce(respostaBusca([]));
    axiosPost.mockRejectedValueOnce({ response: { status: 422 } });
    axiosGet.mockResolvedValueOnce(
      respostaBusca([
        { id: 60, phone_number: `+${TEL}`, contact_inboxes: [{ source_id: "src-60", inbox: { id: INBOX } }] },
      ]),
    );
    axiosGet.mockResolvedValueOnce(respostaBusca([]));
    axiosPost.mockResolvedValueOnce({ data: { id: 901 } });

    const r = await criar().garantirConversa(input);

    expect(r).toEqual({ conversationId: 901, contactId: 60, criouContato: false, criouConversa: true });
    expect(axiosPost.mock.calls[1][1].source_id).toBe("src-60");
  });

  it("422 seguido de nova busca vazia falha com CONTATO_FALHA", async () => {
    axiosGet.mockResolvedValueOnce(respostaBusca([]));
    axiosPost.mockRejectedValueOnce({ response: { status: 422 } });
    axiosGet.mockResolvedValueOnce(respostaBusca([]));

    await expect(criar().garantirConversa(input)).rejects.toMatchObject({ codigo: "CONTATO_FALHA" });
  });

  it("contato sem vinculo com a caixa: POST contact_inboxes e usa o source_id devolvido", async () => {
    axiosGet.mockResolvedValueOnce(
      respostaBusca([
        { id: 70, phone_number: `+${TEL}`, contact_inboxes: [{ source_id: "outra", inbox: { id: 1 } }] },
      ]),
    );
    axiosPost.mockResolvedValueOnce({ data: { source_id: "src-vinculo" } });
    axiosGet.mockResolvedValueOnce(respostaBusca([]));
    axiosPost.mockResolvedValueOnce({ data: { id: 902 } });

    const r = await criar().garantirConversa(input);

    expect(axiosPost.mock.calls[0][0]).toBe(`${BASE}/contacts/70/contact_inboxes`);
    expect(axiosPost.mock.calls[0][1]).toEqual({ inbox_id: INBOX });
    expect(axiosPost.mock.calls[1][1].source_id).toBe("src-vinculo");
    expect(r.criouContato).toBe(false);
  });

  it("contato ja vinculado a caixa: reutiliza o source_id sem POST de vinculo", async () => {
    axiosGet.mockResolvedValueOnce(
      respostaBusca([
        { id: 71, phone_number: `+${TEL}`, contact_inboxes: [{ source_id: "src-71", inbox: { id: INBOX } }] },
      ]),
    );
    axiosGet.mockResolvedValueOnce(respostaBusca([]));
    axiosPost.mockResolvedValueOnce({ data: { id: 903 } });

    await criar().garantirConversa(input);

    expect(chamadasPost("/contact_inboxes")).toHaveLength(0);
    expect(chamadasPost("/contacts")).toHaveLength(0);
    expect(axiosPost.mock.calls[0][1].source_id).toBe("src-71");
  });

  it("reutiliza a conversa mais recente da caixa em open, pending ou snoozed", async () => {
    axiosGet.mockResolvedValueOnce(
      respostaBusca([
        { id: 72, phone_number: `+${TEL}`, contact_inboxes: [{ source_id: "s", inbox: { id: INBOX } }] },
      ]),
    );
    axiosGet.mockResolvedValueOnce(
      respostaBusca([
        { id: 10, inbox_id: INBOX, status: "open", created_at: 100 },
        { id: 11, inbox_id: INBOX, status: "snoozed", created_at: 300 },
        { id: 12, inbox_id: 99, status: "open", created_at: 500 },
        { id: 13, inbox_id: INBOX, status: "resolved", created_at: 400 },
      ]),
    );

    const r = await criar().garantirConversa(input);

    expect(r).toEqual({ conversationId: 11, contactId: 72, criouContato: false, criouConversa: false });
    expect(axiosPost).not.toHaveBeenCalled();
    expect(axiosGet.mock.calls[1][0]).toBe(`${BASE}/contacts/72/conversations`);
  });

  it("conversa resolvida nao e reutilizada: cria uma nova", async () => {
    axiosGet.mockResolvedValueOnce(
      respostaBusca([
        { id: 73, phone_number: `+${TEL}`, contact_inboxes: [{ source_id: "s73", inbox: { id: INBOX } }] },
      ]),
    );
    axiosGet.mockResolvedValueOnce(respostaBusca([{ id: 20, inbox_id: INBOX, status: "resolved", created_at: 1 }]));
    axiosPost.mockResolvedValueOnce({ data: { id: 904 } });

    const r = await criar().garantirConversa(input);

    expect(r).toMatchObject({ conversationId: 904, criouConversa: true });
    expect(axiosPost.mock.calls[0][1]).toEqual({ source_id: "s73", inbox_id: INBOX, contact_id: 73 });
  });

  it("falha HTTP na busca vira CONTATO_FALHA", async () => {
    axiosGet.mockRejectedValueOnce({ response: { status: 500 } });
    await expect(criar().garantirConversa(input)).rejects.toMatchObject({ codigo: "CONTATO_FALHA" });
  });

  it("falha HTTP (nao 422) na criacao do contato vira CONTATO_FALHA", async () => {
    axiosGet.mockResolvedValueOnce(respostaBusca([]));
    axiosPost.mockRejectedValueOnce({ response: { status: 500 } });
    await expect(criar().garantirConversa(input)).rejects.toMatchObject({ codigo: "CONTATO_FALHA" });
  });

  it("falha ao listar conversas vira CONVERSA_FALHA", async () => {
    axiosGet.mockResolvedValueOnce(
      respostaBusca([
        { id: 74, phone_number: `+${TEL}`, contact_inboxes: [{ source_id: "s", inbox: { id: INBOX } }] },
      ]),
    );
    axiosGet.mockRejectedValueOnce({ response: { status: 502 } });
    await expect(criar().garantirConversa(input)).rejects.toMatchObject({ codigo: "CONVERSA_FALHA" });
  });

  it("falha ao criar a conversa vira CONVERSA_FALHA", async () => {
    axiosGet.mockResolvedValueOnce(
      respostaBusca([
        { id: 75, phone_number: `+${TEL}`, contact_inboxes: [{ source_id: "s", inbox: { id: INBOX } }] },
      ]),
    );
    axiosGet.mockResolvedValueOnce(respostaBusca([]));
    axiosPost.mockRejectedValueOnce({ response: { status: 500 } });
    const erro = await criar().garantirConversa(input).catch((e) => e);
    expect(erro).toBeInstanceOf(ChatwootSaidaError);
    expect(erro.codigo).toBe("CONVERSA_FALHA");
  });

  it("nenhum log nem mensagem de erro contem telefone, nome ou token", async () => {
    // erro "rico" como o do axios: message e config carregam url, telefone e token
    const erroAxios = Object.assign(new Error(`falhou q=${TEL} ${NOME} token-secreto-xyz`), {
      response: { status: 500 },
      config: { url: `${BASE}/contacts/search?q=${TEL}`, headers: { api_access_token: "token-secreto-xyz" } },
    });
    axiosGet.mockRejectedValueOnce(erroAxios);

    const erro = await criar().garantirConversa(input).catch((e) => e);

    const tudo = [
      String(erro.message),
      ...logTudo.flatMap((spy) => spy.mock.calls.map((c) => c.map(String).join(" "))),
    ].join("\n");
    expect(logTudo.some((s) => s.mock.calls.length > 0)).toBe(true);
    expect(tudo).not.toContain(TEL);
    expect(tudo).not.toContain("99876");
    expect(tudo).not.toContain("Fornecedora");
    expect(tudo).not.toContain("token-secreto-xyz");
  });
});
