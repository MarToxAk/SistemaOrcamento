import {
  contatosDaConversa,
  contatosDaProposta,
  conversaEhDoCliente,
  normalizarTelefone,
  telefonesCasam,
} from "./propostas-chatwoot-contato.util";

describe("propostas-chatwoot-contato.util (CR-01)", () => {
  it("normaliza telefones: remove +55, mascara e descarta numeros curtos", () => {
    expect(normalizarTelefone("+55 (13) 99999-0001")).toBe("13999990001");
    expect(normalizarTelefone("5513999990001")).toBe("13999990001");
    expect(normalizarTelefone("(13) 3333-4444")).toBe("1333334444");
    expect(normalizarTelefone("99999-0001")).toBeNull();
    expect(normalizarTelefone(null)).toBeNull();
  });

  it("casa 10 e 11 digitos que diferem so pelo 9o digito, e recusa numeros diferentes", () => {
    expect(telefonesCasam("13999990001", "1399990001")).toBe(true);
    expect(telefonesCasam("13999990001", "13999990002")).toBe(false);
    expect(telefonesCasam("13999990001", "11999990001")).toBe(false);
  });

  it("junta contatos da proposta (colunas, snapshot e override) sem duplicar", () => {
    const c = contatosDaProposta({
      contatoTelefone: "13999990001",
      contatoEmail: "A@B.com",
      clienteSnapshot: { telefone: "(13) 99999-0001", email: "a@b.com" },
      clienteOverride: { razaoSocial: "X" },
    });
    expect(c.telefones).toEqual(["13999990001"]);
    expect(c.emails).toEqual(["a@b.com"]);
  });

  it("conversa: le phone_number, email e identifier (WhatsApp ou e-mail)", () => {
    const a = contatosDaConversa({ meta: { sender: { phone_number: "+5513999990001", email: "X@Y.com" } } });
    expect(a).toEqual({ telefones: ["13999990001"], emails: ["x@y.com"] });
    expect(contatosDaConversa({ meta: { sender: { identifier: "5513999990001@s.whatsapp.net" } } }).telefones).toEqual(["13999990001"]);
    expect(contatosDaConversa({ meta: { sender: { identifier: "p@q.com" } } }).emails).toEqual(["p@q.com"]);
    expect(contatosDaConversa(null)).toEqual({ telefones: [], emails: [] });
  });

  it("sem nenhum contato em comum nao casa", () => {
    expect(
      conversaEhDoCliente({ telefones: ["13999990001"], emails: [] }, { telefones: ["13999990002"], emails: ["a@b.com"] }),
    ).toBe(false);
  });
});
