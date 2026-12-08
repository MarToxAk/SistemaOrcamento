/**
 * Tipos da comparacao, dos pedidos de compra e do envio (Fase 61, plano 61-15). Somente tipos, com os campos exatos
 * que os servicos dos planos 61-10 (comparacao e pedidos) e 61-13 (envio) devolvem. Dinheiro e quantidade chegam
 * como TEXTO ja calculado pelo servidor; o navegador so formata.
 */

export type CanalEnvio = "chatwoot" | "email";

/** Oferta aceita de um fornecedor para um item. `melhor` marca a oferta vencedora do item. */
export interface OfertaItem {
  fornecedorCodigo: string;
  /** preco canonico: ponto decimal, 2 a 4 casas */
  precoUnitario: string;
  prazoDias: number | null;
  totalCentavos: string;
  /** total da linha em decimal com 2 casas */
  total: string;
  melhor: boolean;
}

export interface ComparacaoItem {
  codigo: string;
  nome: string;
  quantidade: string;
  unidade: string | null;
  ofertas: OfertaItem[];
  /** codigo do fornecedor vencedor, ou null quando ninguem cotou */
  melhorFornecedorCodigo: string | null;
  /** dois ou mais fornecedores com o mesmo menor preco */
  empate: boolean;
}

export type CoberturaFornecedor = "completa" | "parcial" | "nenhuma";

export interface ComparacaoFornecedor {
  codigo: string;
  nome: string;
  itensCotados: number;
  totalItens: number;
  cobertura: CoberturaFornecedor;
  /** so e true quando o fornecedor cotou todos os itens */
  comparavel: boolean;
  /** menor total entre os fornecedores comparaveis */
  maisBarato: boolean;
  totalCentavos: string;
  total: string;
}

export interface OtimizadaLinha {
  itemCodigo: string;
  nome: string;
  quantidade: string;
  unidade: string | null;
  precoUnitario: string;
  totalCentavos: string;
  total: string;
}

export interface OtimizadaFornecedor {
  fornecedorCodigo: string;
  fornecedorNome: string;
  itens: OtimizadaLinha[];
  subtotalCentavos: string;
  subtotal: string;
}

export interface ComparacaoOtimizada {
  totalCentavos: string;
  total: string;
  /** codigos dos itens que nenhum fornecedor cotou */
  itensSemOferta: string[];
  porFornecedor: OtimizadaFornecedor[];
}

export interface ComparacaoCotacao {
  itens: ComparacaoItem[];
  fornecedores: ComparacaoFornecedor[];
  otimizada: ComparacaoOtimizada;
}

/** GET /api/cotacoes/:id/comparacao. */
export interface RespostaComparacao {
  cotacao: { id: string; numero: string; status: string };
  comparacao: ComparacaoCotacao;
  /** precos ainda nao conferidos: nao entram na comparacao */
  pendentes: number;
}

/** Linha de GET /api/cotacoes/:id/pedidos. */
export interface PedidoResumo {
  id: string;
  /** PC-NNNN */
  numero: string;
  fornecedorCodigo: string;
  fornecedorNome: string;
  total: string;
  totalItens: number;
  canceladoEm: string | null;
  temPdf: boolean;
  criadoEm: string;
}

/** POST /api/cotacoes/:id/pedidos. */
export interface ResultadoGerarPedidos {
  pedidos: PedidoResumo[];
  itensSemOferta: string[];
  jaEmPedido: string[];
}

/** Estado publico de um canal: nunca traz host, usuario, senha nem id de caixa. */
export type CanalEstadoApi = { ativo: true } | { ativo: false; motivo: string };

/** Fornecedor na rota de canais: so booleanos e datas do ultimo envio, nunca contato nem link. */
export interface FornecedorCanal {
  id: string;
  codigo: string;
  whatsappValido: boolean;
  emailValido: boolean;
  linkAtivo: boolean;
  enviadoChatwootEm: string | null;
  enviadoEmailEm: string | null;
}

/** GET /api/cotacoes/:id/canais. */
export interface CanaisApi {
  chatwoot: CanalEstadoApi;
  email: CanalEstadoApi;
  linkValidadeDias: number;
  fornecedores: FornecedorCanal[];
}

/** Linha de GET /api/cotacoes/:id/envios (sem telefone, e-mail nem link). */
export interface EnvioLinha {
  id: string;
  /** "cotacao" ou "pedido" */
  tipo: string;
  canal: string;
  status: string;
  erroCodigo: string | null;
  fornecedorCodigo: string | null;
  /** PC-NNNN quando tipo = pedido */
  pedidoNumero: string | null;
  criadoEm: string;
}

/** Resultado de um canal em POST .../enviar. */
export interface ResultadoEnvioApi {
  canal: CanalEnvio;
  status: "enviado" | "erro" | "ignorado";
  codigo?: string;
  mensagem?: string;
  avisos: string[];
}

export type EstadoFila = "aguardando" | "enviando" | "enviado" | "erro" | "cancelado";

/** Um fornecedor na fila de envio um a um. */
export interface EntradaFila {
  fornecedorId: string;
  codigo: string;
  nome: string;
  estado: EstadoFila;
}
