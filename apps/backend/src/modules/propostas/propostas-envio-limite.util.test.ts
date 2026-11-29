import { LimitadorEnvio } from "./propostas-envio-limite.util";

describe("LimitadorEnvio (janela deslizante, Fase 58 D-25b)", () => {
  it("permite ate 3 tentativas por chave e recusa a 4a com motivo CHAVE", () => {
    const l = new LimitadorEnvio();
    expect(l.tentar("a", 1000)).toEqual({ permitido: true });
    expect(l.tentar("a", 1001)).toEqual({ permitido: true });
    expect(l.tentar("a", 1002)).toEqual({ permitido: true });
    expect(l.tentar("a", 1003)).toEqual({ permitido: false, motivo: "CHAVE" });
  });

  it("outra chave continua passando quando uma esta no limite", () => {
    const l = new LimitadorEnvio();
    for (let i = 0; i < 3; i += 1) l.tentar("a", 1000 + i);
    expect(l.tentar("a", 1010).permitido).toBe(false);
    expect(l.tentar("b", 1010).permitido).toBe(true);
  });

  it("recusa a 21a tentativa global com motivo GLOBAL", () => {
    const l = new LimitadorEnvio();
    for (let i = 0; i < 20; i += 1) {
      expect(l.tentar(`k${i}`, 1000 + i).permitido).toBe(true);
    }
    expect(l.tentar("k-novo", 1030)).toEqual({ permitido: false, motivo: "GLOBAL" });
  });

  it("a janela libera depois de 60 s", () => {
    const l = new LimitadorEnvio();
    for (let i = 0; i < 3; i += 1) l.tentar("a", 1000 + i);
    expect(l.tentar("a", 1000 + 59_000).permitido).toBe(false);
    expect(l.tentar("a", 1000 + 60_000 + 2).permitido).toBe(true);
  });

  it("tentativa recusada nao e registrada (nao estende o bloqueio)", () => {
    const l = new LimitadorEnvio();
    for (let i = 0; i < 3; i += 1) l.tentar("a", 1000);
    for (let i = 0; i < 10; i += 1) expect(l.tentar("a", 30_000).permitido).toBe(false);
    // as 3 aceitas em t=1000 expiram em t=61000; as recusadas nao contam
    expect(l.tentar("a", 61_001).permitido).toBe(true);
  });

  it("aceita opcoes customizadas", () => {
    const l = new LimitadorEnvio({ porChave: 1, global: 2, janelaMs: 10 });
    expect(l.tentar("a", 0).permitido).toBe(true);
    expect(l.tentar("a", 1)).toEqual({ permitido: false, motivo: "CHAVE" });
    expect(l.tentar("b", 2).permitido).toBe(true);
    expect(l.tentar("c", 3)).toEqual({ permitido: false, motivo: "GLOBAL" });
    expect(l.tentar("c", 20).permitido).toBe(true);
  });

  it("usa Date.now() quando o relogio nao e informado", () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-01-01T00:00:00Z"));
    try {
      const l = new LimitadorEnvio();
      for (let i = 0; i < 3; i += 1) l.tentar("a");
      expect(l.tentar("a").permitido).toBe(false);
      jest.setSystemTime(new Date("2026-01-01T00:01:01Z"));
      expect(l.tentar("a").permitido).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });
});
