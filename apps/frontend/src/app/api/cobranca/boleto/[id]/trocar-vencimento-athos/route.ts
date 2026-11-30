import { type NextRequest, NextResponse } from "next/server";
import { backendFetch } from "@/lib/backend-client";

/** Repete somente a troca do vencimento dos titulos no Athos (botao "Tentar de novo"). */
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const res = await backendFetch(`/cobranca/boleto/${id}/trocar-vencimento-athos`, { method: "POST" });
    const data = await res.json().catch(() => ({ error: "Resposta inválida do backend." }));
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: "Falha ao conectar no backend." }, { status: 500 });
  }
}
