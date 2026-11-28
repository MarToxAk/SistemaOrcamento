/**
 * Formatadores puros pt-BR da area de propostas (Fase 55). Sem imports e so com sintaxe apagavel pelo type
 * stripping do Node (sem enum nem namespace), para a checagem executavel importar o modulo direto.
 *
 * O navegador NAO calcula preco (D-02): estas funcoes so formatam o texto que o servidor devolveu e traduzem
 * flags do servidor em estado de tela (`podeEditar`, `linhaEstado`).
 */

const SEM_VALOR = "—";

interface DecimalTexto {
  negativo: boolean;
  inteiro: string;
  fracao: string;
}

/** Le um decimal em texto ("-3.45", "10", "0.250"). Invalido ou vazio = null. Sem ponto flutuante. */
function lerDecimal(texto: unknown): DecimalTexto | null {
  if (typeof texto !== "string") return null;
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(texto.trim());
  if (!m) return null;
  return { negativo: m[1] === "-", inteiro: m[2], fracao: m[3] ?? "" };
}

/** Arredonda half-up (sobre o modulo) para `casas` casas usando BigInt; devolve inteiro e fracao em texto. */
function arredondar(d: DecimalTexto, casas: number): { negativo: boolean; inteiro: string; fracao: string } {
  const fracao = d.fracao.padEnd(casas + 1, "0");
  const escala = 10n ** BigInt(casas);
  let valor = BigInt(d.inteiro) * escala + BigInt(fracao.slice(0, casas) || "0");
  if (Number(fracao[casas] ?? "0") >= 5) valor += 1n;
  const inteiro = (valor / escala).toString();
  const resto = (valor % escala).toString().padStart(casas, "0");
  // Zero arredondado nunca leva sinal ("-0,0%" confunde).
  const negativo = d.negativo && valor !== 0n;
  return { negativo, inteiro, fracao: casas > 0 ? resto : "" };
}

