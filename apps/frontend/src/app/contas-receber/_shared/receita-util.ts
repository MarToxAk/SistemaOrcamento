// Funcoes puras da revisao de vinculos (nota -> titulo) e do status da busca na Receita (Fase 60, plano 60-06).
// Sem imports: o Node (type stripping) executa este arquivo em scripts/checar-receita.mjs, entao so ha
// sintaxe TypeScript apagavel aqui. Toda leitura de corpo de resposta e defensiva (unknown, sem excecao).

export type AcaoSugestao = "confirmar" | "rejeitar" | "desfazer";

export interface SugestaoVinculoItem {
  id: number;
  status: string;
  motivo: string | null;
  criadoEm: string | null;
  idclienteAthos: number | null;
  nomeCliente: string | null;
  nota: {
    id: number;
    numero: string | null;
    valor: number | null;
    dataEmissao: string | null;
    tomadorNome: string | null;
    tomadorDocumento: string | null;
  };
  titulo: {
    idcontareceber: number;
    valor: number | null;
    vencimento: string | null;
  };
}

export interface StatusNfeBusca {
  esperaAte: Date | null;
  novas: number;
  pendentesCiencia: number;
  falhou: boolean;
}

export interface StatusBuscaReceita {
  emAndamento: boolean;
  jobAtivo: boolean;
  sugestoesPendentes: number;
  ultimaExecucaoEm: Date | null;
  novas: number;
  atualizadas: number;
  /** Texto interno do erro: nunca e exibido na tela (so "A última tentativa falhou."). */
  ultimoErro: string | null;
  vinculadas: number;
  nfe: StatusNfeBusca | null;
}

export interface MensagemAcao {
  tipo: "sucesso" | "erro";
  texto: string;
}

const FUSO = "America/Sao_Paulo";
const MAX_MENSAGEM_409 = 200;

// ---------- leitura defensiva ----------

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function lerInteiro(valor: unknown): number | null {
  return typeof valor === "number" && Number.isInteger(valor) ? valor : null;
}

function lerNumero(valor: unknown): number | null {
  return typeof valor === "number" && Number.isFinite(valor) ? valor : null;
}

function lerTextoOuNulo(valor: unknown): string | null {
  return typeof valor === "string" && valor.length > 0 ? valor : null;
}

/** Inteiro nao negativo; numero fracionario e truncado, qualquer outra coisa vira 0. */
function lerContagem(valor: unknown): number {
  return typeof valor === "number" && Number.isFinite(valor) && valor > 0 ? Math.trunc(valor) : 0;
}

function lerDataOuNulo(valor: unknown): Date | null {
  if (typeof valor !== "string" || valor === "") return null;
  const data = new Date(valor);
  return Number.isNaN(data.getTime()) ? null : data;
}

// ---------- formatacao (pt-BR, fuso de Sao Paulo) ----------

function partesSaoPaulo(data: Date): Record<string, string> {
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
  for (const parte of partes) mapa[parte.type] = parte.value;
  return mapa;
}

function dataCurta(valor: string | null): string | null {
  if (!valor) return null;
  // Vencimento do titulo vem como AAAA-MM-DD (sem hora): reformatar o texto evita deslocar o dia pelo fuso.
  const puro = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (puro) return `${puro[3]}/${puro[2]}/${puro[1]}`;
  const data = lerDataOuNulo(valor);
  if (!data) return null;
  const p = partesSaoPaulo(data);
  return `${p.day}/${p.month}/${p.year}`;
}

function dataHora(data: Date): string {
  const p = partesSaoPaulo(data);
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

function horaMinuto(data: Date): string {
  const p = partesSaoPaulo(data);
  return `${p.hour}:${p.minute}`;
}

function moeda(valor: number): string {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/ /g, " ");
}

function plural(n: number, singular: string, pluralTexto: string): string {
  return n === 1 ? singular : pluralTexto;
}

// ---------- sugestoes de vinculo ----------

