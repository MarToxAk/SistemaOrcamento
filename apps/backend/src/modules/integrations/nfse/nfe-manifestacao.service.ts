/**
 * Fase 60 (plano 60-10): Ciencia da Operacao (evento 210210) automatica para NF-e de compra.
 *
 * Para cada NF-e recebida so como resumo pela distribuicao (plano 60-09), registra a ciencia na SEFAZ
 * (RecepcaoEvento, Ambiente Nacional) para que a distribuicao seguinte entregue o XML completo.
 *
 * AVISO: a ciencia aceita pela SEFAZ fica registrada em nome da empresa e NAO pode ser desfeita. Por
 * isso tudo fica atras da mesma flag da distribuicao (NFE_DISTRIBUICAO_ATIVA, so o texto exato "true"
 * liga) e o ambiente vem de NFE_DISTRIBUICAO_AMBIENTE: padrao homologacao; so o texto exato "producao"
 * fala com a SEFAZ de producao (gate de homologacao antes de producao, T-60-42). Notas de um ambiente
 * nunca recebem evento no outro (origem sefaz-hom x sefaz).
 *
 * Travas: so notas candidatas (pendentes ou em erro com menos de 3 tentativas, incompletas, nao
 * canceladas), nunca para a propria empresa como emitente (CNPJ na chave), no maximo 30 por execucao,
 * em sequencia, tpEvento fixo 210210. Erro de rede/TLS nao conta tentativa e interrompe o ciclo.
 * Erros e logs nunca carregam o objeto de erro, chave privada, PEM, XML, chave de acesso ou CNPJ:
 * so contagens e err.code.
 */
import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import axios from "axios";
import https from "node:https";

import { PrismaService } from "../../database/prisma.service";
import { chaveNfeValida, lerAmbienteNfe, montarOpcoesTls, origemNfe, tpAmbNfe } from "./nfe-distribuicao.util";
import {
  CSTAT_LOTE_PROCESSADO,
  VersaoSoapEvento,
  assinarEvento,
  cabecalhosEvento,
  eDuplicidade,
  formatarDhEvento,
  interpretarRetEnvEvento,
  montarEnvelopeEvento,
  montarEventoCiencia,
  registradoOuDuplicado,
  urlRecepcaoEvento,
} from "./nfe-manifestacao.util";
import { carregarCertNfseNacional, lerPemOpcional } from "./nfse-nacional-cert.util";

export const MAX_EVENTOS_POR_CICLO = 30;
export const MAX_TENTATIVAS_CIENCIA = 3;

const TIMEOUT_MS = 30_000;
const MAX_RESPOSTA_BYTES = 20 * 1024 * 1024;
const MAX_ERRO_NOTA = 200;

export interface ResumoCiencias {
  status: "desligada" | "ok" | "erro";
  enviadas: number;
  duplicadas: number;
  rejeitadas: number;
  ignoradas: number;
  interrompidoPorRede: boolean;
}

interface NotaCandidata {
  id?: number;
  chaveAcesso: string;
}

function codigoSeguro(err: unknown, padrao: RegExp): string {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === "string" && padrao.test(code) ? code : "desconhecido";
}

/** Texto da SEFAZ (terceiro) vira linha curta de uma linha so, sem material de chave. */
function textoSeguro(texto: string | null): string {
  return (texto ?? "").split("-----BEGIN")[0].replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
}

