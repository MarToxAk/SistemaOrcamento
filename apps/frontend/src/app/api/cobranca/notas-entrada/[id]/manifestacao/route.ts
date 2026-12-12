import { type NextRequest, NextResponse } from "next/server";

import { backendFetch } from "@/lib/backend-client";
import { requireAdminSession } from "@/lib/admin-session";

// Manifestacao conclusiva do destinatario de uma NF-e de entrada (quick 261212-cmy). A resposta e registrada na
// SEFAZ em nome da empresa e nao pode ser desfeita. O corpo e reconstruido a partir de uma lista fechada: nunca se
// repassa o JSON recebido. A regra definitiva da justificativa (15 a 255 caracteres) e do backend.
const TIPOS = ["confirmacao", "desconhecimento", "nao_realizada"] as const;
type Tipo = (typeof TIPOS)[number];
const MAX_JUSTIFICATIVA = 1000;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!requireAdminSession(req)) {
    return NextResponse.json({ error: "Sessão de administrador necessária." }, { status: 401 });
  }

  const { id } = await params;
  if (!/^\d{1,10}$/.test(id)) {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  }

  const corpo = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) {
    return NextResponse.json({ error: "Corpo inválido ou ausente." }, { status: 400 });
  }
  if (typeof corpo.tipo !== "string" || !(TIPOS as readonly string[]).includes(corpo.tipo)) {
    return NextResponse.json({ error: "tipo deve ser confirmacao, desconhecimento ou nao_realizada." }, { status: 400 });
  }
  const tipo = corpo.tipo as Tipo;

  const repassar: { tipo: Tipo; justificativa?: string } = { tipo };
  if (tipo === "nao_realizada") {
    if (typeof corpo.justificativa !== "string" || corpo.justificativa.length > MAX_JUSTIFICATIVA) {
      return NextResponse.json({ error: "A justificativa deve ter de 15 a 255 caracteres." }, { status: 400 });
    }
    repassar.justificativa = corpo.justificativa;
  }

  try {
    const res = await backendFetch(`/cobranca/notas-entrada/${id}/manifestacao`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(repassar),
    });
    const data = await res.json().catch(() => ({ error: "Erro ao enviar a manifestação." }));
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: "Falha ao conectar no backend." }, { status: 502 });
  }
}
