/**
 * Teste de integracao de LEITURA contra o CLONE do Athos (container athos-teste).
 *
 * Fase 59 / plano 59-03 (regra de "Sem nota", notas por titulo e contagem). Somente executa com
 * ATHOS_IT_CLONE=1; sem isso (CI) a suite fica em describe.skip. Trava dupla: so aceita 127.0.0.1:5440,
 * banco "athos". A senha do clone NUNCA fica neste arquivo: vem de ATHOS_PG_PASS na linha de comando.
 * Somente leitura: nada e gravado. O clone roda PostgreSQL 14; o comportamento no PostgreSQL 9.0.5 de
 * producao NAO e verificado aqui (so checagem estatica no teste unitario).
 *
 * Comando:
 *   ATHOS_IT_CLONE=1 ATHOS_PG_HOST=127.0.0.1 ATHOS_PG_PORT=5440 ATHOS_PG_DB=athos \
 *   ATHOS_PG_USER=postgres ATHOS_PG_PASS=<senha-do-clone> \
 *   npm --prefix apps/backend run test -- cobranca-notas-titulos.clone --no-coverage
 */
import { Client } from "pg";

import { AthosService } from "../integrations/athos/athos.service";
import { CobrancaNotasTitulosService, NotaDoTitulo } from "./cobranca-notas-titulos.service";

const rodar = process.env.ATHOS_IT_CLONE === "1" ? describe : describe.skip;

const PREDICADO_ATIVA = "COALESCE(n.cancelada, false) = false AND n.nfechaveacesso IS NOT NULL";

function emLotes<T>(itens: T[], tamanho: number): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) lotes.push(itens.slice(i, i + tamanho));
  return lotes;
}

