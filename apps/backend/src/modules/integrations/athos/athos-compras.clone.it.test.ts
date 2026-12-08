/**
 * Teste de integracao de LEITURA contra o CLONE do Athos (container athos-teste): compras e fornecedores.
 *
 * Fase 61 / plano 61-02 (COT-12, spike S1: conferir colunas reais do DDL). Somente executa com ATHOS_IT_CLONE=1;
 * sem isso (CI) a suite fica em describe.skip. Trava dupla: so aceita 127.0.0.1:5440, banco "athos". A senha do
 * clone NUNCA fica neste arquivo: vem de ATHOS_PG_PASS na linha de comando. Somente SELECT: nada e gravado.
 * O clone e PostgreSQL 14: nao prova sintaxe 9.0 (isso e o lint de athos-compras.sql.test.ts).
 *
 * Comando:
 *   ATHOS_IT_CLONE=1 ATHOS_PG_HOST=127.0.0.1 ATHOS_PG_PORT=5440 ATHOS_PG_DB=athos \
 *   ATHOS_PG_USER=postgres ATHOS_PG_PASS=<senha-do-clone> \
 *   npm --prefix apps/backend run test -- athos-compras.clone --no-coverage
 */
import { Client } from "pg";

import { AthosComprasService, UltimaCompraAthos } from "./athos-compras.service";
import { AthosOrcamentoService } from "./athos-orcamento.service";

const rodar = process.env.ATHOS_IT_CLONE === "1" ? describe : describe.skip;

/** Tabelas e colunas usadas por TODAS as constantes de athos-compras.sql.ts. */
const COLUNAS_ESPERADAS: Record<string, string[]> = {
  entrada: ["identrada", "idfornecedor", "numeronota", "serie", "nfechaveacesso", "dataemissao", "dataentrada", "cancelada", "status"],
  entrada_item: ["identradaitem", "identrada", "idproduto", "referencia", "descricaoproduto", "quantidade", "valorunitario", "unidade", "sequenciaitem"],
  fornecedor: ["idfornecedor", "statusfornecedor", "emailfornecedor", "telefoneempresa", "dddtelefoneempresa"],
  fornecedor_juridico: ["idfornecedor", "idfornecedorjuridico", "razaosocial", "nomefantasia", "cnpj"],
  fornecedor_fisico: ["idfornecedor", "idfornecedofisico", "nome", "cpf"],
  referencia_fornecedor_produto: ["idfornecedor", "idproduto", "referencia"],
  produto: ["idproduto", "descricaoproduto", "codigobarra1", "codigobarra2", "statusproduto", "valorcustounitario"],
};

