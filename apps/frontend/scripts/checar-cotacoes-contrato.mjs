// Contrato entre o backend e o proxy de cotacoes (Fase 61, plano 61-16; T-61-85).
// Le os controllers admin de cotacoes do backend (so texto, sem subir servidor) e confere que TODA rota declarada
// (Get, Post, Patch, Delete) e liberada por `rotaCotacaoPermitida` do proxy do frontend. Um erro de digitacao no
// caminho de um controller passa a falhar aqui em vez de virar 404 silencioso na tela.
// Requer Node >= 22.18 (type stripping de .ts). Uso: node apps/frontend/scripts/checar-cotacoes-contrato.mjs
import { readdirSync, readFileSync } from "node:fs";

const [maior, menor] = process.versions.node.split(".").map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) {
  console.log("SKIP: requer Node >= 22.18 (type stripping)");
  process.exit(0);
}

const { rotaCotacaoPermitida } = await import(new URL("../src/lib/cotacoes-rotas.ts", import.meta.url).href);

const PASTA_CONTROLLERS = new URL("../../backend/src/modules/cotacoes/", import.meta.url);
const CONTROLLER_PUBLICO = "cotacao-link.public.controller.ts";
const UUID_EXEMPLO = "0b7e2a52-3c1d-4f6a-9d0e-5a1b2c3d4e5f";
const METODOS = { Get: "GET", Post: "POST", Patch: "PATCH", Delete: "DELETE" };

/** Remove comentarios de bloco e de linha o bastante para nao ler decorador comentado. */
function semComentarios(texto) {
  return texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

/** Rotas `{ metodo, caminho }` de um controller sob o prefixo `cotacoes`; vazio se o prefixo for outro. */
export function extrairRotas(texto) {
  const limpo = semComentarios(texto);
  if (!/@Controller\(\s*["']cotacoes["']\s*\)/.test(limpo)) return [];
  const rotas = [];
  for (const m of limpo.matchAll(/^\s*@(Get|Post|Patch|Delete)\(\s*(?:["'`]([^"'`]*)["'`])?\s*\)/gm)) {
    rotas.push({ metodo: METODOS[m[1]], caminho: m[2] ?? "" });
  }
  return rotas;
}

/** Segmentos sob `/cotacoes` com cada `:param` trocado por um uuid minusculo de exemplo. */
export function segmentosDe(caminho) {
  return caminho
    .split("/")
    .filter((s) => s !== "")
    .map((s) => (s.startsWith(":") ? UUID_EXEMPLO : s));
}

/** Rotas que o proxy NAO libera, dado um conjunto de rotas. */
export function inalcancaveis(rotas) {
  return rotas.filter((r) => !rotaCotacaoPermitida(r.metodo, segmentosDe(r.caminho)));
}

// Autoteste: o leitor entende os quatro metodos, ignora comentario e outro prefixo, e acusa rota inventada.
const amostra = `
@Controller("cotacoes")
export class X {
  @Get() a() {}
  @Post(":id/abrir") b() {}
  // @Delete(":id/fantasma")
  @Patch(":id/itens/:itemId/produto") c() {}
  @Delete(":id/fornecedores/:fornecedorId") d() {}
  @Get(":id/rota-que-nao-existe-no-proxy") e() {}
}`;
const lidas = extrairRotas(amostra);
if (lidas.length !== 5) {
  console.log(`FALHA autoteste: esperava 5 rotas na amostra, leu ${lidas.length}`);
  process.exit(1);
}
const faltando = inalcancaveis(lidas);
if (faltando.length !== 1 || faltando[0].caminho !== ":id/rota-que-nao-existe-no-proxy") {
  console.log("FALHA autoteste: a rota inventada nao foi acusada como inalcancavel");
  process.exit(1);
}
if (extrairRotas('@Controller("cotacao/publica")\nexport class P { @Get(":t") a() {} }').length !== 0) {
  console.log("FALHA autoteste: um controller de outro prefixo nao deveria ser lido");
  process.exit(1);
}
console.log("OK autoteste do leitor de rotas (rota inventada acusada, prefixo publico ignorado)");

const arquivos = readdirSync(PASTA_CONTROLLERS)
  .filter((n) => n.endsWith(".controller.ts") && n !== CONTROLLER_PUBLICO)
  .sort();

let total = 0;
const falhas = [];
for (const nome of arquivos) {
  const rotas = extrairRotas(readFileSync(new URL(nome, PASTA_CONTROLLERS), "utf8"));
  for (const r of rotas) {
    total += 1;
    const alvo = `${r.metodo} /cotacoes${r.caminho ? `/${r.caminho}` : ""}`;
    if (rotaCotacaoPermitida(r.metodo, segmentosDe(r.caminho))) console.log(`OK ${alvo}  (${nome})`);
    else falhas.push(`${alvo}  (${nome})`);
  }
}

if (total === 0) {
  console.log("FALHA nenhum controller de cotacoes foi lido");
  process.exit(1);
}
if (falhas.length > 0) {
  for (const f of falhas) console.log(`FALHA rota do backend fora da lista do proxy: ${f}`);
  console.log(`${falhas.length} de ${total} rota(s) inalcancavel(is) pelo navegador`);
  process.exit(1);
}
console.log(`OK ${total} rotas de ${arquivos.length} controllers, todas liberadas pelo proxy`);
