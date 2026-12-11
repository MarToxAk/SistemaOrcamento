/**
 * Testes do "Lancar no Athos" opcional (Fase 56, plano 56-08): requisitos, entrada ao Athos, sucesso, invariante do
 * PDF emitido, concorrencia, erros do Athos, orfao e recuperacao, e a disponibilidade informada no detalhe.
 *
 * Prisma em memoria e Athos/PDF SIMULADOS: nenhum teste acessa banco real nem o Athos de producao (T-56-29).
 * O estado e semeado como uma proposta ja gerada pelo novo `gerar` local (numero P-0001, cliente 5, produto 1).
 */
import { Logger } from "@nestjs/common";

import { OrcamentoAthosError } from "../integrations/athos/athos-orcamento.service";
import { refDoOrcamento } from "../integrations/athos/athos-orcamento-idempotencia.service";
import { criarPrismaPropostaFake } from "./__fixtures__/prisma-proposta.fake";
import { PropostaError } from "./propostas.errors";
import { montarContextoProposta } from "./propostas-pdf.util";
import type { BancoPdf, EmpresaPdf } from "./propostas-pdf.util";
import { PropostasService, calcularDisponibilidadeLancamento } from "./propostas.service";

const DTO_GERAR = { assinanteNome: "Fulano de Tal", assinanteCargo: "Diretor", confirmar: true as const };
const DTO_LANCAR = { confirmar: true };

const SNAPSHOT = {
  versao: 1 as const,
  banco: { banco: "Banco Teste", agencia: "0001", conta: "12345-6", titular: "Empresa Teste Ltda", documentoTitular: "00.000.000/0001-00" },
  empresa: { nome: "Empresa Teste Ltda", cnpj: "00.000.000/0001-00", endereco: "Rua Teste, 1" },
  template: { origem: "EMPACOTADO" as const, source: "<html>teste</html>" },
};

const EMPRESA: EmpresaPdf = {
  nome: "Empresa Teste Papelaria Ltda",
  cnpj: "00.000.000/0001-91",
  endereco: "Rua de Teste, 10 - Centro - Cidade Teste/SP",
};
const BANCO: BancoPdf = {
  bancoNome: "Banco de Teste",
  agencia: "1234",
  conta: "56789-0",
  titular: "Empresa Teste Papelaria Ltda",
  documentoTitular: "00000000000191",
};

const LANCADO = { idorcamento: 888, senhabalcao: 4321, data: "2026-11-28", hora: "10:20:30", valorTotal: "7.00", recuperado: false };

function criarContexto() {
  const prisma = criarPrismaPropostaFake();
  const athosOrcamento = {
    obterProdutoProposta: jest.fn(),
    buscarProdutosProposta: jest.fn(),
    exigirEscritaPropostaAtiva: jest.fn(),
    criarOrcamentoProposta: jest.fn().mockResolvedValue(LANCADO),
    buscarOrcamentoPorRefProposta: jest.fn(),
  };
  const athos = { buscarClienteParaProposta: jest.fn().mockResolvedValue({ idcliente: 5, razaoSocial: "MUNICIPIO DE TESTE", endereco: null }) };
  const propostasPdf = {
    capturarSnapshot: jest.fn().mockResolvedValue(SNAPSHOT),
    gerarOficial: jest.fn().mockResolvedValue({ objectName: "propostas/P-0001.pdf" }),
  };
  const service = new PropostasService(prisma as any, athosOrcamento as any, athos as any, propostasPdf as any);
  return { prisma, athosOrcamento, athos, propostasPdf, service };
}

type Ctx = ReturnType<typeof criarContexto>;

interface OpcoesItem {
  idproduto?: number | null;
  ajusteTipo?: string | null;
  ajusteValor?: string | null;
  precoUnitario?: string;
  totalLinha?: string;
  quantidade?: string;
  custoUnitario?: string;
}

async function semearItem(ctx: Ctx, propostaId: string, sequencia: number, o: OpcoesItem = {}) {
  await ctx.prisma.propostaItem.create({
    data: {
      propostaId,
      sequencia,
      idproduto: o.idproduto === undefined ? sequencia : o.idproduto,
      nomeAthos: o.idproduto === null ? null : `PRODUTO ${sequencia}`,
      nome: o.idproduto === null ? `Avulso ${sequencia}` : `Produto ${sequencia}`,
      quantidade: o.quantidade ?? "2.000",
      precoBase: o.idproduto === null ? "0.000" : "3.500",
      precoUnitario: o.precoUnitario ?? "3.50",
      totalLinha: o.totalLinha ?? "7.00",
      custoUnitario: o.custoUnitario ?? "1.000",
      ajusteTipo: o.ajusteTipo ?? null,
      ajusteValor: o.ajusteValor ?? null,
    },
  });
}

