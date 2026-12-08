/**
 * Servico do PDF do pedido de compra (Fase 61, plano 61-19). O QuotesPdfStorageService e REAL no render do HTML
 * (renderHtmlFromSource: Handlebars endurecido, instancia por render, sem helpers, escape ligado); o Chromium e o
 * bucket sao substituidos por espioes, entao nenhum navegador, MinIO ou rede entra no teste.
 */
import { ServiceUnavailableException } from "@nestjs/common";

import { QuotesPdfStorageService } from "../quotes/quotes-pdf-storage.service";
import { PEDIDO_COMPRA_TEMPLATE } from "./cotacao-pedido-pdf.template";
import { montarContextoPedido } from "./cotacao-pedido-pdf.util";
import { CotacaoPedidoPdfService } from "./cotacao-pedido-pdf.service";
import type { PedidoLinha, PedidoSnapshot } from "./pedido-compra.service";

const PDF = Buffer.from("%PDF-1.4 teste");
const ID = "11111111-1111-4111-8111-111111111111";

function snapshot(nomeFornecedor = "Alfa Papeis"): PedidoSnapshot {
  return {
    versao: 1,
    numero: "PC-0001",
    cotacaoNumero: "C-0007",
    geradoEm: "2026-12-05T15:00:00.000Z",
    loja: {
      nome: "Papelaria Exemplo Ltda",
      cnpj: "11.222.333/0001-81",
      endereco: "Rua das Flores, 10 - Centro",
      telefones: "(12) 3333-4444",
      email: "compras@exemplo.test",
      logoUrl: "https://exemplo.test/logo.png",
    },
    fornecedor: { codigo: "F01", nome: nomeFornecedor, documento: "12345678000199" },
  };
}

const LINHAS: PedidoLinha[] = [
  { itemCodigo: "I01", nome: "Papel sulfite A4 500fls", unidade: "RESMA", quantidade: "10.000", precoUnitario: "24.00", totalCentavos: "24000" },
  { itemCodigo: "I03", nome: "Grampo 26/6", unidade: "CX", quantidade: "2.500", precoUnitario: "4.00", totalCentavos: "1000" },
];

function registro(extra: Record<string, unknown> = {}) {
  return {
    id: ID,
    numeroPedido: 1,
    itens: LINHAS,
    snapshot: snapshot(),
    pdfObjectName: null as string | null,
    canceladoEm: null,
    ...extra,
  };
}

