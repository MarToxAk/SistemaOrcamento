/**
 * Regras puras de tela da cotacao de precos (Fase 61, plano 61-11). Sem imports e so com sintaxe apagavel pelo
 * type stripping do Node (sem enum nem namespace), para a checagem executavel importar o modulo direto.
 *
 * O navegador NAO calcula preco, quantidade total nem total (D-02): estas funcoes so traduzem o status do servidor
 * em botoes visiveis, validam o formato do texto digitado antes de gastar uma viagem e formatam texto. O servidor
 * continua sendo a autoridade (409 e 422 chegam como mensagem na tela).
 */

const FUSO = "America/Sao_Paulo";

export interface AcoesDoStatus {
  abrir: boolean;
  fechar: boolean;
  reabrir: boolean;
  cancelar: boolean;
  editarItens: boolean;
  editarFornecedores: boolean;
}

const NENHUMA_ACAO: AcoesDoStatus = {
  abrir: false,
  fechar: false,
  reabrir: false,
  cancelar: false,
  editarItens: false,
  editarFornecedores: false,
};

/** O que o operador pode fazer em cada status (D-23). Status desconhecido nao permite nada. */
export function acoesDoStatus(status: string | null | undefined): AcoesDoStatus {
  switch (status) {
    case "RASCUNHO":
      return { ...NENHUMA_ACAO, abrir: true, cancelar: true, editarItens: true, editarFornecedores: true };
    case "ABERTA":
      return { ...NENHUMA_ACAO, fechar: true, cancelar: true, editarItens: true, editarFornecedores: true };
    case "FECHADA":
      return { ...NENHUMA_ACAO, reabrir: true, cancelar: true };
    default:
      return { ...NENHUMA_ACAO };
  }
}

/** Motivo pelo qual "Abrir" esta bloqueado, ou null quando ha ao menos um item e um fornecedor. */
export function motivoNaoAbrir(contagens: { totalItens: number; totalFornecedores: number }): string | null {
  const semItens = !(contagens.totalItens > 0);
  const semFornecedores = !(contagens.totalFornecedores > 0);
  if (semItens && semFornecedores) return "Adicione pelo menos um item e um fornecedor.";
  if (semItens) return "Adicione pelo menos um item.";
  if (semFornecedores) return "Adicione pelo menos um fornecedor.";
  return null;
}

export type QuantidadeLida = { ok: true; texto: string } | { ok: false; mensagem: string };

const MILI_MAXIMO = 999_999_999_999n;

/**
 * Confere a quantidade digitada no mesmo formato do servidor: "10", "2,5", "2.5" e "1.234,5" (ponto como milhar
 * quando ha virgula ou mais de um ponto). Devolve o texto aparado e INALTERADO (o servidor normaliza). Recusa
 * vazio, zero, negativo, texto, mais de 3 casas e mais de 9 digitos inteiros. Com `permiteFracionar` false recusa
 * valor nao inteiro.
 */