/**
 * Rascunho semeado e emitido pelo `gerar` LOCAL: vira ENVIADA numerada P-0001 com snapshot e PDF. Por padrao tem
 * cliente 5 do Athos e um item do Athos (2 x 3,50 = 7,00); `itens` troca a lista (total sempre a soma).
 */
async function propostaEnviada(ctx: Ctx, opcoes: { cliente?: boolean; itens?: OpcoesItem[] } = {}) {
  const { cliente = true, itens = [{}] } = opcoes;
  const total = itens.reduce((acc, i) => acc + Number(i.totalLinha ?? "7.00"), 0).toFixed(2);
  const criada = await ctx.prisma.proposta.create({
    data: {
      idclienteAthos: cliente ? 5 : null,
      clienteSnapshot: cliente ? { idcliente: 5, razaoSocial: "MUNICIPIO DE TESTE" } : null,
      clienteOverride: cliente ? null : { razaoSocial: "ORGAO DIGITADO" },
      totalValor: total,
    },
  });
  for (let n = 0; n < itens.length; n += 1) await semearItem(ctx, criada.id, n + 1, itens[n]);
  await ctx.service.gerar(criada.id, DTO_GERAR);
  ctx.propostasPdf.gerarOficial.mockClear();
  ctx.propostasPdf.capturarSnapshot.mockClear();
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

const mensagem = (err: any) => String(err.getResponse().mensagem);

afterEach(() => {
  jest.restoreAllMocks();
});

describe("PropostasService.lancarNoAthos - caminho feliz e PDF inalterado (P56-G4)", () => {
  it("grava so os dados do Athos, libera a reserva e mantem ENVIADA, numero, total, snapshot e PDF identicos", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    const antes = { ...linha(ctx, id) };
    expect(antes).toMatchObject({ status: "ENVIADA", numeroProposta: 1, idorcamentoAthos: null, lancandoAthosEm: null });

    const resposta = await ctx.service.lancarNoAthos(id, DTO_LANCAR);

    expect(resposta).toEqual({ id, status: "ENVIADA", idorcamentoAthos: 888, senhaBalcao: 4321, pdfDisponivel: true });
    const depois = linha(ctx, id);
    expect(depois).toMatchObject({
      status: "ENVIADA",
      idorcamentoAthos: 888,
      senhaBalcao: 4321,
      athosData: "2026-11-28",
      athosHora: "10:20:30",
      lancandoAthosEm: null,
    });
    expect(depois.numeroProposta).toBe(antes.numeroProposta);
    expect(depois.enviadaEm).toEqual(antes.enviadaEm);
    expect(depois.totalValor).toBe(antes.totalValor);
    expect(depois.pdfSnapshot).toBe(antes.pdfSnapshot);
    expect(depois.pdfObjectName).toBe(antes.pdfObjectName);
    expect(depois.pdfGeradoEm).toEqual(antes.pdfGeradoEm);
    expect(ctx.propostasPdf.gerarOficial).not.toHaveBeenCalled();
    expect(ctx.propostasPdf.capturarSnapshot).not.toHaveBeenCalled();
    expect(ctx.athosOrcamento.exigirEscritaPropostaAtiva).toHaveBeenCalledTimes(1);
  });

  it("o contexto do PDF antes e depois do lancamento e identico e o numero segue P-0001", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    const contexto = async () =>
      montarContextoProposta({ proposta: await ctx.service.obterParaPdf(id), empresa: EMPRESA, banco: BANCO, previa: false });

    const antes = await contexto();
    await ctx.service.lancarNoAthos(id, DTO_LANCAR);
    const depois = await contexto();

    expect(antes.numero).toBe("P-0001");
    expect(depois).toEqual(antes);
  });

  it("a entrada enviada ao Athos tem so 4 campos por item e o ref derivado do id da proposta", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx, { itens: [{}, { quantidade: "1.500", precoUnitario: "10.00", totalLinha: "15.00", custoUnitario: "4.250" }] });

    await ctx.service.lancarNoAthos(id, DTO_LANCAR);

    const entrada = ctx.athosOrcamento.criarOrcamentoProposta.mock.calls[0][0];
    expect(entrada.idcliente).toBe(5);
    expect(entrada.ref).toBe(refDoOrcamento(id));
    expect(entrada.itens).toHaveLength(2);
    for (const item of entrada.itens) {
      expect(Object.keys(item).sort()).toEqual(["custoUnitario", "idproduto", "precoUnitario", "quantidade"]);
    }
    expect(entrada.itens[0]).toEqual({ idproduto: 1, quantidade: "2.000", precoUnitario: "3.500", custoUnitario: "1.000" });
    expect(entrada.itens[1]).toEqual({ idproduto: 2, quantidade: "1.500", precoUnitario: "10.000", custoUnitario: "4.250" });
  });

  it("o preco unitario chega ao Athos em milesimos sem mudanca: 3.456 e 3.456 (nunca 34.56)", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx, { itens: [{ precoUnitario: "3.456", totalLinha: "6.91" }] });

    await ctx.service.lancarNoAthos(id, DTO_LANCAR);

    const [item] = ctx.athosOrcamento.criarOrcamentoProposta.mock.calls[0][0].itens;
    expect(item.precoUnitario).toBe("3.456");
    expect(item.precoUnitario).not.toBe("34.56");
  });

  it("item com MARGEM chega ao Athos so com o preco final e o custo, sem o tipo nem o valor do ajuste", async () => {
    const ctx = criarContexto();
    // custo 1,000 com margem 100% = preco final 2,00; 2 x 2,00 = 4,00.
    const id = await propostaEnviada(ctx, {
      itens: [{ ajusteTipo: "MARGEM", ajusteValor: "100.000", precoUnitario: "2.00", totalLinha: "4.00" }],
    });

    await ctx.service.lancarNoAthos(id, DTO_LANCAR);

    const [item] = ctx.athosOrcamento.criarOrcamentoProposta.mock.calls[0][0].itens;
    expect(item).toEqual({ idproduto: 1, quantidade: "2.000", precoUnitario: "2.000", custoUnitario: "1.000" });
    expect(JSON.stringify(item)).not.toMatch(/MARGEM|ajuste/);
  });

  it("a ordem dos itens enviados ao Athos segue a sequencia da proposta", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx, { itens: [{}, {}, {}] });

    await ctx.service.lancarNoAthos(id, DTO_LANCAR);

    expect(ctx.athosOrcamento.criarOrcamentoProposta.mock.calls[0][0].itens.map((i: any) => i.idproduto)).toEqual([1, 2, 3]);
  });
});

