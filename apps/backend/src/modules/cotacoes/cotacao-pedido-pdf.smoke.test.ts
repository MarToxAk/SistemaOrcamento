/**
 * Fase 61 (plano 61-19): smoke com Chromium REAL do PDF do pedido de compra.
 * Habilitado so com RUN_PUPPETEER_SMOKE=1 (precisa do Chromium do Puppeteer instalado); sem a variavel a suite e
 * reportada como ignorada. Nao usa bucket nem rede.
 */
import { QuotesPdfStorageService } from "../quotes/quotes-pdf-storage.service";
import { PEDIDO_COMPRA_TEMPLATE } from "./cotacao-pedido-pdf.template";
import { montarContextoPedido } from "./cotacao-pedido-pdf.util";
import type { PedidoLinha, PedidoSnapshot } from "./pedido-compra.service";

function linhas(quantidade: number): PedidoLinha[] {
  return Array.from({ length: quantidade }, (_, i) => ({
    itemCodigo: `I${String(i + 1).padStart(2, "0")}`,
    nome: `Produto de teste numero ${i + 1} com uma descricao razoavelmente longa para o item`,
    unidade: "UN",
    quantidade: "3.000",
    precoUnitario: "12.3400",
    totalCentavos: "3702",
  }));
}

const SNAPSHOT: PedidoSnapshot = {
  versao: 1,
  numero: "PC-0001",
  cotacaoNumero: "C-0007",
  geradoEm: "2026-12-05T15:00:00.000Z",
  loja: {
    nome: "Empresa Teste Papelaria Ltda",
    cnpj: "00.000.000/0001-91",
    endereco: "Rua de Teste, 10 - Cidade Teste/SP",
    telefones: "",
    email: "",
    logoUrl: "",
  },
  fornecedor: { codigo: "F01", nome: "Fornecedor de Teste", documento: "12345678000199" },
};

function contarPaginas(pdf: Buffer): number {
  return (pdf.toString("latin1").match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
}

const smoke = process.env.RUN_PUPPETEER_SMOKE === "1" ? describe : describe.skip;

smoke("PDF do pedido de compra (smoke real com Chromium)", () => {
  jest.setTimeout(60000);

  const storage = new QuotesPdfStorageService({ get: () => undefined } as never, {} as never);

  async function renderizar(quantidadeItens: number): Promise<Buffer> {
    const contexto = montarContextoPedido({ snapshot: SNAPSHOT, itens: linhas(quantidadeItens) });
    const html = storage.renderHtmlFromSource(PEDIDO_COMPRA_TEMPLATE, contexto as unknown as Record<string, unknown>);
    return storage.renderPdfMultipagina(html, { rodape: "Pedido de compra PC-0001" });
  }

  it("3 itens geram um PDF valido com pelo menos uma pagina", async () => {
    const pdf = await renderizar(3);
    expect(pdf.subarray(0, 4).toString("latin1")).toBe("%PDF");
    expect(contarPaginas(pdf)).toBeGreaterThanOrEqual(1);
  });

  it("80 itens geram um PDF valido com varias paginas", async () => {
    const pdf = await renderizar(80);
    expect(pdf.subarray(0, 4).toString("latin1")).toBe("%PDF");
    expect(contarPaginas(pdf)).toBeGreaterThanOrEqual(2);
  });
});
