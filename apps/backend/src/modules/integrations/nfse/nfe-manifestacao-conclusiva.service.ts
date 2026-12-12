/**
 * Quick 261212-cmy: Manifestacao conclusiva do destinatario da NF-e de entrada, acionada pelo operador:
 * Confirmacao da Operacao (210200), Desconhecimento da Operacao (210220) e Operacao nao Realizada (210240).
 *
 * AVISO: o evento aceito pela SEFAZ fica registrado em nome da empresa e NAO pode ser desfeito. Por isso
 * usa a MESMA flag da distribuicao (NFE_DISTRIBUICAO_ATIVA, so o texto exato "true" liga), o mesmo
 * certificado A1 e o mesmo ambiente (NFE_DISTRIBUICAO_AMBIENTE, padrao homologacao). Notas de um ambiente
 * nunca recebem evento no outro (origem sefaz x sefaz-hom).
 *
 * Um envio por vez por nota: a reserva e um updateMany condicional para "enviando" (retomavel depois de
 * 5 minutos); contagem 0 significa que outro envio ja a tem (409). Erros e logs nunca carregam o objeto de
 * erro, chave privada, PEM, XML, chave de acesso, CNPJ nem a justificativa: so o codigo do evento, o
 * ambiente, o resultado e err.code. A ciencia automatica (210210) e outro servico e nao e tocada aqui.
 */
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import axios from "axios";
import https from "node:https";

import { PrismaService } from "../../database/prisma.service";
import { AmbienteNfe, lerAmbienteNfe, montarOpcoesTls, origemNfe, tpAmbNfe } from "./nfe-distribuicao.util";
import {
  EVENTOS_CONCLUSIVOS,
  MANIFESTACAO_ENVIANDO_VENCE_MS,
  TipoManifestacao,
  avaliarElegibilidade,
  eTipoManifestacao,
  extrairProtocoloEvento,
  montarEventoManifestacao,
  textoErroSefaz,
  validarJustificativa,
} from "./nfe-manifestacao-conclusiva.util";
import {
  CSTAT_LOTE_PROCESSADO,
  VersaoSoapEvento,
  assinarEvento,
  cabecalhosEvento,
  eDuplicidade,
  formatarDhEvento,
  interpretarRetEnvEvento,
  montarEnvelopeEvento,
  registradoOuDuplicado,
  urlRecepcaoEvento,
} from "./nfe-manifestacao.util";
import { carregarCertNfseNacional, lerPemOpcional } from "./nfse-nacional-cert.util";

const TIMEOUT_MS = 30_000;
const MAX_RESPOSTA_BYTES = 20 * 1024 * 1024;

const MOTIVO_DESLIGADA = "A manifestação do destinatário está desligada nesta loja.";
const MOTIVO_SEM_CERTIFICADO = "Esta loja não tem o certificado digital A1 configurado.";
const TEXTO_COMUNICACAO = "Falha de comunicação com a SEFAZ. Confira antes de tentar de novo.";
const TEXTO_JA_ENVIADA = "Já existe um envio em andamento ou a resposta já foi registrada para esta nota.";
const TEXTO_GRAVACAO =
  "O evento foi aceito pela SEFAZ, mas não foi possível gravar o resultado. Aguarde alguns minutos e tente de novo: a SEFAZ acusará duplicidade e a tela será atualizada.";

export interface DisponibilidadeManifestacao {
  disponivel: boolean;
  motivo: string;
  ambiente: AmbienteNfe;
  origemAmbiente: "sefaz" | "sefaz-hom";
  /** CNPJ da empresa, so digitos; vazio quando indisponivel. Uso interno: nunca vai para a resposta HTTP. */
  cnpj: string;
}

export interface ResultadoManifestacao {
  ok: true;
  tipo: TipoManifestacao;
  duplicada: boolean;
}

function codigoSeguro(err: unknown, padrao: RegExp): string {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === "string" && padrao.test(code) ? code : "desconhecido";
}