function normalizarSugestao(bruto: unknown): SugestaoVinculoItem | null {
  if (!ehObjeto(bruto)) return null;
  const id = lerInteiro(bruto.id);
  const status = typeof bruto.status === "string" ? bruto.status : null;
  if (id === null || status === null) return null;
  const nota = bruto.nota;
  const titulo = bruto.titulo;
  if (!ehObjeto(nota) || !ehObjeto(titulo)) return null;
  const notaId = lerInteiro(nota.id);
  const idcontareceber = lerInteiro(titulo.idcontareceber);
  if (notaId === null || idcontareceber === null) return null;
  return {
    id,
    status,
    motivo: lerTextoOuNulo(bruto.motivo),
    criadoEm: lerTextoOuNulo(bruto.criadoEm),
    idclienteAthos: lerInteiro(bruto.idclienteAthos),
    nomeCliente: lerTextoOuNulo(bruto.nomeCliente),
    nota: {
      id: notaId,
      numero: lerTextoOuNulo(nota.numero),
      valor: lerNumero(nota.valor),
      dataEmissao: lerTextoOuNulo(nota.dataEmissao),
      tomadorNome: lerTextoOuNulo(nota.tomadorNome),
      tomadorDocumento: lerTextoOuNulo(nota.tomadorDocumento),
    },
    titulo: {
      idcontareceber,
      valor: lerNumero(titulo.valor),
      vencimento: lerTextoOuNulo(titulo.vencimento),
    },
  };
}

/** Aceita `{ itens: [...] }`; qualquer outra forma, ou item malformado, vira lista vazia / e descartado. */
export function normalizarSugestoes(corpo: unknown): SugestaoVinculoItem[] {
  if (!ehObjeto(corpo) || !Array.isArray(corpo.itens)) return [];
  const itens: SugestaoVinculoItem[] = [];
  for (const bruto of corpo.itens) {
    const item = normalizarSugestao(bruto);
    if (item) itens.push(item);
  }
  return itens;
}

export function textoMotivo(motivo: string | null | undefined): string {
  switch (motivo) {
    case "unico":
      return "Único candidato";
    case "varios_titulos":
      return "Vários títulos com valor parecido";
    case "varios_clientes":
      return "Documento em mais de um cadastro";
    case "data_distante":
      return "Valor confere, mas a data está distante";
    default:
      return "Revisar manualmente";
  }
}

/** Diferenca absoluta entre nota e titulo, em reais, calculada em centavos inteiros. 0 se faltar algum valor. */
export function diferencaValor(item: SugestaoVinculoItem): number {
  const nota = item.nota.valor;
  const titulo = item.titulo.valor;
  if (nota === null || titulo === null) return 0;
  return Math.abs(Math.round(nota * 100) - Math.round(titulo * 100)) / 100;
}

export function descricaoSugestao(item: SugestaoVinculoItem): string {
  const numero = item.nota.numero ? ` ${item.nota.numero}` : "";
  const emissao = dataCurta(item.nota.dataEmissao);
  const valorNota = item.nota.valor !== null ? ` (${moeda(item.nota.valor)})` : "";
  const nota = `NFS-e${numero}${emissao ? ` de ${emissao}` : ""}${valorNota}`;

  const detalhes: string[] = [];
  if (item.titulo.valor !== null) detalhes.push(moeda(item.titulo.valor));
  const vencimento = dataCurta(item.titulo.vencimento);
  if (vencimento) detalhes.push(`vence ${vencimento}`);
  const titulo = `título ${item.titulo.idcontareceber}${detalhes.length > 0 ? ` (${detalhes.join(", ")})` : ""}`;

  return `${nota} para o ${titulo}`;
}

const SUCESSO_ACAO: Record<AcaoSugestao, string> = {
  confirmar: "Nota vinculada ao título.",
  rejeitar: "Sugestão descartada.",
  desfazer: "Vínculo desfeito.",
};

/** Mensagem de tela para a resposta do POST de confirmar, rejeitar ou desfazer. */
export function mensagemAcaoSugestao(acao: AcaoSugestao, statusHttp: number, corpo: unknown): MensagemAcao {
  if (statusHttp >= 200 && statusHttp < 300) {
    return { tipo: "sucesso", texto: SUCESSO_ACAO[acao] ?? "Ação concluída." };
  }
  if (statusHttp === 404) {
    return { tipo: "erro", texto: "Sugestão não encontrada. A lista foi atualizada." };
  }
  if (statusHttp === 409) {
    const mensagem = ehObjeto(corpo) && typeof corpo.message === "string" ? corpo.message.trim() : "";
    if (mensagem !== "" && mensagem.length <= MAX_MENSAGEM_409) {
      return { tipo: "erro", texto: mensagem };
    }
    return { tipo: "erro", texto: "A situação mudou. A lista foi atualizada." };
  }
  return { tipo: "erro", texto: `Não foi possível concluir a ação (HTTP ${statusHttp}).` };
}

