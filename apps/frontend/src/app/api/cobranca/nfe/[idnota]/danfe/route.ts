import { type NextRequest, NextResponse } from "next/server";

import { backendFetch } from "@/lib/backend-client";
import { requireAdminSession } from "@/lib/admin-session";

// DANFE (PDF) de uma NF-e por idnota do Athos (Fase 59, D-16). Reaproveita a rota somente leitura
// GET cobranca/nfe/:idnota/danfe do backend; aqui so validamos o idnota antes de repassar.
export async function GET(req: NextRequest, { params }: { params: Promise<{ idnota: string }> }) {
  if (!requireAdminSession(req)) {
    return NextResponse.json({ error: "Sessão de administrador necessária." }, { status: 401 });
  }

  const { idnota } = await params;
  if (!/^\d{1,10}$/.test(idnota)) {
    return NextResponse.json({ error: "idnota inválido." }, { status: 400 });
  }

  try {
    const res = await backendFetch(`/cobranca/nfe/${idnota}/danfe`, { method: "GET" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({ error: "Erro ao baixar o DANFE da NF-e." }));
      return NextResponse.json(data, { status: res.status });
    }

    const arrayBuffer = await res.arrayBuffer();
    const contentDisposition =
      res.headers.get("content-disposition") ?? `attachment; filename="NF-e-${idnota}.pdf"`;

    return new NextResponse(Buffer.from(arrayBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": contentDisposition,
      },
    });
  } catch {
    return NextResponse.json({ error: "Falha ao conectar no backend." }, { status: 502 });
  }
}
