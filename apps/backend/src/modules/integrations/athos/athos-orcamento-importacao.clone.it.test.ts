/**
 * Teste de integracao de LEITURA contra o CLONE do Athos (container athos-teste).
 *
 * Quick 261211-eo9: importacao de orcamento do Athos na proposta. Somente executa com ATHOS_IT_CLONE=1; sem isso
 * (CI) a suite fica em describe.skip. Trava dupla: so aceita 127.0.0.1:5440, banco "athos". A senha do clone
 * NUNCA fica neste arquivo: vem de ATHOS_PG_PASS na linha de comando. Somente leitura: nada e gravado.
 *
 * Comando:
 *   ATHOS_IT_CLONE=1 ATHOS_PG_HOST=127.0.0.1 ATHOS_PG_PORT=5440 ATHOS_PG_DB=athos \
 *   ATHOS_PG_USER=postgres ATHOS_PG_PASS=<senha-do-clone> \
 *   npm --prefix apps/backend run test -- athos-orcamento-importacao --no-coverage
 */
import { Client } from "pg";

import { precosUnitariosDoOrcamentoAthos } from "../../propostas/propostas-importar-orcamento.util";
import { AthosOrcamentoService } from "./athos-orcamento.service";

const rodar = process.env.ATHOS_IT_CLONE === "1" ? describe : describe.skip;

rodar("IT clone athos-teste: leitura de orcamento para importar na proposta", () => {
  let pg: Client;
  let service: AthosOrcamentoService;
  let idorcamento = 0;

  beforeAll(async () => {
    // Trava dupla ANTES de criar qualquer cliente pg.
    if (
      process.env.ATHOS_PG_HOST !== "127.0.0.1" ||
      process.env.ATHOS_PG_PORT !== "5440" ||
      process.env.ATHOS_PG_DB !== "athos"
    ) {
      throw new Error("IT bloqueado: somente o clone local 127.0.0.1:5440/athos");
    }

    pg = new Client({
      host: process.env.ATHOS_PG_HOST,
      port: Number(process.env.ATHOS_PG_PORT),
      database: process.env.ATHOS_PG_DB,
      user: process.env.ATHOS_PG_USER,
      password: process.env.ATHOS_PG_PASS,
    });
    await pg.connect();

    // Orcamento escolhido dinamicamente (nunca id fixo): 2+ itens, todos os finais acima de zero e desconto do cabecalho.
    const r = await pg.query<{ idorcamento: number }>(
      `SELECT o.idorcamento
         FROM orcamento o
        WHERE COALESCE(o.descontors, 0) > 0
          AND (SELECT COUNT(*) FROM orcamento_item i WHERE i.idorcamento = o.idorcamento) >= 2
          AND NOT EXISTS (SELECT 1 FROM orcamento_item i
                           WHERE i.idorcamento = o.idorcamento AND COALESCE(i.orcamentovalorfinalitem, 0) <= 0)
        ORDER BY o.idorcamento DESC LIMIT 1`,
    );
    if (r.rows.length === 0) throw new Error("Clone sem orcamento com 2+ itens, finais preenchidos e desconto para o IT");
    idorcamento = r.rows[0].idorcamento;

    service = new AthosOrcamentoService();
  });

  afterAll(async () => {
    if (service) await service.onModuleDestroy();
    if (pg) await pg.end();
  });

  it("o preco unitario reproduz o valor final de cada item dentro da tolerancia do teto no milesimo", async () => {
    const orc = await service.buscarOrcamento(idorcamento);
    const precos = precosUnitariosDoOrcamentoAthos(orc);
    expect(precos).toHaveLength(orc.itens.length);

    orc.itens.forEach((it, i) => {
      const q = Number(it.quantidade);
      const final = Number(it.valorFinal);
      const unit = Number(precos[i]) / 1000;
      // round-half-up em centavos de q x unit
      const linha = Math.floor(q * unit * 100 + 0.5 + 1e-9) / 100;
      expect(Math.abs(linha - final)).toBeLessThanOrEqual(q * 0.001 + 0.01 + 1e-9);
    });
  });

  it("obterProdutosProposta devolve os produtos ativos do orcamento", async () => {
    const orc = await service.buscarOrcamento(idorcamento);
    const ids = [...new Set(orc.itens.map((i) => i.idproduto))];
    const ativos = await pg.query<{ idproduto: number }>(
      `SELECT idproduto FROM produto
        WHERE idproduto = ANY($1::int[]) AND statusproduto = true AND COALESCE(vendeproduto, true) = true`,
      [ids],
    );
    const lidos = await service.obterProdutosProposta(ids);
    expect(lidos.map((p) => p.idproduto).sort((a, b) => a - b)).toEqual(
      ativos.rows.map((r) => r.idproduto).sort((a, b) => a - b),
    );
  });
});
