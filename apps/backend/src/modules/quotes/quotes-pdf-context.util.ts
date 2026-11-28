/**
 * Contexto do PDF de ORCAMENTO (quick 261128-g1i).
 *
 * Modulo PURO: sem Nest, sem I/O. Extraido de `QuotesPdfStorageService.renderHtml` sem mudar comportamento:
 * producao (renderHtml) e documentacao (template base para IA) montam o contexto pela MESMA funcao, entao
 * uma variavel nova no builder aparece nos dois lugares (e o teste de cobertura do catalogo cobra a doc).
 */

export type QuotePdfData = {
  idorcamento_interno: number;
  idorcamento?: number;
  dataorcamento?: string;
  cliente?: { nome?: string | null; telefone?: string | null; email?: string | null };
  vendedorNome?: string | null;
  validade?: string | null;
  prazoEntrega?: string | null;
  condicaoPagamento?: string | null;
  observacoes?: string | null;
  itens?: Array<{
    sequenciaitem?: number;
    produto?: { descricaoproduto?: string; descricaocurta?: string };
    quantidadeitem?: number;
    valoritem?: number;
    valordesconto?: number;
    orcamentovalorfinalitem?: number;
  }>;
  carimbos?: {
    itens?: Array<{ numero?: number; carimbo?: string | null; dimensoes?: string | null; descricao?: string | null }>;
  };
  totais?: { valor?: number; desconto?: number; valoracrescimo?: number };
};

/** Dados da empresa que o servico le da configuracao (ConfigService) e entrega ao template. */
export type EmpresaOrcamentoPdf = {
  nome: string;
  cnpj: string;
  endereco: string;
  /** Logo ja resolvido para data URI (a rede do render e bloqueada); indefinido = sem logo. */
  logoUrl?: string;
  cor: string;
  telefones: string;
  email: string;
  instagram: string;
};

export function formatDate(input?: string | null): string {
  if (!input) return "Nao informado";
  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) return input;
  return new Intl.DateTimeFormat("pt-BR").format(parsed);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value ?? 0));
}

/** Devolve EXATAMENTE o objeto que o template de orcamento recebe ao renderizar. */
export function montarContextoOrcamento(payload: QuotePdfData, empresa: EmpresaOrcamentoPdf) {
  const itens = (payload.itens ?? []).map((item) => ({
    sequenciaitem: item.sequenciaitem ?? "-",
    produto: {
      descricaoproduto: item.produto?.descricaoproduto ?? "Item sem descricao",
      descricaocurta: item.produto?.descricaocurta,
    },
    quantidadeitem: formatNumber(item.quantidadeitem ?? 0),
    valoritem: formatCurrency(item.valoritem ?? 0),
    orcamentovalorfinalitem: formatCurrency(item.orcamentovalorfinalitem ?? 0),
  }));

  const carimbos = (payload.carimbos?.itens ?? []).map((item, index) => ({
    numero: item.numero ?? index + 1,
    carimbo: item.carimbo ?? "BORRACHA",
    dimensoes: item.dimensoes ?? "-",
    descricao: item.descricao ?? "-",
  }));

  return {
    idorcamento: payload.idorcamento ?? payload.idorcamento_interno,
    dataorcamento: formatDate(payload.dataorcamento),
    cliente: {
      nome: payload.cliente?.nome ?? "Nao informado",
      telefone: payload.cliente?.telefone ?? "Nao informado",
      email: payload.cliente?.email ?? "Nao informado",
    },
    vendedorNome: payload.vendedorNome ?? "Nao informado",
    validade: payload.validade ?? "Nao informado",
    prazoEntrega: formatDate(payload.prazoEntrega),
    condicaoPagamento: payload.condicaoPagamento ?? "Nao informado",
    observacoes: payload.observacoes ?? "Sem observacoes",
    itens,
    carimbos: {
      itens: carimbos,
    },
    totais: {
      valor: formatCurrency(payload.totais?.valor ?? 0),
      desconto: formatCurrency(payload.totais?.desconto ?? 0),
    },
    empresaNome: empresa.nome,
    empresaCnpj: empresa.cnpj,
    empresaEndereco: empresa.endereco,
    empresaLogoUrl: empresa.logoUrl,
    empresaCor: empresa.cor,
    // Contato (D-07)
    empresaTelefones: empresa.telefones,
    empresaEmail: empresa.email,
    empresaInstagram: empresa.instagram,
  };
}