// ---------- status da busca ----------

function normalizarStatusNfe(bruto: unknown): StatusNfeBusca | null {
  if (!ehObjeto(bruto)) return null;
  const resumo = ehObjeto(bruto.resumo) ? bruto.resumo : {};
  return {
    esperaAte: lerDataOuNulo(bruto.esperaAte),
    novas: lerContagem(resumo.entradasCriadas),
    pendentesCiencia: lerContagem(resumo.resumosPendentesCiencia),
    falhou: lerTextoOuNulo(bruto.ultimoErro) !== null,
  };
}

/** Le o corpo de GET buscar-receita/status. Corpo que nao e um objeto de status devolve null. */
export function normalizarStatusBusca(corpo: unknown): StatusBuscaReceita | null {
  if (!ehObjeto(corpo)) return null;
  if (typeof corpo.emAndamento !== "boolean" || typeof corpo.jobAtivo !== "boolean") return null;

  const adn = ehObjeto(corpo.adn) ? corpo.adn : null;
  const vinculo = ehObjeto(corpo.vinculo) ? corpo.vinculo : null;
  const resumoAdn = adn && ehObjeto(adn.resumo) ? adn.resumo : {};
  const resumoVinculo = vinculo && ehObjeto(vinculo.resumo) ? vinculo.resumo : {};

  const ultimoErro = lerTextoOuNulo(adn?.ultimoErro) ?? lerTextoOuNulo(vinculo?.ultimoErro);
  return {
    emAndamento: corpo.emAndamento,
    jobAtivo: corpo.jobAtivo,
    sugestoesPendentes: lerContagem(corpo.sugestoesPendentes),
    ultimaExecucaoEm: lerDataOuNulo(adn?.ultimaExecucaoEm) ?? lerDataOuNulo(vinculo?.ultimaExecucaoEm),
    novas: lerContagem(resumoAdn.prestadorCriadas),
    atualizadas: lerContagem(resumoAdn.prestadorAtualizadas),
    ultimoErro: ultimoErro === null ? null : ultimoErro.slice(0, 300),
    vinculadas: lerContagem(resumoVinculo.vinculadas),
    nfe: normalizarStatusNfe(corpo.nfe),
  };
}

function trechoNfe(nfe: StatusNfeBusca, agora: number): string {
  let texto = "";
  if (nfe.novas > 0) texto += ` NF-e: ${nfe.novas} ${plural(nfe.novas, "nova", "novas")}.`;
  if (nfe.esperaAte !== null && nfe.esperaAte.getTime() > agora) {
    texto += ` NF-e: nova consulta liberada às ${horaMinuto(nfe.esperaAte)}.`;
  }
  if (nfe.falhou) texto += " A última consulta de NF-e falhou.";
  return texto;
}

/** Linha unica de status da busca na Receita. Nunca imprime o texto interno de erro. */
export function linhaStatusBusca(status: StatusBuscaReceita, agora: number = Date.now()): string {
  let linha: string;
  if (status.ultimaExecucaoEm === null) {
    linha = "Ainda não houve busca na Receita.";
  } else {
    linha =
      `Última busca: ${dataHora(status.ultimaExecucaoEm)} — ` +
      `${status.novas} ${plural(status.novas, "nova", "novas")}, ` +
      `${status.atualizadas} ${plural(status.atualizadas, "atualizada", "atualizadas")}.`;
  }
  if (status.sugestoesPendentes > 0) {
    linha += ` ${status.sugestoesPendentes} ${plural(status.sugestoesPendentes, "sugestão", "sugestões")} para revisar.`;
  }
  if (status.jobAtivo) linha += " Busca automática diária ativa.";
  if (status.emAndamento) linha += " Busca em andamento...";
  if (status.ultimoErro !== null) linha += " A última tentativa falhou.";
  if (status.nfe !== null) linha += trechoNfe(status.nfe, agora);
  return linha;
}
