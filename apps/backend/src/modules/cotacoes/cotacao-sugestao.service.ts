import { Injectable, Logger } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { AthosComprasService } from "../integrations/athos/athos-compras.service";
import type { FornecedorVendeuAthos } from "../integrations/athos/athos-compras.service";
import { OrcamentoAthosError } from "../integrations/athos/athos-orcamento.service";
import { carregarItens, carregarLinhasNfe, exigirCotacao, linhasDoItem } from "./cotacao-casamento.service";
import { mesclarFornecedores } from "./cotacao-sugestao.util";
import type { FornecedorAthosParaMesclar, FornecedorMesclado, FornecedorNfeParaMesclar } from "./cotacao-sugestao.util";
import { normalizarDocumento } from "./fornecedor-registro.service";

/**
 * Sugestao de fornecedores que ja venderam os itens da cotacao (Fase 61, plano 61-12; D-12, COT-02).
 *
 * Junta o historico de compras do Athos com as linhas de NF-e pelo documento normalizado e ordena por itens
 * cobertos e compra mais recente. E so uma sugestao: o operador confirma pela rota de fornecedores (plano 61-06).
 * Somente leitura; nome, documento e telefone de fornecedor nunca vao para o log.
 */

export type OrigemSugestao = "registro" | "athos" | "sefaz";

export interface SugestaoFornecedor extends FornecedorMesclado {
  /** Como adicionar pela rota de fornecedores: registro (registroId), athos (idfornecedorAthos) ou sefaz. */
  origem: OrigemSugestao;
  registroId: string | null;
  whatsapp: string | null;
  email: string | null;
}

export interface SugestoesFornecedoresResultado {
  cotacaoId: string;
  totalItens: number;
  fornecedores: SugestaoFornecedor[];
  athosIndisponivel: boolean;
}

@Injectable()
export class CotacaoSugestaoService {
  private readonly logger = new Logger(CotacaoSugestaoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly athos: AthosComprasService,
  ) {}

  async sugerir(cotacaoId: string): Promise<SugestoesFornecedoresResultado> {
    await exigirCotacao(this.prisma, cotacaoId);
    const itens = await carregarItens(this.prisma, cotacaoId);
    const naCotacao: Array<{ documento: string | null; idfornecedorAthos: number | null }> =
      await this.prisma.cotacaoFornecedor.findMany({
        where: { cotacaoId },
        select: { documento: true, idfornecedorAthos: true },
      });

    // Lado Athos: historico de compras dos produtos dos itens.
    const idsAthos = [...new Set(itens.map((i) => i.idprodutoAthos).filter((v): v is number => v !== null))];
    let athosIndisponivel = false;
    let doAthos: FornecedorVendeuAthos[] = [];
    if (idsAthos.length > 0) {
      try {
        doAthos = await this.athos.fornecedoresQueVenderam(idsAthos);
      } catch (e) {
        if (!(e instanceof OrcamentoAthosError)) throw e;
        athosIndisponivel = true;
        this.logger.warn(`Sugestao de fornecedores: Athos indisponivel (${e.codigo}).`);
      }
    }
    const codigosPorProduto = new Map<number, string[]>();
    for (const i of itens) {
      if (i.idprodutoAthos === null) continue;
      const lista = codigosPorProduto.get(i.idprodutoAthos) ?? [];
      lista.push(i.codigo);
      codigosPorProduto.set(i.idprodutoAthos, lista);
    }
    const athos: FornecedorAthosParaMesclar[] = doAthos.map((f) => ({
      idfornecedor: f.idfornecedor,
      nome: f.nome,
      documento: f.documento,
      compras: f.compras,
      ultimaCompra: f.ultimaCompra,
      itens: f.idsProduto.flatMap((id) => codigosPorProduto.get(id) ?? []),
    }));

    // Lado NF-e: linhas casadas com os itens, agrupadas por emitente.
    const linhas = await carregarLinhasNfe(this.prisma, itens);
    const porEmitente = new Map<string, FornecedorNfeParaMesclar & { itensSet: Set<string> }>();
    for (const item of itens) {
      for (const l of linhasDoItem(item, linhas)) {
        if (l.emitenteDocumento === null) continue;
        const chave = normalizarDocumento(l.emitenteDocumento) ?? l.emitenteDocumento;
        const atual = porEmitente.get(chave) ?? {
          documento: l.emitenteDocumento,
          nome: l.emitenteNome,
          compras: 0,
          ultimaCompra: null,
          itens: [],
          itensSet: new Set<string>(),
        };
        atual.compras += 1;
        if (atual.ultimaCompra === null || l.dia > atual.ultimaCompra) atual.ultimaCompra = l.dia;
        atual.itensSet.add(item.codigo);
        porEmitente.set(chave, atual);
      }
    }
    const nfe: FornecedorNfeParaMesclar[] = [...porEmitente.values()].map(({ itensSet, ...f }) => ({ ...f, itens: [...itensSet] }));

    const mesclados = mesclarFornecedores({
      athos,
      nfe,
      documentosNaCotacao: naCotacao.map((f) => f.documento).filter((d): d is string => d !== null),
      idsAthosNaCotacao: naCotacao.map((f) => f.idfornecedorAthos).filter((v): v is number => v !== null),
      totalItens: itens.length,
    });

    const fornecedores = await this.enriquecer(mesclados);
    this.logger.debug(`Sugestao de fornecedores: ${fornecedores.length} sugestao(oes), athosIndisponivel=${athosIndisponivel}.`);
    return { cotacaoId, totalItens: itens.length, fornecedores, athosIndisponivel };
  }

  /** Contato do cadastro proprio (WhatsApp e e-mail) e a origem a usar na rota de fornecedores. */
  private async enriquecer(lista: readonly FornecedorMesclado[]): Promise<SugestaoFornecedor[]> {
    const documentos = lista.map((f) => f.documento).filter((d): d is string => d !== null);
    const idsAthos = lista.map((f) => f.idfornecedorAthos).filter((v): v is number => v !== null);
    const ou: Record<string, unknown>[] = [];
    if (documentos.length > 0) ou.push({ documento: { in: documentos } });
    if (idsAthos.length > 0) ou.push({ idfornecedorAthos: { in: idsAthos } });
    const registros: Array<{ id: string; documento: string | null; idfornecedorAthos: number | null; whatsapp: string | null; email: string | null }> =
      ou.length === 0 ? [] : await this.prisma.fornecedorRegistro.findMany({ where: { OR: ou } });
    const porDocumento = new Map(registros.filter((r) => r.documento !== null).map((r) => [r.documento as string, r]));
    const porIdAthos = new Map(registros.filter((r) => r.idfornecedorAthos !== null).map((r) => [r.idfornecedorAthos as number, r]));

    return lista.map((f) => {
      const registro =
        (f.documento !== null ? porDocumento.get(f.documento) : undefined) ??
        (f.idfornecedorAthos !== null ? porIdAthos.get(f.idfornecedorAthos) : undefined);
      const origem: OrigemSugestao = registro ? "registro" : f.idfornecedorAthos !== null ? "athos" : "sefaz";
      return {
        ...f,
        origem,
        registroId: registro?.id ?? null,
        whatsapp: registro?.whatsapp ?? null,
        email: registro?.email ?? null,
      };
    });
  }
}
