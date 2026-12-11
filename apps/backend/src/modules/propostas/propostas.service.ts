import { Injectable, Logger } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { Proposta, PropostaItem } from "@prisma/client";

import { AthosService, ClientePropostaDetalhe } from "../integrations/athos/athos.service";
import {
  CalcOrcamentoError,
  centavosParaTexto,
  milliParaTexto,
  paraCentavos,
  paraMilli,
} from "../integrations/athos/athos-orcamento-calc.util";
import { AthosOrcamentoService, OrcamentoAthosError } from "../integrations/athos/athos-orcamento.service";
import { refDoOrcamento } from "../integrations/athos/athos-orcamento-idempotencia.service";
import { PrismaService } from "../database/prisma.service";
import {
  AddItemPropostaDto,
  AddItensLoteDto,
  AnalisarListaDto,
  AplicarMargemDto,
  AssociarProdutoItemDto,
  CreatePropostaDto,
  GerarPropostaDto,
  ImportarOrcamentoAthosDto,
  LancarNoAthosDto,
  ListarPropostasQueryDto,
  SalvarConfigBancariaDto,
  UpdateItemPropostaDto,
  UpdatePropostaDto,
} from "./dto/propostas.dto";
import { PropostaError } from "./propostas.errors";
import { AnaliseLista, analisarListaProposta } from "./propostas-lista.util";
import { formatarNumeroProposta, numeroExibicaoProposta, parseNumeroProposta } from "./propostas-numero.util";
import type { EstadoAssinaturaServidor } from "./propostas-assinatura.util";
import { PropostasPdfService } from "./propostas-pdf.service";
import type { PdfSnapshotProposta, PropostaParaPdf } from "./propostas-pdf.util";
import { precosUnitariosDoOrcamentoAthos } from "./propostas-importar-orcamento.util";
import {
  CalcPropostaError,
  MAX_LINHAS_PROPOSTA,
  calcularItemProposta,
  calcularLinhasProposta,
  calcularLinhasPropostaTolerante,
  calcularMargem,
  parseMargemMilli,
  parsePercentualMilli,
  parsePrecoDigitadoMilli,
  AjustePreco,
} from "./propostas-calc.util";

// ---------------------------------------------------------------------------
// Contrato de resposta (consumido pelo frontend, planos 55-09/55-10). Dinheiro sempre como texto decimal.
// ---------------------------------------------------------------------------

export interface PropostaItemDetalhe {
  id: string;
  sequencia: number;
  /** null = item avulso, sem cadastro no Athos (Fase 56). */
  idproduto: number | null;
  nomeAthos: string | null;
  nome: string;
  descricaoCurta: string | null;
  unidade: string | null;
  permiteFracionar: boolean;
  /** "2.000" */
  quantidade: string;
  /** "3.456" (snapshot do precovendaproduto) */
  precoBase: string;
  ajuste: { tipo: AjustePreco["tipo"]; valor: string } | null;
  /** "3.85" */
  precoUnitario: string;
  /** "7.70" */
  totalLinha: string;
  /** "1.283"; null = produto sem custo no Athos (campo NULL ou zerado; o snapshot guarda 0). */
  custoUnitario: string | null;
  /** "200.078" (markup sobre o custo, percentual com 3 casas, pode ser negativo); null = sem custo. */
  margemPercentual: string | null;
  abaixoDoCusto: boolean;
  /** true = item sem cadastro no Athos (idproduto nulo), digitado pelo vendedor (Fase 56). */
  avulso: boolean;
  /** true = preco unitario ainda zero: o vendedor precisa definir margem ou valor antes de gerar. */
  semPreco: boolean;
}

/** Estado da assinatura digital do PDF oficial no detalhe (Fase 57). Vocabulario fechado: nunca PEM, caminho nem texto de biblioteca. */
export interface AssinaturaDetalhe {
  assinado: boolean;
  /** Por que o PDF guardado nao esta assinado (ou ainda nao existe); null quando assinado ou sem o que explicar. */
  motivo: string | null;
  /** "Certificado A1 vence em N dia(s)." quando o certificado vence em menos de 30 dias; null caso contrario. */
  avisoCertificado: string | null;
}

export interface PropostaDetalhe {
  id: string;
  status: string;
  idclienteAthos: number | null;
  cliente: Record<string, unknown> | null;
  clienteOverride: Record<string, unknown> | null;
  numeroProcesso: string | null;
  setorResponsavel: string | null;
  contatoEmail: string | null;
  contatoTelefone: string | null;
  validadeDias: number;
  prazoEntregaDias: number;
  observacao: string | null;
  assinante: { nome: string; cargo: string | null; cpf: string | null } | null;
  /** "123.45" */
  total: string;
  idorcamentoAthos: number | null;
  /** Numero proprio da proposta (Fase 56), inteiro da sequence; null em rascunho e em propostas legadas. */
  numeroProposta: number | null;
  /** "P-0001"; propostas legadas da Fase 55 mostram o numero do Athos; null em rascunho. */
  numeroExibicao: string | null;
  senhaBalcao: number | null;
  /** true enquanto o lancamento opcional no Athos esta reservado e ainda sem orcamento gravado (reserva presa ou em curso). */
  lancamentoAthosEmAndamento: boolean;
  /** Decisao do servidor para o botao "Lancar no Athos": habilitado ou a lista do que falta (o navegador nao decide, D-02). */
  lancarNoAthos: { disponivel: boolean; motivos: string[] };
  /** Decisao do servidor: o navegador so mostra os controles de associar produto do Athos aos itens (quick 261130-gzw). */
  podeAssociarProduto: boolean;
  athosData: string | null;
  athosHora: string | null;
  pdfDisponivel: boolean;
  /** true quando o PDF oficial guardado esta assinado digitalmente (Fase 57, D-10). */
  pdfAssinado: boolean;
  /** Estado da assinatura para a tela; o motivo e calculado a cada leitura e nunca guardado (D-14). */
  assinatura: AssinaturaDetalhe;
  duplicadaDeId: string | null;
  criadoEm: Date;
  atualizadoEm: Date;
  enviadaEm: Date | null;
  /** Conversa do Chatwoot que recebeu o PDF por ultimo e quando (Fase 58, D-26); nulos ate o primeiro envio. */
  chatwootConversationId: number | null;
  enviadaChatwootEm: Date | null;
  fechadaEm: Date | null;
  canceladaEm: Date | null;
  itens: PropostaItemDetalhe[];
}

export type PropostaComItens = Proposta & { itens: PropostaItem[] };

/** Resposta de aplicar margem em todos: o detalhe mais os itens sem custo, que ficaram como estavam. */
export type PropostaComPulados = PropostaDetalhe & {
  pulados: Array<{ id: string; sequencia: number; nome: string }>;
};

/** Resumo da importacao de um orcamento do Athos (quick 261211-eo9): sem senha do balcao nem totais do Athos. */
export interface ResumoImportacaoOrcamento {
  idorcamento: number;
  itensImportados: number;
  /** Itens que entraram como avulsos (sem vinculo com o produto do Athos), com o motivo. */
  avulsos: Array<{
    sequenciaOrcamento: number;
    nome: string;
    motivo: "PRODUTO_INDISPONIVEL" | "QUANTIDADE_FRACIONADA";
  }>;
  clienteDefinido: boolean;
  orcamentoCancelado: boolean;
}

/** Resposta da importacao: o detalhe da proposta mais o resumo da importacao. */
export type PropostaComImportacao = PropostaDetalhe & { importacao: ResumoImportacaoOrcamento };

/** Linha da listagem: sem itens, custo ou margem. */
export interface PropostaResumo {
  id: string;
  status: string;
  idclienteAthos: number | null;
  /** razaoSocial (ou nomeFantasia) do snapshot do cliente. */
  clienteNome: string | null;
  numeroProcesso: string | null;
  /** "123.45" */
  total: string;
  quantidadeItens: number;
  idorcamentoAthos: number | null;
  numeroProposta: number | null;
  numeroExibicao: string | null;
  senhaBalcao: number | null;
  pdfDisponivel: boolean;
  /** true quando o PDF oficial guardado esta assinado digitalmente (selo da lista, D-10). */
  pdfAssinado: boolean;
  criadoEm: Date;
  atualizadoEm: Date;
  enviadaEm: Date | null;
  fechadaEm: Date | null;
  canceladaEm: Date | null;
}

export interface PropostaListagem {
  itens: PropostaResumo[];
  total: number;
  pagina: number;
  tamanho: number;
}

/** Resposta de gerar (Fase 56): proposta emitida localmente, com numero proprio e se o PDF oficial ficou disponivel. */
export interface PropostaGerada {
  id: string;
  status: "ENVIADA";
  /** Inteiro da sequence do Postgres (nunca BigInt). */
  numeroProposta: number;
  /** "P-0001" */
  numeroExibicao: string;
  pdfDisponivel: boolean;
  /** Presente quando a emissao ocorreu mas o PDF nao foi gerado (o snapshot segue gravado para regerar). */
  aviso?: string;
}

/** Resposta do lancamento no Athos (shape da Fase 55): proposta ENVIADA, numero do Athos e se o PDF oficial ficou disponivel. */
export interface PropostaLancadaNoAthos {
  id: string;
  status: "ENVIADA";
  idorcamentoAthos: number;
  senhaBalcao: number;
  pdfDisponivel: boolean;
  /** Presente quando o lancamento ocorreu mas o PDF nao foi gerado (o snapshot segue gravado para regerar). */
  aviso?: string;
}

/**
 * Resposta de recuperarLancamento: (1) finalizada como ENVIADA com o orcamento achado no Athos; (2) proposta LANCANDO
 * legada devolvida a RASCUNHO quando o Athos nao tem o orcamento; (3) reserva do lancamento opcional liberada
 * (`liberada: true`): a proposta segue ENVIADA, com o PDF emitido, e pode ser lancada de novo.
 */
export type PropostaRecuperada =
  | PropostaLancadaNoAthos
  | { id: string; status: "RASCUNHO"; mensagem: string }
  | { id: string; status: "ENVIADA"; liberada: true; mensagem: string };

/** Dados bancarios da proposta (D-18) como a tela de configuracao le e grava. */
export interface ConfigBancariaProposta {
  bancoNome: string;
  agencia: string;
  conta: string;
  titular: string;
  documentoTitular: string;
  /** true quando agencia e conta estao preenchidas (sem isso o PDF responde PDF_INDISPONIVEL). */
  completa: boolean;
  atualizadoEm: string | null;
}

export interface AssinanteRecente {
  nome: string;
  cargo: string | null;
  cpf: string | null;
}

const TAMANHO_PADRAO = 20;
const TAMANHO_MAXIMO = 100;
const ASSINANTES_MAX = 10;
const ASSINANTES_CONSULTA = 50;
const INT4_MAX = 2147483647;
/** Tempo minimo em LANCANDO antes de recuperarLancamento agir (T-55-62): o lancamento original ja terminou ou morreu. */
const RECUPERACAO_APOS_MS = 120_000;

/**
 * Codigos do Athos cuja transacao foi REVERTIDA (nada gravado): a proposta volta a RASCUNHO. Qualquer outro
 * erro (timeout, queda, ERRO_BANCO, desconhecido) e ambiguo: o COMMIT pode ter ocorrido.
 */
const CODIGOS_ATHOS_DEFINITIVOS: ReadonlySet<string> = new Set([
  "ESCRITA_DESABILITADA",
  "VALOR_INVALIDO",
  "VALOR_FORA_DO_LIMITE",
  "CLIENTE_INEXISTENTE",
  "PRODUTO_INEXISTENTE",
  "PRODUTO_INATIVO",
  "QUANTIDADE_FRACIONADA",
  "CONFIG_INVALIDA",
  "FORMA_PAGAMENTO_INVALIDA",
  "PERMISSAO_NEGADA",
]);

/** Mensagem fixa de um PropostaError PDF_INDISPONIVEL (ex.: falha ao assinar); null para qualquer outro erro. */
function mensagemFixaDoPdfIndisponivel(err: unknown): string | null {
  if (!(err instanceof PropostaError) || err.codigo !== "PDF_INDISPONIVEL") return null;
  const corpo = err.getResponse();
  if (typeof corpo === "object" && corpo !== null && "mensagem" in corpo) {
    const m = (corpo as { mensagem?: unknown }).mensagem;
    return typeof m === "string" && m.trim() !== "" ? m : null;
  }
  return null;
}

/** Status em que o PDF oficial existe (proposta lancada no Athos). */
const STATUS_COM_PDF: readonly string[] = ["ENVIADA", "FECHADA", "CANCELADA"];

/** Transicoes manuais de status (D-06, D-10): status de origem permitidos para cada destino. */
const TRANSICAO_PARA_FECHADA: readonly string[] = ["ENVIADA"];
const TRANSICAO_PARA_CANCELADA: readonly string[] = ["RASCUNHO", "ENVIADA", "FECHADA"];

/** So rascunho e cancelada podem ser excluidas; enviada, fechada, lancando e qualquer PDF assinado nunca. */
export const STATUS_EXCLUIVEL: readonly string[] = ["RASCUNHO", "CANCELADA"];

/** Orcamento do Athos achado ou criado para a proposta. */
interface OrcamentoLancado {
  idorcamento: number;
  senhabalcao: number;
  data: string;
  hora: string;
}

// ---------------------------------------------------------------------------
// Conversoes Decimal -> texto (o Prisma devolve Decimal; o fake de teste devolve texto ou numero)
// ---------------------------------------------------------------------------

const dec = (v: unknown): string => String(v ?? "0");

function milliDe(v: unknown): bigint {
  return paraMilli(dec(v));
}

function centavosDe(v: unknown): bigint {
  return paraCentavos(dec(v));
}

