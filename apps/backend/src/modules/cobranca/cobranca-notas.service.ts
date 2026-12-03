import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import axios from "axios";

import { PrismaService } from "../database/prisma.service";
import { AthosService } from "../integrations/athos/athos.service";
import { hojeSaoPaulo } from "../integrations/athos/athos-conta-receber-baixa.service";
import { DanfePdfService } from "../integrations/nfse/danfe-pdf.service";
import { CobrancaService } from "./cobranca.service";
import { BaixarNotasZipDto } from "./dto/baixar-notas-zip.dto";
import { ListarNotasQueryDto } from "./dto/listar-notas.query.dto";
import { EntradaZip, criarZipStore } from "./zip-store.util";

/** Maximo de notas (NFS-e + NF-e) por arquivo ZIP. O frontend (plano 47-06) espelha este valor. */
export const LIMITE_NOTAS_ZIP = 50;

/** Teto do XML baixado do link salvo (protecao contra resposta gigante, T-47-02). */
export const TAMANHO_MAXIMO_XML_BYTES = 5 * 1024 * 1024;

const TIMEOUT_DOWNLOAD_XML_MS = 15_000;

/** Maximo de NFS-e devolvidas na lista geral (D-09). Acima disso a resposta vem com truncado: true. */
export const LIMITE_LISTA_NFSE = 500;

/** Maximo de NF-e devolvidas na lista geral (Fase 59, D-15). Acima disso a resposta vem com truncadoNfe: true. */
export const LIMITE_LISTA_NFE = 500;

export type SituacaoXmlNfse = "salvo" | "link" | "indisponivel";

export interface NotaNfseLista {
  tipo: "NFS-e";
  id: number;
  numero: string | null;
  idclienteAthos: number;
  nomeCliente: string;
  valor: number;
  /** ISO 8601 (UTC). */
  dataEmissao: string;
  titulos: number[];
  xml: SituacaoXmlNfse;
  /** 'adn' = importada da Receita (Fase 60); qualquer outro valor gravado vira 'sistema'. */
  origem: "sistema" | "adn";
  /** true quando a nota tem canceladaEm preenchida. */
  cancelada: boolean;
  /** Nome do tomador lido do XML (so notas importadas); null nas demais. */
  tomadorNome: string | null;
}

export interface NotaNfeLista {
  tipo: "NF-e";
  idnota: number;
  /** Inteiro gravado em nota.modelo (55 NF-e, 65 NFC-e, outro valor mantido); a lista nunca filtra por ele (D-18). */
  modelo: number | null;
  cobrancaBoletoId: number | null;
  boletoStatus: string | null;
  origem: "athos" | "boleto";
  numero: string | null;
  serie: number | null;
  chave: string | null;
  cancelada: boolean;
  temXml: boolean;
  idclienteAthos: number;
  nomeCliente: string;
  valor: number | null;
  /** AAAA-MM-DD. */
  dataEmissao: string | null;
  titulos: number[];
  vinculadaPorTitulo: boolean;
}

export interface ListaNotasFiscais {
  nfse: NotaNfseLista[];
  nfe: NotaNfeLista[];
  /** truncadoNfse || truncadoNfe. */
  truncado: boolean;
  truncadoNfse: boolean;
  truncadoNfe: boolean;
  avisoNfe: string | null;
}

/** Converte AAAA-MM-DD para a meia-noite de Sao Paulo (UTC-3, sem horario de verao desde 2019), somando `dias`. */
function meiaNoiteSaoPaulo(dia: string, dias = 0): Date {
  const base = new Date(`${dia}T00:00:00.000Z`);
  if (Number.isNaN(base.getTime()) || base.toISOString().slice(0, 10) !== dia) {
    throw new BadRequestException(`Data inválida: ${dia}.`);
  }
  base.setUTCDate(base.getUTCDate() + dias);
  return new Date(`${base.toISOString().slice(0, 10)}T03:00:00.000Z`);
}

/** Deixa so [A-Za-z0-9_-]; qualquer outro caractere vira "_" (nome de arquivo e de entrada do ZIP, T-47-03). */
export function sanearNomeArquivo(valor: string | number | null | undefined): string {
  return String(valor ?? "").replace(/[^A-Za-z0-9_-]/g, "_");
}

