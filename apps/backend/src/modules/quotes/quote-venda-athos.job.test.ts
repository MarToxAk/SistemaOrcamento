import { VendaAthosError, type VendaAthosCodigo } from "../integrations/athos/athos-venda.util";
import { QuoteVendaAthosJob } from "./quote-venda-athos.job";

const DIA = 24 * 60 * 60 * 1000;

function quote(extra: Record<string, unknown> = {}) {
  return {
    id: "q1",
    internalNumber: 282,
    externalQuoteId: 427n,
    conversationId: 99n,
    total: "71.80",
    paidTotal: "71.80",
    paymentDiscount: "0",
    paymentNote: null,
    paymentConfirmedAt: new Date(),
    ...extra,
  };
}

function montar(pendentes: unknown[], env: Record<string, string> = {}) {
  const prisma = {
    $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn({ $queryRaw: async () => [{ trava: true }] })),
    quote: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findMany: jest.fn().mockResolvedValue(pendentes),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  const venda = {
    buscarCaixaAberto: jest.fn().mockResolvedValue({ idcaixaMovimento: 81, idterminal: 1 }),
    lancarVendaDeOrcamento: jest.fn().mockResolvedValue({ simulado: false, idvenda: 558 }),
  };
  const chatwoot = { postConversationNote: jest.fn().mockResolvedValue({}) };
  const valores: Record<string, string> = {
    ATHOS_VENDA_AUTOMATICA: "true",
    ATHOS_ORCAMENTO_ID_VENDEDOR: "2",
    ATHOS_ORCAMENTO_ID_TERMINAL: "1",
    ...env,
  };
  const job = new QuoteVendaAthosJob(prisma as never, venda as never, chatwoot as never, { get: (k: string) => valores[k] } as never);
  return { job, prisma, venda, chatwoot };
}

const erro = (codigo: VendaAthosCodigo, idvenda?: number) => new VendaAthosError(codigo, `erro ${codigo}`, idvenda);

