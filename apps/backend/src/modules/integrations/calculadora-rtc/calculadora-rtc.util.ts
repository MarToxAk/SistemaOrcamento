/**
 * Quick 270101-epu: requisicao para a calculadora do Simples Nacional da Receita e leitura fechada
 * da resposta. So e aprovado um unico item CALCULADO sem erros; qualquer outra coisa nunca vira 2xx.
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
  const semResposta = (motivo: string, estadoItem: string | null = null) =>
    naoAprovado(503, "nao_conferido", motivo, "NAO conferido: a calculadora nao deu uma resposta utilizavel", {
      estadoItem,
      calculadora,
    });

  if (!respostaCalculo) return semResposta("calculadora_inacessivel");
  if (respostaCalculo.status !== 200) return semResposta("status_inesperado");
  if (!calculadora) return semResposta("versao_indisponivel");

  const objetos = objeto(respostaCalculo.data)?.objetos;
  const item = Array.isArray(objetos) && objetos.length === 1 ? objeto(objetos[0]) : null;
  if (!item || item.nObj !== 1) return semResposta("resposta_ilegivel");

  const estadoItem = texto(item.estadoItem);
  const semErros = item.erros === undefined || item.erros === null || (Array.isArray(item.erros) && !item.erros.length);
  if (estadoItem !== "CALCULADO" || !semErros) return semResposta("item_nao_aprovado", estadoItem);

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
      avisos: [],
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
