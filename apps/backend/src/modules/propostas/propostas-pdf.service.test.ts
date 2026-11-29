import Handlebars from "handlebars";

// Permite simular "nenhum .hbs empacotado encontrado" sem tocar no disco.
let semArquivoEmpacotado = false;
jest.mock("node:fs", () => {
  const actual = jest.requireActual("node:fs");
  return {
    ...actual,
    existsSync: jest.fn((p: string) => (semArquivoEmpacotado && String(p).endsWith("proposta-institucional.hbs") ? false : actual.existsSync(p))),
  };
});

import { readFileSync } from "node:fs";
import path from "node:path";

import type { Logger } from "@nestjs/common";
import { PdfTemplateFamilia } from "@prisma/client";

import { CertificadoTeste, criarPdfSimples, gerarCertificadoTeste, verificarAssinaturaPdf } from "./__fixtures__/certificado-teste";
import { PropostaError } from "./propostas.errors";
import * as utilAssinatura from "./propostas-assinatura.util";
import { PropostasPdfService } from "./propostas-pdf.service";
import { PdfSnapshotProposta, PropostaParaPdf } from "./propostas-pdf.util";

const HBS_EMPACOTADO = readFileSync(path.resolve(__dirname, "../../../templates/proposta-institucional.hbs"), "utf-8");

// Dados FICTICIOS de teste.
const LINHA_BANCO = {
  id: "default",
  bancoNome: "Banco de Teste",
  agencia: "1234",
  conta: "56789-0",
  titular: "Empresa Teste Papelaria Ltda",
  documentoTitular: "00000000000191",
  atualizadoEm: new Date(),
};

const ENV_INICIAL: Record<string, string | undefined> = {
  EMPRESA_NOME: "Empresa Teste Papelaria Ltda",
  EMPRESA_CNPJ: "00.000.000/0001-91",
  EMPRESA_ENDERECO: "Rua de Teste, 10 - Cidade Teste/SP",
  EMPRESA_TELEFONES: "(12) 3000-0000",
  EMPRESA_EMAIL: "contato@empresa-teste.test",
  EMPRESA_LOGO_URL: "https://cdn.exemplo.test/logo.png",
};

function proposta(extra: Record<string, unknown> = {}): PropostaParaPdf {
  return {
    idorcamentoAthos: 123456,
    athosData: "2026-11-27",
    athosHora: "14:32:10",
    clienteSnapshot: {
      razaoSocial: "MUNICIPIO DE ILHABELA",
      nomeFantasia: null,
      documento: "46639345000130",
      endereco: { logradouro: "Avenida Princesa Isabel", numero: "1", complemento: null, bairro: "Perequê", cidade: "Ilhabela", uf: "SP", cep: "11630000" },
    },
    validadeDias: 1,
    prazoEntregaDias: 15,
    itens: [
      {
        sequencia: 1,
        idproduto: 4321,
        nome: "Papel sulfite A4",
        quantidade: "2.000",
        precoUnitario: "24.90",
        // campos internos que nunca podem chegar ao render
        custoUnitario: "7.777",
        nomeAthos: "NOME ORIGINAL ATHOS XYZ",
        precoBase: "7.777",
      },
    ],
    ...extra,
  } as unknown as PropostaParaPdf;
}

function montar() {
  const env: Record<string, string | undefined> = { ...ENV_INICIAL };
  const prisma = { propostaConfig: { findUnique: jest.fn().mockResolvedValue(LINHA_BANCO) } };
  const config = { get: jest.fn((k: string) => env[k]) };
  const repo = { getActiveSource: jest.fn().mockResolvedValue(null as string | null) };
  const storage = {
    resolveLogoDataUri: jest.fn().mockResolvedValue("data:image/png;base64,AAAA"),
    renderHtmlFromSource: jest.fn((source: string, ctx: Record<string, unknown>) =>
      Handlebars.create().compile(source, { knownHelpers: {}, knownHelpersOnly: true, strict: false, noEscape: false })(ctx),
    ),
    renderPdfMultipagina: jest.fn().mockResolvedValue(Buffer.from("%PDF-1.4 fake")),
    armazenarPdf: jest.fn(async (objectName: string) => ({ objectName })),
    downloadObjectBuffer: jest.fn().mockResolvedValue(Buffer.from("conteudo")),
    objectExists: jest.fn().mockResolvedValue(true),
  };
  const service = new PropostasPdfService(prisma as never, config as never, storage as never, repo as never);
  return { service, env, prisma, config, repo, storage };
}

async function codigoDoErro(promessa: Promise<unknown>): Promise<string | undefined> {
  try {
    await promessa;
  } catch (err) {
    expect(err).toBeInstanceOf(PropostaError);
    return (err as PropostaError).codigo;
  }
  return undefined;
}

beforeEach(() => {
  semArquivoEmpacotado = false;
});

