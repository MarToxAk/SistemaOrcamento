/** Quick 270101-epu: outbound calls with a mocked HTTP layer. All values are invented. */
import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import axios from "axios";

import { CalculadoraRtcService, TIMEOUT_CALCULADORA_MS } from "./calculadora-rtc.service";
import type { ConferirIbsCbsDto } from "./dto/conferir-ibscbs.dto";

jest.mock("axios");
const axiosMock = axios as jest.Mocked<typeof axios>;

const BASE = "http://calculadora.invalid:8082/api";
const VERSAO = { versaoApp: "9.9.9", versaoDb: "V9999", dataVersaoDb: "2030-01-01" };
const CALCULADO = {
  objetos: [{ nObj: 1, estadoItem: "CALCULADO", tribCalc: { vIBSSN: "0.01", vCBSSN: "0.02" } }],
};

const DTO: ConferirIbsCbsDto = {
  data: "2027-01-02",
  tpDoc: "65",
  cAtivSN: "01",
  cclasstribibscbs: "123456",
  baseCalculo: "987.65",
  aliquotasEfetivas: { anexoI: { pIBSSN: "0.11", pCBSSN: "0.22" } },
};

const servico = (url: string | undefined) =>
  new CalculadoraRtcService({
    get: (chave: string) => (chave === "CALCULADORA_RTC_URL" ? url : undefined),
  } as unknown as ConfigService);

describe("CalculadoraRtcService", () => {
  let avisos: jest.SpyInstance;

  beforeEach(() => {
    avisos = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    axiosMock.get.mockReset().mockResolvedValue({ status: 200, data: VERSAO });
    axiosMock.post.mockReset().mockResolvedValue({ status: 200, data: CALCULADO });
  });

  afterEach(() => avisos.mockRestore());

  it("calls /versao and the calculation once, without redirect or proxy and never throwing on status", async () => {
    const lido = await servico(`${BASE}//`).conferir(DTO);
    expect(lido.httpStatus).toBe(200);
    expect(axiosMock.get).toHaveBeenCalledTimes(1);
    expect(axiosMock.post).toHaveBeenCalledTimes(1);
    expect(axiosMock.get.mock.calls[0][0]).toBe(`${BASE}/versao`);
    const opcoes = [axiosMock.get.mock.calls[0][1], axiosMock.post.mock.calls[0][2]];
    for (const o of opcoes) {
      expect(o).toMatchObject({ timeout: TIMEOUT_CALCULADORA_MS, maxRedirects: 0, proxy: false });
      expect(o?.signal).toBeDefined();
      expect(o?.validateStatus?.(500)).toBe(true);
    }
    expect(TIMEOUT_CALCULADORA_MS).toBe(8000);
    expect(avisos).not.toHaveBeenCalled();
  });

  it.each([undefined, "", "   ", "/"])("does not call anything with URL %p", async (url) => {
    const lido = await servico(url).conferir(DTO);
    expect(lido.httpStatus).toBe(503);
    expect(lido.corpo.resultado).toBe("nao_conferido");
    expect(axiosMock.get).not.toHaveBeenCalled();
    expect(axiosMock.post).not.toHaveBeenCalled();
  });

  it.each([
    ["timeout", Object.assign(new Error("timeout of 8000ms exceeded"), { code: "ECONNABORTED" })],
    ["abort", Object.assign(new Error("canceled"), { code: "ERR_CANCELED" })],
    ["unreachable", Object.assign(new Error(`connect ECONNREFUSED ${BASE}`), { code: "ECONNREFUSED" })],
  ])("%s on the calculation is 503 without retry", async (_nome, erro) => {
    axiosMock.post.mockRejectedValue(erro);
    const lido = await servico(BASE).conferir(DTO);
    expect(lido.httpStatus).toBe(503);
    expect(lido.corpo.resultado).toBe("nao_conferido");
    expect(axiosMock.post).toHaveBeenCalledTimes(1);
  });

  it("/versao failing is 503", async () => {
    axiosMock.get.mockRejectedValue(new Error("ECONNREFUSED"));
    const lido = await servico(BASE).conferir(DTO);
    expect(lido.httpStatus).toBe(503);
    expect(lido.corpo.calculadora).toBeNull();
  });

  it("logs only a fixed reason and the status code", async () => {
    axiosMock.post.mockResolvedValue({ status: 500, data: { segredo: "corpo-da-resposta" } });
    await servico(BASE).conferir(DTO);
    axiosMock.post.mockRejectedValue(new Error(`falha em ${BASE}`));
    await servico(BASE).conferir(DTO);
    expect(avisos.mock.calls).toEqual([
      ["Conferencia IBS/CBS nao aprovada motivo=status_inesperado status=500"],
      ["Conferencia IBS/CBS nao aprovada motivo=calculadora_inacessivel status=-"],
    ]);
  });
});
