import { buildAndSignDps, BuildDpsParams } from "./nfse-nacional-dps.util";
import { gerarCertificadoTeste } from "../../propostas/__fixtures__/certificado-teste";

describe("buildAndSignDps - dCompet vs dhEmi", () => {
  let certPem: string;
  let keyPem: string;

  beforeAll(() => {
    // Geracao RSA com timers reais (nunca sob fake timers).
    const cert = gerarCertificadoTeste({ autoassinado: true });
    certPem = cert.certPem;
    keyPem = cert.keyPem;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const params: BuildDpsParams = {
    ambiente: "homologacao",
    cnpjPrestador: "12345678000195",
    codigoMunicipio: "3520400",
    codigoServico: "130501",
    valorServico: 10,
    numeroDps: 1,
    tomador: { cpf: "12345678909", nome: "Tomador de Teste" },
  };

  it.each([
    ["22:25 BRT (UTC ja no dia seguinte)", "2026-12-01T01:25:00Z", "2026-11-30T22:20:00-03:00", "2026-11-30"],
    ["00:02 BRT (dentro da margem de 5 min)", "2026-12-01T03:02:00Z", "2026-11-30T23:57:00-03:00", "2026-11-30"],
    ["00:05 BRT (borda da margem)", "2026-12-01T03:05:00Z", "2026-12-01T00:00:00-03:00", "2026-12-01"],
    ["12:00 BRT (meio do dia)", "2026-12-01T15:00:00Z", "2026-12-01T11:55:00-03:00", "2026-12-01"],
  ])("%s", (_nome, instante, dhEmiEsperado, dCompetEsperado) => {
    jest.useFakeTimers({ now: new Date(instante) });
    const { idDps, xmlAssinado } = buildAndSignDps(params, certPem, keyPem);
    jest.useRealTimers();

    const dhEmi = /<dhEmi>([^<]+)<\/dhEmi>/.exec(xmlAssinado)?.[1];
    const dCompet = /<dCompet>([^<]+)<\/dCompet>/.exec(xmlAssinado)?.[1];

    expect(dhEmi).toBe(dhEmiEsperado);
    expect(dCompet).toBe(dCompetEsperado);
    expect(dCompet).toBe(dhEmi!.slice(0, 10));
    expect(dhEmi!.endsWith("-03:00")).toBe(true);
    expect(xmlAssinado).toContain(idDps);
    expect(xmlAssinado).toContain("<Signature");
  });
});
