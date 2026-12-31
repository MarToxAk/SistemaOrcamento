/**
 * Planejamento do recalculo de custo dos produtos compostos do Athos (puro: sem NestJS, pg ou I/O).
 *
 *   somaNova        = soma de quantidade x custo real unitario de cada componente
 *                     (custo de UMA unidade do composto, nunca da caixa)
 *   valorcustocaixa = somaNova x quantidadecaixa
 *
 * Os demais custos e as margens saem de derivarCustosEdicao. Preco de venda nunca muda.
 */
import {
  arredondar,
  derivarCustosEdicao,
  calcularCustoRealCaixa,
  LinhaAtual,
  NIVEIS_PRECO,
  Numerico,
  paraColuna,
  quantidadeEfetiva,
} from "./athos-produto-custo.util";

export type LinhaComposicao = {
  idprodutocomposto: number;
  idprodutomaster: number | null;
  idprodutodetail: number | null;
  quantidade: Numerico;
};

type MargensGravadas = { [K in `margemvenda${(typeof NIVEIS_PRECO)[number]}`]?: Numerico };

export type LinhaProdutoComposto = LinhaAtual &
  MargensGravadas & {
    idproduto: number;
    descricaoproduto?: string | null;
    statusproduto?: boolean | null;
    valorcustounitario?: Numerico;
    custorealcaixa?: Numerico;
  };

export type StatusRecalculo = "atualizar" | "sem_mudanca" | "divergente" | "incompleto" | "ciclo";

export type MotivoIncompleto = "item_sem_custo" | "fora_do_limite";

export type ItemComposicao = {
  idproduto: number | null;
  descricao: string | null;
  quantidade: number | null;
  custoUnitario: number | null;
  subtotal: number | null;
};

export type PrecoRecalculo = {
  nivel: number;
  preco: number;
  margemAtual: number | null;
  margemNova: number | null;
};

export type EntradaPlano = {
  idproduto: number;
  descricao: string | null;
  ativo: boolean;
  status: StatusRecalculo;
  motivo?: MotivoIncompleto;
  divergente: boolean;
  quantidadecaixa: number;
  custoAtual: number | null;
  custoNovo: number | null;
  diferenca: number | null;
  custoUnitarioAtual: number | null;
  custoUnitarioNovo: number | null;
  somaAnterior: number | null;
  precos: PrecoRecalculo[];
  itens: ItemComposicao[];
  itensSemCusto: (number | null)[];
  aguardando: number[];
};

export type EscritaPlano = { idproduto: number; colunas: Record<string, number | null> };

export type PlanoRecalculo = { entradas: EntradaPlano[]; escritas: EscritaPlano[] };

export type EscopoRecalculo = {
  idprodutoOrigem: number;
  avaliarOrigem: boolean;
  composicaoAntes: LinhaComposicao[];
  composicaoDepois: LinhaComposicao[];
};

export type EntradaRecalculo = EscopoRecalculo & {
  produtos: Map<number, LinhaProdutoComposto>;
  /** Informados somente quando o que mudou foi o custo do proprio produto de origem. */
  custoOrigemAnterior?: number | null;
  custoOrigemNovo?: number | null;
  confirmados?: Set<number>;
};

/** Folga do custo gravado em relacao a soma: uma unidade da 3a casa. */
const TOLERANCIA_DIVERGENCIA = 0.001;
const EPSILON = 1e-9;
const CASAS_CUSTO = 3;
/** quantidade (3 casas) x custo (3 casas): serve apenas para limpar o ruido binario. */
const CASAS_SOMA = 6;

function numero(valor: Numerico): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
}

/** Custo real de uma unidade do produto, ou null quando nao ha custo utilizavel. */
export function custoUnitarioItem(linha: LinhaProdutoComposto | undefined): number | null {
  if (!linha) return null;
  const gravado = numero(linha.custorealunitario);
  // Arredonda como a coluna numeric(9,3) gravaria
  if (gravado !== null && arredondar(gravado, CASAS_CUSTO) > 0) {
    return arredondar(gravado, CASAS_CUSTO);
  }
  const caixa = calcularCustoRealCaixa(linha);
  if (caixa === null) return null;
  const unitario = caixa / quantidadeEfetiva(linha.quantidadecaixa);
  return unitario > 0 ? unitario : null;
}

