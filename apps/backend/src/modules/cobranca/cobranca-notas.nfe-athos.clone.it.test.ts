/**
 * Teste de integracao de LEITURA contra o CLONE do Athos (container athos-teste).
 *
 * Fase 59 / plano 59-01 (NF-e nota-primeiro: lista, DANFE, XML e ZIP por idnota).
 * Somente executa com ATHOS_IT_CLONE=1; sem isso (CI) a suite fica em describe.skip. Trava dupla:
 * so aceita 127.0.0.1:5440, banco "athos". A senha do clone NUNCA fica neste arquivo: vem de
 * ATHOS_PG_PASS na linha de comando. Somente leitura: nada e gravado. O clone roda PostgreSQL 14;
 * o comportamento no PostgreSQL 9.0.5 de producao NAO e verificado aqui (so checagem estatica no
 * teste unitario). O clone nao tem nota modelo 65, entao o DANFE de NFC-e nao e exercitado.
 *
 * Comando:
 *   ATHOS_IT_CLONE=1 ATHOS_PG_HOST=127.0.0.1 ATHOS_PG_PORT=5440 ATHOS_PG_DB=athos \
 *   ATHOS_PG_USER=postgres ATHOS_PG_PASS=<senha-do-clone> \
 *   npm --prefix apps/backend run test -- cobranca-notas.nfe-athos.clone --no-coverage
 */
import { ConfigService } from "@nestjs/config";
import { Client } from "pg";

import { AthosService } from "../integrations/athos/athos.service";
import { DanfePdfService } from "../integrations/nfse/danfe-pdf.service";
import { CobrancaNotasService, LIMITE_LISTA_NFE } from "./cobranca-notas.service";

const rodar = process.env.ATHOS_IT_CLONE === "1" ? describe : describe.skip;

interface LinhaDireta {
  idnota: number;
  modelo: number | null;
  cancelada: boolean;
}

