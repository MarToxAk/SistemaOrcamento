/**
 * Regras fiscais do produto Athos (puro: sem NestJS, pg ou I/O).
 *
 * Na criacao o conjunto fiscal e escolhido inteiro, para nao gravar combinacoes incoerentes
 * (por exemplo CSOSN de substituicao tributaria com CFOP de venda normal). A edicao nunca
 * aplica padrao.
 */

export const COLUNAS_CONJUNTO = [
  "icms",
  "icmsnfe",
  "tributacao",
  "tributacaonfe",
  "codigocsosn",
  "codigocsosnnfe",
  "idcfopsaida",
  "cfopsat",
] as const;

export type ColunaConjunto = (typeof COLUNAS_CONJUNTO)[number];

export type ValoresConjunto = Partial<Record<ColunaConjunto, string>>;

/** Conjunto geral, sem substituicao tributaria. */
export const CONJUNTO_GERAL: Readonly<Record<ColunaConjunto, string>> = {
  icms: "FF",
  icmsnfe: "FF",
  tributacao: "00",
  tributacaonfe: "00",
  codigocsosn: "102",
  codigocsosnnfe: "102",
  idcfopsaida: "5102",
  cfopsat: "5102",
};

export const NCM_MINIMO_PRODUTOS = 5;
export const NCM_COBERTURA_MINIMA = 0.8;

/** Quantos produtos ativos tem este NCM com estes 8 valores (vazio vira null). */
export type GrupoFiscal = Record<ColunaConjunto, string | null> & {
  ncm: string | null;
  total: number;
};

export type OrigemPadraoFiscal = "enviado" | "ncm" | "geral";

export type EscolhaConjunto = {
  valores: ValoresConjunto;
  origem: OrigemPadraoFiscal;
  /** Havia valor enviado e nenhum conjunto de referencia tem os mesmos valores. */
  semReferencia: boolean;
};

type ConjuntoComTotal = { valores: Record<ColunaConjunto, string>; total: number };

const CSOSN_SUBSTITUICAO = new Set(["201", "202", "203", "500"]);
const TRIBUTACAO_SUBSTITUICAO = new Set(["10", "30", "60", "70"]);
const SEPARADOR = "\u0001";

function textoOuNulo(valor: unknown): string | null {
  return valor === null || valor === undefined || valor === "" ? null : String(valor);
}

const chaveDoConjunto = (valores: Record<ColunaConjunto, string | null>) =>
  COLUNAS_CONJUNTO.map((coluna) => valores[coluna] ?? "").join(SEPARADOR);

export function agruparConjuntos(linhas: Record<string, unknown>[]): GrupoFiscal[] {
  const grupos = new Map<string, GrupoFiscal>();
  for (const linha of linhas) {
    const grupo = { ncm: textoOuNulo(linha.ncm), total: 1 } as GrupoFiscal;
    for (const coluna of COLUNAS_CONJUNTO) grupo[coluna] = textoOuNulo(linha[coluna]);
    const chave = `${grupo.ncm ?? ""}${SEPARADOR}${chaveDoConjunto(grupo)}`;
    const existente = grupos.get(chave);
    if (existente) existente.total++;
    else grupos.set(chave, grupo);
  }
  return [...grupos.values()];
}

/** So um conjunto completo e coerente pode servir de referencia. */
function serveDeReferencia(grupo: GrupoFiscal): boolean {
  if (COLUNAS_CONJUNTO.some((coluna) => grupo[coluna] === null)) return false;
  const { codigocsosn, codigocsosnnfe, tributacao, tributacaonfe, idcfopsaida, cfopsat } = grupo;
  if (codigocsosn !== codigocsosnnfe || tributacao !== tributacaonfe || idcfopsaida !== cfopsat) {
    return false;
  }
  if (codigocsosn === "900") return false;
  const substituicao = CSOSN_SUBSTITUICAO.has(codigocsosn!);
  return (
    TRIBUTACAO_SUBSTITUICAO.has(tributacao!) === substituicao &&
    (idcfopsaida!.charAt(1) === "4") === substituicao
  );
}

