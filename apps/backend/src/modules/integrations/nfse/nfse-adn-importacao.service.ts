import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { PrismaService } from "../../database/prisma.service";
import { carregarCertNfseNacional } from "./nfse-nacional-cert.util";
import { extrairEventoNfse, parseNfseXml } from "./nfse-xml-parser.util";

// ---------------------------------------------------------------------------
// Importacao das NFS-e do ADN (Fase 60): le a Distribuicao de DF-e do ambiente
// nacional desde o NSU 0 num cursor PROPRIO (DfeSincronizacao, fonte "adn-nfse"),
// separado do NfseDfeSync id=1 do servico legado, e grava como NfseEmitida
// (origem "adn") as notas em que somos PRESTADOR, inclusive as emitidas fora do
// sistema. O cursor so avanca depois que todos os documentos do lote foram
// gravados. `nfse-node` e ESM puro: import SEMPRE dinamico.
// ---------------------------------------------------------------------------
export const FONTE_ADN = "adn-nfse";
export const TAMANHO_MAXIMO_XML_BYTES = 5 * 1024 * 1024;
const MAX_LOTES = 100;
const JANELA_MATCH_NUMERO_MS = 2 * 24 * 60 * 60 * 1000;
const LIMITE_ERRO = 300;
const LIMITE_EVENTOS_PENDENTES = 1000;

/** Tipos de evento do nfse-node (TipoEventoDistribuicao) que cancelam a NFS-e. */
export const TIPOS_EVENTO_CANCELAMENTO: ReadonlySet<string> = new Set([
  "CANCELAMENTO",
  "CANCELAMENTO_POR_SUBSTITUICAO",
  "CANCELAMENTO_DEFERIDO_ANALISE_FISCAL",
  "CANCELAMENTO_POR_OFICIO",
]);

/** Mensagem de erro segura para persistir: sem PEM e truncada. */
function mensagemSegura(err: unknown): string {
  const bruta = err instanceof Error ? err.message : String(err);
  const semPem = bruta.split("-----BEGIN")[0];
  return semPem.slice(0, LIMITE_ERRO);
}

function ehFimDoAdn(err: unknown): boolean {
  const e = err as { status?: number; erros?: Array<{ codigo?: string }> } | null;
  return e?.status === 404 && e?.erros?.[0]?.codigo === "E2220";
}

/** Forma minima do documento da Distribuicao (nfse-node e ESM puro: sem import estatico de tipos). */
interface DocumentoDistribuicao {
  nsu?: number;
  chaveAcesso?: string;
  tipoDocumento: string;
  tipoEvento?: string;
  xml?: string;
}

export interface ResumoImportacaoAdn {
  lotes: number;
  documentos: number;
  prestadorCriadas: number;
  prestadorAtualizadas: number;
  prestadorJaExistentes: number;
  invalidos: number;
  outrosDocumentos: number;
  /** Eventos de cancelamento gravados em NfseEventoAdn. */
  eventosCancelamento: number;
  /** Eventos que nao sao cancelamento (confirmacao, rejeicao etc.). */
  eventosIgnorados: number;
  /** Eventos de cancelamento sem chave valida de 50 digitos (ou sem NSU). */
  eventosInvalidos: number;
  /** Notas que receberam canceladaEm nesta execucao. */
  canceladasAplicadas: number;
  /** Vinculos NfseEmitidaTitulo removidos ao cancelar. */
  titulosLiberados: number;
  /** Eventos de cancelamento ainda sem nota correspondente ao fim da execucao. */
  eventosPendentes: number;
  ultimoNsu: number;
  parouPor: "E2220" | "SEM_DOCUMENTOS" | "LIMITE_LOTES" | "SEM_PROGRESSO";
}

