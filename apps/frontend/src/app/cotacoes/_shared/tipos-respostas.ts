/**
 * Tipos das respostas de fornecedores, dos ultimos precos e dos precos de concorrentes (Fase 61, plano 61-14).
 * Somente tipos (contrato do backend: planos 61-05, 61-07 e 61-12). Dinheiro chega como TEXTO decimal ja
 * calculado pelo servidor; o navegador so formata e seleciona.
 */

export type SituacaoResposta = "PENDENTE" | "ACEITA" | "DESCARTADA";

/** Resposta de preco de um fornecedor para um item (codigos I01 e F01). */
export interface RespostaCotacao {
  id: string;
  itemCodigo: string;
  fornecedorCodigo: string;
  /** Texto decimal com 4 casas ("12.5000"). */
  precoUnitario: string;
  prazoDias: number | null;
  observacao: string | null;
  situacao: SituacaoResposta;
  /** CSV, XLSX, LINK ou MANUAL. */
  origem: string;
  atualizadoEm: string;
}

export interface ResumoRespostas {
  total: number;
  pendentes: number;
  aceitas: number;
  descartadas: number;
}

/** GET /api/cotacoes/:id/respostas. */
export interface ListaRespostas {
  cotacao: { id: string; numeroCotacao: number; numero: string; status: string; titulo: string | null };
  itens: Array<{ id: string; codigo: string; nome: string; unidade: string | null; quantidade: string }>;
  fornecedores: Array<{ id: string; codigo: string; nome: string }>;
  respostas: RespostaCotacao[];
  resumo: ResumoRespostas;
}

export interface ErroImportacao {
  linha: number;
  mensagem: string;
}

/** Resultado de POST /api/cotacoes/:id/importar. */
export interface ResumoImportacao {
  importacaoId: string;
  linhasLidas: number;
  linhasGravadas: number;
  linhasMantidas: number;
  semPreco: number;
  erros: ErroImportacao[];
  errosTotal: number;
  avisos: string[];
}

/** Uma fonte do ultimo preco pago (Athos ou NF-e). */
export interface FonteUltimoPreco {
  fonte: "athos" | "nfe";
  /** Texto decimal exato (ate 10 casas na NF-e). */
  preco: string;
  unidade: string | null;
  /** AAAA-MM-DD no calendario de Sao Paulo. */
  dia: string;
  fornecedorNome: string | null;
  fornecedorDocumento: string | null;
  numeroNota: string | null;
}

export interface UltimoPrecoItem {
  itemId: string;
  itemCodigo: string;
  idprodutoAthos: number | null;
  ultimo: FonteUltimoPreco | null;
  athos: FonteUltimoPreco | null;
  nfe: FonteUltimoPreco | null;
  /** Custo do cadastro do Athos: rotulo separado, nunca o ultimo preco pago. */
  custoCadastrado: string | null;
  /** Preco de venda atual no Athos (referencia ao lado dos concorrentes). */
  precoVenda: string | null;
  precoVendaEmPromocao: boolean;
  semReferencia: boolean;
}

/** Alerta de preco do servidor: so existe quando o cotado e estritamente maior que o ultimo pago. */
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

export interface CoberturaNfe {
  nfe: { totalNfe: number; completas: number; comItens: number; semItens: number };
  somenteAthos: boolean;
  athosIndisponivel: boolean;
}

/** GET /api/cotacoes/:id/ultimos-precos. */
export interface UltimosPrecos {
  cotacaoId: string;
  itens: UltimoPrecoItem[];
  alertas: AlertaPreco[];
  cobertura: CoberturaNfe;
}

/** Linha de NF-e candidata a casar com um item (somente sugestao; o operador confirma). */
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

/** Preco de concorrente ou site, separado das respostas de fornecedores. */
export interface LinhaConcorrente {
  id: string;
  itemCodigo: string;
  fonte: string;
  /** Texto decimal com 4 casas ("23.9000"). */
  preco: string;
  /** Somente http ou https; o servidor devolve null para qualquer outra coisa. */
  url: string | null;
  /** AAAA-MM-DD ou null. */
  dataConsulta: string | null;
  observacao: string | null;
  situacao: SituacaoResposta;
}

/** GET /api/cotacoes/:id/concorrentes. */
export interface ListaConcorrentes {
  itens: LinhaConcorrente[];
}

/** Celula da matriz item x fornecedor. */
export type CelulaMatriz =
  | { situacao: "SEM_RESPOSTA" }
  | {
      respostaId: string;
      precoUnitario: string;
      prazoDias: number | null;
      observacao: string | null;
      situacao: SituacaoResposta;
      origem: string;
      alerta: AlertaPreco | null;
    };

export interface LinhaMatriz {
  item: { id: string; codigo: string; nome: string; unidade: string | null; quantidade: string };
  /** Dados do ultimo preco pago do servidor, sem alteracao; null quando o servidor nao trouxe o item. */
  ultimo: UltimoPrecoItem | null;
  /** Uma celula por fornecedor, na ordem dos fornecedores. */
  celulas: Array<{ fornecedor: { id: string; codigo: string; nome: string }; celula: CelulaMatriz }>;
}