/** Conjuntos de referencia somados entre NCMs: maior total primeiro, empate pela menor chave. */
function referencias(grupos: GrupoFiscal[]): ConjuntoComTotal[] {
  const somados = new Map<string, ConjuntoComTotal>();
  for (const grupo of grupos.filter(serveDeReferencia)) {
    const chave = chaveDoConjunto(grupo);
    const existente = somados.get(chave);
    if (existente) {
      existente.total += grupo.total;
    } else {
      const valores = {} as Record<ColunaConjunto, string>;
      for (const coluna of COLUNAS_CONJUNTO) valores[coluna] = grupo[coluna]!;
      somados.set(chave, { valores, total: grupo.total });
    }
  }
  return [...somados.entries()]
    .sort(([chaveA, a], [chaveB, b]) => b.total - a.total || (chaveA < chaveB ? -1 : 1))
    .map(([, conjunto]) => conjunto);
}

/**
 * ESCOLHA PROVISORIA, aguardando confirmacao do usuario: a especificacao so fala de CSOSN ou
 * CFOP enviados e nao diz o que fazer quando nenhum produto tem os valores enviados. Aqui:
 * qualquer uma das 8 colunas enviada seleciona este caso; o CSOSN enviado de um lado so vale
 * para os dois; sem referencia, o resto do conjunto fica vazio (so o CSOSN espelhado volta).
 * Retorna null quando nenhuma das 8 foi enviada.
 */
function escolherPorValoresEnviados(
  enviado: Partial<Record<ColunaConjunto, string | null>>,
  grupos: GrupoFiscal[],
): EscolhaConjunto | null {
  const pedido: ValoresConjunto = {};
  for (const coluna of COLUNAS_CONJUNTO) {
    const valor = enviado[coluna];
    if (valor !== null && valor !== undefined) pedido[coluna] = valor;
  }
  const colunas = Object.keys(pedido) as ColunaConjunto[];
  if (colunas.length === 0) return null;

  const espelhado: ValoresConjunto = {};
  const csosn = pedido.codigocsosn ?? pedido.codigocsosnnfe;
  if (csosn !== undefined) {
    pedido.codigocsosn ??= csosn;
    pedido.codigocsosnnfe ??= csosn;
    espelhado.codigocsosn = pedido.codigocsosn;
    espelhado.codigocsosnnfe = pedido.codigocsosnnfe;
  }

  const achado = referencias(grupos).find(({ valores }) =>
    (Object.keys(pedido) as ColunaConjunto[]).every((coluna) => valores[coluna] === pedido[coluna]),
  );
  return {
    valores: achado ? { ...achado.valores } : espelhado,
    origem: "enviado",
    semReferencia: !achado,
  };
}

/** Conjunto dominante do NCM, ou null se o NCM nao tem produtos ou cobertura suficientes. */
function conjuntoDoNcm(ncm: string, grupos: GrupoFiscal[]): ValoresConjunto | null {
  const doNcm = grupos.filter((grupo) => grupo.ncm === ncm);
  // Todos os produtos do NCM contam no total, sirvam de referencia ou nao
  const total = doNcm.reduce((soma, grupo) => soma + grupo.total, 0);
  if (total < NCM_MINIMO_PRODUTOS) return null;
  const [maior] = referencias(doNcm);
  return maior && maior.total / total >= NCM_COBERTURA_MINIMA ? { ...maior.valores } : null;
}

/** O ncm e o ENVIADO pelo chamador, nunca o presumido pela moda da loja. */
export function escolherConjunto(
  enviado: Partial<Record<ColunaConjunto, string | null>>,
  ncm: string | null | undefined,
  grupos: GrupoFiscal[],
): EscolhaConjunto {
  const porEnviados = escolherPorValoresEnviados(enviado, grupos);
  if (porEnviados) return porEnviados;

  const doNcm = ncm ? conjuntoDoNcm(ncm, grupos) : null;
  return doNcm
    ? { valores: doNcm, origem: "ncm", semReferencia: false }
    : { valores: { ...CONJUNTO_GERAL }, origem: "geral", semReferencia: false };
}

/** Colunas fiscais aceitas na criacao e na edicao alem das que o Athos ja recebia. */
export const CAMPOS_FISCAIS_NOVOS = [
  "cstibscbs",
  "cclasstribibscbs",
  "ibsaliquota",
  "cbsaliquota",
  "utilizareducaoibscbs",
  "porcreducaoibs",
  "porcreducaocbs",
  "cest",
  "ncmex",
  "ncmtipo",
  "idcfopsaidaiterestadual",
  "cfoptroca",
  "piscstnfe",
  "cofinscstnfe",
  "pisaliquota",
  "pisaliquotanfe",
  "cofinsaliquota",
  "cofinsaliquotanfe",
  "ipi",
  "ipicst",
  "ipisaida",
  "codigoenquadramentoipi",
  "codigobeneficiofiscal",
  "codigobeneficiofiscalnfe",
  "tributacaonfesimples",
  "tributacaonfelucro",
] as const;

