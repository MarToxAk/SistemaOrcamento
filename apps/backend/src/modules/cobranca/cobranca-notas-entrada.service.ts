import { BadGatewayException, BadRequestException, Injectable, Logger, NotFoundException } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { DanfePdfService } from "../integrations/nfse/danfe-pdf.service";
import { DanfseNacionalPdfService } from "../integrations/nfse/danfse-nacional-pdf.service";
import { sanearNomeArquivo } from "./cobranca-notas.service";
import { ListarNotasEntradaQueryDto } from "./dto/listar-notas-entrada.query.dto";

const LIMITE_PADRAO = 200;
const LIMITE_MAXIMO = 500;
/** Notas de homologacao da SEFAZ (planos 60-09/60-10) nunca aparecem nas rotas de entrada. */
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
}

export interface ListaNotasEntrada {
  itens: NotaEntradaLista[];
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

const SEM_XML = "XML completo indisponível para esta nota de entrada (somente resumo).";

/**
 * Notas de entrada (Fase 60): NFS-e em que somos tomador e, depois, NF-e de compra. Somente leitura do
 * banco proprio; nao toca o Athos nem o Contas a Receber/Pagar.
 */
@Injectable()
export class CobrancaNotasEntradaService {
  private readonly logger = new Logger(CobrancaNotasEntradaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly danfseNacionalPdfService: DanfseNacionalPdfService,
    private readonly danfePdfService: DanfePdfService,
  ) {}

  async listar(query: ListarNotasEntradaQueryDto): Promise<ListaNotasEntrada> {
    const limite = Math.min(query.limite ?? LIMITE_PADRAO, LIMITE_MAXIMO);
    const where: Record<string, unknown> = { origem: { not: ORIGEM_HOMOLOGACAO } };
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
        },
        orderBy: [{ dataEmissao: "desc" }, { id: "desc" }],
        take: limite + 1,
      }),
      this.prisma.notaEntrada.count({ where }),
    ]);

    const truncado = linhas.length > limite;
    const itens: NotaEntradaLista[] = linhas.slice(0, limite).map((n) => ({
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
    }));
    return { itens, total, truncado };
  }

  private async carregar(id: number) {
    const nota = await this.prisma.notaEntrada.findFirst({
      where: { id, origem: { not: ORIGEM_HOMOLOGACAO } },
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
}
