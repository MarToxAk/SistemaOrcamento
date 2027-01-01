/**
 * Quick 270101-epu: HTTP test of POST /api/athos/produtos/conferencia-ibscbs.
 *
 * Real InternalAuthGuard, dedicated guard, module wiring and ValidationPipe as in main.ts;
 * axios is mocked, so no calculator and no database. All values are invented.
 */
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { Test } from "@nestjs/testing";
import axios from "axios";

import { InternalAuthGuard } from "../../security/internal-auth.guard";
import { SecurityModule } from "../../security/security.module";
import { CalculadoraRtcModule } from "./calculadora-rtc.module";

jest.mock("axios");
const axiosMock = axios as jest.Mocked<typeof axios>;

const CHAVE_INTERNA = "chave-interna-teste-epu";
const CHAVE_ADMIN = "chave-admin-teste-epu";
const CHAVE_APP = "chave-app-teste-epu";
const BASE_CALCULADORA = "http://calculadora.invalid:8082/api";

const VERSAO = { versaoApp: "9.9.9", versaoDb: "V9999", dataVersaoDb: "2030-01-01" };

const CALCULADO = {
  objetos: [
    {
      nObj: 1,
      estadoItem: "CALCULADO",
      tribCalc: {
        tpRBSN: 1,
        vBC: "10.00",
        pIBSSN: "0.11",
        vIBSSN: "0.01",
        pCBSSN: "0.22",
        vCBSSN: "0.02",
        totalItem: "0.03",
        memoriaCalculo: {},
      },
    },
  ],
};

const corpoBase = () => ({
  data: "2027-01-02",
  tpDoc: "65",
  cAtivSN: "01",
  cclasstribibscbs: "123456",
  baseCalculo: "10.00",
  aliquotasEfetivas: { anexoI: { pIBSSN: "0.11", pCBSSN: "0.22" } },
});

const VARIAVEIS = ["INTERNAL_API_KEY", "ADMIN_API_KEY", "CALCULADORA_RTC_APP_KEY", "CALCULADORA_RTC_URL"] as const;

