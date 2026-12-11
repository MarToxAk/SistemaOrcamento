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

/**
 * Preco unitario (ate 3 casas, D-01/D-03a): half-up no 3o decimal e mostra 2 casas quando o 3o e zero, senao 3.
 * "3.456" = "R$ 3,456"; "3.500" = "R$ 3,50"; "1234.5" = "R$ 1.234,50"; "-3.456" = "-R$ 3,456"; vazio, invalido ou ausente = "—".
 * Totais continuam em `formatarDinheiro` (2 casas).
 */
export function formatarPrecoUnitario(texto: string | null | undefined): string {
  const d = lerDecimal(texto);
  if (!d) return SEM_VALOR;
  const r = arredondar(d, 3);
  const fracao = r.fracao.endsWith("0") ? r.fracao.slice(0, 2) : r.fracao;
  return `${r.negativo ? "-" : ""}R$ ${agruparMilhares(r.inteiro)},${fracao}`;
}

/**
 * Valida o campo "preco final" digitado (virgula ou ponto, ate 7 inteiros e 3 casas, maior que zero) e devolve o
 * numero para enviar ao servidor, ou a mensagem de erro em pt-BR. O navegador nao calcula preco.
 */
export function lerPrecoFinal(texto: string): { valor: number } | { erro: string } {
  const limpo = typeof texto === "string" ? texto.trim().replace(",", ".") : "";
  if (!/^\d{1,7}(\.\d{1,3})?$/.test(limpo)) return { erro: "Preço inválido (até 3 casas decimais)." };
  const valor = Number(limpo);
  if (!(valor > 0)) return { erro: "O preço final deve ser maior que zero." };
  return { valor };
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
 * Numero do orcamento do Athos digitado (quick 261211-eo9): 1 a 10 digitos, de 1 a 2147483647 (int4).
 * Devolve `{ numero }` ou `{ erro }` em pt-BR. So digitos: "12,5", "1e3" e "00" sao recusados.
 */
export function lerNumeroOrcamento(texto: string): { numero: number } | { erro: string } {
  const t = String(texto ?? "").trim();
  if (t === "") return { erro: "Informe o número do orçamento do Athos." };
  const invalido = { erro: "Use somente números, de 1 a 2147483647 (ex.: 12345)." };
  if (!/^[0-9]{1,10}$/.test(t)) return invalido;
  if (t.length > 1 && t.startsWith("0")) return invalido;
  const n = Number(t);
  if (!Number.isSafeInteger(n) || n < 1 || n > 2147483647) return invalido;
  return { numero: n };
}

/**
 * Linhas do resumo mostrado depois de importar um orcamento do Athos, em pt-BR. Tolerante a entrada malformada
 * (devolve []). Itens avulsos sao agrupados por motivo.
 */
export function resumoImportacaoOrcamento(resumo: unknown): string[] {
  if (resumo === null || typeof resumo !== "object") return [];
  const r = resumo as {
    idorcamento?: unknown;
    itensImportados?: unknown;
    avulsos?: unknown;
    clienteDefinido?: unknown;
    orcamentoCancelado?: unknown;
  };
  if (!Number.isInteger(r.itensImportados) || !Number.isInteger(r.idorcamento)) return [];
  const n = r.itensImportados as number;
  const linhas: string[] = [
    `${n} ${n === 1 ? "item importado" : "itens importados"} do orçamento nº ${String(r.idorcamento)}.`,
  ];

  const avulsos = Array.isArray(r.avulsos)
    ? r.avulsos.filter(
        (a): a is { sequenciaOrcamento: number; nome: string; motivo: string } =>
          a !== null &&
          typeof a === "object" &&
          Number.isInteger((a as { sequenciaOrcamento?: unknown }).sequenciaOrcamento) &&
          typeof (a as { nome?: unknown }).nome === "string",
      )
    : [];
  const grupos: Array<[string, string]> = [
    ["PRODUTO_INDISPONIVEL", "o produto está inativo ou fora do cadastro do Athos"],
    ["QUANTIDADE_FRACIONADA", "o produto não aceita a quantidade fracionada do orçamento"],
  ];
  for (const [motivo, porque] of grupos) {
    const doGrupo = avulsos.filter((a) => a.motivo === motivo);
    if (doGrupo.length === 0) continue;
    const total = doGrupo.length;
    const lista = doGrupo.map((a) => `linha ${a.sequenciaOrcamento} (${a.nome})`).join(", ");
    linhas.push(
      `${total} ${total === 1 ? "item entrou como item avulso" : "itens entraram como item avulso"} porque ${porque}: ${lista}`,
    );
  }

  if (r.clienteDefinido === true) linhas.push("Cliente do orçamento definido na proposta.");
  if (r.orcamentoCancelado === true) linhas.push("Atenção: este orçamento está cancelado no Athos.");
  return linhas;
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
 * Numero exibido da proposta: o numero proprio ("P-0001", pronto do servidor) ou, em proposta legada sem numero
 * proprio, o numero do orcamento do Athos como texto. Sem nenhum dos dois = null (rascunho).
 */
export function numeroDaProposta(proposta: {
  numeroExibicao?: string | null;
  idorcamentoAthos?: number | null;
}): string | null {
  const proprio = proposta?.numeroExibicao;
  if (typeof proprio === "string" && proprio.trim() !== "") return proprio.trim();
  const athos = proposta?.idorcamentoAthos;
  if (typeof athos === "number" && Number.isInteger(athos)) return String(athos);
  return null;
}

/**
 * Decisao visual da assinatura ICP-Brasil (Fase 57, D-02, D-08, D-09, D-10). Os textos vem prontos do servidor; aqui so
 * se decide o que mostrar. `assinada` so e verdadeira com `pdfAssinado === true` (sem esse campo, cai em
 * `assinatura.assinado === true`). `aviso` e o aviso de vencimento do certificado (vale com PDF assinado ou nao).
 * `informacao` e o motivo de o PDF nao estar assinado e nunca aparece quando ele esta. Entrada ausente ou de tipo
 * errado (backend antigo) devolve tudo vazio e nunca lanca.
 */
export function estadoVisualAssinatura(proposta: unknown): {
  assinada: boolean;
  aviso: string | null;
  informacao: string | null;
} {
  const vazio = { assinada: false, aviso: null, informacao: null };
  if (proposta === null || typeof proposta !== "object") return vazio;
  const { pdfAssinado, assinatura } = proposta as { pdfAssinado?: unknown; assinatura?: unknown };
  const detalhe = (assinatura !== null && typeof assinatura === "object" ? assinatura : {}) as {
    assinado?: unknown;
    motivo?: unknown;
    avisoCertificado?: unknown;
  };
  const assinada = pdfAssinado === undefined ? detalhe.assinado === true : pdfAssinado === true;
  return {
    assinada,
    aviso: textoPreenchido(detalhe.avisoCertificado),
    informacao: assinada ? null : textoPreenchido(detalhe.motivo),
  };
}

function textoPreenchido(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const limpo = valor.trim();
  return limpo === "" ? null : limpo;
}

/**
 * Nome do cliente da proposta: o digitado (`clienteOverride.razaoSocial`) vence; senao a razao social do Athos,
 * senao o nome fantasia. Texto vazio ou so de espacos conta como ausente. Sem nome = null.
 */
export function nomeClienteProposta(proposta: {
  cliente?: { razaoSocial?: string | null; nomeFantasia?: string | null } | null;
  clienteOverride?: { razaoSocial?: string | null } | null;
}): string | null {
  return (
    textoPreenchido(proposta?.clienteOverride?.razaoSocial) ??
    textoPreenchido(proposta?.cliente?.razaoSocial) ??
    textoPreenchido(proposta?.cliente?.nomeFantasia)
  );
}

/**
 * O que falta para gerar, em frases pt-BR e na ordem do servidor (cliente, itens, linhas sem preco). Lista vazia =
 * pode gerar. E so explicacao: quem decide e o servidor, que recusa o mesmo.
 */
export function bloqueiosParaGerar(entrada: {
  itens: ReadonlyArray<{ sequencia: number; semPreco?: boolean | null }>;
  clienteNome: string | null | undefined;
}): string[] {
  const bloqueios: string[] = [];
  if (textoPreenchido(entrada?.clienteNome) === null) {
    bloqueios.push("Informe o cliente da proposta (do Athos ou digitado).");
  }
  const itens = Array.isArray(entrada?.itens) ? entrada.itens : [];
  if (itens.length === 0) {
    bloqueios.push("Adicione pelo menos um item.");
  }
  const semPreco = itens.filter((i) => i?.semPreco === true).map((i) => i.sequencia);
  if (semPreco.length > 0) {
    bloqueios.push(
      `Itens sem preço: ${semPreco.length === 1 ? "linha" : "linhas"} ${semPreco.join(", ")}. Informe o preço final ou aplique a margem.`,
    );
  }
  return bloqueios;
}

/**
 * Habilitacao do botao que gera a proposta (acao one-way, D-07): exige a ciencia do operador, o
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
 * Habilitacao do botao que lanca a proposta no Athos (acao one-way e opcional): exige a ciencia do operador e
 * nenhuma chamada pendente (sem duplo disparo). Se o lancamento e possivel quem decide e o servidor.
 */
export function podeLancar(entrada: { ciencia: boolean; pendente: boolean }): boolean {
  return entrada.ciencia === true && entrada.pendente === false;
}

/** Estado da proposta que muda as acoes de uma proposta ENVIADA (so existe a partir da Fase 56). */
export interface OpcoesAcoes {
  /** A proposta ja tem orcamento no Athos: "lancar" some. */
  jaLancada?: boolean;
  /** Reserva do lancamento no Athos presa: oferece "recuperar". */
  lancamentoAthosEmAndamento?: boolean;
  /**
   * A proposta ja foi emitida (tem numero). O servidor regenera o PDF a partir do retrato da emissao quando o arquivo
   * nao foi gravado, entao "pdf" fica disponivel mesmo com `pdfDisponivel` falso (WR-02).
   */
  emitida?: boolean;
}

/**
 * Acoes que a tela oferece por status, na ordem de exibicao. "gerar" (one-way) so existe em RASCUNHO; "pdf" so
 * quando o servidor informa PDF disponivel (ou a proposta ja foi emitida, `opcoes.emitida`); status desconhecido ou fora do formato exato = nenhuma acao.
 * Sem `opcoes` o resultado e o da Fase 55; com `opcoes`, ENVIADA ganha "lancar" (so quando ainda nao lancada) e
 * "recuperar" (so com reserva presa). FECHADA e CANCELADA nunca oferecem "lancar".
 */
export function acoesDisponiveis(
  status: string | null | undefined,
  pdfDisponivel: boolean,
  opcoes?: OpcoesAcoes,
): string[] {
  const pdf = pdfDisponivel === true || opcoes?.emitida === true ? ["pdf"] : [];
  switch (status) {
    case "RASCUNHO":
      return ["previa", "gerar", "cancelar"];
    case "LANCANDO":
      return ["recuperar"];
    case "ENVIADA": {
      if (!opcoes) return [...pdf, "duplicar", "fechar", "cancelar"];
      const lancar = opcoes.jaLancada === true ? [] : ["lancar"];
      const recuperar = opcoes.lancamentoAthosEmAndamento === true ? ["recuperar"] : [];
      return [...pdf, ...lancar, ...recuperar, "duplicar", "fechar", "cancelar"];
    }
    case "FECHADA":
    case "CANCELADA":
      return [...pdf, "duplicar"];
    default:
      return [];
  }
}

const QUANTIDADE_MINIMA_LOTE = 0.001;
const QUANTIDADE_MAXIMA_LOTE = 10000;

/**
 * Le a quantidade de UM campo de formulario (virgula ou ponto, ate 3 casas, de 0,001 a 10.000) e devolve o numero ou
 * null. E validacao de campo, NAO parser do formato da colagem: quem entende o texto colado e o servidor.
 */
export function lerQuantidadeLote(texto: unknown): number | null {
  if (typeof texto === "number") {
    if (!Number.isFinite(texto)) return null;
    return lerQuantidadeLote(String(texto));
  }
  if (typeof texto !== "string") return null;
  const limpo = texto.trim().replace(",", ".");
  if (!/^\d{1,5}(\.\d{1,3})?$/.test(limpo)) return null;
  const valor = Number(limpo);
  if (!(valor >= QUANTIDADE_MINIMA_LOTE) || valor > QUANTIDADE_MAXIMA_LOTE) return null;
  return valor;
}

/**
 * Linha da previa como a tela a mantem. `quantidade` aceita o numero devolvido pelo servidor ou o texto digitado na
 * correcao. `erro` e a mensagem original do servidor; `corrigida` indica que o operador mexeu na linha (so entao uma
 * linha marcada com erro passa a valer); `removida` tira a linha da confirmacao.
 */
export interface LinhaPrevia {
  linha?: number;
  textoOriginal?: string;
  nome?: string;
  quantidade?: number | string;
  unidade?: string;
  erro?: string;
  ignorada?: boolean;
  corrigida?: boolean;
  removida?: boolean;
}

export interface ItemLote {
  nome: string;
  quantidade: number;
  unidade?: string;
}

/** Converte a linha em item do lote, ou null quando ainda nao vale (ignorada, removida, com erro nao corrigido, ilegivel). */
function itemDaLinha(linha: LinhaPrevia | null | undefined): ItemLote | null {
  if (linha === null || typeof linha !== "object") return null;
  if (linha.ignorada === true || linha.removida === true) return null;
  if (typeof linha.erro === "string" && linha.erro !== "" && linha.corrigida !== true) return null;
  if (typeof linha.nome !== "string") return null;
  const nome = linha.nome.trim();
  if (nome === "" || nome.length > 200) return null;
  const quantidade = lerQuantidadeLote(linha.quantidade);
  if (quantidade === null) return null;
  const item: ItemLote = { nome, quantidade };
  if (typeof linha.unidade === "string") {
    const unidade = linha.unidade.trim();
    if (unidade !== "") {
      if (unidade.length > 10) return null;
      item.unidade = unidade;
    }
  }
  return item;
}

/**
 * Corpo de `POST /itens/lote`: so as linhas validas, na ordem original, com apenas `nome`, `quantidade` e `unidade`
 * (nunca preco nem custo). Entrada que nao e lista = lista vazia.
 */
export function montarItensLote(linhas: ReadonlyArray<LinhaPrevia> | null | undefined): ItemLote[] {
  if (!Array.isArray(linhas)) return [];
  const itens: ItemLote[] = [];
  for (const linha of linhas) {
    const item = itemDaLinha(linha);
    if (item) itens.push(item);
  }
  return itens;
}

/** Contagem da previa agora (apos correcoes e remocoes): validas, para corrigir e ignoradas. Removidas nao contam. */
export function contarPrevia(
  linhas: ReadonlyArray<LinhaPrevia> | null | undefined,
): { validas: number; invalidas: number; ignoradas: number } {
  const contagem = { validas: 0, invalidas: 0, ignoradas: 0 };
  if (!Array.isArray(linhas)) return contagem;
  for (const linha of linhas) {
    if (linha === null || typeof linha !== "object" || linha.removida === true) continue;
    if (linha.ignorada === true) contagem.ignoradas += 1;
    else if (itemDaLinha(linha)) contagem.validas += 1;
    else contagem.invalidas += 1;
  }
  return contagem;
}

function contagemValida(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= 0;
}

/**
 * Resumo da previa em pt-BR: "12 linhas lidas, 1 ignorada, 2 para corrigir" (partes zeradas omitidas, plural correto,
 * "Nenhuma linha lida" quando nada foi lido). Entrada invalida = "".
 */
export function resumoAnalise(analise: unknown): string {
  if (analise === null || typeof analise !== "object") return "";
  const { validas, invalidas, ignoradas } = analise as { validas?: unknown; invalidas?: unknown; ignoradas?: unknown };
  if (!contagemValida(validas) || !contagemValida(invalidas) || !contagemValida(ignoradas)) return "";
  const partes: string[] = [];
  partes.push(validas === 0 ? "Nenhuma linha lida" : `${validas} ${validas === 1 ? "linha lida" : "linhas lidas"}`);
  if (ignoradas > 0) partes.push(`${ignoradas} ${ignoradas === 1 ? "ignorada" : "ignoradas"}`);
  if (invalidas > 0) partes.push(`${invalidas} para corrigir`);
  return partes.join(", ");
}

export const LIMITE_CARACTERES_COLAGEM = 20000;
export const LIMITE_LINHAS_COLAGEM = 200;

/**
 * Checagem de tamanho ANTES de chamar o servidor (o servidor recusa o mesmo: 20.000 caracteres e 200 linhas).
 * Devolve a mensagem em pt-BR ou null quando pode enviar. Nao interpreta o formato do texto.
 */
export function validarTextoColado(texto: unknown): string | null {
  if (typeof texto !== "string" || texto.trim() === "") return "Cole a lista antes de analisar.";
  if (texto.length > LIMITE_CARACTERES_COLAGEM) return "O texto passa de 20.000 caracteres. Cole a lista em partes menores.";
  const linhas = texto.split(/\r\n|\r|\n/).filter((l) => l.trim() !== "").length;
  if (linhas > LIMITE_LINHAS_COLAGEM) return "A lista passa de 200 linhas. Cole em partes menores.";
  return null;
}

/**
 * Previa editavel a partir da resposta do servidor: nome, quantidade (em texto, para o campo) e unidade. Linhas com
 * erro mantem a mensagem do servidor e so valem depois de corrigidas pelo operador.
 */
export function linhasDaAnalise(analise: unknown): LinhaPrevia[] {
  if (analise === null || typeof analise !== "object") return [];
  const linhas = (analise as { linhas?: unknown }).linhas;
  if (!Array.isArray(linhas)) return [];
  const resultado: LinhaPrevia[] = [];
  for (const l of linhas) {
    if (l === null || typeof l !== "object") continue;
    const o = l as Record<string, unknown>;
    const linha: LinhaPrevia = {
      linha: typeof o.linha === "number" ? o.linha : resultado.length + 1,
      textoOriginal: typeof o.textoOriginal === "string" ? o.textoOriginal : "",
      nome: typeof o.nome === "string" ? o.nome : "",
      quantidade:
        typeof o.quantidade === "string"
          ? o.quantidade.replace(".", ",")
          : typeof o.quantidade === "number"
            ? String(o.quantidade).replace(".", ",")
            : "",
      unidade: typeof o.unidade === "string" ? o.unidade : "",
    };
    if (typeof o.erro === "string" && o.erro !== "") linha.erro = o.erro;
    if (o.ignorada === true) linha.ignorada = true;
    resultado.push(linha);
  }
  return resultado;
}

/** O botao de confirmar o lote so habilita com ao menos 1 item e nenhuma chamada pendente (sem duplo disparo). */
export function podeConfirmarLote(entrada: { itens: ReadonlyArray<unknown>; pendente: boolean }): boolean {
  return Array.isArray(entrada.itens) && entrada.itens.length >= 1 && entrada.pendente === false;
}
