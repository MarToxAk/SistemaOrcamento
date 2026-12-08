/**
 * Fornecedores da cotacao (Fase 61, plano 61-06): busca em tres fontes, cadastro proprio, snapshot por cotacao e
 * codigos estaveis. Prisma em memoria; AthosComprasService e um stub que expoe SOMENTE metodos de leitura
 * (uma escrita lancaria TypeError). Nenhum teste acessa banco real, Athos, Chatwoot, SMTP ou SEFAZ.
 */
import { Logger } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { AthosComprasService } from "../integrations/athos/athos-compras.service";
import type { FornecedorAthos } from "../integrations/athos/athos-compras.service";
import { criarPrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import type { PrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import { CotacaoFornecedoresService } from "./cotacao-fornecedores.service";
import { CotacaoError } from "./cotacoes.errors";
import { FornecedorRegistroService, normalizarDocumento } from "./fornecedor-registro.service";

const CNPJ = "11222333000181";
const CNPJ_FORMATADO = "11.222.333/0001-81";
const CNPJ_ALFA = "12ABC34501DE35";
const CPF = "52998224725";
const UUID_INEXISTENTE = "6f0f3a52-5c6e-4f43-8d3a-0f7a2f5b9c11";

function athosForn(extra: Partial<FornecedorAthos> = {}): FornecedorAthos {
  return {
    idfornecedor: 5,
    nome: "DISTRIBUIDORA ALFA LTDA",
    documento: CNPJ_FORMATADO,
    email: "vendas@alfa.com.br",
    telefone: "12 99999-8888",
    ...extra,
  };
}

interface Cenario {
  prisma: PrismaCotacaoFake;
  athos: { buscarFornecedores: jest.Mock; obterFornecedores: jest.Mock };
  registro: FornecedorRegistroService;
  service: CotacaoFornecedoresService;
}

function montar(): Cenario {
  const prisma = criarPrismaCotacaoFake();
  // Somente leitura: qualquer outro metodo nao existe e lancaria TypeError.
  const athos = {
    buscarFornecedores: jest.fn<Promise<FornecedorAthos[]>, [string, number?]>(async () => []),
    obterFornecedores: jest.fn<Promise<Map<number, FornecedorAthos>>, [number[]]>(async (ids) => {
      const m = new Map<number, FornecedorAthos>();
      for (const id of ids) m.set(id, athosForn({ idfornecedor: id }));
      return m;
    }),
  };
  const registro = new FornecedorRegistroService(prisma as unknown as PrismaService);
  const service = new CotacaoFornecedoresService(
    prisma as unknown as PrismaService,
    athos as unknown as AthosComprasService,
    registro,
  );
  return { prisma, athos, registro, service };
}

async function semearCotacao(prisma: PrismaCotacaoFake, status = "RASCUNHO", numero = 1): Promise<string> {
  const c = await prisma.cotacao.create({ data: { numeroCotacao: numero, status } });
  return c.id as string;
}

let chaveSeq = 0;
async function semearNota(
  prisma: PrismaCotacaoFake,
  extra: { emitenteDocumento: string | null; emitenteNome: string | null; origem?: string; tipo?: string; canceladaEm?: Date | null; dataEmissao?: Date },
): Promise<void> {
  chaveSeq += 1;
  await prisma.notaEntrada.create({
    data: { tipo: "nfe", origem: "sefaz", chaveAcesso: `CH${String(chaveSeq).padStart(42, "0")}`, ...extra },
  });
}

async function erroDe(promessa: Promise<unknown>): Promise<CotacaoError> {
  try {
    await promessa;
  } catch (e) {
    expect(e).toBeInstanceOf(CotacaoError);
    return e as CotacaoError;
  }
  throw new Error("esperava um CotacaoError, mas a chamada resolveu");
}

describe("normalizarDocumento", () => {
  it.each([
    ["529.982.247-25", CPF],
    [CPF, CPF],
    [CNPJ_FORMATADO, CNPJ],
    [CNPJ, CNPJ],
    ["12.ABC.345/01DE-35", CNPJ_ALFA],
    ["12abc34501de35", CNPJ_ALFA],
    ["  11 222 333 0001 81 ", CNPJ],
  ])("aceita %p e devolve %p", (entrada, esperado) => {
    expect(normalizarDocumento(entrada)).toBe(esperado);
  });

  it.each(["", "123", "1234567890", "123456789012", "123456789012345", "12.ABC.345/01DE-3X", "12.ABC.345/01DE-XX", "ABCDEFGHIJKLMN", "sem documento"])(
    "recusa %p",
    (entrada) => {
      expect(normalizarDocumento(entrada)).toBeNull();
    },
  );

  it("valor que nao e texto e null", () => {
    expect(normalizarDocumento(null)).toBeNull();
    expect(normalizarDocumento(undefined)).toBeNull();
    expect(normalizarDocumento(11222333000181)).toBeNull();
  });
});

describe("FornecedorRegistroService.upsertCompletando", () => {
  it("cria quando nao existe por documento nem por id do Athos", async () => {
    const { prisma, registro } = montar();
    const r = await registro.upsertCompletando({ documento: CNPJ_FORMATADO, idfornecedorAthos: 5, nome: " Alfa ", whatsapp: "12 99999-8888", origem: "athos" });
    expect(r).toMatchObject({ documento: CNPJ, idfornecedorAthos: 5, nome: "Alfa", whatsapp: "5512999998888", email: null, observacao: null, origem: "athos" });
    expect(prisma._tabelas.fornecedorRegistro).toHaveLength(1);
  });

  it("acha primeiro por documento e depois por id do Athos, sem criar duplicata", async () => {
    const { prisma, registro } = montar();
    const a = await registro.upsertCompletando({ documento: CNPJ, nome: "Alfa" });
    const porDoc = await registro.upsertCompletando({ documento: CNPJ_FORMATADO, idfornecedorAthos: 9, email: "a@alfa.com.br" });
    expect(porDoc.id).toBe(a.id);
    expect(porDoc.idfornecedorAthos).toBe(9);

    const porAthos = await registro.upsertCompletando({ idfornecedorAthos: 9, observacao: "entrega rapida" });
    expect(porAthos.id).toBe(a.id);
    expect(prisma._tabelas.fornecedorRegistro).toHaveLength(1);
  });

  it("na atualizacao so muda o que veio informado: omitido nao e tocado, vazio ou null limpa", async () => {
    const { registro } = montar();
    const a = await registro.upsertCompletando({ documento: CNPJ, nome: "Alfa", whatsapp: "12 99999-8888", email: "a@alfa.com.br", observacao: "obs" });

    const soEmail = await registro.upsertCompletando({ documento: CNPJ, email: "novo@alfa.com.br" });
    expect(soEmail).toMatchObject({ id: a.id, whatsapp: "5512999998888", email: "novo@alfa.com.br", observacao: "obs", nome: "Alfa" });

    const limpou = await registro.upsertCompletando({ documento: CNPJ, whatsapp: "", observacao: null });
    expect(limpou).toMatchObject({ whatsapp: null, observacao: null, email: "novo@alfa.com.br" });
  });

  it("valida contatos e documento: 422 WHATSAPP_INVALIDO, EMAIL_INVALIDO e VALOR_INVALIDO", async () => {
    const { prisma, registro } = montar();
    expect((await erroDe(registro.upsertCompletando({ documento: CNPJ, nome: "A", whatsapp: "123" }))).codigo).toBe("WHATSAPP_INVALIDO");
    expect((await erroDe(registro.upsertCompletando({ documento: CNPJ, nome: "A", email: "sem-arroba" }))).codigo).toBe("EMAIL_INVALIDO");
    expect((await erroDe(registro.upsertCompletando({ documento: "123", nome: "A" }))).codigo).toBe("VALOR_INVALIDO");
    expect((await erroDe(registro.upsertCompletando({ documento: CNPJ, nome: "   " }))).codigo).toBe("VALOR_INVALIDO");
    expect(prisma._tabelas.fornecedorRegistro).toHaveLength(0);
  });

  it("preenche o documento de uma linha achada pelo id do Athos, mas nao rouba documento de outra linha", async () => {
    const { prisma, registro } = montar();
    const semDoc = await registro.upsertCompletando({ idfornecedorAthos: 7, nome: "Sem doc" });
    const completada = await registro.upsertCompletando({ idfornecedorAthos: 7, documento: CNPJ });
    expect(completada).toMatchObject({ id: semDoc.id, documento: CNPJ });

    const outra = await registro.upsertCompletando({ idfornecedorAthos: 8, nome: "Outra" });
    const semRoubar = await registro.upsertCompletando({ idfornecedorAthos: 8, documento: CNPJ });
    expect(semRoubar.id).toBe(completada.id);
    expect(prisma._tabelas.fornecedorRegistro.find((r) => r.id === outra.id)?.documento).toBeNull();
  });
});

describe("CotacaoFornecedoresService.buscar", () => {
  it("menos de 2 caracteres e 422 VALOR_INVALIDO e nenhuma fonte e consultada", async () => {
    const { athos, service } = montar();
    for (const q of ["", " ", "a", " b "]) {
      const erro = await erroDe(service.buscar(q));
      expect(erro.codigo).toBe("VALOR_INVALIDO");
      expect(erro.getStatus()).toBe(422);
    }
    expect(athos.buscarFornecedores).not.toHaveBeenCalled();
  });

  it("junta cadastro, Athos e SEFAZ sem repetir o mesmo documento, com prioridade cadastro, Athos, SEFAZ", async () => {
    const { prisma, athos, registro, service } = montar();
    await registro.upsertCompletando({ documento: CNPJ, nome: "Alfa no cadastro", whatsapp: "12 99999-8888", origem: "manual" });
    athos.buscarFornecedores.mockResolvedValue([
      athosForn({ idfornecedor: 5, nome: "Alfa no Athos", documento: CNPJ_FORMATADO }),
      athosForn({ idfornecedor: 6, nome: "Alfa Beta Athos", documento: "52.998.224/0001-00", email: null, telefone: null }),
    ]);
    await semearNota(prisma, { emitenteDocumento: CNPJ, emitenteNome: "Alfa na SEFAZ" });
    await semearNota(prisma, { emitenteDocumento: "99888777000166", emitenteNome: "Alfa Gama SEFAZ" });
    await semearNota(prisma, { emitenteDocumento: "52998224000100", emitenteNome: "Alfa Beta na SEFAZ" });

    const { resultados, athosIndisponivel } = await service.buscar("alfa");

    expect(athosIndisponivel).toBe(false);
    expect(resultados.map((r) => [r.origem, r.documento, r.nome])).toEqual([
      ["registro", CNPJ, "Alfa no cadastro"],
      ["athos", "52998224000100", "Alfa Beta Athos"],
      ["sefaz", "99888777000166", "Alfa Gama SEFAZ"],
    ]);
    expect(resultados[0]).toMatchObject({ jaNoRegistro: true, whatsapp: "5512999998888" });
    expect(resultados[0].registroId).toEqual(expect.any(String));
    expect(resultados[1]).toMatchObject({ idfornecedorAthos: 6, jaNoRegistro: false, whatsapp: null, email: null });
    expect(resultados[2]).toMatchObject({ jaNoRegistro: false, whatsapp: null, email: null });
    expect(resultados[2].registroId).toBeUndefined();
  });

  it("CNPJ alfanumerico da SEFAZ e CNPJ formatado do Athos fundem pela forma normalizada", async () => {
    const { prisma, athos, service } = montar();
    athos.buscarFornecedores.mockResolvedValue([athosForn({ idfornecedor: 11, nome: "Forn Letras", documento: "12.abc.345/01de-35" })]);
    await semearNota(prisma, { emitenteDocumento: CNPJ_ALFA, emitenteNome: "Forn Letras SA" });

    const { resultados } = await service.buscar("letras");
    expect(resultados).toHaveLength(1);
    expect(resultados[0]).toMatchObject({ origem: "athos", documento: CNPJ_ALFA, idfornecedorAthos: 11 });
  });

  it("emitente da SEFAZ achado pelo documento e fornecedor do Athos ja no cadastro com outro nome aparecem como cadastro", async () => {
    const { prisma, athos, registro, service } = montar();
    await registro.upsertCompletando({ documento: CNPJ, idfornecedorAthos: 5, nome: "Apelido interno", email: "c@alfa.com.br" });
    athos.buscarFornecedores.mockResolvedValue([athosForn({ idfornecedor: 5, nome: "DISTRIBUIDORA ALFA LTDA" })]);
    await semearNota(prisma, { emitenteDocumento: CNPJ, emitenteNome: "DISTRIBUIDORA ALFA LTDA" });

    const { resultados } = await service.buscar("distribuidora");
    expect(resultados).toHaveLength(1);
    expect(resultados[0]).toMatchObject({ origem: "registro", nome: "Apelido interno", email: "c@alfa.com.br", jaNoRegistro: true, idfornecedorAthos: 5 });
  });

  it("fornecedor do Athos sem documento fica enderecavel pelo id e nao se repete", async () => {
    const { athos, registro, service } = montar();
    athos.buscarFornecedores.mockResolvedValue([
      athosForn({ idfornecedor: 21, nome: "Sem Doc Um", documento: null }),
      athosForn({ idfornecedor: 22, nome: "Sem Doc Dois", documento: "nao e documento" }),
    ]);
    const { resultados } = await service.buscar("sem doc");
    expect(resultados.map((r) => [r.idfornecedorAthos, r.documento])).toEqual([[21, null], [22, null]]);

    await registro.upsertCompletando({ idfornecedorAthos: 21, nome: "Sem Doc Um", whatsapp: "11 98888-7777" });
    const depois = await service.buscar("sem doc");
    expect(depois.resultados.filter((r) => r.idfornecedorAthos === 21)).toHaveLength(1);
    expect(depois.resultados.find((r) => r.idfornecedorAthos === 21)).toMatchObject({ origem: "registro", whatsapp: "5511988887777" });
  });

  it("SEFAZ: so notas de producao, tipo nfe e nao canceladas, um emitente por documento", async () => {
    const { prisma, service } = montar();
    await semearNota(prisma, { emitenteDocumento: CNPJ, emitenteNome: "Papel Bom", dataEmissao: new Date("2026-01-10") });
    await semearNota(prisma, { emitenteDocumento: CNPJ, emitenteNome: "Papel Bom", dataEmissao: new Date("2026-02-10") });
    await semearNota(prisma, { emitenteDocumento: "99888777000166", emitenteNome: "Papel Homologacao", origem: "sefaz-hom" });
    await semearNota(prisma, { emitenteDocumento: "55444333000122", emitenteNome: "Papel Cancelado", canceladaEm: new Date() });
    await semearNota(prisma, { emitenteDocumento: "44333222000133", emitenteNome: "Papel Servico", tipo: "nfse" });
    await semearNota(prisma, { emitenteDocumento: null, emitenteNome: "Papel Sem Documento" });

    const { resultados } = await service.buscar("papel");
    expect(resultados.map((r) => [r.origem, r.documento, r.nome])).toEqual([["sefaz", CNPJ, "Papel Bom"]]);
  });

  it("SEFAZ tambem acha pelo documento digitado", async () => {
    const { prisma, service } = montar();
    await semearNota(prisma, { emitenteDocumento: CNPJ, emitenteNome: "Qualquer Nome" });
    const { resultados } = await service.buscar("11.222.333");
    expect(resultados).toHaveLength(1);
    expect(resultados[0].documento).toBe(CNPJ);
  });

  it("Athos fora do ar: devolve cadastro e SEFAZ com athosIndisponivel true", async () => {
    const { prisma, athos, registro, service } = montar();
    athos.buscarFornecedores.mockRejectedValue(new Error("connect ECONNREFUSED 192.168.0.1:5432"));
    await registro.upsertCompletando({ documento: CPF, nome: "Maria Papelaria" });
    await semearNota(prisma, { emitenteDocumento: CNPJ, emitenteNome: "Papelaria Central" });

    const { resultados, athosIndisponivel } = await service.buscar("papelaria");
    expect(athosIndisponivel).toBe(true);
    expect(resultados.map((r) => r.origem)).toEqual(["registro", "sefaz"]);
  });

  it("devolve no maximo 20 resultados", async () => {
    const { prisma, athos, service } = montar();
    athos.buscarFornecedores.mockResolvedValue(
      Array.from({ length: 20 }, (_, i) => athosForn({ idfornecedor: 100 + i, nome: `Atacado ${i}`, documento: null })),
    );
    for (let i = 0; i < 15; i++) {
      await semearNota(prisma, { emitenteDocumento: `1000000000${String(i).padStart(4, "0")}`, emitenteNome: `Atacado SEFAZ ${i}` });
    }
    const { resultados } = await service.buscar("atacado");
    expect(resultados).toHaveLength(20);
  });

  it("nao escreve nome, documento, e-mail nem telefone em nenhum log", async () => {
    const { prisma, athos, registro, service } = montar();
    const espioes = (["log", "debug", "warn", "error", "verbose"] as const).map((n) => jest.spyOn(Logger.prototype, n).mockImplementation(() => undefined));
    try {
      athos.buscarFornecedores.mockRejectedValue(new Error(`falha para vendas@alfa.com.br ${CNPJ}`));
      await registro.upsertCompletando({ documento: CNPJ, nome: "Alfa Segredo", whatsapp: "12 99999-8888", email: "vendas@alfa.com.br" });
      await semearNota(prisma, { emitenteDocumento: CPF, emitenteNome: "Alfa Segredo SEFAZ" });
      const cotacaoId = await semearCotacao(prisma);
      await service.buscar("alfa");
      await service.adicionar(cotacaoId, { origem: "manual", nome: "Alfa Segredo", documento: CNPJ, whatsapp: "12 99999-8888" });

      const impresso = JSON.stringify(espioes.flatMap((e) => e.mock.calls));
      for (const segredo of ["Segredo", CNPJ, CPF, "alfa.com.br", "99999", "5512999998888"]) {
        expect(impresso).not.toContain(segredo);
      }
    } finally {
      espioes.forEach((e) => e.mockRestore());
    }
  });
});

describe("CotacaoFornecedoresService.adicionar", () => {
  it("origem athos: nome, documento, e-mail e telefone vem do Athos como padrao e o cadastro e criado", async () => {
    const { prisma, athos, service } = montar();
    const id = await semearCotacao(prisma);

    const f = await service.adicionar(id, { origem: "athos", idfornecedorAthos: 5 });

    expect(athos.obterFornecedores).toHaveBeenCalledWith([5]);
    expect(f).toMatchObject({
      codigo: "F01",
      idfornecedorAthos: 5,
      documento: CNPJ,
      nome: "DISTRIBUIDORA ALFA LTDA",
      whatsapp: "5512999998888",
      email: "vendas@alfa.com.br",
      observacao: null,
      linkAtivo: false,
      linkExpiraEm: null,
    });
    expect(prisma._tabelas.fornecedorRegistro).toHaveLength(1);
    expect(prisma._tabelas.fornecedorRegistro[0]).toMatchObject({ id: f.registroId, documento: CNPJ, idfornecedorAthos: 5, origem: "athos" });
  });

  it("telefone do Athos que nao normaliza e e-mail invalido do Athos sao descartados em silencio", async () => {
    const { prisma, athos, service } = montar();
    athos.obterFornecedores.mockResolvedValue(new Map([[5, athosForn({ telefone: "ramal 12", email: "a@b.com; c@d.com" })]]));
    const id = await semearCotacao(prisma);

    const f = await service.adicionar(id, { origem: "athos", idfornecedorAthos: 5 });
    expect(f).toMatchObject({ whatsapp: null, email: null });
  });

  it("whatsapp, email e observacao do operador valem na cotacao e no cadastro, e vencem o padrao do Athos", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);

    const f = await service.adicionar(id, { origem: "athos", idfornecedorAthos: 5, whatsapp: "(11) 98888-7777", email: " compras@alfa.com.br ", observacao: " pagamento 28 dias " });

    expect(f).toMatchObject({ whatsapp: "5511988887777", email: "compras@alfa.com.br", observacao: "pagamento 28 dias" });
    expect(prisma._tabelas.fornecedorRegistro[0]).toMatchObject({ whatsapp: "5511988887777", email: "compras@alfa.com.br", observacao: "pagamento 28 dias" });
  });

  it("WhatsApp digitado e invalido: 422 WHATSAPP_INVALIDO; e-mail invalido: 422 EMAIL_INVALIDO; nada e gravado", async () => {
    const { prisma, athos, service } = montar();
    const id = await semearCotacao(prisma);

    for (const whatsapp of ["123", "abc", "12 3456", "+1 202 555 0101"]) {
      const erro = await erroDe(service.adicionar(id, { origem: "athos", idfornecedorAthos: 5, whatsapp }));
      expect(erro.codigo).toBe("WHATSAPP_INVALIDO");
      expect(erro.getStatus()).toBe(422);
    }
    const emailsRuins = ["sem-arroba", "a@b", "a@b.com, c@d.com", "a@b.com;c@d.com", "a b@c.com", `${"x".repeat(195)}@a.com`, "<a@b.com>"];
    for (const email of emailsRuins) {
      const erro = await erroDe(service.adicionar(id, { origem: "manual", nome: "X", email }));
      expect(erro.codigo).toBe("EMAIL_INVALIDO");
      expect(erro.getStatus()).toBe(422);
    }
    expect(athos.obterFornecedores).not.toHaveBeenCalled();
    expect(prisma._tabelas.cotacaoFornecedor).toHaveLength(0);
    expect(prisma._tabelas.fornecedorRegistro).toHaveLength(0);
  });

  it("normaliza WhatsApp para 55 + DDD + numero em varias formas de digitacao", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);
    const formas: Array<[string, string]> = [
      ["12999998888", "5512999998888"],
      ["(12) 3333-4444", "551233334444"],
      ["+55 12 99999-8888", "5512999998888"],
      ["5512999998888", "5512999998888"],
    ];
    let i = 0;
    for (const [entrada, esperado] of formas) {
      i += 1;
      const f = await service.adicionar(id, { origem: "manual", nome: `Forn ${i}`, whatsapp: entrada });
      expect(f.whatsapp).toBe(esperado);
    }
  });

  it("origem registro copia a linha do cadastro; contato do cadastro vira o do fornecedor e o operador pode completar", async () => {
    const { prisma, registro, service } = montar();
    const r = await registro.upsertCompletando({ documento: CNPJ, nome: "Alfa Cadastro", whatsapp: "12 99999-8888", email: "a@alfa.com.br", observacao: "obs" });
    const id = await semearCotacao(prisma);

    const f = await service.adicionar(id, { origem: "registro", registroId: r.id });
    expect(f).toMatchObject({ registroId: r.id, documento: CNPJ, nome: "Alfa Cadastro", whatsapp: "5512999998888", email: "a@alfa.com.br", observacao: "obs" });

    const id2 = await semearCotacao(prisma, "RASCUNHO", 2);
    const f2 = await service.adicionar(id2, { origem: "registro", registroId: r.id, email: "outro@alfa.com.br" });
    expect(f2).toMatchObject({ email: "outro@alfa.com.br", whatsapp: "5512999998888" });
    expect(prisma._tabelas.fornecedorRegistro[0].email).toBe("outro@alfa.com.br");
  });

  it("origem registro inexistente e origem athos inexistente: 404 FORNECEDOR_NAO_ENCONTRADO", async () => {
    const { prisma, athos, service } = montar();
    const id = await semearCotacao(prisma);
    expect((await erroDe(service.adicionar(id, { origem: "registro", registroId: UUID_INEXISTENTE }))).getStatus()).toBe(404);

    athos.obterFornecedores.mockResolvedValue(new Map());
    const erro = await erroDe(service.adicionar(id, { origem: "athos", idfornecedorAthos: 999 }));
    expect(erro.codigo).toBe("FORNECEDOR_NAO_ENCONTRADO");
    expect(erro.getStatus()).toBe(404);
  });

  it("origem sefaz: documento e nome vem do pedido e o emitente passa a existir no cadastro, completavel", async () => {
    const { prisma, athos, service } = montar();
    const id = await semearCotacao(prisma);

    const f = await service.adicionar(id, { origem: "sefaz", documento: CNPJ_ALFA, nome: "Forn Letras SA", whatsapp: "12 99999-8888", email: "x@letras.com.br" });

    expect(f).toMatchObject({ documento: CNPJ_ALFA, nome: "Forn Letras SA", whatsapp: "5512999998888", email: "x@letras.com.br", idfornecedorAthos: null });
    expect(prisma._tabelas.fornecedorRegistro[0]).toMatchObject({ documento: CNPJ_ALFA, origem: "sefaz", whatsapp: "5512999998888" });
    expect(athos.obterFornecedores).not.toHaveBeenCalled();
  });

  it("origem sefaz exige documento valido e nome", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);
    expect((await erroDe(service.adicionar(id, { origem: "sefaz", nome: "X" }))).codigo).toBe("VALOR_INVALIDO");
    expect((await erroDe(service.adicionar(id, { origem: "sefaz", documento: "123", nome: "X" }))).codigo).toBe("VALOR_INVALIDO");
    expect((await erroDe(service.adicionar(id, { origem: "sefaz", documento: CNPJ }))).codigo).toBe("VALOR_INVALIDO");
  });

  it("origem manual exige nome; documento e opcional mas, se vier, precisa ser valido", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);
    expect((await erroDe(service.adicionar(id, { origem: "manual" }))).codigo).toBe("VALOR_INVALIDO");
    expect((await erroDe(service.adicionar(id, { origem: "manual", nome: "  " }))).codigo).toBe("VALOR_INVALIDO");
    expect((await erroDe(service.adicionar(id, { origem: "manual", nome: "X", documento: "12" }))).codigo).toBe("VALOR_INVALIDO");

    const semDoc = await service.adicionar(id, { origem: "manual", nome: "  Vizinho da gráfica  " });
    expect(semDoc).toMatchObject({ nome: "Vizinho da gráfica", documento: null, idfornecedorAthos: null });
    const comDoc = await service.adicionar(id, { origem: "manual", nome: "Com CPF", documento: "529.982.247-25" });
    expect(comDoc.documento).toBe(CPF);
  });

  it("origem invalida e 422", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);
    const erro = await erroDe(service.adicionar(id, { origem: "outra" } as never));
    expect(erro.codigo).toBe("VALOR_INVALIDO");
  });

  it("o cadastro e reaproveitado entre cotacoes: o WhatsApp completado na primeira aparece como padrao na segunda", async () => {
    const { prisma, athos, service } = montar();
    athos.obterFornecedores.mockResolvedValue(new Map([[5, athosForn({ telefone: null, email: null })]]));
    const c1 = await semearCotacao(prisma, "RASCUNHO", 1);
    const c2 = await semearCotacao(prisma, "RASCUNHO", 2);

    const primeira = await service.adicionar(c1, { origem: "athos", idfornecedorAthos: 5, whatsapp: "12 99999-8888", email: "alfa@alfa.com.br" });
    const segunda = await service.adicionar(c2, { origem: "athos", idfornecedorAthos: 5 });

    expect(segunda.registroId).toBe(primeira.registroId);
    expect(segunda).toMatchObject({ whatsapp: "5512999998888", email: "alfa@alfa.com.br" });
    expect(prisma._tabelas.fornecedorRegistro).toHaveLength(1);

    const via = await service.buscar("alfa");
    expect(via.resultados[0]).toMatchObject({ origem: "registro", whatsapp: "5512999998888" });
  });

  it("linha ja existente no cadastro so recebe o que o operador digitou; o padrao do Athos nao a sobrescreve", async () => {
    const { prisma, registro, service } = montar();
    await registro.upsertCompletando({ documento: CNPJ, idfornecedorAthos: 5, nome: "Alfa", email: "interno@alfa.com.br", observacao: "obs antiga" });
    const id = await semearCotacao(prisma);

    const f = await service.adicionar(id, { origem: "athos", idfornecedorAthos: 5, observacao: "obs nova" });

    expect(f.email).toBe("interno@alfa.com.br");
    expect(f.whatsapp).toBe("5512999998888");
    expect(prisma._tabelas.fornecedorRegistro[0]).toMatchObject({ email: "interno@alfa.com.br", observacao: "obs nova", whatsapp: null });
  });

  it("limpar um contato com texto vazio vale para a cotacao e o cadastro", async () => {
    const { prisma, registro, service } = montar();
    await registro.upsertCompletando({ documento: CNPJ, nome: "Alfa", whatsapp: "12 99999-8888", email: "a@alfa.com.br" });
    const id = await semearCotacao(prisma);

    const f = await service.adicionar(id, { origem: "sefaz", documento: CNPJ, nome: "Alfa", whatsapp: "", email: null });
    expect(f).toMatchObject({ whatsapp: null, email: null });
    expect(prisma._tabelas.fornecedorRegistro[0]).toMatchObject({ whatsapp: null, email: null });
  });

  it("codigos F01, F02, F03 em sequencia e o codigo removido nunca volta (apos remover F02 vem F04)", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);

    const a = await service.adicionar(id, { origem: "manual", nome: "A" });
    const b = await service.adicionar(id, { origem: "manual", nome: "B" });
    const c = await service.adicionar(id, { origem: "manual", nome: "C" });
    expect([a.codigo, b.codigo, c.codigo]).toEqual(["F01", "F02", "F03"]);

    await service.remover(id, b.id);
    const d = await service.adicionar(id, { origem: "manual", nome: "D" });
    expect(d.codigo).toBe("F04");
    expect(prisma._tabelas.cotacaoFornecedor.map((f) => f.codigo)).toEqual(["F01", "F03", "F04"]);
    expect(prisma._tabelas.cotacao[0].contadorFornecedor).toBe(4);
  });

  it("duas adicoes simultaneas recebem codigos distintos", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);
    const [x, y] = await Promise.all([
      service.adicionar(id, { origem: "manual", nome: "X" }),
      service.adicionar(id, { origem: "athos", idfornecedorAthos: 5 }),
    ]);
    expect(new Set([x.codigo, y.codigo])).toEqual(new Set(["F01", "F02"]));
    expect(prisma._tabelas.cotacaoFornecedor).toHaveLength(2);
  });

  it("o 51o fornecedor e 422 LIMITE_FORNECEDORES", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);
    for (let i = 1; i <= 50; i++) {
      await prisma.cotacaoFornecedor.create({ data: { cotacaoId: id, codigo: `F${String(i).padStart(2, "0")}`, nome: `Forn ${i}` } });
    }
    await prisma.cotacao.update({ where: { id }, data: { contadorFornecedor: 50 } });

    const erro = await erroDe(service.adicionar(id, { origem: "manual", nome: "Forn 51" }));
    expect(erro.codigo).toBe("LIMITE_FORNECEDORES");
    expect(erro.getStatus()).toBe(422);
    expect(prisma._tabelas.cotacaoFornecedor).toHaveLength(50);
  });

  it("o mesmo fornecedor duas vezes na cotacao e 409 FORNECEDOR_JA_NA_COTACAO (por documento, por linha do cadastro e por id do Athos)", async () => {
    const { prisma, athos, service } = montar();
    const id = await semearCotacao(prisma);
    const primeiro = await service.adicionar(id, { origem: "athos", idfornecedorAthos: 5 });

    const tentativas = [
      service.adicionar(id, { origem: "athos", idfornecedorAthos: 5 }),
      service.adicionar(id, { origem: "sefaz", documento: CNPJ_FORMATADO, nome: "Mesmo CNPJ" }),
      service.adicionar(id, { origem: "manual", nome: "Mesmo CNPJ manual", documento: CNPJ }),
      service.adicionar(id, { origem: "registro", registroId: primeiro.registroId as string }),
    ];
    for (const t of tentativas) {
      const erro = await erroDe(t);
      expect(erro.codigo).toBe("FORNECEDOR_JA_NA_COTACAO");
      expect(erro.getStatus()).toBe(409);
    }

    // Fornecedor do Athos sem documento: o id do Athos e a chave.
    athos.obterFornecedores.mockResolvedValue(new Map([[30, athosForn({ idfornecedor: 30, documento: null, nome: "Sem Doc" })]]));
    await service.adicionar(id, { origem: "athos", idfornecedorAthos: 30 });
    expect((await erroDe(service.adicionar(id, { origem: "athos", idfornecedorAthos: 30 }))).codigo).toBe("FORNECEDOR_JA_NA_COTACAO");

    expect(prisma._tabelas.cotacaoFornecedor).toHaveLength(2);
  });

  it("o mesmo fornecedor pode estar em cotacoes diferentes", async () => {
    const { prisma, service } = montar();
    const c1 = await semearCotacao(prisma, "RASCUNHO", 1);
    const c2 = await semearCotacao(prisma, "ABERTA", 2);
    await service.adicionar(c1, { origem: "athos", idfornecedorAthos: 5 });
    expect((await service.adicionar(c2, { origem: "athos", idfornecedorAthos: 5 })).codigo).toBe("F01");
  });

  it("so RASCUNHO e ABERTA aceitam alteracao; FECHADA e CANCELADA sao 409 COTACAO_NAO_EDITAVEL", async () => {
    const { prisma, service } = montar();
    for (const [status, numero] of [["FECHADA", 3], ["CANCELADA", 4]] as const) {
      const id = await semearCotacao(prisma, status, numero);
      const f = await prisma.cotacaoFornecedor.create({ data: { cotacaoId: id, codigo: "F01", nome: "Forn" } });
      for (const promessa of [
        service.adicionar(id, { origem: "manual", nome: "Novo" }),
        service.atualizar(id, f.id, { nome: "Outro" }),
        service.remover(id, f.id),
      ]) {
        const erro = await erroDe(promessa);
        expect(erro.codigo).toBe("COTACAO_NAO_EDITAVEL");
        expect(erro.getStatus()).toBe(409);
      }
      expect(prisma._tabelas.cotacaoFornecedor.find((x) => x.id === f.id)?.nome).toBe("Forn");
    }
    expect((await erroDe(service.adicionar(UUID_INEXISTENTE, { origem: "manual", nome: "X" }))).codigo).toBe("COTACAO_NAO_ENCONTRADA");
  });

  it("nenhuma resposta serializada contem linkToken; so linkAtivo e linkExpiraEm", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);
    const novo = await service.adicionar(id, { origem: "manual", nome: "Com link" });
    const futuro = new Date(Date.now() + 3600_000);
    await prisma.cotacaoFornecedor.update({ where: { id: novo.id }, data: { linkToken: "TOKEN-SECRETO-123", linkExpiraEm: futuro } });

    const editado = await service.atualizar(id, novo.id, { nome: "Com link editado" });
    const outro = await service.adicionar(id, { origem: "manual", nome: "Sem link" });

    for (const f of [novo, editado, outro]) {
      expect(JSON.stringify(f)).not.toContain("linkToken");
      expect(JSON.stringify(f)).not.toContain("TOKEN-SECRETO");
    }
    expect(editado).toMatchObject({ linkAtivo: true, linkExpiraEm: futuro.toISOString() });
    expect(outro).toMatchObject({ linkAtivo: false, linkExpiraEm: null });

    await prisma.cotacaoFornecedor.update({ where: { id: novo.id }, data: { linkRevogadoEm: new Date() } });
    expect((await service.atualizar(id, novo.id, { observacao: "x" })).linkAtivo).toBe(false);
    await prisma.cotacaoFornecedor.update({ where: { id: novo.id }, data: { linkRevogadoEm: null, linkExpiraEm: new Date(Date.now() - 1000) } });
    expect((await service.atualizar(id, novo.id, { observacao: "y" })).linkAtivo).toBe(false);
  });
});