describe("PropostasService.lancarNoAthos - requisitos e estado (T-56-26)", () => {
  it("RASCUNHO responde 409 TRANSICAO_INVALIDA sem reservar nem chamar o Athos", async () => {
    const ctx = criarContexto();
    const criada = await ctx.prisma.proposta.create({ data: { idclienteAthos: 5, totalValor: "7.00" } });
    await semearItem(ctx, criada.id, 1);

    await esperarErro(ctx.service.lancarNoAthos(criada.id, DTO_LANCAR), "TRANSICAO_INVALIDA", 409);

    expect(linha(ctx, criada.id).lancandoAthosEm).toBeNull();
    expect(ctx.athosOrcamento.criarOrcamentoProposta).not.toHaveBeenCalled();
  });

  it.each(["FECHADA", "CANCELADA", "LANCANDO"])("status %s responde 409 TRANSICAO_INVALIDA", async (status) => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    linha(ctx, id).status = status;

    await esperarErro(ctx.service.lancarNoAthos(id, DTO_LANCAR), "TRANSICAO_INVALIDA", 409);

    expect(ctx.athosOrcamento.criarOrcamentoProposta).not.toHaveBeenCalled();
  });

  it("proposta inexistente responde 404", async () => {
    const ctx = criarContexto();
    await esperarErro(ctx.service.lancarNoAthos("6f0f3a52-5c6e-4f43-8d3a-0f7a2f5b9c11", DTO_LANCAR), "PROPOSTA_NAO_ENCONTRADA", 404);
  });

  it("proposta ja lancada responde 409 JA_LANCADA_NO_ATHOS citando o numero", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    await ctx.service.lancarNoAthos(id, DTO_LANCAR);

    const erro = await esperarErro(ctx.service.lancarNoAthos(id, DTO_LANCAR), "JA_LANCADA_NO_ATHOS", 409);

    expect(mensagem(erro)).toContain("888");
    expect(ctx.athosOrcamento.criarOrcamentoProposta).toHaveBeenCalledTimes(1);
  });

  it("reserva presa responde 409 LANCAMENTO_EM_ANDAMENTO", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    linha(ctx, id).lancandoAthosEm = new Date();

    await esperarErro(ctx.service.lancarNoAthos(id, DTO_LANCAR), "LANCAMENTO_EM_ANDAMENTO", 409);

    expect(ctx.athosOrcamento.criarOrcamentoProposta).not.toHaveBeenCalled();
  });

  it("sem cliente do Athos (so cliente digitado) responde 422 LANCAR_INDISPONIVEL sem reservar", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx, { cliente: false });

    const erro = await esperarErro(ctx.service.lancarNoAthos(id, DTO_LANCAR), "LANCAR_INDISPONIVEL", 422);

    expect(mensagem(erro)).toContain("cliente do Athos");
    expect(linha(ctx, id).lancandoAthosEm).toBeNull();
    expect(ctx.athosOrcamento.exigirEscritaPropostaAtiva).not.toHaveBeenCalled();
    expect(ctx.athosOrcamento.criarOrcamentoProposta).not.toHaveBeenCalled();
  });

  it("item avulso responde 422 LANCAR_INDISPONIVEL citando as linhas avulsas", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx, { itens: [{}, { idproduto: null }, {}, { idproduto: null }] });

    const erro = await esperarErro(ctx.service.lancarNoAthos(id, DTO_LANCAR), "LANCAR_INDISPONIVEL", 422);

    expect(mensagem(erro)).toContain("linhas 2, 4");
    expect(ctx.athosOrcamento.criarOrcamentoProposta).not.toHaveBeenCalled();
  });

  it("sem cliente do Athos e com item avulso, os dois motivos aparecem juntos na mesma mensagem", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx, { cliente: false, itens: [{ idproduto: null }] });

    const erro = await esperarErro(ctx.service.lancarNoAthos(id, DTO_LANCAR), "LANCAR_INDISPONIVEL", 422);

    expect(mensagem(erro)).toContain("cliente do Athos");
    expect(mensagem(erro)).toContain("linhas 1");
  });

  it("flag desligada responde 503 sem reservar e sem chamar o Athos", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    ctx.athosOrcamento.exigirEscritaPropostaAtiva.mockImplementation(() => {
      throw new OrcamentoAthosError("ESCRITA_DESABILITADA", "desabilitada", 503);
    });
    const updateMany = jest.spyOn(ctx.prisma.proposta, "updateMany");

    await expect(ctx.service.lancarNoAthos(id, DTO_LANCAR)).rejects.toMatchObject({ codigo: "ESCRITA_DESABILITADA" });

    expect(linha(ctx, id).lancandoAthosEm).toBeNull();
    expect(updateMany).not.toHaveBeenCalled();
    expect(ctx.athosOrcamento.criarOrcamentoProposta).not.toHaveBeenCalled();
    expect(ctx.athosOrcamento.buscarOrcamentoPorRefProposta).not.toHaveBeenCalled();
  });

  it("total gravado diferente da soma dos itens responde 422 VALOR_INVALIDO sem reservar", async () => {
    jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    linha(ctx, id).totalValor = "9.99";

    await esperarErro(ctx.service.lancarNoAthos(id, DTO_LANCAR), "VALOR_INVALIDO", 422);

    expect(linha(ctx, id).lancandoAthosEm).toBeNull();
    expect(ctx.athosOrcamento.criarOrcamentoProposta).not.toHaveBeenCalled();
  });

  it("segundo lancamento depois do primeiro responde 409 e nao chama o Athos de novo", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    await ctx.service.lancarNoAthos(id, DTO_LANCAR);

    await esperarErro(ctx.service.lancarNoAthos(id, DTO_LANCAR), "JA_LANCADA_NO_ATHOS", 409);

    expect(ctx.athosOrcamento.criarOrcamentoProposta).toHaveBeenCalledTimes(1);
  });

  it("duas chamadas simultaneas resultam em UM so criarOrcamentoProposta e a segunda recebe 409", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);

    const resultados = await Promise.allSettled([ctx.service.lancarNoAthos(id, DTO_LANCAR), ctx.service.lancarNoAthos(id, DTO_LANCAR)]);

    expect(ctx.athosOrcamento.criarOrcamentoProposta).toHaveBeenCalledTimes(1);
    const ok = resultados.filter((r) => r.status === "fulfilled");
    const falhas = resultados.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(falhas).toHaveLength(1);
    expect(falhas[0].reason).toBeInstanceOf(PropostaError);
    expect(falhas[0].reason.getStatus()).toBe(409);
    expect(["LANCAMENTO_EM_ANDAMENTO", "JA_LANCADA_NO_ATHOS"]).toContain(falhas[0].reason.codigo);
    expect(linha(ctx, id).idorcamentoAthos).toBe(888);
  });
});