function agruparMilhares(inteiro: string): string {
  return inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** "3.85" = "R$ 3,85"; "1234567.89" = "R$ 1.234.567,89"; "-3.45" = "-R$ 3,45"; vazio, invalido ou ausente = "—". */
export function formatarDinheiro(texto: string | null | undefined): string {
  const d = lerDecimal(texto);
  if (!d) return SEM_VALOR;
  const r = arredondar(d, 2);
  return `${r.negativo ? "-" : ""}R$ ${agruparMilhares(r.inteiro)},${r.fracao}`;
}

/** "2.000" = "2"; "1.500" = "1,5"; "0.250" = "0,25"; invalido = "—". Mostra o texto do servidor sem zeros finais. */
export function formatarQuantidade(texto: string): string {
  const d = lerDecimal(texto);
  if (!d) return SEM_VALOR;
  const fracao = d.fracao.replace(/0+$/, "");
  const inteiro = agruparMilhares(d.inteiro.replace(/^0+(?=\d)/, ""));
  const ehZero = /^0*$/.test(d.inteiro) && fracao === "";
  return `${d.negativo && !ehZero ? "-" : ""}${inteiro}${fracao ? `,${fracao}` : ""}`;
}

/**
 * Margem como markup sobre o custo, (preco - custo) / custo (D-27 revisado). Half-up para 1 casa:
 * "350.000" = "350,0%"; "-3.333" = "-3,3%"; "0.000" = "0,0%"; null (sem custo) ou invalido = "—".
 */
export function formatarMargem(texto: string | null): string {
  const d = lerDecimal(texto);
  if (!d) return SEM_VALOR;
  const r = arredondar(d, 1);
  return `${r.negativo ? "-" : ""}${agruparMilhares(r.inteiro)},${r.fracao}%`;
}

/** Verdadeiro so para decimal em texto maior que zero ("15.600"); null, vazio, zero, negativo ou invalido = falso. */
export function temCusto(custoUnitario: string | null | undefined): boolean {
  const d = lerDecimal(custoUnitario);
  if (!d) return false;
  return /[1-9]/.test(d.inteiro) || /[1-9]/.test(d.fracao) ? !d.negativo : false;
}

export type TipoAjusteTela = "NENHUM" | "VALOR" | "MARGEM";

/**
 * Tipos de ajuste oferecidos no seletor, em ordem fixa; MARGEM so quando o item tem custo (D-31). PERCENTUAL nao
 * e mais oferecido (Fase 56): so existe como rotulo somente leitura de item legado.
 */
export function tiposDeAjuste(custoUnitario: string | null | undefined): TipoAjusteTela[] {
  const base: TipoAjusteTela[] = ["NENHUM", "VALOR"];
  return temCusto(custoUnitario) ? [...base, "MARGEM"] : base;
}

/** Rotulo do tipo de ajuste; PERCENTUAL e somente leitura (item legado, fora do seletor). Desconhecido volta como veio. */
export function rotuloAjuste(tipo: string): string {
  switch (tipo) {
    case "NENHUM":
      return "Nenhum";
    case "PERCENTUAL":
      return "Percentual % (legado)";
    case "VALOR":
      return "Preço final R$";
    case "MARGEM":
      return "Margem %";
    default:
      return tipo;
  }
}

/** Rotulo de exibicao do status; status desconhecido volta como veio. */
export function rotuloStatus(status: string): string {
  switch (status) {
    case "RASCUNHO":
      return "Rascunho";
    case "LANCANDO":
      return "Lançando";
    case "ENVIADA":
      return "Enviada";
    case "FECHADA":
      return "Fechada";
    case "CANCELADA":
      return "Cancelada";
    default:
      return status;
  }
}

/** Classes Bootstrap de cor do badge por status; status desconhecido = neutra. */
export function classeStatus(status: string): string {
  switch (status) {
    case "RASCUNHO":
      return "bg-secondary";
    case "LANCANDO":
      return "bg-warning text-dark";
    case "ENVIADA":
      return "bg-primary";
    case "FECHADA":
      return "bg-success";
    case "CANCELADA":
      return "bg-danger";
    default:
      return "bg-light text-dark border";
  }
}

/** Mensagem de erro do corpo da API: prefere `mensagem`, depois `error`, depois o padrao. */
export function mensagemDeErro(corpo: unknown, padrao: string): string {
  if (corpo === null || typeof corpo !== "object") return padrao;
  const c = corpo as { mensagem?: unknown; error?: unknown };
  if (typeof c.mensagem === "string" && c.mensagem.trim() !== "") return c.mensagem;
  if (typeof c.error === "string" && c.error.trim() !== "") return c.error;
  return padrao;
}

/** Montagem so e permitida em RASCUNHO, texto exato (D-08). Qualquer outra coisa = somente leitura. */
export function podeEditar(status: string | null | undefined): boolean {
  return status === "RASCUNHO";
}

/** Item avulso (sem produto do Athos): a flag do servidor ou o `idproduto` nulo. */
export function ehItemAvulso(item: { avulso?: boolean | null; idproduto?: number | null }): boolean {
  return item.avulso === true || item.idproduto === null;
}

/** Codigo exibido na tabela: o `idproduto` como texto, ou "—" para item avulso. */
export function codigoItem(item: { avulso?: boolean | null; idproduto?: number | null }): string {
  if (ehItemAvulso(item) || item.idproduto === undefined) return SEM_VALOR;
  return String(item.idproduto);
}

/**
 * Aviso dos itens que "Aplicar margem em todos" nao tocou por falta de custo, em pt-BR:
 * "2 itens pulados por falta de custo: linha 2 (Caneta), linha 5 (Papel)". Lista vazia ou invalida = "".
 */
export function resumoPulados(pulados: unknown): string {
  if (!Array.isArray(pulados)) return "";
  const validos = pulados.filter(
    (p): p is { sequencia: number; nome: string } =>
      p !== null &&
      typeof p === "object" &&
      Number.isInteger((p as { sequencia?: unknown }).sequencia) &&
      typeof (p as { nome?: unknown }).nome === "string",
  );
  if (validos.length === 0) return "";
  const n = validos.length;
  const cabecalho = `${n} ${n === 1 ? "item pulado" : "itens pulados"} por falta de custo`;
  return `${cabecalho}: ${validos.map((p) => `linha ${p.sequencia} (${p.nome})`).join(", ")}`;
}

/**
 * Apresentacao da linha do item. A decisao vem do servidor (`abaixoDoCusto`, calculada por `calcularMargem`, e
 * `semPreco`); esta funcao NAO compara preco, custo ou margem e nunca indica bloqueio (D-13): so destaca.
 * `abaixoDoCusto` tem prioridade sobre `semPreco`.
 */
export function linhaEstado(item: {
  abaixoDoCusto?: boolean | null;
  semPreco?: boolean | null;
}): { classe: string; alerta: string | null } {
  if (item.abaixoDoCusto === true) {
    return { classe: "table-danger", alerta: "Preço abaixo do custo" };
  }
  if (item.semPreco === true) {
    return { classe: "table-warning", alerta: "Sem preço: informe o preço final ou aplique a margem" };
  }
  return { classe: "", alerta: null };
}

/**
 * Habilitacao do botao que lanca a proposta no Athos (acao one-way, D-07): exige a ciencia do operador, o
 * nome do assinante com ao menos um caractere nao espaco e nenhuma chamada pendente (sem duplo disparo).
 */
export function podeGerar(entrada: { ciencia: boolean; assinanteNome: string; pendente: boolean }): boolean {
  return (
    entrada.ciencia === true &&
    typeof entrada.assinanteNome === "string" &&
    entrada.assinanteNome.trim().length > 0 &&
    entrada.pendente === false
  );
}

/**
 * Acoes que a tela oferece por status, na ordem de exibicao. "gerar" (one-way) so existe em RASCUNHO; "pdf" so
 * quando o servidor informa PDF disponivel; status desconhecido ou fora do formato exato = nenhuma acao.
 */
export function acoesDisponiveis(status: string | null | undefined, pdfDisponivel: boolean): string[] {
  const pdf = pdfDisponivel === true ? ["pdf"] : [];
  switch (status) {
    case "RASCUNHO":
      return ["previa", "gerar", "cancelar"];
    case "LANCANDO":
      return ["recuperar"];
    case "ENVIADA":
      return [...pdf, "duplicar", "fechar", "cancelar"];
    case "FECHADA":
    case "CANCELADA":
      return [...pdf, "duplicar"];
    default:
      return [];
  }
}
