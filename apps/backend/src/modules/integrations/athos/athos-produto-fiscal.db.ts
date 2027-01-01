/**
 * Consultas de IBS/CBS no Athos (somente leitura). SQL compativel com o PostgreSQL 9.0.
 */
import { PoolClient } from "pg";

export type ClassificacaoIbsCbs = {
  cclasstrib: string;
  cst: string;
  descricao: string | null;
  nfe: boolean;
  nfce: boolean;
};

export type CstIbsCbs = { cst: string; descricao: string | null };

export type LookupIbsCbs = { classificacoes: ClassificacaoIbsCbs[]; csts: CstIbsCbs[] };

/**
 * Mensagem do problema no par CST e classificacao, ou null. Vazio conta como ausente; sem os
 * dois nao ha o que conferir. cst_ibscbs repete o CST em varias linhas, por isso EXISTS.
 */
export async function problemaIbsCbs(
  client: PoolClient,
  cst: string | null | undefined,
  cclasstrib: string | null | undefined,
): Promise<string | null> {
  if (!cst && !cclasstrib) return null;
  if (!cst || !cclasstrib) {
    return "cstibscbs e cclasstribibscbs devem ser informados juntos";
  }

  const result = await client.query<{
    cst_existe: boolean;
    classe_existe: boolean;
    classe_nota: boolean;
  }>(
    "SELECT EXISTS (SELECT 1 FROM cst_ibscbs WHERE cst = $1) AS cst_existe, " +
      "EXISTS (SELECT 1 FROM ibscbs_cclasstrib WHERE cclasstrib = $2) AS classe_existe, " +
      "EXISTS (SELECT 1 FROM ibscbs_cclasstrib WHERE cclasstrib = $2 AND (nfe OR nfce)) AS classe_nota",
    [cst, cclasstrib],
  );
  const { cst_existe, classe_existe, classe_nota } = result.rows[0];

  if (!cst_existe) return `CST IBS/CBS ${cst} nao existe no Athos`;
  if (!classe_existe) return `Classificacao IBS/CBS ${cclasstrib} nao existe no Athos`;
  if (cclasstrib.substring(0, 3) !== cst) {
    return `Classificacao IBS/CBS ${cclasstrib} nao pertence ao CST ${cst}`;
  }
  if (!classe_nota) {
    return `Classificacao IBS/CBS ${cclasstrib} nao vale para NF-e nem NFC-e`;
  }
  return null;
}

/** Classificacoes validas para NF-e ou NFC-e e os CSTs que tem ao menos uma delas. */
export async function consultarIbsCbs(client: PoolClient): Promise<LookupIbsCbs> {
  const classificacoes = await client.query<ClassificacaoIbsCbs>(
    "SELECT cclasstrib, substr(cclasstrib, 1, 3) AS cst, descricao, " +
      "coalesce(nfe, false) AS nfe, coalesce(nfce, false) AS nfce " +
      "FROM ibscbs_cclasstrib WHERE nfe OR nfce ORDER BY cclasstrib",
  );
  const csts = await client.query<CstIbsCbs>(
    "SELECT c.cst, min(c.descricao) AS descricao FROM cst_ibscbs c " +
      "WHERE EXISTS (SELECT 1 FROM ibscbs_cclasstrib t " +
      "WHERE substr(t.cclasstrib, 1, 3) = c.cst AND (t.nfe OR t.nfce)) " +
      "GROUP BY c.cst ORDER BY c.cst",
  );
  return { classificacoes: classificacoes.rows, csts: csts.rows };
}
