/**
 * Fase 60 (plano 60-09): consulta de NF-e de compra pela Distribuicao DF-e da SEFAZ (Ambiente Nacional).
 *
 * Tudo atras da flag NFE_DISTRIBUICAO_ATIVA (so o texto exato "true" liga). O ambiente vem de
 * NFE_DISTRIBUICAO_AMBIENTE: padrao homologacao; so o texto exato "producao" fala com a SEFAZ de
 * producao (gate de homologacao antes de producao, T-60-41). Cada ambiente tem cursor/espera proprios
 * em DfeSincronizacao (sefaz-nfe / sefaz-nfe-hom) e grava as notas com origem propria (sefaz / sefaz-hom).
 *
 * Regras: ordem ascendente de NSU; o cursor so avanca depois do lote gravado; espera persistida de 1 h
 * apos cStat 137, apos ultNSU igual a maxNSU e apos cStat 656 (lida antes de qualquer POST, logo
 * compartilhada por job e botao). O ultNSU de um 656 e so registrado, nunca move o cursor. Janela de 90
 * dias da SEFAZ aceita (decisao 3a). Erros e logs nunca carregam o objeto de erro do axios, chave, PEM,
 * XML, chave de acesso ou nome: so contagens e err.code.
 */
import { Injectable, Logger, Optional } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import axios from "axios";
import https from "node:https";

import { PrismaService } from "../../database/prisma.service";
import {
  AmbienteNfe,
  DocumentoNfe,
  LIMITE_DOCZIP_BYTES,
  VersaoSoap,
  cabecalhosSoap,
  classificarDocumentoNfe,
  descompactarDocZip,
  fonteNfe,
  lerAmbienteNfe,
  montarEnvelopeDistNsu,
  montarOpcoesTls,
  origemNfe,
  parsearRetDistDFeInt,
  tpAmbNfe,
  urlDistribuicao,
} from "./nfe-distribuicao.util";
import { NfeItensService } from "./nfe-itens.service";
import { carregarCertNfseNacional, lerPemOpcional } from "./nfse-nacional-cert.util";

export const FONTE_SEFAZ_NFE = "sefaz-nfe";
export const FONTE_SEFAZ_NFE_HOM = "sefaz-nfe-hom";
export const MAX_LOTES_NFE = 40;

const ESPERA_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 30_000;
const MAX_RESPOSTA_BYTES = 20 * 1024 * 1024;
const MAX_ERRO = 300;

/** Codigos de erro de verificacao do certificado do servidor (Node/OpenSSL). */
const CODIGOS_TLS = new Set([
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "CERT_HAS_EXPIRED",
  "CERT_NOT_YET_VALID",
  "CERT_UNTRUSTED",
  "ERR_TLS_CERT_ALTNAME_INVALID",
]);

export interface ResumoNfe {
  status: "desligada" | "aguarde" | "ok" | "erro";
  ambiente: AmbienteNfe;
  parouPor: "sem_mais" | "137" | "656" | "erro" | "limite_lotes" | null;
  lotes: number;
  documentos: number;
  entradasCriadas: number;
  entradasCompletadas: number;
  resumosPendentesCiencia: number;
  eventosCancelamento: number;
  ignorados: number;
  invalidos: number;
  ultimoNsu: string;
  esperaAte: string | null;
  /** ultNSU informado numa rejeicao 656 (apenas registrado; nao move o cursor). */
  ultNsuInformado?: string;
}

class ErroConsulta extends Error {}

function mensagemSegura(texto: string): string {
  return texto.split("-----BEGIN")[0].slice(0, MAX_ERRO);
}

function erroDeRede(err: unknown): string {
  const code = (err as { code?: unknown } | null)?.code;
  const seguro = typeof code === "string" && /^[A-Z0-9_]{1,40}$/.test(code) ? code : null;
  if (seguro && CODIGOS_TLS.has(seguro)) {
    return "Falha TLS ao consultar a SEFAZ (configure NFE_DISTRIBUICAO_CA_PEM com a cadeia ICP-Brasil).";
  }
  return `Falha de comunicacao com a SEFAZ (codigo ${seguro ?? "desconhecido"})`;
}