/** Estado que nenhum erro do Athos pode alterar: a proposta continua emitida, com numero, PDF e snapshot. */
function instantaneoEmitido(ctx: Ctx, id: string) {
  const p = linha(ctx, id);
  return {
    status: p.status,
    numeroProposta: p.numeroProposta,
    enviadaEm: p.enviadaEm,
    totalValor: p.totalValor,
    pdfSnapshot: p.pdfSnapshot,
    pdfObjectName: p.pdfObjectName,
  };
}

const ACHADO_NO_REF = { idorcamento: 888, senhabalcao: 99, data: "2026-11-28", hora: "11:00:00", valorTotal: "7.00" };

/** Falha o Prisma so na finalizacao do lancamento (updateMany que grava idorcamentoAthos), simulando queda local depois do COMMIT. */
function falharFinalizacao(ctx: Ctx) {
  const original = ctx.prisma.proposta.updateMany.bind(ctx.prisma.proposta);
  return jest.spyOn(ctx.prisma.proposta, "updateMany").mockImplementation((async (args: any) => {
    if (args?.data?.idorcamentoAthos !== undefined) throw new Error("conexao com o banco local perdida");
    return original(args);
  }) as any);
}

/** So Date e simulado: promessas e filas continuam reais. */
function relogioControlavel(agora: Date) {
  jest.useFakeTimers({
    now: agora,
    doNotFake: ["nextTick", "setImmediate", "clearImmediate", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "queueMicrotask", "performance", "hrtime"],
  });
}

