import type { Metadata } from "next";
import { headers } from "next/headers";

import { backendFetch } from "@/lib/backend-client";
import type { CotacaoPublicaView, EstadoPaginaCotacao } from "@/lib/cotacao-publica";
import { getEmpresaConfig } from "@/lib/empresa-config";
import { ipDoCliente } from "@/lib/ip-cliente";
import CotacaoFornecedor from "./cotacao-fornecedor";

// Fase 61 (D-17): pagina publica do fornecedor, no molde de /pesquisa/[token]. O estado e resolvido NO SERVIDOR
// (backendFetch) e o fornecedor nunca acessa o backend diretamente. O token esta na URL, entao a pagina nao pode
// ser indexada nem vazar o token via Referer.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { EMPRESA_NOME } = getEmpresaConfig();
  return {
    title: EMPRESA_NOME,
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

function converterView(view: CotacaoPublicaView): EstadoPaginaCotacao {
  if (view.estado === "ABERTA" && Array.isArray(view.itens)) {
    return {
      tipo: "ABERTA",
      numero: view.numero,
      fornecedorNome: view.fornecedorNome,
      expiraEm: view.expiraEm,
      itens: view.itens,
    };
  }
  if (view.estado === "INDISPONIVEL") return { tipo: "INDISPONIVEL" };
  return { tipo: "ERRO" };
}

async function carregarEstado(token: string): Promise<EstadoPaginaCotacao> {
  const ip = ipDoCliente(await headers());
  const extraHeaders: Record<string, string> = {};
  if (ip) extraHeaders["x-client-ip"] = ip;

  try {
    const res = await backendFetch(`/cotacao/publica/${encodeURIComponent(token)}`, { headers: extraHeaders });
    // Excecao, status 5xx ou corpo irreconhecivel viram o estado de erro generico; nunca lanca.
    if (res.status >= 500) return { tipo: "ERRO" };
    const data = (await res.json().catch(() => null)) as CotacaoPublicaView | null;
    if (!data || typeof data !== "object" || !("estado" in data)) return { tipo: "ERRO" };
    return converterView(data);
  } catch {
    return { tipo: "ERRO" };
  }
}

export default async function CotacaoPublicaPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const estadoInicial = await carregarEstado(token);
  const config = getEmpresaConfig();

  const empresa = {
    nome: config.EMPRESA_NOME,
    logoUrl: config.EMPRESA_LOGO_URL,
    whatsapp: config.EMPRESA_WHATSAPP,
    telefones: config.EMPRESA_TELEFONES,
    cor: config.EMPRESA_COR_PRIMARIA,
  };

  return <CotacaoFornecedor token={token} estadoInicial={estadoInicial} empresa={empresa} />;
}