function erroDeGravacao(err: unknown): string {
  const code = (err as { code?: unknown } | null)?.code;
  const seguro = typeof code === "string" && /^P\d{4}$/.test(code) ? ` (${code})` : "";
  return `Falha ao gravar os documentos da SEFAZ${seguro}`;
}

@Injectable()
export class NfeDistribuicaoService {
  private readonly logger = new Logger(NfeDistribuicaoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Optional() private readonly itens?: NfeItensService,
  ) {}

  async consultar(): Promise<ResumoNfe> {
    const ambiente = lerAmbienteNfe(this.config.get<string>("NFE_DISTRIBUICAO_AMBIENTE"));
    const resumo: ResumoNfe = {
      status: "ok",
      ambiente,
      parouPor: null,
      lotes: 0,
      documentos: 0,
      entradasCriadas: 0,
      entradasCompletadas: 0,
      resumosPendentesCiencia: 0,
      eventosCancelamento: 0,
      ignorados: 0,
      invalidos: 0,
      ultimoNsu: "0",
      esperaAte: null,
    };

    if (this.config.get<string>("NFE_DISTRIBUICAO_ATIVA") !== "true") {
      return { ...resumo, status: "desligada" };
    }

    const fonte = fonteNfe(ambiente);
    const origem = origemNfe(ambiente);
    const linha = await this.prisma.dfeSincronizacao.findUnique({ where: { fonte } });
    let cursor = BigInt(linha?.ultimoNsu ?? 0);
    resumo.ultimoNsu = cursor.toString();

    const espera = linha?.esperaAte ?? null;
    if (espera && espera.getTime() > Date.now()) {
      return { ...resumo, status: "aguarde", esperaAte: espera.toISOString() };
    }

    let esperaAte: Date | null = null;
    let ultimoErro: string | null = null;

    try {
      const cert = this.carregarCertificado();
      const alvo = cert.cnpj;
      const caPem = lerPemOpcional(this.config, "NFE_DISTRIBUICAO_CA_PEM", "NFE_DISTRIBUICAO_CA_PATH");
      const agente = new https.Agent(montarOpcoesTls({ certPem: cert.certPem, keyPem: cert.keyPem, caPem }));
      const cUfAutor = this.cUfAutor();
      const soapVersao: VersaoSoap = this.config.get<string>("NFE_DISTRIBUICAO_SOAP_VERSAO") === "1.1" ? "1.1" : "1.2";
      const url = urlDistribuicao(ambiente);

      for (let i = 0; i < MAX_LOTES_NFE && resumo.parouPor === null; i++) {
        const ret = await this.postar(url, agente, soapVersao, {
          cnpj: alvo,
          ultNsu: cursor,
          tpAmb: tpAmbNfe(ambiente),
          cUfAutor,
        });
        resumo.lotes += 1;

        if (ret.cStat === 137) {
          resumo.parouPor = "137";
          esperaAte = new Date(Date.now() + ESPERA_MS);
        } else if (ret.cStat === 656) {
          resumo.parouPor = "656";
          if (ret.ultNsu) resumo.ultNsuInformado = ret.ultNsu;
          esperaAte = new Date(Date.now() + ESPERA_MS);
        } else if (ret.cStat === 138) {
          resumo.documentos += ret.documentos.length;
          for (const doc of ret.documentos) {
            await this.gravarDocumento(doc, alvo, origem, resumo);
          }
          // so avanca depois de todos os documentos do lote gravados
          const anterior = cursor;
          const novo = ret.ultNsu ? BigInt(ret.ultNsu) : cursor;
          if (novo > cursor) {
            cursor = novo;
            resumo.ultimoNsu = cursor.toString();
            await this.persistirCursor(fonte, cursor);
          }
          const max = ret.maxNsu ? BigInt(ret.maxNsu) : cursor;
          // fim da fila (ultNSU = maxNSU) ou lote sem progresso (evita laco): espera de 1 h
          if (cursor >= max || cursor === anterior) {
            resumo.parouPor = "sem_mais";
            esperaAte = new Date(Date.now() + ESPERA_MS);
          }
        } else {
          throw new ErroConsulta(mensagemSegura(`cStat ${ret.cStat} ${ret.xMotivo ?? ""}`.trim()));
        }
      }
      if (resumo.parouPor === null) resumo.parouPor = "limite_lotes";
    } catch (err) {
      resumo.status = "erro";
      resumo.parouPor = "erro";
      esperaAte = null;
      ultimoErro = err instanceof ErroConsulta ? err.message : erroDeGravacao(err);
    }

    resumo.esperaAte = esperaAte ? esperaAte.toISOString() : null;
    await this.persistirFinal(fonte, cursor, esperaAte, ultimoErro, resumo);
    this.logger.log(
      `Distribuicao NF-e (${ambiente}): status=${resumo.status} parou=${resumo.parouPor} lotes=${resumo.lotes} ` +
        `documentos=${resumo.documentos} criadas=${resumo.entradasCriadas} completadas=${resumo.entradasCompletadas} ` +
        `canceladas=${resumo.eventosCancelamento} ignorados=${resumo.ignorados} invalidos=${resumo.invalidos}.`,
    );
    return resumo;
  }

