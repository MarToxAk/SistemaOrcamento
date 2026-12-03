/**
 * Fase 60 (plano 60-05): consistencia entre a flag NFSE_ADN_SYNC_ATIVA no codigo e no deploy.
 * O codigo desliga por padrao (somente o texto "true" liga); os dois composes entregam true por padrao
 * e o stack.env.example documenta o mesmo valor. Nenhum segredo e escrito nesses arquivos.
 */
import * as fs from "fs";
import * as path from "path";

import { DfeReceitaJob } from "./dfe-receita.job";

// seis niveis acima de apps/backend/src/modules/integrations/nfse ate a raiz do repositorio
const RAIZ = path.resolve(__dirname, "../../../../../..");
const ler = (arquivo: string) => fs.readFileSync(path.join(RAIZ, arquivo), "utf8");

const COMPOSES = ["deploy/docker-compose.vps.yml", "deploy/docker-compose.box.vps.yml"];

function contar(texto: string, regex: RegExp): number {
  return (texto.match(regex) ?? []).length;
}

describe("NFSE_ADN_SYNC_ATIVA: codigo x deploy (Fase 60, plano 60-05)", () => {
  it.each(COMPOSES)("%s tem exatamente uma linha NFSE_ADN_SYNC_ATIVA com padrao true", (arquivo) => {
    const regex = /^\s+NFSE_ADN_SYNC_ATIVA:\s+\$\{NFSE_ADN_SYNC_ATIVA:-true\}\s*$/gm;
    const texto = ler(arquivo);
    expect(contar(texto, regex)).toBe(1);
    expect(contar(texto, /NFSE_ADN_SYNC_ATIVA/g)).toBe(2); // chave + referencia ${...}
  });

  it("stack.env.example tem exatamente uma linha NFSE_ADN_SYNC_ATIVA=true, precedida de comentario", () => {
    const texto = ler("deploy/stack.env.example");
    expect(contar(texto, /^NFSE_ADN_SYNC_ATIVA=true\s*$/gm)).toBe(1);
    expect(contar(texto, /NFSE_ADN_SYNC_ATIVA/g)).toBeGreaterThanOrEqual(1);
    const linhas = texto.split("\n");
    const i = linhas.findIndex((l) => /^NFSE_ADN_SYNC_ATIVA=true\s*$/.test(l));
    expect(linhas[i - 1]).toMatch(/^#/);
    const comentario = linhas.slice(Math.max(0, i - 4), i).join("\n");
    expect(comentario).toContain("true");
    expect(comentario.toLowerCase()).toContain("idempotente");
  });

  it("nenhum arquivo de deploy ganha PEM, token ou senha nesta flag", () => {
    for (const arquivo of [...COMPOSES, "deploy/stack.env.example"]) {
      expect(ler(arquivo)).not.toContain("-----BEGIN");
    }
    expect(ler("deploy/stack.env.example")).not.toMatch(/NFSE_ADN_SYNC_ATIVA=.*(token|senha|pass)/i);
  });

  it(".env.example (desenvolvimento local) nao liga a busca diaria", () => {
    expect(ler(".env.example")).not.toMatch(/^NFSE_ADN_SYNC_ATIVA=true/m);
  });

  it("codigo: so o texto exato true liga o job; o padrao do compose e true", async () => {
    const executar = jest.fn(async () => ({ executou: false as const, motivo: "em_andamento" as const }));
    const rodar = async (valor: string | undefined) => {
      const job = Object.create(DfeReceitaJob.prototype) as DfeReceitaJob;
      (job as any).logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
      (job as any).dfe = { executar };
      (job as any).config = { get: () => valor };
      await job.executar();
    };

    for (const valor of [undefined, "TRUE", "1", " true", "false", ""]) await rodar(valor);
    expect(executar).not.toHaveBeenCalled();
    await rodar("true");
    expect(executar).toHaveBeenCalledTimes(1);

    for (const arquivo of COMPOSES) {
      expect(ler(arquivo)).toContain("${NFSE_ADN_SYNC_ATIVA:-true}");
    }
  });
});