rodar("IT clone athos-teste: NF-e nota-primeiro (lista e downloads por idnota)", () => {
  let pg: Client;
  let athos: AthosService;
  let notas: CobrancaNotasService;
  let totalComChave = 0;

  const prismaStub = {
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

    const total = await pg.query<{ total: string }>(
      "SELECT count(*)::text AS total FROM nota n WHERE n.nfechaveacesso IS NOT NULL",
    );
    totalComChave = Number(total.rows[0].total);

    athos = new AthosService({} as never);
    // ConfigService que devolve undefined: o DANFE renderiza sem logo e sem rede.
    const danfe = new DanfePdfService({ get: () => undefined } as unknown as ConfigService);
    notas = new CobrancaNotasService(prismaStub as never, {} as never, athos, danfe);
    (notas as unknown as { logger: unknown }).logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
  });

  afterAll(async () => {
    const pool = (athos as unknown as { _pool: { end(): Promise<void> } | null })?._pool;
    if (pool) await pool.end();
    if (pg) await pg.end();
  });

  /** Mesmos predicado, ordem e limite do leitor, escritos a mao (sem predicado de modelo, D-18). */
  async function diretoNovas(limite: number, extraWhere = "", params: unknown[] = []): Promise<LinhaDireta[]> {
    const r = await pg.query(
      `SELECT n.idnota, n.modelo, COALESCE(n.cancelada, false) AS cancelada
         FROM nota n
        WHERE n.nfechaveacesso IS NOT NULL ${extraWhere}
        ORDER BY n.dataemissao DESC NULLS LAST, n.idnota DESC
        LIMIT ${limite}`,
      params,
    );
    return r.rows.map((x) => ({
      idnota: Number(x.idnota),
      modelo: x.modelo === null ? null : Number(x.modelo),
      cancelada: x.cancelada === true,
    }));
  }

  it("I1. listarNotas({}) devolve as mesmas 500 notas, na mesma ordem, com os mesmos cancelamentos e modelos do SQL direto", async () => {
    const direto = await diretoNovas(LIMITE_LISTA_NFE);
    const r = await notas.listarNotas({});

    // Contagens registradas no SUMMARY.
    // eslint-disable-next-line no-console
    console.log(
      `I1: total com chave=${totalComChave}; devolvidas=${r.nfe.length}; canceladas entre as devolvidas=${r.nfe.filter((n) => n.cancelada).length}`,
    );

    expect(r.nfe.map((n) => n.idnota)).toEqual(direto.map((d) => d.idnota));
    expect(r.truncadoNfe).toBe(totalComChave > LIMITE_LISTA_NFE);
    expect(r.truncado).toBe(totalComChave > LIMITE_LISTA_NFE);
    expect(r.nfe.filter((n) => n.cancelada).length).toBe(direto.filter((d) => d.cancelada).length);
    expect(new Set(r.nfe.map((n) => n.idnota)).size).toBe(r.nfe.length);
    expect(r.nfe.every((n) => n.origem === "athos")).toBe(true);
    const modeloDireto = new Map(direto.map((d) => [d.idnota, d.modelo]));
    for (const n of r.nfe) expect(n.modelo).toBe(modeloDireto.get(n.idnota));
    expect(r.avisoNfe).toBeNull();
  });

  it("I2. periodo tirado dinamicamente (20a nota mais recente ate a mais recente) devolve a mesma contagem do SQL direto", async () => {
    const datas = await pg.query<{ d: string | null }>(
      `SELECT to_char(n.dataemissao, 'YYYY-MM-DD') AS d
         FROM nota n
        WHERE n.nfechaveacesso IS NOT NULL AND n.dataemissao IS NOT NULL
        ORDER BY n.dataemissao DESC, n.idnota DESC
        LIMIT 20`,
    );
    expect(datas.rows.length).toBeGreaterThan(0);
    const ate = datas.rows[0].d as string;
    const de = datas.rows[datas.rows.length - 1].d as string;

    const direto = await pg.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM nota n
        WHERE n.nfechaveacesso IS NOT NULL AND n.dataemissao >= $1::date AND n.dataemissao <= $2::date`,
      [de, ate],
    );
    const esperado = Math.min(Number(direto.rows[0].total), LIMITE_LISTA_NFE);

    const r = await notas.listarNotas({ de, ate });

    expect(r.nfe.length).toBe(esperado);
    expect(r.nfe.every((n) => n.dataEmissao !== null && n.dataEmissao >= de && n.dataEmissao <= ate)).toBe(true);
  });

  it("I3. buscarNfesParaDownload de uma nota com chave, nao cancelada e com XML devolve o XML salvo", async () => {
    const alvo = await pg.query<{ idnota: number }>(
      `SELECT n.idnota FROM nota n
        WHERE n.nfechaveacesso IS NOT NULL AND n.xml IS NOT NULL AND COALESCE(n.cancelada, false) = false
        ORDER BY n.dataemissao DESC NULLS LAST, n.idnota DESC LIMIT 1`,
    );
    expect(alvo.rows.length).toBe(1);
    const idnota = Number(alvo.rows[0].idnota);

    const r = await athos.buscarNfesParaDownload([idnota]);

    expect(r).toHaveLength(1);
    expect(r[0].idnota).toBe(idnota);
    expect(r[0].cancelada).toBe(false);
    expect(r[0].xml).not.toBeNull();
    expect(r[0].xml as string).toMatch(/^\s*(<\?xml|<nfeProc)/);
  });

  /** Nota nao cancelada, com chave e XML, a mais recente (escolhida dinamicamente, nunca id fixo). */
  async function notaComXml(): Promise<{ idnota: number; xml: string }> {
    const r = await pg.query<{ idnota: number; xml: string }>(
      `SELECT n.idnota, n.xml FROM nota n
        WHERE n.nfechaveacesso IS NOT NULL AND n.xml IS NOT NULL AND COALESCE(n.cancelada, false) = false
        ORDER BY n.dataemissao DESC NULLS LAST, n.idnota DESC LIMIT 1`,
    );
    expect(r.rows.length).toBe(1);
    return { idnota: Number(r.rows[0].idnota), xml: r.rows[0].xml };
  }

  it("I4. baixarNfeDanfe renderiza um PDF real (comeca com %PDF) a partir de um nota.xml real", async () => {
    const { idnota } = await notaComXml();

    const r = await notas.baixarNfeDanfe(idnota);

    expect(Buffer.isBuffer(r.pdf)).toBe(true);
    expect(r.pdf.subarray(0, 4).toString("latin1")).toBe("%PDF");
    expect(r.nomeArquivo).toMatch(/^NF-e-[A-Za-z0-9_-]+\.pdf$/);
  }, 60_000);

  it("I5. baixarNfeXml devolve exatamente o xml guardado (byte a byte) na tabela nota", async () => {
    const { idnota, xml } = await notaComXml();

    const r = await notas.baixarNfeXml(idnota);

    expect(r.xml.equals(Buffer.from(xml, "utf8"))).toBe(true);
  });

  it("I6. gerarZipNotas({ nfe: [{ idnota }] }) devolve um ZIP (comeca com PK)", async () => {
    const { idnota } = await notaComXml();

    const r = await notas.gerarZipNotas({ nfe: [{ idnota }] });

    expect(r.zip.subarray(0, 2).toString("latin1")).toBe("PK");
    expect(r.nomeArquivo).toMatch(/\.zip$/);
  }, 60_000);
});
