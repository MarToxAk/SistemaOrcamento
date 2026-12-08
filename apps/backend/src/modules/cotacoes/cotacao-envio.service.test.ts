/**
 * CotacaoEnvioService (plano 61-13): lado de leitura (estado dos canais e auditoria). Prisma em memoria e todo
 * colaborador externo e um jest.fn(): nenhum Chatwoot, SMTP ou bucket de verdade e acionado.
 */
import { Logger } from "@nestjs/common";

import { ChatwootSaidaError } from "../integrations/chatwoot/chatwoot-contatos.service";
import { criarPrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import { CotacaoEnvioService } from "./cotacao-envio.service";
import { CotacaoError } from "./cotacoes.errors";

const T0 = new Date("2026-12-08T15:00:00.000Z");

const ENV_COMPLETO: Record<string, string | undefined> = {
  COTACAO_CHATWOOT_INBOX_ID: "9",
  CHATWOOT_BASE_URL: "https://chatwoot.exemplo.test",
  CHATWOOT_ACCOUNT_ID: "1",
  CHATWOOT_API_TOKEN: "TOKEN-CHATWOOT-SECRETO",
  CHATWOOT_AUTOMATION_INBOX_IDS: "1,21",
  COTACAO_SMTP_HOST: "smtp.exemplo.test",
  COTACAO_SMTP_PORT: "587",
  COTACAO_SMTP_USER: "comercial@exemplo.test",
  COTACAO_SMTP_PASS: "SENHA-SMTP-SECRETA",
  COTACAO_SMTP_FROM: "comercial@exemplo.test",
  COTACAO_LINK_VALIDADE_DIAS: "10",
  EMPRESA_NOME: "Papelaria Exemplo Ltda",
};

function montar(env: Record<string, string | undefined> = ENV_COMPLETO) {
  const prisma = criarPrismaCotacaoFake();
  const config = { get: (k: string) => env[k] };
  const colab = {
    contatos: { garantirConversa: jest.fn() },
    chatwoot: { sendOutgoingMessage: jest.fn(), sendAttachment: jest.fn() },
    email: { enviar: jest.fn(), canal: jest.fn() },
    links: { garantirLink: jest.fn() },
    importacao: { gerarModeloXlsx: jest.fn() },
    pedidos: { obterParaEnvio: jest.fn() },
    pedidoPdf: { obterPdf: jest.fn() },
  };
  const service = new CotacaoEnvioService(
    prisma as any,
    config as any,
    colab.contatos as any,
    colab.chatwoot as any,
    colab.email as any,
    colab.links as any,
    colab.importacao as any,
    colab.pedidos as any,
    colab.pedidoPdf as any,
  );
  const esperas: number[] = [];
  service.dormir = async (ms) => {
    esperas.push(ms);
  };
  let agora = T0.getTime();
  service.agora = () => agora;
  return {
    prisma,
    service,
    colab,
    esperas,
    avancar: (ms: number) => {
      agora += ms;
    },
  };
}

async function semear(prisma: ReturnType<typeof criarPrismaCotacaoFake>, status = "ABERTA") {
  const cot = await prisma.cotacao.create({
    data: { numeroCotacao: 7, status, contadorItem: 2, contadorFornecedor: 2 },
  });
  const itens = [
    { codigo: "I01", nome: "Papel sulfite A4 500fls", unidade: "RESMA", quantidade: "10.000" },
    { codigo: "I02", nome: "Caneta esferografica azul", unidade: "UN", quantidade: "2.500" },
  ];
  for (const [i, it] of itens.entries()) {
    await prisma.cotacaoItem.create({ data: { cotacaoId: cot.id, sequencia: i + 1, ...it } });
  }
  const f1 = await prisma.cotacaoFornecedor.create({
    data: { cotacaoId: cot.id, codigo: "F01", nome: "Alfa Papeis", whatsapp: "(12) 99876-5432", email: "vendas@alfa.test" },
  });
  const f2 = await prisma.cotacaoFornecedor.create({
    data: { cotacaoId: cot.id, codigo: "F02", nome: "Beta Distribuidora", whatsapp: null, email: "" },
  });
  return { cotacaoId: cot.id as string, f1: f1.id as string, f2: f2.id as string };
}

describe("CotacaoEnvioService: leitura (plano 61-13)", () => {
  describe("canais", () => {
    it("matriz do ambiente: tudo configurado, so WhatsApp, so e-mail, nada", async () => {
      const casos: Array<[Record<string, string | undefined>, boolean, boolean]> = [
        [ENV_COMPLETO, true, true],
        [{ ...ENV_COMPLETO, COTACAO_SMTP_HOST: undefined }, true, false],
        [{ ...ENV_COMPLETO, COTACAO_CHATWOOT_INBOX_ID: undefined }, false, true],
        [{}, false, false],
      ];
      for (const [env, wa, em] of casos) {
        const { prisma, service } = montar(env);
        const { cotacaoId } = await semear(prisma);
        const r = await service.canais(cotacaoId);
        expect(r.chatwoot.ativo).toBe(wa);
        expect(r.email.ativo).toBe(em);
        if (!wa) expect((r.chatwoot as { motivo: string }).motivo).toContain("COTACAO_CHATWOOT_INBOX_ID");
        if (!em) expect((r.email as { motivo: string }).motivo).toContain("COTACAO_SMTP");
      }
    });

    it("caixa dedicada dentro da lista de automacao desliga o WhatsApp com o motivo", async () => {
      const { prisma, service } = montar({ ...ENV_COMPLETO, COTACAO_CHATWOOT_INBOX_ID: "21" });
      const { cotacaoId } = await semear(prisma);
      const r = await service.canais(cotacaoId);
      expect(r.chatwoot).toMatchObject({ ativo: false });
      expect((r.chatwoot as { motivo: string }).motivo).toContain("CHATWOOT_AUTOMATION_INBOX_IDS");
    });

    it("validade do link: valor configurado, padrao e limite", async () => {
      const a = montar();
      const ca = await semear(a.prisma);
      expect((await a.service.canais(ca.cotacaoId)).linkValidadeDias).toBe(10);
      const b = montar({ ...ENV_COMPLETO, COTACAO_LINK_VALIDADE_DIAS: undefined });
      const cb = await semear(b.prisma);
      expect((await b.service.canais(cb.cotacaoId)).linkValidadeDias).toBe(7);
      const c = montar({ ...ENV_COMPLETO, COTACAO_LINK_VALIDADE_DIAS: "99" });
      const cc = await semear(c.prisma);
      expect((await c.service.canais(cc.cotacaoId)).linkValidadeDias).toBe(7);
    });

    it("por fornecedor: booleanos de contato, link ativo e datas do ultimo envio bem-sucedido", async () => {
      const { prisma, service } = montar();
      const { cotacaoId, f1, f2 } = await semear(prisma);
      await prisma.cotacaoFornecedor.update({
        where: { id: f1 },
        data: { linkToken: "a".repeat(43), linkExpiraEm: new Date(T0.getTime() + 86_400_000) },
      });
      await prisma.cotacaoFornecedor.update({
        where: { id: f2 },
        data: { linkToken: "b".repeat(43), linkExpiraEm: new Date(T0.getTime() + 86_400_000), linkRevogadoEm: T0 },
      });
      const base = { cotacaoId, cotacaoFornecedorId: f1, tipo: "cotacao" };
      const antiga = new Date("2026-12-07T10:00:00.000Z");
      const nova = new Date("2026-12-08T09:00:00.000Z");
      await prisma.cotacaoEnvio.create({ data: { ...base, canal: "chatwoot", status: "enviado", criadoEm: antiga } });
      await prisma.cotacaoEnvio.create({ data: { ...base, canal: "chatwoot", status: "enviado", criadoEm: nova } });
      await prisma.cotacaoEnvio.create({
        data: { ...base, canal: "email", status: "erro", erroCodigo: "ENVIO_FALHOU", criadoEm: nova },
      });
      await prisma.cotacaoEnvio.create({
        data: { ...base, canal: "email", status: "enviado", tipo: "pedido", criadoEm: nova },
      });

      const r = await service.canais(cotacaoId);
      expect(r.fornecedores).toEqual([
        {
          id: f1,
          codigo: "F01",
          whatsappValido: true,
          emailValido: true,
          linkAtivo: true,
          enviadoChatwootEm: nova,
          enviadoEmailEm: null,
        },
        {
          id: f2,
          codigo: "F02",
          whatsappValido: false,
          emailValido: false,
          linkAtivo: false,
          enviadoChatwootEm: null,
          enviadoEmailEm: null,
        },
      ]);
    });

    it("o payload nao contem telefone, e-mail, token, link, senha nem host", async () => {
      const { prisma, service } = montar();
      const { cotacaoId, f1 } = await semear(prisma);
      await prisma.cotacaoFornecedor.update({
        where: { id: f1 },
        data: { linkToken: "TokenSecretoDoLink".padEnd(43, "x"), linkExpiraEm: new Date(T0.getTime() + 86_400_000) },
      });
      const texto = JSON.stringify(await service.canais(cotacaoId));
      for (const proibido of [
        "99876",
        "5432",
        "vendas@alfa.test",
        "TokenSecretoDoLink",
        "TOKEN-CHATWOOT-SECRETO",
        "SENHA-SMTP-SECRETA",
        "smtp.exemplo.test",
        "chatwoot.exemplo.test",
        "comercial@exemplo.test",
        "/cotacao/",
      ]) {
        expect(texto).not.toContain(proibido);
      }
    });

    it("cotacao inexistente e 404", async () => {
      const { service } = montar();
      await expect(service.canais("00000000-0000-4000-8000-000000000000")).rejects.toMatchObject({
        codigo: "COTACAO_NAO_ENCONTRADA",
        status: 404,
      });
    });
  });

  describe("listarEnvios", () => {
    it("mais novo primeiro, com codigo do fornecedor e numero do pedido, sem contato", async () => {
      const { prisma, service } = montar();
      const { cotacaoId, f1 } = await semear(prisma);
      const pedido = await prisma.pedidoCompra.create({
        data: { cotacaoId, cotacaoFornecedorId: f1, numeroPedido: 3, total: "10.00", itens: [], snapshot: {} },
      });
      await prisma.cotacaoEnvio.create({
        data: {
          cotacaoId,
          cotacaoFornecedorId: f1,
          tipo: "cotacao",
          canal: "chatwoot",
          status: "enviado",
          chatwootConversationId: 4444,
          criadoEm: new Date("2026-12-08T10:00:00.000Z"),
        },
      });
      await prisma.cotacaoEnvio.create({
        data: {
          cotacaoId,
          cotacaoFornecedorId: f1,
          pedidoCompraId: pedido.id,
          tipo: "pedido",
          canal: "email",
          status: "erro",
          erroCodigo: "ENVIO_FALHOU",
          criadoEm: new Date("2026-12-08T12:00:00.000Z"),
        },
      });
      const r = await service.listarEnvios(cotacaoId);
      expect(r).toEqual([
        {
          id: expect.any(String),
          tipo: "pedido",
          canal: "email",
          status: "erro",
          erroCodigo: "ENVIO_FALHOU",
          fornecedorCodigo: "F01",
          pedidoNumero: "PC-0003",
          criadoEm: new Date("2026-12-08T12:00:00.000Z"),
        },
        {
          id: expect.any(String),
          tipo: "cotacao",
          canal: "chatwoot",
          status: "enviado",
          erroCodigo: null,
          fornecedorCodigo: "F01",
          pedidoNumero: null,
          criadoEm: new Date("2026-12-08T10:00:00.000Z"),
        },
      ]);
      const texto = JSON.stringify(r);
      expect(texto).not.toContain("99876");
      expect(texto).not.toContain("alfa.test");
      expect(texto).not.toContain("4444");
    });

    it("devolve no maximo 200 linhas, as mais novas", async () => {
      const { prisma, service } = montar();
      const { cotacaoId, f1 } = await semear(prisma);
      for (let i = 0; i < 205; i += 1) {
        await prisma.cotacaoEnvio.create({
          data: {
            cotacaoId,
            cotacaoFornecedorId: f1,
            tipo: "cotacao",
            canal: "email",
            status: "enviado",
            criadoEm: new Date(T0.getTime() + i * 1000),
          },
        });
      }
      const r = await service.listarEnvios(cotacaoId);
      expect(r).toHaveLength(200);
      expect(r[0].criadoEm).toEqual(new Date(T0.getTime() + 204 * 1000));
      expect(r[199].criadoEm).toEqual(new Date(T0.getTime() + 5 * 1000));
    });

    it("cotacao sem envios devolve lista vazia; desconhecida e 404", async () => {
      const { prisma, service } = montar();
      const { cotacaoId } = await semear(prisma);
      expect(await service.listarEnvios(cotacaoId)).toEqual([]);
      await expect(service.listarEnvios("00000000-0000-4000-8000-000000000000")).rejects.toBeInstanceOf(CotacaoError);
    });
  });

  it("a leitura nao aciona nenhum colaborador de saida", async () => {
    const { prisma, service, colab } = montar();
    const { cotacaoId } = await semear(prisma);
    jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
    await service.canais(cotacaoId);
    await service.listarEnvios(cotacaoId);
    for (const grupo of Object.values(colab)) {
      for (const fn of Object.values(grupo)) expect(fn).not.toHaveBeenCalled();
    }
    jest.restoreAllMocks();
  });
});

// -------------------------------------------------------------------------------------------------
// Envio da cotacao
// -------------------------------------------------------------------------------------------------

const LINK_URL = "https://app.exemplo.test/cotacao/TOKEN-LINK-SECRETO-0123456789";
const PROIBIDOS_DE_CONTATO = ["99876", "5432", "vendas@alfa.test", "TOKEN-LINK-SECRETO", "/cotacao/", "TOKEN-CHATWOOT"];

function prepararMocks(colab: ReturnType<typeof montar>["colab"]) {
  colab.links.garantirLink.mockResolvedValue({ url: LINK_URL, expiraEm: new Date(T0.getTime() + 864e5) });
  colab.importacao.gerarModeloXlsx.mockResolvedValue({
    nomeArquivo: "C-0007-F01.xlsx",
    conteudo: Buffer.from("conteudo-xlsx"),
  });
  colab.contatos.garantirConversa.mockResolvedValue({
    conversationId: 555,
    contactId: 77,
    criouContato: false,
    criouConversa: false,
  });
  colab.chatwoot.sendOutgoingMessage.mockResolvedValue({ enabled: true, response: {} });
  colab.chatwoot.sendAttachment.mockResolvedValue({ enabled: true });
  colab.email.enviar.mockResolvedValue({ messageId: null });
}

const AMBOS = { canais: ["chatwoot", "email"] as Array<"chatwoot" | "email">, confirmar: true };

describe("CotacaoEnvioService: enviarCotacao (plano 61-13)", () => {
  let logs: unknown[][];

  beforeEach(() => {
    logs = [];
    for (const nivel of ["log", "warn", "error", "debug", "verbose"] as const) {
      jest.spyOn(Logger.prototype, nivel).mockImplementation((...args: unknown[]) => {
        logs.push(args);
      });
    }
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function cenario(env: Record<string, string | undefined> = ENV_COMPLETO, status = "ABERTA") {
    const m = montar(env);
    prepararMocks(m.colab);
    const ids = await semear(m.prisma, status);
    return { ...m, ...ids };
  }

  it.each([undefined, false, "true", 1, null])("confirmar %p: 400 VALOR_INVALIDO e nada e enviado", async (confirmar) => {
    const { service, colab, cotacaoId, f1, prisma } = await cenario();
    await expect(
      service.enviarCotacao(cotacaoId, f1, { canais: ["email"], confirmar: confirmar as unknown as boolean }),
    ).rejects.toMatchObject({ codigo: "VALOR_INVALIDO", status: 400 });
    expect(colab.email.enviar).not.toHaveBeenCalled();
    expect(colab.contatos.garantirConversa).not.toHaveBeenCalled();
    expect(prisma._tabelas.cotacaoEnvio).toHaveLength(0);
  });

  it.each(["RASCUNHO", "FECHADA", "CANCELADA"])("cotacao %s: 409 COTACAO_NAO_EDITAVEL", async (status) => {
    const { service, cotacaoId, f1, colab } = await cenario(ENV_COMPLETO, status);
    await expect(service.enviarCotacao(cotacaoId, f1, AMBOS)).rejects.toMatchObject({
      codigo: "COTACAO_NAO_EDITAVEL",
      status: 409,
    });
    expect(colab.email.enviar).not.toHaveBeenCalled();
  });

  it("cotacao sem itens: 422 COTACAO_SEM_ITENS", async () => {
    const { service, cotacaoId, f1, prisma } = await cenario();
    prisma._tabelas.cotacaoItem.length = 0;
    await expect(service.enviarCotacao(cotacaoId, f1, AMBOS)).rejects.toMatchObject({
      codigo: "COTACAO_SEM_ITENS",
      status: 422,
    });
  });

  it("fornecedor de outra cotacao ou inexistente: 404 FORNECEDOR_NAO_ENCONTRADO", async () => {
    const { service, cotacaoId, prisma } = await cenario();
    const outra = await prisma.cotacao.create({ data: { numeroCotacao: 8, status: "ABERTA" } });
    const alheio = await prisma.cotacaoFornecedor.create({
      data: { cotacaoId: outra.id, codigo: "F01", nome: "Outro", email: "x@outro.test" },
    });
    await expect(service.enviarCotacao(cotacaoId, alheio.id, AMBOS)).rejects.toMatchObject({
      codigo: "FORNECEDOR_NAO_ENCONTRADO",
      status: 404,
    });
    await expect(
      service.enviarCotacao(cotacaoId, "00000000-0000-4000-8000-000000000000", AMBOS),
    ).rejects.toMatchObject({ codigo: "FORNECEDOR_NAO_ENCONTRADO" });
  });

  it("os dois canais com sucesso: mensagem, planilha, e-mail, auditoria e conversa do fornecedor", async () => {
    const { service, colab, prisma, cotacaoId, f1 } = await cenario();
    const r = await service.enviarCotacao(cotacaoId, f1, AMBOS);

    expect(r.resultados).toEqual([
      { canal: "chatwoot", status: "enviado", avisos: [] },
      { canal: "email", status: "enviado", avisos: [] },
    ]);
    // destinatario vem da linha do fornecedor; a caixa e a dedicada
    expect(colab.contatos.garantirConversa).toHaveBeenCalledWith({
      inboxId: 9,
      nome: "Alfa Papeis",
      telefone: "(12) 99876-5432",
    });
    expect(colab.chatwoot.sendOutgoingMessage).toHaveBeenCalledWith("555", expect.stringContaining("Papel sulfite A4 500fls - 10 RESMA"));
    const texto = colab.chatwoot.sendOutgoingMessage.mock.calls[0][1] as string;
    expect(texto).toContain("Caneta esferografica azul - 2,5 UN");
    expect(texto).toContain(LINK_URL);
    expect(texto).toContain("Papelaria Exemplo Ltda");
    expect(texto).toContain("C-0007");
    expect(texto).toContain("em anexo");
    expect(colab.chatwoot.sendAttachment).toHaveBeenCalledWith(
      "555",
      Buffer.from("conteudo-xlsx"),
      "C-0007-F01.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(colab.email.enviar).toHaveBeenCalledWith({
      para: "vendas@alfa.test",
      assunto: "Cotação C-0007 - Papelaria Exemplo Ltda",
      texto,
      anexos: [
        {
          filename: "C-0007-F01.xlsx",
          content: Buffer.from("conteudo-xlsx"),
          contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        },
      ],
    });
    expect(colab.links.garantirLink).toHaveBeenCalledWith(cotacaoId, f1);
    expect(colab.importacao.gerarModeloXlsx).toHaveBeenCalledWith(cotacaoId, "F01");

    const linhas = prisma._tabelas.cotacaoEnvio;
    expect(linhas).toHaveLength(2);
    expect(linhas[0]).toMatchObject({
      cotacaoId,
      cotacaoFornecedorId: f1,
      tipo: "cotacao",
      canal: "chatwoot",
      status: "enviado",
      erroCodigo: null,
      chatwootConversationId: 555,
      pedidoCompraId: null,
    });
    expect(linhas[1]).toMatchObject({ tipo: "cotacao", canal: "email", status: "enviado", chatwootConversationId: null });
    const forn = await prisma.cotacaoFornecedor.findUnique({ where: { id: f1 } });
    expect(forn.chatwootConversationId).toBe(555);
  });

  it("so o WhatsApp ou so o e-mail: o outro canal nao e tocado", async () => {
    const a = await cenario();
    await a.service.enviarCotacao(a.cotacaoId, a.f1, { canais: ["email"], confirmar: true });
    expect(a.colab.email.enviar).toHaveBeenCalledTimes(1);
    expect(a.colab.contatos.garantirConversa).not.toHaveBeenCalled();
    const b = await cenario();
    await b.service.enviarCotacao(b.cotacaoId, b.f1, { canais: ["chatwoot"], confirmar: true });
    expect(b.colab.email.enviar).not.toHaveBeenCalled();
    expect(b.colab.contatos.garantirConversa).toHaveBeenCalledTimes(1);
  });

  it("a mensagem so tem nome, quantidade e unidade: dados internos do item e da cotacao nao chegam ao fornecedor", async () => {
    const { service, colab, prisma, cotacaoId, f1 } = await cenario();
    await prisma.cotacaoItem.updateMany({
      where: { cotacaoId },
      data: { nomeAthos: "NOME-INTERNO-ATHOS", observacao: "OBS-INTERNA-CUSTO-9,99", codigoBarra: "7890000000001" },
    });
    await prisma.cotacao.update({ where: { id: cotacaoId }, data: { observacao: "ULTIMO-PRECO-PAGO-123", titulo: "TITULO-INTERNO" } });
    await prisma.cotacaoFornecedor.create({
      data: { cotacaoId, codigo: "F03", nome: "Concorrente Gama", whatsapp: null, email: null },
    });
    await service.enviarCotacao(cotacaoId, f1, AMBOS);
    const texto = colab.chatwoot.sendOutgoingMessage.mock.calls[0][1] as string;
    const emailArgs = JSON.stringify(colab.email.enviar.mock.calls[0][0]);
    for (const interno of ["NOME-INTERNO-ATHOS", "OBS-INTERNA", "7890000000001", "ULTIMO-PRECO", "TITULO-INTERNO", "Gama", "Beta"]) {
      expect(texto).not.toContain(interno);
      expect(emailArgs).not.toContain(interno);
    }
  });

  it("um canal falha e o outro segue: erro com codigo, auditoria dos dois e resposta 200", async () => {
    const { service, colab, prisma, cotacaoId, f1 } = await cenario();
    colab.contatos.garantirConversa.mockRejectedValue(
      new ChatwootSaidaError("CONTATO_FALHA", "falha com 5512998765432 no meio"),
    );
    const r = await service.enviarCotacao(cotacaoId, f1, AMBOS);
    expect(r.resultados[0]).toMatchObject({ canal: "chatwoot", status: "erro", codigo: "ENVIO_FALHOU" });
    expect(r.resultados[1]).toMatchObject({ canal: "email", status: "enviado" });
    expect(JSON.stringify(r)).not.toContain("5512998765432");
    expect(prisma._tabelas.cotacaoEnvio.map((l: any) => [l.canal, l.status, l.erroCodigo])).toEqual([
      ["chatwoot", "erro", "ENVIO_FALHOU"],
      ["email", "enviado", null],
    ]);
    expect(colab.chatwoot.sendOutgoingMessage).not.toHaveBeenCalled();
  });

  it("falha do e-mail com o WhatsApp bem-sucedido: audita erro do e-mail e mantem o envio do WhatsApp", async () => {
    const { service, colab, prisma, cotacaoId, f1 } = await cenario();
    colab.email.enviar.mockRejectedValue(new CotacaoError("ENVIO_FALHOU", "boom vendas@alfa.test", 502));
    const r = await service.enviarCotacao(cotacaoId, f1, AMBOS);
    expect(r.resultados.map((x) => [x.canal, x.status])).toEqual([
      ["chatwoot", "enviado"],
      ["email", "erro"],
    ]);
    expect(JSON.stringify(r)).not.toContain("vendas@alfa.test");
    expect(prisma._tabelas.cotacaoEnvio[1]).toMatchObject({ canal: "email", status: "erro", erroCodigo: "ENVIO_FALHOU" });
  });

  it("todos os canais tentados falham: 502 ENVIO_FALHOU e as linhas de erro ficam gravadas", async () => {
    const { service, colab, prisma, cotacaoId, f1 } = await cenario();
    colab.chatwoot.sendOutgoingMessage.mockRejectedValue(new Error("rede 5512998765432"));
    colab.email.enviar.mockRejectedValue(new Error("smtp"));
    await expect(service.enviarCotacao(cotacaoId, f1, AMBOS)).rejects.toMatchObject({
      codigo: "ENVIO_FALHOU",
      status: 502,
    });
    expect(prisma._tabelas.cotacaoEnvio.map((l: any) => l.status)).toEqual(["erro", "erro"]);
  });

  it("Chatwoot respondendo enabled false vira CANAL_INDISPONIVEL e nada e gravado como enviado", async () => {
    const { service, colab, prisma, cotacaoId, f1 } = await cenario();
    colab.chatwoot.sendOutgoingMessage.mockResolvedValue({ enabled: false, message: "ausente" });
    await expect(
      service.enviarCotacao(cotacaoId, f1, { canais: ["chatwoot"], confirmar: true }),
    ).rejects.toMatchObject({ codigo: "CANAL_INDISPONIVEL", status: 409 });
    expect(prisma._tabelas.cotacaoEnvio[0]).toMatchObject({ status: "erro", erroCodigo: "CANAL_INDISPONIVEL" });
    expect(colab.chatwoot.sendAttachment).not.toHaveBeenCalled();
  });

  it("segundo envio sem reenviar: 409 JA_ENVIADO; com reenviar os dois voltam e geram novas linhas", async () => {
    const { service, colab, prisma, cotacaoId, f1 } = await cenario();
    await service.enviarCotacao(cotacaoId, f1, AMBOS);
    await expect(service.enviarCotacao(cotacaoId, f1, AMBOS)).rejects.toMatchObject({ codigo: "JA_ENVIADO", status: 409 });
    expect(colab.email.enviar).toHaveBeenCalledTimes(1);
    expect(prisma._tabelas.cotacaoEnvio).toHaveLength(2);

    const r = await service.enviarCotacao(cotacaoId, f1, { ...AMBOS, reenviar: true });
    expect(r.resultados.every((x) => x.status === "enviado")).toBe(true);
    expect(colab.email.enviar).toHaveBeenCalledTimes(2);
    expect(prisma._tabelas.cotacaoEnvio).toHaveLength(4);
  });

  it("canal ja enviado e outro novo: so o novo segue e o outro vem como ignorado JA_ENVIADO", async () => {
    const { service, colab, cotacaoId, f1 } = await cenario();
    await service.enviarCotacao(cotacaoId, f1, { canais: ["chatwoot"], confirmar: true });
    const r = await service.enviarCotacao(cotacaoId, f1, AMBOS);
    expect(r.resultados[0]).toMatchObject({ canal: "chatwoot", status: "ignorado", codigo: "JA_ENVIADO" });
    expect(r.resultados[1]).toMatchObject({ canal: "email", status: "enviado" });
    expect(colab.chatwoot.sendOutgoingMessage).toHaveBeenCalledTimes(1);
  });

  it("um envio com erro nao conta como enviado: nova tentativa sem reenviar e permitida", async () => {
    const { service, colab, cotacaoId, f1 } = await cenario();
    colab.email.enviar.mockRejectedValueOnce(new Error("temporario"));
    await expect(
      service.enviarCotacao(cotacaoId, f1, { canais: ["email"], confirmar: true }),
    ).rejects.toMatchObject({ codigo: "ENVIO_FALHOU" });
    const r = await service.enviarCotacao(cotacaoId, f1, { canais: ["email"], confirmar: true });
    expect(r.resultados[0].status).toBe("enviado");
  });

  it("anexo que falha no WhatsApp vira aviso planilha_nao_enviada e o envio continua enviado", async () => {
    const { service, colab, prisma, cotacaoId, f1 } = await cenario();
    colab.chatwoot.sendAttachment.mockRejectedValue(new Error("anexo"));
    const r = await service.enviarCotacao(cotacaoId, f1, { canais: ["chatwoot"], confirmar: true });
    expect(r.resultados[0]).toEqual({ canal: "chatwoot", status: "enviado", avisos: ["planilha_nao_enviada"] });
    expect(prisma._tabelas.cotacaoEnvio[0]).toMatchObject({ status: "enviado", erroCodigo: null });
    const b = await cenario();
    b.colab.chatwoot.sendAttachment.mockResolvedValue({ enabled: false });
    const r2 = await b.service.enviarCotacao(b.cotacaoId, b.f1, { canais: ["chatwoot"], confirmar: true });
    expect(r2.resultados[0].avisos).toEqual(["planilha_nao_enviada"]);
  });

  it("link indisponivel (sem APP_BASE_URL): aviso link_indisponivel e a mensagem vai sem link", async () => {
    const { service, colab, cotacaoId, f1 } = await cenario();
    colab.links.garantirLink.mockRejectedValue(new CotacaoError("LINK_INDISPONIVEL", "sem base", 409));
    const r = await service.enviarCotacao(cotacaoId, f1, AMBOS);
    expect(r.resultados.map((x) => x.status)).toEqual(["enviado", "enviado"]);
    expect(r.resultados[0].avisos).toEqual(["link_indisponivel"]);
    expect(r.resultados[1].avisos).toEqual(["link_indisponivel"]);
    const texto = colab.chatwoot.sendOutgoingMessage.mock.calls[0][1] as string;
    expect(texto).not.toContain("Para informar os preços");
    expect(texto).not.toContain("http");
  });

  it("planilha indisponivel: aviso planilha_indisponivel, texto sem a frase de anexo e e-mail sem anexos", async () => {
    const { service, colab, cotacaoId, f1 } = await cenario();
    colab.importacao.gerarModeloXlsx.mockRejectedValue(new Error("xlsx"));
    const r = await service.enviarCotacao(cotacaoId, f1, AMBOS);
    expect(r.resultados[0].avisos).toEqual(["planilha_indisponivel"]);
    const texto = colab.chatwoot.sendOutgoingMessage.mock.calls[0][1] as string;
    expect(texto).not.toContain("em anexo");
    expect(colab.chatwoot.sendAttachment).not.toHaveBeenCalled();
    expect(colab.email.enviar.mock.calls[0][0].anexos).toEqual([]);
  });

  it("canal desligado: 409 CANAL_INDISPONIVEL com o motivo e nenhum colaborador acionado", async () => {
    const { service, colab, prisma, cotacaoId, f1 } = await cenario({});
    await expect(service.enviarCotacao(cotacaoId, f1, AMBOS)).rejects.toMatchObject({
      codigo: "CANAL_INDISPONIVEL",
      status: 409,
      response: { mensagem: expect.stringContaining("COTACAO_CHATWOOT_INBOX_ID") },
    });
    expect(colab.links.garantirLink).not.toHaveBeenCalled();
    expect(colab.contatos.garantirConversa).not.toHaveBeenCalled();
    expect(colab.email.enviar).not.toHaveBeenCalled();
    expect(prisma._tabelas.cotacaoEnvio).toHaveLength(0);
  });

  it("so um canal desligado: o ativo envia e o outro vem ignorado com o motivo", async () => {
    const { service, cotacaoId, f1 } = await cenario({ ...ENV_COMPLETO, COTACAO_SMTP_PASS: undefined });
    const r = await service.enviarCotacao(cotacaoId, f1, AMBOS);
    expect(r.resultados[0].status).toBe("enviado");
    expect(r.resultados[1]).toMatchObject({ canal: "email", status: "ignorado", codigo: "CANAL_INDISPONIVEL" });
    expect(r.resultados[1].mensagem).toContain("COTACAO_SMTP_PASS");
  });

  it("fornecedor sem WhatsApp valido: 422 CONTATO_AUSENTE para o WhatsApp; com e-mail ausente tambem", async () => {
    const { service, colab, cotacaoId, f2 } = await cenario();
    await expect(
      service.enviarCotacao(cotacaoId, f2, { canais: ["chatwoot"], confirmar: true }),
    ).rejects.toMatchObject({ codigo: "CONTATO_AUSENTE", status: 422 });
    await expect(
      service.enviarCotacao(cotacaoId, f2, { canais: ["email"], confirmar: true }),
    ).rejects.toMatchObject({ codigo: "CONTATO_AUSENTE", status: 422 });
    expect(colab.contatos.garantirConversa).not.toHaveBeenCalled();
    expect(colab.email.enviar).not.toHaveBeenCalled();
  });

  it("canais vazios ou invalidos: 400", async () => {
    const { service, cotacaoId, f1 } = await cenario();
    await expect(service.enviarCotacao(cotacaoId, f1, { canais: [], confirmar: true })).rejects.toMatchObject({
      codigo: "VALOR_INVALIDO",
      status: 400,
    });
  });

  it("espera humana: o primeiro WhatsApp nao espera e o seguinte espera entre 3000 e 9000 ms", async () => {
    const { service, colab, cotacaoId, f1, prisma, esperas } = await cenario();
    const f3 = await prisma.cotacaoFornecedor.create({
      data: { cotacaoId, codigo: "F03", nome: "Gama", whatsapp: "12988887777", email: null },
    });
    await service.enviarCotacao(cotacaoId, f1, { canais: ["chatwoot"], confirmar: true });
    expect(esperas).toEqual([]);
    await service.enviarCotacao(cotacaoId, f3.id, { canais: ["chatwoot"], confirmar: true });
    expect(esperas).toHaveLength(1);
    expect(esperas[0]).toBeGreaterThanOrEqual(3000);
    expect(esperas[0]).toBeLessThanOrEqual(9000);
    expect(colab.chatwoot.sendOutgoingMessage).toHaveBeenCalledTimes(2);
  });

  it("sem espera quando ja passaram mais de 9 s desde o ultimo WhatsApp", async () => {
    const { service, cotacaoId, f1, esperas, avancar } = await cenario();
    await service.enviarCotacao(cotacaoId, f1, { canais: ["chatwoot"], confirmar: true });
    avancar(10_000);
    await service.enviarCotacao(cotacaoId, f1, { canais: ["chatwoot"], confirmar: true, reenviar: true });
    expect(esperas).toEqual([]);
  });

  it("limite de 30 WhatsApps por hora: o 31o e recusado com 429 e nada e enviado", async () => {
    const { service, colab, cotacaoId, f1, prisma } = await cenario();
    for (let i = 0; i < 30; i += 1) {
      await service.enviarCotacao(cotacaoId, f1, { canais: ["chatwoot"], confirmar: true, reenviar: true });
    }
    expect(colab.chatwoot.sendOutgoingMessage).toHaveBeenCalledTimes(30);
    await expect(
      service.enviarCotacao(cotacaoId, f1, { canais: ["chatwoot"], confirmar: true, reenviar: true }),
    ).rejects.toMatchObject({ codigo: "CANAL_INDISPONIVEL", status: 429 });
    expect(colab.chatwoot.sendOutgoingMessage).toHaveBeenCalledTimes(30);
    expect(prisma._tabelas.cotacaoEnvio).toHaveLength(30);
    // o e-mail nao e limitado por esse teto
    await expect(
      service.enviarCotacao(cotacaoId, f1, { canais: ["email"], confirmar: true }),
    ).resolves.toBeDefined();
  });

  it("duplo clique: o segundo pedido simultaneo e recusado e so um envio sai", async () => {
    const { service, colab, cotacaoId, f1, prisma } = await cenario();
    let liberar: () => void = () => undefined;
    colab.email.enviar.mockImplementation(() => new Promise<{ messageId: null }>((ok) => (liberar = () => ok({ messageId: null }))));
    const primeiro = service.enviarCotacao(cotacaoId, f1, { canais: ["email"], confirmar: true });
    await new Promise((r) => setImmediate(r));
    await expect(
      service.enviarCotacao(cotacaoId, f1, { canais: ["email"], confirmar: true }),
    ).rejects.toMatchObject({ codigo: "JA_ENVIADO", status: 409 });
    liberar();
    await primeiro;
    expect(colab.email.enviar).toHaveBeenCalledTimes(1);
    expect(prisma._tabelas.cotacaoEnvio).toHaveLength(1);
  });

  it("nenhum log nem linha de auditoria contem telefone, e-mail, link ou token", async () => {
    const { service, colab, prisma, cotacaoId, f1 } = await cenario();
    colab.links.garantirLink.mockResolvedValue({ url: LINK_URL, expiraEm: new Date() });
    await service.enviarCotacao(cotacaoId, f1, AMBOS);
    colab.contatos.garantirConversa.mockRejectedValueOnce(new ChatwootSaidaError("CONVERSA_FALHA", "5512998765432 TOKEN-CHATWOOT"));
    colab.email.enviar.mockRejectedValueOnce(new Error("vendas@alfa.test " + LINK_URL));
    await expect(service.enviarCotacao(cotacaoId, f1, { ...AMBOS, reenviar: true })).rejects.toBeDefined();

    expect(logs.length).toBeGreaterThan(0);
    const textoLogs = JSON.stringify(logs);
    const textoLinhas = JSON.stringify(prisma._tabelas.cotacaoEnvio);
    for (const proibido of PROIBIDOS_DE_CONTATO) {
      expect(textoLogs).not.toContain(proibido);
      expect(textoLinhas).not.toContain(proibido);
    }
    // o texto da mensagem nao e guardado
    expect(textoLinhas).not.toContain("Papel sulfite");
  });

  it("o corpo nao escolhe destinatario: campos extras de contato sao ignorados pelo servico", async () => {
    const { service, colab, cotacaoId, f1 } = await cenario();
    const opcoes = { ...AMBOS, para: "atacante@mal.test", telefone: "5511000000000", whatsapp: "5511000000000" };
    await service.enviarCotacao(cotacaoId, f1, opcoes as never);
    expect(colab.email.enviar.mock.calls[0][0].para).toBe("vendas@alfa.test");
    expect(colab.contatos.garantirConversa.mock.calls[0][0].telefone).toBe("(12) 99876-5432");
  });
});
