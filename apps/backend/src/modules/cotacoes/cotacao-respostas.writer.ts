/**
 * Gravador unico das respostas de fornecedor (Fase 61, D-06): CSV, xlsx, link publico e digitacao manual passam
 * por aqui. Regra de revisao: linha nova entra PENDENTE (ACEITA para MANUAL, porque o operador digitando o preco
 * ja e a revisao); linha alterada volta para a mesma situacao inicial; linha identica nao e gravada (uma ACEITA
 * continua ACEITA).
 */
import { CotacaoError } from "./cotacoes.errors";
import { decidirUpsert } from "./cotacao-respostas.util";
import type { LinhaValida } from "./cotacao-respostas.util";

export type OrigemResposta = "CSV" | "XLSX" | "LINK" | "MANUAL";

export const MAX_LINHAS_POR_GRAVACAO = 200;

export interface EntradaGravacao {
  linhas: LinhaValida[];
  origem: OrigemResposta;
  importacaoId?: string | null;
}

export interface ResultadoGravacao {
  criadas: number;
  atualizadas: number;
  mantidas: number;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Cliente transacional do Prisma (ou o fake dos testes): so os delegates que o gravador usa. */
export interface ClienteRespostas {
  cotacaoResposta: {
    findMany(args: any): Promise<any[]>;
    create(args: any): Promise<any>;
    update(args: any): Promise<any>;
  };
}

export function situacaoInicial(origem: OrigemResposta): "PENDENTE" | "ACEITA" {
  return origem === "MANUAL" ? "ACEITA" : "PENDENTE";
}

export async function gravarRespostas(tx: ClienteRespostas, entrada: EntradaGravacao): Promise<ResultadoGravacao> {
  const { linhas, origem } = entrada;
  const resultado: ResultadoGravacao = { criadas: 0, atualizadas: 0, mantidas: 0 };
  if (linhas.length === 0) return resultado;
  if (linhas.length > MAX_LINHAS_POR_GRAVACAO) {
    throw new CotacaoError(
      "ARQUIVO_INVALIDO",
      `Não é possível gravar mais de ${MAX_LINHAS_POR_GRAVACAO} respostas de uma vez.`,
      422,
    );
  }

  const situacao = situacaoInicial(origem);
  const itemIds = [...new Set(linhas.map((l) => l.cotacaoItemId))];
  const fornecedorIds = [...new Set(linhas.map((l) => l.cotacaoFornecedorId))];
  const existentes = await tx.cotacaoResposta.findMany({
    where: { cotacaoItemId: { in: itemIds }, cotacaoFornecedorId: { in: fornecedorIds } },
  });
  const porPar = new Map<string, any>(existentes.map((e) => [`${e.cotacaoItemId}|${e.cotacaoFornecedorId}`, e]));

  for (const l of linhas) {
    const chave = `${l.cotacaoItemId}|${l.cotacaoFornecedorId}`;
    const atual = porPar.get(chave) ?? null;
    const decisao = decidirUpsert(atual, l);
    const dados = {
      precoUnitario: l.precoUnitario,
      prazoDias: l.prazoDias,
      observacao: l.observacao,
      situacao,
      origem,
      importacaoId: entrada.importacaoId ?? null,
    };

    if (decisao === "criar") {
      const criada = await tx.cotacaoResposta.create({
        data: { cotacaoItemId: l.cotacaoItemId, cotacaoFornecedorId: l.cotacaoFornecedorId, ...dados },
      });
      porPar.set(chave, criada);
      resultado.criadas += 1;
    } else if (decisao === "atualizar") {
      await tx.cotacaoResposta.update({ where: { id: atual.id }, data: dados });
      resultado.atualizadas += 1;
    } else if (origem === "MANUAL" && atual.situacao !== "ACEITA") {
      // Mesmo valor digitado a mao sobre uma linha pendente ou descartada: o operador esta aceitando.
      await tx.cotacaoResposta.update({ where: { id: atual.id }, data: { situacao: "ACEITA" } });
      resultado.atualizadas += 1;
    } else {
      resultado.mantidas += 1;
    }
  }
  return resultado;
}