describe("PropostasService.lancarNoAthos - erro definitivo do Athos (T-55-33)", () => {
  it.each([
    ["CLIENTE_INEXISTENTE", 422],
    ["PRODUTO_INATIVO", 422],
    ["PRODUTO_INEXISTENTE", 422],
    ["VALOR_INVALIDO", 422],
    ["VALOR_FORA_DO_LIMITE", 422],
    ["QUANTIDADE_FRACIONADA", 422],
    ["FORMA_PAGAMENTO_INVALIDA", 500],
    ["PERMISSAO_NEGADA", 500],
    ["CONFIG_INVALIDA", 500],
  ] as const)("%s repassa o erro, libera a reserva e a proposta segue ENVIADA com snapshot e numero intactos", async (codigo, status) => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    const antes = instantaneoEmitido(ctx, id);
    const erro = new OrcamentoAthosError(codigo, "falha definitiva", status);
    ctx.athosOrcamento.criarOrcamentoProposta.mockRejectedValueOnce(erro);

    await expect(ctx.service.lancarNoAthos(id, DTO_LANCAR)).rejects.toBe(erro);

    expect(linha(ctx, id).lancandoAthosEm).toBeNull();
    expect(linha(ctx, id).idorcamentoAthos).toBeNull();
    expect(instantaneoEmitido(ctx, id)).toEqual(antes);
    expect(antes.status).toBe("ENVIADA");
    expect(ctx.athosOrcamento.buscarOrcamentoPorRefProposta).not.toHaveBeenCalled();
    expect(ctx.propostasPdf.gerarOficial).not.toHaveBeenCalled();
    expect(ctx.propostasPdf.capturarSnapshot).not.toHaveBeenCalled();
  });

  it("depois do erro definitivo o lancamento pode ser tentado de novo", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    ctx.athosOrcamento.criarOrcamentoProposta.mockRejectedValueOnce(new OrcamentoAthosError("PRODUTO_INATIVO", "inativo", 422));
    await expect(ctx.service.lancarNoAthos(id, DTO_LANCAR)).rejects.toBeInstanceOf(OrcamentoAthosError);

    const resposta = await ctx.service.lancarNoAthos(id, DTO_LANCAR);

    expect(resposta).toMatchObject({ id, status: "ENVIADA", idorcamentoAthos: 888 });
    expect(ctx.athosOrcamento.criarOrcamentoProposta).toHaveBeenCalledTimes(2);
  });
});

describe("PropostasService.lancarNoAthos - erro ambiguo do Athos (Pitfall 10)", () => {
  const ambiguos: Array<[string, () => unknown]> = [
    ["ERRO_BANCO", () => new OrcamentoAthosError("ERRO_BANCO", "timeout", 500)],
    ["ATHOS_INDISPONIVEL", () => new OrcamentoAthosError("ATHOS_INDISPONIVEL", "queda", 503)],
    ["erro generico", () => new Error("socket hang up")],
  ];

  it.each(ambiguos)("%s com orcamento achado pelo ref: finaliza sem novo INSERT e grava o orcamento achado", async (_nome, fabricar) => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    const antes = instantaneoEmitido(ctx, id);
    ctx.athosOrcamento.criarOrcamentoProposta.mockRejectedValueOnce(fabricar());
    ctx.athosOrcamento.buscarOrcamentoPorRefProposta.mockResolvedValueOnce(ACHADO_NO_REF);

    const resposta = await ctx.service.lancarNoAthos(id, DTO_LANCAR);

    expect(ctx.athosOrcamento.buscarOrcamentoPorRefProposta).toHaveBeenCalledWith(refDoOrcamento(id));
    expect(ctx.athosOrcamento.criarOrcamentoProposta).toHaveBeenCalledTimes(1);
    expect(resposta).toMatchObject({ id, status: "ENVIADA", idorcamentoAthos: 888, senhaBalcao: 99, pdfDisponivel: true });
    expect(linha(ctx, id)).toMatchObject({ idorcamentoAthos: 888, senhaBalcao: 99, athosData: "2026-11-28", athosHora: "11:00:00", lancandoAthosEm: null });
    expect(instantaneoEmitido(ctx, id)).toEqual(antes);
    expect(ctx.propostasPdf.gerarOficial).not.toHaveBeenCalled();
  });

  it.each(ambiguos)("%s sem orcamento no Athos: libera a reserva e repassa o erro original", async (_nome, fabricar) => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    const antes = instantaneoEmitido(ctx, id);
    const erro = fabricar();
    ctx.athosOrcamento.criarOrcamentoProposta.mockRejectedValueOnce(erro);
    ctx.athosOrcamento.buscarOrcamentoPorRefProposta.mockResolvedValueOnce(null);

    await expect(ctx.service.lancarNoAthos(id, DTO_LANCAR)).rejects.toBe(erro);

    expect(linha(ctx, id).lancandoAthosEm).toBeNull();
    expect(linha(ctx, id).idorcamentoAthos).toBeNull();
    expect(instantaneoEmitido(ctx, id)).toEqual(antes);
    expect(ctx.athosOrcamento.criarOrcamentoProposta).toHaveBeenCalledTimes(1);
  });

  it("consulta por ref tambem falhando mantem a reserva, responde 409 pedindo para recuperar e preserva status e snapshot", async () => {
    jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    const antes = instantaneoEmitido(ctx, id);
    ctx.athosOrcamento.criarOrcamentoProposta.mockRejectedValueOnce(new OrcamentoAthosError("ATHOS_INDISPONIVEL", "queda", 503));
    ctx.athosOrcamento.buscarOrcamentoPorRefProposta.mockRejectedValueOnce(new Error("sem conexao"));

    const erro = await esperarErro(ctx.service.lancarNoAthos(id, DTO_LANCAR), "LANCAMENTO_EM_ANDAMENTO", 409);

    expect(mensagem(erro)).toMatch(/recuper/i);
    expect(linha(ctx, id).lancandoAthosEm).toBeInstanceOf(Date);
    expect(linha(ctx, id).idorcamentoAthos).toBeNull();
    expect(instantaneoEmitido(ctx, id)).toEqual(antes);
  });
});