describe("PropostasPdfService.capturarSnapshot", () => {
  it("usa o template PROPOSTA ativo do banco (origem BANCO)", async () => {
    const { service, repo } = montar();
    repo.getActiveSource.mockResolvedValue("<html>{{numero}} template do banco</html>");

    const snap = await service.capturarSnapshot();

    expect(repo.getActiveSource).toHaveBeenCalledWith(PdfTemplateFamilia.PROPOSTA);
    expect(snap.template).toEqual({ origem: "BANCO", source: "<html>{{numero}} template do banco</html>" });
    expect(snap.versao).toBe(1);
  });

  it("sem template ativo cai no .hbs empacotado (origem EMPACOTADO)", async () => {
    const { service } = montar();
    const snap = await service.capturarSnapshot();
    expect(snap.template.origem).toBe("EMPACOTADO");
    expect(snap.template.source).toBe(HBS_EMPACOTADO);
  });

  it("guarda banco, empresa e o TEXTO do logo (nunca o data URI)", async () => {
    const { service, storage } = montar();
    const snap = await service.capturarSnapshot();
    expect(snap.banco).toEqual({
      bancoNome: "Banco de Teste",
      agencia: "1234",
      conta: "56789-0",
      titular: "Empresa Teste Papelaria Ltda",
      documentoTitular: "00000000000191",
    });
    expect(snap.empresa).toEqual({
      nome: "Empresa Teste Papelaria Ltda",
      cnpj: "00.000.000/0001-91",
      endereco: "Rua de Teste, 10 - Cidade Teste/SP",
      telefones: "(12) 3000-0000",
      email: "contato@empresa-teste.test",
      logoUrl: "https://cdn.exemplo.test/logo.png",
    });
    expect(JSON.stringify(snap)).not.toContain("data:image");
    expect(storage.resolveLogoDataUri).not.toHaveBeenCalled();
  });

  it("opcionais ausentes ficam fora do snapshot", async () => {
    const { service, env } = montar();
    env.EMPRESA_TELEFONES = "";
    env.EMPRESA_EMAIL = undefined;
    env.EMPRESA_LOGO_URL = undefined;
    const snap = await service.capturarSnapshot();
    expect(Object.keys(snap.empresa).sort()).toEqual(["cnpj", "endereco", "nome"]);
  });

  it("dados bancarios ausentes geram PDF_INDISPONIVEL", async () => {
    const { service, prisma } = montar();
    prisma.propostaConfig.findUnique.mockResolvedValue(null);
    expect(await codigoDoErro(service.capturarSnapshot())).toBe("PDF_INDISPONIVEL");
  });

  it("nenhum template (nem ativo nem empacotado) gera PDF_INDISPONIVEL", async () => {
    const { service } = montar();
    semArquivoEmpacotado = true;
    expect(await codigoDoErro(service.capturarSnapshot())).toBe("PDF_INDISPONIVEL");
  });

  it("empresa sem nome ou CNPJ gera PDF_INDISPONIVEL", async () => {
    const { service, env } = montar();
    env.EMPRESA_CNPJ = "";
    expect(await codigoDoErro(service.capturarSnapshot())).toBe("PDF_INDISPONIVEL");
  });
});

