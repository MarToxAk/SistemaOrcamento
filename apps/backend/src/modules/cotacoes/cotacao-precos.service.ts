import { Injectable, Logger } from "@nestjs/common";
import { CotacaoRespostaSituacao } from "@prisma/client";

import { PrismaService } from "../database/prisma.service";
import { AthosComprasService } from "../integrations/athos/athos-compras.service";
import type { PrecoVendaAthos, UltimaCompraAthos } from "../integrations/athos/athos-compras.service";
import { OrcamentoAthosError } from "../integrations/athos/athos-orcamento.service";
import { NfeItensService } from "../integrations/nfse/nfe-itens.service";
import type { CoberturaItensNfe } from "../integrations/nfse/nfe-itens.service";
import {
  carregarItens,
  carregarLinhasNfe,
  exigirCotacao,
  linhaComoFonte,
  linhasDoItem,
  maisRecente,
  textoDecimal,
} from "./cotacao-casamento.service";
import type { ItemParaPrecos } from "./cotacao-casamento.service";
import { compararComUltimo, diaBrasilia, escolherUltimo } from "./cotacao-ultimo-preco.util";
import type { UltimoPrecoFonte } from "./cotacao-ultimo-preco.util";

/**
 * Ultimo preco pago e alertas de preco da cotacao (Fase 61, plano 61-12; D-08, D-09, D-20, D-21, D-22; COT-06).
 *
 * - O ultimo preco e o mais recente entre o historico de compras do Athos e as linhas de NF-e (empate: NF-e).
 * - O custo de cadastro do Athos so aparece como `custoCadastrado` (rotulo separado), nunca como ultimo preco.
 * - Cada fonte degrada sozinha: Athos fora do ar nao esconde a NF-e (athosIndisponivel) e a loja sem NF-e responde
 *   so com o Athos (somenteAthos).
 * - Somente metodos de LEITURA do Athos. Nenhum nome, documento ou telefone de fornecedor vai para o log.
 */

const SITUACOES_COM_ALERTA: CotacaoRespostaSituacao[] = [CotacaoRespostaSituacao.PENDENTE, CotacaoRespostaSituacao.ACEITA];

export interface UltimoPrecoItem {
  itemId: string;
  itemCodigo: string;
  idprodutoAthos: number | null;
  ultimo: UltimoPrecoFonte | null;
  athos: UltimoPrecoFonte | null;
  nfe: UltimoPrecoFonte | null;
  /** custo unitario do cadastro do Athos: rotulo separado, nunca usado como ultimo preco pago. */
  custoCadastrado: string | null;
  /** Preco de venda atual no Athos (referencia ao lado dos precos de concorrentes, D-05). */
  precoVenda: string | null;
  precoVendaEmPromocao: boolean;
  semReferencia: boolean;
}

export interface AlertaPreco {
  itemCodigo: string;
  fornecedorCodigo: string;
  respostaId: string;
  situacao: string;
  precoCotado: string;
  unidade: string | null;
  ultimoPreco: string;
  ultimaUnidade: string | null;
  ultimaFonte: "athos" | "nfe";
  ultimaData: string;
  diferencaPercentual: string | null;
}

export interface CoberturaPrecos {
  nfe: CoberturaItensNfe;
  /** true quando a base de NF-e esta vazia (ex.: loja sem certificado) e nenhuma linha valeu para os itens. */
  somenteAthos: boolean;
  athosIndisponivel: boolean;
}

export interface UltimosPrecosResultado {
  cotacaoId: string;
  itens: UltimoPrecoItem[];
  alertas: AlertaPreco[];
  cobertura: CoberturaPrecos;
}

function fonteAthos(c: UltimaCompraAthos): UltimoPrecoFonte | null {
  const dia = diaBrasilia(c.dataEmissao);
  if (dia === null) return null;
  return {
    fonte: "athos",
    preco: c.valorUnitario,
    unidade: c.unidade,
    dia,
    fornecedorNome: c.fornecedorNome,
    fornecedorDocumento: c.fornecedorDocumento,
    numeroNota: null,
  };
}

@Injectable()
export class CotacaoPrecosService {
  private readonly logger = new Logger(CotacaoPrecosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly athos: AthosComprasService,
    private readonly nfeItens: NfeItensService,
  ) {}

