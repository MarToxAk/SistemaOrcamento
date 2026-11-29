/**
 * Testes do gerar LOCAL da proposta (Fase 56, plano 56-01): numero proprio P-NNNN por sequence, emissao em uma
 * transacao com UPDATE condicional, nenhuma chamada ao Athos e nenhuma exigencia da flag de escrita.
 * Prisma em memoria (com a emulacao do `nextval`) e PDF simulado: NENHUM acesso a banco real.
 */
import { Logger } from "@nestjs/common";

import { criarPrismaPropostaFake } from "./__fixtures__/prisma-proposta.fake";
import { PropostaError } from "./propostas.errors";
import { PropostasService } from "./propostas.service";

const DTO_GERAR = { assinanteNome: "Fulano de Tal", assinanteCargo: "Diretor", confirmar: true as const };

const SNAPSHOT = {
  versao: 1 as const,
  banco: { banco: "Banco Teste", agencia: "0001", conta: "12345-6", titular: "Empresa Teste Ltda", documentoTitular: "00.000.000/0001-00" },
  empresa: { nome: "Empresa Teste Ltda", cnpj: "00.000.000/0001-00", endereco: "Rua Teste, 1" },
  template: { origem: "EMPACOTADO" as const, source: "<html>teste</html>" },
};

function criarContexto() {
  const prisma = criarPrismaPropostaFake();
  const athosOrcamento = {
    obterProdutoProposta: jest.fn(),
    buscarProdutosProposta: jest.fn(),
    exigirEscritaPropostaAtiva: jest.fn(),
    criarOrcamentoProposta: jest.fn(),
    buscarOrcamentoPorRefProposta: jest.fn(),
  };
  const athos = { buscarClienteParaProposta: jest.fn() };
  const propostasPdf = {
    capturarSnapshot: jest.fn().mockResolvedValue(SNAPSHOT),
    gerarOficial: jest.fn().mockResolvedValue({ objectName: "propostas/teste.pdf" }),
  };
  const service = new PropostasService(prisma as any, athosOrcamento as any, athos as any, propostasPdf as any);
  return { prisma, athosOrcamento, athos, propostasPdf, service };
}

type Ctx = ReturnType<typeof criarContexto>;

/**
 * Semeia um rascunho direto no fake (sem passar pelo Athos). Item padrao: 2 x 3,50 = 7,00.
 * `itens` aceita linhas com preco explicito para os casos de preco zero.
 */
async function semearProposta(
  ctx: Ctx,
  opcoes: {
    idclienteAthos?: number | null;
    clienteOverride?: Record<string, string> | null;
    itens?: Array<{ quantidade: string; precoUnitario: string; totalLinha: string }>;
  } = {},
) {
  const { idclienteAthos = null, clienteOverride = { razaoSocial: "ORGAO DIGITADO" }, itens = [{ quantidade: "2.000", precoUnitario: "3.50", totalLinha: "7.00" }] } = opcoes;
  const total = itens.reduce((acc, i) => acc + Number(i.totalLinha), 0).toFixed(2);
  const criada = await ctx.prisma.proposta.create({
    data: { idclienteAthos, ...(clienteOverride ? { clienteOverride } : {}), totalValor: total },
  });
  let sequencia = 1;
  for (const item of itens) {
    await ctx.prisma.propostaItem.create({
      data: {
        propostaId: criada.id,
        sequencia: sequencia++,
        idproduto: null,
        nomeAthos: null,
        nome: "ITEM AVULSO",
        quantidade: item.quantidade,
        precoBase: "0.000",
        precoUnitario: item.precoUnitario,
        totalLinha: item.totalLinha,
        custoUnitario: "0.000",
      },
    });
  }
  return criada.id as string;
}

const linha = (ctx: Ctx, id: string) => ctx.prisma._propostas.find((p) => p.id === id)!;

async function esperarErro(promessa: Promise<unknown>, codigo: string, status: number) {
  try {
    await promessa;
  } catch (err: any) {
    expect(err.codigo).toBe(codigo);
    expect(err.getStatus()).toBe(status);
    return err;
  }
  throw new Error(`esperava erro ${codigo}, mas a chamada resolveu`);
}

