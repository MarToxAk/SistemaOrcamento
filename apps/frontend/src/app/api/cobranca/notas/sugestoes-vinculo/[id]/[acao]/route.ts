import { type NextRequest, NextResponse } from "next/server";

import { backendFetch } from "@/lib/backend-client";
import { requireAdminSession } from "@/lib/admin-session";

// Confirmar, rejeitar ou desfazer um vinculo nota -> titulo (Fase 60).
// id so com digitos (1 a 10) e acao em lista branca fechada; nenhum corpo da requisicao e repassado.
const ACOES_PERMITIDAS = ["confirmar", "rejeitar", "desfazer"];

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; acao: string }> }) {
  if (!requireAdminSession(req)) {
    return NextResponse.json({ error: "Sessão de administrador necessária." }, { status: 401 });
  }

  const { id, acao } = await params;
  if (!/^\d{1,10}$/.test(id) || !ACOES_PERMITIDAS.includes(acao)) {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  }

  try {
    const res = await backendFetch(`/cobranca/notas/sugestoes-vinculo/${id}/${acao}`, { method: "POST" });
    const data = await res.json().catch(() => ({ error: "Resposta inválida do backend." }));
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: "Falha ao conectar no backend." }, { status: 502 });
  }
}
