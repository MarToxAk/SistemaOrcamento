/**
 * Fase 61 (plano 61-09, D-08): grava os itens (NotaEntradaItem) das NF-e de compra a partir do XML completo ja
 * guardado pela Fase 60 (NotaEntrada tipo nfe, origem sefaz, xmlCompleto true).
 *
 * - Escrita idempotente: createMany com skipDuplicates sobre a unica (notaEntradaId, nItem); uma nova sincronizacao
 *   nunca sobrescreve idprodutoAthos/casamento ja confirmados pelo operador.
 * - Notas de homologacao (origem "sefaz-hom") nunca sao lidas: nao tem preco real.
 * - A loja Box, que ainda nao tem certificado, simplesmente tem zero notas: todos os metodos devolvem zeros (D-20).
 * - Logs carregam so contagens e nome do erro: nunca XML, chave de acesso, nome ou documento.
 */
import { Injectable, Logger } from "@nestjs/common";

import { PrismaService } from "../../database/prisma.service";
import { extrairItensNfe } from "./nfe-item-parser.util";

export type MotivoSincronizacao = "sem_xml" | "homologacao" | "nao_nfe" | "inexistente" | "xml_invalido" | "sem_itens";

export interface ResultadoSincronizacaoNota {
  criados: number;
  descartados: number;
  motivo: MotivoSincronizacao | null;
}

export interface ResultadoSincronizacaoPendentes {
  notasProcessadas: number;
  itensCriados: number;
  notasSemItens: number;
  notasInvalidas: number;
  restantes: number;
}

export interface CoberturaItensNfe {
  totalNfe: number;
  completas: number;
  comItens: number;
  semItens: number;
}

const ORIGEM_PRODUCAO = "sefaz";
const LOTE_GRAVACAO = 500;
export const LIMITE_PADRAO_PENDENTES = 200;
export const LIMITE_MAXIMO_PENDENTES = 500;

function limiteSeguro(limite: number | undefined): number {
  if (typeof limite !== "number" || !Number.isFinite(limite)) return LIMITE_PADRAO_PENDENTES;
  return Math.min(LIMITE_MAXIMO_PENDENTES, Math.max(1, Math.trunc(limite)));
}

function nomeDoErro(err: unknown): string {
  const nome = (err as { name?: unknown } | null)?.name;
  return typeof nome === "string" && /^[A-Za-z0-9_]{1,60}$/.test(nome) ? nome : "Error";
}

@Injectable()
export class NfeItensService {
  private readonly logger = new Logger(NfeItensService.name);

  constructor(private readonly prisma: PrismaService) {}

  async sincronizarNota(notaEntradaId: number): Promise<ResultadoSincronizacaoNota> {
    const nota = await this.prisma.notaEntrada.findUnique({
      where: { id: notaEntradaId },
      select: { id: true, tipo: true, origem: true, xmlCompleto: true, xml: true },
    });
    if (!nota) return { criados: 0, descartados: 0, motivo: "inexistente" };
    if (nota.tipo !== "nfe") return { criados: 0, descartados: 0, motivo: "nao_nfe" };
    // homologacao (sefaz-hom) nunca gera itens: so a origem de producao
    if (nota.origem !== ORIGEM_PRODUCAO) return { criados: 0, descartados: 0, motivo: "homologacao" };
    if (!nota.xmlCompleto || typeof nota.xml !== "string" || nota.xml === "") {
      return { criados: 0, descartados: 0, motivo: "sem_xml" };
    }

    const parsed = extrairItensNfe(nota.xml);
    if (!parsed.ok) return { criados: 0, descartados: 0, motivo: "xml_invalido" };
    if (parsed.itens.length === 0) return { criados: 0, descartados: parsed.totalDescartados, motivo: "sem_itens" };

    let criados = 0;
    for (let i = 0; i < parsed.itens.length; i += LOTE_GRAVACAO) {
      const data = parsed.itens.slice(i, i + LOTE_GRAVACAO).map((it) => ({
        notaEntradaId: nota.id,
        nItem: it.nItem,
        cProd: it.cProd,
        cEAN: it.cEAN,
        cEANTrib: it.cEANTrib,
        gtin: it.gtin,
        xProd: it.xProd,
        ncm: it.ncm,
        cfop: it.cfop,
        uCom: it.uCom === "" ? null : it.uCom,
        qCom: it.qCom,
        vUnCom: it.vUnCom,
        vProd: it.vProd,
        vDesc: it.vDesc,
        idprodutoAthos: null,
        casamento: null,
      }));
      const r = await this.prisma.notaEntradaItem.createMany({ data, skipDuplicates: true });
      criados += r.count;
    }
    return { criados, descartados: parsed.totalDescartados, motivo: null };
  }

  async sincronizarPorChave(chave: string): Promise<ResultadoSincronizacaoNota> {
    const nota = await this.prisma.notaEntrada.findUnique({ where: { chaveAcesso: chave }, select: { id: true } });
    if (!nota) return { criados: 0, descartados: 0, motivo: "inexistente" };
    return this.sincronizarNota(nota.id);
  }

  /** Reprocessa notas de producao com XML completo que ainda nao tem itens (historico anterior a esta fase). */
  async sincronizarPendentes(opcoes: { limite?: number } = {}): Promise<ResultadoSincronizacaoPendentes> {
    const limite = limiteSeguro(opcoes.limite);
    const where = {
      tipo: "nfe",
      origem: ORIGEM_PRODUCAO,
      xmlCompleto: true,
      canceladaEm: null,
      itens: { none: {} },
    };
    const notas: { id: number }[] = await this.prisma.notaEntrada.findMany({
      where,
      orderBy: { dataEmissao: "desc" },
      take: limite,
      select: { id: true },
    });

    const resumo: ResultadoSincronizacaoPendentes = {
      notasProcessadas: 0,
      itensCriados: 0,
      notasSemItens: 0,
      notasInvalidas: 0,
      restantes: 0,
    };
    for (const { id } of notas) {
      resumo.notasProcessadas += 1;
      try {
        const r = await this.sincronizarNota(id);
        resumo.itensCriados += r.criados;
        if (r.motivo === "xml_invalido") resumo.notasInvalidas += 1;
        else if (r.motivo === "sem_itens") resumo.notasSemItens += 1;
      } catch (err) {
        resumo.notasInvalidas += 1;
        this.logger.warn(`Itens NF-e: falha ao sincronizar uma nota (${nomeDoErro(err)}).`);
      }
    }
    resumo.restantes = await this.prisma.notaEntrada.count({ where });
    this.logger.log(
      `Itens NF-e: processadas=${resumo.notasProcessadas} itens=${resumo.itensCriados} semItens=${resumo.notasSemItens} ` +
        `invalidas=${resumo.notasInvalidas} restantes=${resumo.restantes}.`,
    );
    return resumo;
  }

  /** Cobertura sobre as notas de producao nao canceladas: quantas tem XML completo e quantas ja tem itens. */
  async cobertura(): Promise<CoberturaItensNfe> {
    const base = { tipo: "nfe", origem: ORIGEM_PRODUCAO, canceladaEm: null };
    const [totalNfe, completas, comItens] = await Promise.all([
      this.prisma.notaEntrada.count({ where: base }),
      this.prisma.notaEntrada.count({ where: { ...base, xmlCompleto: true } }),
      this.prisma.notaEntrada.count({ where: { ...base, xmlCompleto: true, itens: { some: {} } } }),
    ]);
    return { totalNfe, completas, comItens, semItens: Math.max(0, completas - comItens) };
  }
}
