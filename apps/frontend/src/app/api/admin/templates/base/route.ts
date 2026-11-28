import { NextRequest, NextResponse } from "next/server";

import { adminBackendFetch } from "@/lib/admin-backend-client";
import { requireAdminSession } from "@/lib/admin-session";
import { familiaTemplateValida } from "@/lib/propostas-rotas";

/**
 * Download do template base (.hbs) com instrucoes para IA (quick 261128-g1i).
 * Admin-only: exige sessao admin e repassa somente ORCAMENTO ou PROPOSTA.
 */
export async function GET(req: NextRequest) {
  if (!requireAdminSession(req)) {
    return NextResponse.json({ error: "Sessao expirada ou nao autenticada." }, { status: 401 });
  }

  const familia = familiaTemplateValida(req.nextUrl.searchParams.get("familia"));
  if (!familia) {
    return NextResponse.json({ error: "Familia de template invalida. Use ORCAMENTO ou PROPOSTA." }, { status: 400 });
  }

  try {
    const res = await adminBackendFetch(`/pdf-templates/base?familia=${familia}`);
    if (!res.ok) {
      const data = await res.json().catch(() => ({ error: "Resposta invalida do backend." }));
      return NextResponse.json(data, { status: res.status });
    }

    // Corpo repassado sem recodificar (UTF-8 preservado).
    const arrayBuffer = await res.arrayBuffer();
    return new NextResponse(arrayBuffer, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="template-base-${familia.toLowerCase()}.hbs"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "Falha ao conectar no backend." }, { status: 500 });
  }
}
