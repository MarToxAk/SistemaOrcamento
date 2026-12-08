// Contrato rota -> shell da Fase 58 (D-01..D-04, D-06): rotas internas em AdminShell, publicas em
// PublicShell, redirects intocados. Le apenas apps/frontend/src; nunca abre rede nem roda o next.
// Requer Node >= 22.18 (mesmo guard dos demais scripts).
//
// Uso:
//   node apps/frontend/scripts/checar-shell-rotas.mjs
//   node apps/frontend/scripts/checar-shell-rotas.mjs --rota=/status
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [maior, menor] = process.versions.node.split(".").map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) {
  console.log("SKIP: requer Node >= 22.18 (type stripping)");
  process.exit(0);
}

const RAIZ_APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/app");

// tipo: "interna" (AdminShell + activeHref literal), "padrao" (AdminShell sem literal),
//       "publica" (PublicShell, sem AdminShell), "redirect" (so redirect)
const ROTAS = [
  { rota: "/", tipo: "interna", arquivos: ["page.tsx"], activeHref: "/orcamento" },
  { rota: "/orcamento", tipo: "interna", arquivos: ["orcamento/page.tsx"], activeHref: "/orcamento" },
  { rota: "/orcamento/novo", tipo: "interna", arquivos: ["orcamento/novo/page.tsx"], activeHref: "/orcamento" },
  { rota: "/orcamento/[id]", tipo: "interna", arquivos: ["orcamento/[id]/page.tsx"], activeHref: "/orcamento" },
  { rota: "/status", tipo: "interna", arquivos: ["status/page.tsx"], activeHref: "/status" },
  {
    rota: "/configuracoes/templates",
    tipo: "interna",
    arquivos: ["configuracoes/templates/templates-manager.tsx"],
    activeHref: "/configuracoes/templates",
  },

  { rota: "/orcamento/[id]/approve", tipo: "publica", arquivos: ["orcamento/[id]/approve/page.tsx"] },
  { rota: "/orcamento/[id]/status", tipo: "publica", arquivos: ["orcamento/[id]/status/page.tsx"] },
  {
    rota: "/pesquisa/[token]",
    tipo: "publica",
    arquivos: ["pesquisa/[token]/page.tsx", "pesquisa/[token]/pesquisa-cliente.tsx"],
  },
  { rota: "/cotacao/[token]", tipo: "publica", arquivos: ["cotacao/[token]/page.tsx", "cotacao/[token]/cotacao-fornecedor.tsx"] },

  { rota: "/configuracoes", tipo: "redirect", arquivos: ["configuracoes/page.tsx"], destino: "/configuracoes/templates" },
  { rota: "/orcamento/andamento", tipo: "redirect", arquivos: ["orcamento/andamento/page.tsx"], destino: "/status" },

  { rota: "/propostas", tipo: "padrao", arquivos: ["propostas/page.tsx"] },
  { rota: "/propostas/[id]", tipo: "padrao", arquivos: ["propostas/[id]/page.tsx"] },
  { rota: "/contas-receber", tipo: "padrao", arquivos: ["contas-receber/page.tsx"] },
  { rota: "/contas-receber/boletos", tipo: "padrao", arquivos: ["contas-receber/boletos/page.tsx"] },
  { rota: "/contas-receber/notas", tipo: "padrao", arquivos: ["contas-receber/notas/page.tsx"] },
  { rota: "/contas-receber/[idcliente]", tipo: "padrao", arquivos: ["contas-receber/[idcliente]/page.tsx"] },
  { rota: "/configuracoes/cobranca", tipo: "padrao", arquivos: ["configuracoes/cobranca/page.tsx"] },
  { rota: "/configuracoes/pesquisa", tipo: "padrao", arquivos: ["configuracoes/pesquisa/page.tsx"] },
  { rota: "/configuracoes/propostas", tipo: "padrao", arquivos: ["configuracoes/propostas/page.tsx"] },
  { rota: "/cupons", tipo: "padrao", arquivos: ["cupons/page.tsx"] },
  { rota: "/notas-entrada", tipo: "padrao", arquivos: ["notas-entrada/page.tsx"] },
  { rota: "/cotacoes", tipo: "padrao", arquivos: ["cotacoes/page.tsx"] },
  // Detalhe da cotacao (Fase 61): o layout compartilhado traz AdminShell; cada etapa tem a propria pagina.
  // As quatro ultimas ficam vermelhas ate os planos 61-14, 61-15 e 61-21 criarem as paginas.
  { rota: "/cotacoes/[id]", tipo: "padrao", arquivos: ["cotacoes/[id]/layout.tsx", "cotacoes/[id]/page.tsx"] },
  {
    rota: "/cotacoes/[id]/respostas",
    tipo: "padrao",
    arquivos: ["cotacoes/[id]/layout.tsx", "cotacoes/[id]/respostas/page.tsx"],
  },
  {
    rota: "/cotacoes/[id]/concorrentes",
    tipo: "padrao",
    arquivos: ["cotacoes/[id]/layout.tsx", "cotacoes/[id]/concorrentes/page.tsx"],
  },
  {
    rota: "/cotacoes/[id]/comparacao",
    tipo: "padrao",
    arquivos: ["cotacoes/[id]/layout.tsx", "cotacoes/[id]/comparacao/page.tsx"],
  },
  { rota: "/cotacoes/[id]/envio", tipo: "padrao", arquivos: ["cotacoes/[id]/layout.tsx", "cotacoes/[id]/envio/page.tsx"] },
];

