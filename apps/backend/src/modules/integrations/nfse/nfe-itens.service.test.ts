/**
 * Fase 61 (plano 61-09): NfeItensService. Prisma em memoria (criarPrismaCotacaoFake) e XML sintetico apenas.
 */
import "reflect-metadata";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { criarPrismaCotacaoFake } from "../../cotacoes/__fixtures__/prisma-cotacao.fake";
import { NfeItensService } from "./nfe-itens.service";

const XML = readFileSync(join(__dirname, "__fixtures__", "nfe-compra-sintetica.xml"), "utf8");
const XML_DTD = `<?xml version="1.0"?><!DOCTYPE a [<!ENTITY x "y">]><a/>`;
const XML_SEM_ITEM = `<nfeProc><NFe><infNFe></infNFe></NFe></nfeProc>`;

let seq = 0;
function chaveFalsa(): string {
  seq += 1;
  return String(seq).padStart(44, "0");
}

function montar() {
  const prisma = criarPrismaCotacaoFake();
  const servico = new NfeItensService(prisma as never);
  const logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
  (servico as any).logger = logger;

  const nota = async (campos: Record<string, unknown> = {}) =>
    prisma.notaEntrada.create({
      data: {
        tipo: "nfe",
        origem: "sefaz",
        chaveAcesso: chaveFalsa(),
        xml: XML,
        xmlCompleto: true,
        dataEmissao: new Date("2026-11-20T13:15:00Z"),
        emitenteDocumento: "11222333000181",
        emitenteNome: "FORNECEDOR TESTE LTDA",
        ...campos,
      },
    });
  return { prisma, servico, logger, nota };
}

describe("NfeItensService.sincronizarNota", () => {
  it("cria um item por det com idprodutoAthos e casamento nulos", async () => {
    const { prisma, servico, nota } = montar();
    const n = await nota();
    const r = await servico.sincronizarNota(n.id);
    expect(r).toEqual({ criados: 4, descartados: 0, motivo: null });
    const itens = await prisma.notaEntradaItem.findMany({ where: { notaEntradaId: n.id }, orderBy: { nItem: "asc" } });
    expect(itens.map((i: any) => i.nItem)).toEqual([1, 2, 3, 4]);
    expect(itens[0]).toMatchObject({
      cProd: "CAN-001",
      cEAN: "7891234567895",
      gtin: "7891234567895",
      vUnCom: "2.5000000000",
      idprodutoAthos: null,
      casamento: null,
    });
    expect(itens[1].gtin).toBeNull();
    expect(itens[1].xProd).toBe("PAPEL A4 & ENVELOPE");
  });

  it("e idempotente: a segunda execucao nao cria nada", async () => {
    const { prisma, servico, nota } = montar();
    const n = await nota();
    await servico.sincronizarNota(n.id);
    const r2 = await servico.sincronizarNota(n.id);
    expect(r2.criados).toBe(0);
    expect(await prisma.notaEntradaItem.count({ where: { notaEntradaId: n.id } })).toBe(4);
  });

  it("nunca sobrescreve idprodutoAthos nem casamento ja confirmados", async () => {
    const { prisma, servico, nota } = montar();
    const n = await nota();
    await servico.sincronizarNota(n.id);
    await prisma.notaEntradaItem.updateMany({
      where: { notaEntradaId: n.id, nItem: 1 },
      data: { idprodutoAthos: 777, casamento: "operador" },
    });
    await servico.sincronizarNota(n.id);
    const [i1] = await prisma.notaEntradaItem.findMany({ where: { notaEntradaId: n.id, nItem: 1 } });
    expect(i1.idprodutoAthos).toBe(777);
    expect(i1.casamento).toBe("operador");
  });

  it("recusa homologacao (sefaz-hom) sem tocar nos itens", async () => {
    const { prisma, servico, nota } = montar();
    const n = await nota({ origem: "sefaz-hom" });
    expect(await servico.sincronizarNota(n.id)).toEqual({ criados: 0, descartados: 0, motivo: "homologacao" });
    expect(await prisma.notaEntradaItem.count({})).toBe(0);
  });

  it("devolve sem_xml para resumo, xml vazio ou nulo", async () => {
    const { servico, nota } = montar();
    const resumo = await nota({ xml: null, xmlCompleto: false });
    const vazio = await nota({ xml: "" });
    const incompleta = await nota({ xmlCompleto: false });
    for (const n of [resumo, vazio, incompleta]) {
      expect((await servico.sincronizarNota(n.id)).motivo).toBe("sem_xml");
    }
  });

  it("devolve nao_nfe e inexistente", async () => {
    const { servico, nota } = montar();
    const nfse = await nota({ tipo: "nfse" });
    expect((await servico.sincronizarNota(nfse.id)).motivo).toBe("nao_nfe");
    expect((await servico.sincronizarNota(99999)).motivo).toBe("inexistente");
  });

  it("XML com DOCTYPE vira xml_invalido sem lancar e sem criar itens", async () => {
    const { prisma, servico, nota } = montar();
    const n = await nota({ xml: XML_DTD });
    expect(await servico.sincronizarNota(n.id)).toEqual({ criados: 0, descartados: 0, motivo: "xml_invalido" });
    expect(await prisma.notaEntradaItem.count({})).toBe(0);
  });

  it("XML sem nenhum item valido devolve sem_itens", async () => {
    const { servico, nota } = montar();
    const n = await nota({ xml: XML_SEM_ITEM });
    expect((await servico.sincronizarNota(n.id)).motivo).toBe("sem_itens");
  });

  it("conta os itens descartados pelo parser", async () => {
    const { servico, nota } = montar();
    const n = await nota({
      xml: `<nfeProc><det nItem="1"><prod><cProd>A</cProd><xProd>A</xProd><qCom>1</qCom><vUnCom>1</vUnCom><vProd>1.00</vProd></prod></det><det nItem="2"><prod><cProd>B</cProd></prod></det></nfeProc>`,
    });
    expect(await servico.sincronizarNota(n.id)).toEqual({ criados: 1, descartados: 1, motivo: null });
  });
});

