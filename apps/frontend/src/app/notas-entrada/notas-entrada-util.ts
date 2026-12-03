// Funcoes puras da pagina Notas de Entrada (Fase 60, plano 60-08).
// Sem imports e so com sintaxe TypeScript apagavel, para o script de checagem do Node importar direto.

/** Item da lista GET /cobranca/notas-entrada (somente leitura; nunca traz o XML). */
export interface NotaEntradaItem {
  id: number;
  tipo: "nfse" | "nfe";
  numero: string | null;
  serie: string | null;
  emitenteDocumento: string | null;
  emitenteNome: string | null;
  /** ISO 8601. */
  dataEmissao: string | null;
  valorTotal: number | null;
  cienciaStatus: string | null;
  cancelada: boolean;
  xmlCompleto: boolean;
}

export interface RespostaEntradas {
  itens: NotaEntradaItem[];
  total: number;
  truncado: boolean;
}

export interface SituacaoEntrada {
  rotulo: string;
  classe: "pa-pill-danger" | "pa-pill-warning" | "pa-pill-success";
}

export interface FiltrosEntradas {
  tipo?: string;
  de?: string;
  ate?: string;
  busca?: string;
  canceladas?: boolean;
}

function textoOuNulo(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() !== "" ? valor : null;
}

function itemValido(bruto: unknown): NotaEntradaItem | null {
  if (!bruto || typeof bruto !== "object") return null;
  const o = bruto as Record<string, unknown>;
  if (typeof o.id !== "number" || !Number.isInteger(o.id) || o.id <= 0) return null;
  if (o.tipo !== "nfse" && o.tipo !== "nfe") return null;
  const valor = typeof o.valorTotal === "number" && Number.isFinite(o.valorTotal) ? o.valorTotal : null;
  return {
    id: o.id,
    tipo: o.tipo,
    numero: textoOuNulo(o.numero),
    serie: textoOuNulo(o.serie),
    emitenteDocumento: textoOuNulo(o.emitenteDocumento),
    emitenteNome: textoOuNulo(o.emitenteNome),
    dataEmissao: textoOuNulo(o.dataEmissao),
    valorTotal: valor,
    cienciaStatus: textoOuNulo(o.cienciaStatus),
    cancelada: o.cancelada === true,
    xmlCompleto: o.xmlCompleto === true,
  };
}

/** Normaliza o corpo de GET /api/cobranca/notas-entrada; nunca lanca. */
export function normalizarRespostaEntradas(corpo: unknown): RespostaEntradas {
  const o = corpo && typeof corpo === "object" ? (corpo as Record<string, unknown>) : {};
  const itens: NotaEntradaItem[] = [];
  if (Array.isArray(o.itens)) {
    for (const bruto of o.itens) {
      const item = itemValido(bruto);
      if (item) itens.push(item);
    }
  }
  const total = typeof o.total === "number" && Number.isFinite(o.total) && o.total > 0 ? Math.trunc(o.total) : 0;
  return { itens, total, truncado: o.truncado === true };
}

/** Query string da lista (ordem fixa, so a lista branca; valores invalidos sao omitidos). */
export function montarQueryEntradas(filtros: FiltrosEntradas): string {
  const partes: string[] = [];
  if (filtros.tipo === "nfse" || filtros.tipo === "nfe") partes.push(`tipo=${filtros.tipo}`);
  if (typeof filtros.de === "string" && /^\d{4}-\d{2}-\d{2}$/.test(filtros.de)) partes.push(`de=${filtros.de}`);
  if (typeof filtros.ate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(filtros.ate)) partes.push(`ate=${filtros.ate}`);
  if (typeof filtros.busca === "string") {
    const busca = filtros.busca.trim();
    if (busca.length >= 2 && busca.length <= 60) partes.push(`busca=${encodeURIComponent(busca)}`);
  }
  if (filtros.canceladas === true) partes.push("incluirCanceladas=true");
  return partes.join("&");
}

/** Selos de situacao de uma nota de entrada (lista vazia quando nada se aplica). */
export function situacaoEntrada(item: NotaEntradaItem): SituacaoEntrada[] {
  const situacoes: SituacaoEntrada[] = [];
  if (item.cancelada) {
    situacoes.push({ rotulo: "Cancelada", classe: "pa-pill-danger" });
  } else if (!item.xmlCompleto) {
    situacoes.push({ rotulo: "Somente resumo", classe: "pa-pill-warning" });
  }
  if (item.tipo === "nfe") {
    if (item.cienciaStatus === "pendente") situacoes.push({ rotulo: "Ciência pendente", classe: "pa-pill-warning" });
    else if (item.cienciaStatus === "enviada") situacoes.push({ rotulo: "Ciência registrada", classe: "pa-pill-success" });
    else if (item.cienciaStatus === "erro") situacoes.push({ rotulo: "Ciência com erro", classe: "pa-pill-danger" });
  }
  return situacoes;
}

/** XML e PDF so existem com o XML completo da nota. */
export function podeBaixarEntrada(item: { xmlCompleto: boolean }): boolean {
  return item.xmlCompleto === true;
}

/** Nome padrao do arquivo baixado: "Entrada-NFSe-239.xml", "Entrada-NFe-12345.pdf" ou "Entrada-{id}.ext". */
export function nomePadraoEntrada(
  item: { id: number; tipo: "nfse" | "nfe"; numero: string | null },
  extensao: "xml" | "pdf",
): string {
  const numero = (item.numero ?? "").replace(/[^A-Za-z0-9_-]/g, "");
  const rotulo = item.tipo === "nfe" ? "NFe" : "NFSe";
  return numero ? `Entrada-${rotulo}-${numero}.${extensao}` : `Entrada-${item.id}.${extensao}`;
}
