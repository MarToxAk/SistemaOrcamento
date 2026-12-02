import { type NextRequest, NextResponse } from "next/server";

import { backendFetch } from "@/lib/backend-client";
import { requireAdminSession } from "@/lib/admin-session";

// Notas fiscais por titulo (Fase 59, D-03/D-13). Valida 1..200 ids inteiros e repassa so esse campo.
const MAX_IDS = 200;
const MAX_ID = 2147483647;

export async function POST(req: NextRequest) {
  if (!requireAdminSession(req)) {
    return NextResponse.json({ error: "Sessão de administrador necessária." }, { status: 401 });
  }

  const body: unknown = await req.json().catch(() => null);
  const ids = body && typeof body === "object" ? (body as { idcontasReceber?: unknown }).idcontasReceber : undefined;
  if (
    !Array.isArray(ids) ||
    ids.length < 1 ||
    ids.length > MAX_IDS ||
    !ids.every((id) => typeof id === "number" && Number.isInteger(id) && id >= 1 && id <= MAX_ID)
  ) {
    return NextResponse.json(
      { error: `idcontasReceber deve ser um array de 1 a ${MAX_IDS} números inteiros.` },
      { status: 400 },
    );
  }

  try {
    const res = await backendFetch("/cobranca/notas/por-titulos", {
      method: "POST",
      body: JSON.stringify({ idcontasReceber: ids }),
      headers: { "Content-Type": "application/json" },
    });
    const data = await res.json().catch(() => ({ error: "Resposta inválida do backend." }));
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: "Falha ao conectar no backend." }, { status: 502 });
  }
}