describe("QuoteVendaAthosJob", () => {
  it.each(["false", "TRUE", ""])("desligado com ATHOS_VENDA_AUTOMATICA=%p: nao consulta nada", async (valor) => {
    const { job, prisma } = montar([quote()], { ATHOS_VENDA_AUTOMATICA: valor });
    await expect(job.executar()).resolves.toBeNull();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("lanca o PIX no caixa aberto pelo valor pago e marca o orcamento", async () => {
    const { job, prisma, venda, chatwoot } = montar([quote()]);
    await expect(job.executar()).resolves.toEqual({ pendentes: 1, lancadas: 1, falhas: 0, caixaAberto: true });
    expect(venda.lancarVendaDeOrcamento).toHaveBeenCalledWith({
      idorcamento: 427,
      idvendedor: 2,
      idterminal: 1,
      idcaixaMovimento: 81,
      descontoCupom: 0,
      valorEsperado: 71.8,
      simular: false,
    });
    expect(prisma.quote.update.mock.calls[0][0].data).toMatchObject({ athosVendaStatus: "lancada", saleExternalId: 558n });
    expect(chatwoot.postConversationNote).not.toHaveBeenCalled();
  });

  it("so seleciona PIX quitado, recente, nao cancelado e sem parte no cartao", async () => {
    const { job, prisma } = montar([]);
    await job.executar();
    const { where } = prisma.quote.updateMany.mock.calls[0][0];
    expect(where).toMatchObject({
      athosVendaStatus: null,
      status: { not: "CANCELADO" },
      paymentMethod: "PIX",
      pendingTotal: { lte: 0 },
      paymentTransactions: { none: { method: { not: "PIX" } } },
    });
    const dias = (Date.now() - where.paymentConfirmedAt.gte.getTime()) / DIA;
    expect(dias).toBeCloseTo(7, 2);
  });

  it("usa o desconto do PIX so quando foi usado no pagamento", async () => {
    const { job, venda } = montar([
      quote({ total: "173.00", paidTotal: "164.35", paymentDiscount: "8.65" }),
      quote({ id: "q2", total: "173.00", paidTotal: "173.00", paymentDiscount: "8.65" }),
    ]);
    await job.executar();
    expect(venda.lancarVendaDeOrcamento.mock.calls.map(([i]) => [i.descontoCupom, i.valorEsperado])).toEqual([
      [8.65, 164.35],
      [0, 173],
    ]);
  });

  it("caixa fechado: espera sem lancar, sem erro e sem nota", async () => {
    const { job, prisma, venda, chatwoot } = montar([quote()]);
    venda.buscarCaixaAberto.mockResolvedValue(null);
    await expect(job.executar()).resolves.toEqual({ pendentes: 1, lancadas: 0, falhas: 0, caixaAberto: false });
    expect(venda.lancarVendaDeOrcamento).not.toHaveBeenCalled();
    expect(prisma.quote.update).not.toHaveBeenCalled();
    expect(chatwoot.postConversationNote).not.toHaveBeenCalled();
  });

  it("orcamento que ja tem venda e so marcado com ela", async () => {
    const { job, prisma, venda } = montar([quote()]);
    venda.lancarVendaDeOrcamento.mockRejectedValue(erro("ORCAMENTO_JA_LANCADO", 513));
    await expect(job.executar()).resolves.toMatchObject({ lancadas: 1, falhas: 0 });
    expect(prisma.quote.update.mock.calls[0][0].data).toMatchObject({ athosVendaStatus: "lancada", saleExternalId: 513n });
  });

  it.each<VendaAthosCodigo>(["PERMISSAO_NEGADA", "CAIXA_FECHADO", "ATHOS_INDISPONIVEL"])(
    "%s: para o ciclo e mantem todos pendentes",
    async (codigo) => {
      const { job, prisma, venda, chatwoot } = montar([quote(), quote({ id: "q2" })]);
      venda.lancarVendaDeOrcamento.mockRejectedValue(erro(codigo));
      await expect(job.executar()).resolves.toMatchObject({ lancadas: 0, falhas: 0 });
      expect(venda.lancarVendaDeOrcamento).toHaveBeenCalledTimes(1);
      expect(prisma.quote.update.mock.calls[0][0].data).toEqual({ athosVendaErro: `${codigo}: erro ${codigo}` });
      expect(chatwoot.postConversationNote).not.toHaveBeenCalled();
    },
  );

  it("erro do orcamento vira falha com UMA nota privada e nao trava os demais", async () => {
    const { job, prisma, venda, chatwoot } = montar([quote(), quote({ id: "q2" })]);
    venda.lancarVendaDeOrcamento.mockRejectedValueOnce(erro("VALOR_DIVERGENTE"));
    await expect(job.executar()).resolves.toMatchObject({ lancadas: 1, falhas: 1 });
    expect(prisma.quote.updateMany.mock.calls[2][0]).toMatchObject({
      where: { id: "q1", athosVendaStatus: "pendente" },
      data: { athosVendaStatus: "falha" },
    });
    expect(chatwoot.postConversationNote).toHaveBeenCalledTimes(1);
    expect(chatwoot.postConversationNote.mock.calls[0]).toEqual(["99", expect.stringContaining("R$ 71,80 do orçamento #427")]);
  });

  it("pendente ha mais de 7 dias com o caixa fechado vira falha; com caixa aberto ainda e lancado", async () => {
    const velho = quote({ paymentConfirmedAt: new Date(Date.now() - 8 * DIA) });
    const fechado = montar([velho]);
    fechado.venda.buscarCaixaAberto.mockResolvedValue(null);
    await expect(fechado.job.executar()).resolves.toMatchObject({ falhas: 1 });
    expect(fechado.chatwoot.postConversationNote).toHaveBeenCalledTimes(1);
    await expect(montar([velho]).job.executar()).resolves.toMatchObject({ lancadas: 1, falhas: 0 });
  });

  it("erro do banco nunca escapa do cron, e sem vendedor configurado nada e lancado", async () => {
    const quebrado = montar([quote()]);
    quebrado.prisma.quote.findMany.mockRejectedValue(new Error("db caiu"));
    await expect(quebrado.job.executar()).resolves.toBeNull();
    const semVendedor = montar([quote()], { ATHOS_ORCAMENTO_ID_VENDEDOR: "" });
    await semVendedor.job.executar();
    expect(semVendedor.venda.lancarVendaDeOrcamento).not.toHaveBeenCalled();
  });
});