rodar("IT clone athos-teste: Sem nota, notas por titulo e lista do cliente", () => {
  let pg: Client;
  let athos: AthosService;
  let service: CobrancaNotasTitulosService;

  // Sem NFS-e local: o stub devolve [] para as duas consultas do banco local.
  const prismaStub = {
    nfseEmitidaTitulo: { findMany: jest.fn().mockResolvedValue([]) },
    nfseEmitida: { findMany: jest.fn().mockResolvedValue([]) },
  };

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

    athos = new AthosService({} as never);
    (athos as unknown as { logger: unknown }).logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
    service = new CobrancaNotasTitulosService(prismaStub as never, athos);
    (service as unknown as { logger: unknown }).logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
  });

  afterAll(async () => {
    const pool = (athos as unknown as { _pool: { end(): Promise<void> } | null })?._pool;
    if (pool) await pool.end();
    if (pg) await pg.end();
  });

  async function veredictosDoPortao(ids: number[]): Promise<Map<number, boolean>> {
    const mapa = new Map<number, boolean>();
    for (const lote of emLotes(ids, 200)) {
      for (const v of await athos.verificarNFTitulos(lote)) mapa.set(v.idcontareceber, v.tipoNf === null);
    }
    return mapa;
  }

  async function notasEmLotes(ids: number[]): Promise<NotaDoTitulo[]> {
    const todas: NotaDoTitulo[] = [];
    for (const lote of emLotes(ids, 200)) todas.push(...(await service.notasPorTitulos(lote)).titulos);
    return todas;
  }

  it("G1. paridade com o portao do boleto (verificarNFTitulos) nos 200 titulos mais recentes", async () => {
    const r = await pg.query(
      `SELECT cr.idcontareceber, cr.valor, TRIM(cr.statusconta) AS statusconta
         FROM conta_receber cr ORDER BY cr.idcontareceber DESC LIMIT 200`,
    );
    const ids = r.rows.map((x) => Number(x.idcontareceber));
    const direto = new Map(
      r.rows.map((x) => [Number(x.idcontareceber), { valor: x.valor === null ? 0 : Number(x.valor), status: String(x.statusconta ?? "").toUpperCase() }]),
    );
    const portao = await veredictosDoPortao(ids);

    const resposta = await service.notasPorTitulos(ids);
    expect(resposta.avisoNfe).toBeNull();
    expect(resposta.titulos).toHaveLength(ids.length);

    let comparados = 0;
    for (const t of resposta.titulos) {
      const d = direto.get(t.idcontareceber);
      expect(d).toBeDefined();
      if (t.situacao === "isento") {
        expect((d?.valor ?? 0) < 0 || d?.status === "CAN").toBe(true);
        continue;
      }
      expect(t.situacao).not.toBe("indisponivel");
      expect(t.semNota).toBe(portao.get(t.idcontareceber));
      comparados += 1;
    }
    // eslint-disable-next-line no-console
    console.log(`G1: titulos comparados=${comparados} de ${ids.length}`);
    expect(comparados).toBeGreaterThan(100);
  });

  it("G2. notas por titulo: titulo com NF-e ativa e com_nota e traz todas as notas com chave da venda", async () => {
    const alvo = await pg.query(
      `SELECT cr.idcontareceber, cr.idcliente, cr.idvenda
         FROM conta_receber cr
        WHERE COALESCE(cr.valor, 0) >= 0 AND COALESCE(TRIM(cr.statusconta), '') <> 'CAN'
          AND EXISTS (SELECT 1 FROM venda_nota vn JOIN nota n ON n.idnota = vn.idnota
                       WHERE vn.idvenda = cr.idvenda AND ${PREDICADO_ATIVA})
        ORDER BY cr.idcontareceber DESC LIMIT 1`,
    );
    expect(alvo.rows.length).toBe(1);
    const idTitulo = Number(alvo.rows[0].idcontareceber);
    const idVenda = Number(alvo.rows[0].idvenda);

    const notasDaVenda = await pg.query(
      `SELECT n.idnota, COALESCE(n.cancelada, false) AS cancelada
         FROM venda_nota vn JOIN nota n ON n.idnota = vn.idnota
        WHERE vn.idvenda = $1 AND n.nfechaveacesso IS NOT NULL`,
      [idVenda],
    );
    const todas = new Set(notasDaVenda.rows.map((x) => Number(x.idnota)));
    const ativas = notasDaVenda.rows.filter((x) => x.cancelada !== true).map((x) => Number(x.idnota));

    const { titulos } = await service.notasPorTitulos([idTitulo]);
    const t = titulos[0];
    // eslint-disable-next-line no-console
    console.log(`G2: titulo=${idTitulo} idnotas=${[...todas].join(",")} ativas=${ativas.length}`);

    expect(t.situacao).toBe("com_nota");
    expect(t.semNota).toBe(false);
    expect(new Set(t.nfe.map((n) => n.idnota))).toEqual(todas);
    for (const id of ativas) expect(t.nfe.map((n) => n.idnota)).toContain(id);
    for (const n of t.nfe) {
      expect((n.chave !== null && n.chave.trim() !== "") || n.numero !== null).toBe(true);
      expect(n.valor === null || Number.isFinite(n.valor)).toBe(true);
    }
  });

  it("G3. so notas canceladas: nfe_cancelada, semNota true e todas as notas canceladas", async () => {
    const alvo = await pg.query(
      `SELECT cr.idcontareceber
         FROM conta_receber cr
        WHERE COALESCE(cr.valor, 0) >= 0 AND COALESCE(TRIM(cr.statusconta), '') <> 'CAN'
          AND COALESCE(cr.lotenfse, false) = false
          AND EXISTS (SELECT 1 FROM venda_nota vn JOIN nota n ON n.idnota = vn.idnota
                       WHERE vn.idvenda = cr.idvenda AND COALESCE(n.cancelada, false) = true
                         AND n.nfechaveacesso IS NOT NULL)
          AND NOT EXISTS (SELECT 1 FROM venda_nota vn JOIN nota n ON n.idnota = vn.idnota
                           WHERE vn.idvenda = cr.idvenda AND ${PREDICADO_ATIVA})
        ORDER BY cr.idcontareceber DESC LIMIT 1`,
    );
    if (alvo.rows.length === 0) {
      throw new Error("G3: nenhum titulo com somente NF-e canceladas no clone; a propriedade nao pode ser pulada em silencio");
    }
    const idTitulo = Number(alvo.rows[0].idcontareceber);

    const { titulos } = await service.notasPorTitulos([idTitulo]);
    const t = titulos[0];
    // eslint-disable-next-line no-console
    console.log(`G3: titulo=${idTitulo} notas=${t.nfe.length}`);

    expect(t.situacao).toBe("nfe_cancelada");
    expect(t.semNota).toBe(true);
    expect(t.nfe.length).toBeGreaterThan(0);
    expect(t.nfe.every((n) => n.cancelada)).toBe(true);
  });

  /** Titulos em aberto (AVC/VEN) com cliente conhecido, direto do SQL. */
  async function abertosDireto(): Promise<Array<{ id: number; valor: number }>> {
    const r = await pg.query(
      `SELECT cr.idcontareceber, cr.valor
         FROM conta_receber cr
        WHERE TRIM(cr.statusconta) IN ('AVC', 'VEN') AND cr.idcliente IS NOT NULL
        ORDER BY cr.idcontareceber`,
    );
    return r.rows.map((x) => ({ id: Number(x.idcontareceber), valor: x.valor === null ? 0 : Number(x.valor) }));
  }

  it("G4. resumo: total igual a contagem independente pelo portao e porCliente ordenado", async () => {
    const abertos = await abertosDireto();
    const portao = await veredictosDoPortao(abertos.map((a) => a.id));
    const esperado = abertos.filter((a) => a.valor >= 0 && portao.get(a.id) === true).length;

    const r = await service.resumoSemNota();

    // eslint-disable-next-line no-console
    console.log(`G4: abertos=${abertos.length} semNota=${r.total} clientes=${r.porCliente.length}`);
    expect(r.avisoNfe).toBeNull();
    expect(r.truncado).toBe(false);
    expect(r.total).toBe(esperado);
    expect(r.total).toBeGreaterThan(0);
    expect(r.porCliente.reduce((s, c) => s + c.titulosSemNota, 0)).toBe(r.total);
    for (let i = 1; i < r.porCliente.length; i += 1) {
      const a = r.porCliente[i - 1];
      const b = r.porCliente[i];
      expect(a.titulosSemNota > b.titulosSemNota || (a.titulosSemNota === b.titulosSemNota && a.idclienteAthos < b.idclienteAthos)).toBe(true);
    }
  });

  it("G5. consistencia: todo candidato do resumo e semNota em por-titulos", async () => {
    const candidatos = await athos.buscarTitulosAbertosSemNfeAtiva(5001);
    expect(candidatos.length).toBeGreaterThan(0);
    const titulos = await notasEmLotes(candidatos.map((c) => c.idcontareceber));
    expect(titulos).toHaveLength(candidatos.length);
    expect(titulos.every((t) => t.semNota === true)).toBe(true);
  });

  it("G6. lista do cliente corrigida: cliente com mais notas ativas devolve itens com valor e numero", async () => {
    const r = await pg.query(
      `SELECT v.idcliente, count(*) AS total
         FROM venda v JOIN venda_nota vn ON vn.idvenda = v.idvenda JOIN nota n ON n.idnota = vn.idnota
        WHERE v.idcliente IS NOT NULL AND ${PREDICADO_ATIVA}
        GROUP BY v.idcliente ORDER BY count(*) DESC, v.idcliente LIMIT 1`,
    );
    expect(r.rows.length).toBe(1);
    const idcliente = Number(r.rows[0].idcliente);
    // eslint-disable-next-line no-console
    console.log(`G6: cliente=${idcliente} notas ativas=${r.rows[0].total}`);

    const lista = await athos.buscarNotasFiscaisCliente(idcliente);

    expect(lista.length).toBeGreaterThan(0);
    expect(lista.length).toBeLessThanOrEqual(50);
    for (const n of lista) {
      expect(Number.isFinite(n.valor)).toBe(true);
      expect(n.numero).not.toBe("");
    }
  });

  it("G7. lista e leitores por titulo concordam sem predicado de modelo (D-18)", async () => {
    const total = await pg.query("SELECT count(*)::text AS total FROM nota n WHERE n.nfechaveacesso IS NOT NULL");
    const contagem = Number(total.rows[0].total);
    if (contagem > 5000) throw new Error(`G7: ${contagem} notas com chave excedem o limite 5000 da lista; ajustar o teste`);

    const lista = await athos.listarNfesEmitidas({ limite: 5000 });
    expect(lista).toHaveLength(contagem);
    const modelos = [...new Set(lista.map((n) => n.modelo))];
    // eslint-disable-next-line no-console
    console.log(`G7: notas com chave=${contagem} modelos vistos=${JSON.stringify(modelos)}`);

    const alvo = await pg.query(
      `SELECT cr.idcontareceber, cr.idcliente
         FROM conta_receber cr
        WHERE cr.idcliente IS NOT NULL
          AND EXISTS (SELECT 1 FROM venda_nota vn JOIN nota n ON n.idnota = vn.idnota
                       WHERE vn.idvenda = cr.idvenda AND ${PREDICADO_ATIVA})
        ORDER BY cr.idcontareceber DESC LIMIT 1`,
    );
    expect(alvo.rows.length).toBe(1);
    const idTitulo = Number(alvo.rows[0].idcontareceber);
    const idcliente = Number(alvo.rows[0].idcliente);

    const doTitulo = await athos.buscarNfesDosTitulos([idTitulo]);
    expect(doTitulo.length).toBeGreaterThan(0);
    const daLista = new Set((await athos.listarNfesEmitidas({ limite: 5000, idcliente })).map((n) => n.idnota));
    for (const n of doTitulo) expect(daLista.has(n.idnota)).toBe(true);
  });
});
