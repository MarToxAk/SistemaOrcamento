// Funcoes puras da pagina Notas de Entrada (Fase 60, plano 60-08; manifestacao e ZIP: quick 261212-cmy).
// Sem imports e so com sintaxe TypeScript apagavel, para o script de checagem do Node importar direto.

export type TipoManifestacao = "confirmacao" | "desconhecimento" | "nao_realizada";
export type StatusManifestacao = "enviando" | "registrada" | "erro";

/** Disponibilidade da manifestacao nesta loja (bloco "manifestacao" da lista; nunca traz CNPJ nem certificado). */
export interface ManifestacaoLoja {
  disponivel: boolean;
  motivo: string;
  ambiente: string | null;
}

/** Item da lista GET /cobranca/notas-entrada (nunca traz o XML nem a chave de acesso). */
export interface NotaEntradaItem {
  id: number;
  tipo: "nfse" | "nfe";
  /** adn | sefaz | sefaz-hom (sefaz-hom so aparece com a loja em homologacao). */
  origem: string | null;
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
  manifestacaoTipo: TipoManifestacao | null;
  manifestacaoStatus: StatusManifestacao | null;
  manifestacaoUltimoErro: string | null;
  podeManifestar: boolean;
  motivoSemManifestar: string | null;
}

export interface RespostaEntradas {
  itens: NotaEntradaItem[];
  manifestacao: ManifestacaoLoja;
  total: number;
  truncado: boolean;
}

export const MANIFESTACAO_INDISPONIVEL: ManifestacaoLoja = {
  disponivel: false,
  motivo: "Manifestação indisponível.",
  ambiente: null,
};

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

function tipoManifestacaoOuNulo(valor: unknown): TipoManifestacao | null {
  return valor === "confirmacao" || valor === "desconhecimento" || valor === "nao_realizada" ? valor : null;
}

function statusManifestacaoOuNulo(valor: unknown): StatusManifestacao | null {
  return valor === "enviando" || valor === "registrada" || valor === "erro" ? valor : null;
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
    origem: textoOuNulo(o.origem),
    numero: textoOuNulo(o.numero),
    serie: textoOuNulo(o.serie),
    emitenteDocumento: textoOuNulo(o.emitenteDocumento),
    emitenteNome: textoOuNulo(o.emitenteNome),
    dataEmissao: textoOuNulo(o.dataEmissao),
    valorTotal: valor,
    cienciaStatus: textoOuNulo(o.cienciaStatus),
    cancelada: o.cancelada === true,
    xmlCompleto: o.xmlCompleto === true,
    manifestacaoTipo: tipoManifestacaoOuNulo(o.manifestacaoTipo),
    manifestacaoStatus: statusManifestacaoOuNulo(o.manifestacaoStatus),
    manifestacaoUltimoErro: textoOuNulo(o.manifestacaoUltimoErro),
    podeManifestar: o.podeManifestar === true,
    motivoSemManifestar: textoOuNulo(o.motivoSemManifestar),
  };
}

