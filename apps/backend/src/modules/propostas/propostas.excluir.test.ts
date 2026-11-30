/**
 * Exclusao de proposta: so RASCUNHO ou CANCELADA, sem PDF assinado e sem lancamento no Athos em andamento.
 * Enviada, fechada e lancando nunca. Prisma em memoria: nenhum acesso a banco real.
 */
import { criarPrismaPropostaFake } from "./__fixtures__/prisma-proposta.fake";
import { PropostaError } from "./propostas.errors";
import { PropostasService } from "./propostas.service";

function criarContexto() {
  const prisma = criarPrismaPropostaFake();
  const service = new PropostasService(prisma as any, {} as any, {} as any, {} as any);
  return { prisma, service };
}

async function semear(prisma: ReturnType<typeof criarPrismaPropostaFake>, dados: Record<string, unknown>): Promise<string> {
  const criada: any = await prisma.proposta.create({
    data: {
      ...dados,
      itens: {
        create: [
          { sequencia: 1, nome: "Item A", quantidade: "1", precoBase: "10", precoUnitario: "10", totalLinha: "10" },
          { sequencia: 2, nome: "Item B", quantidade: "2", precoBase: "5", precoUnitario: "5", totalLinha: "10" },
        ],
      },
    },
  });
  return criada.id;
}

async function codigoDoErro(promessa: Promise<unknown>): Promise<string> {
  try {
    await promessa;
  } catch (e) {
    expect(e).toBeInstanceOf(PropostaError);
    return (e as PropostaError).codigo;
  }
  throw new Error("era esperado erro");
}

describe("PropostasService.excluir", () => {
  it.each(["RASCUNHO", "CANCELADA"])("exclui proposta %s sem PDF assinado, com os itens", async (status) => {
    const { prisma, service } = criarContexto();
    const id = await semear(prisma, { status });

    await expect(service.excluir(id)).resolves.toEqual({ id, excluida: true });
    expect(await prisma.proposta.findUnique({ where: { id } })).toBeNull();
    expect(await prisma.propostaItem.findMany({ where: { propostaId: id } })).toHaveLength(0);
  });

  it.each(["ENVIADA", "FECHADA", "LANCANDO"])("recusa excluir proposta %s", async (status) => {
    const { prisma, service } = criarContexto();
    const id = await semear(prisma, { status });

    expect(await codigoDoErro(service.excluir(id))).toBe("EXCLUSAO_NAO_PERMITIDA");
    expect(await prisma.proposta.findUnique({ where: { id } })).not.toBeNull();
  });

  it("recusa excluir proposta com PDF assinado mesmo cancelada", async () => {
    const { prisma, service } = criarContexto();
    const id = await semear(prisma, { status: "CANCELADA", pdfAssinado: true });

    expect(await codigoDoErro(service.excluir(id))).toBe("EXCLUSAO_NAO_PERMITIDA");
    expect(await prisma.proposta.findUnique({ where: { id } })).not.toBeNull();
  });

  it("recusa excluir com lancamento no Athos em andamento", async () => {
    const { prisma, service } = criarContexto();
    const id = await semear(prisma, { status: "CANCELADA", lancandoAthosEm: new Date() });

    expect(await codigoDoErro(service.excluir(id))).toBe("LANCAMENTO_EM_ANDAMENTO");
    expect(await prisma.proposta.findUnique({ where: { id } })).not.toBeNull();
  });

  it("nao exclui se o status mudou entre a leitura e a exclusao", async () => {
    const { prisma, service } = criarContexto();
    const id = await semear(prisma, { status: "RASCUNHO" });
    const original = prisma.proposta.deleteMany;
    prisma.proposta.deleteMany = async (args: any) => {
      await prisma.proposta.updateMany({ where: { id }, data: { status: "ENVIADA" } });
      return original(args);
    };

    expect(await codigoDoErro(service.excluir(id))).toBe("TRANSICAO_INVALIDA");
    expect(await prisma.proposta.findUnique({ where: { id } })).not.toBeNull();
  });

  it("proposta inexistente devolve PROPOSTA_NAO_ENCONTRADA", async () => {
    const { service } = criarContexto();
    expect(await codigoDoErro(service.excluir("00000000-0000-4000-8000-000000000000"))).toBe("PROPOSTA_NAO_ENCONTRADA");
  });
});