/** Bytes iniciais para inspecao: sem BOM UTF-8 e sem espacos/quebras. So para olhar; o conteudo entregue nao e alterado. */
function inicioParaInspecao(bytes: Buffer): string {
  let i = 0;
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) i = 3;
  while (i < bytes.length && (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0a || bytes[i] === 0x0d)) i++;
  return bytes.subarray(i, i + 32).toString("latin1");
}

function linkHttpValido(link: string): boolean {
  try {
    const protocolo = new URL(link).protocol;
    return protocolo === "http:" || protocolo === "https:";
  } catch {
    return false;
  }
}

interface ErroAxiosLike {
  response?: { status?: number };
  message?: string;
}

/**
 * Notas fiscais para download: XML da NFS-e (D-11) e ZIP em lote PDF + XML (D-12).
 * Regra de ouro: NUNCA monta, converte ou completa XML. So entrega bytes ja salvos
 * (xmlNacional, linkNfse ou o XML da NF-e no Athos); o que nao existe vira 404/pendencia.
 */
@Injectable()
export class CobrancaNotasService {
  private readonly logger = new Logger(CobrancaNotasService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cobrancaService: CobrancaService,
    private readonly athosService: AthosService,
    private readonly danfePdfService: DanfePdfService,
  ) {}

  /**
   * Lista geral de notas fiscais para /contas-receber/notas e para a aba Notas do cliente (D-01, D-09).
   * SOMENTE LEITURA. NFS-e: ate LIMITE_LISTA_NFSE, mais recentes primeiro, sem carregar o texto do XML
   * (a situacao do XML vem de uma segunda consulta so por ids, "select: { id }").
   * NF-e: nota-primeiro, direto da tabela nota do Athos (Fase 59, D-01/D-04), ate LIMITE_LISTA_NFE.
   */
  async listarNotas(filtros: ListarNotasQueryDto): Promise<ListaNotasFiscais> {
    const where: {
      idclienteAthos?: number;
      numeroNfse?: string;
      dataEmissao?: { gte?: Date; lt?: Date };
    } = {};
    if (filtros.idclienteAthos !== undefined) where.idclienteAthos = filtros.idclienteAthos;
    if (filtros.numero) where.numeroNfse = filtros.numero;
    if (filtros.de || filtros.ate) {
      where.dataEmissao = {};
      if (filtros.de) where.dataEmissao.gte = meiaNoiteSaoPaulo(filtros.de);
      if (filtros.ate) where.dataEmissao.lt = meiaNoiteSaoPaulo(filtros.ate, 1);
    }

    const linhas = await this.prisma.nfseEmitida.findMany({
      where,
      orderBy: { dataEmissao: "desc" },
      take: LIMITE_LISTA_NFSE + 1,
      select: {
        id: true,
        numeroNfse: true,
        idclienteAthos: true,
        valorServico: true,
        dataEmissao: true,
        linkNfse: true,
        origem: true,
        canceladaEm: true,
        tomadorNome: true,
        titulos: { select: { idcontareceber: true } },
      },
    });
    const truncadoNfse = linhas.length > LIMITE_LISTA_NFSE;
    const nfseLinhas = truncadoNfse ? linhas.slice(0, LIMITE_LISTA_NFSE) : linhas;

    const idsComXml = new Set<number>();
    if (nfseLinhas.length > 0) {
      const comXml = await this.prisma.nfseEmitida.findMany({
        where: { id: { in: nfseLinhas.map((n) => n.id) }, xmlNacional: { not: null } },
        select: { id: true },
      });
      for (const n of comXml) idsComXml.add(n.id);
    }

    const { nfeBase, avisoNfe, truncadoNfe } = await this.listarNfeEmitidas(filtros);

    const nomes = await this.nomesDosClientes([
      ...nfseLinhas.map((n) => n.idclienteAthos),
      ...nfeBase.map((n) => n.idclienteAthos),
    ]);
    const nomeDe = (id: number) => (id === 0 ? "Sem cliente" : (nomes.get(id) ?? `Cliente #${id}`));

    const nfse: NotaNfseLista[] = nfseLinhas.map((n) => ({
      tipo: "NFS-e",
      id: n.id,
      numero: n.numeroNfse ?? null,
      idclienteAthos: n.idclienteAthos,
      // Nota importada da Receita sem cliente do Athos: mostra o tomador lido do XML.
      nomeCliente: n.idclienteAthos === 0 && n.tomadorNome ? n.tomadorNome : nomeDe(n.idclienteAthos),
      valor: Number(n.valorServico),
      dataEmissao: n.dataEmissao.toISOString(),
      titulos: n.titulos.map((t) => t.idcontareceber),
      xml: idsComXml.has(n.id) ? "salvo" : n.linkNfse ? "link" : "indisponivel",
      origem: n.origem === "adn" ? "adn" : "sistema",
      cancelada: n.canceladaEm != null,
      tomadorNome: n.tomadorNome ?? null,
    }));
    const nfe: NotaNfeLista[] = nfeBase.map((n) => ({ ...n, nomeCliente: nomeDe(n.idclienteAthos) }));

    return { nfse, nfe, truncado: truncadoNfse || truncadoNfe, truncadoNfse, truncadoNfe, avisoNfe };
  }

