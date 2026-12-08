/**
 * CotacaoEnvioService (plano 61-13): lado de leitura (estado dos canais e auditoria). Prisma em memoria e todo
 * colaborador externo e um jest.fn(): nenhum Chatwoot, SMTP ou bucket de verdade e acionado.
 */
import { Logger } from "@nestjs/common";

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