@Injectable()
export class NfeManifestacaoConclusivaService {
  private readonly logger = new Logger(NfeManifestacaoConclusivaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /** Sincrona, nunca lanca e nunca registra o certificado. */
  disponibilidade(): DisponibilidadeManifestacao {
    return this.avaliarLoja().disponibilidade;
  }

  private avaliarLoja(): {
    disponibilidade: DisponibilidadeManifestacao;
    cert: { certPem: string; keyPem: string } | null;
  } {
    const ambiente = lerAmbienteNfe(this.config.get<string>("NFE_DISTRIBUICAO_AMBIENTE"));
    const base = { ambiente, origemAmbiente: origemNfe(ambiente), cnpj: "" };

    if (this.config.get<string>("NFE_DISTRIBUICAO_ATIVA") !== "true") {
      return { disponibilidade: { ...base, disponivel: false, motivo: MOTIVO_DESLIGADA }, cert: null };
    }
    try {
      const cert = carregarCertNfseNacional(this.config);
      const cnpj = String(cert.cnpjPrestador ?? "").replace(/\D/g, "");
      if (!cert.certPem || !cert.keyPem || cnpj.length !== 14) throw new Error("cert");
      return {
        disponibilidade: { ...base, disponivel: true, motivo: "", cnpj },
        cert: { certPem: cert.certPem, keyPem: cert.keyPem },
      };
    } catch {
      return { disponibilidade: { ...base, disponivel: false, motivo: MOTIVO_SEM_CERTIFICADO }, cert: null };
    }
  }

  async manifestar(id: number, tipo: TipoManifestacao, justificativa?: string): Promise<ResultadoManifestacao> {
    // (1) tipo e justificativa, antes de qualquer acesso a banco ou rede
    if (!eTipoManifestacao(tipo)) {
      throw new BadRequestException("Tipo de manifestação inválido.");
    }
    const evento = EVENTOS_CONCLUSIVOS[tipo];
    let justificativaNormalizada: string | undefined;
    if (evento.exigeJustificativa) {
      const v = validarJustificativa(justificativa);
      if (!v.ok) throw new BadRequestException(v.mensagem);
      justificativaNormalizada = v.texto;
    } else if (justificativa !== undefined && justificativa !== null) {
      throw new BadRequestException("Esta resposta não aceita justificativa.");
    }

    // (2) loja disponivel?
    const { disponibilidade, cert } = this.avaliarLoja();
    if (!disponibilidade.disponivel || !cert) throw new ServiceUnavailableException(disponibilidade.motivo);
    const { ambiente, origemAmbiente, cnpj } = disponibilidade;

    // (3) nota
    const nota = await this.prisma.notaEntrada.findFirst({
      where: { id },
      select: { id: true, tipo: true, origem: true, chaveAcesso: true, canceladaEm: true, manifestacaoStatus: true, atualizadoEm: true },
    });
    if (!nota) throw new NotFoundException(`Nota de entrada ${id} não encontrada.`);

    // (4) elegibilidade
    const agora = new Date(Date.now());
    const elegibilidade = avaliarElegibilidade(
      {
        tipo: nota.tipo,
        origem: nota.origem,
        chaveAcesso: nota.chaveAcesso,
        cancelada: nota.canceladaEm != null,
        manifestacaoStatus: nota.manifestacaoStatus,
        atualizadoEm: nota.atualizadoEm,
      },
      { disponivel: true, motivoIndisponivel: "", origemAmbiente, cnpjProprio: cnpj, agora },
    );
    if (!elegibilidade.permitida) {
      if (elegibilidade.codigo === "registrada" || elegibilidade.codigo === "enviando") {
        throw new ConflictException(elegibilidade.motivo);
      }
      throw new UnprocessableEntityException(elegibilidade.motivo);
    }
    const chave = nota.chaveAcesso;

    // (5) reserva atomica (D-10)
    const reserva = await this.prisma.notaEntrada.updateMany({
      where: {
        id,
        tipo: "nfe",
        origem: origemAmbiente,
        canceladaEm: null,
        OR: [
          { manifestacaoStatus: null },
          { manifestacaoStatus: "erro" },
          { manifestacaoStatus: "enviando", atualizadoEm: { lt: new Date(agora.getTime() - MANIFESTACAO_ENVIANDO_VENCE_MS) } },
        ],
      },
      data: { manifestacaoStatus: "enviando", manifestacaoTipo: tipo, manifestacaoJustificativa: null, manifestacaoUltimoErro: null },
    });
    if (reserva.count !== 1) throw new ConflictException(TEXTO_JA_ENVIADA);

    // (6) monta, assina e envelopa; (7) agente TLS
    const url = urlRecepcaoEvento(ambiente);
    const soapVersao: VersaoSoapEvento = this.config.get<string>("NFE_DISTRIBUICAO_SOAP_VERSAO") === "1.1" ? "1.1" : "1.2";
    let envelope: string;
    let agente: https.Agent;
    try {
      const idLote = `${Date.now()}00`.slice(-15);
      const xml = montarEventoManifestacao({
        tipo,
        chave,
        cnpj,
        tpAmb: tpAmbNfe(ambiente),
        dhEvento: formatarDhEvento(new Date(Date.now())),
        idLote,
        justificativa: justificativaNormalizada,
      });
      envelope = montarEnvelopeEvento(assinarEvento(xml, cert.certPem, cert.keyPem), soapVersao);
      const caPem = lerPemOpcional(this.config, "NFE_DISTRIBUICAO_CA_PEM", "NFE_DISTRIBUICAO_CA_PATH");
      agente = new https.Agent(montarOpcoesTls({ certPem: cert.certPem, keyPem: cert.keyPem, caPem }));
    } catch {
      await this.liberar(id, "Não foi possível montar ou assinar o evento.");
      this.registrar(evento.tpEvento, ambiente, "erro");
      throw new InternalServerErrorException("Não foi possível montar o evento de manifestação. Nada foi enviado à SEFAZ.");
    }

    // (8) envio
    let resposta: { status: number; data: unknown };
    try {
      resposta = await axios.post(url, envelope, {
        httpsAgent: agente,
        headers: cabecalhosEvento(soapVersao),
        timeout: TIMEOUT_MS,
        responseType: "text",
        maxContentLength: MAX_RESPOSTA_BYTES,
        validateStatus: () => true,
      });
    } catch (err) {
      this.logger.warn(`Manifestacao NF-e: falha de comunicacao com a SEFAZ (codigo ${codigoSeguro(err, /^[A-Z0-9_]{1,40}$/)}).`);
      return this.falhaDeComunicacao(id, evento.tpEvento, ambiente);
    }
    if (resposta.status !== 200) {
      this.logger.warn(`Manifestacao NF-e: a SEFAZ respondeu HTTP ${resposta.status}.`);
      return this.falhaDeComunicacao(id, evento.tpEvento, ambiente);
    }
    const corpo = typeof resposta.data === "string" ? resposta.data : "";
    const ret = interpretarRetEnvEvento(corpo);
    if (!ret) {
      this.logger.warn("Manifestacao NF-e: resposta da SEFAZ sem retEnvEvento.");
      return this.falhaDeComunicacao(id, evento.tpEvento, ambiente);
    }

    // (9) rejeicao
    let rejeicao: string | null = null;
    let cStatEvento: number | null = null;
    if (ret.cStatLote !== CSTAT_LOTE_PROCESSADO) {
      rejeicao = textoErroSefaz(ret.cStatLote, ret.xMotivoLote);
    } else {
      const ev = ret.eventos.find((e) => e.chave === chave) ?? ret.eventos[0];
      if (!ev) {
        rejeicao = textoErroSefaz(ret.cStatLote, "lote sem retEvento");
      } else if (!registradoOuDuplicado(ev.cStat)) {
        rejeicao = textoErroSefaz(ev.cStat, ev.xMotivo);
      } else {
        cStatEvento = ev.cStat;
      }
    }
    if (rejeicao !== null) {
      await this.liberar(id, rejeicao);
      this.registrar(evento.tpEvento, ambiente, "rejeitada");
      throw new UnprocessableEntityException(`A SEFAZ rejeitou o evento: ${rejeicao}`);
    }

    // (10) aceita: grava o resultado
    const duplicada = eDuplicidade(cStatEvento);
    try {
      await this.prisma.notaEntrada.updateMany({
        where: { id },
        data: {
          manifestacaoStatus: "registrada",
          manifestacaoTipo: tipo,
          manifestacaoEm: new Date(Date.now()),
          manifestacaoJustificativa: justificativaNormalizada ?? null,
          manifestacaoProtocolo: extrairProtocoloEvento(corpo, chave),
          manifestacaoUltimoErro: null,
        },
      });
    } catch (err) {
      this.logger.warn(`Manifestacao NF-e: falha ao gravar o resultado (codigo ${codigoSeguro(err, /^P\d{4}$/)}).`);
      this.registrar(evento.tpEvento, ambiente, "erro");
      throw new InternalServerErrorException(TEXTO_GRAVACAO);
    }
    this.registrar(evento.tpEvento, ambiente, duplicada ? "duplicada" : "registrada");
    return { ok: true, tipo, duplicada };
  }

  private async falhaDeComunicacao(id: number, tpEvento: string, ambiente: AmbienteNfe): Promise<never> {
    await this.liberar(id, TEXTO_COMUNICACAO);
    this.registrar(tpEvento, ambiente, "rede");
    throw new BadGatewayException(TEXTO_COMUNICACAO);
  }

  /** Solta a reserva para "erro" sem sobrescrever nenhum outro estado. Nunca lanca. */
  private async liberar(id: number, textoErro: string): Promise<void> {
    try {
      await this.prisma.notaEntrada.updateMany({
        where: { id, manifestacaoStatus: "enviando" },
        data: { manifestacaoStatus: "erro", manifestacaoUltimoErro: textoErro.slice(0, 200) },
      });
    } catch (err) {
      this.logger.warn(`Manifestacao NF-e: falha ao liberar a reserva (codigo ${codigoSeguro(err, /^P\d{4}$/)}).`);
    }
  }

  private registrar(tpEvento: string, ambiente: AmbienteNfe, resultado: "registrada" | "duplicada" | "rejeitada" | "rede" | "erro"): void {
    this.logger.log(`Manifestacao NF-e (${ambiente}): tipo=${tpEvento} resultado=${resultado}.`);
  }
}