const CFOP_VENDA_ESTADUAL = "5102";
const CFOP_VENDA_INTERESTADUAL = "6102";

/**
 * Padroes dos demais campos na criacao, calculados dos valores ja montados (enviados, moda e
 * conjunto). Quem chama aplica so onde o campo esta vazio. Os campos que e melhor deixar vazios
 * do que errar (CEST, EX do NCM, CST e enquadramento de IPI, beneficio, CFOP de troca) nao tem
 * padrao, e IBS/CBS so vem da configuracao.
 */
export function padroesFiscais(atual: Record<string, unknown>): {
  valores: Record<string, unknown>;
  /** A venda nao e 5102 e nenhum CFOP interestadual foi informado. */
  semCfopInterestadual: boolean;
} {
  const valores: Record<string, unknown> = {
    pisaliquota: 0,
    pisaliquotanfe: 0,
    cofinsaliquota: 0,
    cofinsaliquotanfe: 0,
    ipi: 0,
    ncmtipo: 0,
    utilizareducaoibscbs: false,
    porcreducaoibs: 0,
    porcreducaocbs: 0,
  };
  const espelhar = (origem: string, ...destinos: string[]) => {
    const valor = atual[origem];
    if (valor === null || valor === undefined) return;
    for (const destino of destinos) valores[destino] = valor;
  };
  espelhar("piscst", "piscstnfe");
  espelhar("cofinscst", "cofinscstnfe");
  espelhar("tributacaonfe", "tributacaonfesimples", "tributacaonfelucro");

  const estadual = atual.idcfopsaida === CFOP_VENDA_ESTADUAL;
  if (estadual) valores.idcfopsaidaiterestadual = CFOP_VENDA_INTERESTADUAL;
  return {
    valores,
    semCfopInterestadual:
      !estadual &&
      (atual.idcfopsaidaiterestadual === null || atual.idcfopsaidaiterestadual === undefined),
  };
}

export type ValoresIbsCbs = {
  cstibscbs: string;
  cclasstribibscbs: string;
  ibsaliquota: number;
  cbsaliquota: number;
};

export type PadraoIbsCbs =
  | { estado: "ausente" | "parcial" | "invalido" }
  | { estado: "ok"; valores: ValoresIbsCbs };

/**
 * Padrao opcional de IBS/CBS. Nenhum valor fiscal fica no codigo: as quatro variaveis vem do
 * ambiente, todas ou nenhuma. A existencia dos codigos e conferida no banco por quem chama.
 */
export function lerPadraoIbsCbs(env: Record<string, string | undefined>): PadraoIbsCbs {
  const [cst, cclasstrib, ibs, cbs] = [
    env.ATHOS_PADRAO_IBSCBS_CST,
    env.ATHOS_PADRAO_IBSCBS_CCLASSTRIB,
    env.ATHOS_PADRAO_IBS_ALIQUOTA,
    env.ATHOS_PADRAO_CBS_ALIQUOTA,
  ].map((valor) => (valor ?? "").trim());

  const definidas = [cst, cclasstrib, ibs, cbs].filter((valor) => valor !== "").length;
  if (definidas === 0) return { estado: "ausente" };
  if (definidas < 4) return { estado: "parcial" };

  const aliquotaValida = (valor: string) => /^\d+(\.\d+)?$/.test(valor) && Number(valor) <= 100;
  if (
    !/^\d{3}$/.test(cst) ||
    !/^\d{6}$/.test(cclasstrib) ||
    !aliquotaValida(ibs) ||
    !aliquotaValida(cbs)
  ) {
    return { estado: "invalido" };
  }
  return {
    estado: "ok",
    valores: {
      cstibscbs: cst,
      cclasstribibscbs: cclasstrib,
      ibsaliquota: Number(ibs),
      cbsaliquota: Number(cbs),
    },
  };
}

/** Percentual de reducao acima de 0 so com utilizareducaoibscbs = true. */
export function problemaReducao(utiliza: unknown, porcIbs: unknown, porcCbs: unknown): string | null {
  const temReducao = Number(porcIbs ?? 0) > 0 || Number(porcCbs ?? 0) > 0;
  return temReducao && utiliza !== true
    ? "porcreducaoibs ou porcreducaocbs acima de 0 exige utilizareducaoibscbs = true"
    : null;
}