  /**
   * NF-e/NFC-e emitidas lidas da tabela nota do Athos (Fase 59, D-01/D-04/D-18): com ou sem boleto,
   * canceladas incluidas, sem filtrar por modelo. A ordem do SQL e o contrato (nao reordena aqui).
   * Falha do Athos nao derruba a lista: nfe vazia + avisoNfe. Sem nome do cliente: o chamador junta
   * tudo numa unica consulta de nomes.
   */
  private async listarNfeEmitidas(filtros: ListarNotasQueryDto): Promise<{
    nfeBase: Array<Omit<NotaNfeLista, "nomeCliente">>;
    avisoNfe: string | null;
    truncadoNfe: boolean;
  }> {
    try {
      const notas = await this.athosService.listarNfesEmitidas({
        limite: LIMITE_LISTA_NFE + 1,
        ...(filtros.idclienteAthos !== undefined ? { idcliente: filtros.idclienteAthos } : {}),
        ...(filtros.numero ? { numero: filtros.numero } : {}),
        ...(filtros.de ? { de: filtros.de } : {}),
        ...(filtros.ate ? { ate: filtros.ate } : {}),
      });
      const truncadoNfe = notas.length > LIMITE_LISTA_NFE;
      const recorte = truncadoNfe ? notas.slice(0, LIMITE_LISTA_NFE) : notas;
      const { titulosPorNota, clientePorNota, boletoPorNota } = await this.titulosEBoletosDasNotas(
        recorte.map((n) => n.idnota),
      );
      const nfeBase: Array<Omit<NotaNfeLista, "nomeCliente">> = recorte.map((n) => {
        const boleto = boletoPorNota.get(n.idnota);
        return {
          tipo: "NF-e",
          idnota: n.idnota,
          modelo: n.modelo,
          cobrancaBoletoId: boleto ? boleto.id : null,
          boletoStatus: boleto ? boleto.status : null,
          origem: boleto ? "boleto" : "athos",
          numero: n.numero,
          serie: n.serie,
          chave: n.chave,
          cancelada: n.cancelada,
          temXml: n.temXml,
          idclienteAthos: n.idcliente ?? clientePorNota.get(n.idnota) ?? 0,
          valor: n.valor,
          dataEmissao: n.dataemissao,
          titulos: titulosPorNota.get(n.idnota) ?? [],
          vinculadaPorTitulo: n.vinculadaPorTitulo,
        };
      });
      return { nfeBase, avisoNfe: null, truncadoNfe };
    } catch (err) {
      this.logger.warn(
        `Lista de notas: NF-e indisponíveis: ${err instanceof Error ? err.message : String(err)}`,
      );
      return { nfeBase: [], avisoNfe: "Não foi possível consultar as NF-e no Athos agora.", truncadoNfe: false };
    }
  }

