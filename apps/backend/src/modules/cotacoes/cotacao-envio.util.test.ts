import type { CanalEstado } from "./cotacao-canais.util";
import {
  calcularEspera,
  emailValido,
  ESPERA_MAXIMA_MS,
  LIMITE_WHATSAPP_POR_HORA,
  nomeAnexoCotacao,
  nomeAnexoPedido,
  planejarCanais,
} from "./cotacao-envio.util";
import type { CanalEnvio } from "./cotacao-envio.util";

const ATIVO: CanalEstado = { ativo: true, inboxId: 7 };
const DESLIGADO_WA: CanalEstado = { ativo: false, motivo: "WhatsApp indisponivel: falta COTACAO_CHATWOOT_INBOX_ID." };
const DESLIGADO_EMAIL: CanalEstado = { ativo: false, motivo: "E-mail indisponivel: faltam as variaveis COTACAO_SMTP_HOST." };
const EMAIL_ATIVO: CanalEstado = {
  ativo: true,
  host: "smtp.exemplo.test",
  porta: 587,
  usuario: "u",
  senha: "s",
  remetente: "comercial@exemplo.test",
};

const CONTATOS = { whatsapp: "(12) 99999-0000", email: "vendas@fornecedor.test" };

function plano(over: Partial<Parameters<typeof planejarCanais>[0]> = {}) {
  return planejarCanais({
    pedidos: ["chatwoot", "email"],
    estado: { chatwoot: ATIVO, email: EMAIL_ATIVO },
    fornecedor: CONTATOS,
    jaEnviados: [],
    reenviar: false,
    ...over,
  });
}

describe("planejarCanais", () => {
  it("ambos os canais ativos e com contato: enviar nos dois, WhatsApp antes do e-mail", () => {
    const r = plano({ pedidos: ["email", "chatwoot"] });
    expect(r).toEqual({
      ok: true,
      plano: [
        { canal: "chatwoot", acao: "enviar" },
        { canal: "email", acao: "enviar" },
      ],
    });
  });

  it("canais duplicados no pedido viram um so", () => {
    const r = plano({ pedidos: ["email", "email", "chatwoot", "chatwoot"] });
    expect(r.ok && r.plano.map((p) => p.canal)).toEqual(["chatwoot", "email"]);
  });

  it("pedido vazio e resultado de erro", () => {
    const r = plano({ pedidos: [] });
    expect(r.ok).toBe(false);
    const sujo = plano({ pedidos: ["sms" as unknown as CanalEnvio] });
    expect(sujo.ok).toBe(false);
  });

  it.each([
    ["WhatsApp desligado", { chatwoot: DESLIGADO_WA, email: EMAIL_ATIVO }, "chatwoot", DESLIGADO_WA],
    ["e-mail desligado", { chatwoot: ATIVO, email: DESLIGADO_EMAIL }, "email", DESLIGADO_EMAIL],
  ] as const)("%s: CANAL_INDISPONIVEL com o motivo do resolvedor", (_nome, estado, canal, desligado) => {
    const r = plano({ estado: { ...estado } });
    if (!r.ok) throw new Error("plano deveria ser ok");
    const item = r.plano.find((p) => p.canal === canal);
    expect(item).toMatchObject({
      acao: "pular",
      codigo: "CANAL_INDISPONIVEL",
      motivo: (desligado as { motivo: string }).motivo,
    });
  });

  it("canal desligado vence contato ausente e ja enviado", () => {
    const r = plano({
      pedidos: ["chatwoot"],
      estado: { chatwoot: DESLIGADO_WA, email: EMAIL_ATIVO },
      fornecedor: { whatsapp: null, email: null },
      jaEnviados: ["chatwoot"],
    });
    expect(r.ok && r.plano[0]).toMatchObject({ codigo: "CANAL_INDISPONIVEL" });
  });

  it.each([null, "", "123", "abc"])("WhatsApp invalido (%p) e CONTATO_AUSENTE", (whatsapp) => {
    const r = plano({ pedidos: ["chatwoot"], fornecedor: { whatsapp, email: "a@b.co" } });
    expect(r.ok && r.plano[0]).toMatchObject({ canal: "chatwoot", acao: "pular", codigo: "CONTATO_AUSENTE" });
  });

  it.each([null, "", "sem-arroba", "a@b", "a@b.co, c@d.co", "a b@c.de", "a@b.co\nBcc: x@y.zz"])(
    "e-mail invalido (%p) e CONTATO_AUSENTE",
    (email) => {
      const r = plano({ pedidos: ["email"], fornecedor: { whatsapp: "12999990000", email } });
      expect(r.ok && r.plano[0]).toMatchObject({ canal: "email", acao: "pular", codigo: "CONTATO_AUSENTE" });
    },
  );

  it("ja enviado sem reenviar e JA_ENVIADO; com reenviar volta a enviar", () => {
    const sem = plano({ jaEnviados: ["email"] });
    expect(sem.ok && sem.plano).toEqual([
      { canal: "chatwoot", acao: "enviar" },
      expect.objectContaining({ canal: "email", acao: "pular", codigo: "JA_ENVIADO" }),
    ]);
    const com = plano({ jaEnviados: ["chatwoot", "email"], reenviar: true });
    expect(com.ok && com.plano.every((p) => p.acao === "enviar")).toBe(true);
  });

  it("os motivos nao carregam telefone nem e-mail", () => {
    const r = plano({ jaEnviados: ["chatwoot", "email"] });
    const texto = JSON.stringify(r);
    expect(texto).not.toContain("99999");
    expect(texto).not.toContain("fornecedor.test");
  });
});

