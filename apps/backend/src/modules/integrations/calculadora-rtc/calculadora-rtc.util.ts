/**
 * Quick 270101-epu: requisicao para a calculadora do Simples Nacional da Receita e leitura fechada
 * da resposta. So e aprovado um unico item CALCULADO sem erros; qualquer outra coisa nunca vira 2xx.
 * Status: 200 aprovado, 422 a calculadora respondeu sem aprovar, 503 sem resposta utilizavel.
 * Funcoes puras, sem rede e sem banco.
 */
import { randomUUID } from "crypto";

import type { ConferirIbsCbsDto } from "./dto/conferir-ibscbs.dto";

export const CAMINHO_CALCULO = "/calculadora/observabilidade/simples-nacional/nao-assistido";

/** Campos fiscais do cadastro de produto (CreateProdutoDto). */
export const CAMPOS_FISCAIS_PRODUTO = [
  "ncm",
  "ncmex",
  "ncmtipo",
  "cest",
  "origem",
  "origemnfe",
  "tipoitem",
  "icms",
  "icmsnfe",
  "tributacao",
  "tributacaonfe",
  "tributacaonfesimples",
  "tributacaonfelucro",
  "codigocsosn",
  "codigocsosnnfe",
  "idcfopsaida",
  "idcfopsaidaiterestadual",
  "cfopsat",
  "cfoptroca",
  "piscst",
  "piscstnfe",
  "pisaliquota",
  "pisaliquotanfe",
  "cofinscst",
  "cofinscstnfe",
  "cofinsaliquota",
  "cofinsaliquotanfe",
  "ipi",
  "ipicst",
  "ipisaida",
  "codigoenquadramentoipi",
  "codigobeneficiofiscal",
  "codigobeneficiofiscalnfe",
  "cstibscbs",
  "cclasstribibscbs",
  "ibsaliquota",
  "cbsaliquota",
  "utilizareducaoibscbs",
  "porcreducaoibs",
  "porcreducaocbs",
] as const;

/** Avisos fixos de todo resultado "conferido". */
export const AVISOS_CONFERIDO: readonly string[] = [
  "A calculadora nao comprova o NCM nem que a classificacao serve para o produto",
  "Aliquotas efetivas do Simples Nacional: nao gravar em ibsaliquota/cbsaliquota sem confirmacao do contador",
];

/** O que um calculo aprovado confirma (cAtivSN nao e campo do cadastro). */
export const CAMPOS_CONFERIDOS: readonly string[] = ["cclasstribibscbs", "cAtivSN"];

export interface VersaoCalculadora {
  versaoApp: string;
  versaoBaseDados: string;
  dataBaseDados: string;
}

export interface ErroConferencia {
  codigo: string;
  mensagem: string;
  campo: string | null;
}

export interface CalculoConferencia {
  tpRBSN: number | string | null;
  vBC: string | null;
  pIBSSN: string | null;
  vIBSSN: string;
  pCBSSN: string | null;
  vCBSSN: string;
  totalItem: string | null;
}

export type ResultadoConferencia = "conferido" | "reprovado" | "nao_conferido";

export interface RespostaConferencia {
  resultado: ResultadoConferencia;
  estadoItem: string | null;
  camposConferidos: string[];
  camposNaoConferidos: string[];
  ncmConferido: boolean;
  erros: ErroConferencia[];
  avisos: string[];
  calculo: CalculoConferencia | null;
  calculadora: VersaoCalculadora | null;
}

export interface Interpretacao {
  httpStatus: 200 | 422 | 503;
  /** Motivo fixo para o log: nunca contem dados da requisicao ou da resposta. */
  motivo: string;
  corpo: RespostaConferencia;
}

/** Resposta HTTP bruta da calculadora; null quando a chamada falhou. */
export type RespostaHttp = { status: number; data: unknown } | null;