@Injectable()
export class NfeManifestacaoService {
  private readonly logger = new Logger(NfeManifestacaoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async registrarCienciasPendentes(): Promise<ResumoCiencias> {
    const resumo: ResumoCiencias = {
      status: "ok",
      enviadas: 0,
      duplicadas: 0,
      rejeitadas: 0,
      ignoradas: 0,
      interrompidoPorRede: false,
    };

    if (this.config.get<string>("NFE_DISTRIBUICAO_ATIVA") !== "true") {
      return { ...resumo, status: "desligada" };
    }

    const ambiente = lerAmbienteNfe(this.config.get<string>("NFE_DISTRIBUICAO_AMBIENTE"));
    const origem = origemNfe(ambiente);
    const tpAmb = tpAmbNfe(ambiente);
    const url = urlRecepcaoEvento(ambiente);

    let certPem: string;
    let keyPem: string;
    let alvo: string;
    let agente: https.Agent;
    try {
      const cert = carregarCertNfseNacional(this.config);
      certPem = cert.certPem;
      keyPem = cert.keyPem;
      alvo = String(cert.cnpjPrestador ?? "").replace(/\D/g, "");
      if (alvo.length !== 14) throw new Error("cnpj");
      const caPem = lerPemOpcional(this.config, "NFE_DISTRIBUICAO_CA_PEM", "NFE_DISTRIBUICAO_CA_PATH");
      agente = new https.Agent(montarOpcoesTls({ certPem, keyPem, caPem }));
    } catch {
      this.logger.warn("Ciencia NF-e: certificado ou CNPJ do prestador nao configurado; nada foi enviado.");
      return { ...resumo, status: "erro" };
    }
    const soapVersao: VersaoSoapEvento = this.config.get<string>("NFE_DISTRIBUICAO_SOAP_VERSAO") === "1.1" ? "1.1" : "1.2";

    try {
      const candidatas = (await this.prisma.notaEntrada.findMany({
        where: {
          tipo: "nfe",
          origem,
          xmlCompleto: false,
          canceladaEm: null,
          OR: [{ cienciaStatus: "pendente" }, { cienciaStatus: "erro", cienciaTentativas: { lt: MAX_TENTATIVAS_CIENCIA } }],
        },
        orderBy: { dataEmissao: "asc" },
        take: MAX_EVENTOS_POR_CICLO,
      })) as NotaCandidata[];

      for (const [i, nota] of candidatas.slice(0, MAX_EVENTOS_POR_CICLO).entries()) {
        const chave = nota.chaveAcesso;
        // chave malformada ou da propria empresa (Pitfall 8): nunca gera evento
        if (!chaveNfeValida(chave) || chave.slice(6, 20) === alvo) {
          await this.prisma.notaEntrada.update({ where: { chaveAcesso: chave }, data: { cienciaStatus: "sem_necessidade" } });
          resumo.ignoradas += 1;
          continue;
        }

        const resultado = await this.enviarCiencia({ chave, alvo, tpAmb, url, agente, certPem, keyPem, soapVersao, indice: i });
        if (resultado.tipo === "interrompido") {
          resumo.interrompidoPorRede = resultado.rede;
          resumo.status = "erro";
          break;
        }
        const agora = new Date(Date.now());
        if (resultado.tipo === "ok") {
          await this.prisma.notaEntrada.update({
            where: { chaveAcesso: chave },
            data: { cienciaStatus: "enviada", cienciaEm: agora, cienciaTentativas: { increment: 1 }, cienciaUltimoErro: null },
          });
          if (resultado.duplicada) resumo.duplicadas += 1;
          else resumo.enviadas += 1;
        } else {
          await this.prisma.notaEntrada.update({
            where: { chaveAcesso: chave },
            data: {
              cienciaStatus: "erro",
              cienciaTentativas: { increment: 1 },
              cienciaUltimoErro: `cStat ${resultado.cStat}: ${resultado.motivo}`.slice(0, MAX_ERRO_NOTA),
            },
          });
          resumo.rejeitadas += 1;
        }
      }
    } catch (err) {
      // falha de banco: nada de err.message (pode carregar dados); so o codigo Prisma
      resumo.status = "erro";
      this.logger.warn(`Ciencia NF-e: falha ao ler/gravar notas (codigo ${codigoSeguro(err, /^P\d{4}$/)}).`);
    }

    this.logger.log(
      `Ciencia NF-e (${ambiente}): status=${resumo.status} enviadas=${resumo.enviadas} duplicadas=${resumo.duplicadas} ` +
        `rejeitadas=${resumo.rejeitadas} ignoradas=${resumo.ignoradas} rede=${resumo.interrompidoPorRede}.`,
    );
    return resumo;
  }

  private async enviarCiencia(p: {
    chave: string;
    alvo: string;
    tpAmb: 1 | 2;
    url: string;
    agente: https.Agent;
    certPem: string;
    keyPem: string;
    soapVersao: VersaoSoapEvento;
    indice: number;
  }): Promise<
    | { tipo: "ok"; duplicada: boolean }
    | { tipo: "rejeitada"; cStat: number | null; motivo: string }
    | { tipo: "interrompido"; rede: boolean }
  > {
    let envelope: string;
    try {
      const idLote = `${Date.now()}${String(p.indice).padStart(2, "0")}`.slice(-15);
      const evento = montarEventoCiencia({
        chave: p.chave,
        cnpj: p.alvo,
        tpAmb: p.tpAmb,
        dhEvento: formatarDhEvento(new Date(Date.now())),
        idLote,
      });
      envelope = montarEnvelopeEvento(assinarEvento(evento, p.certPem, p.keyPem), p.soapVersao);
    } catch {
      this.logger.warn("Ciencia NF-e: nao foi possivel montar/assinar o evento; ciclo interrompido.");
      return { tipo: "interrompido", rede: false };
    }

    let resposta: { status: number; data: unknown };
    try {
      resposta = await axios.post(p.url, envelope, {
        httpsAgent: p.agente,
        headers: cabecalhosEvento(p.soapVersao),
        timeout: TIMEOUT_MS,
        responseType: "text",
        maxContentLength: MAX_RESPOSTA_BYTES,
        validateStatus: () => true,
      });
    } catch (err) {
      this.logger.warn(`Ciencia NF-e: falha de comunicacao com a SEFAZ (codigo ${codigoSeguro(err, /^[A-Z0-9_]{1,40}$/)}).`);
      return { tipo: "interrompido", rede: true };
    }

    if (resposta.status !== 200) {
      this.logger.warn(`Ciencia NF-e: a SEFAZ respondeu HTTP ${resposta.status}.`);
      return { tipo: "interrompido", rede: true };
    }
    const ret = interpretarRetEnvEvento(typeof resposta.data === "string" ? resposta.data : "");
    if (!ret) {
      this.logger.warn("Ciencia NF-e: resposta da SEFAZ sem retEnvEvento.");
      return { tipo: "interrompido", rede: true };
    }

    if (ret.cStatLote !== CSTAT_LOTE_PROCESSADO) {
      return { tipo: "rejeitada", cStat: ret.cStatLote, motivo: textoSeguro(ret.xMotivoLote) };
    }
    const ev = ret.eventos.find((e) => e.chave === p.chave) ?? ret.eventos[0];
    if (!ev) return { tipo: "rejeitada", cStat: ret.cStatLote, motivo: "lote sem retEvento" };
    if (registradoOuDuplicado(ev.cStat)) return { tipo: "ok", duplicada: eDuplicidade(ev.cStat) };
    return { tipo: "rejeitada", cStat: ev.cStat, motivo: textoSeguro(ev.xMotivo) };
  }
}