  /**
   * Titulos de cada nota (venda_nota -> conta_receber, em lote, D-04) e o boleto local que cobre algum
   * deles (D-02/D-13): vale o boleto de maior id que nao esta cancelado (regra da Fase 47 mantida).
   * Uma consulta ao Athos e, havendo titulos, uma ao banco local. Erros propagam para o chamador, que
   * os trata como falha das NF-e (avisoNfe) sem perder as NFS-e.
   */
  private async titulosEBoletosDasNotas(idnotas: number[]): Promise<{
    titulosPorNota: Map<number, number[]>;
    clientePorNota: Map<number, number>;
    boletoPorNota: Map<number, { id: number; status: string }>;
  }> {
    const titulosPorNota = new Map<number, number[]>();
    const clientePorNota = new Map<number, number>();
    const boletoPorNota = new Map<number, { id: number; status: string }>();
    if (idnotas.length === 0) return { titulosPorNota, clientePorNota, boletoPorNota };

    const pares = await this.athosService.buscarTitulosDasNotas(idnotas);
    const clienteDoTitulo = new Map<number, number | null>();
    for (const p of pares) {
      const lista = titulosPorNota.get(p.idnota) ?? [];
      if (!lista.includes(p.idcontareceber)) lista.push(p.idcontareceber);
      titulosPorNota.set(p.idnota, lista);
      clienteDoTitulo.set(p.idcontareceber, p.idcliente);
    }
    for (const [idnota, lista] of titulosPorNota) {
      lista.sort((a, b) => a - b);
      // Cliente de reserva da nota sem cliente: o do primeiro titulo (menor id) que tem cliente.
      const comCliente = lista.find((t) => (clienteDoTitulo.get(t) ?? 0) > 0);
      if (comCliente !== undefined) clientePorNota.set(idnota, clienteDoTitulo.get(comCliente) as number);
    }

    const todosTitulos = [...new Set([...titulosPorNota.values()].flat())];
    if (todosTitulos.length === 0) return { titulosPorNota, clientePorNota, boletoPorNota };

    const vinculos = await this.prisma.cobrancaBoletoTitulo.findMany({
      where: { idcontareceber: { in: todosTitulos }, cobrancaBoleto: { status: { not: "cancelado" } } },
      select: { idcontareceber: true, cobrancaBoleto: { select: { id: true, status: true } } },
    });
    const boletoDoTitulo = new Map<number, { id: number; status: string }>();
    for (const v of vinculos) {
      const atual = boletoDoTitulo.get(v.idcontareceber);
      if (!atual || v.cobrancaBoleto.id > atual.id) {
        boletoDoTitulo.set(v.idcontareceber, { id: v.cobrancaBoleto.id, status: v.cobrancaBoleto.status });
      }
    }
    for (const [idnota, lista] of titulosPorNota) {
      let melhor: { id: number; status: string } | undefined;
      for (const titulo of lista) {
        const b = boletoDoTitulo.get(titulo);
        if (b && (!melhor || b.id > melhor.id)) melhor = b;
      }
      if (melhor) boletoPorNota.set(idnota, melhor);
    }
    return { titulosPorNota, clientePorNota, boletoPorNota };
  }

  /** Nomes dos clientes no Athos; falha ou ausencia nao derrubam a lista ("Cliente #id" no chamador). */
  private async nomesDosClientes(ids: number[]): Promise<Map<number, string>> {
    const unicos = [...new Set(ids.filter((id) => id > 0))];
    if (unicos.length === 0) return new Map();
    try {
      const nomes = await this.athosService.buscarNomesClientes(unicos);
      return new Map(nomes.map((n) => [n.idcliente, n.nome_cliente]));
    } catch (err) {
      this.logger.warn(
        `Lista de notas: nomes dos clientes indisponíveis: ${err instanceof Error ? err.message : String(err)}`,
      );
      return new Map();
    }
  }

  /**
   * XML salvo da NFS-e, na ordem do D-11: xmlNacional (cache) -> conteudo de linkNfse -> 404.
   * PDF (nota antiga iiBrasil) ou HTML no link nao sao XML: respondem 404 "XML indisponivel".
   */
  async baixarNfseXml(id: number): Promise<{ xml: Buffer; nomeArquivo: string }> {
    const nfse = await this.prisma.nfseEmitida.findUnique({
      where: { id },
      select: { id: true, numeroNfse: true, xmlNacional: true, linkNfse: true },
    });
    if (!nfse) throw new NotFoundException(`NFS-e ${id} não encontrada.`);

    const numero = nfse.numeroNfse ?? String(id);
    const nomeArquivo = `NFSe-${sanearNomeArquivo(numero)}.xml`;

    if (nfse.xmlNacional && nfse.xmlNacional.trim() !== "") {
      return { xml: Buffer.from(nfse.xmlNacional, "utf8"), nomeArquivo };
    }

    if (nfse.linkNfse && linkHttpValido(nfse.linkNfse)) {
      const xml = await this.baixarXmlDoLink(nfse.linkNfse, id, numero);
      return { xml, nomeArquivo };
    }

    throw new NotFoundException(`XML indisponível para a NFS-e ${numero}: nenhum XML salvo.`);
  }