/** Linhas da composicao por produto master; linhas sem master sao ignoradas. */
function porMaster(composicao: LinhaComposicao[]): Map<number, LinhaComposicao[]> {
  const mapa = new Map<number, LinhaComposicao[]>();
  for (const linha of composicao) {
    if (linha.idprodutomaster === null) continue;
    const linhas = mapa.get(linha.idprodutomaster);
    if (linhas) linhas.push(linha);
    else mapa.set(linha.idprodutomaster, [linha]);
  }
  return mapa;
}

function componentesDe(mapa: Map<number, LinhaComposicao[]>, id: number): number[] {
  const ids = new Set<number>();
  for (const linha of mapa.get(id) ?? []) {
    if (linha.idprodutodetail !== null) ids.add(linha.idprodutodetail);
  }
  return [...ids];
}

/** True quando, descendo pelos componentes, o produto chega a ele mesmo. */
function alcancaASiMesmo(mapa: Map<number, LinhaComposicao[]>, id: number): boolean {
  const visitados = new Set<number>();
  const pilha = componentesDe(mapa, id);
  while (pilha.length > 0) {
    const atual = pilha.pop()!;
    if (atual === id) return true;
    if (visitados.has(atual)) continue;
    visitados.add(atual);
    pilha.push(...componentesDe(mapa, atual));
  }
  return false;
}

/** Compostos a avaliar: tudo acima da origem e, quando pedido, a propria origem. */
export function idsAvaliados(escopo: EscopoRecalculo): number[] {
  const { idprodutoOrigem, avaliarOrigem } = escopo;
  const depois = porMaster(escopo.composicaoDepois);

  // Composicao esvaziada: o custo do master fica como esta e nada acima muda
  if (porMaster(escopo.composicaoAntes).has(idprodutoOrigem) && !depois.has(idprodutoOrigem)) {
    return [];
  }

  const pais = new Map<number, number[]>();
  for (const [master] of depois) {
    for (const detail of componentesDe(depois, master)) {
      pais.set(detail, [...(pais.get(detail) ?? []), master]);
    }
  }

  const ids = new Set<number>();
  const fila = [idprodutoOrigem];
  while (fila.length > 0) {
    for (const master of pais.get(fila.pop()!) ?? []) {
      if (ids.has(master)) continue;
      ids.add(master);
      fila.push(master);
    }
  }
  if (avaliarOrigem && depois.has(idprodutoOrigem)) ids.add(idprodutoOrigem);

  return [...ids].sort((a, b) => a - b);
}

/** Soma de quantidade x custo; null sem linhas ou quando alguma linha nao tem custo utilizavel. */
function somarComponentes(
  linhas: LinhaComposicao[],
  produtos: Map<number, LinhaProdutoComposto>,
  custoDe: (idproduto: number) => number | null,
): { soma: number | null; itens: ItemComposicao[]; semCusto: (number | null)[] } {
  const semCusto: (number | null)[] = [];
  let soma = 0;
  const itens = linhas.map((linha) => {
    const id = linha.idprodutodetail;
    const produto = id === null ? undefined : produtos.get(id);
    const quantidade = numero(linha.quantidade);
    const custo = id === null || !produto ? null : custoDe(id);
    const utilizavel = custo !== null && quantidade !== null && quantidade > 0;
    if (utilizavel) soma += quantidade * custo;
    else semCusto.push(id);
    return {
      idproduto: id,
      descricao: produto?.descricaoproduto ?? null,
      quantidade,
      custoUnitario: custo,
      subtotal: utilizavel ? arredondar(quantidade * custo, CASAS_SOMA) : null,
    };
  });
  return {
    soma: linhas.length > 0 && semCusto.length === 0 ? soma : null,
    itens,
    semCusto,
  };
}