  private carregarCertificado(): { certPem: string; keyPem: string; cnpj: string } {
    let cert: { certPem: string; keyPem: string; cnpjPrestador: string };
    try {
      cert = carregarCertNfseNacional(this.config);
    } catch {
      throw new ErroConsulta("Certificado da NFS-e Nacional nao configurado (NFSE_NACIONAL_CERT_PEM / NFSE_NACIONAL_KEY_PEM).");
    }
    const cnpj = String(cert.cnpjPrestador ?? "").replace(/\D/g, "");
    if (cnpj.length !== 14) throw new ErroConsulta("NFSE_NACIONAL_CNPJ_PRESTADOR invalido para a consulta de NF-e.");
    return { certPem: cert.certPem, keyPem: cert.keyPem, cnpj };
  }

  private cUfAutor(): string {
    const municipio = (this.config.get<string>("NFSE_NACIONAL_CODIGO_MUNICIPIO") ?? "").trim();
    return /^\d{7}$/.test(municipio) ? municipio.slice(0, 2) : "35";
  }

  private async postar(
    url: string,
    agente: https.Agent,
    soapVersao: VersaoSoap,
    p: { cnpj: string; ultNsu: bigint; tpAmb: 1 | 2; cUfAutor: string },
  ) {
    const envelope = montarEnvelopeDistNsu({ ...p, soapVersao });
    let resposta: { status: number; data: unknown };
    try {
      resposta = await axios.post(url, envelope, {
        httpsAgent: agente,
        headers: cabecalhosSoap(soapVersao),
        timeout: TIMEOUT_MS,
        responseType: "text",
        maxContentLength: MAX_RESPOSTA_BYTES,
        validateStatus: () => true,
      });
    } catch (err) {
      throw new ErroConsulta(erroDeRede(err));
    }
    if (resposta.status !== 200) throw new ErroConsulta(`SEFAZ respondeu HTTP ${resposta.status}`);
    const ret = parsearRetDistDFeInt(typeof resposta.data === "string" ? resposta.data : "");
    if (ret.cStat === null) throw new ErroConsulta("Resposta da SEFAZ sem retDistDFeInt");
    return ret as typeof ret & { cStat: number };
  }

