import {
  parseInboxesAutomacao,
  resolverCanais,
  resolverCanalChatwoot,
  resolverCanalEmail,
  resolverValidadeLinkDias,
} from "./cotacao-canais.util";

const CHATWOOT_OK = {
  CHATWOOT_BASE_URL: "https://chatwoot.exemplo.invalid",
  CHATWOOT_ACCOUNT_ID: "1",
  CHATWOOT_API_TOKEN: "token-de-teste",
};

const EMAIL_OK = {
  COTACAO_SMTP_HOST: "smtp.exemplo.invalid",
  COTACAO_SMTP_PORT: "465",
  COTACAO_SMTP_USER: "comercial@exemplo.invalid",
  COTACAO_SMTP_PASS: "senha-secreta-de-teste",
  COTACAO_SMTP_FROM: "Comercial <comercial@exemplo.invalid>",
};

describe("resolverCanalChatwoot (D-16)", () => {
  it("fica desligado e nomeia COTACAO_CHATWOOT_INBOX_ID quando nao ha variavel", () => {
    const r = resolverCanalChatwoot({});
    expect(r.ativo).toBe(false);
    if (!r.ativo) expect(r.motivo).toContain("COTACAO_CHATWOOT_INBOX_ID");
  });

  it.each(["abc", "0", "-3", "1.5", " ", "7a"])("rejeita o id invalido %p", (valor) => {
    const r = resolverCanalChatwoot({ ...CHATWOOT_OK, COTACAO_CHATWOOT_INBOX_ID: valor });
    expect(r.ativo).toBe(false);
  });

  it("ativa com id valido e as tres variaveis do Chatwoot", () => {
    expect(resolverCanalChatwoot({ ...CHATWOOT_OK, COTACAO_CHATWOOT_INBOX_ID: "7" })).toEqual({
      ativo: true,
      inboxId: 7,
    });
  });

  it.each(["CHATWOOT_BASE_URL", "CHATWOOT_ACCOUNT_ID", "CHATWOOT_API_TOKEN"])(
    "desliga e nomeia %s quando ele falta",
    (faltante) => {
      const env: Record<string, string | undefined> = { ...CHATWOOT_OK, COTACAO_CHATWOOT_INBOX_ID: "7" };
      env[faltante] = "";
      const r = resolverCanalChatwoot(env);
      expect(r.ativo).toBe(false);
      if (!r.ativo) expect(r.motivo).toContain(faltante);
    },
  );

  it("com a lista de automacao indefinida o padrao e 1 e 21, entao a caixa 21 fica desligada", () => {
    const r = resolverCanalChatwoot({ ...CHATWOOT_OK, COTACAO_CHATWOOT_INBOX_ID: "21" });
    expect(r.ativo).toBe(false);
    if (!r.ativo) expect(r.motivo).toContain("CHATWOOT_AUTOMATION_INBOX_IDS");
  });

  it("a caixa 1 tambem colide com o padrao", () => {
    expect(resolverCanalChatwoot({ ...CHATWOOT_OK, COTACAO_CHATWOOT_INBOX_ID: "1" }).ativo).toBe(false);
  });

  it("com a lista '5, 9' a caixa 9 fica desligada e a 7 ativa", () => {
    const base = { ...CHATWOOT_OK, CHATWOOT_AUTOMATION_INBOX_IDS: "5, 9" };
    expect(resolverCanalChatwoot({ ...base, COTACAO_CHATWOOT_INBOX_ID: "9" }).ativo).toBe(false);
    expect(resolverCanalChatwoot({ ...base, COTACAO_CHATWOOT_INBOX_ID: "7" }).ativo).toBe(true);
  });

  it("lista de automacao vazia nao desliga nada e nao quebra", () => {
    const r = resolverCanalChatwoot({
      ...CHATWOOT_OK,
      CHATWOOT_AUTOMATION_INBOX_IDS: "",
      COTACAO_CHATWOOT_INBOX_ID: "21",
    });
    expect(r).toEqual({ ativo: true, inboxId: 21 });
  });

  it("os motivos nunca contem valores secretos", () => {
    const r = resolverCanalChatwoot({
      CHATWOOT_API_TOKEN: "token-super-secreto",
      COTACAO_CHATWOOT_INBOX_ID: "7",
    });
    expect(JSON.stringify(r)).not.toContain("token-super-secreto");
  });
});

describe("parseInboxesAutomacao", () => {
  it("usa 1,21 por padrao e descarta valores nao numericos", () => {
    expect(parseInboxesAutomacao(undefined)).toEqual([1, 21]);
    expect(parseInboxesAutomacao("3, x, 4")).toEqual([3, 4]);
    expect(parseInboxesAutomacao("")).toEqual([]);
  });
});

