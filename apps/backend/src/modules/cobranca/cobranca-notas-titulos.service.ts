import { Injectable, Logger } from "@nestjs/common";

import { AthosService } from "../integrations/athos/athos.service";
import { PrismaService } from "../database/prisma.service";
import { classificarSituacaoNotaTitulo, SituacaoNotaTitulo } from "./cobranca-notas-situacao.util";

export const LIMITE_TITULOS_POR_TITULOS = 200;
export const LIMITE_CANDIDATOS_SEM_NOTA = 5000;
export const AVISO_NFE_INDISPONIVEL = "Não foi possível consultar as NF-e no Athos agora.";

export interface NfeDoTitulo {
  idnota: number;
  modelo: number | null;
  numero: string | null;
  serie: number | null;
  chave: string | null;
  dataEmissao: string | null;
  valor: number | null;
  cancelada: boolean;
  temXml: boolean;
}

export interface NfseDoTitulo {
  id: number;
  numero: string;
  valor: number;
  dataEmissao: string;
  xml: "salvo" | "link" | "indisponivel";
}

export interface NotaDoTitulo {
  idcontareceber: number;
  situacao: SituacaoNotaTitulo | "indisponivel";
  semNota: boolean;
  lotenfse: boolean;
  nfe: NfeDoTitulo[];
  nfse: NfseDoTitulo[];
}

export interface NotasPorTitulosResposta {
  titulos: NotaDoTitulo[];
  avisoNfe: string | null;
}

export interface ResumoSemNota {
  total: number;
  porCliente: Array<{ idclienteAthos: number; titulosSemNota: number }>;
  truncado: boolean;
  avisoNfe: string | null;
}

/**
 * Notas por titulo e contagem de "Sem nota" (Fase 59, D-08, D-10, D-11, D-12). SOMENTE LEITURA: usa os
 * leitores em lote do Athos e a regra unica de cobranca-notas-situacao.util. Nunca devolve o texto do XML.
 */
@Injectable()
export class CobrancaNotasTitulosService {
  private readonly logger = new Logger(CobrancaNotasTitulosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly athosService: AthosService,
  ) {}

  async notasPorTitulos(idcontasReceber: number[]): Promise<NotasPorTitulosResposta> {
    const ids = [...new Set(idcontasReceber)];
    if (ids.length === 0) return { titulos: [], avisoNfe: null };

    // Banco local primeiro: uma falha aqui e erro real do servidor e nao e capturada.
    const nfsePorTitulo = await this.nfseLocalPorTitulo(ids);

    let situacoes: Awaited<ReturnType<AthosService["buscarSituacaoNotasTitulos"]>>;
    let nfes: Awaited<ReturnType<AthosService["buscarNfesDosTitulos"]>>;
    try {
      [situacoes, nfes] = await Promise.all([
        this.athosService.buscarSituacaoNotasTitulos(ids),
        this.athosService.buscarNfesDosTitulos(ids),
      ]);
    } catch (err) {
      this.logger.warn(`notasPorTitulos: ${err instanceof Error ? err.message : String(err)}`);
      return {
        titulos: ids.map((id) => this.entradaIndisponivel(id, nfsePorTitulo.get(id) ?? [])),
        avisoNfe: AVISO_NFE_INDISPONIVEL,
      };
    }

    const situacaoPorId = new Map(situacoes.map((s) => [s.idcontareceber, s]));
    const nfePorTitulo = new Map<number, NfeDoTitulo[]>();
    for (const n of nfes) {
      const lista = nfePorTitulo.get(n.idcontareceber) ?? [];
      lista.push({
        idnota: n.idnota,
        modelo: n.modelo,
        numero: n.numero,
        serie: n.serie,
        chave: n.chave,
        dataEmissao: n.dataemissao,
        valor: n.valor,
        cancelada: n.cancelada,
        temXml: n.temXml,
      });
      nfePorTitulo.set(n.idcontareceber, lista);
    }

    const titulos = ids.map((id): NotaDoTitulo => {
      const s = situacaoPorId.get(id);
      const nfse = nfsePorTitulo.get(id) ?? [];
      if (!s) return this.entradaIndisponivel(id, nfse);
      const { situacao, semNota } = classificarSituacaoNotaTitulo({
        valor: s.valor,
        statusconta: s.statusconta,
        lotenfse: s.lotenfse,
        nfeAtivas: s.nfeAtivas,
        nfeCanceladas: s.nfeCanceladas,
        temNfseLocal: nfse.length > 0,
      });
      return { idcontareceber: id, situacao, semNota, lotenfse: s.lotenfse, nfe: nfePorTitulo.get(id) ?? [], nfse };
    });
    return { titulos, avisoNfe: null };
  }

