/**
 * Tipos da API de propostas (contrato do backend, planos 55-06 e 56-06). Somente tipos, sem logica.
 * Dinheiro e quantidades chegam como TEXTO ja calculado pelo servidor; o navegador nunca calcula preco.
 * Fase 56: item avulso (sem produto do Athos), numero proprio da proposta, lancamento no Athos opcional,
 * margem em todos os itens com lista de pulados e analise de lista colada.
 */

export type PropostaStatus = "RASCUNHO" | "LANCANDO" | "ENVIADA" | "FECHADA" | "CANCELADA";

/** Endereco do snapshot do cliente do Athos: cada campo pode vir ausente (D-25 mostra "não informado"). */
export interface EnderecoSnapshot {
  logradouro?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  uf?: string | null;
  cep?: string | null;
}

/** Snapshot do cliente do Athos gravado na proposta (campos usados pelas telas). */
export interface ClienteSnapshot {
  idcliente?: number | null;
  tipoPessoa?: "fisico" | "juridico" | null;
  razaoSocial?: string | null;
  nomeFantasia?: string | null;
  /** Somente digitos (CPF ou CNPJ). */
  documento?: string | null;
  endereco?: EnderecoSnapshot | null;
  email?: string | null;
  telefone?: string | null;
  [chave: string]: unknown;
}

/** Sobrescritas de cliente usadas so no PDF (D-16). Somente estas chaves existem; ausente = usa o Athos. */
export interface ClienteOverride {
  razaoSocial?: string;
  documento?: string;
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  cidade?: string;
  uf?: string;
  cep?: string;
}

export interface AjusteItem {
  /** PERCENTUAL so aparece na leitura de item legado; a entrada aceita somente VALOR e MARGEM (Fase 56). */
  tipo: "PERCENTUAL" | "VALOR" | "MARGEM";
  valor: string;
}

export interface ItemProposta {
  id: string;
  sequencia: number;
  /** null = item avulso (sem produto do Athos). */
  idproduto: number | null;
  nomeAthos: string | null;
  nome: string;
  descricaoCurta: string | null;
  unidade: string | null;
  permiteFracionar: boolean;
  quantidade: string;
  precoBase: string;
  ajuste: AjusteItem | null;
  precoUnitario: string;
  totalLinha: string;
  /** null = produto sem custo no Athos (campo NULL ou zerado). */
  custoUnitario: string | null;
  /** Markup sobre o custo, (preco - custo) / custo; null = sem custo. */
  margemPercentual: string | null;
  abaixoDoCusto: boolean;
  /** Item sem produto do Athos, criado so com nome, unidade, quantidade e custo. */
  avulso: boolean;
  /** Preco unitario ainda zerado: falta informar o preco final ou aplicar a margem. */
  semPreco: boolean;
}

export interface AssinanteProposta {
  nome: string;
  cargo: string | null;
  cpf: string | null;
}

/** Assinante em edicao na tela (texto livre; vazio = nao informado). Gravado so ao gerar a proposta (D-19). */
export interface Assinante {
  nome: string;
  cargo: string;
  cpf: string;
}

/** Assinante recente devolvido por GET /api/propostas/assinantes, para reuso (D-19). */
export interface AssinanteRecente {
  nome: string;
  cargo: string | null;
  cpf: string | null;
}

/**
 * Campos do cabecalho aceitos por PATCH /api/propostas/<id> (todos opcionais; null limpa o campo).
 * O assinante NAO faz parte do PATCH: o servidor o recebe somente em gerar (D-19).
 */
export interface CamposCabecalho {
  idclienteAthos?: number | null;
  numeroProcesso?: string | null;
  setorResponsavel?: string | null;
  contatoEmail?: string | null;
  contatoTelefone?: string | null;
  validadeDias?: number;
  prazoEntregaDias?: number;
  observacao?: string | null;
  clienteOverride?: ClienteOverride | null;
}

export interface PropostaDetalhe {
  id: string;
  status: PropostaStatus;
  idclienteAthos: number | null;
  cliente: ClienteSnapshot | null;
  clienteOverride: ClienteOverride | null;
  numeroProcesso: string | null;
  setorResponsavel: string | null;
  contatoEmail: string | null;
  contatoTelefone: string | null;
  validadeDias: number;
  prazoEntregaDias: number;
  observacao: string | null;
  assinante: AssinanteProposta | null;
  total: string;
  idorcamentoAthos: number | null;
  senhaBalcao: number | null;
  /** Numero proprio da proposta (independente do orcamento do Athos). */
  numeroProposta: number | null;
  /** Numero formatado para exibicao, vindo pronto do servidor. */
  numeroExibicao: string | null;
  /** Verdadeiro enquanto o lancamento opcional no Athos esta em andamento. */
  lancamentoAthosEmAndamento: boolean;
  /** Se o botao "Lancar no Athos" esta disponivel e, quando nao, os motivos em texto. */
  lancarNoAthos: { disponivel: boolean; motivos: string[] };
  /** Decisao do servidor: itens podem ser associados a um produto do Athos (rascunho ou enviada ainda nao lancada no Athos). */
  podeAssociarProduto: boolean;
  athosData: string | null;
  athosHora: string | null;
  pdfDisponivel: boolean;
  /** Verdadeiro quando o PDF guardado leva a assinatura ICP-Brasil (estado do servidor). */
  pdfAssinado: boolean;
  /** Estado da assinatura; os textos (motivo e aviso) vem prontos do servidor. */
  assinatura: { assinado: boolean; motivo: string | null; avisoCertificado: string | null };
  duplicadaDeId: string | null;
  criadoEm: string;
  atualizadoEm: string;
  enviadaEm: string | null;
  /** Conversa do Chatwoot que recebeu o PDF no ultimo envio (D-26); null = nunca enviada. */
  chatwootConversationId: number | null;
  /** Instante do ultimo envio do PDF pelo Chatwoot (D-26); null = nunca enviada. */
  enviadaChatwootEm: string | null;
  fechadaEm: string | null;
  canceladaEm: string | null;
  itens: ItemProposta[];
}

