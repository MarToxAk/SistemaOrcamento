/**
 * Contexto do PDF do pedido de compra (Fase 61, plano 61-19, D-15 e D-18). Modulo puro, sem Nest nem Prisma.
 *
 * Le SOMENTE o snapshot e as linhas gravados no pedido: o mesmo pedido gera sempre o mesmo documento. Nenhum
 * campo de pagamento, entrega ou prazo existe no que e gravado, entao nenhum chega ao PDF.
 */
import { formatarCentavosBRL, formatarPrecoBRL, somarCentavos } from "./cotacao-dinheiro.util";
import { formatarQuantidade } from "./cotacao-mensagem.util";
import { formatarNumeroPedido } from "./cotacao-numero.util";
import type { PedidoLinha, PedidoSnapshot } from "./pedido-compra.service";

/** Prefixo FIXO dos PDFs de pedido no bucket (nao usa MINIO_PATH_PREFIX, que e dos orcamentos). */
export const PREFIXO_OBJETO_PEDIDO = "cotacoes/pedidos/";

/** Brasil sem horario de verao desde 2019: Brasilia e UTC-3 o ano todo. */
const BRASILIA_OFFSET_MS = 3 * 60 * 60 * 1000;

/** O que o contexto le de um pedido: nada alem do snapshot e das linhas. */
export interface PedidoParaPdf {
  snapshot: PedidoSnapshot;
  itens: PedidoLinha[];
}

export interface ContextoPedidoPdf {
  numero: string;
  data: string;
  cotacaoReferencia: string;
  loja: {
    nome: string;
    cnpj: string;
    endereco: string;
    telefones: string;
    email: string;
    logoDataUri?: string;
  };
  fornecedor: { nome: string; documento: string; rotuloDocumento: string };
  itens: Array<{ sequencia: number; nome: string; unidade: string; quantidade: string; precoUnitario: string; total: string }>;
  totalGeral: string;
}

function textoOuVazio(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

/** "dd/mm/aaaa" no relogio de Brasilia. Data invalida usa `agora`. */
function dataBrasilia(instante: string, agora: Date): string {
  let ms = new Date(instante).getTime();
  if (Number.isNaN(ms)) ms = agora.getTime();
  const iso = new Date(ms - BRASILIA_OFFSET_MS).toISOString();
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

/**
 * 11 digitos formam um CPF; 14 digitos, um CNPJ; CNPJ alfanumerico (14 caracteres com letras) e mantido como esta;
 * qualquer outra coisa volta sem mudanca. Vazio devolve "".
 */
export function formatarDocumento(entrada: string | null | undefined): string {
  const bruto = textoOuVazio(entrada);
  if (!bruto) return "";
  const compacto = bruto.replace(/[.\-/\s]/g, "");
  if (/^\d{11}$/.test(compacto)) {
    return `${compacto.slice(0, 3)}.${compacto.slice(3, 6)}.${compacto.slice(6, 9)}-${compacto.slice(9)}`;
  }
  if (/^\d{14}$/.test(compacto)) {
    return `${compacto.slice(0, 2)}.${compacto.slice(2, 5)}.${compacto.slice(5, 8)}/${compacto.slice(8, 12)}-${compacto.slice(12)}`;
  }
  return bruto;
}

function rotuloDocumento(entrada: string | null | undefined): string {
  const compacto = textoOuVazio(entrada).replace(/[.\-/\s]/g, "");
  if (/^\d{11}$/.test(compacto)) return "CPF";
  if (compacto.length === 14) return "CNPJ";
  return "Documento";
}

/** Nome do objeto no bucket: so o inteiro do pedido entra (nunca texto vindo do usuario): cotacoes/pedidos/PC-0001.pdf. */
export function nomeObjetoPedido(numeroPedido: number): string {
  if (!Number.isSafeInteger(numeroPedido) || numeroPedido < 1) {
    throw new RangeError("Numero de pedido invalido para o nome do objeto.");
  }
  return `${PREFIXO_OBJETO_PEDIDO}${formatarNumeroPedido(numeroPedido)}.pdf`;
}

/** Nome do arquivo baixado: PC-0001.pdf, do mesmo inteiro. */
export function nomeArquivoPedido(numeroPedido: number): string {
  return `${formatarNumeroPedido(numeroPedido)}.pdf`;
}

export function montarContextoPedido(
  pedido: PedidoParaPdf,
  agora: Date = new Date(),
  logoDataUri?: string,
): ContextoPedidoPdf {
  const snapshot = pedido.snapshot;
  const linhas = pedido.itens;
  const loja = snapshot.loja;
  const documentoBruto = snapshot.fornecedor.documento;

  const totais = linhas.map((l) => BigInt(l.totalCentavos));

  return {
    numero: snapshot.numero,
    data: dataBrasilia(snapshot.geradoEm, agora),
    cotacaoReferencia: snapshot.cotacaoNumero,
    loja: {
      nome: textoOuVazio(loja.nome),
      cnpj: textoOuVazio(loja.cnpj),
      endereco: textoOuVazio(loja.endereco),
      telefones: textoOuVazio(loja.telefones),
      email: textoOuVazio(loja.email),
      ...(logoDataUri ? { logoDataUri } : {}),
    },
    fornecedor: {
      nome: textoOuVazio(snapshot.fornecedor.nome),
      documento: formatarDocumento(documentoBruto),
      rotuloDocumento: rotuloDocumento(documentoBruto),
    },
    itens: linhas.map((l, i) => ({
      sequencia: i + 1,
      nome: l.nome,
      unidade: l.unidade ?? "",
      quantidade: formatarQuantidade(Number(l.quantidade)),
      precoUnitario: formatarPrecoBRL(l.precoUnitario),
      total: formatarCentavosBRL(BigInt(l.totalCentavos)),
    })),
    totalGeral: formatarCentavosBRL(somarCentavos(totais)),
  };
}
