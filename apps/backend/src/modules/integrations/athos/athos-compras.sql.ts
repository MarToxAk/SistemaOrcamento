/**
 * Fase 61 / plano 61-02 (COT-12, D-08, D-10, D-11, D-12): consultas SOMENTE LEITURA ao Athos (compras e fornecedores).
 *
 * Regras (o teste athos-compras.sql.test.ts varre TODA constante exportada deste arquivo):
 *  - so SELECT/WITH, nunca escrita nem DDL;
 *  - o Athos de producao e PostgreSQL 9.0.5: sem LATERAL, FILTER, JSON, GROUPING SETS, ON CONFLICT etc.
 *    (funcao de janela row_number() existe desde o 8.4);
 *  - tudo parametrizado com $n; nenhuma funcao monta SQL a partir de texto de entrada.
 *
 * Os nomes de tabelas e colunas vem do dump de DDL do planejamento e sao conferidos no clone local
 * pelo teste athos-compras.clone.it.test.ts. Atencao: a PK de fornecedor_fisico usa a coluna
 * idfornecedofisico (sem "r"), exatamente como no DDL.
 *
 * So este arquivo e o servico athos-compras.service.ts podem consultar essas tabelas, sempre pela
 * transacao READ ONLY de AthosOrcamentoService.lerSomenteLeituraAthos.
 */

/** Documento normalizado: so digitos e letras em maiusculas (CNPJ alfanumerico da NT 2014.002 vs NF-e). */
const DOC_NORMALIZADO_CNPJ = "upper(regexp_replace(CAST(fj.cnpj AS text), '[^0-9A-Za-z]', '', 'g'))";
const DOC_NORMALIZADO_CPF = "upper(regexp_replace(CAST(ff.cpf AS text), '[^0-9A-Za-z]', '', 'g'))";

/** Fornecedores (juridico ou fisico) cujo documento normalizado e o parametro $1. */
const FORNECEDORES_DO_DOCUMENTO = `SELECT fj.idfornecedor FROM fornecedor_juridico fj WHERE ${DOC_NORMALIZADO_CNPJ} = $1::text
       UNION
       SELECT ff.idfornecedor FROM fornecedor_fisico ff WHERE ${DOC_NORMALIZADO_CPF} = $1::text`;

/** Colunas de fornecedor devolvidas por SQL_FORNECEDORES_POR_IDS e SQL_FORNECEDORES_BUSCA (mesmo formato). */
const COLUNAS_FORNECEDOR = `f.idfornecedor, f.statusfornecedor, f.emailfornecedor, f.dddtelefoneempresa,
       CAST(f.telefoneempresa AS text) AS telefoneempresa,
       fj.idfornecedorjuridico, fj.razaosocial, fj.nomefantasia, CAST(fj.cnpj AS text) AS cnpj,
       ff.idfornecedofisico, ff.nome AS nomefisico, CAST(ff.cpf AS text) AS cpf`;

/**
 * D-08: ultima compra (linha de entrada nao cancelada, preco positivo) por produto.
 * $1 = int[] de idproduto. Ordem: data de emissao, id da entrada, id da linha (todos DESC); fica rn = 1.
 */
export const SQL_ULTIMAS_COMPRAS = `SELECT u.idproduto, u.valorunitario, u.unidade, u.idfornecedor,
       CAST(u.dataemissao AS date) AS dataemissao, u.identrada, u.nfechaveacesso,
       p.valorcustounitario AS custocadastrado
  FROM (SELECT ei.idproduto, ei.valorunitario, ei.unidade, e.idfornecedor,
               COALESCE(e.dataemissao, e.dataentrada) AS dataemissao, e.identrada, e.nfechaveacesso,
               row_number() OVER (PARTITION BY ei.idproduto
                                  ORDER BY COALESCE(e.dataemissao, e.dataentrada) DESC NULLS LAST,
                                           e.identrada DESC, ei.identradaitem DESC) AS rn
          FROM entrada_item ei
          JOIN entrada e ON e.identrada = ei.identrada
         WHERE ei.idproduto = ANY($1::int[])
           AND COALESCE(e.cancelada, false) = false
           AND COALESCE(e.dataemissao, e.dataentrada) IS NOT NULL
           AND ei.valorunitario > 0) u
  LEFT JOIN produto p ON p.idproduto = u.idproduto
 WHERE u.rn = 1`;

/**
 * D-12 (historico do Athos): fornecedores que ja venderam cada produto.
 * $1 = int[] de idproduto. Uma linha por (produto, fornecedor) com contagem de linhas e ultima emissao.
 */
export const SQL_FORNECEDORES_QUE_VENDERAM = `SELECT ei.idproduto, e.idfornecedor, COUNT(*) AS compras,
       MAX(CAST(COALESCE(e.dataemissao, e.dataentrada) AS date)) AS ultima
  FROM entrada_item ei
  JOIN entrada e ON e.identrada = ei.identrada
 WHERE ei.idproduto = ANY($1::int[])
   AND COALESCE(e.cancelada, false) = false
   AND e.idfornecedor IS NOT NULL
 GROUP BY ei.idproduto, e.idfornecedor`;

