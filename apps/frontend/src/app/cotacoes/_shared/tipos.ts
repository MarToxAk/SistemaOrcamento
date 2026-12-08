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

/** Item da cotacao como o servidor devolve (codigos I01..). Quantidade chega como texto com 3 casas. */
export interface ItemCotacao {
  id: string;
  codigo: string;
  sequencia: number;
  idprodutoAthos: number | null;
  nomeAthos: string | null;
  nome: string;
  unidade: string | null;
  quantidade: string;
  permiteFracionar: boolean;
  codigoBarra: string | null;
  observacao: string | null;
  /** Presente nas respostas das rotas de item; no detalhe da cotacao use `idprodutoAthos === null`. */
  avulso?: boolean;
}

/** Fornecedor da cotacao SEM token: so o estado e a validade do link. */
export interface FornecedorCotacao {
  id: string;
  codigo: string;
  registroId: string | null;
  idfornecedorAthos: number | null;
  documento: string | null;
  nome: string;
  whatsapp: string | null;
  email: string | null;
  observacao: string | null;
  linkAtivo: boolean;
  linkExpiraEm: string | null;
}

export interface CotacaoDetalhe {
  id: string;
  numeroCotacao: number;
  numero: string;
  status: CotacaoStatus;
  titulo: string | null;
  observacao: string | null;
  abertaEm: string | null;
  fechadaEm: string | null;
  canceladaEm: string | null;
  criadoEm: string;
  atualizadoEm: string;
  itens: ItemCotacao[];
  fornecedores: FornecedorCotacao[];
}

/** Resultado da busca de produto do Athos para a cotacao (so preco de venda; custo nunca vem). */
export interface ProdutoBuscaCotacao {
  idproduto: number;
  descricao: string;
  referencia: string | null;
  codigoBarra: string | null;
  unidade: string | null;
  permiteFracionar: boolean;
  preco: string | null;
}

export type OrigemFornecedor = "registro" | "athos" | "sefaz";

/** Resultado da busca de fornecedores (cadastro proprio, Athos, SEFAZ). */
export interface FornecedorBusca {
  origem: OrigemFornecedor;
  registroId?: string;
  idfornecedorAthos?: number;
  documento: string | null;
  nome: string;
  whatsapp: string | null;
  email: string | null;
  jaNoRegistro: boolean;
}

/** Fornecedor sugerido pelo historico de compras dos itens da cotacao. */
export interface SugestaoFornecedor {
  chave: string;
  origem: OrigemFornecedor;
  registroId: string | null;
  documento: string | null;
  nome: string | null;
  idfornecedorAthos: number | null;
  whatsapp: string | null;
  email: string | null;
  compras: number;
  ultimaCompra: string | null;
  itens: string[];
  itensCobertos: number;
  totalItens: number;
  jaNaCotacao: boolean;
}

/** Link publico gerado para um fornecedor (a URL e mostrada ao operador; nunca guardada na tela). */
export interface LinkGerado {
  url: string;
  expiraEm: string;
}
