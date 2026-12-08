import { Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { QuotesPdfStorageService } from "../quotes/quotes-pdf-storage.service";
import { PEDIDO_COMPRA_TEMPLATE } from "./cotacao-pedido-pdf.template";
import { montarContextoPedido, nomeObjetoPedido } from "./cotacao-pedido-pdf.util";
import { formatarNumeroPedido } from "./cotacao-numero.util";
import { CotacaoError } from "./cotacoes.errors";
import type { PedidoLinha, PedidoSnapshot } from "./pedido-compra.service";

interface RegistroPedidoPdf {
  id: string;
  numeroPedido: number;
  itens: unknown;
  snapshot: unknown;
  pdfObjectName: string | null;
}

function nomeDoErro(erro: unknown): string {
  return erro instanceof Error ? erro.name : "ErroDesconhecido";
}

/**
 * PDF do pedido de compra (Fase 61, plano 61-19, D-15 e D-18). Renderizado SOMENTE do snapshot e das linhas
 * gravados no pedido, com o mesmo Handlebars endurecido e o mesmo Chromium da proposta (QuotesPdfStorageService),
 * entao um PDF regerado e identico ao emitido. Fica no bucket em cotacoes/pedidos/PC-NNNN.pdf. Nada vai para o Athos.
 */
@Injectable()
export class CotacaoPedidoPdfService {
  private readonly logger = new Logger(CotacaoPedidoPdfService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: QuotesPdfStorageService,
  ) {}

  /** Gera o PDF do pedido a partir do snapshot gravado; nada e armazenado. */
  async renderizar(pedidoId: string): Promise<Buffer> {
    return this.renderizarRegistro(await this.carregar(pedidoId));
  }

  /**
   * Gera e guarda o PDF no bucket e grava pdfObjectName. Falha de render ou de storage e registrada (id e nome do
   * erro apenas) e devolve { armazenado: false } sem lancar: um problema de PDF nunca derruba quem chama.
   */
  async gerarEArmazenar(pedidoId: string): Promise<{ armazenado: boolean; objectName?: string }> {
    try {
      const registro = await this.carregar(pedidoId);
      const buffer = await this.renderizarRegistro(registro);
      const objectName = nomeObjetoPedido(registro.numeroPedido);
      await this.storage.armazenarPdf(objectName, buffer);
      await this.prisma.pedidoCompra.update({ where: { id: pedidoId }, data: { pdfObjectName: objectName } });
      return { armazenado: true, objectName };
    } catch (erro) {
      this.logger.warn(`PDF do pedido ${pedidoId} nao armazenado (${nomeDoErro(erro)})`);
      return { armazenado: false };
    }
  }

  /**
   * Devolve o PDF guardado quando existe no bucket; senao renderiza de novo do snapshot, tenta guardar (falha
   * ignorada) e devolve o Buffer. Pedido cancelado tambem baixa.
   */
  async obterPdf(pedidoId: string): Promise<Buffer> {
    const registro = await this.carregar(pedidoId);

    if (registro.pdfObjectName) {
      try {
        if (await this.storage.objectExists(registro.pdfObjectName)) {
          return await this.storage.downloadObjectBuffer(registro.pdfObjectName);
        }
      } catch (erro) {
        this.logger.warn(`Leitura do PDF do pedido ${pedidoId} falhou, regerando (${nomeDoErro(erro)})`);
      }
    }

    let buffer: Buffer;
    try {
      buffer = await this.renderizarRegistro(registro);
    } catch (erro) {
      this.logger.error(`Render do PDF do pedido ${pedidoId} falhou (${nomeDoErro(erro)})`);
      throw new ServiceUnavailableException("Nao foi possivel gerar o PDF do pedido de compra agora. Tente novamente.");
    }

    try {
      const objectName = nomeObjetoPedido(registro.numeroPedido);
      await this.storage.armazenarPdf(objectName, buffer);
      await this.prisma.pedidoCompra.update({ where: { id: pedidoId }, data: { pdfObjectName: objectName } });
    } catch (erro) {
      this.logger.warn(`PDF do pedido ${pedidoId} regerado mas nao armazenado (${nomeDoErro(erro)})`);
    }
    return buffer;
  }

  private async renderizarRegistro(registro: RegistroPedidoPdf): Promise<Buffer> {
    const snapshot = registro.snapshot as PedidoSnapshot;
    const itens = Array.isArray(registro.itens) ? (registro.itens as PedidoLinha[]) : [];

    let logoDataUri: string | undefined;
    try {
      logoDataUri = await this.storage.resolveLogoDataUri(snapshot.loja?.logoUrl);
    } catch {
      logoDataUri = undefined; // sem logo, nunca erro
    }

    const contexto = montarContextoPedido({ snapshot, itens }, new Date(), logoDataUri);
    const html = this.storage.renderHtmlFromSource(PEDIDO_COMPRA_TEMPLATE, contexto as unknown as Record<string, unknown>);
    return this.storage.renderPdfMultipagina(html, {
      rodape: `Pedido de compra ${formatarNumeroPedido(registro.numeroPedido)}`,
    });
  }

  private async carregar(pedidoId: string): Promise<RegistroPedidoPdf> {
    const registro = (await this.prisma.pedidoCompra.findUnique({ where: { id: pedidoId } })) as RegistroPedidoPdf | null;
    if (!registro) {
      throw new CotacaoError("PEDIDO_NAO_ENCONTRADO", "Pedido de compra nao encontrado.", 404);
    }
    return registro;
  }
}
