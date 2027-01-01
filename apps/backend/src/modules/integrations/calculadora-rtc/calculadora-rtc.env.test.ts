/**
 * Quick 270101-epu: as duas lojas declaram a configuracao da conferencia de IBS/CBS, e sempre vazia
 * (desligada). O container so enxerga o que o compose lista.
 */
import * as fs from "fs";
import * as path from "path";

// seis niveis acima de apps/backend/src/modules/integrations/calculadora-rtc ate a raiz do repositorio
const RAIZ = path.resolve(__dirname, "../../../../../..");
const ler = (arquivo: string) => fs.readFileSync(path.join(RAIZ, arquivo), "utf8");

const VARIAVEIS = ["CALCULADORA_RTC_URL", "CALCULADORA_RTC_APP_KEY"];
const COMPOSES = ["deploy/docker-compose.vps.yml", "deploy/docker-compose.box.vps.yml"];
const EXEMPLOS = [".env.example", "deploy/stack.env.example"];

const declaracoes = (texto: string, variavel: string) =>
  texto.split(/\r?\n/).filter((linha) => new RegExp(`^\\s*${variavel}\\s*[:=]`).test(linha));

describe.each(VARIAVEIS)("%s: codigo x deploy", (variavel) => {
  it.each(COMPOSES)("%s declara uma vez no backend, com padrao vazio", (arquivo) => {
    const compose = ler(arquivo);
    const backend = compose.slice(compose.indexOf("\n  backend:"), compose.indexOf("\n  frontend:"));
    expect(declaracoes(compose, variavel)).toHaveLength(1);
    expect(declaracoes(backend, variavel).map((l) => l.trim())).toEqual([`${variavel}: \${${variavel}:-}`]);
  });

  it.each(EXEMPLOS)("%s declara uma vez, vazia", (arquivo) => {
    expect(declaracoes(ler(arquivo), variavel)).toEqual([`${variavel}=`]);
  });
});
