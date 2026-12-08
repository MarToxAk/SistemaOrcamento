import { Injectable, Logger } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { AthosComprasService } from "../integrations/athos/athos-compras.service";
import { OrcamentoAthosError } from "../integrations/athos/athos-orcamento.service";
import { normalizarGtin } from "../integrations/nfse/nfe-item-parser.util";
import { NfeItensService } from "../integrations/nfse/nfe-itens.service";
import type { CoberturaItensNfe, ResultadoSincronizacaoPendentes } from "../integrations/nfse/nfe-itens.service";
import { decidirCasamento, itemCasaComLinha, palavrasCandidatas } from "./cotacao-casamento.util";
import { diaBrasilia } from "./cotacao-ultimo-preco.util";
import type { UltimoPrecoFonte } from "./cotacao-ultimo-preco.util";
import { CotacaoError } from "./cotacoes.errors";
import { normalizarDocumento } from "./fornecedor-registro.service";

/**
 * Casamento das linhas de NF-e com produtos do Athos (Fase 61, plano 61-12; D-10, COT-07).
 *
 * - Automatico: so pela escada de decidirCasamento (GTIN unico, memoria de codigo do fornecedor, referencia unica).
 *   NUNCA pelo nome do produto. GTIN ou referencia ambiguos ficam sem casamento.
 * - Manual: o operador confirma (vincular); a confirmacao vira memoria em ProdutoFornecedorReferencia, tabela DESTE
 *   sistema. O Athos nunca e escrito: este servico depende apenas de metodos de leitura de AthosComprasService.
 * - Privacidade: nenhum nome, documento ou telefone de fornecedor vai para o log; so contagens.
 */

export const LIMITE_CASAMENTO_PADRAO = 300;
export const LIMITE_CASAMENTO_MAXIMO = 500;
export const MAX_FORNECEDORES_POR_CASAMENTO = 40;
export const MAX_CANDIDATOS = 20;
/** Teto de linhas de NF-e lidas por consulta (T-61-54). */
export const MAX_LINHAS_NFE = 3000;

const CANDIDATOS_LEITURA = 200;
const ORIGEM_PRODUCAO = "sefaz";
const NOTA_PRODUCAO = { tipo: "nfe", origem: ORIGEM_PRODUCAO, canceladaEm: null };
const SELECT_NOTA = {
  tipo: true,
  origem: true,
  canceladaEm: true,
  xmlCompleto: true,
  dataEmissao: true,
  numero: true,
  emitenteDocumento: true,
  emitenteNome: true,
};

// ---------------------------------------------------------------------------
// Ajudantes compartilhados com CotacaoPrecosService e CotacaoSugestaoService
// ---------------------------------------------------------------------------

/** Texto decimal exato de um valor do Prisma (Decimal), numero ou texto; null quando nao e numerico. */
export function textoDecimal(valor: unknown, casas: number): string | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === "object" && typeof (valor as { toFixed?: unknown }).toFixed === "function") {
    return (valor as { toFixed(n: number): string }).toFixed(casas);
  }
  const t = String(valor).trim();
  return /^\d+(\.\d+)?$/.test(t) ? t : null;
}

export interface ItemParaPrecos {
  id: string;
  codigo: string;
  sequencia: number;
  nome: string;
  unidade: string | null;
  idprodutoAthos: number | null;
  codigoBarra: string | null;
}

export interface LinhaNfeCarregada {
  id: string;
  cProd: string;
  gtin: string | null;
  idprodutoAthos: number | null;
  uCom: string | null;
  vUnCom: string;
  /** YYYY-MM-DD em America/Sao_Paulo. */
  dia: string;
  numeroNota: string | null;
  emitenteDocumento: string | null;
  emitenteNome: string | null;
}

/** Cotacao existente ou 404. */
export async function exigirCotacao(prisma: PrismaService, cotacaoId: string): Promise<void> {
  const cotacao = await prisma.cotacao.findUnique({ where: { id: cotacaoId }, select: { id: true } });
  if (!cotacao) throw new CotacaoError("COTACAO_NAO_ENCONTRADA", "Cotacao nao encontrada.", 404);
}

