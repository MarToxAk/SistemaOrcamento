/**
 * Fase 60 (plano 60-05): orquestrador unico da busca de notas na Receita.
 *
 * O botao (POST /cobranca/notas/buscar-receita) e o job diario passam por `executar()`: importacao do
 * ADN e, depois, vinculo automatico/sugestoes. Duas protecoes de execucao unica (T-60-17): um campo
 * booleano no processo (job e botao concorrentes na mesma replica) e `comTravaAdvisory` (replicas).
 * Falha numa etapa nunca derruba a outra nem escapa da funcao. Logs so com contagens e err.message
 * truncado (nunca nome, chave, documento, XML ou PEM).
 */
import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { PrismaService } from "../../database/prisma.service";
import { comTravaAdvisory } from "../../pesquisa/pesquisa-trava";
import { NfeDistribuicaoService, ResumoNfe } from "./nfe-distribuicao.service";
import { AmbienteNfe, fonteNfe, lerAmbienteNfe, origemNfe } from "./nfe-distribuicao.util";
import { NfeManifestacaoService, ResumoCiencias } from "./nfe-manifestacao.service";
import { FONTE_ADN, NfseAdnImportacaoService, ResumoImportacaoAdn } from "./nfse-adn-importacao.service";
import { NfseVinculoService, ResumoVinculo } from "./nfse-vinculo.service";

/** Faixa 6001xx reservada para a Fase 60; distinta de 520001 (resgate), 520101 (retry) e 520102 (retencao). */
export const CHAVE_TRAVA_DFE_RECEITA = 600101;
export const FONTE_VINCULO = "vinculo";

const LIMITE_VINCULO = 200;
const MAX_ERRO = 300;

export type OrigemBuscaReceita = "manual" | "job";

/** Resumo da consulta de NF-e mais a ciencia da operacao (plano 60-10); ciencias e nulo se a ciencia falhou. */
export type ResumoNfeComCiencias = ResumoNfe & { ciencias: ResumoCiencias | null };

export interface ResultadoBuscaReceita {
  adn: ResumoImportacaoAdn | null;
  vinculo: ResumoVinculo | null;
  /** Preenchido so com NFE_DISTRIBUICAO_ATIVA === "true" (plano 60-09); nulo quando desligada ou em erro. */
  nfe: ResumoNfeComCiencias | null;
  erros: Array<"adn" | "nfe" | "ciencia" | "vinculo">;
}

export type ExecucaoReceita =
  | { executou: true; resultado: ResultadoBuscaReceita }
  | { executou: false; motivo: "em_andamento" };

export interface EstadoFonteReceita {
  ultimaExecucaoEm: string | null;
  ultimoErro: string | null;
  resumo: unknown;
}

/** Estado da consulta de NF-e no ambiente atual (consumido pela UI do plano 60-06). */
export interface StatusNfe extends EstadoFonteReceita {
  ambiente: AmbienteNfe;
  esperaAte: string | null;
  /** Notas de homologacao com ciencia enviada: evidencia do gate antes de producao (plano 60-10). */
  cienciasHomologacao: number;
}

export interface StatusBuscaReceita {
  emAndamento: boolean;
  jobAtivo: boolean;
  adn: (EstadoFonteReceita & { ultimoNsu: string }) | null;
  vinculo: EstadoFonteReceita | null;
  nfe: StatusNfe | null;
  sugestoesPendentes: number;
}

type LinhaSincronizacao = {
  ultimoNsu?: bigint | number | null;
  esperaAte?: Date | null;
  ultimaExecucaoEm?: Date | null;
  ultimoErro?: string | null;
  ultimoResumo?: unknown;
};

function mensagem(err: unknown): string {
  const texto = err instanceof Error ? err.message : String(err);
  // Defesa em profundidade: nunca deixar material de chave passar para log/banco.
  return texto.replace(/-----BEGIN[\s\S]*/g, "[removido]").slice(0, MAX_ERRO);
}

@Injectable()
export class DfeReceitaService {
  private readonly logger = new Logger(DfeReceitaService.name);
  private emAndamento = false;

  constructor(
    private readonly adn: NfseAdnImportacaoService,
    private readonly vinculo: NfseVinculoService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly nfe: NfeDistribuicaoService,
    private readonly ciencia: NfeManifestacaoService,
  ) {}

  async executar(origem: OrigemBuscaReceita): Promise<ExecucaoReceita> {
    if (this.emAndamento) return { executou: false, motivo: "em_andamento" };
    this.emAndamento = true;
    try {
      const trava = await comTravaAdvisory(this.prisma, CHAVE_TRAVA_DFE_RECEITA, () => this.rodar(origem));
      if (!trava.executou) return { executou: false, motivo: "em_andamento" };
      return { executou: true, resultado: trava.resultado };
    } finally {
      this.emAndamento = false;
    }
  }

