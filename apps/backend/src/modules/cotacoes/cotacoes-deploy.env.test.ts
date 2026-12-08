/**
 * Fase 61 (plano 61-03): contrato de deploy das variaveis de envio da cotacao (D-01, D-16, D-19).
 * - Compose repassa cada variavel exatamente uma vez; sem valor, o envio fica desligado.
 * - Exemplos de ambiente: uma linha por nome, vazia (exceto a validade do link = 7), sem segredo.
 */
import * as fs from "fs";
import * as path from "path";

// cinco niveis acima de apps/backend/src/modules/cotacoes ate a raiz do repositorio
const RAIZ = path.resolve(__dirname, "../../../../..");
const ler = (arquivo: string) => fs.readFileSync(path.join(RAIZ, arquivo), "utf8");

const COMPOSES = ["deploy/docker-compose.vps.yml", "deploy/docker-compose.box.vps.yml"];
const EXEMPLOS = [".env.example", "deploy/stack.env.example"];

const VARIAVEIS_VAZIAS = [
  "COTACAO_CHATWOOT_INBOX_ID",
  "COTACAO_SMTP_HOST",
  "COTACAO_SMTP_PORT",
  "COTACAO_SMTP_USER",
  "COTACAO_SMTP_PASS",
  "COTACAO_SMTP_FROM",
];

function contar(texto: string, regex: RegExp): number {
  return (texto.match(regex) ?? []).length;
}

describe("Cotacoes: contrato de deploy das variaveis de envio (Fase 61, plano 61-03)", () => {
  describe.each(COMPOSES)("%s", (arquivo) => {
    it.each(VARIAVEIS_VAZIAS)("repassa %s exatamente uma vez com padrao vazio", (nome) => {
      const texto = ler(arquivo);
      const repasse = new RegExp(`^[ \\t]+${nome}:[ \\t]+\\$\\{${nome}:-\\}[ \\t]*$`, "gm");
      expect(contar(texto, repasse)).toBe(1);
      expect(contar(texto, new RegExp(`^[ \\t]+${nome}[ \\t]*:`, "gm"))).toBe(1);
    });

    it("repassa COTACAO_LINK_VALIDADE_DIAS exatamente uma vez com padrao 7", () => {
      const texto = ler(arquivo);
      const repasse = /^[ \t]+COTACAO_LINK_VALIDADE_DIAS:[ \t]+\$\{COTACAO_LINK_VALIDADE_DIAS:-7\}[ \t]*$/gm;
      expect(contar(texto, repasse)).toBe(1);
      expect(contar(texto, /^[ \t]+COTACAO_LINK_VALIDADE_DIAS[ \t]*:/gm)).toBe(1);
    });

    it("so declara sete variaveis COTACAO_ (nenhuma com valor fixo)", () => {
      const texto = ler(arquivo);
      expect(contar(texto, /^[ \t]+COTACAO_[A-Z_]+:/gm)).toBe(7);
      expect(contar(texto, /^[ \t]+COTACAO_[A-Z_]+:[ \t]+(?!\$\{)\S/gm)).toBe(0);
    });
  });

  describe.each(EXEMPLOS)("%s", (arquivo) => {
    it.each(VARIAVEIS_VAZIAS)("traz exatamente uma linha %s= vazia", (nome) => {
      const texto = ler(arquivo);
      expect(contar(texto, new RegExp(`^${nome}=[ \\t]*$`, "gm"))).toBe(1);
      expect(contar(texto, new RegExp(`^[ \\t]*${nome}[ \\t]*=`, "gm"))).toBe(1);
    });

    it("traz exatamente uma linha COTACAO_LINK_VALIDADE_DIAS=7", () => {
      const texto = ler(arquivo);
      expect(contar(texto, /^COTACAO_LINK_VALIDADE_DIAS=7[ \t]*$/gm)).toBe(1);
      expect(contar(texto, /^[ \t]*COTACAO_LINK_VALIDADE_DIAS[ \t]*=/gm)).toBe(1);
    });

    it("documenta que vazio mantem o envio desligado e que a caixa fica fora da automacao", () => {
      const texto = ler(arquivo);
      expect(texto).toMatch(/Vazio = canal desligado/);
      expect(texto).toMatch(/CHATWOOT_AUTOMATION_INBOX_IDS/);
      expect(texto).toMatch(/comercial@/);
    });
  });
});
