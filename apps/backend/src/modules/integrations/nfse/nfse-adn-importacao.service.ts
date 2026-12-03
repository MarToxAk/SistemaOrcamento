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
/** Cursor proprio das notas em que somos TOMADOR (linha ausente = cursor 0; nunca rebobina o do prestador). */
export const FONTE_ADN_TOMADOR = "adn-nfse-tomador";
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

/**
 * O ADN derruba conexoes de vez em quando (ECONNRESET observado em producao em 2026-12-03). A consulta
 * e um GET sem efeito colateral, entao repetir e seguro. Pausas por consulta e teto por importacao: o
 * teto mantem a espera total abaixo de um minuto mesmo com a rede ruim durante varios lotes.
 */
const PAUSAS_RETENTATIVA_MS = [1_000, 3_000, 6_000, 10_000];
const MAX_RETENTATIVAS_IMPORTACAO = 8;
const CODIGOS_REDE_TRANSITORIOS: ReadonlySet<string> = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "EPIPE",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
]);
const STATUS_TRANSITORIOS: ReadonlySet<number> = new Set([502, 503, 504]);

/** Codigo da falha de rede original: o nfse-node guarda o erro do Node em `causa` (nao em `cause`). */
function codigoDaCausa(err: unknown): string | null {
  const codigo = (err as { causa?: { code?: unknown } } | null)?.causa?.code;
  return typeof codigo === "string" ? codigo : null;
}

/** So queda de conexao e 502/503/504; rejeicao da Receita, certificado e o timeout de 30 s nao se repetem. */
function ehFalhaTransitoria(err: unknown): boolean {
  const status = (err as { status?: number } | null)?.status;
  if (status != null) return STATUS_TRANSITORIOS.has(status);
  const codigo = codigoDaCausa(err);
  return codigo != null && CODIGOS_REDE_TRANSITORIOS.has(codigo);
}