describe("CotacaoFornecedoresService.atualizar e remover", () => {
  it("altera o snapshot e os contatos do cadastro vinculado; o nome do cadastro nao muda", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);
    const f = await service.adicionar(id, { origem: "athos", idfornecedorAthos: 5 });

    const novo = await service.atualizar(id, f.id, { nome: "  Alfa (contato Joao)  ", whatsapp: "(11) 97777-6666", email: "joao@alfa.com.br", observacao: "so manha" });

    expect(novo).toMatchObject({ nome: "Alfa (contato Joao)", whatsapp: "5511977776666", email: "joao@alfa.com.br", observacao: "so manha", codigo: "F01", documento: CNPJ });
    expect(prisma._tabelas.fornecedorRegistro[0]).toMatchObject({ nome: "DISTRIBUIDORA ALFA LTDA", whatsapp: "5511977776666", email: "joao@alfa.com.br", observacao: "so manha" });
  });

  it("campo omitido nao muda e texto vazio limpa (cotacao e cadastro)", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);
    const f = await service.adicionar(id, { origem: "athos", idfornecedorAthos: 5 });

    const so = await service.atualizar(id, f.id, { observacao: "nota" });
    expect(so).toMatchObject({ whatsapp: "5512999998888", email: "vendas@alfa.com.br", observacao: "nota" });

    const limpo = await service.atualizar(id, f.id, { whatsapp: "", email: null });
    expect(limpo).toMatchObject({ whatsapp: null, email: null, observacao: "nota" });
    expect(prisma._tabelas.fornecedorRegistro[0]).toMatchObject({ whatsapp: null, email: null, observacao: "nota" });
  });

  it("fornecedor sem cadastro vinculado so muda o snapshot", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);
    const f = await prisma.cotacaoFornecedor.create({ data: { cotacaoId: id, codigo: "F01", nome: "Legado" } });
    const novo = await service.atualizar(id, f.id, { whatsapp: "12 99999-8888" });
    expect(novo.whatsapp).toBe("5512999998888");
    expect(prisma._tabelas.fornecedorRegistro).toHaveLength(0);
  });

  it("recusa corpo vazio e contatos invalidos sem alterar nada", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);
    const f = await service.adicionar(id, { origem: "athos", idfornecedorAthos: 5 });

    expect((await erroDe(service.atualizar(id, f.id, {}))).codigo).toBe("VALOR_INVALIDO");
    expect((await erroDe(service.atualizar(id, f.id, { nome: " " }))).codigo).toBe("VALOR_INVALIDO");
    expect((await erroDe(service.atualizar(id, f.id, { whatsapp: "12" }))).codigo).toBe("WHATSAPP_INVALIDO");
    expect((await erroDe(service.atualizar(id, f.id, { email: "x" }))).codigo).toBe("EMAIL_INVALIDO");
    expect((await erroDe(service.atualizar(id, f.id, { observacao: "o".repeat(501) }))).codigo).toBe("VALOR_INVALIDO");
    expect(prisma._tabelas.cotacaoFornecedor[0]).toMatchObject({ whatsapp: "5512999998888", email: "vendas@alfa.com.br" });
  });

  it("fornecedor de outra cotacao e 404 FORNECEDOR_NAO_ENCONTRADO", async () => {
    const { prisma, service } = montar();
    const a = await semearCotacao(prisma, "RASCUNHO", 1);
    const b = await semearCotacao(prisma, "RASCUNHO", 2);
    const deB = await service.adicionar(b, { origem: "manual", nome: "De B" });

    for (const promessa of [service.atualizar(a, deB.id, { nome: "Invasao" }), service.remover(a, deB.id), service.remover(a, UUID_INEXISTENTE)]) {
      const erro = await erroDe(promessa);
      expect(erro.codigo).toBe("FORNECEDOR_NAO_ENCONTRADO");
      expect(erro.getStatus()).toBe(404);
    }
    expect(prisma._tabelas.cotacaoFornecedor).toHaveLength(1);
  });

  it("remover apaga o fornecedor e as respostas dele, mas mantem o cadastro e os itens", async () => {
    const { prisma, service } = montar();
    const id = await semearCotacao(prisma);
    const f = await service.adicionar(id, { origem: "athos", idfornecedorAthos: 5 });
    const item = await prisma.cotacaoItem.create({ data: { cotacaoId: id, codigo: "I01", sequencia: 1, nome: "Item", quantidade: "1.000" } });
    await prisma.cotacaoResposta.create({ data: { cotacaoItemId: item.id, cotacaoFornecedorId: f.id, precoUnitario: "2.5000", origem: "MANUAL" } });

    expect(await service.remover(id, f.id)).toEqual({ removido: true, codigo: "F01" });
    expect(prisma._tabelas.cotacaoFornecedor).toHaveLength(0);
    expect(prisma._tabelas.cotacaoResposta).toHaveLength(0);
    expect(prisma._tabelas.cotacaoItem).toHaveLength(1);
    expect(prisma._tabelas.fornecedorRegistro).toHaveLength(1);
  });
});

describe("garantia de somente leitura no Athos (COT-12, T-61-23)", () => {
  it("o stub do Athos so expoe leitura e os fluxos de fornecedor nunca precisam de escrita", async () => {
    const { prisma, athos, service } = montar();
    expect(Object.keys(athos).sort()).toEqual(["buscarFornecedores", "obterFornecedores"]);

    const id = await semearCotacao(prisma);
    athos.buscarFornecedores.mockResolvedValue([athosForn()]);
    await service.buscar("alfa");
    const f = await service.adicionar(id, { origem: "athos", idfornecedorAthos: 5, whatsapp: "12 99999-8888" });
    await service.atualizar(id, f.id, { email: "novo@alfa.com.br" });
    await service.remover(id, f.id);

    expect(athos.buscarFornecedores).toHaveBeenCalled();
    expect(athos.obterFornecedores).toHaveBeenCalled();
  });
});