describe("NfeItensService.sincronizarPorChave", () => {
  it("localiza pela chave de acesso e delega", async () => {
    const { prisma, servico, nota } = montar();
    const n = await nota();
    const r = await servico.sincronizarPorChave(n.chaveAcesso);
    expect(r.criados).toBe(4);
    expect(await prisma.notaEntradaItem.count({ where: { notaEntradaId: n.id } })).toBe(4);
  });

  it("chave desconhecida devolve inexistente", async () => {
    const { servico } = montar();
    expect(await servico.sincronizarPorChave("9".repeat(44))).toEqual({ criados: 0, descartados: 0, motivo: "inexistente" });
  });
});

describe("NfeItensService.sincronizarPendentes", () => {
  it("processa so notas de producao completas, nao canceladas e sem itens", async () => {
    const { prisma, servico, nota } = montar();
    const alvo = await nota();
    await nota({ origem: "sefaz-hom" });
    await nota({ xmlCompleto: false, xml: null });
    await nota({ canceladaEm: new Date("2026-11-21T00:00:00Z") });
    const jaTem = await nota();
    await servico.sincronizarNota(jaTem.id);
    const antes = await prisma.notaEntradaItem.count({});

    const r = await servico.sincronizarPendentes();
    expect(r).toEqual({ notasProcessadas: 1, itensCriados: 4, notasSemItens: 0, notasInvalidas: 0, restantes: 0 });
    expect(await prisma.notaEntradaItem.count({ where: { notaEntradaId: alvo.id } })).toBe(4);
    expect(await prisma.notaEntradaItem.count({})).toBe(antes + 4);
  });

  it("processa a mais recente primeiro e respeita o limite informando restantes", async () => {
    const { prisma, servico, nota } = montar();
    const antiga = await nota({ dataEmissao: new Date("2026-01-01T00:00:00Z") });
    const meio = await nota({ dataEmissao: new Date("2026-06-01T00:00:00Z") });
    const nova = await nota({ dataEmissao: new Date("2026-11-01T00:00:00Z") });

    const r = await servico.sincronizarPendentes({ limite: 2 });
    expect(r.notasProcessadas).toBe(2);
    expect(r.restantes).toBe(1);
    expect(await prisma.notaEntradaItem.count({ where: { notaEntradaId: nova.id } })).toBe(4);
    expect(await prisma.notaEntradaItem.count({ where: { notaEntradaId: meio.id } })).toBe(4);
    expect(await prisma.notaEntradaItem.count({ where: { notaEntradaId: antiga.id } })).toBe(0);
  });

  it("limita o lote a 1..500 e usa 200 por padrao", async () => {
    const { prisma, servico } = montar();
    const espia = jest.spyOn(prisma.notaEntrada, "findMany");
    const takes: number[] = [];
    for (const limite of [undefined, 0, -5, 10_000, 3.9, Number.NaN]) {
      await servico.sincronizarPendentes({ limite });
      takes.push(espia.mock.calls[espia.mock.calls.length - 1][0].take);
    }
    expect(takes).toEqual([200, 1, 1, 500, 3, 200]);
  });

  it("uma nota ruim nao interrompe o lote", async () => {
    const { servico, nota, prisma } = montar();
    const ruim = await nota({ xml: XML_DTD, dataEmissao: new Date("2026-11-30T00:00:00Z") });
    const boa = await nota({ dataEmissao: new Date("2026-11-01T00:00:00Z") });
    const r = await servico.sincronizarPendentes();
    expect(r.notasProcessadas).toBe(2);
    expect(r.notasInvalidas).toBe(1);
    expect(r.itensCriados).toBe(4);
    expect(await prisma.notaEntradaItem.count({ where: { notaEntradaId: boa.id } })).toBe(4);
    expect(await prisma.notaEntradaItem.count({ where: { notaEntradaId: ruim.id } })).toBe(0);
  });

  it("uma excecao na gravacao de uma nota e contada e o lote continua", async () => {
    const { servico, nota, prisma, logger } = montar();
    await nota({ dataEmissao: new Date("2026-11-30T00:00:00Z") });
    await nota({ dataEmissao: new Date("2026-11-01T00:00:00Z") });
    const original = prisma.notaEntradaItem.createMany.bind(prisma.notaEntradaItem);
    let chamadas = 0;
    jest.spyOn(prisma.notaEntradaItem, "createMany").mockImplementation(async (args: any) => {
      chamadas += 1;
      if (chamadas === 1) throw Object.assign(new Error("segredo-do-banco"), { name: "PrismaClientKnownRequestError" });
      return original(args);
    });
    const r = await servico.sincronizarPendentes();
    expect(r.notasInvalidas).toBe(1);
    expect(r.itensCriados).toBe(4);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain("segredo-do-banco");
  });

  it("nota completa sem item valido e contada em notasSemItens e continua pendente", async () => {
    const { servico, nota } = montar();
    await nota({ xml: XML_SEM_ITEM });
    const r = await servico.sincronizarPendentes();
    expect(r).toMatchObject({ notasProcessadas: 1, itensCriados: 0, notasSemItens: 1, notasInvalidas: 0, restantes: 1 });
  });

  it("sem notas (loja sem certificado) devolve zeros", async () => {
    const { servico } = montar();
    expect(await servico.sincronizarPendentes()).toEqual({
      notasProcessadas: 0,
      itensCriados: 0,
      notasSemItens: 0,
      notasInvalidas: 0,
      restantes: 0,
    });
    expect(await servico.cobertura()).toEqual({ totalNfe: 0, completas: 0, comItens: 0, semItens: 0 });
  });
});