describe("PropostasPdfService.gerarOficial", () => {
  it("legada (Athos): armazena sob propostas/<idorcamento>/ e nunca monta URL publica", async () => {
    const { service, storage } = montar();
    const snap = await service.capturarSnapshot();

    const r = await service.gerarOficial(proposta(), snap);

    expect(r.objectName).toBe("propostas/123456/Proposta-123456.pdf");
    expect(r.objectName.startsWith("propostas/")).toBe(true);
    expect(storage.armazenarPdf).toHaveBeenCalledWith("propostas/123456/Proposta-123456.pdf", expect.any(Buffer));
    expect(storage.renderPdfMultipagina).toHaveBeenCalledWith(expect.any(String), {
      rodape: "Proposta comercial nº 123456 - Empresa Teste Papelaria Ltda",
    });
  });

  it("renderiza SOMENTE pelo snapshot: nao le configuracao bancaria, EMPRESA_* nem template ativo", async () => {
    const { service, env, prisma, config, repo, storage } = montar();
    const snap = await service.capturarSnapshot();

    // zera os contadores e MUDA tudo o que o snapshot ja congelou
    prisma.propostaConfig.findUnique.mockClear();
    repo.getActiveSource.mockClear();
    config.get.mockClear();
    prisma.propostaConfig.findUnique.mockResolvedValue({ ...LINHA_BANCO, bancoNome: "BANCO NOVO DEPOIS" });
    repo.getActiveSource.mockResolvedValue("<html>TEMPLATE NOVO DEPOIS</html>");
    env.EMPRESA_NOME = "EMPRESA NOVA DEPOIS";

    await service.gerarOficial(proposta(), snap);

    expect(prisma.propostaConfig.findUnique).toHaveBeenCalledTimes(0);
    expect(repo.getActiveSource).toHaveBeenCalledTimes(0);
    // Fase 57: a unica leitura de configuracao permitida no oficial e a da assinatura digital
    // (flag e par PEM da NFS-e); nada de EMPRESA_* nem de dados do snapshot.
    const chavesLidas = config.get.mock.calls.map(([k]: [string]) => k);
    expect(chavesLidas.filter((k: string) => k.startsWith("EMPRESA_"))).toEqual([]);
    expect(chavesLidas.filter((k: string) => k !== "PROPOSTA_ASSINATURA_ATIVA" && !k.startsWith("NFSE_NACIONAL_"))).toEqual([]);

    const [source, ctx] = storage.renderHtmlFromSource.mock.calls[0];
    expect(source).toBe(snap.template.source);
    expect(ctx).toMatchObject({
      empresaNome: "Empresa Teste Papelaria Ltda",
      empresaCnpj: "00.000.000/0001-91",
      empresaEmail: "contato@empresa-teste.test",
      empresaLogoUrl: "data:image/png;base64,AAAA",
      banco: { bancoNome: "Banco de Teste", agencia: "1234", conta: "56789-0" },
      numero: "123456",
      previa: false,
    });
    expect(JSON.stringify(ctx)).not.toContain("DEPOIS");
    expect(storage.resolveLogoDataUri).toHaveBeenCalledWith("https://cdn.exemplo.test/logo.png");
  });

  it("e reproduzivel: duas chamadas com a mesma proposta e o mesmo snapshot entregam o mesmo HTML", async () => {
    const { service, storage, env, repo } = montar();
    const snap = await service.capturarSnapshot();

    await service.gerarOficial(proposta(), snap);
    env.EMPRESA_NOME = "OUTRA";
    repo.getActiveSource.mockResolvedValue("<html>outro</html>");
    await service.gerarOficial(proposta(), snap);

    const htmls = storage.renderPdfMultipagina.mock.calls.map((c) => c[0] as string);
    expect(htmls).toHaveLength(2);
    expect(htmls[0]).toBe(htmls[1]);
    expect(htmls[0]).toContain("Banco de Teste");
    expect(htmls[0]).toContain("Proposta nº");
  });

  it("snapshot invalido gera PDF_INDISPONIVEL e nao renderiza nem armazena", async () => {
    const { service, storage } = montar();
    const bom = await service.capturarSnapshot();
    const invalidos: unknown[] = [
      null,
      "texto",
      {},
      { ...bom, versao: 2 },
      { ...bom, banco: { ...bom.banco, conta: "" } },
      { ...bom, banco: undefined },
      { ...bom, empresa: { ...bom.empresa, nome: " " } },
      { ...bom, empresa: { ...bom.empresa, email: 123 } },
      { ...bom, template: { origem: "OUTRA", source: "x" } },
      { ...bom, template: { origem: "BANCO", source: "" } },
    ];
    for (const snap of invalidos) {
      expect(await codigoDoErro(service.gerarOficial(proposta(), snap as PdfSnapshotProposta))).toBe("PDF_INDISPONIVEL");
    }
    expect(storage.renderPdfMultipagina).not.toHaveBeenCalled();
    expect(storage.armazenarPdf).not.toHaveBeenCalled();
  });

  it("proposta sem numero proprio e sem numero ou data do Athos gera PDF_INDISPONIVEL, sem renderizar nem armazenar", async () => {
    const { service, storage } = montar();
    const snap = await service.capturarSnapshot();
    expect(await codigoDoErro(service.gerarOficial(proposta({ idorcamentoAthos: null }), snap))).toBe("PDF_INDISPONIVEL");
    expect(await codigoDoErro(service.gerarOficial(proposta({ athosData: null }), snap))).toBe("PDF_INDISPONIVEL");
    expect(
      await codigoDoErro(service.gerarOficial(proposta({ idorcamentoAthos: null, athosData: null, numeroProposta: null }), snap)),
    ).toBe("PDF_INDISPONIVEL");
    expect(storage.renderHtmlFromSource).not.toHaveBeenCalled();
    expect(storage.renderPdfMultipagina).not.toHaveBeenCalled();
    expect(storage.armazenarPdf).not.toHaveBeenCalled();
    expect(storage.resolveLogoDataUri).not.toHaveBeenCalled();
  });

  describe("proposta numerada (Fase 56)", () => {
    function numerada(extra: Record<string, unknown> = {}): PropostaParaPdf {
      return proposta({
        numeroProposta: 12,
        enviadaEm: "2026-11-28T02:30:00Z",
        idorcamentoAthos: null,
        athosData: null,
        athosHora: null,
        ...extra,
      });
    }

    it("armazena em propostas/P-0012/Proposta-P-0012.pdf e passa o rodape com P-0012", async () => {
      const { service, storage } = montar();
      const snap = await service.capturarSnapshot();

      const r = await service.gerarOficial(numerada(), snap);

      expect(r.objectName).toBe("propostas/P-0012/Proposta-P-0012.pdf");
      expect(storage.armazenarPdf).toHaveBeenCalledWith("propostas/P-0012/Proposta-P-0012.pdf", expect.any(Buffer));
      expect(storage.renderPdfMultipagina).toHaveBeenCalledWith(expect.any(String), {
        rodape: "Proposta comercial nº P-0012 - Empresa Teste Papelaria Ltda",
      });
      const ctx = storage.renderHtmlFromSource.mock.calls[0][1];
      expect(ctx).toMatchObject({ numero: "P-0012", dataEmissao: "27/11/2026", horaEmissao: "23:30", previa: false });
    });

    it("o caminho novo nunca reusa o prefixo numerico legado do Athos", async () => {
      const { service } = montar();
      const snap = await service.capturarSnapshot();

      const nova = await service.gerarOficial(numerada(), snap);
      // mesmo com idorcamentoAthos preenchido, o numero proprio decide o caminho
      const comAthos = await service.gerarOficial(numerada({ idorcamentoAthos: 12, athosData: "2026-11-27" }), snap);
      const legada = await service.gerarOficial(proposta({ idorcamentoAthos: 12 }), snap);

      expect(nova.objectName).toBe("propostas/P-0012/Proposta-P-0012.pdf");
      expect(comAthos.objectName).toBe("propostas/P-0012/Proposta-P-0012.pdf");
      expect(legada.objectName).toBe("propostas/12/Proposta-12.pdf");
      expect(nova.objectName).not.toBe(legada.objectName);
      expect(nova.objectName).not.toMatch(/^propostas\/\d/);
    });

    it("sem enviadaEm valido gera PDF_INDISPONIVEL sem renderizar nem armazenar", async () => {
      const { service, storage } = montar();
      const snap = await service.capturarSnapshot();
      for (const enviadaEm of [null, undefined, "lixo", new Date("invalido")]) {
        expect(await codigoDoErro(service.gerarOficial(numerada({ enviadaEm }), snap))).toBe("PDF_INDISPONIVEL");
      }
      expect(await codigoDoErro(service.gerarOficial(numerada({ numeroProposta: 0 }), snap))).toBe("PDF_INDISPONIVEL");
      expect(await codigoDoErro(service.gerarOficial(numerada({ numeroProposta: 1.5 }), snap))).toBe("PDF_INDISPONIVEL");
      expect(storage.renderHtmlFromSource).not.toHaveBeenCalled();
      expect(storage.renderPdfMultipagina).not.toHaveBeenCalled();
      expect(storage.armazenarPdf).not.toHaveBeenCalled();
    });

    it("duas chamadas com a mesma proposta numerada e o mesmo snapshot entregam o mesmo HTML (emissao estavel)", async () => {
      const { service, storage } = montar();
      const snap = await service.capturarSnapshot();

      jest.useFakeTimers();
      try {
        jest.setSystemTime(new Date("2026-12-01T12:00:00Z"));
        await service.gerarOficial(numerada(), snap);
        jest.setSystemTime(new Date("2027-05-20T03:00:00Z"));
        await service.gerarOficial(numerada({ enviadaEm: new Date("2026-11-28T02:30:00Z") }), snap);
      } finally {
        jest.useRealTimers();
      }

      const htmls = storage.renderPdfMultipagina.mock.calls.map((c) => c[0] as string);
      expect(htmls).toHaveLength(2);
      expect(htmls[0]).toBe(htmls[1]);
      expect(htmls[0]).toContain("P-0012");
      expect(htmls[0]).toContain("27/11/2026");
    });

    it("o contexto entregue ao render nao contem custo, preco base nem nome do Athos", async () => {
      const { service, storage } = montar();
      const snap = await service.capturarSnapshot();
      await service.gerarOficial(numerada(), snap);

      const ctx = storage.renderHtmlFromSource.mock.calls[0][1];
      const html = storage.renderPdfMultipagina.mock.calls[0][0] as string;
      for (const proibido of ["7.777", "7,777", "ORIGINAL ATHOS", "custoUnitario", "precoBase", "nomeAthos"]) {
        expect(JSON.stringify(ctx)).not.toContain(proibido);
        expect(html).not.toContain(proibido);
      }
    });

    it("item avulso (idproduto nulo) sai com codigo em branco", async () => {
      const { service, storage } = montar();
      const snap = await service.capturarSnapshot();
      const p = numerada();
      p.itens = [{ sequencia: 1, idproduto: null, nome: "Item avulso", quantidade: "1", precoUnitario: "9.90" }];

      await service.gerarOficial(p, snap);

      const ctx = storage.renderHtmlFromSource.mock.calls[0][1] as { itens: Array<{ codigo: string; unidade: string }> };
      expect(ctx.itens[0]).toMatchObject({ codigo: "", unidade: "UN" });
    });

    it("preco zero no oficial vira erro legivel 422", async () => {
      const { service, storage } = montar();
      const snap = await service.capturarSnapshot();
      const p = numerada();
      p.itens = [{ sequencia: 1, idproduto: null, nome: "Sem preco", quantidade: "1", precoUnitario: "0.00" }];
      try {
        await service.gerarOficial(p, snap);
        throw new Error("deveria falhar");
      } catch (err) {
        expect(err).toBeInstanceOf(PropostaError);
        expect((err as PropostaError).getStatus()).toBe(422);
      }
      expect(storage.armazenarPdf).not.toHaveBeenCalled();
    });
  });

  it("o contexto entregue ao render nao contem custo, preco base nem nome do Athos (D-12)", async () => {
    const { service, storage } = montar();
    const snap = await service.capturarSnapshot();
    await service.gerarOficial(proposta(), snap);

    const ctx = storage.renderHtmlFromSource.mock.calls[0][1];
    const html = storage.renderPdfMultipagina.mock.calls[0][0] as string;
    for (const proibido of ["7.777", "7,777", "ORIGINAL ATHOS", "custoUnitario", "precoBase"]) {
      expect(JSON.stringify(ctx)).not.toContain(proibido);
      expect(html).not.toContain(proibido);
    }
  });

  it("dado de calculo invalido vira erro legivel 422, nao 500", async () => {
    const { service } = montar();
    const snap = await service.capturarSnapshot();
    const ruim = proposta();
    ruim.itens[0].quantidade = "abc";
    try {
      await service.gerarOficial(ruim, snap);
      throw new Error("deveria falhar");
    } catch (err) {
      expect(err).toBeInstanceOf(PropostaError);
      expect((err as PropostaError).getStatus()).toBe(422);
    }
  });
});

