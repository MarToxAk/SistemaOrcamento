/**
 * Recuperacao de proposta LANCANDO LEGADA (Fase 55, plano 55-17), reescrita na Fase 56 (plano 56-14).
 *
 * Desde a Fase 56 o `gerar` e local (numero proprio P-NNNN, sem Athos), entao ele nunca mais deixa uma proposta em
 * LANCANDO. Propostas LANCANDO so existem como legado da Fase 55 (e, no futuro, do botao "Lancar no Athos" do
 * plano 08). Por isso estes testes SEMEIAM o estado direto no Prisma em memoria em vez de depender do `gerar`.
 *
 * Os cenarios que testavam o Athos DENTRO do `gerar` (concorrencia, flag desligada, entrada enviada ao Athos,
 * erro definitivo, erro ambiguo, orfao depois do COMMIT e falha do PDF) foram removidos daqui: concorrencia,
 * validacoes, snapshot e falha de PDF do novo gerar estao em `propostas.gerar.test.ts`; entrada, erro definitivo,
 * ambiguo e orfao serao refeitos para o botao "Lancar no Athos" no plano 08.
 *
 * Prisma em memoria e Athos/PDF simulados: NENHUM acesso a banco real nem ao Athos de producao.
 */
import { Logger } from "@nestjs/common";

import { refDoOrcamento } from "../integrations/athos/athos-orcamento-idempotencia.service";
import { criarPrismaPropostaFake } from "./__fixtures__/prisma-proposta.fake";
import { PropostasService } from "./propostas.service";

const DTO_GERAR = { assinanteNome: "Fulano de Tal", assinanteCargo: "Diretor", confirmar: true as const };

const SNAPSHOT = {
  versao: 1 as const,
  banco: { banco: "Banco Teste", agencia: "0001", conta: "12345-6", titular: "Empresa Teste Ltda", documentoTitular: "00.000.000/0001-00" },
  empresa: { nome: "Empresa Teste Ltda", cnpj: "00.000.000/0001-00", endereco: "Rua Teste, 1" },
  template: { origem: "EMPACOTADO" as const, source: "<html>teste</html>" },
};

const ORCAMENTO_ACHADO = { idorcamento: 777, senhabalcao: 4321, data: "2026-11-27", hora: "10:20:30", valorTotal: "7.00" };

function criarContexto() {
  const prisma = criarPrismaPropostaFake();
  const athosOrcamento = {
    obterProdutoProposta: jest.fn(),
    buscarProdutosProposta: jest.fn(),
    exigirEscritaPropostaAtiva: jest.fn(),
    criarOrcamentoProposta: jest.fn(),
    buscarOrcamentoPorRefProposta: jest.fn(),
  };
  const athos = { buscarClienteParaProposta: jest.fn().mockResolvedValue({ idcliente: 5, razaoSocial: "MUNICIPIO DE TESTE", endereco: null }) };
  const propostasPdf = {
    capturarSnapshot: jest.fn().mockResolvedValue(SNAPSHOT),
    gerarOficial: jest.fn().mockResolvedValue({ objectName: "propostas/teste.pdf" }),
  };
  const service = new PropostasService(prisma as any, athosOrcamento as any, athos as any, propostasPdf as any);
  return { prisma, athosOrcamento, athos, propostasPdf, service };
}

type Ctx = ReturnType<typeof criarContexto>;

/**
 * Semeia uma proposta LANCANDO legada direto no fake: cliente do Athos e um item (2 x 3,50 = 7,00), com
 * `lancandoEm` ha `segundosAtras` segundos e o `pdfSnapshot` ja gravado pela reserva da Fase 55.
 */