/** Ajuste guardado no item (tipo e valor em texto canonico) ou null quando nao ha ajuste. */
function ajusteArmazenado(item: PropostaItem): { tipo: AjustePreco["tipo"]; valor: string } | null {
  if (item.ajusteTipo !== "PERCENTUAL" && item.ajusteTipo !== "VALOR" && item.ajusteTipo !== "MARGEM") return null;
  if (item.ajusteValor === null || item.ajusteValor === undefined) return null;
  let valor: string;
  if (item.ajusteTipo === "PERCENTUAL") valor = milliParaTexto(parsePercentualMilli(dec(item.ajusteValor)));
  else if (item.ajusteTipo === "MARGEM") valor = milliParaTexto(parseMargemMilli(dec(item.ajusteValor)));
  else valor = milliParaTexto(milliDe(item.ajusteValor));
  return { tipo: item.ajusteTipo, valor };
}

function itemParaDetalhe(item: PropostaItem): PropostaItemDetalhe {
  const precoMilli = milliDe(item.precoUnitario);
  const custoMilli = milliDe(item.custoUnitario);
  const semPreco = precoMilli <= 0n;
  // calcularMargem lanca com preco zero: item sem preco nao tem margem nem destaque de abaixo do custo.
  const { margemMilli, abaixoDoCusto } = semPreco
    ? { margemMilli: null, abaixoDoCusto: false }
    : calcularMargem({ precoMilli, custoMilli });
  return {
    id: item.id,
    sequencia: item.sequencia,
    idproduto: item.idproduto ?? null,
    nomeAthos: item.nomeAthos ?? null,
    nome: item.nome,
    descricaoCurta: item.descricaoCurta ?? null,
    unidade: item.unidade ?? null,
    permiteFracionar: item.permiteFracionar,
    quantidade: milliParaTexto(milliDe(item.quantidade)),
    precoBase: milliParaTexto(milliDe(item.precoBase)),
    ajuste: ajusteArmazenado(item),
    precoUnitario: milliParaTexto(precoMilli),
    totalLinha: centavosParaTexto(centavosDe(item.totalLinha)),
    custoUnitario: custoMilli > 0n ? milliParaTexto(custoMilli) : null,
    margemPercentual: margemMilli === null ? null : milliParaTexto(margemMilli),
    abaixoDoCusto,
    avulso: item.idproduto === null || item.idproduto === undefined,
    semPreco,
  };
}

/** Reserva do lancamento opcional presa ou em curso: `lancandoAthosEm` preenchido e nenhum orcamento gravado. */
function reservaDoLancamentoPresa(p: { lancandoAthosEm?: Date | string | null; idorcamentoAthos?: number | null }): boolean {
  return p.lancandoAthosEm !== null && p.lancandoAthosEm !== undefined && (p.idorcamentoAthos === null || p.idorcamentoAthos === undefined);
}

/**
 * Disponibilidade do botao "Lancar no Athos" (Fase 56): `disponivel` so com a lista de motivos vazia e a proposta
 * ENVIADA. Mesmas regras e mesmas frases de `lancarNoAthos` (os requisitos vem de `motivosRequisitosLancamento`,
 * fonte unica); funcao pura, sem tocar o Athos nem a flag de escrita (que o servidor confere ao lancar).
 */
export function calcularDisponibilidadeLancamento(p: {
  status: string;
  idclienteAthos?: number | null;
  idorcamentoAthos?: number | null;
  lancandoAthosEm?: Date | string | null;
  itens: Array<{ sequencia: number; idproduto?: number | null }>;
}): { disponivel: boolean; motivos: string[] } {
  let motivos: string[];
  if (p.status === "RASCUNHO") {
    motivos = ["Gere a proposta antes de lancar no Athos."];
  } else if (p.status === "FECHADA" || p.status === "CANCELADA") {
    motivos = ["So propostas enviadas podem ser lancadas no Athos."];
  } else if (p.status === "LANCANDO") {
    motivos = ["Lancamento da versao anterior em andamento: use Recuperar lancamento."];
  } else if (p.idorcamentoAthos !== null && p.idorcamentoAthos !== undefined) {
    motivos = [`Ja lancada no Athos (orcamento ${p.idorcamentoAthos}).`];
  } else if (reservaDoLancamentoPresa(p)) {
    motivos = ["Lancamento no Athos em andamento: use Recuperar lancamento."];
  } else {
    motivos = motivosRequisitosLancamento(p);
  }
  return { disponivel: p.status === "ENVIADA" && motivos.length === 0, motivos };
}

/** Associar produto do Athos a item (quick 261130-gzw): so rascunho ou enviada ainda nao lancada e sem lancamento em curso. */
export function calcularPodeAssociarProduto(p: {
  status: string;
  idorcamentoAthos?: number | null;
  lancandoAthosEm?: Date | string | null;
}): boolean {
  return (
    (p.status === "RASCUNHO" || p.status === "ENVIADA") &&
    (p.idorcamentoAthos === null || p.idorcamentoAthos === undefined) &&
    (p.lancandoAthosEm === null || p.lancandoAthosEm === undefined)
  );
}

export const MOTIVO_PDF_AINDA_NAO_GERADO = "O PDF assinado ainda nao foi gerado; ao baixar, o sistema tenta gerar e assinar de novo.";
export const MOTIVO_EMITIDA_ANTES_DA_ASSINATURA = "Proposta emitida antes da assinatura digital; o arquivo guardado nao e reescrito.";

/**
 * Estado da assinatura no detalhe (Fase 57, D-02, D-07, D-08, D-14). Funcao pura, calculada a cada leitura a partir do
 * estado atual do servidor: o motivo nunca e guardado, entao nao fica velho quando a flag liga ou o certificado renova.
 * `estado` nulo (indisponivel) nunca gera motivo. Os textos vem do vocabulario fechado do util de assinatura ou das
 * duas frases fixas acima: nunca PEM, caminho nem mensagem de biblioteca.
 */
export function calcularAssinaturaDetalhe(
  p: { status: string; numeroProposta?: number | null; idorcamentoAthos?: number | null; pdfObjectName?: string | null; pdfAssinado?: boolean | null },
  estado: EstadoAssinaturaServidor | null,
): AssinaturaDetalhe {
  const assinado = p.pdfAssinado === true;
  const avisoCertificado = estado?.ativa === true ? estado.avisoCertificado : null;
  const base = { assinado, avisoCertificado };
  if (assinado || !estado) return { ...base, motivo: null };

  // Ativa mas sem certificado utilizavel: o motivo do servidor explica (D-02).
  const ativaSemCertificado = estado.ativa && !estado.assinavel;
  const emitida = STATUS_COM_PDF.includes(p.status) && (p.numeroProposta != null || p.idorcamentoAthos != null);
  if (!emitida) {
    // Rascunho: aviso antecipado so quando a assinatura esta ligada e nao vai funcionar.
    return { ...base, motivo: ativaSemCertificado ? estado.motivo : null };
  }
  if (!p.pdfObjectName) {
    if (ativaSemCertificado) return { ...base, motivo: estado.motivo };
    if (estado.ativa && estado.assinavel) return { ...base, motivo: MOTIVO_PDF_AINDA_NAO_GERADO };
    return { ...base, motivo: null };
  }
  // Emitida com arquivo guardado sem assinatura.
  if (!estado.ativa || ativaSemCertificado) return { ...base, motivo: estado.motivo };
  return { ...base, motivo: MOTIVO_EMITIDA_ANTES_DA_ASSINATURA };
}

/** Monta a resposta administrativa da proposta (com custo e margem por item). Nunca expoe pdfSnapshot. */
export function montarDetalhe(p: PropostaComItens, estadoAssinatura: EstadoAssinaturaServidor | null = null): PropostaDetalhe {
  const itens = [...p.itens].sort((a, b) => a.sequencia - b.sequencia).map(itemParaDetalhe);
  return {
    id: p.id,
    status: p.status,
    idclienteAthos: p.idclienteAthos ?? null,
    cliente: (p.clienteSnapshot as Record<string, unknown> | null) ?? null,
    clienteOverride: (p.clienteOverride as Record<string, unknown> | null) ?? null,
    numeroProcesso: p.numeroProcesso ?? null,
    setorResponsavel: p.setorResponsavel ?? null,
    contatoEmail: p.contatoEmail ?? null,
    contatoTelefone: p.contatoTelefone ?? null,
    validadeDias: p.validadeDias,
    prazoEntregaDias: p.prazoEntregaDias,
    observacao: p.observacao ?? null,
    assinante: p.assinanteNome ? { nome: p.assinanteNome, cargo: p.assinanteCargo ?? null, cpf: p.assinanteCpf ?? null } : null,
    total: centavosParaTexto(centavosDe(p.totalValor)),
    idorcamentoAthos: p.idorcamentoAthos ?? null,
    numeroProposta: p.numeroProposta ?? null,
    numeroExibicao: numeroExibicaoProposta(p),
    senhaBalcao: p.senhaBalcao ?? null,
    lancamentoAthosEmAndamento: reservaDoLancamentoPresa(p),
    lancarNoAthos: calcularDisponibilidadeLancamento(p),
    podeAssociarProduto: calcularPodeAssociarProduto(p),
    athosData: p.athosData ?? null,
    athosHora: p.athosHora ?? null,
    pdfDisponivel: !!p.pdfObjectName,
    pdfAssinado: p.pdfAssinado === true,
    assinatura: calcularAssinaturaDetalhe(p, estadoAssinatura ?? null),
    duplicadaDeId: p.duplicadaDeId ?? null,
    criadoEm: p.criadoEm,
    atualizadoEm: p.atualizadoEm,
    enviadaEm: p.enviadaEm ?? null,
    chatwootConversationId: p.chatwootConversationId ?? null,
    enviadaChatwootEm: p.enviadaChatwootEm ?? null,
    fechadaEm: p.fechadaEm ?? null,
    canceladaEm: p.canceladaEm ?? null,
    itens,
  };
}

// ---------------------------------------------------------------------------
// Helpers de validacao
// ---------------------------------------------------------------------------

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CHAVES_OVERRIDE = ["razaoSocial", "documento", "logradouro", "numero", "complemento", "bairro", "cidade", "uf", "cep"] as const;
const LIMITE_OVERRIDE = 200;

/** Calculo do util (plano 55-01) para erro HTTP legivel. */
function converterErroCalculo(err: unknown): never {
  if (err instanceof CalcPropostaError) {
    throw new PropostaError(err.codigo === "LIMITE_ITENS" ? "LIMITE_ITENS" : "VALOR_INVALIDO", err.message, 422);
  }
  if (err instanceof CalcOrcamentoError) {
    throw new PropostaError("VALOR_INVALIDO", err.message, 422);
  }
  throw err;
}

/** undefined = nao alterar; null ou texto vazio = limpar; texto = valor aparado. */
function textoOpcional(v: string | null | undefined): string | null | undefined {
  if (v === undefined) return undefined;
  if (v === null) return null;
  const t = v.trim();
  return t === "" ? null : t;
}

function diasValidos(v: number | undefined, campo: string): number | undefined {
  if (v === undefined) return undefined;
  if (!Number.isInteger(v) || v < 1 || v > 365) {
    throw new PropostaError("VALOR_INVALIDO", `${campo} deve ser um numero inteiro de 1 a 365.`, 422);
  }
  return v;
}

/**
 * Requisitos do lancamento opcional no Athos (Fase 56) que dependem so dos dados da proposta: cliente do Athos e
 * todos os itens com produto do Athos. Fonte unica das frases: `lancarNoAthos` as junta no 422 e o detalhe as
 * devolve em `lancarNoAthos.motivos` (o navegador nao decide regra de negocio, D-02).
 */
export function motivosRequisitosLancamento(proposta: {
  idclienteAthos?: number | null;
  itens: Array<{ sequencia: number; idproduto?: number | null }>;
}): string[] {
  const motivos: string[] = [];
  if (proposta.idclienteAthos === null || proposta.idclienteAthos === undefined) {
    motivos.push("Associe um cliente do Athos a proposta.");
  }
  const avulsas = [...proposta.itens]
    .filter((i) => i.idproduto === null || i.idproduto === undefined)
    .sort((a, b) => a.sequencia - b.sequencia)
    .map((i) => i.sequencia);
  if (avulsas.length > 0) {
    motivos.push(`Itens sem cadastro no Athos (linhas ${avulsas.join(", ")}): so itens do Athos podem ser lancados.`);
  }
  return motivos;
}

@Injectable()
export class PropostasService {
  private readonly logger = new Logger(PropostasService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly athosOrcamento: AthosOrcamentoService,
    private readonly athos: AthosService,
    private readonly propostasPdf: PropostasPdfService,
  ) {}

  // -------------------------------------------------------------------------
  // Leitura
  // -------------------------------------------------------------------------

  private async carregar(id: string): Promise<PropostaComItens> {
    const proposta = await this.prisma.proposta.findUnique({ where: { id }, include: { itens: { orderBy: { sequencia: "asc" } } } });
    if (!proposta) {
      throw new PropostaError("PROPOSTA_NAO_ENCONTRADA", "Proposta nao encontrada.", 404);
    }
    return proposta as PropostaComItens;
  }

  /** Carrega para edicao: so RASCUNHO e editavel (D-08, T-55-22). A gravacao revalida sob trava (`gravarEmRascunho`). */
  private async carregarEditavel(id: string): Promise<PropostaComItens> {
    const proposta = await this.carregar(id);
    if (proposta.status !== "RASCUNHO") throw this.erroNaoEditavel();
    return proposta;
  }