describe("PropostasService.lancarNoAthos - orfao e recuperacao (D-07, T-55-32, T-55-62)", () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it("falha local depois do COMMIT mantem a reserva, o erro cita o numero e o log traz o numero e o ref", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    const antes = instantaneoEmitido(ctx, id);
    const logErro = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    falharFinalizacao(ctx);

    const erro = await esperarErro(ctx.service.lancarNoAthos(id, DTO_LANCAR), "LANCAMENTO_EM_ANDAMENTO", 409);

    expect(mensagem(erro)).toContain("888");
    expect(mensagem(erro)).toMatch(/recuper/i);
    expect(linha(ctx, id).lancandoAthosEm).toBeInstanceOf(Date);
    expect(linha(ctx, id).idorcamentoAthos).toBeNull();
    expect(instantaneoEmitido(ctx, id)).toEqual(antes);
    const logado = logErro.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logado).toContain("888");
    expect(logado).toContain(refDoOrcamento(id));
    expect(ctx.propostasPdf.gerarOficial).not.toHaveBeenCalled();
  });

  it("finalizacao que nao atualiza nenhuma linha tambem mantem a reserva e cita o numero", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const original = ctx.prisma.proposta.updateMany.bind(ctx.prisma.proposta);
    jest.spyOn(ctx.prisma.proposta, "updateMany").mockImplementation((async (args: any) => {
      if (args?.data?.idorcamentoAthos !== undefined) return { count: 0 };
      return original(args);
    }) as any);

    const erro = await esperarErro(ctx.service.lancarNoAthos(id, DTO_LANCAR), "LANCAMENTO_EM_ANDAMENTO", 409);

    expect(mensagem(erro)).toContain("888");
    expect(linha(ctx, id).lancandoAthosEm).toBeInstanceOf(Date);
  });

  it("recuperar antes de 120 s responde 409 e nao consulta o Athos", async () => {
    const t0 = new Date("2026-11-28T12:00:00Z");
    relogioControlavel(t0);
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    falharFinalizacao(ctx);
    await esperarErro(ctx.service.lancarNoAthos(id, DTO_LANCAR), "LANCAMENTO_EM_ANDAMENTO", 409);

    jest.setSystemTime(new Date(t0.getTime() + 119_000));
    await esperarErro(ctx.service.recuperarLancamento(id), "LANCAMENTO_EM_ANDAMENTO", 409);

    expect(ctx.athosOrcamento.buscarOrcamentoPorRefProposta).not.toHaveBeenCalled();
    expect(linha(ctx, id).lancandoAthosEm).toBeInstanceOf(Date);
  });

  it("recuperar depois de 121 s acha o orcamento pelo ref e finaliza sem novo INSERT, sem tocar o PDF", async () => {
    const t0 = new Date("2026-11-28T12:00:00Z");
    relogioControlavel(t0);
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    const antes = instantaneoEmitido(ctx, id);
    jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const falha = falharFinalizacao(ctx);
    await esperarErro(ctx.service.lancarNoAthos(id, DTO_LANCAR), "LANCAMENTO_EM_ANDAMENTO", 409);
    falha.mockRestore();

    jest.setSystemTime(new Date(t0.getTime() + 121_000));
    ctx.athosOrcamento.buscarOrcamentoPorRefProposta.mockResolvedValueOnce({ ...ACHADO_NO_REF, idorcamento: 888, senhabalcao: 4321 });
    const resposta = (await ctx.service.recuperarLancamento(id)) as any;

    expect(ctx.athosOrcamento.buscarOrcamentoPorRefProposta).toHaveBeenCalledWith(refDoOrcamento(id));
    expect(resposta).toMatchObject({ id, status: "ENVIADA", idorcamentoAthos: 888, senhaBalcao: 4321, pdfDisponivel: true });
    expect(linha(ctx, id)).toMatchObject({ idorcamentoAthos: 888, lancandoAthosEm: null });
    expect(instantaneoEmitido(ctx, id)).toEqual(antes);
    expect(ctx.athosOrcamento.criarOrcamentoProposta).toHaveBeenCalledTimes(1);
    expect(ctx.propostasPdf.gerarOficial).not.toHaveBeenCalled();
    expect(ctx.propostasPdf.capturarSnapshot).not.toHaveBeenCalled();
  });

  it("recuperar sem orcamento no Athos libera a reserva (liberada true) e a proposta segue ENVIADA com PDF e numero", async () => {
    const t0 = new Date("2026-11-28T12:00:00Z");
    relogioControlavel(t0);
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    const antes = instantaneoEmitido(ctx, id);
    jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const falha = falharFinalizacao(ctx);
    await esperarErro(ctx.service.lancarNoAthos(id, DTO_LANCAR), "LANCAMENTO_EM_ANDAMENTO", 409);
    falha.mockRestore();

    jest.setSystemTime(new Date(t0.getTime() + 121_000));
    ctx.athosOrcamento.buscarOrcamentoPorRefProposta.mockResolvedValueOnce(null);
    const resposta = (await ctx.service.recuperarLancamento(id)) as any;

    expect(resposta).toMatchObject({ id, status: "ENVIADA", liberada: true });
    expect(resposta.mensagem).toMatch(/lancar de novo/);
    expect(linha(ctx, id).lancandoAthosEm).toBeNull();
    expect(linha(ctx, id).idorcamentoAthos).toBeNull();
    expect(instantaneoEmitido(ctx, id)).toEqual(antes);
    expect(antes.numeroProposta).toBe(1);
    expect(antes.pdfObjectName).toBe("propostas/P-0001.pdf");
    expect(ctx.athosOrcamento.criarOrcamentoProposta).toHaveBeenCalledTimes(1);
    expect(ctx.propostasPdf.gerarOficial).not.toHaveBeenCalled();
  });

  it("liberada a reserva, lancar de novo funciona", async () => {
    const t0 = new Date("2026-11-28T12:00:00Z");
    relogioControlavel(t0);
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const falha = falharFinalizacao(ctx);
    await esperarErro(ctx.service.lancarNoAthos(id, DTO_LANCAR), "LANCAMENTO_EM_ANDAMENTO", 409);
    falha.mockRestore();
    jest.setSystemTime(new Date(t0.getTime() + 121_000));
    ctx.athosOrcamento.buscarOrcamentoPorRefProposta.mockResolvedValueOnce(null);
    await ctx.service.recuperarLancamento(id);

    const resposta = await ctx.service.lancarNoAthos(id, DTO_LANCAR);

    expect(resposta).toMatchObject({ idorcamentoAthos: 888 });
    expect(ctx.athosOrcamento.criarOrcamentoProposta).toHaveBeenCalledTimes(2);
  });

  it("recuperar proposta ENVIADA sem reserva responde 409 TRANSICAO_INVALIDA sem consultar o Athos", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);

    await esperarErro(ctx.service.recuperarLancamento(id), "TRANSICAO_INVALIDA", 409);

    expect(ctx.athosOrcamento.buscarOrcamentoPorRefProposta).not.toHaveBeenCalled();
  });

  it("recuperar proposta ja lancada (sem reserva) responde 409 TRANSICAO_INVALIDA", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    await ctx.service.lancarNoAthos(id, DTO_LANCAR);

    await esperarErro(ctx.service.recuperarLancamento(id), "TRANSICAO_INVALIDA", 409);

    expect(ctx.athosOrcamento.buscarOrcamentoPorRefProposta).not.toHaveBeenCalled();
  });
});