  private async rodar(origem: OrigemBuscaReceita): Promise<ResultadoBuscaReceita> {
    const resultado: ResultadoBuscaReceita = { adn: null, vinculo: null, nfe: null, erros: [] };

    try {
      resultado.adn = await this.adn.importar();
    } catch (err) {
      resultado.erros.push("adn");
      this.logger.warn(`Busca na Receita (${origem}): importacao do ADN falhou: ${mensagem(err)}`);
    }

    // Ciencia da operacao (plano 60-10): mesma flag da consulta de NF-e; roda mesmo com a consulta em
    // "aguarde" ou com falha (podem existir resumos pendentes de execucoes anteriores).
    let ciencias: ResumoCiencias | null = null;
    if (this.config.get<string>("NFE_DISTRIBUICAO_ATIVA") === "true") {
      let nfe: ResumoNfe | null = null;
      try {
        nfe = await this.nfe.consultar();
      } catch (err) {
        resultado.erros.push("nfe");
        this.logger.warn(`Busca na Receita (${origem}): consulta de NF-e falhou: ${mensagem(err)}`);
      }

      try {
        ciencias = await this.ciencia.registrarCienciasPendentes();
      } catch (err) {
        resultado.erros.push("ciencia");
        this.logger.warn(`Busca na Receita (${origem}): ciencia de NF-e falhou: ${mensagem(err)}`);
      }
      if (nfe) resultado.nfe = { ...nfe, ciencias };
    }

    try {
      resultado.vinculo = await this.vinculo.processarPendentes({ limite: LIMITE_VINCULO });
      await this.gravarVinculo(resultado.vinculo, null);
    } catch (err) {
      resultado.erros.push("vinculo");
      const msg = mensagem(err);
      this.logger.warn(`Busca na Receita (${origem}): vinculo falhou: ${msg}`);
      await this.gravarVinculo(null, msg);
    }

    this.logger.log(
      `Busca na Receita (${origem}): adn=${resultado.adn ? "ok" : "falhou"} nfe=${resultado.nfe ? resultado.nfe.status : "nao"} ` +
        `ciencias=${ciencias ? `${ciencias.status}:${ciencias.enviadas + ciencias.duplicadas}/${ciencias.rejeitadas}` : "nao"} vinculo=${resultado.vinculo ? "ok" : "falhou"} ` +
        `erros=${resultado.erros.length}.`,
    );
    return resultado;
  }

  private async gravarVinculo(resumo: ResumoVinculo | null, erro: string | null): Promise<void> {
    const agora = new Date();
    const dados: Record<string, unknown> = { ultimaExecucaoEm: agora, ultimoErro: erro };
    if (resumo) dados.ultimoResumo = { ...resumo };
    try {
      await this.prisma.dfeSincronizacao.upsert({
        where: { fonte: FONTE_VINCULO },
        create: { fonte: FONTE_VINCULO, ultimoNsu: BigInt(0), ...dados } as never,
        update: dados as never,
      });
    } catch (err) {
      // nao mascarar o resultado da busca por falha ao registrar o estado
      this.logger.warn(`Nao foi possivel gravar o estado do vinculo: ${mensagem(err)}`);
    }
  }

  async status(): Promise<StatusBuscaReceita> {
    const [linhaAdn, linhaVinculo, sugestoesPendentes] = await Promise.all([
      this.prisma.dfeSincronizacao.findUnique({ where: { fonte: FONTE_ADN } }),
      this.prisma.dfeSincronizacao.findUnique({ where: { fonte: FONTE_VINCULO } }),
      this.prisma.nfseSugestaoVinculo.count({ where: { status: "pendente" } }),
    ]);

    return {
      emAndamento: this.emAndamento,
      jobAtivo: this.config.get<string>("NFSE_ADN_SYNC_ATIVA") === "true",
      adn: linhaAdn
        ? { ...this.estado(linhaAdn as LinhaSincronizacao), ultimoNsu: String(linhaAdn.ultimoNsu ?? 0) }
        : null,
      vinculo: linhaVinculo ? this.estado(linhaVinculo as LinhaSincronizacao) : null,
      nfe: await this.statusNfe(),
      sugestoesPendentes,
    };
  }

  private async statusNfe(): Promise<StatusNfe | null> {
    if (this.config.get<string>("NFE_DISTRIBUICAO_ATIVA") !== "true") return null;
    const ambiente = lerAmbienteNfe(this.config.get<string>("NFE_DISTRIBUICAO_AMBIENTE"));
    const [linha, cienciasHomologacao] = await Promise.all([
      this.prisma.dfeSincronizacao.findUnique({ where: { fonte: fonteNfe(ambiente) } }),
      this.prisma.notaEntrada.count({ where: { origem: origemNfe("homologacao"), cienciaStatus: "enviada" } }),
    ]);
    const dados = linha as LinhaSincronizacao | null;
    return {
      ambiente,
      ...(dados ? this.estado(dados) : { ultimaExecucaoEm: null, ultimoErro: null, resumo: null }),
      esperaAte: dados?.esperaAte ? dados.esperaAte.toISOString() : null,
      cienciasHomologacao,
    };
  }

  private estado(linha: LinhaSincronizacao): EstadoFonteReceita {
    return {
      ultimaExecucaoEm: linha.ultimaExecucaoEm ? linha.ultimaExecucaoEm.toISOString() : null,
      ultimoErro: linha.ultimoErro ? linha.ultimoErro.slice(0, MAX_ERRO) : null,
      resumo: linha.ultimoResumo ?? null,
    };
  }
}