/** Itens da cotacao na ordem de insercao. */
export async function carregarItens(prisma: PrismaService, cotacaoId: string): Promise<ItemParaPrecos[]> {
  const itens: ItemParaPrecos[] = await prisma.cotacaoItem.findMany({
    where: { cotacaoId },
    orderBy: { sequencia: "asc" },
  });
  return itens.map((i) => ({
    id: i.id,
    codigo: i.codigo,
    sequencia: i.sequencia,
    nome: i.nome,
    unidade: i.unidade ?? null,
    idprodutoAthos: i.idprodutoAthos ?? null,
    codigoBarra: i.codigoBarra ?? null,
  }));
}

/**
 * Linhas de NF-e de compra que podem valer para algum dos itens: mesmo produto do Athos ou mesmo GTIN. A consulta
 * usa so igualdade/IN; as condicoes de origem (producao), nao cancelada e XML completo sao conferidas em codigo.
 * A nota e lida sem o XML (select).
 */
export async function carregarLinhasNfe(
  prisma: PrismaService,
  itens: readonly Pick<ItemParaPrecos, "idprodutoAthos" | "codigoBarra">[],
): Promise<LinhaNfeCarregada[]> {
  const ids = [...new Set(itens.map((i) => i.idprodutoAthos).filter((v): v is number => v !== null))];
  const gtins = [...new Set(itens.map((i) => normalizarGtin(i.codigoBarra)).filter((v): v is string => v !== null))];
  const ou: Record<string, unknown>[] = [];
  if (ids.length > 0) ou.push({ idprodutoAthos: { in: ids } });
  if (gtins.length > 0) ou.push({ gtin: { in: gtins } });
  if (ou.length === 0) return [];

  const linhas: Array<Record<string, any>> = await prisma.notaEntradaItem.findMany({
    where: { OR: ou },
    include: { nota: { select: SELECT_NOTA } },
    orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
    take: MAX_LINHAS_NFE,
  });

  const saida: LinhaNfeCarregada[] = [];
  for (const l of linhas) {
    const nota = l.nota;
    if (!nota || nota.tipo !== "nfe" || nota.origem !== ORIGEM_PRODUCAO) continue;
    if (nota.canceladaEm !== null && nota.canceladaEm !== undefined) continue;
    if (nota.xmlCompleto !== true) continue;
    const dia = diaBrasilia(nota.dataEmissao);
    const preco = textoDecimal(l.vUnCom, 10);
    if (dia === null || preco === null) continue;
    saida.push({
      id: String(l.id),
      cProd: String(l.cProd),
      gtin: l.gtin ?? null,
      idprodutoAthos: l.idprodutoAthos ?? null,
      uCom: l.uCom ?? null,
      vUnCom: preco,
      dia,
      numeroNota: nota.numero ?? null,
      emitenteDocumento: nota.emitenteDocumento ?? null,
      emitenteNome: nota.emitenteNome ?? null,
    });
  }
  return saida;
}

/** Linhas que valem para o item (mesmo produto ou mesmo GTIN sem produto confirmado para outro). */
export function linhasDoItem(item: ItemParaPrecos, linhas: readonly LinhaNfeCarregada[]): LinhaNfeCarregada[] {
  return linhas.filter((l) => itemCasaComLinha(item, { idprodutoAthos: l.idprodutoAthos, gtin: l.gtin }));
}

/** A linha mais recente por dia; no empate, o maior id de linha (ordem estavel). */
export function maisRecente(linhas: readonly LinhaNfeCarregada[]): LinhaNfeCarregada | null {
  let melhor: LinhaNfeCarregada | null = null;
  for (const l of linhas) {
    if (melhor === null || l.dia > melhor.dia || (l.dia === melhor.dia && l.id > melhor.id)) melhor = l;
  }
  return melhor;
}

export function linhaComoFonte(l: LinhaNfeCarregada): UltimoPrecoFonte {
  return {
    fonte: "nfe",
    preco: l.vUnCom,
    unidade: l.uCom,
    dia: l.dia,
    fornecedorNome: l.emitenteNome,
    fornecedorDocumento: l.emitenteDocumento,
    numeroNota: l.numeroNota,
  };
}

function limiteSeguro(limite: number | undefined): number {
  if (typeof limite !== "number" || !Number.isFinite(limite)) return LIMITE_CASAMENTO_PADRAO;
  return Math.min(LIMITE_CASAMENTO_MAXIMO, Math.max(1, Math.trunc(limite)));
}

// ---------------------------------------------------------------------------
// Servico
// ---------------------------------------------------------------------------