describe("POST athos/produtos/conferencia-ibscbs (HTTP)", () => {
  let app: INestApplication;
  let base = "";
  const ambienteAnterior = new Map<string, string | undefined>();

  async function conferir(
    corpo: unknown,
    chaveApp: string | null = CHAVE_APP,
    chaveInterna: string | null = CHAVE_INTERNA,
  ) {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (chaveInterna) headers["x-internal-api-key"] = chaveInterna;
    if (chaveApp) headers["x-calculadora-api-key"] = chaveApp;
    const res = await fetch(`${base}/api/athos/produtos/conferencia-ibscbs`, {
      method: "POST",
      headers,
      body: JSON.stringify(corpo),
    });
    return { status: res.status, json: (await res.json()) as Record<string, any> };
  }

  function naoChamou() {
    expect(axiosMock.get).not.toHaveBeenCalled();
    expect(axiosMock.post).not.toHaveBeenCalled();
  }

  beforeAll(async () => {
    for (const nome of VARIAVEIS) ambienteAnterior.set(nome, process.env[nome]);
    const modulo = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), SecurityModule, CalculadoraRtcModule],
      providers: [{ provide: APP_GUARD, useClass: InternalAuthGuard }],
    }).compile();
    app = modulo.createNestApplication();
    app.setGlobalPrefix("api");
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    await app.listen(0, "127.0.0.1");
    base = (await app.getUrl()).replace("[::1]", "127.0.0.1");
  });

  afterAll(async () => {
    if (app) await app.close();
    for (const [nome, valor] of ambienteAnterior) {
      if (valor === undefined) delete process.env[nome];
      else process.env[nome] = valor;
    }
  });

  beforeEach(() => {
    process.env.INTERNAL_API_KEY = CHAVE_INTERNA;
    process.env.ADMIN_API_KEY = CHAVE_ADMIN;
    process.env.CALCULADORA_RTC_APP_KEY = CHAVE_APP;
    process.env.CALCULADORA_RTC_URL = `${BASE_CALCULADORA}/`;
    axiosMock.get.mockReset().mockResolvedValue({ status: 200, data: VERSAO });
    axiosMock.post.mockReset().mockResolvedValue({ status: 200, data: CALCULADO });
  });

  it("answers 200 conferido for one clean CALCULADO item", async () => {
    const { status, json } = await conferir(corpoBase());
    expect(status).toBe(200);
    expect(json.resultado).toBe("conferido");
    expect(json.estadoItem).toBe("CALCULADO");
    expect(json.camposConferidos).toEqual(["cclasstribibscbs", "cAtivSN"]);
    expect(json.camposNaoConferidos).toContain("ncm");
    expect(json.camposNaoConferidos).toContain("cstibscbs");
    expect(json.camposNaoConferidos).not.toContain("cclasstribibscbs");
    expect(json.ncmConferido).toBe(false);
    expect(json.erros).toEqual([]);
    expect(json.calculo).toMatchObject({ vBC: "10.00", vIBSSN: "0.01", vCBSSN: "0.02" });
    expect(json.calculadora).toEqual({ versaoApp: "9.9.9", versaoBaseDados: "V9999", dataBaseDados: "2030-01-01" });
  });

  it("sends the calculator contract, without ncm when absent", async () => {
    await conferir(corpoBase());
    expect(axiosMock.get.mock.calls[0][0]).toBe(`${BASE_CALCULADORA}/versao`);
    const [url, corpo, opcoes] = axiosMock.post.mock.calls[0] as [string, any, any];
    expect(url).toBe(`${BASE_CALCULADORA}/calculadora/observabilidade/simples-nacional/nao-assistido`);
    expect(corpo).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      versao: "3.0.0",
      data: "2027-01-02",
      tpDoc: "65",
      CRT: "1",
      aliquotasEfetivas: { anexoI: { pIBSSN: "0.11", pCBSSN: "0.22" } },
      itens: [
        {
          numero: 1,
          cAtivSN: "01",
          cClassTrib: "123456",
          baseCalculo: "10.00",
          valorImpostoSeletivo: "0.00",
        },
      ],
    });
    expect(opcoes).toMatchObject({ timeout: 8000, maxRedirects: 0, proxy: false });
    expect(opcoes.signal).toBeDefined();
  });

  it("sends ncm and both annexes when informed", async () => {
    const rates = { anexoI: { pIBSSN: "0.11", pCBSSN: "0.22" }, anexoII: { pIBSSN: "0.33", pCBSSN: "0.44" } };
    await conferir({ ...corpoBase(), ncm: "99887701", aliquotasEfetivas: rates });
    const corpo = axiosMock.post.mock.calls[0][1] as any;
    expect(corpo.aliquotasEfetivas).toEqual(rates);
    expect(corpo.itens[0].ncm).toBe("99887701");
  });

  it.each([
    ["no dedicated key", null, CHAVE_INTERNA],
    ["wrong dedicated key", "chave-app-errada-epu", CHAVE_INTERNA],
    ["shared key in the dedicated header", CHAVE_INTERNA, CHAVE_INTERNA],
    ["no shared key", CHAVE_APP, null],
  ])("401 with %s and the calculator is not called", async (_nome, chaveApp, chaveInterna) => {
    const { status } = await conferir(corpoBase(), chaveApp, chaveInterna);
    expect(status).toBe(401);
    naoChamou();
  });

  it.each([
    ["empty", "", CHAVE_APP],
    ["equal to INTERNAL_API_KEY", CHAVE_INTERNA, CHAVE_INTERNA],
    ["equal to ADMIN_API_KEY", CHAVE_ADMIN, CHAVE_ADMIN],
  ])("401 when CALCULADORA_RTC_APP_KEY is %s", async (_nome, configurada, enviada) => {
    process.env.CALCULADORA_RTC_APP_KEY = configurada;
    const { status } = await conferir(corpoBase(), enviada);
    expect(status).toBe(401);
    naoChamou();
  });

  const invalidos: Array<[string, () => Record<string, unknown>]> = [
    ["no cclasstribibscbs", () => ({ ...corpoBase(), cclasstribibscbs: undefined })],
    ["no cAtivSN", () => ({ ...corpoBase(), cAtivSN: undefined })],
    ["no data", () => ({ ...corpoBase(), data: undefined })],
    ["no tpDoc", () => ({ ...corpoBase(), tpDoc: undefined })],
    ["no baseCalculo", () => ({ ...corpoBase(), baseCalculo: undefined })],
    ["no rate line", () => ({ ...corpoBase(), aliquotasEfetivas: undefined })],
    ["empty rate line", () => ({ ...corpoBase(), aliquotasEfetivas: {} })],
    ["rate line as array", () => ({ ...corpoBase(), aliquotasEfetivas: [] })],
    ["null annex", () => ({ ...corpoBase(), aliquotasEfetivas: { anexoI: null } })],
    ["annex without pCBSSN", () => ({ ...corpoBase(), aliquotasEfetivas: { anexoI: { pIBSSN: "0.11" } } })],
    ["numeric rate", () => ({ ...corpoBase(), aliquotasEfetivas: { anexoI: { pIBSSN: 0.11, pCBSSN: "0.22" } } })],
    ["comma rate", () => ({ ...corpoBase(), aliquotasEfetivas: { anexoI: { pIBSSN: "0,11", pCBSSN: "0.22" } } })],
    ["annex III", () => ({ ...corpoBase(), aliquotasEfetivas: { anexoIII: { pIBSSN: "0.11", pCBSSN: "0.22" } } })],
    ["numeric base", () => ({ ...corpoBase(), baseCalculo: 10 })],
    ["base with 3 decimals", () => ({ ...corpoBase(), baseCalculo: "10.000" })],
    ["ncm with 7 digits", () => ({ ...corpoBase(), ncm: "9988770" })],
    ["unknown property", () => ({ ...corpoBase(), cst: "000" })],
  ];

  it.each(invalidos)("400 for %s and the calculator is not called", async (_nome, montar) => {
    const { status } = await conferir(montar());
    expect(status).toBe(400);
    naoChamou();
  });

  it("422 reprovado when the calculator refuses the item", async () => {
    const erros = [{ code: "XXX-001", detail: "Detalhe inventado", pointer: "#/itens/0/cClassTrib" }];
    axiosMock.post.mockResolvedValue({
      status: 200,
      data: { objetos: [{ nObj: 1, estadoItem: "INCONSISTENCIA_ENTRADA", erros }] },
    });
    const { status, json } = await conferir(corpoBase());
    expect(status).toBe(422);
    expect(json.resultado).toBe("reprovado");
    expect(json.camposConferidos).toEqual([]);
    expect(json.erros).toEqual([{ codigo: "XXX-001", mensagem: "Detalhe inventado", campo: "#/itens/0/cClassTrib" }]);
  });

  it("documents both keys and every status in Swagger, without examples", () => {
    const documento = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    const rota = documento.paths["/api/athos/produtos/conferencia-ibscbs"]?.post as any;
    expect(Object.keys(rota.responses).sort()).toEqual(["200", "400", "401", "422", "503"]);
    expect(rota.security).toEqual([{ InternalApiKey: [] }]);
    expect(rota.parameters).toEqual(
      expect.arrayContaining([expect.objectContaining({ in: "header", name: "x-calculadora-api-key" })]),
    );
    expect(rota.description).toMatch(/429/);
    expect(JSON.stringify(documento.components?.schemas)).not.toMatch(/"example/);
  });

  it("503 nao_conferido without URL, calculator not called", async () => {
    process.env.CALCULADORA_RTC_URL = "";
    const { status, json } = await conferir(corpoBase());
    expect(status).toBe(503);
    expect(json.resultado).toBe("nao_conferido");
    expect(json.camposConferidos).toEqual([]);
    expect(json.camposNaoConferidos).toContain("cclasstribibscbs");
    expect(json.ncmConferido).toBe(false);
    expect(json.calculo).toBeNull();
    expect(json.calculadora).toBeNull();
    naoChamou();
  });

  it.each([
    ["unreachable", () => axiosMock.post.mockRejectedValue(new Error("ECONNREFUSED"))],
    ["answering 500", () => axiosMock.post.mockResolvedValue({ status: 500, data: "erro" })],
    [
      "in technical failure",
      () => axiosMock.post.mockResolvedValue({ status: 200, data: { objetos: [{ nObj: 1, estadoItem: "FALHA_TECNICA" }] } }),
    ],
  ])("503 nao_conferido with the calculator %s", async (_nome, preparar) => {
    preparar();
    const { status, json } = await conferir(corpoBase());
    expect(status).toBe(503);
    expect(json.resultado).toBe("nao_conferido");
    expect(json.camposConferidos).toEqual([]);
    expect(json.calculo).toBeNull();
  });
});