describe("calcularDisponibilidadeLancamento e disponibilidade no detalhe (D-02)", () => {
  const MOTIVO_CLIENTE = "Associe um cliente do Athos a proposta.";

  it("ENVIADA numerada com cliente e itens do Athos: disponivel true e motivos vazio", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);

    const detalhe = await ctx.service.obter(id);

    expect(detalhe.lancarNoAthos).toEqual({ disponivel: true, motivos: [] });
    expect(detalhe.lancamentoAthosEmAndamento).toBe(false);
  });

  it("RASCUNHO: nao disponivel, pede para gerar antes", async () => {
    const ctx = criarContexto();
    const criada = await ctx.prisma.proposta.create({ data: { idclienteAthos: 5, totalValor: "7.00" } });
    await semearItem(ctx, criada.id, 1);

    const detalhe = await ctx.service.obter(criada.id);

    expect(detalhe.lancarNoAthos).toEqual({ disponivel: false, motivos: ["Gere a proposta antes de lancar no Athos."] });
  });

  it.each(["FECHADA", "CANCELADA"])("%s: so propostas enviadas podem ser lancadas", async (status) => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    linha(ctx, id).status = status;

    const detalhe = await ctx.service.obter(id);

    expect(detalhe.lancarNoAthos).toEqual({ disponivel: false, motivos: ["So propostas enviadas podem ser lancadas no Athos."] });
  });

  it("LANCANDO legada: orienta a usar Recuperar lancamento", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    linha(ctx, id).status = "LANCANDO";

    const detalhe = await ctx.service.obter(id);

    expect(detalhe.lancarNoAthos).toEqual({
      disponivel: false,
      motivos: ["Lancamento da versao anterior em andamento: use Recuperar lancamento."],
    });
  });

  it("ENVIADA ja lancada: cita o numero do orcamento", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    await ctx.service.lancarNoAthos(id, DTO_LANCAR);

    const detalhe = await ctx.service.obter(id);

    expect(detalhe.lancarNoAthos).toEqual({ disponivel: false, motivos: ["Ja lancada no Athos (orcamento 888)."] });
    expect(detalhe.lancamentoAthosEmAndamento).toBe(false);
  });

  it("ENVIADA com reserva presa: em andamento true e orienta a recuperar", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    linha(ctx, id).lancandoAthosEm = new Date();

    const detalhe = await ctx.service.obter(id);

    expect(detalhe.lancamentoAthosEmAndamento).toBe(true);
    expect(detalhe.lancarNoAthos).toEqual({
      disponivel: false,
      motivos: ["Lancamento no Athos em andamento: use Recuperar lancamento."],
    });
  });

  it("lancamentoAthosEmAndamento e false com a reserva livre e quando o orcamento ja foi gravado", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    expect((await ctx.service.obter(id)).lancamentoAthosEmAndamento).toBe(false);

    linha(ctx, id).lancandoAthosEm = new Date();
    linha(ctx, id).idorcamentoAthos = 777;
    expect((await ctx.service.obter(id)).lancamentoAthosEmAndamento).toBe(false);
  });

  it("ENVIADA sem cliente do Athos (cliente digitado): motivo de associar o cliente", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx, { cliente: false });

    const detalhe = await ctx.service.obter(id);

    expect(detalhe.lancarNoAthos).toEqual({ disponivel: false, motivos: [MOTIVO_CLIENTE] });
  });

  it("ENVIADA com itens avulsos: motivo cita as linhas avulsas", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx, { itens: [{}, { idproduto: null }, {}, {}, { idproduto: null }] });

    const detalhe = await ctx.service.obter(id);

    expect(detalhe.lancarNoAthos.disponivel).toBe(false);
    expect(detalhe.lancarNoAthos.motivos).toEqual(["Itens sem cadastro no Athos (linhas 2, 5): so itens do Athos podem ser lancados."]);
  });

  it("varios motivos juntos aparecem todos", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx, { cliente: false, itens: [{ idproduto: null }, {}] });

    const detalhe = await ctx.service.obter(id);

    expect(detalhe.lancarNoAthos.disponivel).toBe(false);
    expect(detalhe.lancarNoAthos.motivos).toEqual([
      MOTIVO_CLIENTE,
      "Itens sem cadastro no Athos (linhas 1): so itens do Athos podem ser lancados.",
    ]);
  });

  it("o 422 de lancarNoAthos usa as mesmas frases do detalhe", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx, { cliente: false, itens: [{ idproduto: null }, {}] });
    const { motivos } = (await ctx.service.obter(id)).lancarNoAthos;

    const erro = await esperarErro(ctx.service.lancarNoAthos(id, DTO_LANCAR), "LANCAR_INDISPONIVEL", 422);

    expect(mensagem(erro)).toBe(motivos.join(" "));
  });

  it("a funcao pura confere o status mesmo sem outros motivos", () => {
    expect(calcularDisponibilidadeLancamento({ status: "ENVIADA", idclienteAthos: 5, itens: [{ sequencia: 1, idproduto: 1 }] })).toEqual({
      disponivel: true,
      motivos: [],
    });
    expect(calcularDisponibilidadeLancamento({ status: "FECHADA", idclienteAthos: 5, itens: [{ sequencia: 1, idproduto: 1 }] }).disponivel).toBe(false);
  });

  it("o detalhe continua sem pdfSnapshot", async () => {
    const ctx = criarContexto();
    const id = await propostaEnviada(ctx);
    expect(linha(ctx, id).pdfSnapshot).toBe(SNAPSHOT);

    const detalhe = await ctx.service.obter(id);

    expect(JSON.stringify(detalhe)).not.toContain("pdfSnapshot");
    expect(JSON.stringify(detalhe)).not.toContain(SNAPSHOT.template.source);
  });
});