describe("PropostasPdfService.gerarPrevia e gerarPreviaTemplate", () => {
  it("previa: marca d'agua, sem numero, rodape de previa e nunca armazena", async () => {
    const { service, storage } = montar();

    const pdf = await service.gerarPrevia(proposta({ idorcamentoAthos: null, athosData: null }));

    expect(Buffer.isBuffer(pdf)).toBe(true);
    expect(storage.armazenarPdf).not.toHaveBeenCalled();
    const ctx = storage.renderHtmlFromSource.mock.calls[0][1];
    expect(ctx).toMatchObject({ previa: true, numero: null });
    const html = storage.renderPdfMultipagina.mock.calls[0][0] as string;
    expect(html).toContain("PRÉVIA");
    expect(html).not.toContain("Proposta nº");
    expect(storage.renderPdfMultipagina).toHaveBeenCalledWith(expect.any(String), { rodape: "PRÉVIA - sem valor oficial" });
  });

  it("previa de proposta ja lancada tambem nao imprime o numero", async () => {
    const { service, storage } = montar();
    await service.gerarPrevia(proposta());
    const html = storage.renderPdfMultipagina.mock.calls[0][0] as string;
    expect(html).not.toContain("123456");
  });

  it("gerarPreviaTemplate usa PROPOSTA_MOCK, nao toca no banco e nao armazena", async () => {
    const { service, storage, prisma, repo } = montar();

    await service.gerarPreviaTemplate(HBS_EMPACOTADO);

    const [source, ctx] = storage.renderHtmlFromSource.mock.calls[0];
    expect(source).toBe(HBS_EMPACOTADO);
    expect(JSON.stringify(ctx)).toContain("exemplo");
    expect(storage.armazenarPdf).not.toHaveBeenCalled();
    expect(prisma.propostaConfig.findUnique).not.toHaveBeenCalled();
    expect(repo.getActiveSource).not.toHaveBeenCalled();
  });
});

