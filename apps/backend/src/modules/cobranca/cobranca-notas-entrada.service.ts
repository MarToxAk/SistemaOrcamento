import { BadGatewayException, BadRequestException, Injectable, Logger, NotFoundException } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { DanfePdfService } from "../integrations/nfse/danfe-pdf.service";
import { DanfseNacionalPdfService } from "../integrations/nfse/danfse-nacional-pdf.service";
import { NfeManifestacaoConclusivaService } from "../integrations/nfse/nfe-manifestacao-conclusiva.service";
import { avaliarElegibilidade } from "../integrations/nfse/nfe-manifestacao-conclusiva.util";
import { LIMITE_NOTAS_ZIP, sanearNomeArquivo } from "./cobranca-notas.service";
import { BaixarNotasEntradaZipDto } from "./dto/baixar-notas-entrada-zip.dto";
import { ListarNotasEntradaQueryDto } from "./dto/listar-notas-entrada.query.dto";
import { ManifestarNotaEntradaDto } from "./dto/manifestar-nota-entrada.dto";
import { criarZipStore, EntradaZip } from "./zip-store.util";

const LIMITE_PADRAO = 200;
const LIMITE_MAXIMO = 500;
/**
 * Notas de homologacao da SEFAZ (planos 60-09/60-10) nao aparecem nas rotas de entrada em producao. So
 * quando NFE_DISTRIBUICAO_AMBIENTE esta em homologacao (quick 261212-cmy) elas passam a ser listadas, para
 * permitir testar a manifestacao na tela.
 */
const ORIGEM_HOMOLOGACAO = "sefaz-hom";

export interface NotaEntradaLista {
  id: number;
  tipo: string;
  origem: string;
  numero: string | null;
  serie: string | null;
  emitenteDocumento: string | null;
  emitenteNome: string | null;
  valorTotal: number | null;
  /** ISO 8601. */
  dataEmissao: string | null;
  cancelada: boolean;
  xmlCompleto: boolean;
  cienciaStatus: string | null;
  manifestacaoTipo: string | null;
  manifestacaoStatus: string | null;
  /** So quando o status e erro; texto ja saneado e cortado no servidor. */
  manifestacaoUltimoErro: string | null;
  podeManifestar: boolean;
  motivoSemManifestar: string | null;
}

export interface DisponibilidadeLista {
  disponivel: boolean;
  motivo: string;
  ambiente: string;
}

export interface ListaNotasEntrada {
  itens: NotaEntradaLista[];
  manifestacao: DisponibilidadeLista;
  total: number;
  truncado: boolean;
}

/** Converte AAAA-MM-DD para a meia-noite de Sao Paulo (UTC-3, sem horario de verao), somando `dias`. */
function meiaNoiteSaoPaulo(dia: string, dias = 0): Date {
  const base = new Date(`${dia}T00:00:00.000Z`);
  if (Number.isNaN(base.getTime()) || base.toISOString().slice(0, 10) !== dia) {
    throw new BadRequestException(`Data inválida: ${dia}.`);
  }
  base.setUTCDate(base.getUTCDate() + dias);
  return new Date(`${base.toISOString().slice(0, 10)}T03:00:00.000Z`);
}