  async ultimosPrecos(cotacaoId: string): Promise<UltimosPrecosResultado> {
    await exigirCotacao(this.prisma, cotacaoId);
    const itens = await carregarItens(this.prisma, cotacaoId);

    // Athos: leitura; qualquer OrcamentoAthosError vira a bandeira, o resto propaga.
    const idsAthos = [...new Set(itens.map((i) => i.idprodutoAthos).filter((v): v is number => v !== null))];
    let athosIndisponivel = false;
    const lerAthos = async <T>(vazio: T, leitura: () => Promise<T>): Promise<T> => {
      if (idsAthos.length === 0) return vazio;
      try {
        return await leitura();
      } catch (e) {
        if (!(e instanceof OrcamentoAthosError)) throw e;
        athosIndisponivel = true;
        this.logger.warn(`Ultimos precos: Athos indisponivel (${e.codigo}).`);
        return vazio;
      }
    };
    const compras = await lerAthos(new Map<number, UltimaCompraAthos>(), () => this.athos.ultimasCompras(idsAthos));
    const precosVenda = await lerAthos(new Map<number, PrecoVendaAthos>(), () => this.athos.precosVenda(idsAthos));

    // NF-e: uma consulta para todos os itens.
    const linhas = await carregarLinhasNfe(this.prisma, itens);

    const porItem = new Map<string, UltimoPrecoItem>();
    let algumaLinhaCasou = false;
    for (const item of itens) {
      const compra = item.idprodutoAthos === null ? undefined : compras.get(item.idprodutoAthos);
      const athos = compra ? fonteAthos(compra) : null;
      const linha = maisRecente(linhasDoItem(item, linhas));
      if (linha) algumaLinhaCasou = true;
      const nfe = linha ? linhaComoFonte(linha) : null;
      const escolhido = escolherUltimo(athos, nfe);
      const venda = item.idprodutoAthos === null ? undefined : precosVenda.get(item.idprodutoAthos);
      porItem.set(item.id, {
        itemId: item.id,
        itemCodigo: item.codigo,
        idprodutoAthos: item.idprodutoAthos,
        ultimo: escolhido?.ultimo ?? null,
        athos,
        nfe,
        custoCadastrado: compra?.custoCadastrado ?? null,
        precoVenda: venda?.preco ?? null,
        precoVendaEmPromocao: venda?.emPromocao ?? false,
        semReferencia: escolhido === null,
      });
    }

    const alertas = await this.alertas(itens, porItem);
    const cobertura = await this.nfeItens.cobertura();

    this.logger.debug(
      `Ultimos precos: ${itens.length} item(ns), ${alertas.length} alerta(s), athosIndisponivel=${athosIndisponivel}.`,
    );
    return {
      cotacaoId,
      itens: itens.map((i) => porItem.get(i.id) as UltimoPrecoItem),
      alertas,
      cobertura: {
        nfe: cobertura,
        somenteAthos: cobertura.totalNfe === 0 && !algumaLinhaCasou,
        athosIndisponivel,
      },
    };
  }

  /** D-09/D-22: alerta so para respostas PENDENTE ou ACEITA com preco estritamente maior e a mesma unidade. */
  private async alertas(itens: readonly ItemParaPrecos[], porItem: ReadonlyMap<string, UltimoPrecoItem>): Promise<AlertaPreco[]> {
    if (itens.length === 0) return [];
    const respostas: Array<Record<string, any>> = await this.prisma.cotacaoResposta.findMany({
      where: { cotacaoItemId: { in: itens.map((i) => i.id) }, situacao: { in: SITUACOES_COM_ALERTA } },
      include: { fornecedor: true },
      orderBy: { criadoEm: "asc" },
    });
    const itemPorId = new Map(itens.map((i) => [i.id, i]));
    const alertas: AlertaPreco[] = [];
    for (const r of respostas) {
      const item = itemPorId.get(String(r.cotacaoItemId));
      const ultimo = item ? (porItem.get(item.id)?.ultimo ?? null) : null;
      const precoCotado = textoDecimal(r.precoUnitario, 4);
      if (!item || !ultimo || precoCotado === null) continue;
      const comparacao = compararComUltimo({ precoCotado, unidadeCotada: item.unidade }, ultimo);
      if (!comparacao.alerta) continue;
      alertas.push({
        itemCodigo: item.codigo,
        fornecedorCodigo: String(r.fornecedor?.codigo ?? ""),
        respostaId: String(r.id),
        situacao: String(r.situacao),
        precoCotado,
        unidade: item.unidade,
        ultimoPreco: ultimo.preco,
        ultimaUnidade: ultimo.unidade,
        ultimaFonte: ultimo.fonte,
        ultimaData: ultimo.dia,
        diferencaPercentual: comparacao.diferencaPercentual,
      });
    }
    return alertas;
  }
}
