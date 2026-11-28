/**
 * Teste de integracao de LEITURA contra o CLONE do Athos (container athos-teste).
 *
 * Fase 55 / plano 55-03 (custo direto de produto.valorcustounitario desde 2026-11-28, D-12 revisado).
 * Somente executa com ATHOS_IT_CLONE=1; sem isso (CI) a suite fica
 * em describe.skip. Trava dupla: so aceita 127.0.0.1:5440, banco "athos". A senha do clone
 * NUNCA fica neste arquivo: vem de ATHOS_PG_PASS na linha de comando. Somente leitura: nada e gravado.
 *
 * Comando:
 *   ATHOS_IT_CLONE=1 ATHOS_PG_HOST=127.0.0.1 ATHOS_PG_PORT=5440 ATHOS_PG_DB=athos \
 *   ATHOS_PG_USER=postgres ATHOS_PG_PASS=<senha-do-clone> \
 *   npm --prefix apps/backend run test -- athos-proposta-leitura.clone --no-coverage
 */
import { Client } from "pg";

import { AthosOrcamentoService } from "./athos-orcamento.service";

const rodar = process.env.ATHOS_IT_CLONE === "1" ? describe : describe.skip;

rodar("IT clone athos-teste: leitura de produto para a proposta", () => {
  let pg: Client;
  let service: AthosOrcamentoService;
  let idproduto = 0;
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

    // Produto escolhido dinamicamente (nunca id fixo): ativo, vendavel, com custo e preco positivos.
    const r = await pg.query<{ idproduto: number }>(
      `SELECT idproduto FROM produto
        WHERE statusproduto = true AND COALESCE(vendeproduto, true)
          AND valorcustounitario > 0 AND precovendaproduto(idproduto) > 0
        ORDER BY idproduto LIMIT 1`,
    );
    if (r.rows.length === 0) throw new Error("Clone sem produto ativo com valorcustounitario e preco positivos para o IT");
    idproduto = r.rows[0].idproduto;

    service = new AthosOrcamentoService();
  });

  afterAll(async () => {
    if (service) await service.onModuleDestroy();
    if (pg) await pg.end();
  });

  it("custoUnitario devolvido e o campo valorcustounitario lido direto do produto (D-12 revisado)", async () => {
    const produto = await service.obterProdutoProposta(idproduto);
    expect(produto).not.toBeNull();
    expect(produto!.custoUnitario).not.toBeNull();

    const raw = await pg.query<Record<string, string | null>>(
      `SELECT valorcustounitario::text AS custo, precovendaproduto(idproduto)::text AS preco FROM produto WHERE idproduto = $1`,
      [idproduto],
    );
    const l = raw.rows[0];
    expect(Number(produto!.custoUnitario)).toBeCloseTo(Number(l.custo), 3);
    expect(Number(produto!.custoUnitario)).toBeGreaterThan(0);
    expect(produto!.preco).not.toBeNull();
    expect(Number(produto!.preco)).toBeCloseTo(Number(l.preco), 3);
  });

  it("produto com valorcustounitario zero devolve custoUnitario null (sem custo)", async () => {
    const r = await pg.query<{ idproduto: number }>(
      `SELECT idproduto FROM produto
        WHERE statusproduto = true AND COALESCE(vendeproduto, true)
          AND COALESCE(valorcustounitario, 0) = 0 AND precovendaproduto(idproduto) > 0
        ORDER BY idproduto LIMIT 1`,
    );
    if (r.rows.length === 0) {
      console.warn("Clone sem produto vendavel com valorcustounitario zero: caso do custo zerado nao exercitado.");
      return;
    }
    const produto = await service.obterProdutoProposta(r.rows[0].idproduto);
    expect(produto).not.toBeNull();
    expect(produto!.custoUnitario).toBeNull();
  });

  it("buscarProdutosProposta com o id do produto o devolve na primeira posicao", async () => {
    const lista = await service.buscarProdutosProposta(String(idproduto));
    expect(lista.length).toBeGreaterThan(0);
    expect(lista[0].idproduto).toBe(idproduto);
    expect(Number(lista[0].custoUnitario)).toBeGreaterThan(0);
  });
});