describe("PropostasPdfService download", () => {
  it("baixarOficial e existeOficial delegam ao storage", async () => {
    const { service, storage } = montar();
    expect((await service.baixarOficial("propostas/1/Proposta-1.pdf")).toString()).toBe("conteudo");
    expect(await service.existeOficial("propostas/1/Proposta-1.pdf")).toBe(true);
    expect(storage.downloadObjectBuffer).toHaveBeenCalledWith("propostas/1/Proposta-1.pdf");
    expect(storage.objectExists).toHaveBeenCalledWith("propostas/1/Proposta-1.pdf");
  });
});

// ---------------------------------------------------------------------------
// Fase 57 plano 02: assinatura digital com falha segura (D-02, D-06, D-08, D-09, D-12, D-13)
// ---------------------------------------------------------------------------
describe("assinatura digital (Fase 57)", () => {
  jest.setTimeout(120000);

  const DIA = 86_400_000;
  const SENTINELA = "LIXO_SENTINELA_ABC_987";
  // Marcadores montados por concatenacao: nenhum literal de chave privada PEM no repositorio.
  const MARCADOR_PEM = ["-----", "BEGIN"].join("");
  const MARCADOR_CHAVE = ["PRIVATE", "KEY"].join(" ");

  let ok: CertificadoTeste;
  let vencido: CertificadoTeste;
  let outraChave: CertificadoTeste;
  let fraco: CertificadoTeste;
  let perto: CertificadoTeste;
  let pdfReal: Buffer;

  beforeAll(async () => {
    ok = gerarCertificadoTeste({ intermediarias: 1 });
    vencido = gerarCertificadoTeste({
      intermediarias: 0,
      validoDe: new Date(Date.now() - 400 * DIA),
      validoAte: new Date(Date.now() - 10 * DIA),
    });
    outraChave = gerarCertificadoTeste({ intermediarias: 0 });
    fraco = gerarCertificadoTeste({ intermediarias: 0, modulusLength: 1024 });
    // 12 dias e meio: o `floor` dos dias nao depende de milissegundos gastos pelo teste
    perto = gerarCertificadoTeste({
      intermediarias: 1,
      validoDe: new Date(Date.now() - DIA),
      validoAte: new Date(Date.now() + 12 * DIA + DIA / 2),
    });
    pdfReal = await criarPdfSimples(2);
  });

  function numerada(): PropostaParaPdf {
    return proposta({ numeroProposta: 7, enviadaEm: "2026-11-28T12:00:00Z", idorcamentoAthos: null, athosData: null, athosHora: null });
  }

  function envAssinatura(cert: CertificadoTeste, extra: Record<string, string | undefined> = {}): Record<string, string | undefined> {
    return {
      PROPOSTA_ASSINATURA_ATIVA: "true",
      NFSE_NACIONAL_CERT_PEM: cert.certPem + cert.cadeiaPem,
      NFSE_NACIONAL_KEY_PEM: cert.keyPem,
      ...extra,
    };
  }

  /** Servico com render real (PDF de verdade) e logger espionado; nada vai para o console. */
  function montarAssinando(extraEnv: Record<string, string | undefined>) {
    const m = montar();
    Object.assign(m.env, extraEnv);
    m.storage.renderPdfMultipagina.mockResolvedValue(pdfReal);
    const logger = (m.service as unknown as { logger: Logger }).logger;
    const espioes = {
      warn: jest.spyOn(logger, "warn").mockImplementation(() => undefined),
      error: jest.spyOn(logger, "error").mockImplementation(() => undefined),
      log: jest.spyOn(logger, "log").mockImplementation(() => undefined),
    };
    return { ...m, espioes };
  }

  function semVazamento(valor: unknown): void {
    const txt = typeof valor === "string" ? valor : JSON.stringify(valor);
    expect(txt).not.toContain(MARCADOR_PEM);
    expect(txt).not.toContain(MARCADOR_CHAVE);
    expect(txt).not.toContain(SENTINELA);
    expect(txt).not.toContain("/secret/");
  }

  function todosOsLogs(espioes: Record<string, jest.SpyInstance>): string {
    return JSON.stringify(Object.values(espioes).map((e) => e.mock.calls));
  }

  async function erroDe(promessa: Promise<unknown>): Promise<PropostaError> {
    try {
      await promessa;
    } catch (err) {
      expect(err).toBeInstanceOf(PropostaError);
      return err as PropostaError;
    }
    throw new Error("era esperado um PropostaError");
  }

  async function oficial(m: ReturnType<typeof montarAssinando>) {
    const snap = await m.service.capturarSnapshot();
    return m.service.gerarOficial(numerada(), snap);
  }

  describe("flag e ausencia de certificado (D-02)", () => {
    it.each([undefined, "false", "TRUE", "1", "yes", ""])("flag %j: guarda exatamente o PDF renderizado e assinado false", async (flag) => {
      const m = montarAssinando(envAssinatura(ok, { PROPOSTA_ASSINATURA_ATIVA: flag }));

      const r = await oficial(m);

      expect(r.assinado).toBe(false);
      const [, guardado] = m.storage.armazenarPdf.mock.calls[0] as unknown as [string, Buffer];
      expect(guardado.equals(pdfReal)).toBe(true);
      expect(guardado.toString("latin1")).not.toContain("/ByteRange");
      expect(m.espioes.error).not.toHaveBeenCalled();
    });

    it("flag ligada sem par PEM: guarda sem assinatura, assinado false, um aviso e nenhum erro", async () => {
      const m = montarAssinando({ PROPOSTA_ASSINATURA_ATIVA: "true" });

      const r = await oficial(m);

      expect(r.assinado).toBe(false);
      expect(m.storage.armazenarPdf).toHaveBeenCalledTimes(1);
      const [, guardado] = m.storage.armazenarPdf.mock.calls[0] as unknown as [string, Buffer];
      expect(guardado.equals(pdfReal)).toBe(true);
      expect(m.espioes.warn).toHaveBeenCalledTimes(1);
      expect(m.espioes.error).not.toHaveBeenCalled();
    });
  });

  describe("assinatura valida", () => {
    it("assina: o bucket recebe o PDF assinado e a cadeia vai no CMS", async () => {
      const m = montarAssinando(envAssinatura(ok));

      const r = await oficial(m);

      expect(r).toEqual({ objectName: "propostas/P-0007/Proposta-P-0007.pdf", assinado: true });
      expect(m.storage.armazenarPdf).toHaveBeenCalledTimes(1);
      const [nome, guardado] = m.storage.armazenarPdf.mock.calls[0] as unknown as [string, Buffer];
      expect(nome).toBe("propostas/P-0007/Proposta-P-0007.pdf");
      expect(guardado.toString("latin1")).toContain("/ByteRange");
      const v = verificarAssinaturaPdf(guardado);
      expect(v.digestOk).toBe(true);
      expect(v.assinaturaOk).toBe(true);
      expect(v.cobreTudo).toBe(true);
      expect(v.numCerts).toBe(2);
      expect(m.espioes.warn).not.toHaveBeenCalled();
    });

    it("aceita o PEM de uma linha com \\n literal", async () => {
      const m = montarAssinando(
        envAssinatura(ok, {
          NFSE_NACIONAL_CERT_PEM: (ok.certPem + ok.cadeiaPem).replace(/\n/g, "\\n"),
          NFSE_NACIONAL_KEY_PEM: ok.keyPem.replace(/\n/g, "\\n"),
        }),
      );
      const r = await oficial(m);
      expect(r.assinado).toBe(true);
      const [, guardado] = m.storage.armazenarPdf.mock.calls[0] as unknown as [string, Buffer];
      expect(verificarAssinaturaPdf(guardado).assinaturaOk).toBe(true);
    });
  });

  describe("falha segura (D-08, D-09)", () => {
    it("certificado vencido: 503 PDF_INDISPONIVEL com 'certificado A1 vencido' e nada armazenado", async () => {
      const m = montarAssinando(envAssinatura(vencido));

      const err = await erroDe(oficial(m));

      expect(err.codigo).toBe("PDF_INDISPONIVEL");
      expect(err.getStatus()).toBe(503);
      expect(JSON.stringify(err.getResponse())).toContain("certificado A1 vencido");
      expect(m.storage.renderPdfMultipagina).toHaveBeenCalled();
      expect(m.storage.armazenarPdf).not.toHaveBeenCalled();
      semVazamento(JSON.stringify(err.getResponse()));
      semVazamento(todosOsLogs(m.espioes));
    });

    it.each([
      ["chave que nao confere com o certificado", () => envAssinatura(ok, { NFSE_NACIONAL_KEY_PEM: outraChave.keyPem })],
      ["chave RSA de 1024 bits", () => envAssinatura(fraco)],
      ["PEM de lixo", () => envAssinatura(ok, { NFSE_NACIONAL_CERT_PEM: SENTINELA, NFSE_NACIONAL_KEY_PEM: SENTINELA })],
      [
        "certificado com bloco quebrado",
        () =>
          envAssinatura(ok, {
            NFSE_NACIONAL_CERT_PEM: [MARCADOR_PEM, " CERTIFICATE-----\n", SENTINELA, "\n-----END CERTIFICATE-----\n"].join(""),
          }),
      ],
    ])("%s: 503, nada armazenado e nada vaza", async (_nome, montarEnv) => {
      const m = montarAssinando(montarEnv());

      const err = await erroDe(oficial(m));

      expect(err.codigo).toBe("PDF_INDISPONIVEL");
      expect(err.getStatus()).toBe(503);
      expect(m.storage.armazenarPdf).not.toHaveBeenCalled();
      semVazamento(err.message);
      semVazamento(JSON.stringify(err.getResponse()));
      semVazamento(JSON.stringify({ ...err }));
      semVazamento(todosOsLogs(m.espioes));
    });

    it("caminho _PATH inexistente e certificado configurado e quebrado: 503, nada armazenado e nao vaza o caminho", async () => {
      const m = montarAssinando({
        PROPOSTA_ASSINATURA_ATIVA: "true",
        NFSE_NACIONAL_CERT_PATH: "/secret/diretorio-que-nao-e-arquivo",
        NFSE_NACIONAL_KEY_PEM: ok.keyPem,
      });

      const err = await erroDe(oficial(m));

      expect(err.codigo).toBe("PDF_INDISPONIVEL");
      expect(err.getStatus()).toBe(503);
      expect(m.storage.armazenarPdf).not.toHaveBeenCalled();
      expect(JSON.stringify(err.getResponse())).not.toContain("/secret/");
      expect(todosOsLogs(m.espioes)).not.toContain("/secret/");
    });

    it("so metade do par (certificado sem chave): 503 e nada armazenado (WR-02)", async () => {
      const m = montarAssinando({ PROPOSTA_ASSINATURA_ATIVA: "true", NFSE_NACIONAL_CERT_PEM: ok.certPem });

      const err = await erroDe(oficial(m));

      expect(err.codigo).toBe("PDF_INDISPONIVEL");
      expect(err.getStatus()).toBe(503);
      expect(m.storage.armazenarPdf).not.toHaveBeenCalled();
    });

    it("falha da biblioteca: mensagem generica fixa, texto original ausente do erro e do log", async () => {
      const m = montarAssinando(envAssinatura(ok));
      const espiao = jest.spyOn(utilAssinatura, "assinarPdf").mockRejectedValueOnce(new Error(`${SENTINELA} em /secret/chave.pem`));

      let err: PropostaError;
      try {
        err = await erroDe(oficial(m));
      } finally {
        espiao.mockRestore();
      }

      expect(err.codigo).toBe("PDF_INDISPONIVEL");
      expect(err.getStatus()).toBe(503);
      expect(JSON.stringify(err.getResponse())).toContain("Nao foi possivel assinar digitalmente o PDF da proposta");
      semVazamento(JSON.stringify(err.getResponse()));
      semVazamento(todosOsLogs(m.espioes));
      expect(m.storage.armazenarPdf).not.toHaveBeenCalled();
    });

    it("certificado com 12 dias de folga ainda assina e avisa no log", async () => {
      const m = montarAssinando(envAssinatura(perto));

      const r = await oficial(m);

      expect(r.assinado).toBe(true);
      expect(m.espioes.warn).toHaveBeenCalledWith("Certificado A1 vence em 12 dia(s).");
      expect(m.storage.armazenarPdf).toHaveBeenCalledTimes(1);
      expect(m.service.estadoAssinatura().avisoCertificado).toBe("Certificado A1 vence em 12 dia(s).");
    });
  });

  describe("perfil e cadeia (D-12, D-13)", () => {
    it("pbad grava os nomes de filtro do PBAD no PDF guardado", async () => {
      const m = montarAssinando(envAssinatura(ok, { PROPOSTA_ASSINATURA_PERFIL: "pbad" }));
      await oficial(m);
      const [, guardado] = m.storage.armazenarPdf.mock.calls[0] as unknown as [string, Buffer];
      const texto = guardado.toString("latin1");
      expect(texto).toContain("/Filter /PBAD_PAdES");
      expect(texto).toContain("/SubFilter /PBAD.PAdES");
    });

    it("perfil desconhecido assina com padrao e avisa no log sem repetir o valor", async () => {
      const m = montarAssinando(envAssinatura(ok, { PROPOSTA_ASSINATURA_PERFIL: "inventado-xyz" }));
      const r = await oficial(m);
      expect(r.assinado).toBe(true);
      const [, guardado] = m.storage.armazenarPdf.mock.calls[0] as unknown as [string, Buffer];
      expect(guardado.toString("latin1")).toContain("/SubFilter /ETSI.CAdES.detached");
      expect(m.espioes.warn).toHaveBeenCalledWith(expect.stringContaining("PROPOSTA_ASSINATURA_PERFIL"));
      expect(todosOsLogs(m.espioes)).not.toContain("inventado-xyz");
    });

    it("so a folha configurada: avisa cadeia incompleta; com PROPOSTA_ASSINATURA_CADEIA_PEM entram tres certificados", async () => {
      const semCadeia = montarAssinando(envAssinatura(ok, { NFSE_NACIONAL_CERT_PEM: ok.certPem }));
      await oficial(semCadeia);
      expect(semCadeia.espioes.warn).toHaveBeenCalledWith(expect.stringContaining("Cadeia de certificados incompleta"));
      const [, a] = semCadeia.storage.armazenarPdf.mock.calls[0] as unknown as [string, Buffer];
      expect(verificarAssinaturaPdf(a).numCerts).toBe(1);

      const dois = gerarCertificadoTeste({ intermediarias: 2 });
      const m = montarAssinando(
        envAssinatura(dois, { NFSE_NACIONAL_CERT_PEM: dois.certPem, PROPOSTA_ASSINATURA_CADEIA_PEM: dois.certPem + dois.cadeiaPem }),
      );
      await oficial(m);
      const [, b] = m.storage.armazenarPdf.mock.calls[0] as unknown as [string, Buffer];
      expect(verificarAssinaturaPdf(b).numCerts).toBe(3);
      expect(m.espioes.warn).not.toHaveBeenCalled();
    });
  });

  describe("previa nunca assina (D-06)", () => {
    it("gerarPrevia e gerarPreviaTemplate com flag e certificado validos: sem /ByteRange e sem armazenar", async () => {
      const m = montarAssinando(envAssinatura(ok));

      const previa = await m.service.gerarPrevia(proposta());
      const galeria = await m.service.gerarPreviaTemplate(HBS_EMPACOTADO);

      for (const buf of [previa, galeria]) {
        expect(buf.toString("latin1")).not.toContain("/ByteRange");
        expect(buf.equals(pdfReal)).toBe(true);
      }
      expect(m.storage.armazenarPdf).not.toHaveBeenCalled();
    });
  });

  describe("estadoAssinatura()", () => {
    it("devolve os quatro estados sem lancar", () => {
      const desligada = montarAssinando({}).service.estadoAssinatura();
      expect(desligada).toEqual({ ativa: false, assinavel: false, motivo: "Assinatura digital desligada no servidor.", avisoCertificado: null });

      const semCert = montarAssinando({ PROPOSTA_ASSINATURA_ATIVA: "true" }).service.estadoAssinatura();
      expect(semCert).toEqual({ ativa: true, assinavel: false, motivo: "Certificado A1 nao configurado no servidor.", avisoCertificado: null });

      const invalida = montarAssinando(envAssinatura(vencido)).service.estadoAssinatura();
      expect(invalida).toEqual({
        ativa: true,
        assinavel: false,
        motivo: "Nao foi possivel assinar: certificado A1 vencido.",
        avisoCertificado: null,
      });

      const pronta = montarAssinando(envAssinatura(ok)).service.estadoAssinatura();
      expect(pronta).toEqual({ ativa: true, assinavel: true, motivo: null, avisoCertificado: null });
    });

    it("com lixo no PEM nao lanca e nao vaza", () => {
      const m = montarAssinando(envAssinatura(ok, { NFSE_NACIONAL_CERT_PEM: SENTINELA, NFSE_NACIONAL_KEY_PEM: SENTINELA }));
      const estado = m.service.estadoAssinatura();
      expect(estado.assinavel).toBe(false);
      semVazamento(estado);
    });
  });
});