describe("calcularEspera", () => {
  it("0 sem envio anterior", () => {
    expect(calcularEspera({ ultimoEnvioEm: null, agora: 1_000_000, sorteioMs: 5000 })).toBe(0);
    expect(calcularEspera({ ultimoEnvioEm: undefined, agora: 1_000_000, sorteioMs: 5000 })).toBe(0);
  });

  it("0 quando ja passou o intervalo sorteado (inclusive no limite exato)", () => {
    expect(calcularEspera({ ultimoEnvioEm: 0, agora: 6000, sorteioMs: 5000 })).toBe(0);
    expect(calcularEspera({ ultimoEnvioEm: 0, agora: 5000, sorteioMs: 5000 })).toBe(0);
  });

  it("devolve o que falta quando o intervalo ainda nao passou", () => {
    expect(calcularEspera({ ultimoEnvioEm: 0, agora: 2000, sorteioMs: 5000 })).toBe(3000);
  });

  it("nunca passa de 9000 ms, mesmo com sorteio maior", () => {
    expect(calcularEspera({ ultimoEnvioEm: 0, agora: 0, sorteioMs: 20_000 })).toBe(ESPERA_MAXIMA_MS);
  });

  it("relogio que anda para tras nao gera espera maior que o sorteio", () => {
    expect(calcularEspera({ ultimoEnvioEm: 10_000, agora: 5000, sorteioMs: 4000 })).toBe(4000);
  });
});

describe("nomes de anexo", () => {
  it("cotacao e pedido", () => {
    expect(nomeAnexoCotacao("C-0007", "F02")).toBe("C-0007-F02.xlsx");
    expect(nomeAnexoPedido("PC-0003")).toBe("PC-0003.pdf");
  });

  it("so letras, digitos e hifens sobrevivem", () => {
    expect(nomeAnexoCotacao("C-00/07", "F 02")).toBe("C-00-07-F-02.xlsx");
    expect(nomeAnexoCotacao("../../etc", "F0\r\n2")).toBe("------etc-F0--2.xlsx");
    expect(nomeAnexoPedido('PC-0003"; x=')).toBe("PC-0003---x-.pdf");
    expect(nomeAnexoPedido("PC.0003")).not.toContain("..");
  });
});

describe("emailValido e constantes", () => {
  it("aceita endereco simples e recusa lista, espaco e CRLF", () => {
    expect(emailValido("a.b+c@forn.com.br")).toBe(true);
    expect(emailValido(" a@b.co ")).toBe(true);
    expect(emailValido("a@b.co;c@d.co")).toBe(false);
    expect(emailValido("a@b.co\r\n")).toBe(true); // espacos nas pontas sao aparados
    expect(emailValido("a@b.co\r\nBcc: x@y.zz")).toBe(false);
    expect(emailValido(`${"a".repeat(200)}@b.co`)).toBe(false);
    expect(emailValido(undefined)).toBe(false);
  });

  it("o teto de WhatsApp por hora e 30", () => {
    expect(LIMITE_WHATSAPP_POR_HORA).toBe(30);
  });
});
