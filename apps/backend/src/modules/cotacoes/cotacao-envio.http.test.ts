/**
 * Envio da cotacao e do pedido (HTTP, plano 61-13): guards reais, ValidationPipe igual ao main.ts, Prisma em memoria
 * e um jest.fn() em cada colaborador de saida (Chatwoot, e-mail, link, planilha, PDF). Nenhum Chatwoot nem SMTP reais.
 */
import { INestApplication, Logger, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";

import { PrismaService } from "../database/prisma.service";
import { ChatwootContatosService, ChatwootSaidaError } from "../integrations/chatwoot/chatwoot-contatos.service";
import { ChatwootService } from "../integrations/chatwoot/chatwoot.service";
import { LimitadorJanela } from "../pesquisa/pesquisa-regras";
import { InternalAuthGuard } from "../security/internal-auth.guard";
import { criarPrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import { CotacaoEmailService } from "./cotacao-email.service";
import { CotacaoEnvioController } from "./cotacao-envio.controller";
import { CotacaoEnvioService } from "./cotacao-envio.service";
import { CotacaoImportacaoService } from "./cotacao-importacao.service";
import { CotacaoLinkService } from "./cotacao-link.service";
import { CotacaoPedidoPdfService } from "./cotacao-pedido-pdf.service";
import { PedidoCompraService } from "./pedido-compra.service";

const CHAVE_INTERNA = "chave-interna-teste-61-13";
const CHAVE_ADMIN = "chave-admin-teste-61-13";
const UUID_INEXISTENTE = "00000000-0000-4000-8000-000000000000";
const LINK_URL = "https://app.exemplo.test/cotacao/TOKEN-LINK-SECRETO-0123456789";

const ENV_COMPLETO: Record<string, string | undefined> = {
  COTACAO_CHATWOOT_INBOX_ID: "9",
  CHATWOOT_BASE_URL: "https://chatwoot.exemplo.test",
  CHATWOOT_ACCOUNT_ID: "1",
  CHATWOOT_API_TOKEN: "TOKEN-CHATWOOT-SECRETO",
  CHATWOOT_AUTOMATION_INBOX_IDS: "1,21",
  COTACAO_SMTP_HOST: "smtp.exemplo.test",
  COTACAO_SMTP_PORT: "587",
  COTACAO_SMTP_USER: "comercial@exemplo.test",
  COTACAO_SMTP_PASS: "SENHA-SMTP-SECRETA",
  COTACAO_SMTP_FROM: "comercial@exemplo.test",
  EMPRESA_NOME: "Papelaria Exemplo Ltda",
};

const PROIBIDOS_DE_CONTATO = ["99876", "5432", "vendas@alfa.test", "TOKEN-LINK-SECRETO", "TOKEN-CHATWOOT", "SENHA-SMTP"];
const AMBOS = { canais: ["chatwoot", "email"], confirmar: true };

describe("Envio da cotacao e do pedido (HTTP, plano 61-13)", () => {
  let app: INestApplication;
  let base = "";
  let fake: ReturnType<typeof criarPrismaCotacaoFake>;
  let env: Record<string, string | undefined>;
  let servico: CotacaoEnvioService;
  let pedidos: PedidoCompraService;
  let cotacaoId = "";
  const fornecedorId: Record<string, string> = {};
  const envAnterior: Record<string, string | undefined> = {};

  const contatos = { garantirConversa: jest.fn() };
  const chatwoot = { sendOutgoingMessage: jest.fn(), sendAttachment: jest.fn() };
  const email = { enviar: jest.fn(), canal: jest.fn() };
  const links = { garantirLink: jest.fn() };
  const importacao = { gerarModeloXlsx: jest.fn() };
  const pdf = { gerarEArmazenar: jest.fn(), obterPdf: jest.fn() };
  const todosOsMocks = [contatos, chatwoot, email, links, importacao, pdf];

  async function chamar(
    metodo: string,
    caminho: string,
    corpo?: unknown,
    chaves: { interna?: string | null; admin?: string | null } = { interna: CHAVE_INTERNA, admin: CHAVE_ADMIN },
  ) {
    const h: Record<string, string> = { "content-type": "application/json" };
    if (chaves.interna) h["x-internal-api-key"] = chaves.interna;
    if (chaves.admin) h["x-admin-api-key"] = chaves.admin;
    const res = await fetch(`${base}/api${caminho}`, {
      method: metodo,
      headers: h,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const texto = await res.text();
    return { status: res.status, json: JSON.parse(texto) as any, texto };
  }

  const enviarCotacao = (forn: string, corpo: unknown) =>
    chamar("POST", `/cotacoes/${cotacaoId}/fornecedores/${fornecedorId[forn]}/enviar`, corpo);

  async function semear(opts: { status?: string } = {}) {
    for (const k of Object.keys(fake._tabelas)) fake._tabelas[k].length = 0;
    for (const k of Object.keys(fake._sequencias)) fake._sequencias[k] = 0;
    const cot = await fake.cotacao.create({
      data: { numeroCotacao: 7, status: opts.status ?? "ABERTA", contadorItem: 2, contadorFornecedor: 2 },
    });
    cotacaoId = cot.id;
    const itens: Array<[string, string, string, string]> = [
      ["I01", "Papel sulfite A4 500fls", "RESMA", "10.000"],
      ["I02", "Caneta esferografica azul", "UN", "2.500"],
    ];
    const itemId: Record<string, string> = {};
    for (const [i, [codigo, nome, unidade, quantidade]] of itens.entries()) {
      const r = await fake.cotacaoItem.create({
        data: { cotacaoId, codigo, sequencia: i + 1, nome, unidade, quantidade, nomeAthos: "NOME-INTERNO-ATHOS" },
      });
      itemId[codigo] = r.id;
    }
    const a = await fake.cotacaoFornecedor.create({
      data: { cotacaoId, codigo: "F01", nome: "Alfa Papeis", whatsapp: "(12) 99876-5432", email: "vendas@alfa.test" },
    });
    const b = await fake.cotacaoFornecedor.create({
      data: { cotacaoId, codigo: "F02", nome: "Beta Distribuidora", whatsapp: null, email: null },
    });
    fornecedorId.F01 = a.id;
    fornecedorId.F02 = b.id;
    for (const [codigo, preco] of [
      ["I01", "25.0000"],
      ["I02", "1.2000"],
    ]) {
      await fake.cotacaoResposta.create({
        data: {
          cotacaoItemId: itemId[codigo],
          cotacaoFornecedorId: a.id,
          precoUnitario: preco,
          situacao: "ACEITA",
          origem: "manual",
          prazoDias: 9,
        },
      });
    }
  }

  async function gerarPedido(): Promise<{ id: string; numero: string }> {
    const g = await pedidos.gerar(cotacaoId, { modo: "otimizada" } as never);
    return { id: g.pedidos[0].id, numero: g.pedidos[0].numero };
  }

  beforeAll(async () => {
    for (const k of ["INTERNAL_API_KEY", "ADMIN_API_KEY"]) envAnterior[k] = process.env[k];
    process.env.INTERNAL_API_KEY = CHAVE_INTERNA;
    process.env.ADMIN_API_KEY = CHAVE_ADMIN;
    fake = criarPrismaCotacaoFake();
    const prisma = { ...fake, $transaction: (op: (tx: unknown) => Promise<unknown>) => op(fake) };
    const modulo = await Test.createTestingModule({
      controllers: [CotacaoEnvioController],
      providers: [
        CotacaoEnvioService,
        PedidoCompraService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: { get: (k: string) => env[k] ?? process.env[k] } },
        { provide: ChatwootContatosService, useValue: contatos },
        { provide: ChatwootService, useValue: chatwoot },
        { provide: CotacaoEmailService, useValue: email },
        { provide: CotacaoLinkService, useValue: links },
        { provide: CotacaoImportacaoService, useValue: importacao },
        { provide: CotacaoPedidoPdfService, useValue: pdf },
        { provide: APP_GUARD, useClass: InternalAuthGuard },
      ],
    }).compile();
    servico = modulo.get(CotacaoEnvioService);
    pedidos = modulo.get(PedidoCompraService);
    servico.dormir = async () => undefined;
    app = modulo.createNestApplication();
    app.setGlobalPrefix("api");
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    await app.listen(0, "127.0.0.1");
    base = (await app.getUrl()).replace("[::1]", "127.0.0.1");
  });

  beforeEach(async () => {
    for (const nivel of ["log", "warn", "error", "debug", "verbose"] as const) {
      jest.spyOn(Logger.prototype, nivel).mockImplementation(() => undefined);
    }
    env = { ...ENV_COMPLETO };
    for (const m of todosOsMocks) for (const fn of Object.values(m)) fn.mockReset();
    links.garantirLink.mockResolvedValue({ url: LINK_URL, expiraEm: new Date() });
    importacao.gerarModeloXlsx.mockResolvedValue({ nomeArquivo: "C-0007-F01.xlsx", conteudo: Buffer.from("xlsx") });
    contatos.garantirConversa.mockResolvedValue({ conversationId: 555, contactId: 1, criouContato: false, criouConversa: false });
    chatwoot.sendOutgoingMessage.mockResolvedValue({ enabled: true });
    chatwoot.sendAttachment.mockResolvedValue({ enabled: true });
    email.enviar.mockResolvedValue({ messageId: null });
    pdf.gerarEArmazenar.mockResolvedValue({ armazenado: true });
    pdf.obterPdf.mockResolvedValue(Buffer.from("%PDF-1.4 stub"));
    // estado em memoria do servico (teto por hora e ultimo envio) comeca zerado em cada teste
    (servico as any).ultimoEnvioChatwootEm = null;
    (servico as any).limitador = new LimitadorJanela(30, 3_600_000);
    await semear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    if (app) await app.close();
    for (const [k, v] of Object.entries(envAnterior)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("so com a chave interna (sem admin) as quatro rotas respondem 401 e nada e enviado", async () => {
    const so = { interna: CHAVE_INTERNA, admin: null };
    const id = cotacaoId;
    expect((await chamar("GET", `/cotacoes/${id}/canais`, undefined, so)).status).toBe(401);
    expect((await chamar("GET", `/cotacoes/${id}/envios`, undefined, so)).status).toBe(401);
    expect((await chamar("POST", `/cotacoes/${id}/fornecedores/${fornecedorId.F01}/enviar`, AMBOS, so)).status).toBe(401);
    expect((await chamar("POST", `/cotacoes/pedidos/${id}/enviar`, AMBOS, so)).status).toBe(401);
    expect((await chamar("GET", `/cotacoes/${id}/canais`, undefined, { interna: null, admin: null })).status).toBe(401);
    expect(email.enviar).not.toHaveBeenCalled();
    expect(fake._tabelas.cotacaoEnvio).toHaveLength(0);
  });

  it("GET canais: estado, validade do link e booleanos por fornecedor, sem contato nem segredo", async () => {
    const r = await chamar("GET", `/cotacoes/${cotacaoId}/canais`);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({
      chatwoot: { ativo: true },
      email: { ativo: true },
      linkValidadeDias: 7,
      fornecedores: [
        { codigo: "F01", whatsappValido: true, emailValido: true, linkAtivo: false },
        { codigo: "F02", whatsappValido: false, emailValido: false, linkAtivo: false },
      ],
    });
    for (const proibido of PROIBIDOS_DE_CONTATO) expect(r.texto).not.toContain(proibido);
  });

  it("canais desligados: GET canais e o POST mostram o mesmo motivo (409 CANAL_INDISPONIVEL)", async () => {
    env = {};
    const canais = await chamar("GET", `/cotacoes/${cotacaoId}/canais`);
    expect(canais.json.chatwoot).toMatchObject({ ativo: false });
    expect(canais.json.email).toMatchObject({ ativo: false });
    const r = await enviarCotacao("F01", AMBOS);
    expect(r.status).toBe(409);
    expect(r.json).toMatchObject({ codigo: "CANAL_INDISPONIVEL", mensagem: canais.json.chatwoot.motivo });
    expect(contatos.garantirConversa).not.toHaveBeenCalled();
    expect(email.enviar).not.toHaveBeenCalled();
    expect(fake._tabelas.cotacaoEnvio).toHaveLength(0);
  });

  it("caminho completo: enviar pelos dois canais, listar a auditoria, recusar repeticao e aceitar reenviar", async () => {
    const r = await enviarCotacao("F01", AMBOS);
    expect(r.status).toBe(200);
    expect(r.json.resultados).toEqual([
      { canal: "chatwoot", status: "enviado", avisos: [] },
      { canal: "email", status: "enviado", avisos: [] },
    ]);
    expect(chatwoot.sendOutgoingMessage).toHaveBeenCalledTimes(1);
    expect(email.enviar).toHaveBeenCalledTimes(1);

    const lista = await chamar("GET", `/cotacoes/${cotacaoId}/envios`);
    expect(lista.status).toBe(200);
    expect(lista.json).toHaveLength(2);
    expect(lista.json.map((l: any) => [l.tipo, l.canal, l.status, l.fornecedorCodigo]).sort()).toEqual([
      ["cotacao", "chatwoot", "enviado", "F01"],
      ["cotacao", "email", "enviado", "F01"],
    ]);
    for (const proibido of PROIBIDOS_DE_CONTATO) expect(lista.texto).not.toContain(proibido);

    const canais = await chamar("GET", `/cotacoes/${cotacaoId}/canais`);
    expect(canais.json.fornecedores[0].enviadoChatwootEm).not.toBeNull();
    expect(canais.json.fornecedores[0].enviadoEmailEm).not.toBeNull();

    const repetido = await enviarCotacao("F01", AMBOS);
    expect(repetido.status).toBe(409);
    expect(repetido.json.codigo).toBe("JA_ENVIADO");
    expect(email.enviar).toHaveBeenCalledTimes(1);

    const reenvio = await enviarCotacao("F01", { ...AMBOS, reenviar: true });
    expect(reenvio.status).toBe(200);
    expect(email.enviar).toHaveBeenCalledTimes(2);
    expect((await chamar("GET", `/cotacoes/${cotacaoId}/envios`)).json).toHaveLength(4);
  });

  it("a mensagem enviada nao carrega dado interno (nome do Athos, preco, outro fornecedor)", async () => {
    await enviarCotacao("F01", AMBOS);
    const texto = chatwoot.sendOutgoingMessage.mock.calls[0][1] as string;
    for (const interno of ["NOME-INTERNO-ATHOS", "25,00", "25.00", "Beta", "R$"]) {
      expect(texto).not.toContain(interno);
    }
    expect(texto).toContain("Papel sulfite A4 500fls - 10 RESMA");
  });

  it("confirmar false: 400 VALOR_INVALIDO; confirmar ausente ou de outro tipo: 400 da validacao", async () => {
    const falso = await enviarCotacao("F01", { canais: ["email"], confirmar: false });
    expect(falso.status).toBe(400);
    expect(falso.json.codigo).toBe("VALOR_INVALIDO");
    expect((await enviarCotacao("F01", { canais: ["email"] })).status).toBe(400);
    expect((await enviarCotacao("F01", { canais: ["email"], confirmar: "true" })).status).toBe(400);
    expect(email.enviar).not.toHaveBeenCalled();
  });

  it.each([
    ["campo extra de destinatario", { ...AMBOS, para: "atacante@mal.test" }],
    ["campo extra telefone", { ...AMBOS, telefone: "5511999999999" }],
    ["canais vazio", { canais: [], confirmar: true }],
    ["canal desconhecido", { canais: ["sms"], confirmar: true }],
    ["canal repetido", { canais: ["email", "email"], confirmar: true }],
    ["tres canais", { canais: ["email", "chatwoot", "email"], confirmar: true }],
    ["canais nao e lista", { canais: "email", confirmar: true }],
    ["reenviar nao booleano", { ...AMBOS, reenviar: "sim" }],
  ])("corpo invalido (%s): 400 e nada e enviado", async (_nome, corpo) => {
    const a = await enviarCotacao("F01", corpo);
    expect(a.status).toBe(400);
    const b = await chamar("POST", `/cotacoes/pedidos/${UUID_INEXISTENTE}/enviar`, corpo);
    expect(b.status).toBe(400);
    expect(email.enviar).not.toHaveBeenCalled();
    expect(contatos.garantirConversa).not.toHaveBeenCalled();
  });

  it("ids que nao sao UUID: 400", async () => {
    expect((await chamar("GET", "/cotacoes/abc/canais")).status).toBe(400);
    expect((await chamar("GET", "/cotacoes/abc/envios")).status).toBe(400);
    expect((await chamar("POST", `/cotacoes/${cotacaoId}/fornecedores/xyz/enviar`, AMBOS)).status).toBe(400);
    expect((await chamar("POST", "/cotacoes/pedidos/xyz/enviar", AMBOS)).status).toBe(400);
  });

  it("mapeamento de status: 404 cotacao e fornecedor, 409 cotacao fechada, 422 sem contato", async () => {
    expect((await chamar("GET", `/cotacoes/${UUID_INEXISTENTE}/canais`)).status).toBe(404);
    expect((await chamar("GET", `/cotacoes/${UUID_INEXISTENTE}/envios`)).status).toBe(404);
    const semForn = await chamar("POST", `/cotacoes/${cotacaoId}/fornecedores/${UUID_INEXISTENTE}/enviar`, AMBOS);
    expect(semForn.status).toBe(404);
    expect(semForn.json.codigo).toBe("FORNECEDOR_NAO_ENCONTRADO");
    const semContato = await enviarCotacao("F02", AMBOS);
    expect(semContato.status).toBe(422);
    expect(semContato.json.codigo).toBe("CONTATO_AUSENTE");

    await fake.cotacao.update({ where: { id: cotacaoId }, data: { status: "FECHADA" } });
    const fechada = await enviarCotacao("F01", AMBOS);
    expect(fechada.status).toBe(409);
    expect(fechada.json.codigo).toBe("COTACAO_NAO_EDITAVEL");
  });

  it("todos os canais falham: 502 ENVIO_FALHOU e a auditoria registra os erros", async () => {
    contatos.garantirConversa.mockRejectedValue(new ChatwootSaidaError("CONVERSA_FALHA", "falha"));
    email.enviar.mockRejectedValue(new Error("smtp"));
    const r = await enviarCotacao("F01", AMBOS);
    expect(r.status).toBe(502);
    expect(r.json.codigo).toBe("ENVIO_FALHOU");
    const lista = await chamar("GET", `/cotacoes/${cotacaoId}/envios`);
    expect(lista.json.map((l: any) => [l.canal, l.status, l.erroCodigo]).sort()).toEqual([
      ["chatwoot", "erro", "ENVIO_FALHOU"],
      ["email", "erro", "ENVIO_FALHOU"],
    ]);
  });

  it("um canal falha e o outro envia: 200 com um resultado por canal", async () => {
    email.enviar.mockRejectedValue(new Error("smtp"));
    const r = await enviarCotacao("F01", AMBOS);
    expect(r.status).toBe(200);
    expect(r.json.resultados.map((x: any) => [x.canal, x.status])).toEqual([
      ["chatwoot", "enviado"],
      ["email", "erro"],
    ]);
  });

  it("teto de 30 WhatsApps por hora: o 31o e 429 e o e-mail continua livre", async () => {
    for (let i = 0; i < 30; i += 1) {
      expect((await enviarCotacao("F01", { canais: ["chatwoot"], confirmar: true, reenviar: true })).status).toBe(200);
    }
    const r = await enviarCotacao("F01", { canais: ["chatwoot"], confirmar: true, reenviar: true });
    expect(r.status).toBe(429);
    expect(chatwoot.sendOutgoingMessage).toHaveBeenCalledTimes(30);
    expect((await enviarCotacao("F01", { canais: ["email"], confirmar: true })).status).toBe(200);
  });

  describe("pedido de compra", () => {
    const enviarPedido = (id: string, corpo: unknown) => chamar("POST", `/cotacoes/pedidos/${id}/enviar`, corpo);

    it("envia ao fornecedor vencedor pelos dois canais com o PDF anexo e o texto do pedido", async () => {
      const pedido = await gerarPedido();
      const r = await enviarPedido(pedido.id, AMBOS);
      expect(r.status).toBe(200);
      expect(r.json.resultados.map((x: any) => [x.canal, x.status])).toEqual([
        ["chatwoot", "enviado"],
        ["email", "enviado"],
      ]);

      const texto = chatwoot.sendOutgoingMessage.mock.calls[0][1] as string;
      expect(texto).toContain(pedido.numero);
      expect(texto).toContain("Papelaria Exemplo Ltda");
      expect(texto).toContain("Papel sulfite A4 500fls - 10 RESMA x R$ 25,00 = R$ 250,00");
      expect(texto).toContain("Caneta esferografica azul - 2,5 UN x R$ 1,20 = R$ 3,00");
      expect(texto).toContain("Total do pedido: R$ 253,00");
      for (const palavra of ["pagamento", "prazo", "entrega"]) expect(texto.toLowerCase()).not.toContain(palavra);

      expect(chatwoot.sendAttachment).toHaveBeenCalledWith("555", Buffer.from("%PDF-1.4 stub"), `${pedido.numero}.pdf`, "application/pdf");
      const mail = email.enviar.mock.calls[0][0];
      expect(mail).toMatchObject({
        para: "vendas@alfa.test",
        assunto: `Pedido de compra ${pedido.numero} - Papelaria Exemplo Ltda`,
        texto,
        anexos: [{ filename: `${pedido.numero}.pdf`, content: Buffer.from("%PDF-1.4 stub"), contentType: "application/pdf" }],
      });

      const lista = (await chamar("GET", `/cotacoes/${cotacaoId}/envios`)).json;
      expect(lista).toHaveLength(2);
      expect(lista.every((l: any) => l.tipo === "pedido" && l.pedidoNumero === pedido.numero)).toBe(true);
      expect(fake._tabelas.cotacaoEnvio.every((l: any) => l.pedidoCompraId === pedido.id)).toBe(true);
    });

    it("o destinatario vem do fornecedor do pedido; repeticao e 409 JA_ENVIADO e reenviar volta a enviar", async () => {
      const pedido = await gerarPedido();
      await enviarPedido(pedido.id, { canais: ["email"], confirmar: true });
      expect(email.enviar.mock.calls[0][0].para).toBe("vendas@alfa.test");
      const repetido = await enviarPedido(pedido.id, { canais: ["email"], confirmar: true });
      expect(repetido.status).toBe(409);
      expect(repetido.json.codigo).toBe("JA_ENVIADO");
      expect((await enviarPedido(pedido.id, { canais: ["email"], confirmar: true, reenviar: true })).status).toBe(200);
      expect(email.enviar).toHaveBeenCalledTimes(2);
      // o envio da cotacao ao mesmo fornecedor nao conta como envio do pedido (tipos diferentes)
      expect((await enviarCotacao("F01", { canais: ["email"], confirmar: true })).status).toBe(200);
    });

    it("pedido cancelado: 409 TRANSICAO_INVALIDA e nada e enviado; desconhecido: 404", async () => {
      const pedido = await gerarPedido();
      await pedidos.cancelar(pedido.id);
      const r = await enviarPedido(pedido.id, AMBOS);
      expect(r.status).toBe(409);
      expect(r.json.codigo).toBe("TRANSICAO_INVALIDA");
      expect(email.enviar).not.toHaveBeenCalled();
      const nao = await enviarPedido(UUID_INEXISTENTE, AMBOS);
      expect(nao.status).toBe(404);
      expect(nao.json.codigo).toBe("PEDIDO_NAO_ENCONTRADO");
    });

    it("exige confirmar true e a cotacao aberta ou fechada", async () => {
      const pedido = await gerarPedido();
      const sem = await enviarPedido(pedido.id, { canais: ["email"], confirmar: false });
      expect(sem.status).toBe(400);
      expect(sem.json.codigo).toBe("VALOR_INVALIDO");
      await fake.cotacao.update({ where: { id: cotacaoId }, data: { status: "FECHADA" } });
      expect((await enviarPedido(pedido.id, { canais: ["email"], confirmar: true })).status).toBe(200);
      await fake.cotacao.update({ where: { id: cotacaoId }, data: { status: "CANCELADA" } });
      const cancelada = await enviarPedido(pedido.id, { canais: ["email"], confirmar: true, reenviar: true });
      expect(cancelada.status).toBe(409);
    });

    it("PDF indisponivel: o texto vai com o aviso pdf_indisponivel; canal desligado: 409 com o motivo", async () => {
      const pedido = await gerarPedido();
      pdf.obterPdf.mockRejectedValue(new Error("sem chromium"));
      const r = await enviarPedido(pedido.id, { canais: ["chatwoot"], confirmar: true });
      expect(r.status).toBe(200);
      expect(r.json.resultados[0]).toEqual({ canal: "chatwoot", status: "enviado", avisos: ["pdf_indisponivel"] });
      expect(chatwoot.sendAttachment).not.toHaveBeenCalled();

      env = {};
      const off = await enviarPedido(pedido.id, { canais: ["chatwoot"], confirmar: true, reenviar: true });
      expect(off.status).toBe(409);
      expect(off.json.codigo).toBe("CANAL_INDISPONIVEL");
      expect(off.json.mensagem).toContain("COTACAO_CHATWOOT_INBOX_ID");
    });

    it("PDF que falha no anexo do WhatsApp vira aviso pdf_nao_enviado", async () => {
      const pedido = await gerarPedido();
      chatwoot.sendAttachment.mockRejectedValue(new Error("anexo"));
      const r = await enviarPedido(pedido.id, { canais: ["chatwoot"], confirmar: true });
      expect(r.status).toBe(200);
      expect(r.json.resultados[0].avisos).toEqual(["pdf_nao_enviado"]);
    });
  });
});
