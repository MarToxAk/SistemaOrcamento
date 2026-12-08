/**
 * Fase 61 (plano 61-03): montagem pura do texto enviado ao fornecedor (D-13, D-15, D-18).
 *
 * Os tipos de entrada sao uma LISTA BRANCA: nao existe campo para ultimo preco pago, custo, outros
 * fornecedores nem precos de concorrentes, entao esses dados nao chegam ao fornecedor por construcao
 * (T-61-10). Valores monetarios do pedido chegam ja formatados (plano 61-10); este modulo nao calcula dinheiro.
 */

/** Limite de caracteres da mensagem de WhatsApp (folga sob o teto do canal). */
export const LIMITE_MENSAGEM_CARACTERES = 3500;
/** Limite do assunto de e-mail em uma unica linha. */
export const LIMITE_ASSUNTO_CARACTERES = 150;
const NOME_ITEM_MAX = 120;
const NOME_CURTO_MAX = 100;

export interface ItemCotacaoMensagem {
  nome: string;
  quantidade: number;
  unidade?: string | null;
}

export interface MensagemCotacaoInput {
  lojaNome: string;
  numeroCotacao: string;
  fornecedorNome: string;
  itens: ItemCotacaoMensagem[];
  linkUrl?: string | null;
  planilhaAnexada: boolean;
}

export interface ItemPedidoMensagem {
  nome: string;
  quantidade: number;
  unidade?: string | null;
  /** ja formatado, ex.: "R$ 2,50" */
  precoUnitario: string;
  /** ja formatado, ex.: "R$ 25,00" */
  totalLinha: string;
}

export interface MensagemPedidoInput {
  lojaNome: string;
  numeroPedido: string;
  fornecedorNome: string;
  itens: ItemPedidoMensagem[];
  /** ja formatado, ex.: "R$ 125,00" */
  total: string;
}

// controles C0/C1 e separadores de linha/paragrafo Unicode
// eslint-disable-next-line no-control-regex
const CONTROLES = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029]", "g");

/** Remove CR, LF e demais caracteres de controle, colapsa espacos e limita o tamanho (T-61-12). */
export function limparLinhaUnica(texto: string | null | undefined, max: number = LIMITE_ASSUNTO_CARACTERES): string {
  const limpo = String(texto ?? "")
    .replace(CONTROLES, " ")
    .replace(/\s+/g, " ")
    .trim();
  return limpo.length > max ? limpo.slice(0, max).trimEnd() : limpo;
}

/** Quantidade em pt-BR: "10", "2,5" (ate tres casas, sem zeros a direita, sem separador de milhar). */
export function formatarQuantidade(valor: number): string {
  if (!Number.isFinite(valor)) return "0";
  const texto = String(Math.round(valor * 1000) / 1000);
  // numeros muito grandes ou pequenos podem sair em notacao cientifica
  const plano = /e/i.test(texto) ? valor.toFixed(3).replace(/\.?0+$/, "") : texto;
  return plano.replace(".", ",");
}

/** Escapa &, <, >, aspas e transforma quebras de linha em <br>. */
export function textoParaHtml(texto: string): string {
  return String(texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/\r\n|\r|\n/g, "<br>");
}

function quantidadeUnidade(quantidade: number, unidade?: string | null): string {
  const un = limparLinhaUnica(unidade, 10);
  return un ? `${formatarQuantidade(quantidade)} ${un}` : formatarQuantidade(quantidade);
}

/**
 * Junta cabecalho, linhas de itens e rodape sem passar do limite. Quando nem todos os itens cabem, corta
 * em linha inteira e acrescenta a linha de continuacao (que tambem entra na conta do limite).
 */