/** Custo gravado da caixa que nao bate com a soma dos componentes. */
function estaDivergente(produto: LinhaProdutoComposto, soma: number | null): boolean {
  const gravado = numero(produto.valorcustocaixa);
  if (soma === null || gravado === null) return true;
  const unidade = gravado / quantidadeEfetiva(produto.quantidadecaixa);
  return Math.abs(unidade - soma) > TOLERANCIA_DIVERGENCIA + EPSILON;
}

/** Colunas a gravar para o novo custo da caixa; null quando nao cabem em numeric(9,3). */
function colunasDoCusto(
  produto: LinhaProdutoComposto,
  custoCaixa: number,
): Record<string, number | null> | null {
  if (paraColuna(custoCaixa, CASAS_CUSTO) === null) return null;
  const colunas = {
    valorcustocaixa: custoCaixa,
    ...derivarCustosEdicao({ valorcustocaixa: custoCaixa }, produto),
  };
  const custos = ["valorcustounitario", "custorealcaixa", "custorealunitario"] as const;
  return custos.some((coluna) => (colunas as Record<string, number | null>)[coluna] === null)
    ? null
    : colunas;
}

/**
 * Novo custo da caixa quando so a quantidade por caixa muda em um composto consistente.
 * Null para produto sem composicao, divergente, incompleto ou em ciclo: o custo fica como esta.
 */
export function caixaParaNovaQuantidade(entrada: {
  idproduto: number;
  quantidadeNova: Numerico;
  composicao: LinhaComposicao[];
  produtos: Map<number, LinhaProdutoComposto>;
}): number | null {
  const { idproduto, quantidadeNova, composicao, produtos } = entrada;
  const mapa = porMaster(composicao);
  const linhas = mapa.get(idproduto);
  const produto = produtos.get(idproduto);
  if (!linhas || !produto || alcancaASiMesmo(mapa, idproduto)) return null;

  const { soma } = somarComponentes(linhas, produtos, (id) => custoUnitarioItem(produtos.get(id)));
  if (soma === null || estaDivergente(produto, soma)) return null;

  return paraColuna(soma * quantidadeEfetiva(quantidadeNova), CASAS_CUSTO);
}

