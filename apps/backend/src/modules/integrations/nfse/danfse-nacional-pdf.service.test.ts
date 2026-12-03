import { DanfseNacionalPdfService } from "./danfse-nacional-pdf.service";

jest.mock("nfse-node/danfse", () => ({ lerNfse: jest.fn(), desenharDanfse: jest.fn() }), { virtual: true });
jest.mock("axios");

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { lerNfse, desenharDanfse } = require("nfse-node/danfse") as { lerNfse: jest.Mock; desenharDanfse: jest.Mock };

const dadosNota = () => ({
  competencia: new Date("2026-12-01T00:00:00.000Z"),
  dataHoraEmissaoNfse: new Date("2026-12-01T19:49:00.000Z"),
  dataHoraEmissaoDps: new Date("2026-12-01T19:48:00.000Z"),
  numero: "239",
});
// eslint-disable-next-line @typescript-eslint/no-var-requires
const axios = require("axios");

function makeService(configOverride: Record<string, string> = {}) {
  const config = { EMPRESA_LOGO_URL: "", ...configOverride };
  const service = Object.create(DanfseNacionalPdfService.prototype) as DanfseNacionalPdfService;
  (service as any).config = { get: (k: string) => (config as Record<string, string>)[k] };
  (service as any).logger = { warn: jest.fn() };
  (service as any).logoCache = new Map<string, Buffer>();
  return service;
}

describe("DanfseNacionalPdfService.gerar", () => {
  beforeEach(() => {
    lerNfse.mockReset();
    desenharDanfse.mockReset();
    lerNfse.mockImplementation(() => dadosNota());
    (axios.get as jest.Mock | undefined)?.mockReset?.();
  });

  it("1. le com lerNfse, desenha com desenharDanfse e retorna o Buffer produzido", async () => {
    desenharDanfse.mockResolvedValue(Buffer.from("%PDF-1.4 fake"));
    const service = makeService();

    const buf = await service.gerar("<NFSe/>");

    expect(buf.toString()).toBe("%PDF-1.4 fake");
    expect(lerNfse).toHaveBeenCalledWith("<NFSe/>");
    expect(desenharDanfse).toHaveBeenCalledTimes(1);
    expect(desenharDanfse).toHaveBeenCalledWith(expect.any(Object), expect.objectContaining({ incluirCanhoto: true }));
  });

  it("2. EMPRESA_LOGO_URL vazia -> opcoes sem logomarca e sem situacaoEspecial", async () => {
    desenharDanfse.mockResolvedValue(Buffer.from("%PDF"));
    const service = makeService({ EMPRESA_LOGO_URL: "" });

    await service.gerar("<NFSe/>");

    const opts = desenharDanfse.mock.calls[0][1];
    expect(opts.logomarca).toBeUndefined();
    expect(opts.situacaoEspecial).toBeUndefined();
  });

  it("3. desenharDanfse rejeita -> gerar() rejeita com a mesma mensagem", async () => {
    desenharDanfse.mockRejectedValue(new Error("boom"));
    const service = makeService();

    await expect(service.gerar("<NFSe/>")).rejects.toThrow(/boom/);
  });

  it("3b. lerNfse lanca -> gerar() rejeita com a mesma mensagem e nao desenha", async () => {
    lerNfse.mockImplementation(() => {
      throw new Error("xml invalido");
    });
    const service = makeService();

    await expect(service.gerar("<NFSe/>")).rejects.toThrow(/xml invalido/);
    expect(desenharDanfse).not.toHaveBeenCalled();
  });

  it("6. recua em 3 h as datas de emissao (19:49Z vira 16:49Z), preserva competencia e nao muta o objeto lido", async () => {
    const original = dadosNota();
    lerNfse.mockReturnValue(original);
    desenharDanfse.mockResolvedValue(Buffer.from("%PDF"));
    const service = makeService();

    await service.gerar("<NFSe/>");

    const entregue = desenharDanfse.mock.calls[0][0];
    expect(entregue).not.toBe(original);
    expect(entregue.dataHoraEmissaoNfse.toISOString()).toBe("2026-12-01T16:49:00.000Z");
    expect(entregue.dataHoraEmissaoDps.toISOString()).toBe("2026-12-01T16:48:00.000Z");
    expect(entregue.competencia.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(entregue.numero).toBe("239");
    // objeto de lerNfse intacto
    expect(original.dataHoraEmissaoNfse.toISOString()).toBe("2026-12-01T19:49:00.000Z");
    expect(original.dataHoraEmissaoDps.toISOString()).toBe("2026-12-01T19:48:00.000Z");
  });

  it("4. EMPRESA_LOGO_URL valida + content-type image/* -> opcoes.logomarca e Buffer", async () => {
    desenharDanfse.mockResolvedValue(Buffer.from("%PDF"));
    (axios.get as jest.Mock) = jest.fn().mockResolvedValue({
      data: Buffer.from("fake-png-bytes"),
      headers: { "content-type": "image/png" },
    });
    const service = makeService({ EMPRESA_LOGO_URL: "https://example.com/logo.png" });

    await service.gerar("<NFSe/>");

    const opts = desenharDanfse.mock.calls[0][1];
    expect(Buffer.isBuffer(opts.logomarca)).toBe(true);
    expect(opts.logomarca.toString()).toBe("fake-png-bytes");
  });

  it("5. axios.get lanca -> opcoes.logomarca undefined + logger.warn chamado", async () => {
    desenharDanfse.mockResolvedValue(Buffer.from("%PDF"));
    (axios.get as jest.Mock) = jest.fn().mockRejectedValue(new Error("network fail"));
    const service = makeService({ EMPRESA_LOGO_URL: "https://example.com/logo.png" });

    await service.gerar("<NFSe/>");

    const opts = desenharDanfse.mock.calls[0][1];
    expect(opts.logomarca).toBeUndefined();
    expect((service as any).logger.warn).toHaveBeenCalled();
  });
});