function nenhumMetodoDoAthosChamado(ctx: Ctx) {
  for (const mock of Object.values(ctx.athosOrcamento)) expect(mock).not.toHaveBeenCalled();
  for (const mock of Object.values(ctx.athos)) expect(mock).not.toHaveBeenCalled();
}

describe("PropostasService.gerar local (Fase 56)", () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("(a) gerar valido muda para ENVIADA, numera P-0001, grava snapshot e gera o PDF com o mesmo snapshot; a segunda gera P-0002", async () => {
    const ctx = criarContexto();
    const id = await semearProposta(ctx);

    const resposta = await ctx.service.gerar(id, DTO_GERAR);

    expect(resposta).toEqual({ id, status: "ENVIADA", numeroProposta: 1, numeroExibicao: "P-0001", pdfDisponivel: true });
    expect(typeof resposta.numeroProposta).toBe("number");
    const gravada = linha(ctx, id);
    expect(gravada.status).toBe("ENVIADA");
    expect(gravada.numeroProposta).toBe(1);
    expect(gravada.enviadaEm).toBeInstanceOf(Date);
    expect(gravada.assinanteNome).toBe("Fulano de Tal");
    expect(gravada.assinanteCargo).toBe("Diretor");
    expect(gravada.pdfSnapshot).toBe(SNAPSHOT);
    expect(gravada.totalValor).toBe("7.00");
    expect(gravada.pdfObjectName).toBe("propostas/teste.pdf");
    expect(gravada.pdfGeradoEm).toBeInstanceOf(Date);

    expect(ctx.propostasPdf.gerarOficial).toHaveBeenCalledTimes(1);
    const [paraPdf, snapshotUsado] = ctx.propostasPdf.gerarOficial.mock.calls[0];
    expect(snapshotUsado).toBe(SNAPSHOT);
    expect(paraPdf.numeroProposta).toBe(1);
    expect(paraPdf.enviadaEm).toBeInstanceOf(Date);

    const id2 = await semearProposta(ctx);
    const segunda = await ctx.service.gerar(id2, DTO_GERAR);
    expect(segunda.numeroExibicao).toBe("P-0002");
    expect(segunda.numeroProposta).toBe(2);
  });

  it("(b) nunca chama o Athos nem consulta a flag de escrita", async () => {
    const ctx = criarContexto();
    const id = await semearProposta(ctx, { idclienteAthos: 5, clienteOverride: null });

    await ctx.service.gerar(id, DTO_GERAR);

    nenhumMetodoDoAthosChamado(ctx);
    expect(ctx.athosOrcamento.exigirEscritaPropostaAtiva).not.toHaveBeenCalled();
    expect(ctx.athosOrcamento.criarOrcamentoProposta).not.toHaveBeenCalled();
    expect(ctx.athosOrcamento.buscarOrcamentoPorRefProposta).not.toHaveBeenCalled();
    expect(ctx.athosOrcamento.obterProdutoProposta).not.toHaveBeenCalled();
  });

  it("(c) duas chamadas simultaneas na mesma proposta: uma resolve, a outra recebe 409 TRANSICAO_INVALIDA e o numero nao e queimado", async () => {
    const ctx = criarContexto();
    const id = await semearProposta(ctx);

    const resultados = await Promise.allSettled([ctx.service.gerar(id, DTO_GERAR), ctx.service.gerar(id, DTO_GERAR)]);

    const ok = resultados.filter((r) => r.status === "fulfilled");
    const falhas = resultados.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(falhas).toHaveLength(1);
    expect(falhas[0].reason.codigo).toBe("TRANSICAO_INVALIDA");
    expect(falhas[0].reason.getStatus()).toBe(409);
    expect(ctx.prisma._sequencia.valor).toBe(1);
    expect(linha(ctx, id).numeroProposta).toBe(1);
    expect(ctx.propostasPdf.gerarOficial).toHaveBeenCalledTimes(1);
  });

  it("(d) aceita cliente digitado sem cliente do Athos; sem nenhum dos dois responde 422 CLIENTE_OBRIGATORIO", async () => {
    const ctx = criarContexto();
    const digitado = await semearProposta(ctx, { idclienteAthos: null, clienteOverride: { razaoSocial: "  PREFEITURA DIGITADA  " } });
    const resposta = await ctx.service.gerar(digitado, DTO_GERAR);
    expect(resposta.status).toBe("ENVIADA");

    const semCliente = await semearProposta(ctx, { idclienteAthos: null, clienteOverride: null });
    await esperarErro(ctx.service.gerar(semCliente, DTO_GERAR), "CLIENTE_OBRIGATORIO", 422);
    const razaoVazia = await semearProposta(ctx, { idclienteAthos: null, clienteOverride: { razaoSocial: "   " } });
    await esperarErro(ctx.service.gerar(razaoVazia, DTO_GERAR), "CLIENTE_OBRIGATORIO", 422);

    expect(linha(ctx, semCliente).status).toBe("RASCUNHO");
    expect(ctx.prisma._sequencia.valor).toBe(1);
  });

  it("(e) proposta sem itens responde 422 SEM_ITENS; item com preco zero responde 422 PRECO_SEM_VALOR citando as linhas, sem gravar nem consumir numero", async () => {
    const ctx = criarContexto();
    const semItens = await semearProposta(ctx, { itens: [] });
    await esperarErro(ctx.service.gerar(semItens, DTO_GERAR), "SEM_ITENS", 422);

    const zerada = await semearProposta(ctx, {
      itens: [
        { quantidade: "1.000", precoUnitario: "5.00", totalLinha: "5.00" },
        { quantidade: "1.000", precoUnitario: "0.00", totalLinha: "0.00" },
        { quantidade: "1.000", precoUnitario: "0.00", totalLinha: "0.00" },
      ],
    });
    const erro = await esperarErro(ctx.service.gerar(zerada, DTO_GERAR), "PRECO_SEM_VALOR", 422);

    expect(erro.getResponse().mensagem).toContain("2, 3");
    expect(linha(ctx, zerada).status).toBe("RASCUNHO");
    expect(linha(ctx, zerada).numeroProposta).toBeNull();
    expect(linha(ctx, zerada).pdfSnapshot).toBeNull();
    expect(ctx.prisma._sequencia.valor).toBe(0);
    expect(ctx.propostasPdf.capturarSnapshot).not.toHaveBeenCalled();
  });

  it("(f) assinante vazio responde 422 ASSINANTE_OBRIGATORIO e nada e gravado", async () => {
    const ctx = criarContexto();
    const id = await semearProposta(ctx);

    await esperarErro(ctx.service.gerar(id, { ...DTO_GERAR, assinanteNome: "   " }), "ASSINANTE_OBRIGATORIO", 422);

    expect(linha(ctx, id).status).toBe("RASCUNHO");
    expect(ctx.prisma._sequencia.valor).toBe(0);
  });

  it("(g) falha de capturarSnapshot repassa o erro, mantem RASCUNHO e nao consome a sequence", async () => {
    const ctx = criarContexto();
    const id = await semearProposta(ctx);
    ctx.propostasPdf.capturarSnapshot.mockRejectedValueOnce(new PropostaError("PDF_INDISPONIVEL", "Configure os dados bancarios.", 409));

    await esperarErro(ctx.service.gerar(id, DTO_GERAR), "PDF_INDISPONIVEL", 409);

    expect(linha(ctx, id).status).toBe("RASCUNHO");
    expect(linha(ctx, id).numeroProposta).toBeNull();
    expect(ctx.prisma._sequencia.valor).toBe(0);
    expect(ctx.propostasPdf.gerarOficial).not.toHaveBeenCalled();
  });

  it("(h) falha de gerarOficial depois da emissao: resposta ENVIADA com o numero, pdfDisponivel false, aviso e snapshot preservado", async () => {
    const ctx = criarContexto();
    const id = await semearProposta(ctx);
    ctx.propostasPdf.gerarOficial.mockRejectedValueOnce(new Error("falha de renderizacao"));

    const resposta = await ctx.service.gerar(id, DTO_GERAR);

    expect(resposta.status).toBe("ENVIADA");
    expect(resposta.numeroProposta).toBe(1);
    expect(resposta.numeroExibicao).toBe("P-0001");
    expect(resposta.pdfDisponivel).toBe(false);
    expect(typeof resposta.aviso).toBe("string");
    expect(resposta.aviso).toContain("P-0001");
    const gravada = linha(ctx, id);
    expect(gravada.status).toBe("ENVIADA");
    expect(gravada.pdfObjectName).toBeNull();
    expect(gravada.pdfSnapshot).toBe(SNAPSHOT);
  });

  it("(h2) grava pdfAssinado true quando gerarOficial devolve assinado true e false quando o campo nao vem (D-14)", async () => {
    const ctx = criarContexto();
    const assinada = await semearProposta(ctx);
    ctx.propostasPdf.gerarOficial.mockResolvedValueOnce({ objectName: "propostas/assinada.pdf", assinado: true });
    await ctx.service.gerar(assinada, DTO_GERAR);
    expect(linha(ctx, assinada).pdfObjectName).toBe("propostas/assinada.pdf");
    expect(linha(ctx, assinada).pdfAssinado).toBe(true);

    const semCampo = await semearProposta(ctx);
    await ctx.service.gerar(semCampo, DTO_GERAR);
    expect(linha(ctx, semCampo).pdfObjectName).toBe("propostas/teste.pdf");
    expect(linha(ctx, semCampo).pdfAssinado).toBe(false);

    const explicitoFalso = await semearProposta(ctx);
    ctx.propostasPdf.gerarOficial.mockResolvedValueOnce({ objectName: "propostas/nao-assinada.pdf", assinado: false });
    await ctx.service.gerar(explicitoFalso, DTO_GERAR);
    expect(linha(ctx, explicitoFalso).pdfAssinado).toBe(false);
  });

  it("(h3) falha de assinatura (503 PDF_INDISPONIVEL): ENVIADA com o numero, PDF nao guardado, aviso com a mensagem fixa e nada chama o Athos (D-08)", async () => {
    const ctx = criarContexto();
    const id = await semearProposta(ctx);
    ctx.propostasPdf.gerarOficial.mockRejectedValueOnce(
      new PropostaError("PDF_INDISPONIVEL", "Nao foi possivel assinar o PDF da proposta: certificado A1 vencido.", 503),
    );

    const resposta = await ctx.service.gerar(id, DTO_GERAR);

    expect(resposta.status).toBe("ENVIADA");
    expect(resposta.numeroExibicao).toBe("P-0001");
    expect(resposta.pdfDisponivel).toBe(false);
    expect(resposta.aviso).toContain("P-0001");
    expect(resposta.aviso).toContain("certificado A1 vencido");
    expect(resposta.aviso).toContain("baixado novamente mais tarde");
    const gravada = linha(ctx, id);
    expect(gravada.status).toBe("ENVIADA");
    expect(gravada.pdfObjectName).toBeNull();
    expect(gravada.pdfAssinado).toBe(false);
    expect(gravada.pdfSnapshot).toBe(SNAPSHOT);
    expect(ctx.prisma._sequencia.valor).toBe(1);
    nenhumMetodoDoAthosChamado(ctx);
  });

  it("(h4) erro comum de renderizacao mantem o aviso generico, sem o texto do erro", async () => {
    const ctx = criarContexto();
    const id = await semearProposta(ctx);
    ctx.propostasPdf.gerarOficial.mockRejectedValueOnce(new Error("falha de renderizacao -----BEGIN " + "PRIVATE KEY-----"));

    const resposta = await ctx.service.gerar(id, DTO_GERAR);

    expect(resposta.pdfDisponivel).toBe(false);
    expect(resposta.aviso).toContain("P-0001");
    expect(resposta.aviso).not.toContain("certificado A1");
    expect(resposta.aviso).not.toContain("renderizacao");
    expect(resposta.aviso).not.toContain("PRIVATE KEY");
    expect(linha(ctx, id).pdfAssinado).toBe(false);
    nenhumMetodoDoAthosChamado(ctx);
  });

  it("(i) proposta que nao esta em RASCUNHO responde 409 TRANSICAO_INVALIDA (LANCANDO segue como LANCAMENTO_EM_ANDAMENTO)", async () => {
    const ctx = criarContexto();
    for (const status of ["ENVIADA", "FECHADA", "CANCELADA"]) {
      const id = await semearProposta(ctx);
      linha(ctx, id).status = status;
      await esperarErro(ctx.service.gerar(id, DTO_GERAR), "TRANSICAO_INVALIDA", 409);
    }
    const preso = await semearProposta(ctx);
    linha(ctx, preso).status = "LANCANDO";
    await esperarErro(ctx.service.gerar(preso, DTO_GERAR), "LANCAMENTO_EM_ANDAMENTO", 409);

    expect(ctx.prisma._sequencia.valor).toBe(0);
    nenhumMetodoDoAthosChamado(ctx);
  });
});