export interface PropostaResumo {
  id: string;
  status: PropostaStatus;
  idclienteAthos: number | null;
  clienteNome: string | null;
  numeroProcesso: string | null;
  numeroProposta: number | null;
  numeroExibicao: string | null;
  total: string;
  quantidadeItens: number;
  idorcamentoAthos: number | null;
  senhaBalcao: number | null;
  pdfDisponivel: boolean;
  pdfAssinado: boolean;
  criadoEm: string;
  atualizadoEm: string;
  enviadaEm: string | null;
  fechadaEm: string | null;
  canceladaEm: string | null;
}

/** Item que "Aplicar margem em todos" nao tocou por falta de custo. */
export interface PuladoMargem {
  id: string;
  sequencia: number;
  nome: string;
}

/** Resposta de POST /api/propostas/:id/aplicar-margem: o detalhe da proposta mais os itens pulados. */
export interface PropostaComPulados extends PropostaDetalhe {
  pulados: PuladoMargem[];
}

/** Resumo da importacao de um orcamento do Athos (quick 261211-eo9). */
export interface ResumoImportacaoOrcamento {
  idorcamento: number;
  itensImportados: number;
  avulsos: Array<{
    sequenciaOrcamento: number;
    nome: string;
    motivo: "PRODUTO_INDISPONIVEL" | "QUANTIDADE_FRACIONADA";
  }>;
  clienteDefinido: boolean;
  orcamentoCancelado: boolean;
}

/** Resposta de POST /api/propostas/:id/importar-orcamento: o detalhe da proposta mais o resumo da importacao. */
export interface PropostaComImportacao extends PropostaDetalhe {
  importacao: ResumoImportacaoOrcamento;
}

/** Linha de uma lista colada, como o servidor a analisou. */
export interface LinhaAnalisada {
  linha: number;
  textoOriginal: string;
  nome?: string;
  /** O servidor devolve texto decimal canonico ("10", "2.5"); numero tambem e aceito. */
  quantidade?: string | number;
  unidade?: string;
  erro?: string;
  ignorada?: boolean;
}

/** Resposta da analise de uma lista colada (nada e gravado ate o vendedor confirmar). */
export interface AnaliseLista {
  linhas: LinhaAnalisada[];
  validas: number;
  invalidas: number;
  ignoradas: number;
}

/** Corpo de POST /api/propostas/:id/itens para item avulso. Nunca ha preco: o servidor decide. */
export interface ItemAvulsoEntrada {
  nome: string;
  quantidade: number;
  unidade?: string;
  custoUnitario?: number;
}

export interface ListaPropostas {
  itens: PropostaResumo[];
  total: number;
  pagina: number;
  tamanho: number;
}

export interface ProdutoBusca {
  idproduto: number;
  descricao: string;
  descricaoCurta: string | null;
  marca: string | null;
  referencia: string | null;
  codigoBarra: string | null;
  /** Texto de precovendaproduto; null quando o Athos nao tem preco. */
  preco: string | null;
  emPromocao: boolean;
  estoqueLoja: string;
  estoqueDeposito: string;
  permiteFracionar: boolean;
  unidade: string | null;
  /** null = produto sem custo no Athos. */
  custoUnitario: string | null;
}

/** Corpo de erro do backend (PropostaError) ou do proxy ({ error }). */
export interface ErroApi {
  statusCode?: number;
  codigo?: string;
  mensagem?: string;
  error?: string;
}

/** Rotulos de exibicao do status (dados constantes, sem regra de negocio). */
export const STATUS_ROTULO: Record<PropostaStatus, string> = {
  RASCUNHO: "Rascunho",
  LANCANDO: "Lançando",
  ENVIADA: "Enviada",
  FECHADA: "Fechada",
  CANCELADA: "Cancelada",
};

/** Variante da pilula `pa-pill-*` do admin por status. */
export const STATUS_PILL: Record<PropostaStatus, "secondary" | "warning" | "success" | "danger"> = {
  RASCUNHO: "secondary",
  LANCANDO: "secondary",
  ENVIADA: "warning",
  FECHADA: "success",
  CANCELADA: "danger",
};
