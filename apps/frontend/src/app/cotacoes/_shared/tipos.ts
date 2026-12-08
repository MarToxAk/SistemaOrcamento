/**
 * Tipos da API de cotacoes (contrato do backend, plano 61-17). Somente tipos e dois mapas de rotulo.
 * Dinheiro e quantidades chegam como TEXTO ja calculado pelo servidor (planos seguintes); este arquivo declara
 * so o que a lista precisa e e estendido pelos planos de frontend 61-11 em diante.
 */

export type CotacaoStatus = "RASCUNHO" | "ABERTA" | "FECHADA" | "CANCELADA";

/** Linha da lista de cotacoes (GET /api/cotacoes). */
export interface CotacaoResumo {
  id: string;
  /** Numero sequencial puro; `numero` e o texto de exibicao (C-0001). */
  numeroCotacao: number;
  numero: string;
  status: CotacaoStatus;
  titulo: string | null;
  totalItens: number;
  totalFornecedores: number;
  atualizadoEm: string;
}

export interface ListaCotacoes {
  itens: CotacaoResumo[];
  total: number;
  pagina: number;
  tamanho: number;
}

export interface ErroApi {
  statusCode?: number;
  codigo?: string;
  mensagem?: string;
  error?: string;
}

/** Rotulos de exibicao do status (dados constantes, sem regra de negocio). */
export const STATUS_ROTULO: Record<CotacaoStatus, string> = {
  RASCUNHO: "Rascunho",
  ABERTA: "Aberta",
  FECHADA: "Fechada",
  CANCELADA: "Cancelada",
};

/** Variante da pilula `pa-pill-*` do admin por status (mesmos nomes de cor do mapa de propostas). */
export const STATUS_PILL: Record<CotacaoStatus, "secondary" | "warning" | "success" | "danger"> = {
  RASCUNHO: "secondary",
  ABERTA: "warning",
  FECHADA: "success",
  CANCELADA: "danger",
};