async function semearLancandoLegada(ctx: Ctx, opcoes: { segundosAtras?: number; status?: string } = {}) {
  const { segundosAtras = 600, status = "LANCANDO" } = opcoes;
  const criada = await ctx.prisma.proposta.create({
    data: {
      status,
      idclienteAthos: 5,
      totalValor: "7.00",
      assinanteNome: "Fulano de Tal",
      lancandoEm: new Date(Date.now() - segundosAtras * 1000),
      pdfSnapshot: SNAPSHOT,
    },
  });
  await ctx.prisma.propostaItem.create({
    data: {
      propostaId: criada.id,
      sequencia: 1,
      idproduto: 1,
      nomeAthos: "PRODUTO TESTE",
      nome: "PRODUTO TESTE",
      quantidade: "2.000",
      precoBase: "3.500",
      precoUnitario: "3.50",
      totalLinha: "7.00",
      custoUnitario: "1.000",
    },
  });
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

describe("PropostasService.recuperarLancamento - proposta LANCANDO legada da Fase 55 (D-07, D-17, T-55-32, T-56-41)", () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("recuperar antes de 120 s responde 409 LANCAMENTO_EM_ANDAMENTO e nao consulta o Athos", async () => {
    const ctx = criarContexto();
    const id = await semearLancandoLegada(ctx, { segundosAtras: 119 });

    await esperarErro(ctx.service.recuperarLancamento(id), "LANCAMENTO_EM_ANDAMENTO", 409);

    expect(ctx.athosOrcamento.buscarOrcamentoPorRefProposta).not.toHaveBeenCalled();
    expect(ctx.athosOrcamento.criarOrcamentoProposta).not.toHaveBeenCalled();
    expect(linha(ctx, id).status).toBe("LANCANDO");
  });

  it("recuperar depois de 120 s acha o orcamento pelo ref, finaliza como ENVIADA com o snapshot ja gravado e sem novo INSERT", async () => {
    const ctx = criarContexto();
    const id = await semearLancandoLegada(ctx, { segundosAtras: 121 });
    ctx.athosOrcamento.buscarOrcamentoPorRefProposta.mockResolvedValueOnce(ORCAMENTO_ACHADO);

    const resposta = (await ctx.service.recuperarLancamento(id)) as any;

    expect(ctx.athosOrcamento.buscarOrcamentoPorRefProposta).toHaveBeenCalledWith(refDoOrcamento(id));
    expect(resposta).toMatchObject({ id, status: "ENVIADA", idorcamentoAthos: 777, senhaBalcao: 4321, pdfDisponivel: true });
    expect(linha(ctx, id)).toMatchObject({
      status: "ENVIADA",
      idorcamentoAthos: 777,
      senhaBalcao: 4321,
      athosData: "2026-11-27",
      athosHora: "10:20:30",
    });
    expect(linha(ctx, id).numeroProposta).toBeNull();
    expect(ctx.athosOrcamento.criarOrcamentoProposta).not.toHaveBeenCalled();
    expect(ctx.propostasPdf.capturarSnapshot).not.toHaveBeenCalled();
    expect(ctx.propostasPdf.gerarOficial).toHaveBeenCalledTimes(1);
    expect(ctx.propostasPdf.gerarOficial.mock.calls[0][1]).toBe(SNAPSHOT);
  });

  it("recuperar grava pdfAssinado true quando gerarOficial devolve assinado true e false quando o campo nao vem (D-14)", async () => {
    const ctx = criarContexto();
    const assinada = await semearLancandoLegada(ctx, { segundosAtras: 121 });
    ctx.athosOrcamento.buscarOrcamentoPorRefProposta.mockResolvedValueOnce(ORCAMENTO_ACHADO);
    ctx.propostasPdf.gerarOficial.mockResolvedValueOnce({ objectName: "propostas/assinada.pdf", assinado: true });

    await ctx.service.recuperarLancamento(assinada);

    expect(linha(ctx, assinada).pdfObjectName).toBe("propostas/assinada.pdf");
    expect(linha(ctx, assinada).pdfAssinado).toBe(true);

    const semCampo = await semearLancandoLegada(ctx, { segundosAtras: 121 });
    ctx.athosOrcamento.buscarOrcamentoPorRefProposta.mockResolvedValueOnce(ORCAMENTO_ACHADO);

    await ctx.service.recuperarLancamento(semCampo);

    expect(linha(ctx, semCampo).pdfObjectName).toBe("propostas/teste.pdf");
    expect(linha(ctx, semCampo).pdfAssinado).toBe(false);
  });

  it("recuperar sem orcamento no Athos devolve a proposta a RASCUNHO com mensagem", async () => {
    const ctx = criarContexto();
    const id = await semearLancandoLegada(ctx, { segundosAtras: 600 });
    ctx.athosOrcamento.buscarOrcamentoPorRefProposta.mockResolvedValueOnce(null);

    const resposta = (await ctx.service.recuperarLancamento(id)) as any;

    expect(resposta.status).toBe("RASCUNHO");
    expect(typeof resposta.mensagem).toBe("string");
    expect(resposta.mensagem.length).toBeGreaterThan(0);
    expect(linha(ctx, id).status).toBe("RASCUNHO");
    expect(linha(ctx, id).lancandoEm).toBeNull();
    expect(ctx.athosOrcamento.criarOrcamentoProposta).not.toHaveBeenCalled();
    expect(ctx.propostasPdf.gerarOficial).not.toHaveBeenCalled();
  });

  it.each(["RASCUNHO", "ENVIADA"])("recuperar fora de LANCANDO (%s) responde 409 TRANSICAO_INVALIDA", async (status) => {
    const ctx = criarContexto();
    const id = await semearLancandoLegada(ctx, { status });

    await esperarErro(ctx.service.recuperarLancamento(id), "TRANSICAO_INVALIDA", 409);

    expect(ctx.athosOrcamento.buscarOrcamentoPorRefProposta).not.toHaveBeenCalled();
    expect(linha(ctx, id).status).toBe(status);
  });

  it("recuperar proposta inexistente responde 404", async () => {
    const ctx = criarContexto();
    await esperarErro(ctx.service.recuperarLancamento("6f0f3a52-5c6e-4f43-8d3a-0f7a2f5b9c11"), "PROPOSTA_NAO_ENCONTRADA", 404);
  });
});

describe("PropostasService.obter - detalhe nunca expoe pdfSnapshot (D-12)", () => {
  it("proposta gerada pelo gerar local com pdfSnapshot gravado nao contem a chave em nenhum nivel", async () => {
    const ctx = criarContexto();
    // Rascunho semeado direto (item avulso, cliente digitado), sem Athos nem adicionarItem.
    const criada = await ctx.prisma.proposta.create({
      data: { clienteOverride: { razaoSocial: "ORGAO DIGITADO" }, totalValor: "7.00" },
    });
    await ctx.prisma.propostaItem.create({
      data: {
        propostaId: criada.id,
        sequencia: 1,
        idproduto: null,
        nomeAthos: null,
        nome: "ITEM AVULSO",
        quantidade: "2.000",
        precoBase: "0.000",
        precoUnitario: "3.50",
        totalLinha: "7.00",
        custoUnitario: "0.000",
      },
    });
    const id = criada.id as string;

    const gerada = await ctx.service.gerar(id, DTO_GERAR);
    expect(gerada.numeroExibicao).toBe("P-0001");
    expect(linha(ctx, id).pdfSnapshot).toBe(SNAPSHOT);

    const detalhe = await ctx.service.obter(id);

    expect(JSON.stringify(detalhe)).not.toContain("pdfSnapshot");
    expect(JSON.stringify(detalhe)).not.toContain(SNAPSHOT.template.source);
    expect(detalhe.status).toBe("ENVIADA");
    expect(detalhe).toMatchObject({ numeroProposta: 1, numeroExibicao: "P-0001" });
  });
});