  /**
   * Le a nota (numero, chave, XML salvo, cancelada) por idnota na tabela nota do Athos. Id fora de
   * 1..2147483647 vira 404 antes de tocar o Athos; ausente vira 404 "NF-e <id> nao encontrada."
   * (Fase 59, D-16). Sem filtro por modelo: NF-e e NFC-e com chave sao baixaveis.
   */
  private async carregarNfePorIdnota(idnota: number) {
    if (!Number.isInteger(idnota) || idnota < 1 || idnota > 2147483647) {
      throw new NotFoundException(`NF-e ${idnota} não encontrada.`);
    }
    const linhas = await this.athosService.buscarNfesParaDownload([idnota]);
    const nota = linhas.find((l) => l.idnota === idnota);
    if (!nota) throw new NotFoundException(`NF-e ${idnota} não encontrada.`);
    const numero = nota.numero ?? String(idnota);
    if (nota.xml === null || nota.xml.trim() === "") {
      throw new NotFoundException(`XML indisponível para a NF-e ${numero}: nenhum XML salvo.`);
    }
    return { nota, xml: nota.xml, numero };
  }

  /** DANFE (PDF) da NF-e por idnota, gerado do XML salvo no Athos (Fase 59, D-07/D-16). SOMENTE LEITURA. */
  async baixarNfeDanfe(idnota: number): Promise<{ pdf: Buffer; nomeArquivo: string }> {
    const { nota, xml, numero } = await this.carregarNfePorIdnota(idnota);
    try {
      const pdf = await this.danfePdfService.gerarDanfe({ xml, cancelada: nota.cancelada });
      return { pdf, nomeArquivo: `NF-e-${sanearNomeArquivo(numero)}.pdf` };
    } catch (err) {
      // Log so com id e mensagem do erro; nunca o XML nem a chave.
      this.logger.warn(
        `DANFE da NF-e idnota ${idnota} falhou: ${err instanceof Error ? err.message : String(err)}`,
      );
      throw new BadGatewayException("Não foi possível gerar o DANFE agora. Tente novamente.");
    }
  }

  /** XML da NF-e por idnota, exatamente os bytes salvos em nota.xml (nunca reserializado). SOMENTE LEITURA. */
  async baixarNfeXml(idnota: number): Promise<{ xml: Buffer; nomeArquivo: string }> {
    const { xml, numero } = await this.carregarNfePorIdnota(idnota);
    return { xml: Buffer.from(xml, "utf8"), nomeArquivo: `NF-e-${sanearNomeArquivo(numero)}.xml` };
  }