export interface ResultadoCasamento {
  avaliadas: number;
  porEan: number;
  porMemoria: number;
  porReferencia: number;
  ambiguas: number;
  semCasamento: number;
  athosIndisponivel: boolean;
}

export interface ResultadoSincronizacaoTudo {
  itens: ResultadoSincronizacaoPendentes;
  casamento: ResultadoCasamento;
  cobertura: CoberturaItensNfe;
}

/** Notas processadas por sincronizacao (T-61-54). */
export const LIMITE_NOTAS_POR_SINCRONIZACAO = 200;

export interface CandidatoNfe {
  notaEntradaItemId: string;
  emitenteNome: string | null;
  emitenteDocumento: string | null;
  cProd: string;
  xProd: string;
  uCom: string | null;
  vUnCom: string;
  dataEmissao: string | null;
  gtin: string | null;
}

export interface ResultadoCandidatos {
  itemId: string;
  itemCodigo: string;
  palavras: string[];
  candidatos: CandidatoNfe[];
}

@Injectable()
export class CotacaoCasamentoService {
  private readonly logger = new Logger(CotacaoCasamentoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly athos: AthosComprasService,
    private readonly nfeItens: NfeItensService,
  ) {}

  /**
   * Le os itens das NF-e que ainda nao tem itens, casa as linhas sem produto e devolve a cobertura. Um Athos fora
   * do ar nao derruba a rota: casamento.athosIndisponivel fica true.
   */
  async sincronizarTudo(opcoes: { reprocessar?: boolean } = {}): Promise<ResultadoSincronizacaoTudo> {
    const itens = await this.nfeItens.sincronizarPendentes({ limite: LIMITE_NOTAS_POR_SINCRONIZACAO });
    const casamento = await this.casarPendentes({ reprocessar: opcoes.reprocessar === true });
    const cobertura = await this.nfeItens.cobertura();
    return { itens, casamento, cobertura };
  }