  /**
   * Grava as escritas de uma edicao de RASCUNHO numa transacao que primeiro trava a linha da proposta so se ela ainda
   * e RASCUNHO (mesma trava do `gerar`). Quem perde a corrida para o `gerar` espera o commit dele, ve o status novo e
   * recebe 409: nenhuma edicao entra depois da emissao (WR-04). As operacoes sao executadas na ordem, sobre `tx`.
   */
  private async gravarEmRascunho(id: string, operacoes: (tx: Prisma.TransactionClient) => Array<PromiseLike<unknown>>): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const travadas = await tx.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`SELECT "id" FROM "Proposta" WHERE "id" = ${id} AND "status" = 'RASCUNHO' FOR UPDATE`,
      );
      if (travadas.length !== 1) throw this.erroNaoEditavel();
      for (const operacao of operacoes(tx)) await operacao;
    });
  }

  /**
   * Grava a associacao de produto numa transacao que primeiro trava a linha da proposta so se ela ainda e RASCUNHO ou
   * ENVIADA, sem orcamento no Athos e sem lancamento em curso. Quem perde a corrida para o lancamento (que reserva
   * `lancandoAthosEm`) espera o commit, ve o estado novo e recebe 409: nenhuma associacao entra depois da reserva.
   */
  private async gravarSemLancamento(id: string, operacoes: (tx: Prisma.TransactionClient) => Array<PromiseLike<unknown>>): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const travadas = await tx.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`SELECT "id" FROM "Proposta" WHERE "id" = ${id} AND "status" IN ('RASCUNHO', 'ENVIADA') AND "idorcamentoAthos" IS NULL AND "lancandoAthosEm" IS NULL FOR UPDATE`,
      );
      if (travadas.length !== 1) {
        throw new PropostaError("TRANSICAO_INVALIDA", "A proposta mudou durante a operacao. Atualize a pagina e tente novamente.", 409);
      }
      for (const operacao of operacoes(tx)) await operacao;
    });
  }

  private erroNaoEditavel(): PropostaError {
    return new PropostaError(
      "PROPOSTA_NAO_EDITAVEL",
      "Esta proposta nao esta mais em rascunho e nao pode ser alterada. Duplique a proposta para criar uma nova versao editavel.",
      409,
    );
  }

  async obter(id: string): Promise<PropostaDetalhe> {
    return montarDetalhe(await this.carregar(id), this.estadoAssinaturaSeguro());
  }

  /**
   * Estado atual da assinatura para o detalhe. Ler a proposta nunca falha por causa da assinatura (D-14): qualquer erro
   * (configuracao, metodo ausente) vira null e o detalhe sai sem motivo nem aviso. Sem rede nem armazenamento.
   */
  private estadoAssinaturaSeguro(): EstadoAssinaturaServidor | null {
    try {
      return this.propostasPdf.estadoAssinatura() ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Proposta com itens ordenados no formato do PDF (usado por `gerar` e pelas rotas de PDF do plano 55-13).
   * Entrega as linhas do Prisma: a lista branca de campos e feita por `montarContextoProposta` (D-12).
   */
  async obterParaPdf(id: string): Promise<PropostaParaPdf> {
    return (await this.carregar(id)) as PropostaParaPdf;
  }

  /**
   * PDF OFICIAL da proposta lancada (D-09, D-18). Serve o arquivo armazenado; so quando ele nao existe (ou a
   * geracao falhou no lancamento) regenera por `gerarOficial` usando EXCLUSIVAMENTE o `pdfSnapshot` gravado no
   * lancamento. Nunca chama `capturarSnapshot` nem o Athos: proposta sem snapshot responde 409 em vez de
   * regenerar com dados de agora (o documento deixaria de ser o emitido).
   */
  async obterPdf(id: string): Promise<{ buffer: Buffer; nomeArquivo: string }> {
    const proposta = await this.carregar(id);
    const emitida = STATUS_COM_PDF.includes(proposta.status) && (proposta.numeroProposta != null || proposta.idorcamentoAthos != null);
    if (!emitida) {
      throw new PropostaError("PDF_INDISPONIVEL", "O PDF oficial so existe depois de gerar a proposta.", 409);
    }
    const nomeArquivo = `Proposta-${numeroExibicaoProposta(proposta)}.pdf`;

    if (proposta.pdfObjectName && (await this.propostasPdf.existeOficial(proposta.pdfObjectName))) {
      return { buffer: await this.propostasPdf.baixarOficial(proposta.pdfObjectName), nomeArquivo };
    }

    if (proposta.pdfSnapshot === null || proposta.pdfSnapshot === undefined) {
      throw new PropostaError(
        "PDF_INDISPONIVEL",
        "O arquivo do PDF oficial nao esta disponivel e esta proposta nao guarda o retrato da emissao para regera-lo. Duplique a proposta para emitir um novo documento.",
        409,
      );
    }

    const paraPdf = await this.obterParaPdf(id);
    // Falha ao assinar (ex.: certificado A1 vencido) propaga o 503 e nao grava nada: a proposta continua sem arquivo e o
    // proximo download tenta regenerar e assinar de novo (D-08, D-14). Nunca serve um PDF novo sem assinatura.
    const { objectName, assinado } = await this.propostasPdf.gerarOficial(paraPdf, proposta.pdfSnapshot as unknown as PdfSnapshotProposta);
    await this.prisma.proposta.update({
      where: { id },
      data: { pdfObjectName: objectName, pdfGeradoEm: new Date(), pdfAssinado: assinado === true },
    });
    return { buffer: await this.propostasPdf.baixarOficial(objectName), nomeArquivo };
  }

  /**
   * Previa do PDF (marca d'agua, sem numero) para qualquer status e mesmo sem cliente; exige pelo menos 1 item.
   * Sempre por `gerarPrevia`, nunca por `gerarOficial`, e nada e armazenado.
   */
  async obterPrevia(id: string): Promise<Buffer> {
    const proposta = await this.obterParaPdf(id);
    if (!proposta.itens || proposta.itens.length === 0) {
      throw new PropostaError("SEM_ITENS", "Adicione pelo menos um item para visualizar a previa do PDF.", 422);
    }
    return this.propostasPdf.gerarPrevia(proposta);
  }

  // -------------------------------------------------------------------------
  // Cabecalho
  // -------------------------------------------------------------------------

  /**
   * Converte o DTO de cabecalho em dados do Prisma. undefined = nao alterar. Cliente do Athos: busca o
   * cadastro e grava o snapshot (D-14, D-25); cliente inexistente = 422 e nada e gravado.
   */
  private async montarDadosCabecalho(dto: CreatePropostaDto): Promise<Prisma.PropostaUncheckedCreateInput> {
    const dados: Prisma.PropostaUncheckedCreateInput = {};

    if (dto.idclienteAthos !== undefined) {
      if (dto.idclienteAthos === null) {
        dados.idclienteAthos = null;
        dados.clienteSnapshot = Prisma.DbNull;
      } else {
        const cliente: ClientePropostaDetalhe | null = await this.athos.buscarClienteParaProposta(dto.idclienteAthos);
        if (!cliente) {
          throw new PropostaError("CLIENTE_INEXISTENTE", "Cliente nao encontrado no Athos.", 422);
        }
        dados.idclienteAthos = dto.idclienteAthos;
        dados.clienteSnapshot = cliente as unknown as Prisma.InputJsonValue;
      }
    }

    const numeroProcesso = textoOpcional(dto.numeroProcesso);
    if (numeroProcesso !== undefined) dados.numeroProcesso = numeroProcesso;
    const setorResponsavel = textoOpcional(dto.setorResponsavel);
    if (setorResponsavel !== undefined) dados.setorResponsavel = setorResponsavel;
    const contatoTelefone = textoOpcional(dto.contatoTelefone);
    if (contatoTelefone !== undefined) dados.contatoTelefone = contatoTelefone;
    const observacao = textoOpcional(dto.observacao);
    if (observacao !== undefined) dados.observacao = observacao;

    const contatoEmail = textoOpcional(dto.contatoEmail);
    if (contatoEmail !== undefined) {
      if (contatoEmail !== null && !EMAIL_RE.test(contatoEmail)) {
        throw new PropostaError("VALOR_INVALIDO", "E-mail de contato invalido.", 422);
      }
      dados.contatoEmail = contatoEmail;
    }

    const validadeDias = diasValidos(dto.validadeDias, "Validade");
    if (validadeDias !== undefined) dados.validadeDias = validadeDias;
    const prazoEntregaDias = diasValidos(dto.prazoEntregaDias, "Prazo de entrega");
    if (prazoEntregaDias !== undefined) dados.prazoEntregaDias = prazoEntregaDias;

    if (dto.clienteOverride !== undefined) {
      const override: Record<string, string> = {};
      if (dto.clienteOverride !== null) {
        const origem = dto.clienteOverride as unknown as Record<string, unknown>;
        for (const chave of CHAVES_OVERRIDE) {
          const valor = origem[chave];
          if (typeof valor !== "string") continue;
          const t = valor.trim().slice(0, LIMITE_OVERRIDE);
          if (t !== "") override[chave] = t;
        }
      }
      dados.clienteOverride = Object.keys(override).length > 0 ? override : Prisma.DbNull;
    }

    return dados;
  }

  async criarRascunho(dto: CreatePropostaDto): Promise<PropostaDetalhe> {
    const dados = await this.montarDadosCabecalho(dto ?? {});
    const criada = await this.prisma.proposta.create({ data: dados, include: { itens: true } });
    return montarDetalhe(criada as PropostaComItens);
  }

  // -------------------------------------------------------------------------
  // Itens
  // -------------------------------------------------------------------------

  /**
   * Total da proposta em centavos a partir dos itens gravados (zero itens = 0). Tolerante: item ainda sem
   * preco entra com total zero (Fase 56); o gerar continua exigindo preco em todos os itens.
   */
  private totalCentavos(itens: Array<{ quantidade: unknown; precoUnitario: unknown }>): bigint {
    if (itens.length === 0) return 0n;
    try {
      return calcularLinhasPropostaTolerante(
        itens.map((i) => ({ qMilli: milliDe(i.quantidade), precoMilli: milliDe(i.precoUnitario) })),
      ).brutoC;
    } catch (err) {
      return converterErroCalculo(err);
    }
  }

  async adicionarItem(id: string, dto: AddItemPropostaDto): Promise<PropostaDetalhe> {
    const proposta = await this.carregarEditavel(id);
    if (proposta.itens.length >= MAX_LINHAS_PROPOSTA) {
      throw new PropostaError("LIMITE_ITENS", `A proposta aceita no maximo ${MAX_LINHAS_PROPOSTA} itens.`, 422);
    }

    if (dto.idproduto === undefined || dto.idproduto === null) {
      return this.adicionarItemAvulso(id, proposta, dto);
    }
    if (dto.nome !== undefined || dto.unidade !== undefined || dto.custoUnitario !== undefined) {
      throw new PropostaError(
        "VALOR_INVALIDO",
        "Item do Athos nao aceita nome, unidade ou custo na criacao; edite o item depois.",
        422,
      );
    }

    // Item do Athos: inexistente, inativo ou sem preco e recusado (D-05, ramo com idproduto).
    const produto = await this.athosOrcamento.obterProdutoProposta(dto.idproduto);
    if (!produto) {
      throw new PropostaError("PRODUTO_INEXISTENTE", "Produto nao encontrado ou inativo no Athos.", 422);
    }
    let precoBaseMilli = 0n;
    if (produto.preco !== null && produto.preco !== undefined) {
      try {
        precoBaseMilli = paraMilli(produto.preco);
      } catch {
        precoBaseMilli = 0n;
      }
    }
    if (precoBaseMilli <= 0n) {
      throw new PropostaError("PRECO_INDISPONIVEL", "O produto esta sem preco de venda no Athos e nao pode ser adicionado.", 422);
    }

    let qMilli: bigint;
    let custoMilli: bigint;
    let calculo: ReturnType<typeof calcularItemProposta>;
    try {
      qMilli = paraMilli(dto.quantidade);
      custoMilli = paraMilli(produto.custoUnitario ?? "0");
      if (!produto.permiteFracionar && qMilli % 1000n !== 0n) {
        throw new PropostaError("QUANTIDADE_FRACIONADA", "Este produto so permite quantidade inteira.", 422);
      }
      calculo = calcularItemProposta({ precoBaseMilli, ajuste: null, qMilli, custoMilli });
    } catch (err) {
      if (err instanceof PropostaError) throw err;
      return converterErroCalculo(err);
    }

    const sequencia = proposta.itens.reduce((max, i) => Math.max(max, i.sequencia), 0) + 1;
    const total = this.totalCentavos([
      ...proposta.itens,
      { quantidade: milliParaTexto(qMilli), precoUnitario: milliParaTexto(calculo.precoMilli) },
    ]);

    await this.gravarEmRascunho(id, (tx) => [
      tx.propostaItem.create({
        data: {
          propostaId: id,
          sequencia,
          idproduto: produto.idproduto,
          nomeAthos: produto.descricao,
          nome: produto.descricao.slice(0, 200),
          descricaoCurta: produto.descricaoCurta ?? null,
          unidade: produto.unidade ?? null,
          permiteFracionar: produto.permiteFracionar,
          quantidade: milliParaTexto(qMilli),
          precoBase: milliParaTexto(precoBaseMilli),
          precoUnitario: milliParaTexto(calculo.precoMilli),
          totalLinha: centavosParaTexto(calculo.totalC),
          custoUnitario: milliParaTexto(custoMilli),
        },
      }),
      tx.proposta.update({ where: { id }, data: { totalValor: centavosParaTexto(total) } }),
    ]);

    return this.obter(id);
  }

  /**
   * Item AVULSO (Fase 56): sem cadastro no Athos. Nome obrigatorio, unidade padrao UN, custo opcional; entra sem
   * preco (zero) e o vendedor define por margem sobre o custo ou preco digitado. Nunca chama o Athos.
   */
  private async adicionarItemAvulso(id: string, proposta: PropostaComItens, dto: AddItemPropostaDto): Promise<PropostaDetalhe> {
    const nome = (dto.nome ?? "").trim();
    if (nome === "") {
      throw new PropostaError("NOME_OBRIGATORIO", "Informe o nome do item.", 422);
    }
    const unidade = (dto.unidade ?? "").trim().toUpperCase() || "UN";

    let qMilli: bigint;
    let custoMilli: bigint;
    try {
      qMilli = paraMilli(dto.quantidade);
      custoMilli = dto.custoUnitario === undefined || dto.custoUnitario === null ? 0n : paraMilli(dto.custoUnitario);
      // Valida a faixa da quantidade (0,001 a 10000) pelo calculo tolerante.
      calcularLinhasPropostaTolerante([{ qMilli, precoMilli: 0n }]);
    } catch (err) {
      return converterErroCalculo(err);
    }

    const sequencia = proposta.itens.reduce((max, i) => Math.max(max, i.sequencia), 0) + 1;
    const total = this.totalCentavos([...proposta.itens, { quantidade: milliParaTexto(qMilli), precoUnitario: "0.000" }]);

    await this.gravarEmRascunho(id, (tx) => [
      tx.propostaItem.create({
        data: {
          propostaId: id,
          sequencia,
          idproduto: null,
          nomeAthos: null,
          nome: nome.slice(0, 200),
          descricaoCurta: null,
          unidade,
          permiteFracionar: true,
          quantidade: milliParaTexto(qMilli),
          precoBase: "0.000",
          precoUnitario: "0.000",
          totalLinha: "0.00",
          custoUnitario: milliParaTexto(custoMilli),
        },
      }),
      tx.proposta.update({ where: { id }, data: { totalValor: centavosParaTexto(total) } }),
    ]);

    return this.obter(id);
  }

  /**
   * "Colar lista" (Fase 56): cria varios itens AVULSOS de uma vez, na ordem recebida, sem custo e sem preco, em
   * UMA transacao. Todos os dados sao montados e validados em memoria antes de qualquer escrita: item invalido ou
   * estouro do limite de itens da proposta responde 422 e nada e gravado (T-56-24). Nunca chama o Athos.
   */
  async adicionarItensEmLote(id: string, dto: AddItensLoteDto): Promise<PropostaDetalhe> {
    const proposta = await this.carregarEditavel(id);
    const recebidos = dto.itens ?? [];
    if (recebidos.length === 0) {
      throw new PropostaError("VALOR_INVALIDO", "Informe ao menos um item na colagem.", 422);
    }
    if (proposta.itens.length + recebidos.length > MAX_LINHAS_PROPOSTA) {
      throw new PropostaError(
        "LIMITE_ITENS",
        `A proposta aceita no maximo ${MAX_LINHAS_PROPOSTA} itens: ela ja tem ${proposta.itens.length} e a colagem traz ${recebidos.length}.`,
        422,
      );
    }

    const sequenciaBase = proposta.itens.reduce((max, i) => Math.max(max, i.sequencia), 0);
    const dados: Prisma.PropostaItemUncheckedCreateInput[] = [];
    const novosParaTotal: Array<{ quantidade: unknown; precoUnitario: unknown }> = [];
    recebidos.forEach((item, indice) => {
      const posicao = indice + 1;
      const nome = (item.nome ?? "").trim();
      if (nome === "") {
        throw new PropostaError("NOME_OBRIGATORIO", `Informe o nome do item na posicao ${posicao} da colagem.`, 422);
      }
      const unidade = (item.unidade ?? "").trim().toUpperCase() || "UN";
      if (unidade.length > 10) {
        throw new PropostaError("VALOR_INVALIDO", `Unidade longa demais na posicao ${posicao} da colagem (maximo 10 caracteres).`, 422);
      }
      let qMilli: bigint;
      try {
        qMilli = paraMilli(item.quantidade);
        // Valida a faixa da quantidade (0,001 a 10000) pelo calculo tolerante.
        calcularLinhasPropostaTolerante([{ qMilli, precoMilli: 0n }]);
      } catch (err) {
        if (err instanceof CalcPropostaError || err instanceof CalcOrcamentoError) {
          throw new PropostaError("VALOR_INVALIDO", `Item ${posicao} da colagem: ${err.message}`, 422);
        }
        throw err;
      }
      dados.push({
        propostaId: id,
        sequencia: sequenciaBase + posicao,
        idproduto: null,
        nomeAthos: null,
        nome: nome.slice(0, 200),
        descricaoCurta: null,
        unidade,
        permiteFracionar: true,
        quantidade: milliParaTexto(qMilli),
        precoBase: "0.000",
        precoUnitario: "0.000",
        totalLinha: "0.00",
        custoUnitario: "0.000",
      });
      novosParaTotal.push({ quantidade: milliParaTexto(qMilli), precoUnitario: "0.000" });
    });

    const total = this.totalCentavos([...proposta.itens, ...novosParaTotal]);

    await this.gravarEmRascunho(id, (tx) => [
      ...dados.map((data) => tx.propostaItem.create({ data })),
      tx.proposta.update({ where: { id }, data: { totalValor: centavosParaTexto(total) } }),
    ]);

    return this.obter(id);
  }

  /**
   * Previa da colagem (Fase 56): so interpreta o texto com o parser puro e devolve linhas, validas, invalidas e
   * ignoradas. NUNCA grava nem consulta nada (nem o banco, nem o Athos); o limite de linhas protege a tela.
   */
  analisarLista(dto: AnalisarListaDto): AnaliseLista {
    const analise = analisarListaProposta(dto.texto ?? "");
    if (analise.linhas.length > MAX_LINHAS_PROPOSTA) {
      throw new PropostaError(
        "LIMITE_ITENS",
        `A colagem aceita no maximo ${MAX_LINHAS_PROPOSTA} linhas; recebidas ${analise.linhas.length}.`,
        422,
      );
    }
    return analise;
  }

  /**
   * Importa os itens de um orcamento do Athos (por `idorcamento`) no FIM de um rascunho (quick 261211-eo9).
   * Preco de cada item = valor final liquido do orcamento / quantidade, com teto no milesimo (desconto do item e do
   * cabecalho ja embutidos no final; legado rateia o desconto): regra em `propostas-importar-orcamento.util.ts`.
   * So LE o Athos (buscarOrcamento e obterProdutosProposta, READ ONLY); todas as leituras e validacoes vem antes da
   * unica gravacao, entao qualquer recusa (409/404/422) nao escreve nada.
   */
  async importarOrcamentoAthos(id: string, dto: ImportarOrcamentoAthosDto): Promise<PropostaComImportacao> {
    // 1. So rascunho, antes de qualquer chamada ao Athos.
    const proposta = await this.carregarEditavel(id);

    // 2. Orcamento do Athos (OrcamentoAthosError 404/503 propaga sem alteracao).
    const orcamento = await this.athosOrcamento.buscarOrcamento(dto.numero);
    if (orcamento.itens.length === 0) {
      throw new PropostaError("SEM_ITENS", `O orcamento ${dto.numero} do Athos nao tem itens para importar.`, 422);
    }

    // 3. Limite de linhas, antes de ler produtos ou gravar.
    if (proposta.itens.length + orcamento.itens.length > MAX_LINHAS_PROPOSTA) {
      throw new PropostaError(
        "LIMITE_ITENS",
        `A proposta aceita no maximo ${MAX_LINHAS_PROPOSTA} itens: ela ja tem ${proposta.itens.length} e o orcamento ${dto.numero} traz ${orcamento.itens.length}.`,
        422,
      );
    }

    // 4. e 5. Preco unitario (milesimos) e linhas estritas (faixa de quantidade, preco e total por linha).
    let precos: bigint[];
    let qMillis: bigint[];
    let totaisLinha: bigint[];
    try {
      precos = precosUnitariosDoOrcamentoAthos(orcamento);
      qMillis = orcamento.itens.map((i) => paraMilli(i.quantidade));
      totaisLinha = calcularLinhasProposta(qMillis.map((qMilli, i) => ({ qMilli, precoMilli: precos[i] }))).linhas.map(
        (l) => l.totalC,
      );
    } catch (err) {
      if (err instanceof CalcPropostaError || err instanceof CalcOrcamentoError) {
        throw new PropostaError("VALOR_INVALIDO", `Orcamento ${dto.numero}: ${err.message}`, 422);
      }
      throw err;
    }

    // 6. Produtos do cadastro, uma unica leitura em lote.
    const idsProduto = [...new Set(orcamento.itens.map((i) => i.idproduto))];
    const produtos = new Map((await this.athosOrcamento.obterProdutosProposta(idsProduto)).map((p) => [p.idproduto, p]));

    // 7. Itens a criar, com a sequencia continuando da maior existente.
    const sequenciaBase = proposta.itens.reduce((max, i) => Math.max(max, i.sequencia), 0);
    const avulsos: ResumoImportacaoOrcamento["avulsos"] = [];
    const dados: Prisma.PropostaItemUncheckedCreateInput[] = orcamento.itens.map((it, indice) => {
      const qMilli = qMillis[indice];
      const comum = {
        propostaId: id,
        sequencia: sequenciaBase + indice + 1,
        quantidade: milliParaTexto(qMilli),
        ajusteTipo: "VALOR",
        ajusteValor: milliParaTexto(precos[indice]),
        precoUnitario: milliParaTexto(precos[indice]),
        totalLinha: centavosParaTexto(totaisLinha[indice]),
      };
      const produto = produtos.get(it.idproduto);
      if (produto && !produto.permiteFracionar && qMilli % 1000n !== 0n) {
        avulsos.push({ sequenciaOrcamento: it.sequenciaitem, nome: this.nomeItemImportado(it), motivo: "QUANTIDADE_FRACIONADA" });
      } else if (!produto) {
        avulsos.push({ sequenciaOrcamento: it.sequenciaitem, nome: this.nomeItemImportado(it), motivo: "PRODUTO_INDISPONIVEL" });
      }
      if (produto && (produto.permiteFracionar || qMilli % 1000n === 0n)) {
        let precoBaseMilli = 0n;
        try {
          if (produto.preco !== null && produto.preco !== undefined) precoBaseMilli = paraMilli(produto.preco);
        } catch {
          precoBaseMilli = 0n;
        }
        let custoMilli = 0n;
        try {
          custoMilli = paraMilli(produto.custoUnitario ?? "0");
        } catch {
          custoMilli = 0n;
        }
        return {
          ...comum,
          idproduto: produto.idproduto,
          nomeAthos: produto.descricao,
          nome: produto.descricao.slice(0, 200),
          descricaoCurta: produto.descricaoCurta ?? null,
          unidade: produto.unidade ?? null,
          permiteFracionar: produto.permiteFracionar,
          precoBase: milliParaTexto(precoBaseMilli),
          custoUnitario: milliParaTexto(custoMilli),
        };
      }
      return {
        ...comum,
        idproduto: null,
        nomeAthos: null,
        nome: this.nomeItemImportado(it),
        descricaoCurta: null,
        unidade: "UN",
        permiteFracionar: true,
        precoBase: "0.000",
        custoUnitario: "0.000",
      };
    });

    // 8. Cliente do orcamento: so quando a proposta nao tem cliente do Athos nem digitado.
    const override = proposta.clienteOverride as Record<string, unknown> | null;
    const razaoDigitada = typeof override?.razaoSocial === "string" ? override.razaoSocial.trim() : "";
    const semCliente = (proposta.idclienteAthos === null || proposta.idclienteAthos === undefined) && razaoDigitada === "";
    let dadosCliente: { idclienteAthos: number; clienteSnapshot: Prisma.InputJsonValue } | null = null;
    if (semCliente && orcamento.idcliente !== null && orcamento.idcliente !== undefined) {
      const cliente: ClientePropostaDetalhe | null = await this.athos.buscarClienteParaProposta(orcamento.idcliente);
      if (cliente) {
        dadosCliente = { idclienteAthos: orcamento.idcliente, clienteSnapshot: cliente as unknown as Prisma.InputJsonValue };
      }
    }

    // 9. Total e gravacao unica em transacao com a proposta travada em RASCUNHO.
    const total = this.totalCentavos([
      ...proposta.itens,
      ...dados.map((d) => ({ quantidade: d.quantidade, precoUnitario: d.precoUnitario })),
    ]);
    await this.gravarEmRascunho(id, (tx) => [
      ...dados.map((data) => tx.propostaItem.create({ data })),
      tx.proposta.update({ where: { id }, data: { totalValor: centavosParaTexto(total), ...(dadosCliente ?? {}) } }),
    ]);

    // 10.
    return {
      ...(await this.obter(id)),
      importacao: {
        idorcamento: dto.numero,
        itensImportados: dados.length,
        avulsos,
        clienteDefinido: dadosCliente !== null,
        orcamentoCancelado: orcamento.cancelado === true,
      },
    };
  }

  /** Nome do item importado sem vinculo: descricao do orcamento (ate 200) ou "Produto <id>". */
  private nomeItemImportado(it: { descricao: string; idproduto: number }): string {
    const nome = (it.descricao ?? "").trim().slice(0, 200);
    return nome !== "" ? nome : `Produto ${it.idproduto}`;
  }

  /** Item da proposta em RASCUNHO; item de outra proposta (ou inexistente) responde 404. */
  private async carregarItemEditavel(id: string, itemId: string): Promise<{ proposta: PropostaComItens; item: PropostaItem }> {
    const proposta = await this.carregarEditavel(id);
    const item = proposta.itens.find((i) => i.id === itemId);
    if (!item) {
      throw new PropostaError("PROPOSTA_NAO_ENCONTRADA", "Item nao encontrado nesta proposta.", 404);
    }
    return { proposta, item };
  }

  /**
   * Converte o ajuste do DTO na entrada do calculo e nos valores a gravar. NENHUM limpa o ajuste.
   * VALOR: novo preco unitario final em reais (D-02a); MARGEM: margem % sobre o custo do item (D-31).
   * PERCENTUAL foi removido (Fase 56): a assinatura ainda o aceita so para nao quebrar a leitura legada, mas
   * chamar com ele (chamador fora do HTTP) responde 422.
   */
  private resolverAjuste(entrada: { tipo: AjustePreco["tipo"] | "NENHUM"; valor?: number | null }): {
    ajuste: AjustePreco | null;
    tipo: string | null;
    valor: string | null;
  } {
    if (entrada.tipo === "PERCENTUAL") {
      throw new PropostaError(
        "VALOR_INVALIDO",
        "O ajuste por percentual foi removido; use margem sobre o custo ou preco final.",
        422,
      );
    }
    if (entrada.tipo === "NENHUM") return { ajuste: null, tipo: null, valor: null };
    if (entrada.valor === undefined || entrada.valor === null) {
      throw new PropostaError("VALOR_INVALIDO", "Informe o valor do ajuste.", 422);
    }
    try {
      const valor =
        entrada.tipo === "MARGEM"
          ? milliParaTexto(parseMargemMilli(entrada.valor))
          : milliParaTexto(parsePrecoDigitadoMilli(entrada.valor));
      return { ajuste: { tipo: entrada.tipo, valor }, tipo: entrada.tipo, valor };
    } catch (err) {
      return converterErroCalculo(err);
    }
  }

  /**
   * Recalcula SEMPRE no servidor a partir do snapshot do preco base e do custo (D-09, T-55-20). `custoMilli`
   * sobrescreve o custo gravado (edicao de custo). Sem ajuste e sem preco base (avulso sem preco) o item segue
   * sem preco: preco e total zero, sem lancar.
   */
  private recalcularItem(item: PropostaItem, qMilli: bigint, ajuste: AjustePreco | null, custoMilli?: bigint) {
    try {
      const precoBaseMilli = milliDe(item.precoBase);
      if (!ajuste && precoBaseMilli <= 0n) {
        const { linhas } = calcularLinhasPropostaTolerante([{ qMilli, precoMilli: 0n }]);
        return { precoMilli: 0n, totalC: linhas[0].totalC, margemMilli: null, abaixoDoCusto: false };
      }
      return calcularItemProposta({
        precoBaseMilli,
        ajuste,
        qMilli,
        custoMilli: custoMilli ?? milliDe(item.custoUnitario),
      });
    } catch (err) {
      return converterErroCalculo(err);
    }
  }

  async atualizarItem(id: string, itemId: string, dto: UpdateItemPropostaDto): Promise<PropostaDetalhe> {
    const { proposta, item } = await this.carregarItemEditavel(id, itemId);
    const dados: Record<string, unknown> = {};

    let qMilli = milliDe(item.quantidade);
    if (dto.quantidade !== undefined) {
      try {
        qMilli = paraMilli(dto.quantidade);
      } catch (err) {
        return converterErroCalculo(err);
      }
      if (!item.permiteFracionar && qMilli % 1000n !== 0n) {
        throw new PropostaError("QUANTIDADE_FRACIONADA", "Este produto so permite quantidade inteira.", 422);
      }
      dados.quantidade = milliParaTexto(qMilli);
    }

    if (dto.nome !== undefined) {
      const nome = dto.nome.trim();
      if (nome.length < 1 || nome.length > 200) {
        throw new PropostaError("VALOR_INVALIDO", "O nome do item deve ter de 1 a 200 caracteres.", 422);
      }
      dados.nome = nome;
    }

    if (dto.descricaoCurta !== undefined) {
      const descricao = textoOpcional(dto.descricaoCurta);
      if (descricao && descricao.length > 300) {
        throw new PropostaError("VALOR_INVALIDO", "A descricao curta aceita no maximo 300 caracteres.", 422);
      }
      dados.descricaoCurta = descricao;
    }

    if (dto.unidade !== undefined) {
      const unidade = textoOpcional(dto.unidade);
      if (unidade && unidade.length > 10) {
        throw new PropostaError("VALOR_INVALIDO", "A unidade aceita no maximo 10 caracteres.", 422);
      }
      dados.unidade = unidade ? unidade.toUpperCase() : null;
    }

    let custoMilli = milliDe(item.custoUnitario);
    if (dto.custoUnitario !== undefined) {
      try {
        custoMilli = dto.custoUnitario === null ? 0n : paraMilli(dto.custoUnitario);
      } catch (err) {
        return converterErroCalculo(err);
      }
      dados.custoUnitario = milliParaTexto(custoMilli);
    }

    // Item LEGADO com ajuste PERCENTUAL (Fase 55): o percentual saiu, entao o preco gravado e mantido como se fosse
    // VALOR e so o total da linha acompanha a quantidade. ajusteTipo e ajusteValor ficam como estavam, a menos
    // que dto.ajuste substitua o ajuste.
    const legado = item.ajusteTipo === "PERCENTUAL";
    let ajuste: AjustePreco | null = legado ? null : ajusteArmazenado(item);
    if (dto.ajuste !== undefined) {
      const resolvido = this.resolverAjuste(dto.ajuste);
      ajuste = resolvido.ajuste;
      dados.ajusteTipo = resolvido.tipo;
      dados.ajusteValor = resolvido.valor;
    } else if (legado) {
      ajuste = { tipo: "VALOR", valor: milliParaTexto(milliDe(item.precoUnitario)) };
    }

    const calculo = this.recalcularItem(item, qMilli, ajuste, custoMilli);
    const precoUnitario = milliParaTexto(calculo.precoMilli);
    dados.precoUnitario = precoUnitario;
    dados.totalLinha = centavosParaTexto(calculo.totalC);

    const total = this.totalCentavos(
      proposta.itens.map((i) => (i.id === item.id ? { quantidade: milliParaTexto(qMilli), precoUnitario } : i)),
    );

    await this.gravarEmRascunho(id, (tx) => [
      tx.propostaItem.update({ where: { id: item.id }, data: dados }),
      tx.proposta.update({ where: { id }, data: { totalValor: centavosParaTexto(total) } }),
    ]);
    return this.obter(id);
  }

  async removerItem(id: string, itemId: string): Promise<PropostaDetalhe> {
    const { proposta, item } = await this.carregarItemEditavel(id, itemId);
    const restantes = proposta.itens.filter((i) => i.id !== item.id).sort((a, b) => a.sequencia - b.sequencia);
    const total = this.totalCentavos(restantes);

    await this.gravarEmRascunho(id, (tx) => [
      tx.propostaItem.delete({ where: { id: item.id } }),
      ...restantes.flatMap((i, idx) =>
        i.sequencia === idx + 1 ? [] : [tx.propostaItem.update({ where: { id: i.id }, data: { sequencia: idx + 1 } })],
      ),
      tx.proposta.update({ where: { id }, data: { totalValor: centavosParaTexto(total) } }),
    ]);
    return this.obter(id);
  }

  /**
   * Associa o item a um produto do Athos, troca a associacao ou a desfaz (`idproduto` null) em proposta RASCUNHO ou
   * ENVIADA ainda nao lancada no Athos (quick 261130-gzw). Grava SO `idproduto`, `nomeAthos` e `permiteFracionar` do
   * item: nome, quantidade, precos, totais e todas as colunas do documento emitido (numero, PDF, snapshot, datas)
   * ficam como estao. Os erros de estado saem da primeira leitura, antes de consultar o Athos; a gravacao revalida
   * sob trava (`gravarSemLancamento`).
   */
  async associarProdutoAoItem(id: string, itemId: string, dto: AssociarProdutoItemDto): Promise<PropostaDetalhe> {
    const proposta = await this.carregar(id);
    const item = proposta.itens.find((i) => i.id === itemId);
    if (!item) throw new PropostaError("PROPOSTA_NAO_ENCONTRADA", "Item nao encontrado nesta proposta.", 404);
    if (proposta.status !== "RASCUNHO" && proposta.status !== "ENVIADA") {
      throw new PropostaError(
        "TRANSICAO_INVALIDA",
        "So propostas em rascunho ou enviadas permitem associar produto do Athos aos itens.",
        409,
      );
    }
    if (proposta.idorcamentoAthos !== null && proposta.idorcamentoAthos !== undefined) {
      throw new PropostaError(
        "JA_LANCADA_NO_ATHOS",
        `Esta proposta ja foi lancada no Athos (orcamento ${proposta.idorcamentoAthos}): o produto dos itens nao pode mais ser alterado.`,
        409,
      );
    }
    if (proposta.lancandoAthosEm !== null && proposta.lancandoAthosEm !== undefined) {
      throw new PropostaError(
        "LANCAMENTO_EM_ANDAMENTO",
        "Esta proposta esta sendo lancada no Athos neste momento: aguarde antes de alterar o produto dos itens.",
        409,
      );
    }

    let dados: { idproduto: number | null; nomeAthos: string | null; permiteFracionar: boolean };
    if (dto.idproduto === null) {
      dados = { idproduto: null, nomeAthos: null, permiteFracionar: true };
    } else {
      const produto = await this.athosOrcamento.obterProdutoProposta(dto.idproduto);
      if (!produto) throw new PropostaError("PRODUTO_INEXISTENTE", "Produto nao encontrado ou inativo no Athos.", 422);
      if (!produto.permiteFracionar && milliDe(item.quantidade) % 1000n !== 0n) {
        throw new PropostaError(
          "QUANTIDADE_FRACIONADA",
          "Este produto so permite quantidade inteira e o item tem quantidade fracionada. Escolha outro produto.",
          422,
        );
      }
      dados = { idproduto: produto.idproduto, nomeAthos: produto.descricao, permiteFracionar: produto.permiteFracionar };
    }

    await this.gravarSemLancamento(id, (tx) => [tx.propostaItem.update({ where: { id: item.id }, data: dados })]);
    return this.obter(id);
  }

  /**
   * Aplica a mesma margem sobre o CUSTO de cada item com custo (Fase 56, substitui o aplicar percentual da D-11).
   * Substitui QUALQUER ajuste anterior (VALOR, MARGEM ou PERCENTUAL legado) dos itens com custo; margem 0 nunca
   * limpa o ajuste (preco = custo com teto no centavo). Item sem custo (zero ou nulo) NAO e tocado e volta em
   * `pulados`. Tudo em UMA transacao; o servidor recalcula tudo em BigInt (T-56-19, T-56-21).
   */
  async aplicarMargemEmTodos(id: string, dto: AplicarMargemDto): Promise<PropostaComPulados> {
    const proposta = await this.carregarEditavel(id);
    let valor: string;
    try {
      valor = milliParaTexto(parseMargemMilli(dto.margem));
    } catch (err) {
      return converterErroCalculo(err);
    }
    const ajuste: AjustePreco = { tipo: "MARGEM", valor };

    const atualizados: Array<{ item: PropostaItem; precoUnitario: string; totalLinha: string }> = [];
    const pulados: PropostaComPulados["pulados"] = [];
    for (const item of [...proposta.itens].sort((a, b) => a.sequencia - b.sequencia)) {
      const custoMilli = milliDe(item.custoUnitario);
      if (custoMilli <= 0n) {
        pulados.push({ id: item.id, sequencia: item.sequencia, nome: item.nome });
        continue;
      }
      const calculo = this.recalcularItem(item, milliDe(item.quantidade), ajuste, custoMilli);
      atualizados.push({ item, precoUnitario: milliParaTexto(calculo.precoMilli), totalLinha: centavosParaTexto(calculo.totalC) });
    }

    const novos = new Map(atualizados.map((a) => [a.item.id, a.precoUnitario]));
    const total = this.totalCentavos(
      proposta.itens.map((i) => ({ quantidade: i.quantidade, precoUnitario: novos.get(i.id) ?? i.precoUnitario })),
    );

    await this.gravarEmRascunho(id, (tx) => [
      ...atualizados.map((a) =>
        tx.propostaItem.update({
          where: { id: a.item.id },
          data: { ajusteTipo: "MARGEM", ajusteValor: valor, precoUnitario: a.precoUnitario, totalLinha: a.totalLinha },
        }),
      ),
      tx.proposta.update({ where: { id }, data: { totalValor: centavosParaTexto(total) } }),
    ]);
    return { ...(await this.obter(id)), pulados };
  }

  // -------------------------------------------------------------------------
  // Lancamento (D-06, D-07): unica acao one-way da fase
  // -------------------------------------------------------------------------

  /**
   * Volta a proposta de LANCANDO para RASCUNHO. Existe so para `recuperarLancamento` de proposta LANCANDO legada
   * (Fase 55); o lancamento opcional da Fase 56 usa `liberarReservaAthos`, que nunca toca status nem snapshot.
   */
  private async reverterReserva(id: string): Promise<void> {
    await this.prisma.proposta.updateMany({
      where: { id, status: "LANCANDO" },
      data: { status: "RASCUNHO", lancandoEm: null, pdfSnapshot: Prisma.DbNull },
    });
  }

  /**
   * Libera a reserva do lancamento opcional (coluna `lancandoAthosEm`). So age sobre reserva presa e sem orcamento
   * gravado; NUNCA muda o status, o numero nem o pdfSnapshot (a proposta segue ENVIADA, com o PDF emitido).
   */
  private async liberarReservaAthos(id: string): Promise<void> {
    await this.prisma.proposta.updateMany({
      where: { id, lancandoAthosEm: { not: null }, idorcamentoAthos: null },
      data: { lancandoAthosEm: null },
    });
  }

  /**
   * Gera a proposta: emissao LOCAL (Fase 56, revisa D-07 e D-17 da Fase 55). Atribui o numero proprio P-NNNN
   * por sequence do Postgres, muda para ENVIADA e emite o PDF oficial. Nunca chama o Athos e nunca exige a flag
   * PROPOSTA_ESCRITA_ATIVA; o lancamento no Athos e uma acao opcional e separada.
   *
   * Ordem: carregar; validar sem efeito colateral; capturar o snapshot do PDF (falta de configuracao deixa a
   * proposta em RASCUNHO e a sequence intacta); conferir o total; emitir em UMA transacao: trava a linha
   * (`SELECT ... WHERE status = 'RASCUNHO' FOR UPDATE`), UPDATE condicional `WHERE status = 'RASCUNHO'` com
   * `nextval` mais a gravacao do assinante, do snapshot e do total; por fim o PDF, fora da transacao: falha de
   * PDF nao desfaz a emissao.
   *
   * Por que travar ANTES do UPDATE: no READ COMMITTED o Postgres avalia a lista de colunas do UPDATE (inclusive
   * `nextval`) antes de esperar o lock da linha; sem a trava previa, a chamada que perde a corrida consumiria um
   * numero e deixaria um buraco na numeracao (confirmado no IT com Postgres real).
   */
  async gerar(id: string, dto: GerarPropostaDto): Promise<PropostaGerada> {
    // 1. Carregar e conferir o status.
    const proposta = await this.carregar(id);
    if (proposta.status === "LANCANDO") {
      throw new PropostaError("LANCAMENTO_EM_ANDAMENTO", "Esta proposta esta sendo lancada no Athos neste momento.", 409);
    }
    if (proposta.status !== "RASCUNHO") {
      throw new PropostaError("TRANSICAO_INVALIDA", "Esta proposta ja foi gerada e nao pode ser gerada novamente.", 409);
    }

    // 2. Validacoes de negocio (sem efeito colateral), nesta ordem.
    const override = proposta.clienteOverride as Record<string, unknown> | null;
    const razaoDigitada = typeof override?.razaoSocial === "string" ? override.razaoSocial.trim() : "";
    if ((proposta.idclienteAthos === null || proposta.idclienteAthos === undefined) && razaoDigitada === "") {
      throw new PropostaError("CLIENTE_OBRIGATORIO", "Informe o cliente da proposta, do Athos ou digitado, antes de gerar.", 422);
    }
    if (proposta.itens.length === 0) {
      throw new PropostaError("SEM_ITENS", "Adicione pelo menos um item antes de gerar a proposta.", 422);
    }
    const ordenados = [...proposta.itens].sort((a, b) => a.sequencia - b.sequencia);
    const semPreco = ordenados.filter((i) => milliDe(i.precoUnitario) <= 0n).map((i) => i.sequencia);
    if (semPreco.length > 0) {
      throw new PropostaError(
        "PRECO_SEM_VALOR",
        `Informe o preco dos itens antes de gerar a proposta. Linhas sem preco: ${semPreco.join(", ")}.`,
        422,
      );
    }
    const assinanteNome = textoOpcional(dto.assinanteNome);
    if (!assinanteNome) {
      throw new PropostaError("ASSINANTE_OBRIGATORIO", "Informe o nome do assinante da proposta.", 422);
    }
    const assinanteCargo = textoOpcional(dto.assinanteCargo) ?? null;
    const assinanteCpf = textoOpcional(dto.assinanteCpf) ?? null;

    // 3. Snapshot do PDF ANTES da emissao: PDF sem configuracao deixa RASCUNHO e a sequence intacta (D-09, D-18).
    const snapshot: PdfSnapshotProposta = await this.propostasPdf.capturarSnapshot();

    // 4. O total gravado precisa ser a soma dos itens; divergencia nao grava nada.
    const recalculado = this.totalCentavos(ordenados);
    if (recalculado !== centavosDe(proposta.totalValor)) {
      this.logger.error(
        `Proposta ${id}: total gravado (${centavosParaTexto(centavosDe(proposta.totalValor))}) difere da soma dos itens (${centavosParaTexto(recalculado)}).`,
      );
      throw new PropostaError(
        "VALOR_INVALIDO",
        "O total da proposta nao confere com a soma dos itens. Revise os itens e tente novamente.",
        422,
      );
    }
    const totalFinal = centavosParaTexto(recalculado);

    // 5. Emissao atomica: o numero so e consumido por quem muda RASCUNHO para ENVIADA.
    const numeroProposta = await this.prisma.$transaction(async (tx) => {
      const agora = new Date();
      // Trava a linha so se ainda for RASCUNHO. Quem perde a corrida espera o commit do vencedor, ve o status novo
      // e sai aqui, sem tocar na sequence.
      const travadas = await tx.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`SELECT "id" FROM "Proposta" WHERE "id" = ${id} AND "status" = 'RASCUNHO' FOR UPDATE`,
      );
      if (travadas.length !== 1) {
        throw new PropostaError("TRANSICAO_INVALIDA", "O status da proposta mudou durante a operacao. Atualize a pagina e tente novamente.", 409);
      }
      // Com a linha travada, confere que nenhuma edicao entrou entre a leitura inicial e a trava: itens, total e
      // cabecalho validados acima ainda sao os gravados (toda edicao atualiza `atualizadoEm`, WR-04).
      const atual = await tx.proposta.findUnique({ where: { id }, select: { atualizadoEm: true } });
      if (!atual || new Date(atual.atualizadoEm).getTime() !== new Date(proposta.atualizadoEm).getTime()) {
        throw new PropostaError("TRANSICAO_INVALIDA", "A proposta foi alterada durante a geracao. Revise os itens e tente novamente.", 409);
      }
      const linhas = await tx.$queryRaw<Array<{ numeroProposta: bigint | number }>>(
        Prisma.sql`UPDATE "Proposta" SET "status" = 'ENVIADA', "numeroProposta" = nextval('"Proposta_numeroProposta_seq"'), "enviadaEm" = ${agora}, "atualizadoEm" = ${agora} WHERE "id" = ${id} AND "status" = 'RASCUNHO' RETURNING "numeroProposta"`,
      );
      if (linhas.length !== 1) {
        throw new PropostaError("TRANSICAO_INVALIDA", "O status da proposta mudou durante a operacao. Atualize a pagina e tente novamente.", 409);
      }
      await tx.proposta.update({
        where: { id },
        data: {
          assinanteNome,
          assinanteCargo,
          assinanteCpf,
          pdfSnapshot: snapshot as unknown as Prisma.InputJsonValue,
          totalValor: totalFinal,
        },
      });
      // O Postgres devolve bigint para a sequence; JSON nao serializa BigInt.
      return Number(linhas[0].numeroProposta);
    });

    // 6. PDF oficial fora da transacao: falha registrada, emissao preservada.
    const numeroExibicao = formatarNumeroProposta(numeroProposta);
    let pdfDisponivel = false;
    let aviso: string | undefined;
    try {
      const paraPdf = await this.obterParaPdf(id);
      const { objectName, assinado } = await this.propostasPdf.gerarOficial(paraPdf, snapshot);
      await this.prisma.proposta.update({
        where: { id },
        data: { pdfObjectName: objectName, pdfGeradoEm: new Date(), pdfAssinado: assinado === true },
      });
      pdfDisponivel = true;
    } catch (err) {
      this.logger.error(`Proposta ${id} (${numeroExibicao}): emitida, mas o PDF oficial falhou: ${err instanceof Error ? err.message : String(err)}`);
      aviso = `A proposta foi gerada com o numero ${numeroExibicao}, mas o PDF oficial nao pode ser gerado agora. O PDF pode ser baixado novamente mais tarde.`;
      // D-08: a falha de assinatura traz a mensagem FIXA do PropostaError (vocabulario fechado, sem PEM/caminho); o
      // texto de qualquer outro erro nunca entra no aviso.
      const motivo = mensagemFixaDoPdfIndisponivel(err);
      if (motivo) aviso = `${aviso} ${motivo}`;
    }

    return {
      id,
      status: "ENVIADA",
      numeroProposta,
      numeroExibicao,
      pdfDisponivel,
      ...(aviso ? { aviso } : {}),
    };
  }

  /**
   * Lancar no Athos (Fase 56, plano 08): acao OPCIONAL e posterior a gerar. Cria o orcamento no Athos de producao a
   * partir de uma proposta ENVIADA, uma unica vez, sem mudar o PDF emitido, o numero proprio nem o snapshot.
   *
   * Ordem: carregar e conferir estado; requisitos (cliente do Athos e todos os itens com produto do Athos, todos
   * os motivos juntos em 422); flag PROPOSTA_ESCRITA_ATIVA; total gravado igual a soma dos itens; RESERVA por
   * compare-and-set na coluna `lancandoAthosEm` (nunca no status); entrada exatamente como a Fase 55 montava (D-04);
   * Athos (erro definitivo libera, ambiguo consulta o ref); finalizacao que grava SO os campos do Athos.
   * NAO chama `capturarSnapshot` nem `gerarOficial`: o documento entregue ao cliente nao muda.
   *
   * Seguranca (T-56-26): a rota e aberta (sem senha) por decisao do usuario; as guardas sao a flag, o `confirmar`
   * do DTO, so ENVIADA e uma vez so.
   *
   * Associacao de produto (quick 261130-gzw): as gravacoes de associacao travam a linha e recusam depois que
   * `lancandoAthosEm` esta preenchido; a releitura logo apos a reserva (passo e) pega a associacao confirmada entre a
   * primeira leitura e a reserva, entao o Athos sempre recebe os produtos efetivamente gravados.
   */
  async lancarNoAthos(id: string, _dto: LancarNoAthosDto): Promise<PropostaLancadaNoAthos> {
    // (a) Estado.
    const proposta = await this.carregar(id);
    if (proposta.status !== "ENVIADA") {
      throw new PropostaError("TRANSICAO_INVALIDA", "So uma proposta gerada (Enviada) pode ser lancada no Athos.", 409);
    }
    if (proposta.idorcamentoAthos !== null && proposta.idorcamentoAthos !== undefined) {
      throw new PropostaError("JA_LANCADA_NO_ATHOS", `Esta proposta ja foi lancada no Athos (orcamento ${proposta.idorcamentoAthos}).`, 409);
    }
    if (proposta.lancandoAthosEm !== null && proposta.lancandoAthosEm !== undefined) {
      throw new PropostaError("LANCAMENTO_EM_ANDAMENTO", "Esta proposta esta sendo lancada no Athos neste momento.", 409);
    }

    // (b) Requisitos, todos juntos.
    const motivos = motivosRequisitosLancamento(proposta);
    if (motivos.length > 0) {
      throw new PropostaError("LANCAR_INDISPONIVEL", motivos.join(" "), 422);
    }

    // (c) Flag de escrita (D-30): ESCRITA_DESABILITADA 503 sobe como esta, sem reservar.
    this.athosOrcamento.exigirEscritaPropostaAtiva();

    // (d) O total gravado precisa ser a soma dos itens; divergencia nao reserva nada.
    const ordenados = [...proposta.itens].sort((a, b) => a.sequencia - b.sequencia);
    const recalculado = this.totalCentavos(ordenados);
    if (recalculado !== centavosDe(proposta.totalValor)) {
      this.logger.error(
        `Proposta ${id}: total gravado (${centavosParaTexto(centavosDe(proposta.totalValor))}) difere da soma dos itens (${centavosParaTexto(recalculado)}).`,
      );
      throw new PropostaError(
        "VALOR_INVALIDO",
        "O total da proposta nao confere com a soma dos itens. Nada foi lancado no Athos; revise a proposta.",
        422,
      );
    }

    // (e) Reserva por compare-and-set na coluna: nunca muda o status nem toca o snapshot.
    const reserva = await this.prisma.proposta.updateMany({
      where: { id, status: "ENVIADA", idorcamentoAthos: null, lancandoAthosEm: null },
      data: { lancandoAthosEm: new Date() },
    });
    if (reserva.count !== 1) {
      throw new PropostaError("LANCAMENTO_EM_ANDAMENTO", "Esta proposta esta sendo lancada no Athos neste momento.", 409);
    }

    // (e2) Releitura apos a reserva: uma associacao de produto confirmada entre a primeira leitura e a reserva
    // aparece aqui; depois da reserva nenhuma associacao entra (trava de `gravarSemLancamento`).
    let atual: PropostaComItens;
    try {
      atual = await this.carregar(id);
    } catch (err) {
      await this.liberarReservaAthos(id);
      throw err;
    }
    const motivosAtuais = motivosRequisitosLancamento(atual);
    if (motivosAtuais.length > 0) {
      await this.liberarReservaAthos(id);
      throw new PropostaError("LANCAR_INDISPONIVEL", motivosAtuais.join(" "), 422);
    }
    const itensAtuais = [...atual.itens].sort((a, b) => a.sequencia - b.sequencia);

    // (f) Entrada do Athos: SOMENTE idproduto, quantidade, preco final e custo (D-04). Falha aqui libera a reserva.
    let entrada: {
      idcliente: number;
      ref: string;
      itens: Array<{ idproduto: number; quantidade: string; precoUnitario: string; custoUnitario: string }>;
    };
    try {
      entrada = {
        idcliente: atual.idclienteAthos as number,
        ref: refDoOrcamento(id),
        itens: itensAtuais.map((i) => {
          if (i.idproduto === null || i.idproduto === undefined) throw new Error(`Item ${i.sequencia} sem produto do Athos.`);
          return {
            idproduto: i.idproduto,
            quantidade: milliParaTexto(milliDe(i.quantidade)),
            precoUnitario: milliParaTexto(milliDe(i.precoUnitario)),
            custoUnitario: milliParaTexto(milliDe(i.custoUnitario)),
          };
        }),
      };
    } catch (err) {
      await this.liberarReservaAthos(id);
      this.logger.error(`Proposta ${id}: preparacao do lancamento falhou antes do Athos: ${err instanceof Error ? err.message : String(err)}`);
      throw new PropostaError("VALOR_INVALIDO", "Nao foi possivel montar os itens para o Athos. Nada foi lancado; revise os itens da proposta.", 422);
    }

    // (g) Athos. Erro definitivo libera; erro ambiguo consulta o ref antes de decidir (Pitfall 10).
    let lancado: OrcamentoLancado;
    try {
      lancado = await this.athosOrcamento.criarOrcamentoProposta(entrada);
    } catch (err) {
      lancado = await this.resolverErroDoAthos(id, entrada.ref, err);
    }

    // (h) Finalizacao: so os campos do Athos; (i) sem PDF novo.
    return this.finalizarLancamentoNoAthos(id, entrada.ref, lancado, !!proposta.pdfObjectName);
  }

  /**
   * Classifica o erro do Athos no lancamento opcional. Definitivo: libera a reserva e repassa. Ambiguo: procura o
   * orcamento pelo ref; achando, devolve-o (o lancamento termina como sucesso, sem novo INSERT); nao achando,
   * libera a reserva e repassa o erro original; se a propria consulta falhar, a reserva fica presa e o usuario e
   * orientado a recuperar. Em nenhum caso a proposta deixa de ser ENVIADA nem perde o pdfSnapshot.
   */
  private async resolverErroDoAthos(id: string, ref: string, err: unknown): Promise<OrcamentoLancado> {
    if (err instanceof OrcamentoAthosError && CODIGOS_ATHOS_DEFINITIVOS.has(err.codigo)) {
      await this.liberarReservaAthos(id);
      throw err;
    }

    let achado: Awaited<ReturnType<AthosOrcamentoService["buscarOrcamentoPorRefProposta"]>>;
    try {
      achado = await this.athosOrcamento.buscarOrcamentoPorRefProposta(ref);
    } catch (consultaErr) {
      this.logger.error(
        `Proposta ${id} (ref ${ref}): resposta ambigua do Athos e a consulta por ref tambem falhou (${
          consultaErr instanceof Error ? consultaErr.message : String(consultaErr)
        }). Reserva do lancamento mantida.`,
      );
      throw new PropostaError(
        "LANCAMENTO_EM_ANDAMENTO",
        "Nao foi possivel confirmar se o orcamento foi gravado no Athos. A proposta continua gerada, mas a reserva do lancamento ficou presa: aguarde alguns minutos e use a recuperacao para conferir pelo marcador da proposta, sem lancar de novo.",
        409,
      );
    }
    if (!achado) {
      await this.liberarReservaAthos(id);
      throw err;
    }
    return achado;
  }

  /**
   * Finaliza o lancamento opcional ja confirmado no Athos (COMMIT feito): grava SOMENTE o numero do orcamento, a
   * senha do balcao, a data e a hora do Athos e libera a reserva, por updateMany condicionado a reserva presa. NUNCA
   * altera numeroProposta, enviadaEm, totalValor, pdfSnapshot, pdfObjectName, pdfGeradoEm nem status, e nao gera PDF:
   * o documento emitido continua o mesmo. Se a gravacao local falhar (ou nao atualizar a linha), a reserva
   * permanece, o numero e o ref vao ao log e o erro orienta a recuperar (nunca esconde o orcamento fantasma).
   * Compartilhado por `lancarNoAthos` e `recuperarLancamento`.
   */
  private async finalizarLancamentoNoAthos(
    id: string,
    ref: string,
    lancado: OrcamentoLancado,
    pdfDisponivel: boolean,
  ): Promise<PropostaLancadaNoAthos> {
    let atualizadas: number;
    try {
      atualizadas = (
        await this.prisma.proposta.updateMany({
          where: { id, status: "ENVIADA", lancandoAthosEm: { not: null }, idorcamentoAthos: null },
          data: {
            idorcamentoAthos: lancado.idorcamento,
            senhaBalcao: lancado.senhabalcao,
            athosData: lancado.data,
            athosHora: lancado.hora,
            lancandoAthosEm: null,
          },
        })
      ).count;
    } catch (err) {
      this.logger.error(
        `Proposta ${id}: orcamento ${lancado.idorcamento} (ref ${ref}) gravado no Athos, mas a finalizacao local falhou: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      throw this.erroFinalizacaoLocal(lancado.idorcamento, "reserva");
    }
    if (atualizadas !== 1) {
      this.logger.error(
        `Proposta ${id}: orcamento ${lancado.idorcamento} (ref ${ref}) gravado no Athos, mas a finalizacao nao atualizou a proposta (estado inesperado).`,
      );
      throw this.erroFinalizacaoLocal(lancado.idorcamento, "reserva");
    }

    return {
      id,
      status: "ENVIADA",
      idorcamentoAthos: lancado.idorcamento,
      senhaBalcao: lancado.senhabalcao,
      pdfDisponivel,
    };
  }

  /**
   * Finaliza um lancamento ja confirmado no Athos (COMMIT feito): grava ENVIADA e os dados do orcamento por
   * updateMany condicionado a LANCANDO, depois gera o PDF oficial com o snapshot recebido, fora de transacao e
   * sem relancar no Athos. Se a gravacao local falhar, a proposta segue LANCANDO e o erro cita o numero do
   * orcamento (nunca esconde o orcamento fantasma, D-07). Compartilhado por `gerar` e `recuperarLancamento`.
   */
  private async finalizarLancamento(
    id: string,
    ref: string,
    lancado: OrcamentoLancado,
    snapshot: PdfSnapshotProposta | null,
    totalFinal?: string,
  ): Promise<PropostaLancadaNoAthos> {
    const dados: Prisma.PropostaUncheckedUpdateManyInput = {
      status: "ENVIADA",
      idorcamentoAthos: lancado.idorcamento,
      senhaBalcao: lancado.senhabalcao,
      athosData: lancado.data,
      athosHora: lancado.hora,
      enviadaEm: new Date(),
      ...(totalFinal !== undefined ? { totalValor: totalFinal } : {}),
    };

    let atualizadas: number;
    try {
      atualizadas = (await this.prisma.proposta.updateMany({ where: { id, status: "LANCANDO" }, data: dados })).count;
    } catch (err) {
      this.logger.error(
        `Proposta ${id}: orcamento ${lancado.idorcamento} (ref ${ref}) gravado no Athos, mas a finalizacao local falhou: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      throw this.erroFinalizacaoLocal(lancado.idorcamento);
    }
    if (atualizadas !== 1) {
      this.logger.error(
        `Proposta ${id}: orcamento ${lancado.idorcamento} (ref ${ref}) gravado no Athos, mas a finalizacao nao atualizou a proposta (status inesperado).`,
      );
      throw this.erroFinalizacaoLocal(lancado.idorcamento);
    }

    let pdfDisponivel = false;
    let aviso: string | undefined;
    try {
      if (!snapshot) {
        throw new Error("pdfSnapshot ausente na proposta");
      }
      const paraPdf = await this.obterParaPdf(id);
      const { objectName, assinado } = await this.propostasPdf.gerarOficial(paraPdf, snapshot);
      await this.prisma.proposta.update({
        where: { id },
        data: { pdfObjectName: objectName, pdfGeradoEm: new Date(), pdfAssinado: assinado === true },
      });
      pdfDisponivel = true;
    } catch (err) {
      this.logger.error(
        `Proposta ${id}: orcamento ${lancado.idorcamento} lancado, mas o PDF oficial falhou: ${err instanceof Error ? err.message : String(err)}`,
      );
      aviso = "A proposta foi lancada no Athos, mas o PDF oficial nao pode ser gerado agora. Tente gerar o PDF novamente mais tarde.";
    }

    return {
      id,
      status: "ENVIADA",
      idorcamentoAthos: lancado.idorcamento,
      senhaBalcao: lancado.senhabalcao,
      pdfDisponivel,
      ...(aviso ? { aviso } : {}),
    };
  }

  /**
   * Erro de finalizacao local depois do COMMIT no Athos. `legado`: proposta LANCANDO da Fase 55. `reserva`: lancamento
   * opcional da Fase 56 (a proposta continua ENVIADA e com PDF; so a reserva do Athos ficou presa).
   */
  private erroFinalizacaoLocal(idorcamento: number, contexto: "legado" | "reserva" = "legado"): PropostaError {
    if (contexto === "reserva") {
      return new PropostaError(
        "LANCAMENTO_EM_ANDAMENTO",
        `O orcamento ${idorcamento} foi gravado no Athos, mas nao foi possivel concluir o lancamento aqui. A proposta continua gerada e com o PDF emitido; so a reserva do lancamento ficou presa: aguarde 2 minutos e use a recuperacao para finalizar sem lancar de novo.`,
        409,
      );
    }
    return new PropostaError(
      "LANCAMENTO_EM_ANDAMENTO",
      `O orcamento ${idorcamento} foi gravado no Athos, mas nao foi possivel concluir a proposta aqui. Ela ficou em lancamento: aguarde 2 minutos e use a recuperacao para finalizar sem lancar de novo.`,
      409,
    );
  }

  /**
   * Recupera um lancamento preso (D-07, T-55-62). Dois casos, ambos so apos 120 s e ambos pelo marcador ref derivado
   * do id da proposta; NUNCA chamam criarOrcamentoProposta:
   *  - proposta LANCANDO legada (Fase 55, reserva por status): achando, finaliza como ENVIADA com o pdfSnapshot JA
   *    gravado (nunca recaptura); nao achando, devolve a RASCUNHO.
   *  - proposta ENVIADA com `lancandoAthosEm` preenchido e sem `idorcamentoAthos` (lancamento opcional da Fase 56):
   *    achando, finaliza gravando so os dados do Athos; nao achando, libera a reserva (`liberada: true`). A proposta
   *    nunca deixa de ser ENVIADA nem muda o PDF ou o numero.
   * Qualquer outro estado responde 409 TRANSICAO_INVALIDA.
   */
  async recuperarLancamento(id: string): Promise<PropostaRecuperada> {
    const proposta = await this.carregar(id);
    const reservaOpcionalPresa =
      proposta.status === "ENVIADA" &&
      proposta.lancandoAthosEm !== null &&
      proposta.lancandoAthosEm !== undefined &&
      (proposta.idorcamentoAthos === null || proposta.idorcamentoAthos === undefined);

    if (proposta.status !== "LANCANDO" && !reservaOpcionalPresa) {
      throw new PropostaError("TRANSICAO_INVALIDA", "Somente uma proposta em lancamento pode ser recuperada.", 409);
    }
    const inicio = reservaOpcionalPresa ? proposta.lancandoAthosEm : proposta.lancandoEm;
    const desde = inicio ? new Date(inicio).getTime() : 0;
    if (Date.now() - desde < RECUPERACAO_APOS_MS) {
      throw new PropostaError(
        "LANCAMENTO_EM_ANDAMENTO",
        "O lancamento desta proposta ainda pode estar em andamento. Aguarde 2 minutos antes de tentar a recuperacao.",
        409,
      );
    }

    const ref = refDoOrcamento(id);
    const achado = await this.athosOrcamento.buscarOrcamentoPorRefProposta(ref);

    if (reservaOpcionalPresa) {
      if (!achado) {
        await this.liberarReservaAthos(id);
        return {
          id,
          status: "ENVIADA",
          liberada: true,
          mensagem: "Nenhum orcamento desta proposta foi encontrado no Athos. A reserva foi liberada e voce pode lancar de novo.",
        };
      }
      return this.finalizarLancamentoNoAthos(id, ref, achado, !!proposta.pdfObjectName);
    }

    if (!achado) {
      await this.reverterReserva(id);
      return {
        id,
        status: "RASCUNHO",
        mensagem: "Nenhum orcamento desta proposta foi encontrado no Athos. A proposta voltou a rascunho e pode ser gerada novamente.",
      };
    }
    const snapshot = (proposta.pdfSnapshot as unknown as PdfSnapshotProposta | null) ?? null;
    return this.finalizarLancamento(id, ref, achado, snapshot);
  }

  // -------------------------------------------------------------------------
  // Ciclo depois do lancamento: duplicar e status manual (plano 55-13)
  // -------------------------------------------------------------------------

  /**
   * Duplica a proposta (D-08: depois de lancada ela nao e mais editavel) em um novo RASCUNHO com os mesmos
   * itens, nomes, precos ajustados, cliente, dados de orgao, validade, prazo, observacao e assinante. Copia os
   * valores GRAVADOS (D-09): nao consulta nem injeta o Athos. Nada do lancamento e copiado (numero, senha, PDF,
   * pdfSnapshot, datas). Funciona a partir de qualquer status.
   */
  async duplicar(id: string): Promise<PropostaDetalhe> {
    const o = await this.carregar(id);
    const dados: Prisma.PropostaUncheckedCreateInput = {
      status: "RASCUNHO",
      duplicadaDeId: o.id,
      idclienteAthos: o.idclienteAthos ?? null,
      numeroProcesso: o.numeroProcesso,
      setorResponsavel: o.setorResponsavel,
      contatoEmail: o.contatoEmail,
      contatoTelefone: o.contatoTelefone,
      validadeDias: o.validadeDias,
      prazoEntregaDias: o.prazoEntregaDias,
      observacao: o.observacao,
      assinanteNome: o.assinanteNome,
      assinanteCargo: o.assinanteCargo,
      assinanteCpf: o.assinanteCpf,
      totalValor: o.totalValor,
      // Campos Json nulos sao omitidos (o default da coluna e nulo); nunca null literal.
      ...(o.clienteSnapshot !== null && o.clienteSnapshot !== undefined
        ? { clienteSnapshot: o.clienteSnapshot as Prisma.InputJsonValue }
        : {}),
      ...(o.clienteOverride !== null && o.clienteOverride !== undefined
        ? { clienteOverride: o.clienteOverride as Prisma.InputJsonValue }
        : {}),
      itens: {
        create: [...o.itens]
          .sort((a, b) => a.sequencia - b.sequencia)
          .map((i) => ({
            sequencia: i.sequencia,
            idproduto: i.idproduto,
            nomeAthos: i.nomeAthos,
            nome: i.nome,
            descricaoCurta: i.descricaoCurta,
            unidade: i.unidade,
            permiteFracionar: i.permiteFracionar,
            quantidade: i.quantidade,
            precoBase: i.precoBase,
            ajusteTipo: i.ajusteTipo,
            ajusteValor: i.ajusteValor,
            precoUnitario: i.precoUnitario,
            totalLinha: i.totalLinha,
            custoUnitario: i.custoUnitario,
          })),
      },
    };
    const criada = await this.prisma.proposta.create({ data: dados, include: { itens: true } });
    return montarDetalhe(criada as PropostaComItens);
  }

  /**
   * Marca FECHADA (so a partir de ENVIADA) ou CANCELADA (de RASCUNHO, ENVIADA ou FECHADA), manualmente (D-06,
   * D-10). Cancelar uma proposta lancada e SO local: o orcamento continua aberto no Athos e a resposta avisa
   * que deve ser cancelado pelo Balcao (D-28). A gravacao e condicionada ao status lido (`updateMany`) para nao
   * correr com `gerar`.
   */
  async atualizarStatus(id: string, status: "FECHADA" | "CANCELADA"): Promise<{ id: string; status: string; aviso?: string }> {
    const proposta = await this.carregar(id);
    const permitidoDe = status === "FECHADA" ? TRANSICAO_PARA_FECHADA : status === "CANCELADA" ? TRANSICAO_PARA_CANCELADA : [];
    if (!permitidoDe.includes(proposta.status)) {
      throw new PropostaError(
        "TRANSICAO_INVALIDA",
        `Nao e possivel marcar como ${status === "FECHADA" ? "fechada" : "cancelada"} uma proposta com status ${proposta.status}.`,
        409,
      );
    }

    // Lancamento no Athos em andamento (reserva presa ou ativa): fechar/cancelar agora deixaria o orcamento criado no
    // Athos sem vinculo (a finalizacao exige ENVIADA e a recuperacao recusa outros status). Aguarda o fim ou a recuperacao.
    const msgLancando =
      "Ha um lancamento no Athos em andamento para esta proposta. Aguarde terminar (ou use a recuperacao do lancamento) antes de fechar ou cancelar.";
    if (proposta.lancandoAthosEm !== null && proposta.lancandoAthosEm !== undefined) {
      throw new PropostaError("LANCAMENTO_EM_ANDAMENTO", msgLancando, 409);
    }

    const agora = new Date();
    // A condicao `lancandoAthosEm: null` torna a checagem atomica com a reserva do lancamento.
    const resultado = await this.prisma.proposta.updateMany({
      where: { id, status: proposta.status, lancandoAthosEm: null },
      data: status === "FECHADA" ? { status, fechadaEm: agora } : { status, canceladaEm: agora },
    });
    if (resultado.count !== 1) {
      const atual = await this.carregar(id);
      if (atual.lancandoAthosEm !== null && atual.lancandoAthosEm !== undefined) {
        throw new PropostaError("LANCAMENTO_EM_ANDAMENTO", msgLancando, 409);
      }
      throw new PropostaError("TRANSICAO_INVALIDA", "O status da proposta mudou durante a operacao. Atualize a pagina e tente novamente.", 409);
    }

    const resposta: { id: string; status: string; aviso?: string } = { id, status };
    if (status === "CANCELADA" && proposta.idorcamentoAthos != null) {
      resposta.aviso = `Proposta cancelada apenas aqui no sistema. O orcamento ${proposta.idorcamentoAthos} continua aberto no Athos e deve ser cancelado pelo Balcao.`;
    }
    return resposta;
  }

  /**
   * Exclui a proposta (e os itens, por cascade). Permitido so em RASCUNHO ou CANCELADA, sem PDF assinado e sem
   * lancamento no Athos em andamento. Enviada e fechada nunca. A exclusao e condicionada ao estado lido
   * (`deleteMany`) para nao correr com gerar, cancelar ou lancar. E so local: nada e apagado no Athos.
   */
  async excluir(id: string): Promise<{ id: string; excluida: true }> {
    const proposta = await this.carregar(id);
    if (!STATUS_EXCLUIVEL.includes(proposta.status)) {
      throw new PropostaError(
        "EXCLUSAO_NAO_PERMITIDA",
        "So e possivel excluir propostas em rascunho ou canceladas. Propostas enviadas e fechadas nao podem ser excluidas.",
        409,
      );
    }
    if (proposta.pdfAssinado === true) {
      throw new PropostaError("EXCLUSAO_NAO_PERMITIDA", "Propostas com PDF assinado nao podem ser excluidas.", 409);
    }
    if (proposta.lancandoAthosEm !== null && proposta.lancandoAthosEm !== undefined) {
      throw new PropostaError(
        "LANCAMENTO_EM_ANDAMENTO",
        "Ha um lancamento no Athos em andamento para esta proposta. Aguarde terminar antes de excluir.",
        409,
      );
    }

    const resultado = await this.prisma.proposta.deleteMany({
      where: { id, status: proposta.status, pdfAssinado: false, lancandoAthosEm: null },
    });
    if (resultado.count !== 1) {
      throw new PropostaError("TRANSICAO_INVALIDA", "A proposta mudou durante a operacao. Atualize a pagina e tente novamente.", 409);
    }
    return { id, excluida: true };
  }

  // -------------------------------------------------------------------------
  // Cabecalho (edicao), listagem e apoio
  // -------------------------------------------------------------------------

  async atualizarCabecalho(id: string, dto: UpdatePropostaDto): Promise<PropostaDetalhe> {
    await this.carregarEditavel(id);
    const dados = await this.montarDadosCabecalho(dto ?? {});
    if (Object.keys(dados).length > 0) {
      // Condicionado ao status: edicao que perde a corrida para o `gerar` nao grava (WR-04).
      const resultado = await this.prisma.proposta.updateMany({
        where: { id, status: "RASCUNHO" },
        data: dados as Prisma.PropostaUncheckedUpdateManyInput,
      });
      if (resultado.count !== 1) throw this.erroNaoEditavel();
    }
    return this.obter(id);
  }

  async listar(query: ListarPropostasQueryDto): Promise<PropostaListagem> {
    const tamanho = Math.min(Math.max(Math.trunc(query.tamanho ?? TAMANHO_PADRAO), 1), TAMANHO_MAXIMO);
    const pagina = Math.max(Math.trunc(query.pagina ?? 1), 1);

    const where: Prisma.PropostaWhereInput = {};
    if (query.status) where.status = query.status;
    const q = query.q?.trim();
    if (q) {
      const numeroProprio = parseNumeroProposta(q);
      if (numeroProprio !== null) {
        // "P-0001": so o numero proprio (nunca o numero do Athos, que e outra numeracao).
        where.numeroProposta = numeroProprio;
      } else if (/^\d+$/.test(q) && Number(q) <= INT4_MAX) {
        // Digitos puros: o numero proprio OU o numero do orcamento do Athos (propostas legadas).
        where.OR = [{ numeroProposta: Number(q) }, { idorcamentoAthos: Number(q) }];
      } else {
        // O filtro JSON do Prisma 5 (string_contains) nao tem `mode: "insensitive"`; a busca sem diferenciar
        // maiusculas usa ILIKE parametrizado (coringas de q escapados) e filtra a listagem pelos ids achados.
        // Casa o cliente digitado (clienteOverride) e o do Athos (clienteSnapshot).
        const padrao = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
        const achadas = await this.prisma.$queryRaw<Array<{ id: string }>>(
          Prisma.sql`SELECT "id" FROM "Proposta" WHERE "clienteOverride"->>'razaoSocial' ILIKE ${padrao} OR "clienteSnapshot"->>'razaoSocial' ILIKE ${padrao} OR "clienteSnapshot"->>'nomeFantasia' ILIKE ${padrao}`,
        );
        where.id = { in: achadas.map((a) => a.id) };
      }
    }

    const [linhas, total] = await Promise.all([
      this.prisma.proposta.findMany({
        where,
        orderBy: { atualizadoEm: "desc" },
        skip: (pagina - 1) * tamanho,
        take: tamanho,
        include: { _count: { select: { itens: true } } },
      }),
      this.prisma.proposta.count({ where }),
    ]);

    return {
      itens: linhas.map((p) => {
        const snapshot = (p.clienteSnapshot as Record<string, unknown> | null) ?? null;
        const override = (p.clienteOverride as Record<string, unknown> | null) ?? null;
        const nomeDigitado = typeof override?.razaoSocial === "string" ? override.razaoSocial.trim() : "";
        const nome = nomeDigitado !== "" ? nomeDigitado : (snapshot?.razaoSocial ?? snapshot?.nomeFantasia);
        return {
          id: p.id,
          status: p.status,
          idclienteAthos: p.idclienteAthos ?? null,
          clienteNome: typeof nome === "string" ? nome : null,
          numeroProcesso: p.numeroProcesso ?? null,
          total: centavosParaTexto(centavosDe(p.totalValor)),
          quantidadeItens: p._count.itens,
          idorcamentoAthos: p.idorcamentoAthos ?? null,
          numeroProposta: p.numeroProposta ?? null,
          numeroExibicao: numeroExibicaoProposta(p),
          senhaBalcao: p.senhaBalcao ?? null,
          pdfDisponivel: !!p.pdfObjectName,
          pdfAssinado: p.pdfAssinado === true,
          criadoEm: p.criadoEm,
          atualizadoEm: p.atualizadoEm,
          enviadaEm: p.enviadaEm ?? null,
          fechadaEm: p.fechadaEm ?? null,
          canceladaEm: p.canceladaEm ?? null,
        };
      }),
      total,
      pagina,
      tamanho,
    };
  }

  /** Assinantes distintos (nome, cargo, cpf) das propostas mais recentes, para reuso (D-19). */
  async listarAssinantesRecentes(): Promise<AssinanteRecente[]> {
    const linhas = await this.prisma.proposta.findMany({
      where: { assinanteNome: { not: null } },
      orderBy: { atualizadoEm: "desc" },
      take: ASSINANTES_CONSULTA,
    });
    const vistos = new Set<string>();
    const saida: AssinanteRecente[] = [];
    for (const p of linhas) {
      if (!p.assinanteNome) continue;
      const chave = `${p.assinanteNome}|${p.assinanteCargo ?? ""}|${p.assinanteCpf ?? ""}`;
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      saida.push({ nome: p.assinanteNome, cargo: p.assinanteCargo ?? null, cpf: p.assinanteCpf ?? null });
      if (saida.length >= ASSINANTES_MAX) break;
    }
    return saida;
  }

  /** Busca de produtos do Athos com custo (rota AdminOnly). */
  async buscarProdutos(q: string, limit?: number) {
    return this.athosOrcamento.buscarProdutosProposta(q, limit);
  }

  /** Cliente do Athos com razao social real e endereco por campo (rota AdminOnly). */
  async buscarCliente(idcliente: number): Promise<ClientePropostaDetalhe> {
    const cliente = await this.athos.buscarClienteParaProposta(idcliente);
    if (!cliente) {
      throw new PropostaError("CLIENTE_INEXISTENTE", "Cliente nao encontrado no Athos.", 404);
    }
    return cliente;
  }

  // -------------------------------------------------------------------------
  // Configuracao bancaria (Configuracoes > Propostas)
  // -------------------------------------------------------------------------

  /** Le o registro unico `default`; sem registro, devolve campos vazios (completa=false). */
  async obterConfigBancaria(): Promise<ConfigBancariaProposta> {
    const linha = await this.prisma.propostaConfig.findUnique({ where: { id: "default" } });
    return paraConfigBancaria(linha);
  }

  /** Grava (upsert) o registro unico `default`. Valores ja validados pelo DTO; aqui so aparo espacos. */
  async salvarConfigBancaria(dto: SalvarConfigBancariaDto): Promise<ConfigBancariaProposta> {
    const dados = {
      bancoNome: dto.bancoNome.trim(),
      agencia: dto.agencia.trim(),
      conta: dto.conta.trim(),
      titular: dto.titular.trim(),
      documentoTitular: dto.documentoTitular.trim(),
    };
    const linha = await this.prisma.propostaConfig.upsert({
      where: { id: "default" },
      create: { id: "default", ...dados },
      update: dados,
    });
    return paraConfigBancaria(linha);
  }
}

function paraConfigBancaria(
  linha: { bancoNome: string; agencia: string; conta: string; titular: string; documentoTitular: string; atualizadoEm: Date } | null,
): ConfigBancariaProposta {
  const bancoNome = linha?.bancoNome ?? "";
  const agencia = linha?.agencia ?? "";
  const conta = linha?.conta ?? "";
  const titular = linha?.titular ?? "";
  const documentoTitular = linha?.documentoTitular ?? "";
  const completa = [bancoNome, agencia, conta, titular, documentoTitular].every((v) => v.trim().length > 0);
  return {
    bancoNome,
    agencia,
    conta,
    titular,
    documentoTitular,
    completa,
    atualizadoEm: linha ? linha.atualizadoEm.toISOString() : null,
  };
}