describe("NfeItensService.cobertura", () => {
  it("conta notas de producao nao canceladas, completas e com itens", async () => {
    const { servico, nota } = montar();
    const comItens = await nota();
    await servico.sincronizarNota(comItens.id);
    await nota(); // completa sem itens
    await nota({ xmlCompleto: false, xml: null }); // so resumo
    await nota({ origem: "sefaz-hom" }); // homologacao fica fora
    await nota({ canceladaEm: new Date("2026-11-21T00:00:00Z") }); // cancelada fica fora
    await nota({ tipo: "nfse" }); // outro tipo fica fora

    expect(await servico.cobertura()).toEqual({ totalNfe: 3, completas: 2, comItens: 1, semItens: 1 });
  });
});

describe("NfeItensService: logs", () => {
  it("nao registra chave, XML, nome nem documento", async () => {
    const { servico, nota, logger } = montar();
    const n = await nota();
    await nota({ xml: XML_DTD });
    await servico.sincronizarPendentes();
    const tudo = JSON.stringify([logger.log.mock.calls, logger.warn.mock.calls, logger.error.mock.calls]);
    expect(tudo).not.toContain(n.chaveAcesso);
    expect(tudo).not.toContain("FORNECEDOR");
    expect(tudo).not.toContain("11222333000181");
    expect(tudo).not.toContain("<det");
    expect(tudo).not.toContain("PAPEL");
    expect(logger.log).toHaveBeenCalled();
  });
});