describe("resolverCanalEmail (D-19)", () => {
  it("ativa quando as cinco variaveis COTACAO_SMTP_* estao preenchidas", () => {
    const r = resolverCanalEmail(EMAIL_OK);
    expect(r.ativo).toBe(true);
    if (r.ativo) {
      expect(r.porta).toBe(465);
      expect(r.host).toBe("smtp.exemplo.invalid");
    }
  });

  it("sem nada, lista os cinco nomes faltantes", () => {
    const r = resolverCanalEmail({});
    expect(r.ativo).toBe(false);
    if (!r.ativo) {
      for (const nome of [
        "COTACAO_SMTP_HOST",
        "COTACAO_SMTP_PORT",
        "COTACAO_SMTP_USER",
        "COTACAO_SMTP_PASS",
        "COTACAO_SMTP_FROM",
      ]) {
        expect(r.motivo).toContain(nome);
      }
    }
  });

  it.each(["COTACAO_SMTP_HOST", "COTACAO_SMTP_PORT", "COTACAO_SMTP_USER", "COTACAO_SMTP_PASS", "COTACAO_SMTP_FROM"])(
    "desliga e cita so %s quando apenas ele esta em branco",
    (faltante) => {
      const env: Record<string, string | undefined> = { ...EMAIL_OK };
      env[faltante] = "   ";
      const r = resolverCanalEmail(env);
      expect(r.ativo).toBe(false);
      if (!r.ativo) {
        expect(r.motivo).toContain(faltante);
        expect(r.motivo).not.toContain("exemplo.invalid");
        expect(r.motivo).not.toContain("senha-secreta-de-teste");
      }
    },
  );

  it.each(["0", "65536", "abc", "25.5", "-1"])("rejeita a porta invalida %p sem vazar valores", (porta) => {
    const r = resolverCanalEmail({ ...EMAIL_OK, COTACAO_SMTP_PORT: porta });
    expect(r.ativo).toBe(false);
    if (!r.ativo) {
      expect(r.motivo).toContain("COTACAO_SMTP_PORT");
      expect(r.motivo).not.toContain("senha-secreta-de-teste");
    }
  });

  it("aceita as portas limites 1 e 65535", () => {
    expect(resolverCanalEmail({ ...EMAIL_OK, COTACAO_SMTP_PORT: "1" }).ativo).toBe(true);
    expect(resolverCanalEmail({ ...EMAIL_OK, COTACAO_SMTP_PORT: "65535" }).ativo).toBe(true);
  });

  it("ignora as variaveis SMTP_* da cobranca", () => {
    const r = resolverCanalEmail({
      SMTP_HOST: "smtp.cobranca.invalid",
      SMTP_PORT: "465",
      SMTP_USER: "financeiro@exemplo.invalid",
      SMTP_PASS: "outra-senha",
      SMTP_FROM: "Financeiro <financeiro@exemplo.invalid>",
    });
    expect(r.ativo).toBe(false);
  });
});

describe("resolverValidadeLinkDias", () => {
  it("devolve 7 quando ausente ou invalido", () => {
    expect(resolverValidadeLinkDias({})).toBe(7);
    expect(resolverValidadeLinkDias({ COTACAO_LINK_VALIDADE_DIAS: "" })).toBe(7);
    expect(resolverValidadeLinkDias({ COTACAO_LINK_VALIDADE_DIAS: "x" })).toBe(7);
    expect(resolverValidadeLinkDias({ COTACAO_LINK_VALIDADE_DIAS: "0" })).toBe(7);
    expect(resolverValidadeLinkDias({ COTACAO_LINK_VALIDADE_DIAS: "31" })).toBe(7);
    expect(resolverValidadeLinkDias({ COTACAO_LINK_VALIDADE_DIAS: "2.5" })).toBe(7);
  });

  it("devolve o inteiro entre 1 e 30", () => {
    expect(resolverValidadeLinkDias({ COTACAO_LINK_VALIDADE_DIAS: "1" })).toBe(1);
    expect(resolverValidadeLinkDias({ COTACAO_LINK_VALIDADE_DIAS: "14" })).toBe(14);
    expect(resolverValidadeLinkDias({ COTACAO_LINK_VALIDADE_DIAS: "30" })).toBe(30);
  });
});

describe("resolverCanais", () => {
  it("agrega os dois canais e a validade", () => {
    const r = resolverCanais({ ...CHATWOOT_OK, ...EMAIL_OK, COTACAO_CHATWOOT_INBOX_ID: "7" });
    expect(r.chatwoot.ativo).toBe(true);
    expect(r.email.ativo).toBe(true);
    expect(r.validadeLinkDias).toBe(7);
  });

  it("sem nenhuma variavel ambos desligados", () => {
    const r = resolverCanais({});
    expect(r.chatwoot.ativo).toBe(false);
    expect(r.email.ativo).toBe(false);
  });
});
