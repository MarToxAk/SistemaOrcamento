/**
 * Regra pura de vinculo NFS-e importada -> titulo do Contas a Receber (Fase 60, decisao 6a do CONTEXT).
 *
 * "Automatico quando houver UMA unica combinacao cliente (CPF/CNPJ do tomador -> cliente Athos) +
 * valor (tolerancia R$2,00) + data proxima; nos demais casos gerar sugestao para o usuario confirmar."
 * "Data proxima" = ate 30 dias entre o dia da nota (Sao Paulo, UTC-3) e a data do titulo
 * (dataemissao do titulo quando existir, senao datavencimento).
 *
 * Um vinculo errado libera o portao de nota do boleto, entao a regra e estrita: so e automatico com
 * UM cliente e UM titulo candidato. Casamento 1 nota para 1 titulo. Funcao pura, sem Nest/Prisma.
 */

export const TOLERANCIA_VALOR_VINCULO = 2.0;
export const JANELA_DIAS_VINCULO = 30;
export const MAX_SUGESTOES_POR_NOTA = 5;

export type MotivoVinculo = "unico" | "varios_titulos" | "varios_clientes" | "data_distante";

export interface TituloCandidato {
  idcontareceber: number;
  idcliente: number;
  valor: number;
  /** AAAA-MM-DD */
  datavencimento: string;
  /** AAAA-MM-DD ou null */
  dataemissao: string | null;
}

export interface NotaParaVinculo {
  valor: number;
  dataEmissao: Date;
}

export type DecisaoVinculo =
  | { tipo: "automatico"; titulo: TituloCandidato }
  | { tipo: "sugestoes"; motivo: Exclude<MotivoVinculo, "unico">; titulos: TituloCandidato[] }
  | { tipo: "nenhum" };

const MS_DIA = 24 * 60 * 60 * 1000;

function centavos(valor: number): number {
  return Math.round(valor * 100);
}

/** Dia (AAAA-MM-DD) em Sao Paulo (UTC-3 fixo, sem horario de verao desde 2019). */
function diaSaoPaulo(data: Date): string {
  return new Date(data.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function diaParaMs(dia: string): number {
  return Date.parse(`${dia.slice(0, 10)}T00:00:00.000Z`);
}

interface Pontuado {
  titulo: TituloCandidato;
  dias: number;
  difCentavos: number;
}

export function classificarVinculo(
  nota: NotaParaVinculo,
  clientesIdentificados: number[],
  titulos: TituloCandidato[],
): DecisaoVinculo {
  const clientes = [...new Set(clientesIdentificados)];
  if (clientes.length === 0) return { tipo: "nenhum" };

  const toleranciaCentavos = centavos(TOLERANCIA_VALOR_VINCULO);
  const notaCentavos = centavos(nota.valor);
  const notaMs = diaParaMs(diaSaoPaulo(nota.dataEmissao));

  const casando: Pontuado[] = [];
  for (const titulo of titulos) {
    if (!clientes.includes(titulo.idcliente)) continue;
    const difCentavos = Math.abs(centavos(titulo.valor) - notaCentavos);
    if (difCentavos > toleranciaCentavos) continue;
    const dataTitulo = titulo.dataemissao || titulo.datavencimento;
    const tituloMs = diaParaMs(dataTitulo);
    if (!Number.isFinite(tituloMs)) continue;
    casando.push({ titulo, dias: Math.round(Math.abs(tituloMs - notaMs) / MS_DIA), difCentavos });
  }
  if (casando.length === 0) return { tipo: "nenhum" };

  const ordenar = (lista: Pontuado[]): TituloCandidato[] =>
    [...lista]
      .sort(
        (a, b) =>
          a.dias - b.dias || a.difCentavos - b.difCentavos || a.titulo.idcontareceber - b.titulo.idcontareceber,
      )
      .slice(0, MAX_SUGESTOES_POR_NOTA)
      .map((p) => p.titulo);

  const naJanela = casando.filter((p) => p.dias <= JANELA_DIAS_VINCULO);

  if (clientes.length > 1) {
    return { tipo: "sugestoes", motivo: "varios_clientes", titulos: ordenar(naJanela.length > 0 ? naJanela : casando) };
  }
  if (naJanela.length === 1) return { tipo: "automatico", titulo: naJanela[0].titulo };
  if (naJanela.length > 1) return { tipo: "sugestoes", motivo: "varios_titulos", titulos: ordenar(naJanela) };
  return { tipo: "sugestoes", motivo: "data_distante", titulos: ordenar(casando) };
}