describe("CotacaoPedidoPdfService (61-19)", () => {
  let storage: QuotesPdfStorageService;
  let prisma: { pedidoCompra: { findUnique: jest.Mock; update: jest.Mock } };
  let servico: CotacaoPedidoPdfService;
  let html: string[];
  let ordem: string[];

  beforeEach(() => {
    storage = new QuotesPdfStorageService({ get: () => undefined } as never, {} as never);
    html = [];
    ordem = [];
    jest.spyOn(storage, "resolveLogoDataUri").mockResolvedValue("data:image/png;base64,AAAA");
    jest.spyOn(storage, "renderPdfMultipagina").mockImplementation(async (h) => {
      ordem.push("render");
      html.push(h);
      return PDF;
    });
    jest.spyOn(storage, "armazenarPdf").mockImplementation(async (nome) => {
      ordem.push(`armazenar:${nome}`);
      return { objectName: nome };
    });
    jest.spyOn(storage, "objectExists").mockResolvedValue(false);
    jest.spyOn(storage, "downloadObjectBuffer").mockResolvedValue(Buffer.from("%PDF-armazenado"));
    prisma = { pedidoCompra: { findUnique: jest.fn().mockResolvedValue(registro()), update: jest.fn().mockResolvedValue({}) } };
    servico = new CotacaoPedidoPdfService(prisma as never, storage);
  });

  afterEach(() => jest.restoreAllMocks());

  it("renderizar: monta o HTML do snapshot, passa o rodape do pedido e devolve o Buffer do PDF", async () => {
    const buffer = await servico.renderizar(ID);
    expect(buffer.subarray(0, 4).toString("latin1")).toBe("%PDF");
    expect(storage.renderPdfMultipagina).toHaveBeenCalledWith(expect.any(String), { rodape: "Pedido de compra PC-0001" });
    expect(html[0]).toContain("PC-0001");
    expect(html[0]).toContain("Alfa Papeis");
    expect(html[0]).toContain("R$ 250,00");
    expect(storage.armazenarPdf).not.toHaveBeenCalled();
  });

  it("renderizar resolve o logo pelo logoUrl do snapshot; falha no logo significa sem logo, nunca erro", async () => {
    await servico.renderizar(ID);
    expect(storage.resolveLogoDataUri).toHaveBeenCalledWith("https://exemplo.test/logo.png");
    expect(html[0]).toContain('class="head__logo"');

    (storage.resolveLogoDataUri as jest.Mock).mockRejectedValueOnce(new Error("rede"));
    await expect(servico.renderizar(ID)).resolves.toBe(PDF);
    expect(html[1]).not.toContain("head__logo\" src");
    expect(html[1]).not.toMatch(/<img/);
  });

  it("pedido inexistente: 404 PEDIDO_NAO_ENCONTRADO", async () => {
    prisma.pedidoCompra.findUnique.mockResolvedValue(null);
    await expect(servico.renderizar(ID)).rejects.toMatchObject({ status: 404 });
  });

  it("gerarEArmazenar: renderiza, guarda em cotacoes/pedidos/PC-0001.pdf e grava pdfObjectName", async () => {
    const r = await servico.gerarEArmazenar(ID);
    expect(r).toEqual({ armazenado: true, objectName: "cotacoes/pedidos/PC-0001.pdf" });
    expect(ordem).toEqual(["render", "armazenar:cotacoes/pedidos/PC-0001.pdf"]);
    expect(prisma.pedidoCompra.update).toHaveBeenCalledWith({
      where: { id: ID },
      data: { pdfObjectName: "cotacoes/pedidos/PC-0001.pdf" },
    });
  });

  it("gerarEArmazenar: falha de render, de storage ou de banco devolve armazenado:false sem lancar nem vazar texto", async () => {
    const aviso = jest.spyOn((servico as unknown as { logger: { warn: (m: string) => void } }).logger, "warn").mockImplementation(() => undefined);

    (storage.renderPdfMultipagina as jest.Mock).mockRejectedValueOnce(new Error("chromium caiu com Alfa Papeis 12345678000199"));
    await expect(servico.gerarEArmazenar(ID)).resolves.toEqual({ armazenado: false });

    (storage.armazenarPdf as jest.Mock).mockRejectedValueOnce(new Error("bucket fora"));
    await expect(servico.gerarEArmazenar(ID)).resolves.toEqual({ armazenado: false });

    prisma.pedidoCompra.update.mockRejectedValueOnce(new Error("db"));
    await expect(servico.gerarEArmazenar(ID)).resolves.toEqual({ armazenado: false });

    prisma.pedidoCompra.findUnique.mockResolvedValueOnce(null);
    await expect(servico.gerarEArmazenar(ID)).resolves.toEqual({ armazenado: false });

    const registrado = aviso.mock.calls.map((c) => c[0]).join("\n");
    expect(registrado).toContain(ID);
    expect(registrado).toContain("Error");
    expect(registrado).not.toMatch(/chromium caiu|Alfa Papeis|12345678000199|bucket fora/);
  });

  it("obterPdf reutiliza o objeto guardado quando existe no bucket (sem render)", async () => {
    prisma.pedidoCompra.findUnique.mockResolvedValue(registro({ pdfObjectName: "cotacoes/pedidos/PC-0001.pdf" }));
    (storage.objectExists as jest.Mock).mockResolvedValue(true);
    const buffer = await servico.obterPdf(ID);
    expect(buffer.toString()).toBe("%PDF-armazenado");
    expect(storage.downloadObjectBuffer).toHaveBeenCalledWith("cotacoes/pedidos/PC-0001.pdf");
    expect(storage.renderPdfMultipagina).not.toHaveBeenCalled();
  });

  it("obterPdf regera do snapshot quando o objeto sumiu (ou nunca foi guardado) e tenta guardar de novo", async () => {
    prisma.pedidoCompra.findUnique.mockResolvedValue(registro({ pdfObjectName: "cotacoes/pedidos/PC-0001.pdf" }));
    (storage.objectExists as jest.Mock).mockResolvedValue(false);
    await expect(servico.obterPdf(ID)).resolves.toBe(PDF);
    expect(storage.renderPdfMultipagina).toHaveBeenCalledTimes(1);
    expect(storage.armazenarPdf).toHaveBeenCalledWith("cotacoes/pedidos/PC-0001.pdf", PDF);

    prisma.pedidoCompra.findUnique.mockResolvedValue(registro());
    await expect(servico.obterPdf(ID)).resolves.toBe(PDF);
    expect(storage.objectExists).toHaveBeenCalledTimes(1); // sem pdfObjectName nem consulta o bucket
    expect(storage.renderPdfMultipagina).toHaveBeenCalledTimes(2);
  });

  it("obterPdf: leitura do bucket que falha regera; storage que falha ao guardar nao impede o download", async () => {
    prisma.pedidoCompra.findUnique.mockResolvedValue(registro({ pdfObjectName: "cotacoes/pedidos/PC-0001.pdf" }));
    (storage.objectExists as jest.Mock).mockResolvedValue(true);
    (storage.downloadObjectBuffer as jest.Mock).mockRejectedValue(new Error("lido pela metade"));
    (storage.armazenarPdf as jest.Mock).mockRejectedValue(new Error("bucket fora"));
    await expect(servico.obterPdf(ID)).resolves.toBe(PDF);
  });

  it("obterPdf: pedido cancelado ainda baixa", async () => {
    prisma.pedidoCompra.findUnique.mockResolvedValue(registro({ canceladoEm: new Date("2026-12-06T10:00:00Z") }));
    await expect(servico.obterPdf(ID)).resolves.toBe(PDF);
  });

  it("obterPdf: pedido inexistente e 404; falha de render vira 503 sem detalhe interno", async () => {
    prisma.pedidoCompra.findUnique.mockResolvedValueOnce(null);
    await expect(servico.obterPdf(ID)).rejects.toMatchObject({ status: 404 });

    (storage.renderPdfMultipagina as jest.Mock).mockRejectedValueOnce(new Error("detalhe interno do chromium"));
    const erro = await servico.obterPdf(ID).catch((e) => e);
    expect(erro).toBeInstanceOf(ServiceUnavailableException);
    expect(JSON.stringify(erro.getResponse())).not.toContain("detalhe interno");
  });
});