  /**
   * Casa as linhas de NF-e ainda sem produto pela escada D-10. Com o Athos fora do ar so a memoria deste sistema
   * pode casar; as demais linhas ficam como estao (nunca marcadas como "nenhum" por falta de resposta).
   */
  async casarPendentes(opcoes: { limite?: number; reprocessar?: boolean } = {}): Promise<ResultadoCasamento> {
    const limite = limiteSeguro(opcoes.limite);
    const naoCasada = opcoes.reprocessar
      ? { OR: [{ casamento: null }, { casamento: { in: ["nenhum", "ambiguo"] } }] }
      : { casamento: null };
    const linhas: Array<Record<string, any>> = await this.prisma.notaEntradaItem.findMany({
      where: { AND: [{ idprodutoAthos: null }, naoCasada, { nota: { is: NOTA_PRODUCAO } }] },
      include: { nota: { select: { emitenteDocumento: true } } },
      orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
      take: limite,
    });

    const resultado: ResultadoCasamento = {
      avaliadas: linhas.length,
      porEan: 0,
      porMemoria: 0,
      porReferencia: 0,
      ambiguas: 0,
      semCasamento: 0,
      athosIndisponivel: false,
    };
    if (linhas.length === 0) return resultado;

    const alvos = linhas.map((l) => ({
      id: String(l.id),
      cProd: String(l.cProd),
      gtin: normalizarGtin(l.gtin ?? l.cEAN ?? null),
      documento: normalizarDocumento(l.nota?.emitenteDocumento ?? null),
    }));

    // Memoria deste sistema (tabela local, sempre disponivel).
    const documentos = [...new Set(alvos.map((a) => a.documento).filter((d): d is string => d !== null))];
    const codigos = [...new Set(alvos.map((a) => a.cProd))];
    const memoria = new Map<string, number>();
    if (documentos.length > 0) {
      const registros: Array<{ documento: string; codigoFornecedor: string; idprodutoAthos: number }> =
        await this.prisma.produtoFornecedorReferencia.findMany({
          where: { documento: { in: documentos }, codigoFornecedor: { in: codigos } },
        });
      for (const r of registros) memoria.set(`${r.documento}|${r.codigoFornecedor}`, r.idprodutoAthos);
    }

    // Athos (so leitura): GTIN uma vez e referencias por fornecedor (no maximo 40 fornecedores por rodada).
    const produtosPorGtin = new Map<string, number[]>();
    const referencias = new Map<string, Map<string, number[]>>();
    const fornecedoresConsultados = new Set<string>();
    try {
      const gtins = [...new Set(alvos.map((a) => a.gtin).filter((g): g is string => g !== null))];
      if (gtins.length > 0) {
        for (const [gtin, ids] of await this.athos.produtosPorGtin(gtins)) produtosPorGtin.set(gtin, ids);
      }
      for (const documento of documentos.slice(0, MAX_FORNECEDORES_POR_CASAMENTO)) {
        const codigosDoFornecedor = [...new Set(alvos.filter((a) => a.documento === documento).map((a) => a.cProd))];
        referencias.set(documento, await this.athos.referenciasDoFornecedor(documento, codigosDoFornecedor));
        fornecedoresConsultados.add(documento);
      }
    } catch (e) {
      if (!(e instanceof OrcamentoAthosError)) throw e;
      resultado.athosIndisponivel = true;
      this.logger.warn(`Casamento de NF-e: Athos indisponivel (${e.codigo}); so a memoria local foi usada.`);
    }

    for (const alvo of alvos) {
      const memoriaApp = alvo.documento ? (memoria.get(`${alvo.documento}|${alvo.cProd}`) ?? null) : null;
      const decisao = decidirCasamento({
        gtin: alvo.gtin,
        produtosPorGtin: alvo.gtin ? (produtosPorGtin.get(alvo.gtin) ?? []) : [],
        memoriaApp,
        referenciasAthos: alvo.documento ? (referencias.get(alvo.documento)?.get(alvo.cProd) ?? []) : [],
      });

      // Sem resposta completa do Athos para esta linha, "nenhum" nao e uma conclusao: tenta de novo na proxima rodada.
      const consultaCompleta =
        !resultado.athosIndisponivel && (alvo.documento === null || fornecedoresConsultados.has(alvo.documento));
      if (decisao.casamento === "nenhum" && !consultaCompleta) continue;
      if (resultado.athosIndisponivel && decisao.casamento !== "memoria") continue;

      await this.prisma.notaEntradaItem.update({
        where: { id: alvo.id },
        data: { idprodutoAthos: decisao.idprodutoAthos, casamento: decisao.casamento },
      });
      if (decisao.casamento === "ean") resultado.porEan += 1;
      else if (decisao.casamento === "memoria") resultado.porMemoria += 1;
      else if (decisao.casamento === "referencia") resultado.porReferencia += 1;
      else if (decisao.casamento === "ambiguo") resultado.ambiguas += 1;
      else resultado.semCasamento += 1;
    }

    this.logger.log(
      `Casamento de NF-e: avaliadas=${resultado.avaliadas} ean=${resultado.porEan} memoria=${resultado.porMemoria} ` +
        `referencia=${resultado.porReferencia} ambiguas=${resultado.ambiguas} semCasamento=${resultado.semCasamento} ` +
        `athosIndisponivel=${resultado.athosIndisponivel}.`,
    );
    return resultado;
  }

  /**
   * Sugestao para um humano: linhas de NF-e sem produto cuja descricao tem todas as palavras do nome do item. Nao
   * grava nada e nunca e usada para casar sozinha.
   */
  async candidatos(cotacaoId: string, itemId: string): Promise<ResultadoCandidatos> {
    const item = await this.itemComProduto(cotacaoId, itemId);
    const palavras = palavrasCandidatas(item.nome);
    if (palavras.length === 0) return { itemId: item.id, itemCodigo: item.codigo, palavras, candidatos: [] };

    const linhas: Array<Record<string, any>> = await this.prisma.notaEntradaItem.findMany({
      where: {
        AND: [
          { idprodutoAthos: null },
          { nota: { is: NOTA_PRODUCAO } },
          ...palavras.map((p) => ({ xProd: { contains: p, mode: "insensitive" as const } })),
        ],
      },
      include: { nota: { select: SELECT_NOTA } },
      orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
      take: CANDIDATOS_LEITURA,
    });

    const candidatos: Array<CandidatoNfe & { _ordem: string }> = [];
    for (const l of linhas) {
      const nota = l.nota;
      if (!nota || nota.tipo !== "nfe" || nota.origem !== ORIGEM_PRODUCAO || nota.canceladaEm) continue;
      const dia = diaBrasilia(nota.dataEmissao);
      candidatos.push({
        notaEntradaItemId: String(l.id),
        emitenteNome: nota.emitenteNome ?? null,
        emitenteDocumento: nota.emitenteDocumento ?? null,
        cProd: String(l.cProd),
        xProd: String(l.xProd),
        uCom: l.uCom ?? null,
        vUnCom: textoDecimal(l.vUnCom, 10) ?? "0",
        dataEmissao: dia,
        gtin: l.gtin ?? null,
        _ordem: `${dia ?? ""}|${String(l.id)}`,
      });
    }
    candidatos.sort((a, b) => (a._ordem < b._ordem ? 1 : a._ordem > b._ordem ? -1 : 0));
    return {
      itemId: item.id,
      itemCodigo: item.codigo,
      palavras,
      candidatos: candidatos.slice(0, MAX_CANDIDATOS).map(({ _ordem, ...c }) => c),
    };
  }