  /**
   * ZIP com PDF + XML de cada nota selecionada (D-12). Sequencial (um await por vez) para nao
   * sobrecarregar o renderizador de PDF. O que nao puder ser incluido vai para o LEIA-ME.txt;
   * XML nunca e inventado (D-11): so o que a origem guardou.
   */
  async gerarZipNotas(dto: BaixarNotasZipDto): Promise<{ zip: Buffer; nomeArquivo: string }> {
    const nfseIds = [...new Set(dto.nfseIds ?? [])];
    const vistosNfe = new Set<string>();
    const idnotas: number[] = [];
    const nfe: Array<{ cobrancaBoletoId: number; numero: string }> = [];
    for (const n of dto.nfe ?? []) {
      if (n.idnota !== undefined) {
        if (!idnotas.includes(n.idnota)) idnotas.push(n.idnota);
        continue;
      }
      if (n.cobrancaBoletoId === undefined || n.numero === undefined) continue;
      const chave = `${n.cobrancaBoletoId}:${n.numero}`;
      if (vistosNfe.has(chave)) continue;
      vistosNfe.add(chave);
      nfe.push({ cobrancaBoletoId: n.cobrancaBoletoId, numero: n.numero });
    }

    const total = nfseIds.length + nfe.length + idnotas.length;
    if (total === 0) throw new BadRequestException("Selecione ao menos uma nota.");
    if (total > LIMITE_NOTAS_ZIP) {
      throw new BadRequestException(`Selecione no máximo ${LIMITE_NOTAS_ZIP} notas por arquivo ZIP.`);
    }

    const entradas: EntradaZip[] = [];
    const pendencias: string[] = [];
    const basesUsadas = new Map<string, number>();
    let baseUnica: string | null = null;

    // Reserva um nome-base unico (NFSe-239, NFSe-239-2, ...) para PDF e XML da mesma nota.
    const reservarBase = (base: string): string => {
      const usos = (basesUsadas.get(base) ?? 0) + 1;
      basesUsadas.set(base, usos);
      return usos === 1 ? base : `${base}-${usos}`;
    };

    for (const id of nfseIds) {
      try {
        const danfse = await this.cobrancaService.baixarDanfsePdf(id);
        const numero = danfse.nomeArquivo.match(/^NFSe-(.+)\.pdf$/)?.[1] ?? String(id);
        const base = reservarBase(`NFSe-${sanearNomeArquivo(numero)}`);
        baseUnica = base;
        entradas.push({ nome: `${base}.pdf`, conteudo: danfse.pdfBuffer });
        if (danfse.xml) {
          entradas.push({ nome: `${base}.xml`, conteudo: Buffer.from(danfse.xml, "utf8") });
        } else {
          pendencias.push(`NFS-e ${numero}: XML indisponível (a origem guardou só o PDF).`);
        }
      } catch (err) {
        const mensagem = err instanceof Error ? err.message : String(err);
        this.logger.warn(`ZIP de notas: NFS-e ${id} não incluída: ${mensagem}`);
        pendencias.push(`NFS-e id ${id}: ${mensagem}`);
      }
    }

    // Cache por boleto: varias NF-e do mesmo boleto consultam o Athos uma vez so.
    const notasPorBoleto = new Map<number, Array<{ numero: string; xml: string; cancelada: boolean }> | null>();
    for (const item of nfe) {
      try {
        if (!notasPorBoleto.has(item.cobrancaBoletoId)) {
          const boleto = await this.prisma.cobrancaBoleto.findUnique({
            where: { id: item.cobrancaBoletoId },
            include: { titulos: { select: { idcontareceber: true } } },
          });
          if (!boleto) {
            notasPorBoleto.set(item.cobrancaBoletoId, null);
          } else {
            const idcontas = boleto.titulos.map((t) => t.idcontareceber);
            const notas = idcontas.length
              ? await this.athosService.buscarNotasFiscaisXmlPorTitulos(idcontas)
              : [];
            notasPorBoleto.set(item.cobrancaBoletoId, notas);
          }
        }
        const notas = notasPorBoleto.get(item.cobrancaBoletoId);
        if (notas === null || notas === undefined) {
          pendencias.push(`NF-e ${item.numero}: boleto ${item.cobrancaBoletoId} não encontrado.`);
          continue;
        }
        const nota = notas.find((n) => n.numero === item.numero);
        if (!nota) {
          pendencias.push(
            `NF-e ${item.numero}: não encontrada entre as notas do boleto ${item.cobrancaBoletoId}.`,
          );
          continue;
        }

        const base = reservarBase(`NF-e-${sanearNomeArquivo(nota.numero)}`);
        baseUnica = base;
        let pdf: Buffer | null = null;
        try {
          pdf = await this.danfePdfService.gerarDanfe({ xml: nota.xml, cancelada: nota.cancelada });
        } catch (err) {
          this.logger.warn(
            `ZIP de notas: DANFE da NF-e ${nota.numero} falhou: ${err instanceof Error ? err.message : String(err)}`,
          );
          pendencias.push(`NF-e ${nota.numero}: PDF não pôde ser gerado; o XML foi incluído.`);
        }
        if (pdf) entradas.push({ nome: `${base}.pdf`, conteudo: pdf });
        // XML exatamente como veio do Athos.
        entradas.push({ nome: `${base}.xml`, conteudo: Buffer.from(nota.xml, "utf8") });
      } catch (err) {
        const mensagem = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `ZIP de notas: NF-e ${item.numero} (boleto ${item.cobrancaBoletoId}) não incluída: ${mensagem}`,
        );
        pendencias.push(`NF-e ${item.numero} (boleto ${item.cobrancaBoletoId}): ${mensagem}`);
      }
    }

