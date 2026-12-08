/**
 * Regras puras da matriz de revisao item x fornecedor (Fase 61, plano 61-14; D-06, D-08, D-09, COT-05). O plano 61-21
 * renderiza estas estruturas. O navegador NAO calcula preco: so organiza os payloads do servidor, decide quais acoes
 * cada resposta permite (o servidor continua sendo a autoridade) e monta o texto do alerta com os valores do servidor.
 */
import { formatarDiferenca, formatarPrecoTexto } from "./precos";
import type { AlertaPreco, CelulaMatriz, LinhaMatriz, RespostaCotacao, UltimoPrecoItem } from "./tipos-respostas";

interface ItemMatriz {
  id: string;
  codigo: string;
  nome: string;
  unidade: string | null;
  quantidade: string;
}

interface FornecedorMatriz {
  id: string;
  codigo: string;
  nome: string;
}

export interface EntradaMatriz {
  itens: ReadonlyArray<ItemMatriz>;
  fornecedores: ReadonlyArray<FornecedorMatriz>;
  respostas: ReadonlyArray<RespostaCotacao>;
  /** Payload de GET ultimos-precos (opcional: sem ele nao ha ultimo preco nem alerta). */
  ultimos?: { itens: ReadonlyArray<UltimoPrecoItem>; alertas: ReadonlyArray<AlertaPreco> } | null;
}

/**
 * Uma linha por item (ordem dos itens) com uma celula por fornecedor (ordem dos fornecedores). Codigos de item ou
 * fornecedor desconhecidos nas respostas sao ignorados. Havendo mais de uma resposta para o mesmo par, vale a ultima
 * da lista (o servidor garante uma so por par).
 */
export function montarMatriz(entrada: EntradaMatriz): LinhaMatriz[] {
  const codigosItem = new Set(entrada.itens.map((i) => i.codigo));
  const codigosFornecedor = new Set(entrada.fornecedores.map((f) => f.codigo));
  const porPar = new Map<string, RespostaCotacao>();
  for (const r of entrada.respostas) {
    if (!codigosItem.has(r.itemCodigo) || !codigosFornecedor.has(r.fornecedorCodigo)) continue;
    porPar.set(`${r.itemCodigo}|${r.fornecedorCodigo}`, r);
  }
  const alertaPorResposta = new Map<string, AlertaPreco>();
  for (const a of entrada.ultimos?.alertas ?? []) alertaPorResposta.set(a.respostaId, a);
  const ultimoPorItem = new Map<string, UltimoPrecoItem>();
  for (const u of entrada.ultimos?.itens ?? []) ultimoPorItem.set(u.itemCodigo, u);

  return entrada.itens.map((item) => ({
    item,
    ultimo: ultimoPorItem.get(item.codigo) ?? null,
    celulas: entrada.fornecedores.map((fornecedor) => {
      const r = porPar.get(`${item.codigo}|${fornecedor.codigo}`);
      const celula: CelulaMatriz = r
        ? {
            respostaId: r.id,
            precoUnitario: r.precoUnitario,
            prazoDias: r.prazoDias,
            observacao: r.observacao,
            situacao: r.situacao,
            origem: r.origem,
            alerta: alertaPorResposta.get(r.id) ?? null,
          }
        : { situacao: "SEM_RESPOSTA" };
      return { fornecedor, celula };
    }),
  }));
}

export interface AcoesDaResposta {
  aceitar: boolean;
  descartar: boolean;
  editar: boolean;
  /** Celula vazia: o operador pode digitar um preco. */
  digitar: boolean;
}

const NENHUMA: AcoesDaResposta = { aceitar: false, descartar: false, editar: false, digitar: false };

/** Quais acoes a celula permite. So RASCUNHO e ABERTA aceitam mudanca; em qualquer outro status nada e permitido. */
export function acaoDaResposta(statusCotacao: string | null | undefined, situacao: string | null | undefined): AcoesDaResposta {
  if (statusCotacao !== "RASCUNHO" && statusCotacao !== "ABERTA") return { ...NENHUMA };
  switch (situacao) {
    case "PENDENTE":
      return { aceitar: true, descartar: true, editar: true, digitar: false };
    case "ACEITA":
      return { aceitar: false, descartar: true, editar: true, digitar: false };
    case "DESCARTADA":
      return { aceitar: true, descartar: false, editar: true, digitar: false };
    case "SEM_RESPOSTA":
      return { aceitar: false, descartar: false, editar: false, digitar: true };
    default:
      return { ...NENHUMA };
  }
}

/** Mesmo que `acaoDaResposta` (nome usado na descricao do plano). */
export const acoesDaResposta = acaoDaResposta;

function dataBrasileira(dia: string | null | undefined): string {
  const m = typeof dia === "string" ? /^(\d{4})-(\d{2})-(\d{2})/.exec(dia) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

export interface EntradaAlerta {
  precoCotado?: string | null;
  ultimoPreco: string | null | undefined;
  ultimaUnidade?: string | null;
  ultimaFonte?: string | null;
  ultimaData?: string | null;
  diferencaPercentual?: string | null;
}

/** "Mais caro que o último pago (R$ 12,00 / UN, NF-e, 05/11/2026): +4,2%" com os valores do servidor. */
export function textoAlerta(alerta: EntradaAlerta): string {
  const partes: string[] = [formatarPrecoTexto(alerta.ultimoPreco)];
  const unidade = alerta.ultimaUnidade?.trim();
  if (unidade) partes[0] = `${partes[0]} / ${unidade}`;
  const fonte = alerta.ultimaFonte === "nfe" ? "NF-e" : alerta.ultimaFonte === "athos" ? "Athos" : "";
  if (fonte) partes.push(fonte);
  const data = dataBrasileira(alerta.ultimaData);
  if (data) partes.push(data);
  const diferenca = formatarDiferenca(alerta.diferencaPercentual);
  return `Mais caro que o último pago (${partes.join(", ")})${diferenca ? `: ${diferenca}` : ""}`;
}