/** Dia de hoje (AAAA-MM-DD) em Sao Paulo, UTC-3 fixo como em meiaNoiteSaoPaulo. */
function diaSaoPaulo(): string {
  return new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

const SEM_XML ="XML completo indisponível para esta nota de entrada (somente resumo).";

/**
 * Notas de entrada (Fase 60): NFS-e em que somos tomador e, depois, NF-e de compra. A listagem e os
 * downloads sao somente leitura do banco proprio; a unica escrita e a manifestacao conclusiva do
 * destinatario (POST), que conversa com a SEFAZ e grava so em NotaEntrada. Nada toca o Athos nem o
 * Contas a Receber/Pagar.
 */
@Injectable()
export class CobrancaNotasEntradaService {
  private readonly logger = new Logger(CobrancaNotasEntradaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly danfseNacionalPdfService: DanfseNacionalPdfService,
    private readonly danfePdfService: DanfePdfService,
    private readonly manifestacaoService: NfeManifestacaoConclusivaService,
  ) {}

  /** Em homologacao as notas sefaz-hom tambem aparecem; em producao continuam ocultas. */
  private filtroOrigem(): Record<string, unknown> {
    return this.manifestacaoService.disponibilidade().ambiente === "homologacao" ? {} : { origem: { not: ORIGEM_HOMOLOGACAO } };
  }

  async manifestar(id: number, dto: ManifestarNotaEntradaDto) {
    return this.manifestacaoService.manifestar(id, dto.tipo, dto.justificativa);
  }

  async listar(query: ListarNotasEntradaQueryDto): Promise<ListaNotasEntrada> {
    const limite = Math.min(query.limite ?? LIMITE_PADRAO, LIMITE_MAXIMO);
    const disponibilidade = this.manifestacaoService.disponibilidade();
    const where: Record<string, unknown> =
      disponibilidade.ambiente === "homologacao" ? {} : { origem: { not: ORIGEM_HOMOLOGACAO } };
    if (query.tipo) where.tipo = query.tipo;
    if (query.incluirCanceladas !== "true") where.canceladaEm = null;

    if (query.de || query.ate) {
      const faixa: { gte?: Date; lt?: Date } = {};
      if (query.de) faixa.gte = meiaNoiteSaoPaulo(query.de);
      if (query.ate) faixa.lt = meiaNoiteSaoPaulo(query.ate, 1);
      where.dataEmissao = faixa;
    }

    const busca = query.busca?.trim();
    if (busca && busca.length >= 2) {
      const ou: Array<Record<string, unknown>> = [
        { numero: { contains: busca, mode: "insensitive" } },
        { emitenteNome: { contains: busca, mode: "insensitive" } },
      ];
      if (/^\d+$/.test(busca)) ou.push({ emitenteDocumento: { contains: busca } });
      where.OR = ou;
    }

    const [linhas, total] = await Promise.all([
      this.prisma.notaEntrada.findMany({
        where,
        select: {
          id: true,
          tipo: true,
          origem: true,
          numero: true,
          serie: true,
          emitenteDocumento: true,
          emitenteNome: true,
          valorTotal: true,
          dataEmissao: true,
          canceladaEm: true,
          xmlCompleto: true,
          cienciaStatus: true,
          chaveAcesso: true,
          manifestacaoTipo: true,
          manifestacaoStatus: true,
          manifestacaoUltimoErro: true,
          atualizadoEm: true,
        },
        orderBy: [{ dataEmissao: "desc" }, { id: "desc" }],
        take: limite + 1,
      }),
      this.prisma.notaEntrada.count({ where }),
    ]);

    const truncado = linhas.length > limite;
    const agora = new Date(Date.now());
    const itens: NotaEntradaLista[] = linhas.slice(0, limite).map((n) => {
      const elegibilidade = avaliarElegibilidade(
        {
          tipo: n.tipo,
          origem: n.origem,
          chaveAcesso: n.chaveAcesso,
          cancelada: n.canceladaEm != null,
          manifestacaoStatus: n.manifestacaoStatus,
          atualizadoEm: n.atualizadoEm,
        },
        {
          disponivel: disponibilidade.disponivel,
          motivoIndisponivel: disponibilidade.motivo,
          origemAmbiente: disponibilidade.origemAmbiente,
          cnpjProprio: disponibilidade.cnpj,
          agora,
        },
      );
      // chaveAcesso e o CNPJ so entram no calculo acima; nunca saem na resposta.
      return {
        id: n.id,
        tipo: n.tipo,
        origem: n.origem,
        numero: n.numero,
        serie: n.serie,
        emitenteDocumento: n.emitenteDocumento,
        emitenteNome: n.emitenteNome,
        valorTotal: n.valorTotal == null ? null : Number(n.valorTotal),
        dataEmissao: n.dataEmissao ? n.dataEmissao.toISOString() : null,
        cancelada: n.canceladaEm != null,
        xmlCompleto: n.xmlCompleto,
        cienciaStatus: n.cienciaStatus,
        manifestacaoTipo: n.manifestacaoTipo,
        manifestacaoStatus: n.manifestacaoStatus,
        manifestacaoUltimoErro: n.manifestacaoStatus === "erro" ? n.manifestacaoUltimoErro : null,
        podeManifestar: elegibilidade.permitida,
        motivoSemManifestar: elegibilidade.permitida ? null : elegibilidade.motivo,
      };
    });
    return {
      itens,
      manifestacao: { disponivel: disponibilidade.disponivel, motivo: disponibilidade.motivo, ambiente: disponibilidade.ambiente },
      total,
      truncado,
    };
  }

  private async carregar(id: number) {
    const nota = await this.prisma.notaEntrada.findFirst({
      where: { id, ...this.filtroOrigem() },
      select: { id: true, tipo: true, numero: true, xml: true, xmlCompleto: true, canceladaEm: true },
    });
    if (!nota) throw new NotFoundException(`Nota de entrada ${id} não encontrada.`);
    return nota;
  }

  private nomeBase(tipo: string, numero: string | null, id: number): string {
    return `Entrada-${tipo === "nfe" ? "NFe" : "NFSe"}-${sanearNomeArquivo(numero ?? id)}`;
  }

  async baixarXml(id: number): Promise<{ xml: Buffer; nomeArquivo: string }> {
    const nota = await this.carregar(id);
    if (nota.xml == null || nota.xml.trim() === "") throw new NotFoundException(SEM_XML);
    return { xml: Buffer.from(nota.xml, "utf8"), nomeArquivo: `${this.nomeBase(nota.tipo, nota.numero, nota.id)}.xml` };
  }

  async gerarPdf(id: number): Promise<{ pdf: Buffer; nomeArquivo: string }> {
    const nota = await this.carregar(id);
    if (nota.xml == null || nota.xml.trim() === "") throw new NotFoundException(SEM_XML);
    if (nota.tipo === "nfe" && !nota.xmlCompleto) throw new NotFoundException(SEM_XML);
    try {
      const pdf =
        nota.tipo === "nfe"
          ? await this.danfePdfService.gerarDanfe({ xml: nota.xml, cancelada: nota.canceladaEm != null })
          : await this.danfseNacionalPdfService.gerar(nota.xml);
      return { pdf, nomeArquivo: `${this.nomeBase(nota.tipo, nota.numero, nota.id)}.pdf` };
    } catch (err) {
      // Log so com id e mensagem do erro; nunca o XML, a chave nem o nome do fornecedor.
      this.logger.warn(`PDF da nota de entrada ${id} falhou: ${err instanceof Error ? err.message : String(err)}`);
      throw new BadGatewayException("Não foi possível gerar o PDF agora. Tente novamente.");
    }
  }

  /**
   * ZIP com XML + PDF das notas de entrada marcadas na tela (D-16), no padrao do ZIP das notas emitidas:
   * STORE sem dependencia nova, LEIA-ME.txt com o que ficou de fora, ate 50 notas. Os nomes sao os dos
   * downloads individuais (Entrada-NFe-12345.xml/.pdf). PDF um por vez (nunca dois em paralelo).
   */
  async gerarZip(dto: BaixarNotasEntradaZipDto): Promise<{ zip: Buffer; nomeArquivo: string }> {
    const ids = [...new Set(dto.ids ?? [])];
    if (ids.length === 0) throw new BadRequestException("Selecione ao menos uma nota.");
    if (ids.length > LIMITE_NOTAS_ZIP) {
      throw new BadRequestException(`Selecione no máximo ${LIMITE_NOTAS_ZIP} notas por arquivo ZIP.`);
    }

    const linhas = await this.prisma.notaEntrada.findMany({
      where: { id: { in: ids }, ...this.filtroOrigem() },
      select: { id: true, tipo: true, numero: true, xml: true, xmlCompleto: true, canceladaEm: true },
    });
    const porId = new Map(linhas.map((n) => [n.id, n]));

    const entradas: EntradaZip[] = [];
    const pendencias: string[] = [];
    const basesUsadas = new Map<string, number>();
    let baseUnica: string | null = null;

    const reservarBase = (base: string): string => {
      const usos = (basesUsadas.get(base) ?? 0) + 1;
      basesUsadas.set(base, usos);
      return usos === 1 ? base : `${base}-${usos}`;
    };

    for (const id of ids) {
      const nota = porId.get(id);
      if (!nota) {
        pendencias.push(`Nota de entrada ${id}: não encontrada.`);
        continue;
      }
      const rotulo = `${nota.tipo === "nfe" ? "NF-e" : "NFS-e"} ${nota.numero ?? id}`;
      if (!nota.xmlCompleto || nota.xml == null || nota.xml.trim() === "") {
        pendencias.push(`${rotulo}: somente resumo (XML completo indisponível).`);
        continue;
      }

      const base = reservarBase(this.nomeBase(nota.tipo, nota.numero, nota.id));
      baseUnica = base;
      try {
        const pdf =
          nota.tipo === "nfe"
            ? await this.danfePdfService.gerarDanfe({ xml: nota.xml, cancelada: nota.canceladaEm != null })
            : await this.danfseNacionalPdfService.gerar(nota.xml);
        entradas.push({ nome: `${base}.pdf`, conteudo: pdf });
      } catch (err) {
        // Log so com o id e o nome do erro; nunca o XML, a chave nem a mensagem (pode citar o conteudo).
        this.logger.warn(`ZIP de entrada: PDF da nota ${id} falhou (${err instanceof Error ? err.name : "desconhecido"}).`);
        pendencias.push(`${rotulo}: PDF não pôde ser gerado; o XML foi incluído.`);
      }
      entradas.push({ nome: `${base}.xml`, conteudo: Buffer.from(nota.xml, "utf8") });
    }

    if (entradas.length === 0) {
      throw new NotFoundException("Nenhum arquivo disponível para as notas selecionadas.");
    }
    if (pendencias.length > 0) {
      const texto = ["Itens não incluídos neste arquivo", "", ...pendencias.map((p) => `- ${p}`), ""].join("\n");
      entradas.push({ nome: "LEIA-ME.txt", conteudo: Buffer.from(texto, "utf8") });
    }

    this.logger.log(`ZIP de notas de entrada gerado: ${ids.length} pedidas, ${entradas.length} arquivos, ${pendencias.length} pendências.`);

    const zip = criarZipStore(entradas);
    const nomeArquivo = ids.length === 1 && baseUnica ? `${baseUnica}.zip` : `notas-entrada-${diaSaoPaulo()}.zip`;
    return { zip, nomeArquivo };
  }
}