const RE_IMPORT_ADMIN = /from\s+["'][^"']*admin-shell(\/admin-shell)?["']/;
const RE_IMPORT_PUBLICO = /from\s+["'][^"']*public-shell\/public-shell["']/;
const RE_IMPORT_RECURSOS = /import\s+(\{[^}]*\bRecursosBootstrap\b[^}]*\}|RecursosBootstrap)[^;]*from\s+["'][^"']*recursos-bootstrap["']/;

function lerArquivos(arquivos) {
  const faltando = [];
  const textos = [];
  for (const a of arquivos) {
    const abs = path.join(RAIZ_APP, a);
    if (!fs.existsSync(abs)) faltando.push(a);
    else textos.push(fs.readFileSync(abs, "utf8"));
  }
  return { faltando, texto: textos.join("\n") };
}

/** Lista de motivos de falha de uma rota (vazia = ok). */
function avaliar(r) {
  const { faltando, texto } = lerArquivos(r.arquivos);
  if (faltando.length) return [`arquivo inexistente: ${faltando.join(", ")}`];
  const motivos = [];

  if (r.tipo === "interna" || r.tipo === "padrao") {
    if (!RE_IMPORT_ADMIN.test(texto)) motivos.push("nao importa AdminShell (admin-shell)");
    if (!/<AdminShell[\s>]/.test(texto)) motivos.push("nao renderiza <AdminShell");
    if (r.tipo === "interna") {
      if (!texto.includes(`activeHref="${r.activeHref}"`)) motivos.push(`sem activeHref="${r.activeHref}"`);
      if (!RE_IMPORT_RECURSOS.test(texto)) motivos.push("nao importa RecursosBootstrap");
      if (!/<RecursosBootstrap[\s/>]/.test(texto)) motivos.push("nao renderiza <RecursosBootstrap");
      if (/from\s+["']next\/script["']/.test(texto)) motivos.push('importa "next/script"');
    }
  } else if (r.tipo === "publica") {
    if (!RE_IMPORT_PUBLICO.test(texto)) motivos.push("nao importa PublicShell (public-shell/public-shell)");
    if (!/<PublicShell[\s>]/.test(texto)) motivos.push("nao renderiza <PublicShell");
    if (/AdminShell|PA_NAV_ITEMS|admin-shell/.test(texto)) motivos.push("menciona AdminShell/PA_NAV_ITEMS/admin-shell");
  } else if (r.tipo === "redirect") {
    if (!texto.includes("redirect(")) motivos.push("sem redirect(");
    if (!texto.includes(`"${r.destino}"`)) motivos.push(`destino "${r.destino}" ausente`);
    if (/<AdminShell|<PublicShell|return\s*\(/.test(texto)) motivos.push("deixou de ser redirect-only");
  }
  return motivos;
}

function principal() {
  const args = process.argv.slice(2);
  const filtro = args.find((a) => a.startsWith("--rota="))?.slice("--rota=".length);
  let alvos = ROTAS;
  if (filtro !== undefined) {
    alvos = ROTAS.filter((r) => r.rota === filtro);
    if (alvos.length === 0) {
      console.error(`Rota desconhecida: ${filtro}`);
      console.error(`Uso: checar-shell-rotas.mjs [--rota=<rota>]; rotas: ${ROTAS.map((r) => r.rota).join(" ")}`);
      return 2;
    }
  }
  let falhas = 0;
  for (const r of alvos) {
    const motivos = avaliar(r);
    if (motivos.length) {
      console.log(`FALHA ${r.rota}: ${motivos.join("; ")}`);
      falhas++;
    } else {
      console.log(`OK ${r.rota}`);
    }
  }
  return falhas > 0 ? 1 : 0;
}

process.exit(principal());