  /**
   * Contagem de titulos em aberto (AVC/VEN) sem nota, por cliente (D-12). Os candidatos vem do Athos
   * (sem nota ativa e sem lote NFS-e); aqui saem os que tem NFS-e local. Falha do Athos nao lanca.
   */
  async resumoSemNota(): Promise<ResumoSemNota> {
    let candidatos: Array<{ idcontareceber: number; idcliente: number }>;
    try {
      candidatos = await this.athosService.buscarTitulosAbertosSemNfeAtiva(LIMITE_CANDIDATOS_SEM_NOTA + 1);
    } catch (err) {
      this.logger.warn(`resumoSemNota: ${err instanceof Error ? err.message : String(err)}`);
      return { total: 0, porCliente: [], truncado: false, avisoNfe: AVISO_NFE_INDISPONIVEL };
    }
    const truncado = candidatos.length > LIMITE_CANDIDATOS_SEM_NOTA;
    const considerados = truncado ? candidatos.slice(0, LIMITE_CANDIDATOS_SEM_NOTA) : candidatos;
    if (considerados.length === 0) return { total: 0, porCliente: [], truncado, avisoNfe: null };

    const comNfseLocal = await this.prisma.nfseEmitidaTitulo.findMany({
      where: {
        idcontareceber: { in: considerados.map((c) => c.idcontareceber) },
        nfseEmitida: { numeroNfse: { not: null } },
      },
      select: { idcontareceber: true },
    });
    const idsComNfse = new Set(comNfseLocal.map((t) => t.idcontareceber));

    const contagem = new Map<number, number>();
    let total = 0;
    for (const c of considerados) {
      if (idsComNfse.has(c.idcontareceber)) continue;
      total += 1;
      contagem.set(c.idcliente, (contagem.get(c.idcliente) ?? 0) + 1);
    }
    const porCliente = [...contagem.entries()]
      .map(([idclienteAthos, titulosSemNota]) => ({ idclienteAthos, titulosSemNota }))
      .sort((a, b) => b.titulosSemNota - a.titulosSemNota || a.idclienteAthos - b.idclienteAthos);
    return { total, porCliente, truncado, avisoNfe: null };
  }

  private entradaIndisponivel(id: number, nfse: NfseDoTitulo[]): NotaDoTitulo {
    return { idcontareceber: id, situacao: "indisponivel", semNota: false, lotenfse: false, nfe: [], nfse };
  }

  /** NFS-e do banco local por titulo (so com numeroNfse); o XML nunca e lido, so a flag de disponibilidade. */
  private async nfseLocalPorTitulo(ids: number[]): Promise<Map<number, NfseDoTitulo[]>> {
    const resultado = new Map<number, NfseDoTitulo[]>();
    const linhas = await this.prisma.nfseEmitidaTitulo.findMany({
      where: { idcontareceber: { in: ids }, nfseEmitida: { numeroNfse: { not: null } } },
      select: {
        idcontareceber: true,
        nfseEmitida: {
          select: { id: true, numeroNfse: true, valorServico: true, dataEmissao: true, linkNfse: true },
        },
      },
    });
    if (linhas.length === 0) return resultado;

    const comXml = await this.prisma.nfseEmitida.findMany({
      where: { id: { in: [...new Set(linhas.map((l) => l.nfseEmitida.id))] }, xmlNacional: { not: null } },
      select: { id: true },
    });
    const idsComXml = new Set(comXml.map((n) => n.id));

    for (const l of linhas) {
      const n = l.nfseEmitida;
      const lista = resultado.get(l.idcontareceber) ?? [];
      lista.push({
        id: n.id,
        numero: String(n.numeroNfse ?? ""),
        valor: Number(n.valorServico),
        dataEmissao: n.dataEmissao.toISOString(),
        xml: idsComXml.has(n.id) ? "salvo" : n.linkNfse ? "link" : "indisponivel",
      });
      resultado.set(l.idcontareceber, lista);
    }
    return resultado;
  }
}