export function montarRequisicao(dto: ConferirIbsCbsDto, id: string = randomUUID()) {
  const { anexoI, anexoII } = dto.aliquotasEfetivas;
  return {
    id,
    versao: "3.0.0",
    data: dto.data,
    tpDoc: dto.tpDoc,
    CRT: "1",
    aliquotasEfetivas: {
      ...(anexoI ? { anexoI: { pIBSSN: anexoI.pIBSSN, pCBSSN: anexoI.pCBSSN } } : {}),
      ...(anexoII ? { anexoII: { pIBSSN: anexoII.pIBSSN, pCBSSN: anexoII.pCBSSN } } : {}),
    },
    itens: [
      {
        numero: 1,
        cAtivSN: dto.cAtivSN,
        cClassTrib: dto.cclasstribibscbs,
        ...(dto.ncm ? { ncm: dto.ncm } : {}),
        baseCalculo: dto.baseCalculo,
        valorImpostoSeletivo: "0.00",
      },
    ],
  };
}

type Objeto = Record<string, unknown>;

function objeto(valor: unknown): Objeto | null {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor) ? (valor as Objeto) : null;
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() !== "" ? valor : null;
}

/** Erro da calculadora sem o campo `type`, que traz o endereco interno dela. */
function lerErro(valor: unknown): ErroConferencia {
  const erro = objeto(valor);
  return {
    codigo: texto(erro?.code) ?? "SEM_CODIGO",
    mensagem: texto(erro?.detail) ?? texto(erro?.title) ?? "Erro sem descricao",
    campo: texto(erro?.pointer),
  };
}

/** Lista de erros ausente ou vazia = []; qualquer outro formato = null (resposta ilegivel). */
function lerErros(valor: unknown): ErroConferencia[] | null {
  if (valor === undefined || valor === null) return [];
  return Array.isArray(valor) ? valor.map(lerErro) : null;
}

function lerMotivoEstado(valor: unknown): ErroConferencia[] {
  const motivo = objeto(valor);
  const codigo = texto(motivo?.codigo);
  const descricao = texto(motivo?.descricao);
  if (!codigo && !descricao) return [];
  return [{ codigo: codigo ?? "SEM_CODIGO", mensagem: descricao ?? "Erro sem descricao", campo: null }];
}

function lista(valor: unknown): unknown[] {
  return Array.isArray(valor) ? valor : [];
}

function textoDoAviso(valor: unknown): string {
  if (typeof valor === "string") return valor;
  const aviso = objeto(valor);
  const codigo = texto(aviso?.code) ?? texto(aviso?.codigo);
  const mensagem = texto(aviso?.detail) ?? texto(aviso?.descricao) ?? texto(aviso?.mensagem) ?? texto(aviso?.title);
  return [codigo, mensagem].filter(Boolean).join(": ") || "Aviso da calculadora sem texto";
}

/** Avisos da propria calculadora: os da operacao e os de cada item. */
function lerAvisos(dados: Objeto | null): string[] {
  const resolucao = objeto(dados?.resolucaoAliquotas);
  const dosItens = lista(resolucao?.itens).flatMap((i) => lista(objeto(i)?.avisos));
  return [...lista(resolucao?.avisos), ...dosItens].map(textoDoAviso);
}

export function lerVersao(resposta: RespostaHttp): VersaoCalculadora | null {
  const dados = resposta?.status === 200 ? objeto(resposta.data) : null;
  const versaoApp = texto(dados?.versaoApp);
  const versaoBaseDados = texto(dados?.versaoDb);
  const dataBaseDados = texto(dados?.dataVersaoDb);
  if (!versaoApp || !versaoBaseDados || !dataBaseDados) return null;
  return { versaoApp, versaoBaseDados, dataBaseDados };
}

interface Extras {
  estadoItem?: string | null;
  erros?: ErroConferencia[];
  avisos?: string[];
  calculadora?: VersaoCalculadora | null;
}

/** Toda resposta que nao aprova: nenhum campo conferido e nenhum calculo. */
export function naoAprovado(
  httpStatus: 422 | 503,
  resultado: "reprovado" | "nao_conferido",
  motivo: string,
  aviso: string,
  extras: Extras = {},
): Interpretacao {
  return {
    httpStatus,
    motivo,
    corpo: {
      resultado,
      estadoItem: extras.estadoItem ?? null,
      camposConferidos: [],
      camposNaoConferidos: [...CAMPOS_FISCAIS_PRODUTO],
      ncmConferido: false,
      erros: extras.erros ?? [],
      avisos: [aviso, ...(extras.avisos ?? [])],
      calculo: null,
      calculadora: extras.calculadora ?? null,
    },
  };
}

