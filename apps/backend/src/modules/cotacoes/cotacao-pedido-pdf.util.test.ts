import { formatarDocumento, montarContextoPedido, nomeArquivoPedido, nomeObjetoPedido } from "./cotacao-pedido-pdf.util";
import type { PedidoLinha, PedidoSnapshot } from "./pedido-compra.service";

function snapshot(extra: Partial<PedidoSnapshot> = {}): PedidoSnapshot {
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
    fornecedor: { codigo: "F01", nome: "Alfa Papeis", documento: "12345678000199" },
    ...extra,
  };
}

const LINHAS: PedidoLinha[] = [
  { itemCodigo: "I01", nome: "Papel sulfite A4 500fls", unidade: "RESMA", quantidade: "10.000", precoUnitario: "24.00", totalCentavos: "24000" },
  { itemCodigo: "I03", nome: "Grampo 26/6", unidade: null, quantidade: "2.500", precoUnitario: "4.0000", totalCentavos: "1000" },
  { itemCodigo: "I04", nome: "Fita", unidade: "UN", quantidade: "3.000", precoUnitario: "1234.5678", totalCentavos: "370370" },
];

describe("montarContextoPedido (61-19)", () => {
  it("formata numero, referencia da cotacao, loja e fornecedor do snapshot", () => {
    const ctx = montarContextoPedido({ snapshot: snapshot(), itens: LINHAS });
    expect(ctx.numero).toBe("PC-0001");
    expect(ctx.cotacaoReferencia).toBe("C-0007");
    expect(ctx.data).toBe("05/12/2026");
    expect(ctx.loja).toMatchObject({ nome: "Papelaria Exemplo Ltda", cnpj: "11.222.333/0001-81", telefones: "(12) 3333-4444" });
    expect(ctx.fornecedor).toEqual({ nome: "Alfa Papeis", documento: "12.345.678/0001-99", rotuloDocumento: "CNPJ" });
  });

  it("linhas em pt-BR: quantidade, preco unitario e total em BRL; total geral exato", () => {
    const ctx = montarContextoPedido({ snapshot: snapshot(), itens: LINHAS });
    expect(ctx.itens).toEqual([
      { sequencia: 1, nome: "Papel sulfite A4 500fls", unidade: "RESMA", quantidade: "10", precoUnitario: "R$ 24,00", total: "R$ 240,00" },
      { sequencia: 2, nome: "Grampo 26/6", unidade: "", quantidade: "2,5", precoUnitario: "R$ 4,00", total: "R$ 10,00" },
      { sequencia: 3, nome: "Fita", unidade: "UN", quantidade: "3", precoUnitario: "R$ 1.234,5678", total: "R$ 3.703,70" },
    ]);
    // 24000 + 1000 + 370370 = 395370 centavos
    expect(ctx.totalGeral).toBe("R$ 3.953,70");
  });

  it("a data fica no dia local de Brasilia: 23:30 em UTC-3 (02:30Z do dia seguinte) e 00:10 UTC-3", () => {
    expect(montarContextoPedido({ snapshot: snapshot({ geradoEm: "2026-12-06T02:30:00.000Z" }), itens: [] }).data).toBe("05/12/2026");
    expect(montarContextoPedido({ snapshot: snapshot({ geradoEm: "2026-12-06T03:10:00.000Z" }), itens: [] }).data).toBe("06/12/2026");
    expect(montarContextoPedido({ snapshot: snapshot({ geradoEm: "2026-01-01T02:59:59.000Z" }), itens: [] }).data).toBe("31/12/2025");
  });

  it("data invalida cai para o instante informado", () => {
    const agora = new Date("2026-03-10T12:00:00Z");
    expect(montarContextoPedido({ snapshot: snapshot({ geradoEm: "lixo" }), itens: [] }, agora).data).toBe("10/03/2026");
  });

  it("logo so entra quando informado; campos opcionais vazios ficam vazios", () => {
    const sem = montarContextoPedido({ snapshot: snapshot(), itens: [] });
    expect(sem.loja.logoDataUri).toBeUndefined();
    const com = montarContextoPedido({ snapshot: snapshot(), itens: [] }, new Date(), "data:image/png;base64,AAAA");
    expect(com.loja.logoDataUri).toBe("data:image/png;base64,AAAA");
    const vazio = montarContextoPedido({
      snapshot: snapshot({ loja: { nome: "X", cnpj: "", endereco: "", telefones: "", email: "", logoUrl: "" } }),
      itens: [],
    });
    expect(vazio.loja).toEqual({ nome: "X", cnpj: "", endereco: "", telefones: "", email: "" });
  });

  it("le somente o snapshot e as linhas: nenhum outro campo do pedido e tocado", () => {
    const proibido = (campo: string) => ({
      get() {
        throw new Error(`leu o campo ${campo}`);
      },
    });
    const pedido = Object.defineProperties(
      { snapshot: snapshot(), itens: LINHAS },
      {
        total: proibido("total"),
        cotacaoId: proibido("cotacaoId"),
        numeroPedido: proibido("numeroPedido"),
        canceladoEm: proibido("canceladoEm"),
        pdfObjectName: proibido("pdfObjectName"),
      },
    );
    expect(() => montarContextoPedido(pedido)).not.toThrow();
  });

  it("o contexto nao carrega chave de pagamento, entrega ou prazo (D-18)", () => {
    const chaves = JSON.stringify(Object.keys(montarContextoPedido({ snapshot: snapshot(), itens: LINHAS })));
    expect(chaves).not.toMatch(/pagamento|prazo|entrega|condicao|vencimento/i);
  });
});

describe("formatarDocumento (61-19)", () => {
  it("11 digitos viram CPF, 14 digitos viram CNPJ, com ou sem pontuacao", () => {
    expect(formatarDocumento("12345678901")).toBe("123.456.789-01");
    expect(formatarDocumento("123.456.789-01")).toBe("123.456.789-01");
    expect(formatarDocumento("12345678000199")).toBe("12.345.678/0001-99");
    expect(formatarDocumento("12.345.678/0001-99")).toBe("12.345.678/0001-99");
  });

  it("CNPJ alfanumerico e qualquer outro formato ficam como estao; vazio vira vazio", () => {
    expect(formatarDocumento("12ABC34501DE35")).toBe("12ABC34501DE35");
    expect(formatarDocumento("12.ABC.345/01DE-35")).toBe("12.ABC.345/01DE-35");
    expect(formatarDocumento("123")).toBe("123");
    expect(formatarDocumento("  ")).toBe("");
    expect(formatarDocumento(null)).toBe("");
    expect(formatarDocumento(undefined)).toBe("");
  });
});

describe("nomeObjetoPedido (61-19)", () => {
  it("monta cotacoes/pedidos/PC-NNNN.pdf a partir do inteiro, com 4 digitos", () => {
    expect(nomeObjetoPedido(1)).toBe("cotacoes/pedidos/PC-0001.pdf");
    expect(nomeObjetoPedido(42)).toBe("cotacoes/pedidos/PC-0042.pdf");
    expect(nomeObjetoPedido(12345)).toBe("cotacoes/pedidos/PC-12345.pdf");
    expect(nomeArquivoPedido(7)).toBe("PC-0007.pdf");
  });

  it("recusa valor que nao e inteiro positivo (nada de texto do usuario no caminho)", () => {
    for (const ruim of [0, -1, 1.5, Number.NaN, Number("../x")]) {
      expect(() => nomeObjetoPedido(ruim)).toThrow(RangeError);
    }
  });
});