function manifestacaoLojaValida(bruto: unknown): ManifestacaoLoja {
  if (!bruto || typeof bruto !== "object") return { ...MANIFESTACAO_INDISPONIVEL };
  const o = bruto as Record<string, unknown>;
  const disponivel = o.disponivel === true;
  return {
    disponivel,
    motivo: textoOuNulo(o.motivo) ?? (disponivel ? "" : MANIFESTACAO_INDISPONIVEL.motivo),
    ambiente: textoOuNulo(o.ambiente),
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
  return { itens, manifestacao: manifestacaoLojaValida(o.manifestacao), total, truncado: o.truncado === true };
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

function seloManifestacao(tipo: TipoManifestacao | null): SituacaoEntrada {
  if (tipo === "confirmacao") return { rotulo: "Confirmada", classe: "pa-pill-success" };
  if (tipo === "desconhecimento") return { rotulo: "Desconhecida", classe: "pa-pill-danger" };
  if (tipo === "nao_realizada") return { rotulo: "Não realizada", classe: "pa-pill-warning" };
  return { rotulo: "Manifestação registrada", classe: "pa-pill-success" };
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
    if (item.manifestacaoStatus === "registrada") situacoes.push(seloManifestacao(item.manifestacaoTipo));
  }
  // Nota do ambiente de homologacao da SEFAZ (so listada com a loja em homologacao): nao vale como nota real.
  if (item.origem === "sefaz-hom") situacoes.push({ rotulo: "Homologação", classe: "pa-pill-warning" });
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

// ---------------------------------------------------------------------------
// Manifestacao conclusiva do destinatario (quick 261212-cmy)
// ---------------------------------------------------------------------------

export const OPCOES_MANIFESTACAO: Array<{ rotulo: string; tipo: TipoManifestacao }> = [
  { rotulo: "Confirmar", tipo: "confirmacao" },
  { rotulo: "Desconheço", tipo: "desconhecimento" },
  { rotulo: "Não realizada", tipo: "nao_realizada" },
];

export const JUSTIFICATIVA_MIN = 15;
export const JUSTIFICATIVA_MAX = 255;

/** Titulo e explicacao de cada resposta, usados no dialogo de confirmacao. */
export const TEXTOS_MANIFESTACAO: Record<TipoManifestacao, { titulo: string; descricao: string }> = {
  confirmacao: {
    titulo: "Confirmar a operação",
    descricao: "Você está informando à SEFAZ que a operação desta NF-e aconteceu e foi recebida.",
  },
  desconhecimento: {
    titulo: "Desconhecer a operação",
    descricao: "Você está informando à SEFAZ que a empresa desconhece esta operação.",
  },
  nao_realizada: {
    titulo: "Operação não realizada",
    descricao: "Você está informando à SEFAZ que a operação desta NF-e não se realizou.",
  },
};

/**
 * Mesmas etapas da funcao de mesmo nome do backend (nfe-manifestacao-conclusiva.util.ts): tira acentos,
 * troca o que nao e ASCII imprimivel por espaco, colapsa espacos e apara. Manter as duas iguais.
 */
export function normalizarJustificativa(texto: unknown): string {
  if (typeof texto !== "string") return "";
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^ -~]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function validarJustificativa(texto: unknown): { ok: true; texto: string } | { ok: false; mensagem: string } {
  const normalizado = normalizarJustificativa(texto);
  if (normalizado.length < JUSTIFICATIVA_MIN || normalizado.length > JUSTIFICATIVA_MAX) {
    return { ok: false, mensagem: `A justificativa deve ter de ${JUSTIFICATIVA_MIN} a ${JUSTIFICATIVA_MAX} caracteres.` };
  }
  return { ok: true, texto: normalizado };
}

/** Corpo enviado ao proxy: so tipo (e a justificativa aparada, so para "nao_realizada"); tipo desconhecido da null. */
export function montarCorpoManifestacao(
  tipo: unknown,
  justificativa?: unknown,
): { tipo: TipoManifestacao; justificativa?: string } | null {
  if (tipo === "confirmacao" || tipo === "desconhecimento") return { tipo };
  if (tipo === "nao_realizada") {
    if (typeof justificativa !== "string") return null;
    return { tipo, justificativa: justificativa.trim() };
  }
  return null;
}

export interface AcoesManifestacao {
  /** Mostra a linha com os tres botoes. */
  botoes: boolean;
  habilitado: boolean;
  /** Por que os botoes estao desabilitados (title); null quando habilitados ou ocultos. */
  motivo: string | null;
  /** Selo da resposta ja registrada (ou do envio em andamento). */
  selo: SituacaoEntrada | null;
  /** Ultimo motivo de rejeicao da SEFAZ (ja saneado pelo servidor). */
  ultimoErro: string | null;
}

/** O que a tela mostra de manifestacao para uma nota; a decisao final e sempre do servidor. */
export function acoesManifestacao(item: NotaEntradaItem, loja: ManifestacaoLoja): AcoesManifestacao {
  const nada: AcoesManifestacao = { botoes: false, habilitado: false, motivo: null, selo: null, ultimoErro: null };
  if (item.tipo !== "nfe" || item.cancelada) return nada;
  if (item.manifestacaoStatus === "registrada") return { ...nada, selo: seloManifestacao(item.manifestacaoTipo) };

  const ultimoErro = item.manifestacaoStatus === "erro" ? item.manifestacaoUltimoErro : null;
  if (item.manifestacaoStatus === "enviando") {
    const selo: SituacaoEntrada = { rotulo: "Enviando", classe: "pa-pill-warning" };
    // Um envio parado ha mais de 5 minutos o servidor libera (podeManifestar true).
    if (!item.podeManifestar) return { botoes: true, habilitado: false, motivo: "Envio em andamento.", selo, ultimoErro };
    return { botoes: true, habilitado: true, motivo: null, selo, ultimoErro };
  }
  if (!loja.disponivel) {
    return { botoes: true, habilitado: false, motivo: loja.motivo || MANIFESTACAO_INDISPONIVEL.motivo, selo: null, ultimoErro };
  }
  if (!item.podeManifestar) {
    return {
      botoes: true,
      habilitado: false,
      motivo: item.motivoSemManifestar ?? "Manifestação indisponível para esta nota.",
      selo: null,
      ultimoErro,
    };
  }
  return { botoes: true, habilitado: true, motivo: null, selo: null, ultimoErro };
}

/** Mensagem do erro do POST de manifestacao (corpo do Nest: message string ou lista; depois error). */
export function mensagemErroManifestacao(status: number, corpo: unknown): string {
  if (status === 0) return "Falha na conexão.";
  if (status === 401) return "Sessão de administrador necessária.";
  if (corpo && typeof corpo === "object") {
    const o = corpo as { message?: unknown; error?: unknown };
    if (typeof o.message === "string" && o.message.trim()) return o.message.trim();
    if (Array.isArray(o.message)) {
      const partes = o.message.filter((m): m is string => typeof m === "string" && m.trim() !== "");
      if (partes.length > 0) return partes.join("; ");
    }
    if (typeof o.error === "string" && o.error.trim()) return o.error.trim();
  }
  return `Erro ao enviar a manifestação (HTTP ${status}).`;
}

// ---------------------------------------------------------------------------
// ZIP em lote
// ---------------------------------------------------------------------------

/** Espelha o limite do backend (LIMITE_NOTAS_ZIP). */
export const LIMITE_NOTAS_ZIP_ENTRADA = 50;

/** Corpo do POST do ZIP: so ids inteiros positivos, sem repeticao, na ordem em que vieram. */
export function montarPayloadZipEntrada(ids: unknown[]): { ids: number[] } {
  const vistos = new Set<number>();
  const resultado: number[] = [];
  for (const id of Array.isArray(ids) ? ids : []) {
    if (typeof id !== "number" || !Number.isInteger(id) || id <= 0 || id > 2147483647) continue;
    if (vistos.has(id)) continue;
    vistos.add(id);
    resultado.push(id);
  }
  return { ids: resultado };
}
