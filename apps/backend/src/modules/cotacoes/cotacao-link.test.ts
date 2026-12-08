/**
 * Servico do link publico de fornecedor (plano 61-08, D-17): gerar, revogar, garantir, leitura publica e envio de
 * precos pelo validador e gravador compartilhados. Prisma em memoria; relogio injetado.
 */
import { Logger } from "@nestjs/common";

import { criarPrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import type { PrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import { CotacaoLinkService } from "./cotacao-link.service";
import { CotacaoError } from "./cotacoes.errors";

const BASE = "https://app.exemplo.test";
const T0 = new Date("2026-12-08T15:00:00.000Z");
const MS_DIA = 86_400_000;

interface Cenario {
  cotacaoId: string;
  f1: string;
  f2: string;
  itens: Record<string, string>;
}

function montar(env: Record<string, string | undefined> = { APP_BASE_URL: BASE }) {
  const prisma = criarPrismaCotacaoFake();
  const config = { get: (k: string) => env[k] };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const service = new CotacaoLinkService(prisma as any, config as any);
  let agora = T0;
  service.agora = () => agora;
  return {
    prisma,
    service,
    avancar: (ms: number) => {
      agora = new Date(agora.getTime() + ms);
    },
  };
}

async function semear(prisma: PrismaCotacaoFake, status = "ABERTA", numero = 7): Promise<Cenario> {
  const c = await prisma.cotacao.create({ data: { numeroCotacao: numero, status } });
  const itens: Record<string, string> = {};
  for (const [n, nome] of ["Papel A4 75g", "Caneta azul", "Grampo 26/6"].entries()) {
    const codigo = `I0${n + 1}`;
    const i = await prisma.cotacaoItem.create({
      data: {
        cotacaoId: c.id,
        codigo,
        sequencia: n + 1,
        nome,
        quantidade: n === 1 ? "2.500" : "10.000",
        unidade: "UN",
        observacao: "NOTA INTERNA SECRETA",
        idprodutoAthos: 900 + n,
        nomeAthos: "Nome no Athos",
      },
    });
    itens[codigo] = i.id;
  }
  const f1 = await prisma.cotacaoFornecedor.create({
    data: { cotacaoId: c.id, codigo: "F01", nome: "Alfa Papelaria", documento: "12345678000199", email: "alfa@x.test", observacao: "ruim de prazo" },
  });
  const f2 = await prisma.cotacaoFornecedor.create({ data: { cotacaoId: c.id, codigo: "F02", nome: "Beta Distribuidora" } });
  return { cotacaoId: c.id, f1: f1.id, f2: f2.id, itens };
}

function tokenDaUrl(url: string): string {
  const m = /\/cotacao\/([0-9a-f]{48})$/.exec(url);
  if (!m) throw new Error("url sem token");
  return m[1];
}

describe("CotacaoLinkService (plano 61-08)", () => {
  let logSpies: jest.SpyInstance[];
  let linhasDeLog: string[];

  beforeEach(() => {
    linhasDeLog = [];
    const captura = (...args: unknown[]) => {
      linhasDeLog.push(args.map(String).join(" "));
    };
    logSpies = (["log", "warn", "error", "debug", "verbose"] as const).map((m) => jest.spyOn(Logger.prototype, m).mockImplementation(captura));
  });

  afterEach(() => {
    for (const s of logSpies) s.mockRestore();
  });

  describe("gerar", () => {
    it("devolve url e expiracao padrao de 7 dias e grava o token, limpando a revogacao", async () => {
      const { prisma, service } = montar();
      const c = await semear(prisma);
      await prisma.cotacaoFornecedor.update({ where: { id: c.f1 }, data: { linkRevogadoEm: T0 } });

      const r = await service.gerar(c.cotacaoId, c.f1);

      expect(r.url).toMatch(new RegExp(`^${BASE}/cotacao/[0-9a-f]{48}$`));
      expect(r.expiraEm.getTime()).toBe(T0.getTime() + 7 * MS_DIA);
      const f = await prisma.cotacaoFornecedor.findUnique({ where: { id: c.f1 } });
      expect(f.linkToken).toBe(tokenDaUrl(r.url));
      expect(f.linkRevogadoEm).toBeNull();
      expect(f.linkExpiraEm.getTime()).toBe(r.expiraEm.getTime());
    });

    it("usa COTACAO_LINK_VALIDADE_DIAS quando valido e cai no padrao quando fora de 1 a 30", async () => {
      const a = montar({ APP_BASE_URL: BASE, COTACAO_LINK_VALIDADE_DIAS: "15" });
      const ca = await semear(a.prisma);
      expect((await a.service.gerar(ca.cotacaoId, ca.f1)).expiraEm.getTime()).toBe(T0.getTime() + 15 * MS_DIA);

      const b = montar({ APP_BASE_URL: BASE, COTACAO_LINK_VALIDADE_DIAS: "99" });
      const cb = await semear(b.prisma);
      expect((await b.service.gerar(cb.cotacaoId, cb.f1)).expiraEm.getTime()).toBe(T0.getTime() + 7 * MS_DIA);
    });

    it("validadeDias explicita vale de 1 a 30 e fora disso e 422 VALOR_INVALIDO", async () => {
      const { prisma, service } = montar();
      const c = await semear(prisma);
      expect((await service.gerar(c.cotacaoId, c.f1, { validadeDias: 1 })).expiraEm.getTime()).toBe(T0.getTime() + MS_DIA);
      expect((await service.gerar(c.cotacaoId, c.f1, { validadeDias: 30 })).expiraEm.getTime()).toBe(T0.getTime() + 30 * MS_DIA);
      for (const dias of [0, 31, -1, 2.5]) {
        await expect(service.gerar(c.cotacaoId, c.f1, { validadeDias: dias })).rejects.toMatchObject({ codigo: "VALOR_INVALIDO", status: 422 });
      }
    });

    it("cada chamada grava um token novo e o anterior para de funcionar", async () => {
      const { prisma, service } = montar();
      const c = await semear(prisma);
      const um = await service.gerar(c.cotacaoId, c.f1);
      const dois = await service.gerar(c.cotacaoId, c.f1);
      expect(tokenDaUrl(um.url)).not.toBe(tokenDaUrl(dois.url));
      expect(await service.obterPublica(tokenDaUrl(um.url))).toEqual({ estado: "INDISPONIVEL" });
      expect((await service.obterPublica(tokenDaUrl(dois.url))).estado).toBe("ABERTA");
      expect(await service.responderPublica(tokenDaUrl(um.url), [{ codigo: "I01", preco: "5,00" }])).toEqual({ tipo: "INDISPONIVEL" });
    });

    it("funciona em RASCUNHO e ABERTA; FECHADA e CANCELADA sao 409 COTACAO_NAO_EDITAVEL", async () => {
      const { prisma, service } = montar();
      const rasc = await semear(prisma, "RASCUNHO", 1);
      expect((await service.gerar(rasc.cotacaoId, rasc.f1)).url).toContain("/cotacao/");
      for (const [i, status] of ["FECHADA", "CANCELADA"].entries()) {
        const c = await semear(prisma, status, 10 + i);
        await expect(service.gerar(c.cotacaoId, c.f1)).rejects.toMatchObject({ codigo: "COTACAO_NAO_EDITAVEL", status: 409 });
      }
    });

    it("fornecedor de outra cotacao e 404 FORNECEDOR_NAO_ENCONTRADO", async () => {
      const { prisma, service } = montar();
      const a = await semear(prisma, "ABERTA", 1);
      const b = await semear(prisma, "ABERTA", 2);
      await expect(service.gerar(a.cotacaoId, b.f1)).rejects.toMatchObject({ codigo: "FORNECEDOR_NAO_ENCONTRADO", status: 404 });
      await expect(service.gerar(a.cotacaoId, "00000000-0000-4000-8000-000000000000")).rejects.toMatchObject({ status: 404 });
      await expect(service.revogar(a.cotacaoId, b.f1)).rejects.toMatchObject({ status: 404 });
    });

    it("sem APP_BASE_URL falha com LINK_INDISPONIVEL e nada e alterado", async () => {
      const { prisma, service } = montar({});
      const c = await semear(prisma);
      await expect(service.gerar(c.cotacaoId, c.f1)).rejects.toBeInstanceOf(CotacaoError);
      const f = await prisma.cotacaoFornecedor.findUnique({ where: { id: c.f1 } });
      expect(f.linkToken).toBeNull();
    });
  });

  describe("revogar e garantirLink", () => {
    it("revogar marca linkRevogadoEm, mantem o token e a leitura publica responde o estado generico", async () => {
      const { prisma, service } = montar();
      const c = await semear(prisma);
      const { url } = await service.gerar(c.cotacaoId, c.f1);
      const token = tokenDaUrl(url);

      expect(await service.revogar(c.cotacaoId, c.f1)).toEqual({ revogado: true });

      const f = await prisma.cotacaoFornecedor.findUnique({ where: { id: c.f1 } });
      expect(f.linkToken).toBe(token);
      expect(f.linkRevogadoEm).toEqual(T0);
      expect(await service.obterPublica(token)).toEqual({ estado: "INDISPONIVEL" });
      expect(await service.responderPublica(token, [{ codigo: "I01", preco: "5,00" }])).toEqual({ tipo: "INDISPONIVEL" });
    });

    it("garantirLink reaproveita o link ativo (mesma URL e mesma expiracao)", async () => {
      const { prisma, service, avancar } = montar();
      const c = await semear(prisma);
      const um = await service.garantirLink(c.cotacaoId, c.f1);
      avancar(MS_DIA);
      const dois = await service.garantirLink(c.cotacaoId, c.f1);
      expect(dois.url).toBe(um.url);
      expect(dois.expiraEm.getTime()).toBe(um.expiraEm.getTime());
    });

    it("garantirLink gera outro quando o link esta revogado, expirado ou nao existe", async () => {
      const { prisma, service, avancar } = montar();
      const c = await semear(prisma);
      const primeiro = await service.garantirLink(c.cotacaoId, c.f1);
      await service.revogar(c.cotacaoId, c.f1);
      const aposRevogar = await service.garantirLink(c.cotacaoId, c.f1);
      expect(aposRevogar.url).not.toBe(primeiro.url);

      avancar(8 * MS_DIA);
      const aposExpirar = await service.garantirLink(c.cotacaoId, c.f1);
      expect(aposExpirar.url).not.toBe(aposRevogar.url);
      expect(aposExpirar.expiraEm.getTime()).toBeGreaterThan(T0.getTime() + 8 * MS_DIA);
    });
  });

  describe("obterPublica", () => {
    it("token malformado responde INDISPONIVEL sem consultar o banco", async () => {
      const { prisma, service } = montar();
      const espiao = jest.spyOn(prisma.cotacaoFornecedor, "findUnique");
      for (const t of ["", "abc", "A".repeat(48), `${"a".repeat(47)}!`, "../etc/passwd"]) {
        expect(await service.obterPublica(t)).toEqual({ estado: "INDISPONIVEL" });
      }
      expect(espiao).not.toHaveBeenCalled();
    });

    it("token desconhecido (formato valido) responde INDISPONIVEL", async () => {
      const { service } = montar();
      expect(await service.obterPublica("b".repeat(48))).toEqual({ estado: "INDISPONIVEL" });
    });

    it("cotacao nao ABERTA (RASCUNHO, FECHADA, CANCELADA) responde INDISPONIVEL", async () => {
      const { prisma, service } = montar();
      const c = await semear(prisma, "ABERTA");
      const token = tokenDaUrl((await service.gerar(c.cotacaoId, c.f1)).url);
      for (const status of ["RASCUNHO", "FECHADA", "CANCELADA"]) {
        await prisma.cotacao.update({ where: { id: c.cotacaoId }, data: { status } });
        expect(await service.obterPublica(token)).toEqual({ estado: "INDISPONIVEL" });
      }
    });

    it("expiracao com relogio injetado: 1 ms antes vale, no instante exato nao", async () => {
      const { prisma, service, avancar } = montar();
      const c = await semear(prisma);
      const r = await service.gerar(c.cotacaoId, c.f1, { validadeDias: 2 });
      const token = tokenDaUrl(r.url);
      avancar(2 * MS_DIA - 1);
      expect((await service.obterPublica(token)).estado).toBe("ABERTA");
      avancar(1);
      expect(await service.obterPublica(token)).toEqual({ estado: "INDISPONIVEL" });
      expect(await service.responderPublica(token, [{ codigo: "I01", preco: "5,00" }])).toEqual({ tipo: "INDISPONIVEL" });
    });

    it("devolve numero neutro, nome do proprio fornecedor, itens por sequencia e a data de expiracao", async () => {
      const { prisma, service } = montar();
      const c = await semear(prisma);
      const r = await service.gerar(c.cotacaoId, c.f1);
      const view = await service.obterPublica(tokenDaUrl(r.url));
      expect(view).toEqual({
        estado: "ABERTA",
        numero: "C-0007",
        fornecedorNome: "Alfa Papelaria",
        expiraEm: r.expiraEm,
        itens: [
          { codigo: "I01", nome: "Papel A4 75g", quantidade: "10", unidade: "UN", preco: null, prazoDias: null, observacao: null },
          { codigo: "I02", nome: "Caneta azul", quantidade: "2.5", unidade: "UN", preco: null, prazoDias: null, observacao: null },
          { codigo: "I03", nome: "Grampo 26/6", quantidade: "10", unidade: "UN", preco: null, prazoDias: null, observacao: null },
        ],
      });
    });

    it("atualiza linkUltimoAcessoEm", async () => {
      const { prisma, service, avancar } = montar();
      const c = await semear(prisma);
      const token = tokenDaUrl((await service.gerar(c.cotacaoId, c.f1)).url);
      avancar(5000);
      await service.obterPublica(token);
      const f = await prisma.cotacaoFornecedor.findUnique({ where: { id: c.f1 } });
      expect(f.linkUltimoAcessoEm).toEqual(new Date(T0.getTime() + 5000));
    });

    it("mostra as respostas do proprio fornecedor (DESCARTADA aparece como vazia) e nunca as de outro", async () => {
      const { prisma, service } = montar();
      const c = await semear(prisma);
      const token1 = tokenDaUrl((await service.gerar(c.cotacaoId, c.f1)).url);
      await prisma.cotacaoResposta.create({
        data: { cotacaoItemId: c.itens.I01, cotacaoFornecedorId: c.f1, precoUnitario: "12.5000", prazoDias: 3, observacao: "pix", origem: "CSV" },
      });
      await prisma.cotacaoResposta.create({
        data: { cotacaoItemId: c.itens.I02, cotacaoFornecedorId: c.f1, precoUnitario: "1.2500", origem: "CSV", situacao: "DESCARTADA" },
      });
      await prisma.cotacaoResposta.create({
        data: { cotacaoItemId: c.itens.I03, cotacaoFornecedorId: c.f2, precoUnitario: "99.0000", origem: "CSV" },
      });

      const view = await service.obterPublica(token1);
      if (view.estado !== "ABERTA") throw new Error("esperava ABERTA");
      expect(view.itens.map((i) => [i.codigo, i.preco, i.prazoDias, i.observacao])).toEqual([
        ["I01", "12,50", 3, "pix"],
        ["I02", null, null, null],
        ["I03", null, null, null],
      ]);
    });

    it("preco com 3 ou 4 decimais volta com virgula (sem a forma ambigua 12.125)", async () => {
      const { prisma, service } = montar();
      const c = await semear(prisma);
      const token = tokenDaUrl((await service.gerar(c.cotacaoId, c.f1)).url);
      await prisma.cotacaoResposta.create({
        data: { cotacaoItemId: c.itens.I01, cotacaoFornecedorId: c.f1, precoUnitario: "12.1250", origem: "LINK" },
      });
      const view = await service.obterPublica(token);
      if (view.estado !== "ABERTA") throw new Error("esperava ABERTA");
      expect(view.itens[0].preco).toBe("12,125");
    });

    it("o JSON publico nao tem chaves proibidas, ids, dados internos nem o proprio token", async () => {
      const { prisma, service } = montar();
      const c = await semear(prisma);
      const token = tokenDaUrl((await service.gerar(c.cotacaoId, c.f1)).url);
      await prisma.cotacaoResposta.create({
        data: { cotacaoItemId: c.itens.I01, cotacaoFornecedorId: c.f1, precoUnitario: "12.5000", origem: "LINK" },
      });
      const texto = JSON.stringify(await service.obterPublica(token));

      for (const chave of ["id", "linkToken", "observacaoInterna", "ultimoPreco", "custo", "cotacaoId", "fornecedorId", "documento", "email", "whatsapp", "idprodutoAthos", "nomeAthos", "situacao", "origem"]) {
        expect(texto).not.toContain(`"${chave}":`);
      }
      expect(texto).not.toContain(token);
      expect(texto).not.toContain("NOTA INTERNA SECRETA");
      expect(texto).not.toContain("Beta Distribuidora");
      expect(texto).not.toContain("12345678000199");
      expect(texto).not.toContain("ruim de prazo");
      expect(texto).not.toContain(c.cotacaoId);
      expect(texto).not.toContain(c.f1);
    });
  });

  describe("responderPublica", () => {
    async function aberta(env?: Record<string, string | undefined>) {
      const ctx = montar(env);
      const c = await semear(ctx.prisma);
      const token = tokenDaUrl((await ctx.service.gerar(c.cotacaoId, c.f1)).url);
      return { ...ctx, c, token };
    }

    it("token malformado ou desconhecido responde INDISPONIVEL e nada e gravado", async () => {
      const { prisma, service, c } = await aberta();
      expect(await service.responderPublica("zzz", [{ codigo: "I01", preco: "5,00" }])).toEqual({ tipo: "INDISPONIVEL" });
      expect(await service.responderPublica("c".repeat(48), [{ codigo: "I01", preco: "5,00" }])).toEqual({ tipo: "INDISPONIVEL" });
      expect(await prisma.cotacaoResposta.count({ where: { cotacaoFornecedorId: c.f1 } })).toBe(0);
    });

    it("grava origem LINK PENDENTE com o preco canonico e devolve contagens e expiracao", async () => {
      const { prisma, service, c, token } = await aberta();
      const r = await service.responderPublica(token, [
        { codigo: "I01", preco: "12,50", prazoDias: "3", observacao: "entrega no sabado" },
        { codigo: "I02", preco: "R$ 1.234,50" },
        { codigo: "I03", preco: "  " },
      ]);
      expect(r).toMatchObject({ tipo: "OK", gravadas: 2, mantidas: 0, semPreco: 1 });
      const linhas = await prisma.cotacaoResposta.findMany({ where: { cotacaoFornecedorId: c.f1 }, orderBy: { precoUnitario: "asc" } });
      expect(linhas).toHaveLength(2);
      for (const l of linhas) {
        expect(l.origem).toBe("LINK");
        expect(l.situacao).toBe("PENDENTE");
        expect(l.importacaoId).toBeNull();
      }
      const i01 = linhas.find((l) => l.cotacaoItemId === c.itens.I01);
      expect(Number(i01.precoUnitario)).toBe(12.5);
      expect(i01.prazoDias).toBe(3);
      expect(i01.observacao).toBe("entrega no sabado");
    });

    it("reenviar o mesmo preco nao muda nada (mantidas) e uma ACEITA continua ACEITA", async () => {
      const { prisma, service, c, token } = await aberta();
      await service.responderPublica(token, [{ codigo: "I01", preco: "12,50" }]);
      await prisma.cotacaoResposta.updateMany({ where: { cotacaoFornecedorId: c.f1 }, data: { situacao: "ACEITA" } });

      const r = await service.responderPublica(token, [{ codigo: "I01", preco: "12.50" }]);
      expect(r).toMatchObject({ tipo: "OK", gravadas: 0, mantidas: 1 });
      const linha = (await prisma.cotacaoResposta.findMany({ where: { cotacaoFornecedorId: c.f1 } }))[0];
      expect(linha.situacao).toBe("ACEITA");
    });

    it("preco corrigido volta uma ACEITA para PENDENTE", async () => {
      const { prisma, service, c, token } = await aberta();
      await service.responderPublica(token, [{ codigo: "I01", preco: "12,50" }]);
      await prisma.cotacaoResposta.updateMany({ where: { cotacaoFornecedorId: c.f1 }, data: { situacao: "ACEITA" } });

      const r = await service.responderPublica(token, [{ codigo: "I01", preco: "11,90" }]);
      expect(r).toMatchObject({ tipo: "OK", gravadas: 1, mantidas: 0 });
      const linha = (await prisma.cotacaoResposta.findMany({ where: { cotacaoFornecedorId: c.f1 } }))[0];
      expect(linha.situacao).toBe("PENDENTE");
      expect(Number(linha.precoUnitario)).toBe(11.9);
      expect(await prisma.cotacaoResposta.count({ where: { cotacaoFornecedorId: c.f1 } })).toBe(1);
    });

    it("preco em branco e ignorado e nao apaga a resposta anterior", async () => {
      const { prisma, service, c, token } = await aberta();
      await service.responderPublica(token, [{ codigo: "I01", preco: "12,50" }]);
      const r = await service.responderPublica(token, [{ codigo: "I01", preco: "" }]);
      expect(r).toMatchObject({ tipo: "OK", gravadas: 0, semPreco: 1 });
      expect(await prisma.cotacaoResposta.count({ where: { cotacaoFornecedorId: c.f1 } })).toBe(1);
    });

    it("erros de validacao devolvem INVALIDO por item e nada e salvo (nem as linhas boas)", async () => {
      const { prisma, service, c, token } = await aberta();
      const r = await service.responderPublica(token, [
        { codigo: "I01", preco: "12,50" },
        { codigo: "I02", preco: "1.250" },
        { codigo: "I03", preco: "abc" },
        { codigo: "I99", preco: "5,00" },
      ]);
      expect(r.tipo).toBe("INVALIDO");
      if (r.tipo !== "INVALIDO") return;
      expect(r.erros.map((e) => e.item)).toEqual(["I02", "I03", "I99"]);
      expect(r.erros.every((e) => e.mensagem.length > 0)).toBe(true);
      expect(await prisma.cotacaoResposta.count({ where: { cotacaoFornecedorId: c.f1 } })).toBe(0);
    });

    it("prazo invalido, observacao longa e item duplicado sao erros", async () => {
      const { service, token } = await aberta();
      const prazo = await service.responderPublica(token, [{ codigo: "I01", preco: "5,00", prazoDias: "9999" }]);
      expect(prazo.tipo).toBe("INVALIDO");
      const longa = await service.responderPublica(token, [{ codigo: "I01", preco: "5,00", observacao: "x".repeat(501) }]);
      expect(longa.tipo).toBe("INVALIDO");
      const dup = await service.responderPublica(token, [
        { codigo: "I01", preco: "5,00" },
        { codigo: "i01", preco: "6,00" },
      ]);
      expect(dup.tipo).toBe("INVALIDO");
      if (dup.tipo === "INVALIDO") expect(dup.erros.map((e) => e.item)).toEqual(["I01", "I01"]);
    });

    it("cotacao fechada, link revogado ou expirado: INDISPONIVEL e nada gravado", async () => {
      const { prisma, service, c, token, avancar } = await aberta();
      await prisma.cotacao.update({ where: { id: c.cotacaoId }, data: { status: "FECHADA" } });
      expect(await service.responderPublica(token, [{ codigo: "I01", preco: "5,00" }])).toEqual({ tipo: "INDISPONIVEL" });
      await prisma.cotacao.update({ where: { id: c.cotacaoId }, data: { status: "ABERTA" } });
      avancar(8 * MS_DIA);
      expect(await service.responderPublica(token, [{ codigo: "I01", preco: "5,00" }])).toEqual({ tipo: "INDISPONIVEL" });
      expect(await prisma.cotacaoResposta.count({ where: {} })).toBe(0);
    });

    it("recheca dentro da transacao: cotacao fechada ou token renovado no meio do envio gera INDISPONIVEL", async () => {
      const { prisma, service, c, token } = await aberta();
      const original = prisma.$transaction;
      let fecharAntes = true;
      prisma.$transaction = (async (fn: unknown) => {
        if (fecharAntes) await prisma.cotacao.update({ where: { id: c.cotacaoId }, data: { status: "FECHADA" } });
        return original(fn as never);
      }) as typeof prisma.$transaction;

      expect(await service.responderPublica(token, [{ codigo: "I01", preco: "5,00" }])).toEqual({ tipo: "INDISPONIVEL" });
      expect(await prisma.cotacaoResposta.count({ where: {} })).toBe(0);

      fecharAntes = false;
      prisma.$transaction = original;
      await prisma.cotacao.update({ where: { id: c.cotacaoId }, data: { status: "ABERTA" } });
      prisma.$transaction = (async (fn: unknown) => {
        await service.gerar(c.cotacaoId, c.f1);
        return original(fn as never);
      }) as typeof prisma.$transaction;
      expect(await service.responderPublica(token, [{ codigo: "I01", preco: "5,00" }])).toEqual({ tipo: "INDISPONIVEL" });
      expect(await prisma.cotacaoResposta.count({ where: {} })).toBe(0);
    });

    it("isolamento: dois fornecedores com tokens diferentes escrevem so nas proprias linhas", async () => {
      const { prisma, service, c } = await aberta();
      const t1 = tokenDaUrl((await service.gerar(c.cotacaoId, c.f1)).url);
      const t2 = tokenDaUrl((await service.gerar(c.cotacaoId, c.f2)).url);

      await service.responderPublica(t1, [{ codigo: "I01", preco: "10,00" }]);
      await service.responderPublica(t2, [{ codigo: "I01", preco: "20,00" }, { codigo: "I02", preco: "3,00" }]);

      const do1 = await prisma.cotacaoResposta.findMany({ where: { cotacaoFornecedorId: c.f1 } });
      const do2 = await prisma.cotacaoResposta.findMany({ where: { cotacaoFornecedorId: c.f2 } });
      expect(do1.map((l) => Number(l.precoUnitario))).toEqual([10]);
      expect(do2.map((l) => Number(l.precoUnitario)).sort((a, b) => a - b)).toEqual([3, 20]);

      // O fornecedor 1 nao ve o preco do 2 na leitura.
      const view = await service.obterPublica(t1);
      if (view.estado !== "ABERTA") throw new Error("esperava ABERTA");
      expect(view.itens.map((i) => i.preco)).toEqual(["10,00", null, null]);
    });

    it("itens de outra cotacao nao existem para o fornecedor (codigo inexistente)", async () => {
      const ctx = await aberta();
      const outra = await semear(ctx.prisma, "ABERTA", 99);
      await ctx.prisma.cotacaoItem.create({
        data: { cotacaoId: outra.cotacaoId, codigo: "I77", sequencia: 4, nome: "Item da outra", quantidade: "1.000" },
      });
      const r = await ctx.service.responderPublica(ctx.token, [{ codigo: "I77", preco: "5,00" }]);
      expect(r.tipo).toBe("INVALIDO");
      expect(await ctx.prisma.cotacaoResposta.count({ where: {} })).toBe(0);
    });

    it("fluxo de revisao: uma linha LINK PENDENTE e aceita; reenviar igual mantem; mudar volta a PENDENTE", async () => {
      const { prisma, service, c, token } = await aberta();
      await service.responderPublica(token, [{ codigo: "I01", preco: "8,00" }]);
      const linha = (await prisma.cotacaoResposta.findMany({ where: { cotacaoFornecedorId: c.f1 } }))[0];
      expect(linha.situacao).toBe("PENDENTE");
      expect(linha.origem).toBe("LINK");

      await prisma.cotacaoResposta.update({ where: { id: linha.id }, data: { situacao: "ACEITA" } });
      await service.responderPublica(token, [{ codigo: "I01", preco: "8,00" }]);
      expect((await prisma.cotacaoResposta.findUnique({ where: { id: linha.id } })).situacao).toBe("ACEITA");

      await service.responderPublica(token, [{ codigo: "I01", preco: "7,50" }]);
      expect((await prisma.cotacaoResposta.findUnique({ where: { id: linha.id } })).situacao).toBe("PENDENTE");
    });
  });

  describe("o token nunca aparece em log, erro ou retorno de erro", () => {
    it("nenhuma linha de log, mensagem ou erro de validacao contem o token", async () => {
      const { prisma, service } = montar();
      const c = await semear(prisma);
      const r = await service.gerar(c.cotacaoId, c.f1);
      const token = tokenDaUrl(r.url);

      await service.obterPublica(token);
      const invalido = await service.responderPublica(token, [{ codigo: "I01", preco: "1.250" }]);
      await service.responderPublica(token, [{ codigo: "I01", preco: "5,00" }]);
      await service.revogar(c.cotacaoId, c.f1);
      await service.obterPublica(token);
      await service.responderPublica(token, [{ codigo: "I01", preco: "5,00" }]);
      await service.garantirLink(c.cotacaoId, c.f1);

      expect(linhasDeLog.length).toBeGreaterThan(0);
      expect(linhasDeLog.join("\n")).not.toContain(token);
      expect(JSON.stringify(invalido)).not.toContain(token);

      const f2 = await prisma.cotacaoFornecedor.findUnique({ where: { id: c.f2 } });
      expect(f2.linkToken).toBeNull();
    });
  });
});