export function interpretarResposta(respostaVersao: RespostaHttp, respostaCalculo: RespostaHttp): Interpretacao {
  const calculadora = lerVersao(respostaVersao);
  const dados = objeto(respostaCalculo?.data);
  const avisos = lerAvisos(dados);

  const semResposta = (motivo: string, estadoItem: string | null = null) =>
    naoAprovado(503, "nao_conferido", motivo, "NAO conferido: a calculadora nao deu uma resposta utilizavel", {
      estadoItem,
      calculadora,
    });
  const reprovado = (motivo: string, erros: ErroConferencia[], estadoItem: string | null = null) =>
    naoAprovado(422, "reprovado", motivo, "Reprovado: a calculadora nao aprovou os dados enviados", {
      estadoItem,
      erros,
      avisos,
      calculadora,
    });

  if (!respostaCalculo) return semResposta("calculadora_inacessivel");
  if (!calculadora) return semResposta("versao_indisponivel");
  if (respostaCalculo.status === 422) {
    return Array.isArray(dados?.errors)
      ? reprovado("requisicao_recusada", dados.errors.map(lerErro))
      : semResposta("resposta_ilegivel");
  }
  if (respostaCalculo.status !== 200) return semResposta("status_inesperado");

  const errors = lerErros(dados?.errors);
  const errosDaOperacao = lerErros(dados?.erros);
  if (!dados || !errors || !errosDaOperacao) return semResposta("resposta_ilegivel");
  if (errors.length || errosDaOperacao.length) {
    return reprovado("operacao_com_erros", [...errors, ...errosDaOperacao]);
  }

  const item = Array.isArray(dados.objetos) && dados.objetos.length === 1 ? objeto(dados.objetos[0]) : null;
  const errosDoItem = lerErros(item?.erros);
  if (!item || item.nObj !== 1 || !errosDoItem) return semResposta("resposta_ilegivel");

  const estadoItem = texto(item.estadoItem);
  switch (estadoItem) {
    case "CALCULADO":
      if (errosDoItem.length) return reprovado("item_com_erros", errosDoItem, estadoItem);
      break;
    case "INCONSISTENCIA_ENTRADA":
    case "NAO_CALCULADO":
      return reprovado("item_reprovado", [...errosDoItem, ...lerMotivoEstado(item.motivoEstado)], estadoItem);
    case "NAO_IMPLEMENTADO":
      return naoAprovado(422, "nao_conferido", "nao_implementado", "NAO conferido: a calculadora nao cobre este caso", {
        estadoItem,
        erros: [...errosDoItem, ...lerMotivoEstado(item.motivoEstado)],
        avisos,
        calculadora,
      });
    default:
      return semResposta(estadoItem === "FALHA_TECNICA" ? "falha_tecnica" : "estado_desconhecido", estadoItem);
  }

  // So chega aqui o item CALCULADO sem erros
  const tribCalc = objeto(item.tribCalc);
  const vIBSSN = texto(tribCalc?.vIBSSN);
  const vCBSSN = texto(tribCalc?.vCBSSN);
  if (!tribCalc || !vIBSSN || !vCBSSN) return semResposta("valores_ausentes", estadoItem);

  return {
    httpStatus: 200,
    motivo: "conferido",
    corpo: {
      resultado: "conferido",
      estadoItem,
      camposConferidos: [...CAMPOS_CONFERIDOS],
      camposNaoConferidos: CAMPOS_FISCAIS_PRODUTO.filter((campo) => !CAMPOS_CONFERIDOS.includes(campo)),
      ncmConferido: false,
      erros: [],
      avisos: [...AVISOS_CONFERIDO, ...avisos],
      calculo: {
        tpRBSN: typeof tribCalc.tpRBSN === "number" ? tribCalc.tpRBSN : texto(tribCalc.tpRBSN),
        vBC: texto(tribCalc.vBC),
        pIBSSN: texto(tribCalc.pIBSSN),
        vIBSSN,
        pCBSSN: texto(tribCalc.pCBSSN),
        vCBSSN,
        totalItem: texto(tribCalc.totalItem),
      },
      calculadora,
    },
  };
}