    // NF-e por idnota (Fase 59, D-16): uma unica leitura em lote no Athos para todas as notas pedidas.
    if (idnotas.length > 0) {
      let lidas: Awaited<ReturnType<AthosService["buscarNfesParaDownload"]>> | null = null;
      try {
        lidas = await this.athosService.buscarNfesParaDownload(idnotas);
      } catch (err) {
        const mensagem = err instanceof Error ? err.message : String(err);
        this.logger.warn(`ZIP de notas: leitura das NF-e por idnota falhou: ${mensagem}`);
        for (const idnota of idnotas) pendencias.push(`NF-e idnota ${idnota}: ${mensagem}`);
      }
      if (lidas) {
        const porId = new Map(lidas.map((l) => [l.idnota, l]));
        for (const idnota of idnotas) {
          const nota = porId.get(idnota);
          if (!nota) {
            pendencias.push(`NF-e idnota ${idnota}: não encontrada.`);
            continue;
          }
          const numero = nota.numero ?? String(idnota);
          if (nota.xml === null || nota.xml.trim() === "") {
            pendencias.push(`NF-e ${numero}: XML indisponível (nenhum XML salvo).`);
            continue;
          }
          const base = reservarBase(`NF-e-${sanearNomeArquivo(numero)}`);
          baseUnica = base;
          let pdf: Buffer | null = null;
          try {
            pdf = await this.danfePdfService.gerarDanfe({ xml: nota.xml, cancelada: nota.cancelada });
          } catch (err) {
            this.logger.warn(
              `ZIP de notas: DANFE da NF-e idnota ${idnota} falhou: ${err instanceof Error ? err.message : String(err)}`,
            );
            pendencias.push(`NF-e ${numero}: PDF não pôde ser gerado; o XML foi incluído.`);
          }
          if (pdf) entradas.push({ nome: `${base}.pdf`, conteudo: pdf });
          // XML exatamente como veio do Athos.
          entradas.push({ nome: `${base}.xml`, conteudo: Buffer.from(nota.xml, "utf8") });
        }
      }
    }

    if (entradas.length === 0) {
      throw new NotFoundException("Nenhum arquivo disponível para as notas selecionadas.");
    }

    if (pendencias.length > 0) {
      const texto = ["Itens não incluídos neste arquivo", "", ...pendencias.map((p) => `- ${p}`), ""].join("\n");
      entradas.push({ nome: "LEIA-ME.txt", conteudo: Buffer.from(texto, "utf8") });
    }

    this.logger.log(
      `ZIP de notas gerado: ${nfseIds.length} NFS-e e ${nfe.length + idnotas.length} NF-e pedidas, ${entradas.length} arquivos, ${pendencias.length} pendências.`,
    );

    const zip = criarZipStore(entradas);
    const nomeArquivo =
      total === 1 && baseUnica ? `${baseUnica}.zip` : `notas-fiscais-${hojeSaoPaulo()}.zip`;
    return { zip, nomeArquivo };
  }

  private async baixarXmlDoLink(link: string, id: number, numero: string): Promise<Buffer> {
    let bruto: Buffer;
    try {
      const resp = await axios.get<ArrayBuffer>(link, {
        responseType: "arraybuffer",
        timeout: TIMEOUT_DOWNLOAD_XML_MS,
        maxContentLength: TAMANHO_MAXIMO_XML_BYTES,
      });
      bruto = Buffer.from(resp.data);
    } catch (err) {
      const e = err as ErroAxiosLike;
      const status = e?.response?.status;
      if (status === 404 || status === 410) {
        throw new NotFoundException(
          `XML indisponível para a NFS-e ${numero}: o arquivo salvo não existe mais.`,
        );
      }
      // Log so com id e mensagem do erro; nunca o conteudo do arquivo nem a URL.
      this.logger.warn(
        `Download do XML da NFS-e ${id} falhou: ${e?.message ?? String(err)}`,
      );
      throw new BadGatewayException("Não foi possível baixar o XML salvo agora. Tente novamente.");
    }

    const inicio = inicioParaInspecao(bruto);
    if (inicio.startsWith("%PDF-")) {
      throw new NotFoundException(
        `XML indisponível para a NFS-e ${numero}: a nota só tem o PDF do provedor antigo (iiBrasil).`,
      );
    }
    const minusculo = inicio.toLowerCase();
    if (minusculo.startsWith("<!doctype html") || minusculo.startsWith("<html") || !inicio.startsWith("<")) {
      throw new NotFoundException(
        `XML indisponível para a NFS-e ${numero}: o link salvo não devolve XML.`,
      );
    }

    // Bytes originais, sem reconverter.
    return bruto;
  }
}
