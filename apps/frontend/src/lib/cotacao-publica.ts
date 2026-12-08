// Fase 61 (plano 61-08, D-17): tipos, textos fixos e helpers puros da pagina publica de cotacao do fornecedor.
// IMPORTANTE: este modulo e importado pelo Client Component (cotacao-fornecedor.tsx), pela pagina servidor e pelo
// script checar-cotacao-publica.mjs (type stripping). Por isso NAO pode importar nada de servidor (cliente HTTP do
// backend, process.env, node:*). So tipos, constantes e funcoes puras.

export type ItemPublico = {
  codigo: string;
  nome: string;
  /** Texto decimal curto ("10", "2.5"). */
  quantidade: string;
  unidade: string | null;
  /** Resposta anterior DO PROPRIO fornecedor ("12,50"), ou null. */
  preco: string | null;
  prazoDias: number | null;
  observacao: string | null;
};

/** Espelho do contrato publico do backend (GET /cotacao/publica/:token). */
export type CotacaoPublicaView =
  | { estado: "ABERTA"; numero: string; fornecedorNome: string; expiraEm: string; itens: ItemPublico[] }
  | { estado: "INDISPONIVEL" };

/** Estado resolvido no servidor e entregue ao Client Component. */
export type EstadoPaginaCotacao =
  | { tipo: "ABERTA"; numero: string; fornecedorNome: string; expiraEm: string; itens: ItemPublico[] }
  | { tipo: "ENVIADA"; numero: string; fornecedorNome: string; expiraEm: string; itens: ItemPublico[] }
  | { tipo: "INDISPONIVEL" }
  | { tipo: "ERRO" };

export type ValoresItem = { preco: string; prazoDias: string; observacao: string };
export type ValoresFormulario = Record<string, ValoresItem>;

export type ItemEnvio = { codigo: string; preco: string; prazoDias?: string; observacao?: string };
export type CorpoEnvio = { itens: ItemEnvio[] };

export type ErroItemPublico = { item: string; mensagem: string };

export const TEXTO_INDISPONIVEL =
  "Este link não está mais disponível. Ele pode ter expirado, sido substituído ou a cotação já foi encerrada. Fale com a loja para receber um novo.";
export const TEXTO_ERRO_CARREGAMENTO = "Não foi possível abrir a cotação agora. Tente de novo em instantes.";
export const TEXTO_PRECO_INVALIDO = "Informe o preço unitário só com números, vírgula ou ponto (ex.: 12,50)";
export const TEXTO_SEM_PRECO = "Preencha o preço de pelo menos um item antes de enviar.";

const TEXTO_ERRO_REDE =
  "Não foi possível enviar os preços. Verifique sua conexão e tente de novo. O que você digitou foi mantido.";
const TEXTO_ERRO_SERVIDOR = "Não foi possível registrar os preços agora. Tente de novo em instantes.";
const TEXTO_ERRO_LIMITE = "Muitas tentativas em pouco tempo. Aguarde um minuto e tente de novo.";

export function textoSalvo(dataLimite: string): string {
  return `Preços enviados. Se precisar corrigir, abra este mesmo link de novo e envie outra vez até ${dataLimite}.`;
}

/** Valores iniciais do formulario a partir da resposta anterior do proprio fornecedor. */
export function valoresIniciais(itens: ItemPublico[]): ValoresFormulario {
  const valores: ValoresFormulario = {};
  for (const i of itens) {
    valores[i.codigo] = {
      preco: i.preco ?? "",
      prazoDias: i.prazoDias === null || i.prazoDias === undefined ? "" : String(i.prazoDias),
      observacao: i.observacao ?? "",
    };
  }
  return valores;
}

/**
 * Monta o corpo do envio so com os campos tipados: codigo, preco, prazoDias e observacao. Apara os textos, descarta
 * itens com preco, prazo e observacao vazios e mantem o preco como foi digitado (virgula ou ponto): quem interpreta
 * e o validador do backend. Nunca inclui nenhum outro campo.
 */
export function montarCorpoEnvio(valores: ValoresFormulario): CorpoEnvio {
  const itens: ItemEnvio[] = [];
  for (const [codigo, v] of Object.entries(valores)) {
    const preco = (v?.preco ?? "").trim();
    const prazoDias = (v?.prazoDias ?? "").trim();
    const observacao = (v?.observacao ?? "").trim();
    if (preco === "" && prazoDias === "" && observacao === "") continue;
    const item: ItemEnvio = { codigo, preco };
    if (prazoDias !== "") item.prazoDias = prazoDias;
    if (observacao !== "") item.observacao = observacao;
    itens.push(item);
  }
  return { itens };
}

/** Quantos itens tem preco preenchido (o botao so faz sentido com pelo menos um). */
export function contarPreenchidos(valores: ValoresFormulario): number {
  return Object.values(valores).filter((v) => (v?.preco ?? "").trim() !== "").length;
}

/** "08/12/2026" no fuso de Sao Paulo; texto vazio se a data for invalida. */
export function dataLimiteTexto(isoExpira: string): string {
  const d = new Date(isoExpira);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

/** Mensagem de erro do envio: "rede" usa o texto de conexao; 429 pede para aguardar; o resto e erro de servidor. */
export function mensagemErroEnvio(motivo: "rede" | number): string {
  if (motivo === "rede") return TEXTO_ERRO_REDE;
  if (motivo === 429) return TEXTO_ERRO_LIMITE;
  return TEXTO_ERRO_SERVIDOR;
}

/** Erros 422 do backend por codigo de item (a primeira mensagem de cada item). */
export function errosPorItem(erros: unknown): Record<string, string> {
  const saida: Record<string, string> = {};
  if (!Array.isArray(erros)) return saida;
  for (const e of erros) {
    if (e && typeof e === "object" && typeof (e as ErroItemPublico).item === "string" && typeof (e as ErroItemPublico).mensagem === "string") {
      const { item, mensagem } = e as ErroItemPublico;
      if (!(item in saida)) saida[item] = mensagem;
    }
  }
  return saida;
}

/** Quantidade para exibir: "2.5" vira "2,5". */
export function quantidadeTexto(quantidade: string, unidade: string | null): string {
  const q = quantidade.replace(".", ",");
  return unidade ? `${q} ${unidade}` : q;
}
