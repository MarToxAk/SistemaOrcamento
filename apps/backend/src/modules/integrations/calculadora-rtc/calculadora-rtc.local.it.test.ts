/**
 * Quick 270101-epu: opt-in test against a real calculator on this machine, with invented data.
 * Skipped unless CALCULADORA_RTC_IT_URL is set and points to a loopback host.
 *
 *   CALCULADORA_RTC_IT_URL=http://127.0.0.1:<porta>/api \
 *   npm --prefix apps/backend test -- calculadora-rtc.local
 */
import { ConfigService } from "@nestjs/config";

import { CalculadoraRtcService } from "./calculadora-rtc.service";
import type { ConferirIbsCbsDto } from "./dto/conferir-ibscbs.dto";

const URL_LOCAL = process.env.CALCULADORA_RTC_IT_URL ?? "";

function ehLoopback(url: string): boolean {
  try {
    return ["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

const rodar = ehLoopback(URL_LOCAL) ? describe : describe.skip;

rodar("IT local calculator", () => {
  const service = new CalculadoraRtcService({
    get: (chave: string) => (chave === "CALCULADORA_RTC_URL" ? URL_LOCAL : undefined),
  } as unknown as ConfigService);

  // 000001 e o codigo publico de tributacao integral; aliquotas e base inventadas
  const dto: ConferirIbsCbsDto = {
    data: "2027-01-02",
    tpDoc: "65",
    cAtivSN: "01",
    cclasstribibscbs: "000001",
    baseCalculo: "10.00",
    aliquotasEfetivas: { anexoI: { pIBSSN: "0.11", pCBSSN: "0.22" } },
  };

  it("a known-good class passes", async () => {
    const { httpStatus, corpo } = await service.conferir(dto);
    expect(httpStatus).toBe(200);
    expect(corpo.resultado).toBe("conferido");
    expect(corpo.calculadora?.versaoBaseDados).toBeTruthy();
  }, 20000);

  it("class 999999 is refused", async () => {
    const { httpStatus, corpo } = await service.conferir({ ...dto, cclasstribibscbs: "999999" });
    expect(httpStatus).toBe(422);
    expect(corpo.resultado).toBe("reprovado");
    expect(corpo.erros.length).toBeGreaterThan(0);
    expect(corpo.camposConferidos).toEqual([]);
  }, 20000);
});
