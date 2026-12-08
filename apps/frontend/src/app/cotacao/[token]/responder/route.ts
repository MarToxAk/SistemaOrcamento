import { NextRequest, NextResponse } from "next/server";

import { backendFetch } from "@/lib/backend-client";
import { ipDoCliente } from "@/lib/ip-cliente";

// Fase 61 (D-17): proxy PUBLICO de envio de precos, FORA do prefixo de API. O nginx de deploy roteia tudo sob /api/
// direto ao backend, entao este proxy vive ao lado da pagina (mesmo padrao de /pesquisa/[token]/responder). Sem guarda
// de sessao de admin (rota publica). Repassa ao backend SOMENTE codigo, preco, prazoDias e observacao de cada item
// (lista explicita, nunca o corpo inteiro): nenhum campo do cliente escolhe fornecedor, cotacao ou id.
const SEM_CACHE = { "Cache-Control": "no-store" };
const MAX_ITENS = 200;

type ItemEntrada = { codigo?: unknown; preco?: unknown; prazoDias?: unknown; observacao?: unknown };

function resposta(corpo: unknown, status: number) {
  return NextResponse.json(corpo, { status, headers: SEM_CACHE });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  let corpo: unknown;
  try {
    corpo = await request.json();
  } catch {
    return resposta({ erro: "Corpo invalido." }, 400);
  }

  const itens = (corpo as { itens?: unknown } | null)?.itens;
  if (!Array.isArray(itens) || itens.length < 1 || itens.length > MAX_ITENS) {
    return resposta({ erro: "Envie de 1 a 200 itens." }, 400);
  }

  const itensLimpos: Array<{ codigo: string; preco: string; prazoDias?: string; observacao?: string }> = [];
  for (const bruto of itens) {
    if (bruto === null || typeof bruto !== "object" || Array.isArray(bruto)) {
      return resposta({ erro: "Item invalido." }, 400);
    }
    const { codigo, preco, prazoDias, observacao } = bruto as ItemEntrada;
    if (typeof codigo !== "string" || typeof preco !== "string") return resposta({ erro: "Item invalido." }, 400);
    if (prazoDias !== undefined && typeof prazoDias !== "string") return resposta({ erro: "Item invalido." }, 400);
    if (observacao !== undefined && typeof observacao !== "string") return resposta({ erro: "Item invalido." }, 400);

    const limpo: { codigo: string; preco: string; prazoDias?: string; observacao?: string } = { codigo, preco };
    if (typeof prazoDias === "string") limpo.prazoDias = prazoDias;
    if (typeof observacao === "string") limpo.observacao = observacao;
    itensLimpos.push(limpo);
  }

  const ip = ipDoCliente(request.headers);

  try {
    const res = await backendFetch(`/cotacao/publica/${encodeURIComponent(token)}/respostas`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(ip ? { "x-client-ip": ip } : {}) },
      body: JSON.stringify({ itens: itensLimpos }),
    });
    const data = await res.json().catch(() => ({ erro: "resposta-invalida" }));
    return resposta(data, res.status);
  } catch {
    return resposta({ estado: "INDISPONIVEL" }, 502);
  }
}
