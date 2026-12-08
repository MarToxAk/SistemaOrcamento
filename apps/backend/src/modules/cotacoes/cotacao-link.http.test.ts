/**
 * HTTP do link publico de fornecedor (plano 61-08, D-17): guards reais (InternalAuthGuard global e AdminAuthGuard via
 * @AdminOnly), ValidationPipe igual ao main.ts, Prisma em memoria e o servico real. Os limitadores sao injetados com
 * limites minimos onde o teste precisa provocar o 429.
 */
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";

import { PrismaService } from "../database/prisma.service";
import { LimitadorJanela } from "../pesquisa/pesquisa-regras";
import { InternalAuthGuard } from "../security/internal-auth.guard";
import { criarPrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import type { PrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import { CotacaoLinkAdminController } from "./cotacao-link.admin.controller";
import { CotacaoLinkPublicController, LIMITADORES_COTACAO_PUBLICA } from "./cotacao-link.public.controller";
import type { LimitadoresCotacaoPublica } from "./cotacao-link.public.controller";
import { CotacaoLinkService } from "./cotacao-link.service";
import { CotacaoRevisaoService } from "./cotacao-revisao.service";
import { CotacoesController } from "./cotacoes.controller";
import { CotacoesService } from "./cotacoes.service";

const CHAVE_INTERNA = "chave-interna-teste-61-08";
const CHAVE_ADMIN = "chave-admin-teste-61-08";
const BASE_APP = "https://app.exemplo.test";
const UUID_INEXISTENTE = "11111111-1111-4111-8111-111111111111";

interface Resposta {
  status: number;
  texto: string;
  json: any;
}

interface Cenario {
  cotacaoId: string;
  f1: string;
  f2: string;
}

interface Ambiente {
  app: INestApplication;
  base: string;
  prisma: PrismaCotacaoFake;
  fechar: () => Promise<void>;
}

async function subir(limitadores?: Partial<LimitadoresCotacaoPublica>): Promise<Ambiente> {
  const prisma = criarPrismaCotacaoFake();
  const env: Record<string, string | undefined> = { ...process.env, INTERNAL_API_KEY: CHAVE_INTERNA, ADMIN_API_KEY: CHAVE_ADMIN, APP_BASE_URL: BASE_APP };
  const modulo = await Test.createTestingModule({
    controllers: [CotacaoLinkAdminController, CotacaoLinkPublicController, CotacoesController],
    providers: [
      CotacaoLinkService,
      CotacaoRevisaoService,
      CotacoesService,
      { provide: PrismaService, useValue: prisma },
      { provide: ConfigService, useValue: { get: (k: string) => env[k] } },
      { provide: APP_GUARD, useClass: InternalAuthGuard },
      ...(limitadores ? [{ provide: LIMITADORES_COTACAO_PUBLICA, useValue: limitadores }] : []),
    ],
  }).compile();
  const app = modulo.createNestApplication();
  app.setGlobalPrefix("api");
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  await app.listen(0, "127.0.0.1");
  const base = (await app.getUrl()).replace("[::1]", "127.0.0.1");
  return { app, base, prisma, fechar: () => app.close() };
}

async function semear(prisma: PrismaCotacaoFake, status = "ABERTA", numero = 7): Promise<Cenario> {
  const c = await prisma.cotacao.create({ data: { numeroCotacao: numero, status } });
  for (const [n, nome] of ["Papel A4 75g", "Caneta azul", "Grampo 26/6"].entries()) {
    await prisma.cotacaoItem.create({
      data: { cotacaoId: c.id, codigo: `I0${n + 1}`, sequencia: n + 1, nome, quantidade: "10.000", unidade: "UN", observacao: "INTERNO" },
    });
  }
  const f1 = await prisma.cotacaoFornecedor.create({ data: { cotacaoId: c.id, codigo: "F01", nome: "Alfa Papelaria" } });
  const f2 = await prisma.cotacaoFornecedor.create({ data: { cotacaoId: c.id, codigo: "F02", nome: "Beta Distribuidora" } });
  return { cotacaoId: c.id, f1: f1.id, f2: f2.id };
}

function chamadorDe(amb: () => Ambiente) {
  return async function chamar(
    metodo: string,
    caminho: string,
    opcoes: { corpo?: unknown; interna?: string | null; admin?: string | null; ip?: string } = {},
  ): Promise<Resposta> {
    const h: Record<string, string> = { "content-type": "application/json" };
    if (opcoes.interna) h["x-internal-api-key"] = opcoes.interna;
    if (opcoes.admin) h["x-admin-api-key"] = opcoes.admin;
    if (opcoes.ip) h["x-client-ip"] = opcoes.ip;
    const res = await fetch(`${amb().base}/api${caminho}`, {
      method: metodo,
      headers: h,
      body: opcoes.corpo === undefined ? undefined : JSON.stringify(opcoes.corpo),
    });
    const texto = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(texto);
    } catch {
      json = null;
    }
    return { status: res.status, texto, json };
  };
}

const ADMIN = { interna: CHAVE_INTERNA, admin: CHAVE_ADMIN };

function tokenDaUrl(url: string): string {
  const m = /\/cotacao\/([0-9a-f]{48})$/.exec(url);
  if (!m) throw new Error("url sem token");
  return m[1];
}

describe("Link publico de fornecedor (HTTP, 61-08)", () => {
  let amb: Ambiente;
  const chamar = chamadorDe(() => amb);

  beforeAll(async () => {
    // Limites folgados: os testes de fluxo fazem muitas chamadas pelo mesmo socket local (balde compartilhado de 20/min).
    const folga = () => new LimitadorJanela(100_000, 60_000);
    amb = await subir({ porIpReal: folga(), porIpSocketCompartilhado: folga(), porToken: folga(), tetoDaRota: folga() });
  });

  afterAll(async () => {
    await amb.fechar();
  });

  beforeEach(() => {
    for (const t of Object.values(amb.prisma._tabelas)) t.length = 0;
  });

  async function gerarLink(c: Cenario, fornecedorId = c.f1): Promise<{ url: string; token: string }> {
    const r = await chamar("POST", `/cotacoes/${c.cotacaoId}/fornecedores/${fornecedorId}/link`, { ...{ corpo: {} }, ...ADMIN });
    expect(r.status).toBe(201);
    return { url: r.json.url, token: tokenDaUrl(r.json.url) };
  }

  it("as rotas admin exigem a chave admin: so com a chave interna e 401 e nada muda", async () => {
    const c = await semear(amb.prisma);
    const so = { interna: CHAVE_INTERNA };
    const post = await chamar("POST", `/cotacoes/${c.cotacaoId}/fornecedores/${c.f1}/link`, { corpo: {}, ...so });
    const del = await chamar("DELETE", `/cotacoes/${c.cotacaoId}/fornecedores/${c.f1}/link`, so);
    const nenhuma = await chamar("POST", `/cotacoes/${c.cotacaoId}/fornecedores/${c.f1}/link`, { corpo: {} });
    expect([post.status, del.status, nenhuma.status]).toEqual([401, 401, 401]);
    expect((await amb.prisma.cotacaoFornecedor.findUnique({ where: { id: c.f1 } })).linkToken).toBeNull();
  });

  it("POST gera o link (201 com url e expiraEm); DELETE revoga (200 { revogado: true })", async () => {
    const c = await semear(amb.prisma);
    const gerar = await chamar("POST", `/cotacoes/${c.cotacaoId}/fornecedores/${c.f1}/link`, { corpo: { validadeDias: 3 }, ...ADMIN });
    expect(gerar.status).toBe(201);
    expect(gerar.json.url).toMatch(new RegExp(`^${BASE_APP}/cotacao/[0-9a-f]{48}$`));
    const dias = (new Date(gerar.json.expiraEm).getTime() - Date.now()) / 86_400_000;
    expect(dias).toBeGreaterThan(2.9);
    expect(dias).toBeLessThanOrEqual(3);

    const revogar = await chamar("DELETE", `/cotacoes/${c.cotacaoId}/fornecedores/${c.f1}/link`, ADMIN);
    expect(revogar.status).toBe(200);
    expect(revogar.json).toEqual({ revogado: true });
  });

  it("POST aceita corpo ausente (validade padrao) e valida ids e validadeDias", async () => {
    const c = await semear(amb.prisma);
    const semCorpo = await chamar("POST", `/cotacoes/${c.cotacaoId}/fornecedores/${c.f1}/link`, ADMIN);
    expect(semCorpo.status).toBe(201);
    const invalidos: Array<[string, string, unknown]> = [
      ["POST", `/cotacoes/nao-e-uuid/fornecedores/${c.f1}/link`, {}],
      ["POST", `/cotacoes/${c.cotacaoId}/fornecedores/nao-e-uuid/link`, {}],
      ["POST", `/cotacoes/${c.cotacaoId}/fornecedores/${c.f1}/link`, { validadeDias: 0 }],
      ["POST", `/cotacoes/${c.cotacaoId}/fornecedores/${c.f1}/link`, { validadeDias: 31 }],
      ["POST", `/cotacoes/${c.cotacaoId}/fornecedores/${c.f1}/link`, { validadeDias: "7" }],
      ["POST", `/cotacoes/${c.cotacaoId}/fornecedores/${c.f1}/link`, { token: "x".repeat(48) }],
      ["DELETE", `/cotacoes/nao-e-uuid/fornecedores/${c.f1}/link`, undefined],
    ];
    for (const [metodo, caminho, corpo] of invalidos) {
      const r = await chamar(metodo, caminho, { corpo, ...ADMIN });
      expect({ caminho, corpo, status: r.status }).toEqual({ caminho, corpo, status: 400 });
    }
  });

  it("fornecedor de outra cotacao e 404 e cotacao fechada e 409", async () => {
    const a = await semear(amb.prisma, "ABERTA", 1);
    const b = await semear(amb.prisma, "FECHADA", 2);
    const outro = await chamar("POST", `/cotacoes/${a.cotacaoId}/fornecedores/${b.f1}/link`, { corpo: {}, ...ADMIN });
    expect(outro.status).toBe(404);
    expect(outro.json.codigo).toBe("FORNECEDOR_NAO_ENCONTRADO");
    const semId = await chamar("POST", `/cotacoes/${a.cotacaoId}/fornecedores/${UUID_INEXISTENTE}/link`, { corpo: {}, ...ADMIN });
    expect(semId.status).toBe(404);
    const fechada = await chamar("POST", `/cotacoes/${b.cotacaoId}/fornecedores/${b.f1}/link`, { corpo: {}, ...ADMIN });
    expect(fechada.status).toBe(409);
    expect(fechada.json.codigo).toBe("COTACAO_NAO_EDITAVEL");
  });

  it("jornada completa do fornecedor, sem nenhuma chave, ate o fechamento da cotacao", async () => {
    const c = await semear(amb.prisma);
    const { token } = await gerarLink(c);

    // 1. Le a cotacao (sem chaves: a rota e publica).
    const ver = await chamar("GET", `/cotacao/publica/${token}`);
    expect(ver.status).toBe(200);
    expect(ver.json).toMatchObject({ estado: "ABERTA", numero: "C-0007", fornecedorNome: "Alfa Papelaria" });
    expect(ver.json.itens.map((i: any) => [i.codigo, i.preco])).toEqual([["I01", null], ["I02", null], ["I03", null]]);

    // 2. Envia dois precos.
    const envio = await chamar("POST", `/cotacao/publica/${token}/respostas`, {
      corpo: { itens: [{ codigo: "I01", preco: "12,50", prazoDias: "3" }, { codigo: "I02", preco: "4,10", observacao: "frete incluso" }, { codigo: "I03", preco: "" }] },
    });
    expect(envio.status).toBe(200);
    expect(envio.json).toMatchObject({ estado: "OK", gravadas: 2, mantidas: 0, semPreco: 1 });

    // 3. Reabre e ve os proprios valores.
    const de_novo = await chamar("GET", `/cotacao/publica/${token}`);
    expect(de_novo.json.itens.map((i: any) => [i.codigo, i.preco, i.prazoDias, i.observacao])).toEqual([
      ["I01", "12,50", 3, null],
      ["I02", "4,10", null, "frete incluso"],
      ["I03", null, null, null],
    ]);

    // 4. Corrige um preco.
    const corrige = await chamar("POST", `/cotacao/publica/${token}/respostas`, { corpo: { itens: [{ codigo: "I01", preco: "11,90", prazoDias: "3" }] } });
    expect(corrige.json).toMatchObject({ estado: "OK", gravadas: 1 });

    // 5. O operador ve as respostas PENDENTE com origem LINK pelo servico de revisao (plano 61-05).
    const revisao = await amb.app.get(CotacaoRevisaoService).listar(c.cotacaoId);
    expect(revisao.respostas.map((r) => [r.itemCodigo, r.fornecedorCodigo, r.situacao, r.origem])).toEqual([
      ["I01", "F01", "PENDENTE", "LINK"],
      ["I02", "F01", "PENDENTE", "LINK"],
    ]);
    expect(Number(revisao.respostas[0].precoUnitario)).toBe(11.9);

    // 6. O operador fecha a cotacao: leitura e envio ficam indisponiveis.
    await amb.prisma.cotacao.update({ where: { id: c.cotacaoId }, data: { status: "FECHADA" } });
    const lerFechada = await chamar("GET", `/cotacao/publica/${token}`);
    expect(lerFechada.status).toBe(200);
    expect(lerFechada.json).toEqual({ estado: "INDISPONIVEL" });
    const enviarFechada = await chamar("POST", `/cotacao/publica/${token}/respostas`, { corpo: { itens: [{ codigo: "I01", preco: "1,00" }] } });
    expect(enviarFechada.status).toBe(404);
    expect(enviarFechada.json).toEqual({ estado: "INDISPONIVEL" });
  });

  it("token malformado: GET responde 200 INDISPONIVEL e POST 404 INDISPONIVEL, sem eco do token", async () => {
    for (const t of ["abc", "A".repeat(48), "a".repeat(47), "a".repeat(49), "%2E%2E%2Fetc"]) {
      const ler = await chamar("GET", `/cotacao/publica/${t}`);
      expect({ t, status: ler.status, json: ler.json }).toEqual({ t, status: 200, json: { estado: "INDISPONIVEL" } });
      const enviar = await chamar("POST", `/cotacao/publica/${t}/respostas`, { corpo: { itens: [{ codigo: "I01", preco: "1,00" }] } });
      expect({ t, status: enviar.status, json: enviar.json }).toEqual({ t, status: 404, json: { estado: "INDISPONIVEL" } });
      expect(ler.texto + enviar.texto).not.toContain(t);
    }
  });

  it("token desconhecido (formato valido) tem a mesma resposta generica", async () => {
    const t = "d".repeat(48);
    expect((await chamar("GET", `/cotacao/publica/${t}`)).json).toEqual({ estado: "INDISPONIVEL" });
    const enviar = await chamar("POST", `/cotacao/publica/${t}/respostas`, { corpo: { itens: [{ codigo: "I01", preco: "1,00" }] } });
    expect([enviar.status, enviar.json]).toEqual([404, { estado: "INDISPONIVEL" }]);
  });

  it("link revogado e substituido: ambos respondem a mesma resposta generica", async () => {
    const c = await semear(amb.prisma);
    const primeiro = await gerarLink(c);
    const segundo = await gerarLink(c);
    expect((await chamar("GET", `/cotacao/publica/${primeiro.token}`)).json).toEqual({ estado: "INDISPONIVEL" });
    expect((await chamar("GET", `/cotacao/publica/${segundo.token}`)).json.estado).toBe("ABERTA");

    const rev = await chamar("DELETE", `/cotacoes/${c.cotacaoId}/fornecedores/${c.f1}/link`, ADMIN);
    expect(rev.status).toBe(200);
    expect((await chamar("GET", `/cotacao/publica/${segundo.token}`)).json).toEqual({ estado: "INDISPONIVEL" });
    const enviar = await chamar("POST", `/cotacao/publica/${segundo.token}/respostas`, { corpo: { itens: [{ codigo: "I01", preco: "1,00" }] } });
    expect([enviar.status, enviar.json]).toEqual([404, { estado: "INDISPONIVEL" }]);
    expect(await amb.prisma.cotacaoResposta.count({ where: {} })).toBe(0);
  });

  it("o corpo e whitelisted: fornecedorId, cotacaoId ou qualquer campo extra e 400 e nada e gravado", async () => {
    const c = await semear(amb.prisma);
    const { token } = await gerarLink(c);
    const itemOk = { codigo: "I01", preco: "5,00" };
    const corpos: unknown[] = [
      { itens: [itemOk], fornecedorId: c.f2 },
      { itens: [itemOk], cotacaoId: c.cotacaoId },
      { itens: [itemOk], fornecedor: "F02" },
      { itens: [{ ...itemOk, fornecedorId: c.f2 }] },
      { itens: [{ ...itemOk, id: UUID_INEXISTENTE }] },
    ];
    for (const corpo of corpos) {
      const r = await chamar("POST", `/cotacao/publica/${token}/respostas`, { corpo });
      expect({ corpo, status: r.status }).toEqual({ corpo, status: 400 });
    }
    expect(await amb.prisma.cotacaoResposta.count({ where: {} })).toBe(0);
  });

  it("lista vazia, lista acima de 200, codigo mal formado e campos longos demais sao 400", async () => {
    const c = await semear(amb.prisma);
    const { token } = await gerarLink(c);
    const muitos = Array.from({ length: 201 }, () => ({ codigo: "I01", preco: "1,00" }));
    const corpos: unknown[] = [
      {},
      { itens: [] },
      { itens: "I01" },
      { itens: muitos },
      { itens: [{ codigo: "X01", preco: "1,00" }] },
      { itens: [{ codigo: "I01", preco: "9".repeat(31) }] },
      { itens: [{ codigo: "I01", preco: "1,00", prazoDias: "12345" }] },
      { itens: [{ codigo: "I01", preco: "1,00", observacao: "x".repeat(501) }] },
      { itens: [{ codigo: "I01", preco: 5 }] },
    ];
    for (const corpo of corpos) {
      const r = await chamar("POST", `/cotacao/publica/${token}/respostas`, { corpo });
      expect(r.status).toBe(400);
    }
  });

  it("erro de validacao devolve 422 { estado: INVALIDO, erros } e nao grava nada", async () => {
    const c = await semear(amb.prisma);
    const { token } = await gerarLink(c);
    const r = await chamar("POST", `/cotacao/publica/${token}/respostas`, {
      corpo: { itens: [{ codigo: "I01", preco: "12,50" }, { codigo: "I02", preco: "1.250" }, { codigo: "I77", preco: "3,00" }] },
    });
    expect(r.status).toBe(422);
    expect(r.json.estado).toBe("INVALIDO");
    expect(r.json.erros.map((e: any) => e.item)).toEqual(["I02", "I77"]);
    expect(r.json.erros[0].mensagem).toMatch(/1250/);
    expect(r.texto).not.toContain(token);
    expect(await amb.prisma.cotacaoResposta.count({ where: {} })).toBe(0);
  });

  it("dois fornecedores com tokens diferentes escrevem so nas proprias linhas", async () => {
    const c = await semear(amb.prisma);
    const t1 = (await gerarLink(c, c.f1)).token;
    const t2 = (await gerarLink(c, c.f2)).token;
    await chamar("POST", `/cotacao/publica/${t1}/respostas`, { corpo: { itens: [{ codigo: "I01", preco: "10,00" }] } });
    await chamar("POST", `/cotacao/publica/${t2}/respostas`, { corpo: { itens: [{ codigo: "I01", preco: "20,00" }] } });
    const linhas = await amb.prisma.cotacaoResposta.findMany({ where: {} });
    const por = Object.fromEntries(linhas.map((l) => [l.cotacaoFornecedorId, Number(l.precoUnitario)]));
    expect(por).toEqual({ [c.f1]: 10, [c.f2]: 20 });
  });

  it("o payload publico e a listagem admin nunca expoem dados internos nem o token", async () => {
    const c = await semear(amb.prisma);
    const { token } = await gerarLink(c);
    const publico = await chamar("GET", `/cotacao/publica/${token}`);
    for (const proibido of ["INTERNO", "linkToken", token, c.cotacaoId, c.f1, c.f2, "Beta Distribuidora"]) {
      expect(publico.texto).not.toContain(proibido);
    }
    const lista = await chamar("GET", "/cotacoes", ADMIN);
    const detalhe = await chamar("GET", `/cotacoes/${c.cotacaoId}`, ADMIN);
    expect(lista.status).toBe(200);
    expect(detalhe.status).toBe(200);
    expect(lista.texto).not.toContain(token);
    expect(detalhe.texto).not.toContain(token);
    expect(detalhe.texto).not.toContain("linkToken");
    expect(detalhe.json.fornecedores.find((f: any) => f.codigo === "F01")).toMatchObject({ linkAtivo: true });
  });

  describe("limites", () => {
    function limites(parcial: Record<string, [number, number?]> = {}): Partial<LimitadoresCotacaoPublica> {
      const mk = (nome: keyof LimitadoresCotacaoPublica, padrao: number) => new LimitadorJanela((parcial[nome] ?? [padrao])[0], 60_000);
      return {
        porIpReal: mk("porIpReal", 1000),
        porIpSocketCompartilhado: mk("porIpSocketCompartilhado", 1000),
        porToken: mk("porToken", 1000),
        tetoDaRota: mk("tetoDaRota", 1000),
      };
    }

    async function comLimites(parcial: Record<string, [number, number?]>, corpo: (a: Ambiente, c: ReturnType<typeof chamadorDe>) => Promise<void>) {
      const a = await subir(limites(parcial));
      try {
        await corpo(a, chamadorDe(() => a));
      } finally {
        await a.fechar();
      }
    }

    it("por token: a chamada acima do limite e 429 { estado: LIMITE } no GET e no POST", async () => {
      await comLimites({ porToken: [2] }, async (a, ch) => {
        const t = "e".repeat(48);
        expect((await ch("GET", `/cotacao/publica/${t}`)).status).toBe(200);
        expect((await ch("GET", `/cotacao/publica/${t}`)).status).toBe(200);
        const tercera = await ch("GET", `/cotacao/publica/${t}`);
        expect([tercera.status, tercera.json]).toEqual([429, { estado: "LIMITE" }]);
        const post = await ch("POST", `/cotacao/publica/${t}/respostas`, { corpo: { itens: [{ codigo: "I01", preco: "1,00" }] } });
        expect([post.status, post.json]).toEqual([429, { estado: "LIMITE" }]);
        // Outro token ainda passa.
        expect((await ch("GET", `/cotacao/publica/${"f".repeat(48)}`)).status).toBe(200);
        expect(a.prisma._tabelas.cotacaoResposta).toHaveLength(0);
      });
    });

    it("teto da rota inteira: acima dele qualquer token e 429", async () => {
      await comLimites({ tetoDaRota: [3] }, async (_a, ch) => {
        const status: number[] = [];
        for (let i = 0; i < 5; i += 1) {
          status.push((await ch("GET", `/cotacao/publica/${String(i).repeat(48)}`)).status);
        }
        expect(status).toEqual([200, 200, 200, 429, 429]);
      });
    });

    it("IP real so vale com a chave interna: um x-client-ip falso sem chave cai no balde compartilhado do socket", async () => {
      await comLimites({ porIpSocketCompartilhado: [2], porIpReal: [1000] }, async (_a, ch) => {
        const t = "a".repeat(48);
        const s1 = await ch("GET", `/cotacao/publica/${t}`, { ip: "203.0.113.1" });
        const s2 = await ch("GET", `/cotacao/publica/${t}`, { ip: "203.0.113.2" });
        const s3 = await ch("GET", `/cotacao/publica/${t}`, { ip: "203.0.113.3" });
        expect([s1.status, s2.status, s3.status]).toEqual([200, 200, 429]);
      });
    });

    it("com a chave interna valida cada IP real tem o seu balde", async () => {
      await comLimites({ porIpReal: [1], porIpSocketCompartilhado: [1] }, async (_a, ch) => {
        const t = "a".repeat(48);
        const a1 = await ch("GET", `/cotacao/publica/${t}`, { interna: CHAVE_INTERNA, ip: "203.0.113.10" });
        const b1 = await ch("GET", `/cotacao/publica/${t}`, { interna: CHAVE_INTERNA, ip: "203.0.113.11" });
        const a2 = await ch("GET", `/cotacao/publica/${t}`, { interna: CHAVE_INTERNA, ip: "203.0.113.10" });
        expect([a1.status, b1.status, a2.status]).toEqual([200, 200, 429]);
      });
    });

    it("chave interna errada tambem nao torna o IP confiavel", async () => {
      await comLimites({ porIpSocketCompartilhado: [1], porIpReal: [1000] }, async (_a, ch) => {
        const t = "a".repeat(48);
        const s1 = await ch("GET", `/cotacao/publica/${t}`, { interna: "chave-errada", ip: "203.0.113.20" });
        const s2 = await ch("GET", `/cotacao/publica/${t}`, { interna: "chave-errada", ip: "203.0.113.21" });
        expect([s1.status, s2.status]).toEqual([200, 429]);
      });
    });

    it("um IP recusado nao consome o teto da rota", async () => {
      await comLimites({ porIpReal: [1], tetoDaRota: [3] }, async (_a, ch) => {
        const t = "b".repeat(48);
        const com = (ip: string) => ch("GET", `/cotacao/publica/${t}`, { interna: CHAVE_INTERNA, ip });
        const s = [
          (await com("203.0.113.30")).status, // rota 1
          (await com("203.0.113.30")).status, // IP recusado, nao conta
          (await com("203.0.113.30")).status, // IP recusado, nao conta
          (await com("203.0.113.31")).status, // rota 2
          (await com("203.0.113.32")).status, // rota 3
          (await com("203.0.113.33")).status, // teto atingido
        ];
        expect(s).toEqual([200, 429, 429, 200, 200, 429]);
      });
    });
  });
});