  private async gravarDocumento(
    doc: { nsu: string; schema: string; base64: string },
    alvo: string,
    origem: string,
    resumo: ResumoNfe,
  ): Promise<void> {
    let xml: string;
    try {
      xml = descompactarDocZip(doc.base64);
    } catch {
      // documento ilegivel (ou acima do limite) nao pode travar o cursor para sempre
      resumo.invalidos += 1;
      return;
    }
    const c: DocumentoNfe = classificarDocumentoNfe(xml, doc.schema, alvo);

    if (c.tipo === "invalido") {
      resumo.invalidos += 1;
      return;
    }
    if (c.tipo === "outro") {
      resumo.ignorados += 1;
      return;
    }
    if (c.tipo === "evento") {
      if (!c.cancelamento) {
        resumo.ignorados += 1;
        return;
      }
      const nota = await this.prisma.notaEntrada.findUnique({ where: { chaveAcesso: c.chave } });
      if (!nota) {
        resumo.ignorados += 1;
        return;
      }
      if (!nota.canceladaEm) {
        await this.prisma.notaEntrada.update({ where: { chaveAcesso: c.chave }, data: { canceladaEm: new Date(Date.now()) } });
        resumo.eventosCancelamento += 1;
      }
      return;
    }
    if (!c.entrada) {
      resumo.ignorados += 1;
      return;
    }

    const existente = await this.prisma.notaEntrada.findUnique({ where: { chaveAcesso: c.chave } });
    const nsu = /^\d+$/.test(doc.nsu) ? BigInt(doc.nsu) : null;

    if (c.tipo === "resumo") {
      if (existente) return;
      const autorizada = c.situacao === 1;
      await this.prisma.notaEntrada.create({
        data: {
          tipo: "nfe",
          origem,
          chaveAcesso: c.chave,
          numero: c.numero,
          serie: c.serie,
          emitenteDocumento: c.emitenteDocumento,
          emitenteNome: c.emitenteNome,
          valorTotal: c.valorTotal,
          dataEmissao: c.dataEmissao,
          xml: null,
          xmlCompleto: false,
          nsu,
          canceladaEm: c.situacao === 3 ? new Date(Date.now()) : null,
          cienciaStatus: autorizada ? "pendente" : "sem_necessidade",
        },
      });
      resumo.entradasCriadas += 1;
      if (autorizada) resumo.resumosPendentesCiencia += 1;
      return;
    }

    // completa (procNFe)
    if (Buffer.byteLength(xml, "utf8") > LIMITE_DOCZIP_BYTES) {
      resumo.invalidos += 1;
      return;
    }
    if (!existente) {
      await this.prisma.notaEntrada.create({
        data: {
          tipo: "nfe",
          origem,
          chaveAcesso: c.chave,
          numero: c.numero,
          serie: c.serie,
          emitenteDocumento: c.emitenteDocumento,
          emitenteNome: c.emitenteNome,
          valorTotal: c.valorTotal,
          dataEmissao: c.dataEmissao,
          xml,
          xmlCompleto: true,
          nsu,
          cienciaStatus: "sem_necessidade",
        },
      });
      resumo.entradasCriadas += 1;
      await this.sincronizarItensSemFalhar(c.chave, origem);
      return;
    }
    if (!existente.xmlCompleto) {
      await this.prisma.notaEntrada.update({
        where: { chaveAcesso: c.chave },
        data: {
          xml,
          xmlCompleto: true,
          cienciaStatus: existente.cienciaStatus === "pendente" ? "sem_necessidade" : existente.cienciaStatus,
        },
      });
      resumo.entradasCompletadas += 1;
      await this.sincronizarItensSemFalhar(c.chave, origem);
    }
  }

  /**
   * Fase 61 (D-08): depois de gravar uma nota completa de producao, grava seus itens. Colaborador opcional e
   * isolado: nunca altera o resumo nem propaga erro para a distribuicao (log so com o nome do erro).
   */
  private async sincronizarItensSemFalhar(chave: string, origem: string): Promise<void> {
    if (origem !== "sefaz" || !this.itens) return;
    try {
      await this.itens.sincronizarPorChave(chave);
    } catch (err) {
      const nome = (err as { name?: unknown } | null)?.name;
      this.logger.warn(`Distribuicao NF-e: itens da nota nao gravados (${typeof nome === "string" ? nome.slice(0, 60) : "Error"}).`);
    }
  }

  private async persistirCursor(fonte: string, cursor: bigint): Promise<void> {
    const agora = new Date(Date.now());
    await this.prisma.dfeSincronizacao.upsert({
      where: { fonte },
      create: { fonte, ultimoNsu: cursor, ultimaExecucaoEm: agora },
      update: { ultimoNsu: cursor, ultimaExecucaoEm: agora },
    });
  }

  private async persistirFinal(
    fonte: string,
    cursor: bigint,
    esperaAte: Date | null,
    ultimoErro: string | null,
    resumo: ResumoNfe,
  ): Promise<void> {
    const dados = {
      ultimoNsu: cursor,
      esperaAte,
      ultimaExecucaoEm: new Date(Date.now()),
      ultimoErro,
      ultimoResumo: { ...resumo },
    };
    try {
      await this.prisma.dfeSincronizacao.upsert({
        where: { fonte },
        create: { fonte, ...dados },
        update: dados,
      });
    } catch {
      this.logger.warn("Distribuicao NF-e: nao foi possivel gravar o estado da consulta.");
    }
  }
}