function comporComLimite(
  cabecalho: string,
  linhas: string[],
  rodape: string,
  continuacao: (restantes: number) => string,
): string {
  const montar = (quantas: number): string => {
    const restantes = linhas.length - quantas;
    const corpo = linhas.slice(0, quantas);
    if (restantes > 0) corpo.push(continuacao(restantes));
    return [cabecalho, corpo.join("\n"), rodape].filter((parte) => parte.length > 0).join("\n\n");
  };

  if (montar(linhas.length).length <= LIMITE_MENSAGEM_CARACTERES) return montar(linhas.length);
  for (let quantas = linhas.length - 1; quantas > 0; quantas--) {
    const candidato = montar(quantas);
    if (candidato.length <= LIMITE_MENSAGEM_CARACTERES) return candidato;
  }
  return montar(0);
}

export function montarMensagemCotacao(input: MensagemCotacaoInput): string {
  const loja = limparLinhaUnica(input.lojaNome, NOME_CURTO_MAX);
  const fornecedor = limparLinhaUnica(input.fornecedorNome, NOME_CURTO_MAX);
  const numero = limparLinhaUnica(input.numeroCotacao, 30);

  const cabecalho =
    `Olá, ${fornecedor}! Aqui é da ${loja}.\n` +
    `Gostaríamos de receber o seu preço para os itens abaixo (cotação ${numero}):`;

  const linhas = input.itens.map(
    (item, i) =>
      `${i + 1}) ${limparLinhaUnica(item.nome, NOME_ITEM_MAX)} - ${quantidadeUnidade(item.quantidade, item.unidade)}`,
  );

  const partesRodape: string[] = [];
  const link = typeof input.linkUrl === "string" ? input.linkUrl.trim() : "";
  if (link) partesRodape.push(`Para informar os preços, acesse: ${link}`);
  if (input.planilhaAnexada) partesRodape.push("A planilha com os itens segue em anexo.");
  partesRodape.push("Obrigado!");

  return comporComLimite(
    cabecalho,
    linhas,
    partesRodape.join("\n"),
    (n) => `... e mais ${n} ${n === 1 ? "item" : "itens"} (veja o link ou a planilha)`,
  );
}

export function montarAssuntoCotacao(input: { lojaNome: string; numeroCotacao: string }): string {
  return limparLinhaUnica(
    `Cotação ${limparLinhaUnica(input.numeroCotacao, 30)} - ${limparLinhaUnica(input.lojaNome, NOME_CURTO_MAX)}`,
    LIMITE_ASSUNTO_CARACTERES,
  );
}

/** Pedido de compra (D-18): so itens, quantidades, precos e total; sem condicao de pagamento nem prazo de entrega. */
export function montarMensagemPedido(input: MensagemPedidoInput): string {
  const loja = limparLinhaUnica(input.lojaNome, NOME_CURTO_MAX);
  const fornecedor = limparLinhaUnica(input.fornecedorNome, NOME_CURTO_MAX);
  const numero = limparLinhaUnica(input.numeroPedido, 30);

  const cabecalho = `Olá, ${fornecedor}! Aqui é da ${loja}.\nSegue o nosso pedido de compra ${numero}:`;

  const linhas = input.itens.map(
    (item, i) =>
      `${i + 1}) ${limparLinhaUnica(item.nome, NOME_ITEM_MAX)} - ${quantidadeUnidade(item.quantidade, item.unidade)}` +
      ` x ${limparLinhaUnica(item.precoUnitario, 30)} = ${limparLinhaUnica(item.totalLinha, 30)}`,
  );

  const rodape = `Total do pedido: ${limparLinhaUnica(input.total, 30)}\nObrigado!`;

  return comporComLimite(
    cabecalho,
    linhas,
    rodape,
    (n) => `... e mais ${n} ${n === 1 ? "item" : "itens"} (lista completa no pedido)`,
  );
}

export function montarAssuntoPedido(input: { lojaNome: string; numeroPedido: string }): string {
  return limparLinhaUnica(
    `Pedido de compra ${limparLinhaUnica(input.numeroPedido, 30)} - ${limparLinhaUnica(input.lojaNome, NOME_CURTO_MAX)}`,
    LIMITE_ASSUNTO_CARACTERES,
  );
}
