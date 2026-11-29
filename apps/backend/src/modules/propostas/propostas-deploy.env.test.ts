/**
 * Fase 55 (plano 55-16): contrato de deploy do kill-switch PROPOSTA_ESCRITA_ATIVA (D-30, D-07).
 * - O compose lista as variaveis explicitamente: sem o repasse o container de producao nunca a ve.
 * - A flag nasce DESLIGADA em todos os arquivos versionados; ligar e decisao humana (plano 55-12).
 * - Exatamente uma linha por arquivo: ausente ou duplicada e regressao de configuracao.
 */
import * as fs from "fs";
import * as path from "path";

// cinco niveis acima de apps/backend/src/modules/propostas ate a raiz do repositorio
const RAIZ = path.resolve(__dirname, "../../../../..");
const ler = (arquivo: string) => fs.readFileSync(path.join(RAIZ, arquivo), "utf8");

const COMPOSES = ["deploy/docker-compose.vps.yml", "deploy/docker-compose.box.vps.yml"];
const EXEMPLOS = [".env.example", "deploy/stack.env.example"];
const TODOS = [...COMPOSES, ...EXEMPLOS];

function contar(texto: string, regex: RegExp): number {
  return (texto.match(regex) ?? []).length;
}

describe("Propostas: contrato de deploy da flag PROPOSTA_ESCRITA_ATIVA (Fase 55, plano 55-16)", () => {
  it.each(COMPOSES)("%s repassa PROPOSTA_ESCRITA_ATIVA exatamente uma vez com padrao false", (arquivo) => {
    const texto = ler(arquivo);
    const repasse = /^[ \t]+PROPOSTA_ESCRITA_ATIVA:[ \t]+\$\{PROPOSTA_ESCRITA_ATIVA:-false\}[ \t]*$/gm;
    expect(contar(texto, repasse)).toBe(1);
    // nenhuma outra linha de atribuicao da variavel (chave de ambiente) alem do repasse
    expect(contar(texto, /^[ \t]+PROPOSTA_ESCRITA_ATIVA[ \t]*:/gm)).toBe(1);
  });

  it.each(EXEMPLOS)("%s traz exatamente uma linha PROPOSTA_ESCRITA_ATIVA=false", (arquivo) => {
    const texto = ler(arquivo);
    expect(contar(texto, /^PROPOSTA_ESCRITA_ATIVA=false[ \t]*$/gm)).toBe(1);
    expect(contar(texto, /^[ \t]*PROPOSTA_ESCRITA_ATIVA[ \t]*=/gm)).toBe(1);
  });

  it.each(TODOS)("%s nao liga a flag em nenhuma atribuicao", (arquivo) => {
    const texto = ler(arquivo);
    // atribuicao com valor true (em env ou como padrao do compose); comentarios nao contam
    expect(contar(texto, /^[ \t]*PROPOSTA_ESCRITA_ATIVA[ \t]*=[ \t]*["']?true/gim)).toBe(0);
    expect(contar(texto, /^[ \t]*PROPOSTA_ESCRITA_ATIVA[ \t]*:[ \t]*["']?true/gim)).toBe(0);
    expect(contar(texto, /PROPOSTA_ESCRITA_ATIVA:-true/g)).toBe(0);
  });

  it.each(EXEMPLOS)("%s documenta que a flag e independente de ATHOS_ORCAMENTO_ESCRITA", (arquivo) => {
    const texto = ler(arquivo);
    expect(texto).toMatch(/INDEPENDENTE de ATHOS_ORCAMENTO_ESCRITA/);
    expect(texto).toMatch(/55-ROTEIRO-ATIVACAO\.md/);
  });
});

/**
 * Fase 57 (plano 57-05): contrato de deploy das variaveis da assinatura digital ICP-Brasil do PDF.
 * - D-02: PROPOSTA_ASSINATURA_ATIVA nasce DESLIGADA em todo arquivo versionado.
 * - D-12: PROPOSTA_ASSINATURA_PERFIL padrao "padrao".
 * - D-13: PROPOSTA_ASSINATURA_CADEIA_PEM vazia; nunca certificado nem chave nos arquivos versionados.
 * - D-01: o certificado e o das NFSE_NACIONAL_* (nenhum segredo novo).
 */
describe("Propostas: contrato de deploy da assinatura digital (Fase 57, plano 57-05)", () => {
  // casos 1 e 2 (D-02)
  it.each(COMPOSES)("%s repassa PROPOSTA_ASSINATURA_ATIVA exatamente uma vez com padrao false", (arquivo) => {
    const texto = ler(arquivo);
    const repasse = /^[ \t]+PROPOSTA_ASSINATURA_ATIVA:[ \t]+\$\{PROPOSTA_ASSINATURA_ATIVA:-false\}[ \t]*$/gm;
    expect(contar(texto, repasse)).toBe(1);
    expect(contar(texto, /^[ \t]+PROPOSTA_ASSINATURA_ATIVA[ \t]*:/gm)).toBe(1);
  });

  it.each(EXEMPLOS)("%s traz exatamente uma linha PROPOSTA_ASSINATURA_ATIVA=false", (arquivo) => {
    const texto = ler(arquivo);
    expect(contar(texto, /^PROPOSTA_ASSINATURA_ATIVA=false[ \t]*$/gm)).toBe(1);
    expect(contar(texto, /^[ \t]*PROPOSTA_ASSINATURA_ATIVA[ \t]*=/gm)).toBe(1);
  });

  // caso 3 (D-02)
  it.each(TODOS)("%s nao liga PROPOSTA_ASSINATURA_ATIVA em nenhuma atribuicao", (arquivo) => {
    const texto = ler(arquivo);
    expect(contar(texto, /^[ \t]*PROPOSTA_ASSINATURA_ATIVA[ \t]*=[ \t]*["']?true/gim)).toBe(0);
    expect(contar(texto, /^[ \t]*PROPOSTA_ASSINATURA_ATIVA[ \t]*:[ \t]*["']?true/gim)).toBe(0);
    expect(contar(texto, /PROPOSTA_ASSINATURA_ATIVA:-true/g)).toBe(0);
  });

  // caso 4 (D-12)
  it.each(COMPOSES)("%s repassa PROPOSTA_ASSINATURA_PERFIL exatamente uma vez com padrao padrao", (arquivo) => {
    const texto = ler(arquivo);
    const repasse = /^[ \t]+PROPOSTA_ASSINATURA_PERFIL:[ \t]+\$\{PROPOSTA_ASSINATURA_PERFIL:-padrao\}[ \t]*$/gm;
    expect(contar(texto, repasse)).toBe(1);
    expect(contar(texto, /^[ \t]+PROPOSTA_ASSINATURA_PERFIL[ \t]*:/gm)).toBe(1);
  });

  it.each(EXEMPLOS)("%s traz exatamente uma linha PROPOSTA_ASSINATURA_PERFIL=padrao e lista os perfis", (arquivo) => {
    const texto = ler(arquivo);
    expect(contar(texto, /^PROPOSTA_ASSINATURA_PERFIL=padrao[ \t]*$/gm)).toBe(1);
    expect(contar(texto, /^[ \t]*PROPOSTA_ASSINATURA_PERFIL[ \t]*=/gm)).toBe(1);
    expect(texto).toMatch(/padrao \(default\), sem-politica ou pbad/);
  });

  // caso 5 (D-13)
  it.each(COMPOSES)("%s repassa PROPOSTA_ASSINATURA_CADEIA_PEM exatamente uma vez com padrao vazio", (arquivo) => {
    const texto = ler(arquivo);
    const repasse = /^[ \t]+PROPOSTA_ASSINATURA_CADEIA_PEM:[ \t]+\$\{PROPOSTA_ASSINATURA_CADEIA_PEM:-\}[ \t]*$/gm;
    expect(contar(texto, repasse)).toBe(1);
    expect(contar(texto, /^[ \t]+PROPOSTA_ASSINATURA_CADEIA_PEM[ \t]*:/gm)).toBe(1);
  });

  it.each(EXEMPLOS)("%s traz exatamente uma atribuicao PROPOSTA_ASSINATURA_CADEIA_PEM e ela e vazia", (arquivo) => {
    const texto = ler(arquivo);
    expect(contar(texto, /^PROPOSTA_ASSINATURA_CADEIA_PEM=[ \t]*$/gm)).toBe(1);
    expect(contar(texto, /^[ \t]*PROPOSTA_ASSINATURA_CADEIA_PEM[ \t]*=/gm)).toBe(1);
    expect(texto).toMatch(/SOMENTE os certificados PUBLICOS/);
  });

  // caso 6 (D-01)
  it.each(EXEMPLOS)("%s documenta o certificado das NFSE_NACIONAL_* e o roteiro 57-ROTEIRO-ATIVACAO.md", (arquivo) => {
    const texto = ler(arquivo);
    expect(texto).toMatch(/NFSE_NACIONAL_CERT_PEM/);
    expect(texto).toMatch(/NAO existe segredo novo/);
    expect(texto).toMatch(/57-ROTEIRO-ATIVACAO\.md/);
  });

  // caso 7: nenhum marcador de chave privada PEM (montado por concatenacao, sem literal contiguo)
  it.each(TODOS)("%s nao contem marcador de chave privada PEM", (arquivo) => {
    const texto = ler(arquivo);
    const marcador = "-----BEGIN " + "PRIVATE" + " KEY-----";
    const marcadorRsa = "-----BEGIN RSA " + "PRIVATE" + " KEY-----";
    const marcadorEc = "-----BEGIN EC " + "PRIVATE" + " KEY-----";
    expect(texto).not.toContain(marcador);
    expect(texto).not.toContain(marcadorRsa);
    expect(texto).not.toContain(marcadorEc);
  });
});
