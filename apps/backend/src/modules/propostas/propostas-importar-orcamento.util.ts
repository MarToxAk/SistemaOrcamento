/**
 * Preco unitario dos itens de um orcamento do Athos importado para a proposta (quick 261211-eo9, D-03).
 *
 * Modulo PURO: sem Nest, sem Prisma, sem pg, sem I/O. Somente BigInt, nenhuma funcao de arredondamento do JS.
 *
 * Regra (a proposta nao tem conceito de desconto, entao o desconto do Athos vira preco unitario):
 *  - o valor liquido de uma linha e expresso em MILIONESIMOS de real (qMilli x preco em milesimos tem 6 casas);
 *  - preco unitario em milesimos = ceil(liquidoMicro / qMilli), feito com `(liquidoMicro + qMilli - 1n) / qMilli`.
 *
 * Caso FINAL (algum item tem orcamentovalorfinalitem acima de zero): liquidoMicro = valorFinal x 1000n.
 *   O Athos ja embute o desconto do item E o desconto do cabecalho em cada valorFinal (verificado no clone:
 *   soma(final) = valor - descontors e soma(orcamentodesconto) = descontors), entao o desconto do cabecalho
 *   NAO e aplicado de novo. Item com valorFinal zerado neste caso e recusado (PRECO_INVALIDO, "valor final zerado").
 *   Colunas `valordesconto`/`orcamentodesconto` nao entram na conta: no clone `valordesconto` nao reduz o final
 *   (ex.: qtd 200 x 0.650 com valordesconto 60.000 tem final 130.000).
 *
 * Caso LEGADO (TODO item tem valorFinal zerado; orcamentos antigos, idorcamento ate 18473 no clone, nunca
 *   preencheram o final): linha bruta G = qMilli x valorUnitarioMilli; desconto do cabecalho D = descontoRS em
 *   milesimos x 1000n, rateado proporcionalmente as linhas brutas: parte = floor(D x G / somaG);
 *   liquidoMicro = G - parte. Desconto maior que o bruto total (ou bruto zero com desconto positivo) e recusado.
 *
 * O ceil pode elevar o total de uma linha em no maximo qMilli/1000 milesimos de real em relacao ao liquido do
 * Athos: esse e o custo aceito do preco unitario com 3 casas.
 */

import { CalcOrcamentoError, paraMilli } from "../integrations/athos/athos-orcamento-calc.util";
import { CalcPropostaError } from "./propostas-calc.util";

export interface ItemOrcamentoImportacao {
  quantidade: string;
  valorUnitario: string;
  valorFinal: string;
}

export interface EntradaImportacaoOrcamento {
  descontoRS: string;
  itens: ItemOrcamentoImportacao[];
}

function milliOuErro(
  texto: string,
  codigo: "QUANTIDADE_INVALIDA" | "PRECO_INVALIDO",
  rotulo: string,
  indice?: number,
): bigint {
  try {
    return paraMilli(texto);
  } catch (err) {
    if (err instanceof CalcOrcamentoError) {
      const onde = indice === undefined ? "do cabecalho" : `do item ${indice + 1}`;
      throw new CalcPropostaError(codigo, `${rotulo} ${onde} invalido no orcamento do Athos ("${texto}").`, indice);
    }
    throw err;
  }
}

/** Preco unitario (milesimos, bigint) de cada item, na ordem de entrada. */
export function precosUnitariosDoOrcamentoAthos(entrada: EntradaImportacaoOrcamento): bigint[] {
  const itens = entrada.itens;
  if (itens.length === 0) return [];

  const qMilli = itens.map((it, i) => {
    const q = milliOuErro(it.quantidade, "QUANTIDADE_INVALIDA", "Quantidade", i);
    if (q <= 0n) {
      throw new CalcPropostaError("QUANTIDADE_INVALIDA", `Quantidade do item ${i + 1} deve ser maior que zero.`, i);
    }
    return q;
  });
  const finalMilli = itens.map((it, i) => milliOuErro(it.valorFinal, "PRECO_INVALIDO", "Valor final", i));
  const algumFinal = finalMilli.some((f) => f > 0n);

  let liquidoMicro: bigint[];
  if (algumFinal) {
    liquidoMicro = finalMilli.map((f, i) => {
      if (f <= 0n) {
        throw new CalcPropostaError(
          "PRECO_INVALIDO",
          `Item ${i + 1} com valor final zerado no orcamento do Athos.`,
          i,
        );
      }
      return f * 1000n;
    });
  } else {
    const unitMilli = itens.map((it, i) => milliOuErro(it.valorUnitario, "PRECO_INVALIDO", "Valor unitario", i));
    const bruto = unitMilli.map((v, i) => qMilli[i] * v);
    const somaBruto = bruto.reduce((acc, g) => acc + g, 0n);
    const descontoMicro = milliOuErro(entrada.descontoRS, "PRECO_INVALIDO", "Desconto") * 1000n;
    if (descontoMicro > somaBruto) {
      throw new CalcPropostaError("PRECO_INVALIDO", "Desconto do orcamento do Athos maior que o valor bruto dos itens.");
    }
    liquidoMicro = bruto.map((g) => (descontoMicro === 0n ? g : g - (descontoMicro * g) / somaBruto));
  }

  return liquidoMicro.map((liq, i) => {
    const unitario = (liq + qMilli[i] - 1n) / qMilli[i];
    if (unitario <= 0n) {
      throw new CalcPropostaError("PRECO_INVALIDO", `Preco do item ${i + 1} deve ser maior que zero.`, i);
    }
    return unitario;
  });
}
