import { type NextRequest, NextResponse } from "next/server";

import { backendFetch } from "@/lib/backend-client";
import { requireAdminSession } from "@/lib/admin-session";

// Lista de notas de entrada (Fase 60), somente leitura. Lista branca fechada: tipo (nfse|nfe),
// de/ate (AAAA-MM-DD), busca (2 a 60 caracteres), incluirCanceladas (so "true") e limite (1 a 500).
export async function GET(req: NextRequest) {
  if (!requireAdminSession(req)) {
    return NextResponse.json({ error: "Sessão de administrador necessária." }, { status: 401 });
  }

  const origem = req.nextUrl.searchParams;
  const destino = new URLSearchParams();

  const tipo = origem.get("tipo");
  if (tipo === "nfse" || tipo === "nfe") destino.set("tipo", tipo);
  for (const chave of ["de", "ate"] as const) {
    const valor = origem.get(chave);
    if (valor && /^\d{4}-\d{2}-\d{2}$/.test(valor)) destino.set(chave, valor);
  }
  const busca = (origem.get("busca") ?? "").trim();
  if (busca.length >= 2 && busca.length <= 60) destino.set("busca", busca);
  if (origem.get("incluirCanceladas") === "true") destino.set("incluirCanceladas", "true");
  const limite = origem.get("limite");
  if (limite && /^\d{1,3}$/.test(limite) && Number(limite) >= 1 && Number(limite) <= 500) {
    destino.set("limite", String(Number(limite)));
  }

  const query = destino.toString();
  try {
    const res = await backendFetch(`/cobranca/notas-entrada${query ? `?${query}` : ""}`, { method: "GET" });
    const data = await res.json().catch(() => ({ error: "Resposta inválida do backend." }));
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: "Falha ao conectar no backend." }, { status: 502 });
  }
}