export function planejarRecalculo(entrada: EntradaRecalculo): PlanoRecalculo {
  const { idprodutoOrigem, produtos, custoOrigemAnterior, custoOrigemNovo } = entrada;
  const confirmados = entrada.confirmados ?? new Set<number>();
  const antes = porMaster(entrada.composicaoAntes);
  const depois = porMaster(entrada.composicaoDepois);

  const avaliados = idsAvaliados(entrada);
  const avaliado = new Set(avaliados);
  const ciclicos = new Set(avaliados.filter((id) => alcancaASiMesmo(depois, id)));

  // Ciclicos primeiro; depois cada composto apos todos os seus componentes avaliados
  const ordem = [...ciclicos];
  const visitados = new Set(ciclicos);
  const visitar = (id: number): void => {
    if (visitados.has(id)) return;
    visitados.add(id);
    for (const componente of componentesDe(depois, id)) {
      if (avaliado.has(componente)) visitar(componente);
    }
    ordem.push(id);
  };
  avaliados.forEach(visitar);

  const escritas = new Map<number, Record<string, number | null>>();

  const custoAnteriorDe = (id: number): number | null =>
    id === idprodutoOrigem && custoOrigemAnterior !== undefined
      ? custoOrigemAnterior
      : custoUnitarioItem(produtos.get(id));

  const custoNovoDe = (id: number): number | null => {
    if (id === idprodutoOrigem && custoOrigemNovo !== undefined) return custoOrigemNovo;
    const produto = produtos.get(id);
    const colunas = escritas.get(id);
    return custoUnitarioItem(produto && colunas ? { ...produto, ...colunas } : produto);
  };

  const entradas: EntradaPlano[] = [];
  for (const id of ordem) {
    const produto = produtos.get(id);
    // Master que nao existe em produto (linha orfa): nada a gravar
    if (!produto) continue;

    const ciclo = ciclicos.has(id);
    const anterior = ciclo
      ? null
      : somarComponentes(antes.get(id) ?? [], produtos, custoAnteriorDe).soma;
    const novo = somarComponentes(
      depois.get(id) ?? [],
      produtos,
      ciclo ? (componente) => custoUnitarioItem(produtos.get(componente)) : custoNovoDe,
    );

    const quantidade = quantidadeEfetiva(produto.quantidadecaixa);
    const custoAtual = numero(produto.valorcustocaixa);
    const custoNovo =
      ciclo || novo.soma === null ? null : arredondar(novo.soma * quantidade, CASAS_CUSTO);
    const colunas = custoNovo === null ? null : colunasDoCusto(produto, custoNovo);
    const divergente = ciclo ? false : estaDivergente(produto, anterior);

    let status: StatusRecalculo;
    let motivo: MotivoIncompleto | undefined;
    if (ciclo) {
      status = "ciclo";
    } else if (novo.soma === null) {
      status = "incompleto";
      motivo = "item_sem_custo";
    } else if (colunas === null) {
      status = "incompleto";
      motivo = "fora_do_limite";
    } else if (confirmados.has(id)) {
      status = "atualizar";
    } else if (anterior !== null && Math.abs(novo.soma - anterior) <= EPSILON) {
      status = "sem_mudanca";
    } else if (divergente) {
      status = "divergente";
    } else {
      status = "atualizar";
    }
    if (status === "atualizar" && colunas) escritas.set(id, colunas);

    const custoExibido = colunas === null ? null : custoNovo;
    entradas.push({
      idproduto: id,
      descricao: produto.descricaoproduto ?? null,
      ativo: produto.statusproduto !== false,
      status,
      ...(motivo ? { motivo } : {}),
      divergente,
      quantidadecaixa: quantidade,
      custoAtual,
      custoNovo: custoExibido,
      diferenca:
        custoExibido === null || custoAtual === null
          ? null
          : arredondar(custoExibido - custoAtual, CASAS_CUSTO),
      custoUnitarioAtual: numero(produto.custorealunitario),
      custoUnitarioNovo: colunas?.custorealunitario ?? null,
      somaAnterior: anterior === null ? null : arredondar(anterior, CASAS_SOMA),
      precos: NIVEIS_PRECO.flatMap((nivel) => {
        const preco = numero(produto[`valorvenda${nivel}`]);
        if (preco === null || preco <= 0) return [];
        return [
          {
            nivel,
            preco,
            margemAtual: numero(produto[`margemvenda${nivel}`]),
            margemNova: colunas?.[`margemvenda${nivel}`] ?? null,
          },
        ];
      }),
      itens: novo.itens,
      itensSemCusto: novo.semCusto,
      aguardando: [],
    });
  }

  preencherAguardando(entradas, depois, idprodutoOrigem, custoOrigemNovo !== undefined);

  return {
    entradas,
    escritas: entradas
      .filter((e) => e.status === "atualizar")
      .map((e) => ({ idproduto: e.idproduto, colunas: escritas.get(e.idproduto)! })),
  };
}

/**
 * Para cada composto, os componentes avaliados (em qualquer nivel) que ficaram pendentes.
 * Uma origem com custo informado nunca e listada.
 */
function preencherAguardando(
  entradas: EntradaPlano[],
  depois: Map<number, LinhaComposicao[]>,
  idprodutoOrigem: number,
  origemComCusto: boolean,
): void {
  const porId = new Map(entradas.map((e) => [e.idproduto, e]));
  const pendente: StatusRecalculo[] = ["divergente", "incompleto", "ciclo"];

  for (const entrada of entradas) {
    const visitados = new Set<number>([entrada.idproduto]);
    const pilha = componentesDe(depois, entrada.idproduto);
    const aguardando: number[] = [];
    while (pilha.length > 0) {
      const id = pilha.pop()!;
      const componente = porId.get(id);
      if (!componente || visitados.has(id)) continue;
      visitados.add(id);
      if (pendente.includes(componente.status) && !(origemComCusto && id === idprodutoOrigem)) {
        aguardando.push(id);
      }
      pilha.push(...componentesDe(depois, id));
    }
    entrada.aguardando = aguardando.sort((a, b) => a - b);
  }
}
