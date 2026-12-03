import { type NextRequest, NextResponse } from "next/server";

import { backendFetch } from "@/lib/backend-client";
import { requireAdminSession } from "@/lib/admin-session";

// Lista de sugestoes de vinculo nota -> titulo (Fase 60). Lista branca: so status "pendente" ou
// "automatica" segue para o backend; qualquer outro valor e ignorado e o backend usa o padrao.
const STATUS_PERMITIDOS = ["pendente", "automatica"];

export async function GET(req: NextRequest) {
  if (!requireAdminSession(req)) {
    return NextResponse.json({ error: "Sessão de administrador necessária." }, { status: 401 });
  }

  const destino = new URLSearchParams();
  const status = req.nextUrl.searchParams.get("status");
  if (status && STATUS_PERMITIDOS.includes(status)) destino.set("status", status);

  const query = destino.toString();
  try {
    const res = await backendFetch(`/cobranca/notas/sugestoes-vinculo${query ? `?${query}` : ""}`, {
      method: "GET",
    });
    const data = await res.json().catch(() => ({ error: "Resposta inválida do backend." }));
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: "Falha ao conectar no backend." }, { status: 502 });
  }
}