/**
 * D-11: dados cadastrais de fornecedores por id. $1 = int[] de idfornecedor.
 * Pode devolver varias linhas por fornecedor (PK juridica e (idfornecedor, idfornecedorjuridico)); o servico deduplica.
 */
export const SQL_FORNECEDORES_POR_IDS = `SELECT ${COLUNAS_FORNECEDOR}
  FROM fornecedor f
  LEFT JOIN fornecedor_juridico fj ON fj.idfornecedor = f.idfornecedor
  LEFT JOIN fornecedor_fisico ff ON ff.idfornecedor = f.idfornecedor
 WHERE f.idfornecedor = ANY($1::int[])
 ORDER BY f.idfornecedor, fj.idfornecedorjuridico, ff.idfornecedofisico`;

/**
 * D-11: busca de fornecedores ativos por nome ou documento.
 * $1 = padrao ILIKE ja escapado (com % nas pontas), $2 = documento normalizado (digitos/letras, '' para ignorar),
 * $3 = limite de fornecedores. O LIMIT vale para fornecedores (subselect), nao para linhas de join.
 */
export const SQL_FORNECEDORES_BUSCA = `SELECT ${COLUNAS_FORNECEDOR}
  FROM fornecedor f
  LEFT JOIN fornecedor_juridico fj ON fj.idfornecedor = f.idfornecedor
  LEFT JOIN fornecedor_fisico ff ON ff.idfornecedor = f.idfornecedor
 WHERE f.idfornecedor IN (
         SELECT f2.idfornecedor
           FROM fornecedor f2
           LEFT JOIN fornecedor_juridico fj2 ON fj2.idfornecedor = f2.idfornecedor
           LEFT JOIN fornecedor_fisico ff2 ON ff2.idfornecedor = f2.idfornecedor
          WHERE COALESCE(f2.statusfornecedor, true) = true
            AND (fj2.razaosocial ILIKE $1
                 OR fj2.nomefantasia ILIKE $1
                 OR ff2.nome ILIKE $1
                 OR ($2::text <> ''
                     AND (upper(regexp_replace(CAST(fj2.cnpj AS text), '[^0-9A-Za-z]', '', 'g')) LIKE '%' || $2::text || '%'
                          OR upper(regexp_replace(CAST(ff2.cpf AS text), '[^0-9A-Za-z]', '', 'g')) LIKE '%' || $2::text || '%')))
          GROUP BY f2.idfornecedor
          ORDER BY f2.idfornecedor
          LIMIT $3::int)
 ORDER BY f.idfornecedor, fj.idfornecedorjuridico, ff.idfornecedofisico`;

/**
 * D-10 (lado Athos): produtos ativos cujo codigo de barras 1 ou 2 e igual a algum GTIN.
 * $1 = text[] de GTINs. Um GTIN compartilhado por dois produtos devolve as duas linhas.
 */
export const SQL_PRODUTOS_POR_GTIN = `SELECT p.idproduto, p.codigobarra1, p.codigobarra2
  FROM produto p
 WHERE p.statusproduto = true
   AND (p.codigobarra1 = ANY($1::text[]) OR p.codigobarra2 = ANY($1::text[]))`;

/**
 * D-10: referencias cadastradas (referencia_fornecedor_produto) de um fornecedor.
 * $1 = documento normalizado do fornecedor, $2 = text[] de codigos do fornecedor.
 */
export const SQL_REFERENCIAS_FORNECEDOR = `SELECT r.referencia, r.idproduto
  FROM referencia_fornecedor_produto r
 WHERE r.idfornecedor IN (${FORNECEDORES_DO_DOCUMENTO})
   AND r.referencia = ANY($2::text[])
   AND r.idproduto IS NOT NULL
 GROUP BY r.referencia, r.idproduto`;

/**
 * D-10: compras anteriores do fornecedor cujo codigo na linha da entrada (entrada_item.referencia) e igual ao codigo.
 * $1 = documento normalizado do fornecedor, $2 = text[] de codigos do fornecedor.
 */
export const SQL_REFERENCIAS_ENTRADA = `SELECT ei.referencia, ei.idproduto
  FROM entrada_item ei
  JOIN entrada e ON e.identrada = ei.identrada
 WHERE e.idfornecedor IN (${FORNECEDORES_DO_DOCUMENTO})
   AND COALESCE(e.cancelada, false) = false
   AND ei.referencia = ANY($2::text[])
   AND ei.idproduto IS NOT NULL
 GROUP BY ei.referencia, ei.idproduto`;

/**
 * D-05: preco de venda atual e flag de promocao (mesmas funcoes do select de produto da proposta).
 * $1 = int[] de idproduto.
 */
export const SQL_PRECOS_VENDA = `SELECT p.idproduto, precovendaproduto(p.idproduto) AS preco, estanapromocao(p.idproduto) AS empromocao
  FROM produto p
 WHERE p.idproduto = ANY($1::int[])`;