describe("edicao x gerar: nenhuma escrita entra depois da emissao (WR-04)", () => {
  /** Faz a proposta virar ENVIADA logo depois da PRIMEIRA leitura (o gerar commitou entre a checagem e a escrita). */
  function emitirDepoisDaLeitura(ctx: Ctx, id: string) {
    const original = ctx.prisma.proposta.findUnique;
    let disparou = false;
    ctx.prisma.proposta.findUnique = (async (args: any) => {
      const r = await original(args);
      if (!disparou) {
        disparou = true;
        linha(ctx, id).status = "ENVIADA";
        linha(ctx, id).numeroProposta = 1;
      }
      return r;
    }) as any;
  }

  const operacoes: Array<[string, (ctx: Ctx, id: string, itemId: string) => Promise<unknown>]> = [
    ["adicionarItem avulso", (c, id) => c.service.adicionarItem(id, { nome: "Novo", quantidade: 1 } as any)],
    ["adicionarItensEmLote", (c, id) => c.service.adicionarItensEmLote(id, { itens: [{ nome: "Novo", quantidade: 1 }] } as any)],
    ["atualizarItem", (c, id, itemId) => c.service.atualizarItem(id, itemId, { quantidade: 5 } as any)],
    ["removerItem", (c, id, itemId) => c.service.removerItem(id, itemId)],
    ["aplicarMargemEmTodos", (c, id) => c.service.aplicarMargemEmTodos(id, { margem: 20 } as any)],
    ["atualizarCabecalho", (c, id) => c.service.atualizarCabecalho(id, { observacao: "tarde demais" } as any)],
  ];

  it.each(operacoes)("%s que perde a corrida para o gerar responde 409 PROPOSTA_NAO_EDITAVEL e nada e gravado", async (_nome, operar) => {
    const ctx = criarContexto();
    const id = await semearProposta(ctx);
    const itemId = ctx.prisma._itens[0].id as string;
    const totalAntes = linha(ctx, id).totalValor;
    const itensAntes = JSON.stringify(ctx.prisma._itens);
    emitirDepoisDaLeitura(ctx, id);

    await esperarErro(operar(ctx, id, itemId), "PROPOSTA_NAO_EDITAVEL", 409);

    expect(linha(ctx, id).totalValor).toBe(totalAntes);
    expect(linha(ctx, id).observacao).toBeNull();
    expect(JSON.stringify(ctx.prisma._itens)).toBe(itensAntes);
  });

  it("edicao que entra entre a leitura do gerar e a trava cancela o gerar sem consumir numero", async () => {
    const ctx = criarContexto();
    const id = await semearProposta(ctx);
    // Marca antiga: qualquer edicao bem sucedida muda atualizadoEm.
    linha(ctx, id).atualizadoEm = new Date(0);
    ctx.propostasPdf.capturarSnapshot.mockImplementationOnce(async () => {
      await ctx.service.adicionarItensEmLote(id, { itens: [{ nome: "Chegou no meio", quantidade: 1 }] } as any);
      return SNAPSHOT;
    });

    await esperarErro(ctx.service.gerar(id, DTO_GERAR), "TRANSICAO_INVALIDA", 409);

    expect(linha(ctx, id).status).toBe("RASCUNHO");
    expect(ctx.prisma._sequencia.valor).toBe(0);
    expect(ctx.propostasPdf.gerarOficial).not.toHaveBeenCalled();
  });
});