  /**
   * Confirmacao do operador: grava (documento do fornecedor, codigo do fornecedor) -> produto do Athos do item em
   * ProdutoFornecedorReferencia (somente neste sistema) e aplica a todas as linhas ainda sem produto com o mesmo par.
   */
  async vincular(cotacaoId: string, itemId: string, notaEntradaItemId: string): Promise<{ aplicadas: number }> {
    const item = await this.itemComProduto(cotacaoId, itemId);
    const linha: Record<string, any> | null = await this.prisma.notaEntradaItem.findUnique({
      where: { id: notaEntradaItemId },
      include: { nota: { select: SELECT_NOTA } },
    });
    const nota = linha?.nota;
    if (!linha || !nota || nota.tipo !== "nfe" || nota.origem !== ORIGEM_PRODUCAO) {
      throw new CotacaoError("ITEM_NAO_ENCONTRADO", "Linha de NF-e nao encontrada.", 404);
    }
    const documento = normalizarDocumento(nota.emitenteDocumento ?? null);
    if (documento === null) {
      throw new CotacaoError("VALOR_INVALIDO", "A nota nao traz um documento valido do emitente para guardar o vinculo.", 422);
    }
    const idprodutoAthos = item.idprodutoAthos as number;
    const cProd = String(linha.cProd);

    await this.prisma.produtoFornecedorReferencia.upsert({
      where: { documento_codigoFornecedor: { documento, codigoFornecedor: cProd } },
      create: { documento, codigoFornecedor: cProd, idprodutoAthos },
      update: { idprodutoAthos },
    });

    // A linha escolhida pelo operador e todas as outras ainda sem produto com o mesmo fornecedor e codigo.
    const mesmoCodigo: Array<Record<string, any>> = await this.prisma.notaEntradaItem.findMany({
      where: { cProd, idprodutoAthos: null },
      include: { nota: { select: { emitenteDocumento: true } } },
    });
    const ids = new Set<string>([String(linha.id)]);
    for (const l of mesmoCodigo) {
      if (normalizarDocumento(l.nota?.emitenteDocumento ?? null) === documento) ids.add(String(l.id));
    }
    const r = await this.prisma.notaEntradaItem.updateMany({
      where: { id: { in: [...ids] } },
      data: { idprodutoAthos, casamento: "memoria" },
    });
    this.logger.log(`Vinculo de NF-e confirmado: ${r.count} linha(s) aplicada(s).`);
    return { aplicadas: r.count };
  }

  private async itemComProduto(cotacaoId: string, itemId: string): Promise<ItemParaPrecos> {
    await exigirCotacao(this.prisma, cotacaoId);
    const item = await this.prisma.cotacaoItem.findFirst({ where: { id: itemId, cotacaoId } });
    if (!item) throw new CotacaoError("ITEM_NAO_ENCONTRADO", "Item nao encontrado nesta cotacao.", 404);
    if (item.idprodutoAthos === null || item.idprodutoAthos === undefined) {
      throw new CotacaoError(
        "VALOR_INVALIDO",
        "Associe o item a um produto do Athos antes de vincular linhas de NF-e.",
        422,
      );
    }
    return {
      id: item.id,
      codigo: item.codigo,
      sequencia: item.sequencia,
      nome: item.nome,
      unidade: item.unidade ?? null,
      idprodutoAthos: item.idprodutoAthos,
      codigoBarra: item.codigoBarra ?? null,
    };
  }
}
