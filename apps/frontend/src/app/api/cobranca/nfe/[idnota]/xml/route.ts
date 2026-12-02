import { type NextRequest, NextResponse } from "next/server";

import { backendFetch } from "@/lib/backend-client";
import { requireAdminSession } from "@/lib/admin-session";

// XML de uma NF-e por idnota do Athos (Fase 59, D-16). Reaproveita a rota somente leitura
// GET cobranca/nfe/:idnota/xml do backend; aqui so validamos o idnota antes de repassar.
// O 404 "XML indisponivel ..." do backend chega ao navegador sem alteracao (a tela depende dele).
export async function GET(req: NextRequest, { params }: { params: Promise<{ idnota: string }> }) {
  if (!requireAdminSession(req)) {
    return NextResponse.json({ error: "Sessão de administrador necessária." }, { status: 401 });
  }

  const { idnota } = await params;
  if (!/^\d{1,10}$/.test(idnota)) {
    return NextResponse.json({ error: "idnota inválido." }, { status: 400 });
  }

  try {
    const res = await backendFetch(`/cobranca/nfe/${idnota}/xml`, { method: "GET" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({ error: "Erro ao baixar o XML da NF-e." }));
      return NextResponse.json(data, { status: res.status });
    }

    const arrayBuffer = await res.arrayBuffer();
    const contentDisposition =
      res.headers.get("content-disposition") ?? `attachment; filename="NF-e-${idnota}.xml"`;

    return new NextResponse(Buffer.from(arrayBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Content-Disposition": contentDisposition,
      },
    });
  } catch {
    return NextResponse.json({ error: "Falha ao conectar no backend." }, { status: 502 });
  }
}
