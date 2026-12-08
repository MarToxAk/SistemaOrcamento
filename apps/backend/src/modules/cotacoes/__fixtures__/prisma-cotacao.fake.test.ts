import { criarPrismaCotacaoFake } from "./prisma-cotacao.fake";

async function semear() {
  const db = criarPrismaCotacaoFake();
  const c = await db.cotacao.create({ data: { numeroCotacao: 1 } });
  const i1 = await db.cotacaoItem.create({ data: { cotacaoId: c.id, codigo: "I01", sequencia: 1, nome: "Caneta", quantidade: "10" } });
  const i2 = await db.cotacaoItem.create({ data: { cotacaoId: c.id, codigo: "I02", sequencia: 2, nome: "Papel A4", quantidade: "5" } });
  const f1 = await db.cotacaoFornecedor.create({ data: { cotacaoId: c.id, codigo: "F01", nome: "Alfa" } });
  const f2 = await db.cotacaoFornecedor.create({ data: { cotacaoId: c.id, codigo: "F02", nome: "Beta" } });
  return { db, c, i1, i2, f1, f2 };
}

describe("criarPrismaCotacaoFake", () => {
  it("create atribui uuid e defaults", async () => {
    const db = criarPrismaCotacaoFake();
    const c = await db.cotacao.create({ data: { numeroCotacao: 7 } });
    expect(c.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(c.status).toBe("RASCUNHO");
    expect(c.contadorItem).toBe(0);
    expect(c.contadorFornecedor).toBe(0);
    expect(c.criadoEm).toBeInstanceOf(Date);
    expect(c.atualizadoEm).toBeInstanceOf(Date);
    expect(c.abertaEm).toBeNull();
    const r = await db.cotacaoResposta.create({
      data: { cotacaoItemId: (await db.cotacaoItem.create({ data: { cotacaoId: c.id, codigo: "I01", sequencia: 1, nome: "x", quantidade: 1 } })).id, cotacaoFornecedorId: (await db.cotacaoFornecedor.create({ data: { cotacaoId: c.id, codigo: "F01", nome: "y" } })).id, precoUnitario: "1.5", origem: "MANUAL" },
    });
    expect(r.situacao).toBe("PENDENTE");
  });

  it("chave unica duplicada lanca P2002 (simples e composta)", async () => {
    const { db, c } = await semear();
    await expect(db.cotacao.create({ data: { numeroCotacao: 1 } })).rejects.toMatchObject({ code: "P2002" });
    await expect(
      db.cotacaoItem.create({ data: { cotacaoId: c.id, codigo: "I01", sequencia: 9, nome: "dup", quantidade: 1 } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("NULL em chave unica nao conflita", async () => {
    const db = criarPrismaCotacaoFake();
    await db.fornecedorRegistro.create({ data: { nome: "A" } });
    await db.fornecedorRegistro.create({ data: { nome: "B" } });
    expect(await db.fornecedorRegistro.count()).toBe(2);
  });

  it("findUnique por campo unico e por chave composta nomeada como o Prisma", async () => {
    const { db, c, i2 } = await semear();
    expect((await db.cotacao.findUnique({ where: { numeroCotacao: 1 } }))?.id).toBe(c.id);
    const achado = await db.cotacaoItem.findUnique({ where: { cotacaoId_codigo: { cotacaoId: c.id, codigo: "I02" } } });
    expect(achado?.id).toBe(i2.id);
    expect(await db.cotacaoItem.findUnique({ where: { cotacaoId_codigo: { cotacaoId: c.id, codigo: "I99" } } })).toBeNull();
    await expect(db.cotacao.findUniqueOrThrow({ where: { numeroCotacao: 99 } })).rejects.toMatchObject({ code: "P2025" });
  });

  it("findMany: equals, in, not, gte, lte, contains insensitive, AND, OR", async () => {
    const { db, c } = await semear();
    await db.cotacao.create({ data: { numeroCotacao: 2, status: "ABERTA", titulo: "Material Escolar" } });
    await db.cotacao.create({ data: { numeroCotacao: 3, status: "FECHADA", titulo: "escritorio" } });
    const nums = async (where: any) => (await db.cotacao.findMany({ where, orderBy: { numeroCotacao: "asc" } })).map((x) => x.numeroCotacao);
    expect(await nums({ status: { equals: "ABERTA" } })).toEqual([2]);
    expect(await nums({ status: { in: ["ABERTA", "FECHADA"] } })).toEqual([2, 3]);
    expect(await nums({ status: { not: "RASCUNHO" } })).toEqual([2, 3]);
    expect(await nums({ numeroCotacao: { gte: 2 } })).toEqual([2, 3]);
    expect(await nums({ numeroCotacao: { lte: 2 } })).toEqual([1, 2]);
    expect(await nums({ titulo: { contains: "MATERIAL", mode: "insensitive" } })).toEqual([2]);
    expect(await nums({ titulo: { contains: "MATERIAL" } })).toEqual([]);
    expect(await nums({ AND: [{ numeroCotacao: { gte: 2 } }, { status: "FECHADA" }] })).toEqual([3]);
    expect(await nums({ OR: [{ numeroCotacao: 1 }, { status: "FECHADA" }] })).toEqual([1, 3]);
    expect(c.numeroCotacao).toBe(1);
  });

  it("filtros de relacao some e none", async () => {
    const { db, c, f1, i1 } = await semear();
    const c2 = await db.cotacao.create({ data: { numeroCotacao: 2 } });
    await db.cotacaoResposta.create({ data: { cotacaoItemId: i1.id, cotacaoFornecedorId: f1.id, precoUnitario: "2", origem: "CSV" } });
    const com = await db.cotacao.findMany({ where: { itens: { some: { respostas: { some: { origem: "CSV" } } } } } });
    expect(com.map((x) => x.id)).toEqual([c.id]);
    const sem = await db.cotacao.findMany({ where: { itens: { none: {} } } });
    expect(sem.map((x) => x.id)).toEqual([c2.id]);
  });

  it("orderBy com varias chaves, skip, take e distinct", async () => {
    const { db } = await semear();
    await db.cotacao.create({ data: { numeroCotacao: 2, status: "ABERTA" } });
    await db.cotacao.create({ data: { numeroCotacao: 3, status: "ABERTA" } });
    const ordem = await db.cotacao.findMany({ orderBy: [{ status: "asc" }, { numeroCotacao: "desc" }] });
    expect(ordem.map((x) => x.numeroCotacao)).toEqual([3, 2, 1]);
    const pag = await db.cotacao.findMany({ orderBy: { numeroCotacao: "asc" }, skip: 1, take: 1 });
    expect(pag.map((x) => x.numeroCotacao)).toEqual([2]);
    const dist = await db.cotacao.findMany({ distinct: ["status"], orderBy: { numeroCotacao: "asc" } });
    expect(dist.map((x) => x.numeroCotacao)).toEqual([1, 2]);
  });

  it("select com _count e include de relacoes declaradas", async () => {
    const { db, c } = await semear();
    const s = await db.cotacao.findUnique({ where: { numeroCotacao: 1 }, select: { id: true, _count: { select: { itens: true, fornecedores: true } } } });
    expect(s).toEqual({ id: c.id, _count: { itens: 2, fornecedores: 2 } });
    const inc = await db.cotacao.findUnique({
      where: { numeroCotacao: 1 },
      include: { itens: { orderBy: { sequencia: "desc" }, take: 1 }, fornecedores: true },
    });
    expect(inc?.itens.map((i: any) => i.codigo)).toEqual(["I02"]);
    expect(inc?.fornecedores).toHaveLength(2);
    const item = await db.cotacaoItem.findFirst({ where: { codigo: "I01" }, include: { cotacao: true } });
    expect(item?.cotacao.numeroCotacao).toBe(1);
  });

  it("update com increment e updateMany compare-and-set", async () => {
    const { db, c } = await semear();
    const antes = c.atualizadoEm as Date;
    const u = await db.cotacao.update({ where: { id: c.id }, data: { contadorItem: { increment: 1 } } });
    expect(u.contadorItem).toBe(1);
    expect(u.atualizadoEm.getTime()).toBeGreaterThanOrEqual(antes.getTime());
    expect(await db.cotacao.updateMany({ where: { id: c.id, status: "RASCUNHO" }, data: { status: "ABERTA" } })).toEqual({ count: 1 });
    expect(await db.cotacao.updateMany({ where: { id: c.id, status: "RASCUNHO" }, data: { status: "ABERTA" } })).toEqual({ count: 0 });
    await expect(db.cotacao.update({ where: { id: "nao-existe" }, data: { titulo: "x" } })).rejects.toMatchObject({ code: "P2025" });
  });

  it("createMany com skipDuplicates e upsert", async () => {
    const { db, c } = await semear();
    const r = await db.cotacaoItem.createMany({
      data: [
        { cotacaoId: c.id, codigo: "I01", sequencia: 1, nome: "dup", quantidade: 1 },
        { cotacaoId: c.id, codigo: "I03", sequencia: 3, nome: "novo", quantidade: 1 },
      ],
      skipDuplicates: true,
    });
    expect(r).toEqual({ count: 1 });
    await expect(
      db.cotacaoItem.createMany({ data: [{ cotacaoId: c.id, codigo: "I01", sequencia: 1, nome: "dup", quantidade: 1 }] }),
    ).rejects.toMatchObject({ code: "P2002" });
    const criado = await db.produtoFornecedorReferencia.upsert({
      where: { documento_codigoFornecedor: { documento: "1", codigoFornecedor: "A" } },
      create: { documento: "1", codigoFornecedor: "A", idprodutoAthos: 5 },
      update: { idprodutoAthos: 6 },
    });
    expect(criado.idprodutoAthos).toBe(5);
    const atualizado = await db.produtoFornecedorReferencia.upsert({
      where: { documento_codigoFornecedor: { documento: "1", codigoFornecedor: "A" } },
      create: { documento: "1", codigoFornecedor: "A", idprodutoAthos: 5 },
      update: { idprodutoAthos: 6 },
    });
    expect(atualizado.idprodutoAthos).toBe(6);
    expect(await db.produtoFornecedorReferencia.count()).toBe(1);
  });

  it("delete e deleteMany propagam em cascata", async () => {
    const { db, c, i1, f1 } = await semear();
    await db.cotacaoResposta.create({ data: { cotacaoItemId: i1.id, cotacaoFornecedorId: f1.id, precoUnitario: "2", origem: "CSV" } });
    await db.precoReferenciaConcorrente.create({ data: { cotacaoItemId: i1.id, fonte: "kalunga", preco: "9" } });
    await db.cotacaoImportacao.create({ data: { cotacaoId: c.id, tipo: "fornecedor", formato: "csv", arquivoNome: "a.csv", sha256: "x", linhasLidas: 1, linhasGravadas: 1 } });
    await db.cotacaoItem.delete({ where: { id: i1.id } });
    expect(await db.cotacaoResposta.count()).toBe(0);
    expect(await db.precoReferenciaConcorrente.count()).toBe(0);
    expect(await db.cotacaoItem.count()).toBe(1);
    const r = await db.cotacao.deleteMany({ where: { id: c.id } });
    expect(r).toEqual({ count: 1 });
    expect(await db.cotacaoItem.count()).toBe(0);
    expect(await db.cotacaoFornecedor.count()).toBe(0);
    expect(await db.cotacaoImportacao.count()).toBe(0);
  });

  it("NotaEntrada apaga os itens em cascata e ids sao inteiros", async () => {
    const db = criarPrismaCotacaoFake();
    const n = await db.notaEntrada.create({ data: { tipo: "nfe", origem: "sefaz", chaveAcesso: "k1" } });
    const n2 = await db.notaEntrada.create({ data: { tipo: "nfe", origem: "sefaz", chaveAcesso: "k2" } });
    expect([n.id, n2.id]).toEqual([1, 2]);
    await db.notaEntradaItem.create({ data: { notaEntradaId: 1, nItem: 1, cProd: "A", xProd: "x", qCom: "1", vUnCom: "1", vProd: "1" } });
    await expect(
      db.notaEntradaItem.create({ data: { notaEntradaId: 1, nItem: 1, cProd: "B", xProd: "y", qCom: "1", vUnCom: "1", vProd: "1" } }),
    ).rejects.toMatchObject({ code: "P2002" });
    await expect(
      db.notaEntradaItem.create({ data: { notaEntradaId: 99, nItem: 1, cProd: "B", xProd: "y", qCom: "1", vUnCom: "1", vProd: "1" } }),
    ).rejects.toMatchObject({ code: "P2003" });
    const comItens = await db.notaEntrada.findMany({ where: { itens: { some: { cProd: "A" } } } });
    expect(comItens.map((x) => x.id)).toEqual([1]);
    await db.notaEntrada.delete({ where: { id: 1 } });
    expect(await db.notaEntradaItem.count()).toBe(0);
  });

  it("PedidoCompra restringe a exclusao e CotacaoEnvio zera o fornecedor", async () => {
    const { db, c, f1 } = await semear();
    await db.pedidoCompra.create({ data: { cotacaoId: c.id, cotacaoFornecedorId: f1.id, numeroPedido: 1, total: "10", itens: [], snapshot: {} } });
    const e = await db.cotacaoEnvio.create({ data: { cotacaoId: c.id, cotacaoFornecedorId: f1.id, tipo: "cotacao", canal: "chatwoot", status: "enviado" } });
    await expect(db.cotacao.delete({ where: { id: c.id } })).rejects.toMatchObject({ code: "P2003" });
    await expect(db.cotacaoFornecedor.delete({ where: { id: f1.id } })).rejects.toMatchObject({ code: "P2003" });
    await db.pedidoCompra.deleteMany({});
    await db.cotacaoFornecedor.delete({ where: { id: f1.id } });
    const envio = await db.cotacaoEnvio.findUnique({ where: { id: e.id } });
    expect(envio?.cotacaoFornecedorId).toBeNull();
  });

  it("$transaction aceita funcao (recebe o fake) e array", async () => {
    const db = criarPrismaCotacaoFake();
    const viaFuncao = await db.$transaction(async (tx: any) => {
      expect(tx).toBe(db);
      return tx.cotacao.create({ data: { numeroCotacao: 1 } });
    });
    expect(viaFuncao.numeroCotacao).toBe(1);
    const [a, b] = await db.$transaction([db.cotacao.count(), db.cotacao.findMany()]);
    expect(a).toBe(1);
    expect(b).toHaveLength(1);
  });

  it("$queryRaw emula nextval das duas sequences, crescendo a partir de 1", async () => {
    const db = criarPrismaCotacaoFake();
    const n1 = await db.$queryRaw`SELECT nextval('"Cotacao_numeroCotacao_seq"') AS nextval`;
    const n2 = await db.$queryRaw`SELECT nextval('"Cotacao_numeroCotacao_seq"') AS nextval`;
    const p1 = await db.$queryRaw`SELECT nextval('"PedidoCompra_numeroPedido_seq"') AS nextval`;
    expect([Number(n1[0].nextval), Number(n2[0].nextval), Number(p1[0].nextval)]).toEqual([1, 2, 1]);
    expect(db._sequencias).toEqual({ Cotacao_numeroCotacao_seq: 2, PedidoCompra_numeroPedido_seq: 1 });
    expect(await db.$queryRaw`SELECT 1`).toEqual([]);
  });

  it("expoe _tabelas para inspecao", async () => {
    const { db } = await semear();
    expect(db._tabelas.cotacaoItem).toHaveLength(2);
  });
});