describe("HTML do pedido de compra (template com o render endurecido real, 61-19)", () => {
  const storage = new QuotesPdfStorageService({ get: () => undefined } as never, {} as never);

  function renderizar(sobrescrever: { fornecedor?: string; linhas?: PedidoLinha[]; loja?: Partial<PedidoSnapshot["loja"]>; logo?: string } = {}) {
    const snap = snapshot(sobrescrever.fornecedor);
    snap.loja = { ...snap.loja, ...sobrescrever.loja };
    const ctx = montarContextoPedido({ snapshot: snap, itens: sobrescrever.linhas ?? LINHAS }, new Date(), sobrescrever.logo);
    return storage.renderHtmlFromSource(PEDIDO_COMPRA_TEMPLATE, ctx as unknown as Record<string, unknown>);
  }

  it("contem numero, fornecedor, cada linha e o total geral", () => {
    const html = renderizar();
    expect(html).toContain("PC-0001");
    expect(html).toContain("Alfa Papeis");
    expect(html).toContain("12.345.678/0001-99");
    expect(html).toContain("Cotação C-0007");
    expect(html).toContain("05/12/2026");
    for (const trecho of ["Papel sulfite A4 500fls", "R$ 240,00", "Grampo 26/6", "2,5", "R$ 10,00", "R$ 250,00"]) {
      expect(html).toContain(trecho);
    }
    expect(html).toContain("Papelaria Exemplo Ltda");
    expect(html).toContain("(12) 3333-4444");
  });

  it("D-18: nenhuma das palavras pagamento, prazo, entrega, condicao ou vencimento aparece", () => {
    const html = renderizar({ logo: "data:image/png;base64,AAAA" });
    expect(html).not.toMatch(/pagamento|prazo|entrega|condi[cç][aã]o|condi[cç][oõ]es|vencimento/i);
  });

  it("nenhum recurso externo: sem http, link, script nem iframe", () => {
    const html = renderizar({ logo: "data:image/png;base64,AAAA" });
    expect(html).not.toMatch(/https?:/i);
    expect(html).not.toMatch(/<link\b/i);
    expect(html).not.toMatch(/<script\b/i);
    expect(html).not.toMatch(/<iframe\b/i);
    expect(html).not.toMatch(/@import|url\(/i);
  });

  it("escapa nome de fornecedor e de item (T-61-47)", () => {
    const html = renderizar({
      fornecedor: "<script>x</script> & Papel",
      linhas: [{ ...LINHAS[0], nome: '<img src=x onerror="alert(1)"> & Cia' }],
    });
    expect(html).not.toContain("<script>x");
    expect(html).toContain("&lt;script&gt;x&lt;/script&gt; &amp; Papel");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src&#x3D;x onerror&#x3D;&quot;alert(1)&quot;&gt; &amp; Cia");
  });

  it("campo opcional da loja vazio esconde a linha (telefones, e-mail, logo)", () => {
    const completo = renderizar({ logo: "data:image/png;base64,AAAA" });
    expect(completo).toContain("compras@exemplo.test");
    expect(completo).toMatch(/<img class="head__logo"/);

    const vazio = renderizar({ loja: { telefones: "", email: "" } });
    expect(vazio).not.toContain("compras@exemplo.test");
    expect(vazio).not.toContain("(12) 3333-4444");
    expect(vazio).not.toMatch(/<img/);
  });

  it("o template recusa helper desconhecido (render endurecido, knownHelpersOnly)", () => {
    expect(() => storage.renderHtmlFromSource("{{#each x}}{{upper y}}{{/each}}", { x: [{ y: "a" }] })).toThrow();
  });
});