@Injectable()
export class NfseAdnImportacaoService {
  private readonly logger = new Logger(NfseAdnImportacaoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private async criarCliente() {
    const { criarClienteSefin } = await import("nfse-node/cliente");
    const { certPem, keyPem, ambiente } = carregarCertNfseNacional(this.config);
    return criarClienteSefin({
      ambiente,
      certificado: { chavePrivadaPem: keyPem, certificadoPem: certPem },
      timeoutMs: 30_000,
    });
  }

  async importar(): Promise<ResumoImportacaoAdn> {
    const { cnpjPrestador } = carregarCertNfseNacional(this.config);
    const alvo = cnpjPrestador.replace(/\D/g, "");
    const cliente = await this.criarCliente();

    const cursor = await this.prisma.dfeSincronizacao.findUnique({ where: { fonte: FONTE_ADN } });
    let cursorAtual = cursor ? Number(cursor.ultimoNsu) : 0;

    const resumo: ResumoImportacaoAdn = {
      lotes: 0,
      documentos: 0,
      prestadorCriadas: 0,
      prestadorAtualizadas: 0,
      prestadorJaExistentes: 0,
      invalidos: 0,
      outrosDocumentos: 0,
      eventosCancelamento: 0,
      eventosIgnorados: 0,
      eventosInvalidos: 0,
      canceladasAplicadas: 0,
      titulosLiberados: 0,
      eventosPendentes: 0,
      ultimoNsu: cursorAtual,
      parouPor: "LIMITE_LOTES",
    };

    try {
      while (resumo.lotes < MAX_LOTES) {
        const proximoNsu = cursorAtual > 0 ? cursorAtual + 1 : 0;
        let lote;
        try {
          lote = await cliente.baixarDfe(proximoNsu, { cnpjConsulta: alvo });
        } catch (err) {
          if (ehFimDoAdn(err)) {
            resumo.parouPor = "E2220";
            break;
          }
          throw err;
        }
        resumo.lotes++;

        const docs = lote?.documentos ?? [];
        if (lote?.statusProcessamento === "NENHUM_DOCUMENTO_LOCALIZADO" || docs.length === 0) {
          resumo.parouPor = "SEM_DOCUMENTOS";
          break;
        }

        // Em sequencia (nunca em paralelo): o cursor so anda depois do lote inteiro gravado.
        for (const doc of docs) {
          resumo.documentos++;
          await this.processarDocumento(doc, alvo, resumo);
        }
        // Eventos pendentes (inclusive de execucoes anteriores) casam com notas recem importadas.
        await this.aplicarCancelamentosPendentes(resumo);

        const maiorNsu = docs.reduce((max, d) => Math.max(max, d.nsu ?? 0), 0);
        const novoCursor = lote?.ultimoNsu != null && lote.ultimoNsu > maiorNsu ? lote.ultimoNsu : maiorNsu;
        if (novoCursor <= cursorAtual) {
          resumo.parouPor = "SEM_PROGRESSO";
          break;
        }
        await this.prisma.dfeSincronizacao.upsert({
          where: { fonte: FONTE_ADN },
          create: { fonte: FONTE_ADN, ultimoNsu: BigInt(novoCursor) },
          update: { ultimoNsu: BigInt(novoCursor) },
        });
        cursorAtual = novoCursor;
        resumo.ultimoNsu = novoCursor;
      }
    } catch (err) {
      await this.registrarErro(err);
      throw err;
    }

    await this.aplicarCancelamentosPendentes(resumo);
    resumo.eventosPendentes = await this.prisma.nfseEventoAdn.count({ where: { aplicadoEm: null } });

    await this.prisma.dfeSincronizacao.upsert({
      where: { fonte: FONTE_ADN },
      create: { fonte: FONTE_ADN, ultimaExecucaoEm: new Date(), ultimoErro: null, ultimoResumo: { ...resumo } },
      update: { ultimaExecucaoEm: new Date(), ultimoErro: null, ultimoResumo: { ...resumo } },
    });

    this.logger.log(
      `Importacao ADN: ${resumo.lotes} lote(s), ${resumo.documentos} documento(s), ${resumo.prestadorCriadas} criada(s), ` +
        `${resumo.prestadorAtualizadas} atualizada(s), ${resumo.canceladasAplicadas} cancelada(s), ` +
        `${resumo.eventosPendentes} evento(s) pendente(s), parou por ${resumo.parouPor}`,
    );
    return resumo;
  }

  private async registrarErro(err: unknown): Promise<void> {
    const msg = mensagemSegura(err);
    this.logger.warn(`Importacao ADN falhou: ${msg}`);
    try {
      await this.prisma.dfeSincronizacao.upsert({
        where: { fonte: FONTE_ADN },
        create: { fonte: FONTE_ADN, ultimaExecucaoEm: new Date(), ultimoErro: msg },
        update: { ultimaExecucaoEm: new Date(), ultimoErro: msg },
      });
    } catch {
      // nao mascarar o erro original
    }
  }

  /**
   * Evento do ADN: so cancelamento interessa. Grava a trilha em NfseEventoAdn (idempotente por NSU);
   * a aplicacao na nota e feita por aplicarCancelamentosPendentes.
   */
  private async tratarEvento(doc: DocumentoDistribuicao, resumo: ResumoImportacaoAdn): Promise<void> {
    const extraido = extrairEventoNfse(doc.xml ?? "");
    const ehCancelamento = doc.tipoEvento ? TIPOS_EVENTO_CANCELAMENTO.has(doc.tipoEvento) : extraido.ehCancelamentoXml;
    if (!ehCancelamento) {
      resumo.eventosIgnorados++;
      return;
    }
    const chave = extraido.chaveNfse ?? (doc.chaveAcesso && /^\d{50}$/.test(doc.chaveAcesso) ? doc.chaveAcesso : null);
    if (!chave || doc.nsu == null) {
      resumo.eventosInvalidos++;
      return;
    }
    await this.prisma.nfseEventoAdn.upsert({
      where: { nsu: BigInt(doc.nsu) },
      create: {
        nsu: BigInt(doc.nsu),
        chaveNfse: chave,
        tipoEvento: doc.tipoEvento ?? "CANCELAMENTO",
        dataEvento: extraido.dataEvento,
      },
      update: {},
    });
    resumo.eventosCancelamento++;
  }

  /**
   * Aplica os eventos de cancelamento ainda pendentes: marca canceladaEm (so nas notas ainda nao
   * canceladas), remove os vinculos com titulos (o titulo volta a contar como "Sem nota") e marca o
   * evento como aplicado. Nunca apaga NfseEmitida. Evento sem nota correspondente continua pendente.
   */
  private async aplicarCancelamentosPendentes(resumo: ResumoImportacaoAdn): Promise<void> {
    const pendentes = await this.prisma.nfseEventoAdn.findMany({
      where: { aplicadoEm: null },
      orderBy: { nsu: "asc" },
      take: LIMITE_EVENTOS_PENDENTES,
    });
    for (const evento of pendentes) {
      const notas = await this.prisma.nfseEmitida.findMany({ where: { chaveAcesso: evento.chaveNfse } });
      if (notas.length === 0) continue;

      const quando = evento.dataEvento ?? new Date();
      const idsNotas = notas.map((n) => n.id);
      const ainda = notas.filter((n) => n.canceladaEm == null);
      let liberados = 0;
      await this.prisma.$transaction(async (tx) => {
        for (const nota of ainda) {
          await tx.nfseEmitida.update({ where: { id: nota.id }, data: { canceladaEm: quando } });
        }
        const removidos = await tx.nfseEmitidaTitulo.deleteMany({ where: { nfseEmitidaId: { in: idsNotas } } });
        liberados = removidos.count;
        await tx.nfseEventoAdn.update({ where: { nsu: evento.nsu }, data: { aplicadoEm: new Date() } });
      });
      resumo.canceladasAplicadas += ainda.length;
      resumo.titulosLiberados += liberados;
    }
  }

  private async processarDocumento(doc: DocumentoDistribuicao, alvo: string, resumo: ResumoImportacaoAdn): Promise<void> {
    if (doc.tipoDocumento === "EVENTO") {
      await this.tratarEvento(doc, resumo);
      return;
    }
    if (doc.tipoDocumento !== "NFSE") {
      resumo.outrosDocumentos++;
      return;
    }
    if (!doc.xml || Buffer.byteLength(doc.xml, "utf8") > TAMANHO_MAXIMO_XML_BYTES) {
      resumo.invalidos++;
      return;
    }
    const xml = doc.xml;
    const parsed = parseNfseXml(xml);
    if (parsed.emitenteDocumento !== alvo) {
      // Notas em que somos tomador: tratadas pelo plano 60-07.
      resumo.outrosDocumentos++;
      return;
    }
    if (!parsed.numeroNfse || parsed.valorServico == null) {
      resumo.invalidos++;
      return;
    }

    const chave = parsed.chaveAcesso ?? doc.chaveAcesso ?? null;
    let existente = chave
      ? await this.prisma.nfseEmitida.findFirst({ where: { chaveAcesso: chave } })
      : null;
    if (!existente && parsed.dataEmissao) {
      // Protecao contra colisao com a numeracao antiga (iiBrasil): so casa por numero quando a
      // linha ainda nao tem chave e a data difere no maximo 2 dias.
      const t = parsed.dataEmissao.getTime();
      existente = await this.prisma.nfseEmitida.findFirst({
        where: {
          numeroNfse: parsed.numeroNfse,
          chaveAcesso: null,
          dataEmissao: { gte: new Date(t - JANELA_MATCH_NUMERO_MS), lte: new Date(t + JANELA_MATCH_NUMERO_MS) },
        },
      });
    }

    if (existente) {
      // Completa SO campos nulos; nunca sobrescreve idclienteAthos, valorServico, linkNfse ou origem.
      const data: Record<string, string> = {};
      if (existente.chaveAcesso == null && chave) data.chaveAcesso = chave;
      if (existente.xmlNacional == null) data.xmlNacional = xml;
      if (existente.tomadorDocumento == null && parsed.tomadorDocumento) data.tomadorDocumento = parsed.tomadorDocumento;
      if (existente.tomadorNome == null && parsed.tomadorNome) data.tomadorNome = parsed.tomadorNome;
      if (Object.keys(data).length === 0) {
        resumo.prestadorJaExistentes++;
      } else {
        await this.prisma.nfseEmitida.update({ where: { id: existente.id }, data });
        resumo.prestadorAtualizadas++;
      }
      return;
    }

    await this.prisma.nfseEmitida.create({
      data: {
        origem: "adn",
        idclienteAthos: 0,
        numeroNfse: parsed.numeroNfse,
        chaveAcesso: chave,
        valorServico: parsed.valorServico,
        dataEmissao: parsed.dataEmissao ?? new Date(),
        xmlNacional: xml,
        tomadorDocumento: parsed.tomadorDocumento,
        tomadorNome: parsed.tomadorNome,
      },
    });
    resumo.prestadorCriadas++;
  }
}