rodar("IT clone athos-teste: compras e fornecedores (Fase 61)", () => {
  let pg: Client;
  let athos: AthosOrcamentoService;
  let service: AthosComprasService;
  let idproduto = 0;
  let compra: UltimaCompraAthos;
  const envsGuardadas: Record<string, string | undefined> = {};

  beforeAll(async () => {
    // Trava dupla ANTES de criar qualquer cliente pg.
    if (
      process.env.ATHOS_PG_HOST !== "127.0.0.1" ||
      process.env.ATHOS_PG_PORT !== "5440" ||
      process.env.ATHOS_PG_DB !== "athos"
    ) {
      throw new Error("IT bloqueado: somente o clone local 127.0.0.1:5440/athos");
    }
    envsGuardadas.NODE_ENV = process.env.NODE_ENV;

    pg = new Client({
      host: process.env.ATHOS_PG_HOST,
      port: Number(process.env.ATHOS_PG_PORT),
      database: process.env.ATHOS_PG_DB,
      user: process.env.ATHOS_PG_USER,
      password: process.env.ATHOS_PG_PASS,
    });
    await pg.connect();

    // Produto escolhido dinamicamente (nunca id fixo): ativo, com compra valida e fornecedor com cadastro.
    const r = await pg.query<{ idproduto: number }>(
      `SELECT ei.idproduto
         FROM entrada_item ei
         JOIN entrada e ON e.identrada = ei.identrada
         JOIN produto p ON p.idproduto = ei.idproduto
        WHERE COALESCE(e.cancelada, false) = false AND ei.valorunitario > 0
          AND COALESCE(e.dataemissao, e.dataentrada) IS NOT NULL
          AND e.idfornecedor IS NOT NULL
          AND EXISTS (SELECT 1 FROM fornecedor_juridico fj WHERE fj.idfornecedor = e.idfornecedor AND fj.razaosocial IS NOT NULL AND length(trim(fj.razaosocial)) >= 4)
        GROUP BY ei.idproduto ORDER BY ei.idproduto LIMIT 1`,
    );
    if (r.rows.length === 0) throw new Error("Clone sem dados de compra (entrada_item com preco e fornecedor): IT nao pode passar vazio");
    idproduto = r.rows[0].idproduto;

    athos = new AthosOrcamentoService();
    service = new AthosComprasService(athos);
  });

  afterAll(async () => {
    if (athos) await athos.onModuleDestroy();
    if (pg) await pg.end();
  });

  it("tabelas e colunas usadas pelas constantes SQL existem no clone", async () => {
    const r = await pg.query<{ tabela: string; coluna: string }>(
      `SELECT c.relname AS tabela, a.attname AS coluna
         FROM pg_catalog.pg_attribute a
         JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
         JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = ANY($1::text[]) AND a.attnum > 0 AND NOT a.attisdropped`,
      [Object.keys(COLUNAS_ESPERADAS)],
    );
    const existentes = new Map<string, Set<string>>();
    for (const l of r.rows) {
      if (!existentes.has(l.tabela)) existentes.set(l.tabela, new Set());
      existentes.get(l.tabela)!.add(l.coluna);
    }
    const faltando: string[] = [];
    for (const [tabela, colunas] of Object.entries(COLUNAS_ESPERADAS)) {
      for (const coluna of colunas) if (!existentes.get(tabela)?.has(coluna)) faltando.push(`${tabela}.${coluna}`);
    }
    expect(faltando).toEqual([]);
  });

  it("imprime os pares (status, cancelada) de entrada e o tipo de dataemissao (hipotese A5)", async () => {
    const pares = await pg.query(
      `SELECT status, cancelada, COUNT(*)::int AS total FROM entrada GROUP BY status, cancelada ORDER BY status, cancelada`,
    );
    const tipo = await pg.query(
      `SELECT format_type(a.atttypid, a.atttypmod) AS tipo
         FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
        WHERE c.relname = 'entrada' AND a.attname = 'dataemissao'`,
    );
    console.info(`entrada (status, cancelada, total): ${JSON.stringify(pares.rows)}`);
    console.info(`entrada.dataemissao tipo: ${tipo.rows[0]?.tipo}`);
    expect(pares.rows.length).toBeGreaterThan(0);
  });

  it("ultimasCompras devolve forma valida: texto decimal, data YYYY-MM-DD e preco positivo", async () => {
    const m = await service.ultimasCompras([idproduto]);
    const c = m.get(idproduto);
    expect(c).toBeDefined();
    compra = c!;
    expect(compra.valorUnitario).toMatch(/^\d+(\.\d+)?$/);
    expect(Number(compra.valorUnitario)).toBeGreaterThan(0);
    expect(compra.dataEmissao).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(compra.idfornecedor).not.toBeNull();
    expect(compra.identrada).toBeGreaterThan(0);

    // Confere contra a consulta direta (D-08: mais recente por emissao, entrada, linha).
    const ref = await pg.query<{ valorunitario: string; identrada: number }>(
      `SELECT ei.valorunitario::text AS valorunitario, e.identrada
         FROM entrada_item ei JOIN entrada e ON e.identrada = ei.identrada
        WHERE ei.idproduto = $1 AND COALESCE(e.cancelada, false) = false AND ei.valorunitario > 0
          AND COALESCE(e.dataemissao, e.dataentrada) IS NOT NULL
        ORDER BY COALESCE(e.dataemissao, e.dataentrada) DESC, e.identrada DESC, ei.identradaitem DESC LIMIT 1`,
      [idproduto],
    );
    expect(compra.identrada).toBe(ref.rows[0].identrada);
    expect(Number(compra.valorUnitario)).toBeCloseTo(Number(ref.rows[0].valorunitario), 3);
  });

  it("obterFornecedores devolve nome nao vazio para o fornecedor da compra", async () => {
    const m = await service.obterFornecedores([compra.idfornecedor as number]);
    const f = m.get(compra.idfornecedor as number);
    expect(f).toBeDefined();
    expect((f!.nome ?? "").trim().length).toBeGreaterThan(0);
    expect(compra.fornecedorNome).toBe(f!.nome);
  });

  it("buscarFornecedores pelas 4 primeiras letras do nome encontra o fornecedor", async () => {
    const f = (await service.obterFornecedores([compra.idfornecedor as number])).get(compra.idfornecedor as number)!;
    const prefixo = (f.nome as string).trim().slice(0, 4);
    const lista = await service.buscarFornecedores(prefixo, 50);
    expect(lista.map((x) => x.idfornecedor)).toContain(compra.idfornecedor);
  });

  it("fornecedoresQueVenderam lista o fornecedor da ultima compra", async () => {
    const lista = await service.fornecedoresQueVenderam([idproduto]);
    const achado = lista.find((x) => x.idfornecedor === compra.idfornecedor);
    expect(achado).toBeDefined();
    expect(achado!.compras).toBeGreaterThan(0);
    expect(achado!.idsProduto).toContain(idproduto);
  });

  it("produtosPorGtin acha um produto real pelo codigo de barras", async () => {
    const r = await pg.query<{ idproduto: number; codigobarra1: string }>(
      `SELECT idproduto, codigobarra1 FROM produto
        WHERE statusproduto = true AND codigobarra1 ~ '^[0-9]{8,14}$' ORDER BY idproduto LIMIT 1`,
    );
    if (r.rows.length === 0) throw new Error("Clone sem produto ativo com codigo de barras de 8 a 14 digitos");
    const { idproduto: id, codigobarra1 } = r.rows[0];
    const m = await service.produtosPorGtin([codigobarra1]);
    expect(m.get(codigobarra1)).toContain(id);
  });

  it("precosVenda devolve preco textual para o produto", async () => {
    const m = await service.precosVenda([idproduto]);
    expect(m.has(idproduto)).toBe(true);
    expect(typeof m.get(idproduto)!.emPromocao).toBe("boolean");
  });

  it("referenciasDoFornecedor executa as duas consultas sem erro", async () => {
    const f = (await service.obterFornecedores([compra.idfornecedor as number])).get(compra.idfornecedor as number)!;
    const r = await pg.query<{ referencia: string }>(
      `SELECT ei.referencia FROM entrada_item ei JOIN entrada e ON e.identrada = ei.identrada
        WHERE e.idfornecedor = $1 AND ei.idproduto = $2 AND ei.referencia IS NOT NULL AND trim(ei.referencia) <> '' LIMIT 1`,
      [compra.idfornecedor, idproduto],
    );
    const m = await service.referenciasDoFornecedor(f.documento ?? "", r.rows.length > 0 ? [r.rows[0].referencia.trim()] : ["__sem_codigo__"]);
    if (r.rows.length > 0) expect(m.get(r.rows[0].referencia.trim())).toContain(idproduto);
    else expect(m.size).toBe(0);
  });
});