export function lerQuantidadeTexto(entrada: unknown, permiteFracionar = true): QuantidadeLida {
  const recusa = (mensagem: string): QuantidadeLida => ({ ok: false, mensagem });
  if (typeof entrada !== "string") return recusa("Informe a quantidade.");
  const texto = entrada.trim();
  if (texto === "") return recusa("Informe a quantidade.");
  if (!/^[0-9.,]+$/.test(texto)) return recusa("Use apenas números positivos na quantidade.");

  let inteira: string;
  let fracao = "";
  const virgulas = texto.split(",").length - 1;
  if (virgulas > 1) return recusa("Quantidade inválida.");
  if (virgulas === 1) {
    const [esq, dir] = texto.split(",");
    if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(esq) || !/^\d+$/.test(dir)) return recusa("Quantidade inválida.");
    inteira = esq.replace(/\./g, "");
    fracao = dir;
  } else {
    const pontos = texto.split(".").length - 1;
    if (pontos === 0) {
      inteira = texto;
    } else if (pontos === 1) {
      const [esq, dir] = texto.split(".");
      if (!/^\d+$/.test(esq) || !/^\d+$/.test(dir)) return recusa("Quantidade inválida.");
      inteira = esq;
      fracao = dir;
    } else {
      if (!/^\d{1,3}(\.\d{3})+$/.test(texto)) return recusa("Quantidade inválida.");
      inteira = texto.replace(/\./g, "");
    }
  }

  if (fracao.length > 3) return recusa("A quantidade aceita no máximo 3 casas decimais.");
  const inteiraLimpa = inteira.replace(/^0+(?=\d)/, "");
  if (inteiraLimpa.length > 9) return recusa("A quantidade máxima é 999.999.999,999.");
  const mili = BigInt(inteiraLimpa) * 1000n + BigInt(fracao.padEnd(3, "0") || "0");
  if (mili <= 0n) return recusa("A quantidade deve ser maior que zero.");
  if (mili > MILI_MAXIMO) return recusa("A quantidade máxima é 999.999.999,999.");
  if (!permiteFracionar && mili % 1000n !== 0n) return recusa("Este produto só permite quantidade inteira.");
  return { ok: true, texto };
}

function partesNoFuso(data: Date): Record<string, string> {
  const partes = new Intl.DateTimeFormat("pt-BR", {
    timeZone: FUSO,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(data);
  const mapa: Record<string, string> = {};
  for (const p of partes) mapa[p.type] = p.value;
  return mapa;
}

function lerData(valor: unknown): Date | null {
  if (typeof valor !== "string" && !(valor instanceof Date)) return null;
  const data = new Date(valor);
  return Number.isNaN(data.getTime()) ? null : data;
}

/** "dd/mm/aaaa hh:mm" em America/Sao_Paulo; entrada invalida = "". */
export function dataCurta(iso: unknown): string {
  const data = lerData(iso);
  if (!data) return "";
  const p = partesNoFuso(data);
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

/** Rotulo do link do fornecedor. O token nunca entra aqui: so o estado e a validade. */
export function rotuloLink(f: { linkAtivo?: boolean | null; linkExpiraEm?: string | null }): string {
  if (!f || f.linkAtivo !== true) return "Sem link ativo";
  const data = lerData(f.linkExpiraEm);
  if (!data) return "Link ativo";
  const p = partesNoFuso(data);
  return `Link ativo até ${p.day}/${p.month}/${p.year}`;
}

/** Mensagem de erro do corpo da API: prefere `mensagem`, depois `error`, depois `message`, depois o padrao. */
export function mensagemDoErro(corpo: unknown, padrao: string): string {
  if (corpo === null || typeof corpo !== "object") return padrao;
  const c = corpo as { mensagem?: unknown; error?: unknown; message?: unknown };
  for (const valor of [c.mensagem, c.error, c.message]) {
    if (typeof valor === "string" && valor.trim() !== "") return valor;
  }
  return padrao;
}

/** Origem de uma resposta de preco em texto de tela. */
export function rotuloOrigemResposta(origem: string | null | undefined): string {
  switch (origem) {
    case "CSV":
      return "CSV";
    case "XLSX":
      return "Planilha";
    case "LINK":
      return "Pelo link";
    case "MANUAL":
      return "Digitado";
    default:
      return origem ? String(origem) : "";
  }
}

/** CPF (11 digitos) ou CNPJ (14 caracteres, inclusive o alfanumerico) formatados; qualquer outro texto fica igual. */
export function formatarDocumentoTexto(documento: string | null | undefined): string {
  if (typeof documento !== "string") return "";
  const limpo = documento.replace(/[^0-9A-Za-z]/g, "");
  if (/^\d{11}$/.test(limpo)) {
    return `${limpo.slice(0, 3)}.${limpo.slice(3, 6)}.${limpo.slice(6, 9)}-${limpo.slice(9)}`;
  }
  if (/^[0-9A-Za-z]{14}$/.test(limpo)) {
    const c = limpo.toUpperCase();
    return `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`;
  }
  return documento;
}
