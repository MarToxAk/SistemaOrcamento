/**
 * IT de numeracao da proposta (Fase 56, plano 56-01) contra um Postgres 16 DESCARTAVEL REAL: prova que o
 * UPDATE condicional com `nextval` (status, sequence, unique) funciona no banco de verdade, algo que o Prisma
 * em memoria nao enxerga. So executa com PROPOSTA_IT_PG=1; sem isso (CI) a suite fica em describe.skip.
 *
 * Trava dupla antes de conectar: host 127.0.0.1 ou localhost, porta fora de 5435 (orcamento-postgres) e 5440
 * (athos-teste) e banco diferente de "athos". O servico roda com PropostasService real e Athos/PDF simulados:
 * NENHUM acesso ao Athos.
 *
 * Comando (sobe o container, aplica as migrations, roda este arquivo e remove o container):
 *   bash apps/backend/scripts/validar-numeracao-descartavel.sh
 */
import { PrismaClient } from "@prisma/client";

import { PropostasService } from "./propostas.service";

const rodar = process.env.PROPOSTA_IT_PG === "1" ? describe : describe.skip;

const PORTAS_PROIBIDAS = new Set(["5435", "5440"]);

/** Recusa qualquer URL que nao seja um Postgres descartavel local. */
function urlSegura(url: string | undefined): string {
  if (!url) throw new Error("PROPOSTA_IT_PG_URL ausente: este IT so roda contra o Postgres descartavel.");
  let alvo: URL;
  try {
    alvo = new URL(url);
  } catch {
    throw new Error("PROPOSTA_IT_PG_URL invalida.");
  }
  const banco = alvo.pathname.replace(/^\//, "");
  if (alvo.hostname !== "127.0.0.1" && alvo.hostname !== "localhost") {
    throw new Error(`Host recusado (${alvo.hostname}): somente 127.0.0.1 ou localhost.`);
  }
  if (PORTAS_PROIBIDAS.has(alvo.port)) {
    throw new Error(`Porta recusada (${alvo.port}): nao e o banco descartavel.`);
  }
  if (banco === "athos") {
    throw new Error("Banco 'athos' recusado.");
  }
  return url;
}

const DTO_GERAR = { assinanteNome: "Fulano de Tal", assinanteCargo: "Diretor", confirmar: true as const };

const SNAPSHOT = {
  versao: 1 as const,
  banco: { banco: "Banco Teste", agencia: "0001", conta: "12345-6", titular: "Empresa Teste Ltda", documentoTitular: "00.000.000/0001-00" },
  empresa: { nome: "Empresa Teste Ltda", cnpj: "00.000.000/0001-00", endereco: "Rua Teste, 1" },
  template: { origem: "EMPACOTADO" as const, source: "<html>teste</html>" },
};

rodar("IT Postgres descartavel: numeracao P-NNNN da proposta (56-01)", () => {
  let prisma: PrismaClient;
  let service: PropostasService;
  const criadas: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaClient({ datasourceUrl: urlSegura(process.env.PROPOSTA_IT_PG_URL) });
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
      gerarOficial: jest.fn().mockResolvedValue({ objectName: "propostas/it.pdf" }),
    };
    service = new PropostasService(prisma as any, athosOrcamento as any, athos as any, propostasPdf as any);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.proposta.deleteMany({ where: { id: { in: criadas } } });
      await prisma.$disconnect();
    }
  });

  /** Rascunho com cliente digitado (sem Athos) e um item avulso (idproduto e nomeAthos nulos): 2 x 3,50 = 7,00. */
  async function criarRascunho(): Promise<string> {
    const p = await prisma.proposta.create({
      data: {
        clienteOverride: { razaoSocial: "ORGAO DIGITADO" },
        totalValor: "7.00",
        itens: {
          create: [
            {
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
          ],
        },
      },
    });
    criadas.push(p.id);
    return p.id;
  }

  async function sequenceEstado() {
    const linhas = await prisma.$queryRawUnsafe<Array<{ last_value: bigint; is_called: boolean }>>(
      'SELECT last_value, is_called FROM "Proposta_numeroProposta_seq"',
    );
    return { ultimo: Number(linhas[0].last_value), chamada: linhas[0].is_called };
  }

  it("(a) dois gerar simultaneos em propostas diferentes devolvem numeros 1 e 2 e as duas ficam ENVIADA", async () => {
    const a = await criarRascunho();
    const b = await criarRascunho();

    const [ra, rb] = await Promise.all([service.gerar(a, DTO_GERAR), service.gerar(b, DTO_GERAR)]);

    expect([ra.numeroProposta, rb.numeroProposta].sort()).toEqual([1, 2]);
    expect(new Set([ra.numeroExibicao, rb.numeroExibicao])).toEqual(new Set(["P-0001", "P-0002"]));
    const linhas = await prisma.proposta.findMany({ where: { id: { in: [a, b] } } });
    expect(linhas.map((l) => l.status)).toEqual(["ENVIADA", "ENVIADA"]);
  });

  it("(b) dois gerar simultaneos na MESMA proposta: um resolve e o outro rejeita 409 TRANSICAO_INVALIDA", async () => {
    const id = await criarRascunho();

    const resultados = await Promise.allSettled([service.gerar(id, DTO_GERAR), service.gerar(id, DTO_GERAR)]);

    const ok = resultados.filter((r) => r.status === "fulfilled");
    const falhas = resultados.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(falhas).toHaveLength(1);
    expect(falhas[0].reason.codigo).toBe("TRANSICAO_INVALIDA");
    expect(falhas[0].reason.getStatus()).toBe(409);
    const gravada = await prisma.proposta.findUniqueOrThrow({ where: { id } });
    expect(gravada.status).toBe("ENVIADA");
    expect(gravada.numeroProposta).toBe(3);
  });

  it("(c) a corrida perdida nao queima numero: a sequence foi consumida exatamente 3 vezes", async () => {
    const estado = await sequenceEstado();

    expect(estado).toEqual({ ultimo: 3, chamada: true });
  });

  it("(d) o indice unico rejeita numeroProposta repetido e aceita varias propostas com numeroProposta nulo", async () => {
    const x = await prisma.proposta.create({ data: { numeroProposta: 9001 } });
    criadas.push(x.id);
    await expect(prisma.proposta.create({ data: { numeroProposta: 9001 } })).rejects.toMatchObject({ code: "P2002" });

    const n1 = await prisma.proposta.create({ data: {} });
    const n2 = await prisma.proposta.create({ data: {} });
    criadas.push(n1.id, n2.id);
    expect(n1.numeroProposta).toBeNull();
    expect(n2.numeroProposta).toBeNull();
    // Inserir com numero explicito nao mexe na sequence.
    expect(await sequenceEstado()).toEqual({ ultimo: 3, chamada: true });
  });

  it("(e) enviadaEm e gravado perto de agora e numeroProposta volta como numero (nunca BigInt)", async () => {
    const id = await criarRascunho();
    const antes = Date.now();

    const resposta = await service.gerar(id, DTO_GERAR);

    expect(typeof resposta.numeroProposta).toBe("number");
    expect(typeof resposta.numeroProposta).not.toBe("bigint");
    expect(() => JSON.stringify(resposta)).not.toThrow();
    const gravada = await prisma.proposta.findUniqueOrThrow({ where: { id } });
    expect(gravada.enviadaEm).toBeInstanceOf(Date);
    expect(Math.abs((gravada.enviadaEm as Date).getTime() - antes)).toBeLessThan(60_000);
    expect(gravada.assinanteNome).toBe("Fulano de Tal");
    expect(gravada.pdfObjectName).toBe("propostas/it.pdf");
    expect(gravada.numeroProposta).toBe(resposta.numeroProposta);
  });
});
