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

describe("NFE_DISTRIBUICAO_*: codigo x deploy (Fase 60, plano 60-09)", () => {
  const PADROES: Array<[string, string]> = [
    ["NFE_DISTRIBUICAO_ATIVA", "false"],
    ["NFE_DISTRIBUICAO_AMBIENTE", "homologacao"],
    ["NFE_DISTRIBUICAO_CA_PEM", ""],
    ["NFE_DISTRIBUICAO_SOAP_VERSAO", "1.2"],
  ];
  const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  for (const arquivo of COMPOSES) {
    it.each(PADROES)(`${arquivo}: %s com padrao %p em exatamente uma linha`, (nome, padrao) => {
      const regex = new RegExp(`^\\s+${nome}:\\s+\\$\\{${nome}:-${escapar(padrao)}\\}\\s*$`, "gm");
      const texto = ler(arquivo);
      expect(contar(texto, regex)).toBe(1);
      expect(contar(texto, new RegExp(nome, "g"))).toBe(2); // chave + referencia ${...}
    });
  }

  it("stack.env.example tem exatamente uma linha por variavel com o padrao seguro", () => {
    const texto = ler("deploy/stack.env.example");
    for (const [nome, padrao] of PADROES) {
      expect(contar(texto, new RegExp(`^${nome}=${escapar(padrao)}\\s*$`, "gm"))).toBe(1);
      expect(contar(texto, new RegExp(`^${nome}=`, "gm"))).toBe(1);
    }
  });

  it("stack.env.example documenta o outro consumidor do NSU, a janela de 90 dias e o gate de homologacao", () => {
    const linhas = ler("deploy/stack.env.example").split("\n");
    const bloco = (nome: string) => {
      const i = linhas.findIndex((l) => l.startsWith(`${nome}=`));
      expect(linhas[i - 1]).toMatch(/^#/);
      let ini = i;
      while (ini > 0 && linhas[ini - 1].startsWith("#")) ini--;
      return linhas.slice(ini, i).join("\n").toLowerCase();
    };
    const ativa = bloco("NFE_DISTRIBUICAO_ATIVA");
    expect(ativa).toContain("nsu");
    expect(ativa).toContain("90 dias");
    const ambiente = bloco("NFE_DISTRIBUICAO_AMBIENTE");
    expect(ambiente).toContain("homologacao");
    expect(ambiente).toContain("producao");
    expect(ambiente).toContain("ciencia da operacao");
    expect(ambiente).toContain("60-10");
  });

  it("nenhum PEM ou segredo nos arquivos de deploy e o .env.example local nao liga a consulta", () => {
    for (const arquivo of [...COMPOSES, "deploy/stack.env.example"]) {
      expect(ler(arquivo)).not.toContain("-----BEGIN");
    }
    expect(ler(".env.example")).not.toMatch(/^NFE_DISTRIBUICAO_ATIVA=true/m);
    expect(ler(".env.example")).not.toMatch(/^NFE_DISTRIBUICAO_AMBIENTE=producao/m);
  });
});