/** Mensagem de erro segura para persistir: sem PEM, truncada e com o codigo da falha de rede, se houver. */
function mensagemSegura(err: unknown): string {
  const bruta = err instanceof Error ? err.message : String(err);
  const semPem = bruta.split("-----BEGIN")[0];
  const codigo = codigoDaCausa(err);
  return (codigo ? `${semPem} (${codigo})` : semPem).slice(0, LIMITE_ERRO);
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
  /** NotaEntrada (NFS-e em que somos tomador) criadas nesta execucao. */
  entradasCriadas: number;
  entradasJaExistentes: number;
  /** NotaEntrada que receberam canceladaEm nesta execucao. */
  entradasCanceladas: number;
  /** true quando a execucao partiu de cursor de tomador ausente (releitura unica do historico). */
  tomadorCursorCriado: boolean;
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

    const cursorPrestadorRow = await this.prisma.dfeSincronizacao.findUnique({ where: { fonte: FONTE_ADN } });
    const cursorTomadorRow = await this.prisma.dfeSincronizacao.findUnique({ where: { fonte: FONTE_ADN_TOMADOR } });
    let cursorPrestador = cursorPrestadorRow ? Number(cursorPrestadorRow.ultimoNsu) : 0;
    // Linha ausente (zero linhas) equivale a cursor 0: o historico e relido uma unica vez.
    let cursorTomador = cursorTomadorRow ? Number(cursorTomadorRow.ultimoNsu) : 0;
    // A leitura parte do MENOR dos dois cursores; nenhum dos dois e rebobinado.
    let cursorAtual = Math.min(cursorPrestador, cursorTomador);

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
      entradasCriadas: 0,
      entradasJaExistentes: 0,
      entradasCanceladas: 0,
      tomadorCursorCriado: cursorTomadorRow == null,
      ultimoNsu: cursorPrestador,
      parouPor: "LIMITE_LOTES",
    };

    const retentativas = { restantes: MAX_RETENTATIVAS_IMPORTACAO };
    try {
      while (resumo.lotes < MAX_LOTES) {
        const proximoNsu = cursorAtual > 0 ? cursorAtual + 1 : 0;
        let lote;
        try {
          lote = await this.comRetentativa(() => cliente.baixarDfe(proximoNsu, { cnpjConsulta: alvo }), retentativas);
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
        // Os dois cursores so andam depois do lote inteiro gravado e nunca diminuem.
        const novoPrestador = Math.max(cursorPrestador, novoCursor);
        if (novoPrestador > cursorPrestador || cursorPrestadorRow == null) {
          await this.prisma.dfeSincronizacao.upsert({
            where: { fonte: FONTE_ADN },
            create: { fonte: FONTE_ADN, ultimoNsu: BigInt(novoPrestador) },
            update: { ultimoNsu: BigInt(novoPrestador) },
          });
          cursorPrestador = novoPrestador;
        }
        const novoTomador = Math.max(cursorTomador, novoCursor);
        await this.prisma.dfeSincronizacao.upsert({
          where: { fonte: FONTE_ADN_TOMADOR },
          create: { fonte: FONTE_ADN_TOMADOR, ultimoNsu: BigInt(novoTomador) },
          update: { ultimoNsu: BigInt(novoTomador) },
        });
        cursorTomador = novoTomador;
        cursorAtual = novoCursor;
        resumo.ultimoNsu = cursorPrestador;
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

  /** Repete a consulta so em falha transitoria; esgotadas as tentativas, relanca o erro original. */
  private async comRetentativa<T>(consultar: () => Promise<T>, retentativas: { restantes: number }): Promise<T> {
    for (let tentativa = 0; ; tentativa++) {
      try {
        return await consultar();
      } catch (err) {
        const pausa = PAUSAS_RETENTATIVA_MS[tentativa];
        if (pausa == null || retentativas.restantes <= 0 || !ehFalhaTransitoria(err)) throw err;
        retentativas.restantes--;
        this.logger.warn(`Consulta ao ADN falhou, nova tentativa em ${pausa / 1000}s: ${mensagemSegura(err)}`);
        await this.aguardar(pausa);
      }
    }
  }

  private aguardar(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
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
   * Aplica os eventos de cancelamento ainda pendentes: marca canceladaEm (so nas notas, emitidas ou de
   * entrada, ainda nao canceladas), remove os vinculos com titulos (o titulo volta a contar como "Sem nota") e marca o
   * evento como aplicado. Nunca apaga NfseEmitida nem NotaEntrada. Evento sem nota correspondente continua pendente.
   */
  private async aplicarCancelamentosPendentes(resumo: ResumoImportacaoAdn): Promise<void> {
    const pendentes = await this.prisma.nfseEventoAdn.findMany({
      where: { aplicadoEm: null },
      orderBy: { nsu: "asc" },
      take: LIMITE_EVENTOS_PENDENTES,
    });
    for (const evento of pendentes) {
      const notas = await this.prisma.nfseEmitida.findMany({ where: { chaveAcesso: evento.chaveNfse } });
      const entradas = await this.prisma.notaEntrada.findMany({ where: { chaveAcesso: evento.chaveNfse } });
      if (notas.length === 0 && entradas.length === 0) continue;

      const quando = evento.dataEvento ?? new Date();
      const idsNotas = notas.map((n) => n.id);
      const ainda = notas.filter((n) => n.canceladaEm == null);
      const entradasAinda = entradas.filter((n) => n.canceladaEm == null);
      let liberados = 0;
      await this.prisma.$transaction(async (tx) => {
        for (const nota of ainda) {
          await tx.nfseEmitida.update({ where: { id: nota.id }, data: { canceladaEm: quando } });
        }
        for (const entrada of entradasAinda) {
          await tx.notaEntrada.update({ where: { id: entrada.id }, data: { canceladaEm: quando } });
        }
        if (idsNotas.length > 0) {
          const removidos = await tx.nfseEmitidaTitulo.deleteMany({ where: { nfseEmitidaId: { in: idsNotas } } });
          liberados = removidos.count;
        }
        await tx.nfseEventoAdn.update({ where: { nsu: evento.nsu }, data: { aplicadoEm: new Date() } });
      });
      resumo.canceladasAplicadas += ainda.length;
      resumo.entradasCanceladas += entradasAinda.length;
      resumo.titulosLiberados += liberados;
    }
  }

  /**
   * NFS-e em que somos tomador: cria NotaEntrada (tipo nfse, origem adn) so se a chave ainda nao existe.
   * XML acima do limite: a nota e registrada sem o texto (xml nulo, xmlCompleto false). Nunca loga conteudo.
   */
  private async gravarEntradaNfse(
    doc: DocumentoDistribuicao,
    parsed: ReturnType<typeof parseNfseXml>,
    grande: boolean,
    resumo: ResumoImportacaoAdn,
  ): Promise<void> {
    const chave = parsed.chaveAcesso ?? doc.chaveAcesso ?? null;
    if (!chave || !/^\d{50}$/.test(chave)) {
      resumo.invalidos++;
      return;
    }
    const existente = await this.prisma.notaEntrada.findUnique({ where: { chaveAcesso: chave } });
    if (existente) {
      resumo.entradasJaExistentes++;
      return;
    }
    await this.prisma.notaEntrada.create({
      data: {
        tipo: "nfse",
        origem: "adn",
        chaveAcesso: chave,
        numero: parsed.numeroNfse,
        emitenteDocumento: parsed.emitenteDocumento,
        emitenteNome: parsed.emitenteNome,
        valorTotal: parsed.valorServico,
        dataEmissao: parsed.dataEmissao,
        xml: grande ? null : (doc.xml ?? null),
        xmlCompleto: !grande,
        nsu: doc.nsu != null ? BigInt(doc.nsu) : null,
      },
    });
    resumo.entradasCriadas++;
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
    if (!doc.xml) {
      resumo.invalidos++;
      return;
    }
    const xml = doc.xml;
    const grande = Buffer.byteLength(xml, "utf8") > TAMANHO_MAXIMO_XML_BYTES;
    const parsed = parseNfseXml(xml);
    if (parsed.emitenteDocumento !== alvo) {
      if (parsed.tomadorDocumento === alvo) {
        // Servico contratado: somos o TOMADOR. Vai para NotaEntrada (fora do Contas a Receber).
        await this.gravarEntradaNfse(doc, parsed, grande, resumo);
        return;
      }
      if (grande) resumo.invalidos++;
      else resumo.outrosDocumentos++;
      return;
    }
    if (grande) {
      resumo.invalidos++;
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
