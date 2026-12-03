import { type NextRequest, NextResponse } from "next/server";

import { backendFetch } from "@/lib/backend-client";
import { requireAdminSession } from "@/lib/admin-session";

// Download de XML ou PDF de uma nota de entrada (Fase 60), repassado em binario. Sem XML completo o
// backend responde 404 com mensagem; esta rota repassa o JSON e o status para a tela mostrar o motivo.
const ARQUIVOS = ["xml", "pdf"] as const;

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string; arquivo: string }> }) {
  if (!requireAdminSession(req)) {
    return NextResponse.json({ error: "Sessão de administrador necessária." }, { status: 401 });
  }

  const { id, arquivo } = await params;
  if (!/^\d{1,10}$/.test(id) || !(ARQUIVOS as readonly string[]).includes(arquivo)) {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  }
  const ehXml = arquivo === "xml";

  try {
    const res = await backendFetch(`/cobranca/notas-entrada/${id}/${arquivo}`, { method: "GET" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({ error: "Erro ao baixar o arquivo da nota." }));
      return NextResponse.json(data, { status: res.status });
    }

    const arrayBuffer = await res.arrayBuffer();
    const contentDisposition =
      res.headers.get("content-disposition") ?? `attachment; filename="Entrada-${id}.${arquivo}"`;

    return new NextResponse(Buffer.from(arrayBuffer), {
      status: 200,
      headers: {
        "Content-Type": ehXml ? "application/xml; charset=utf-8" : "application/pdf",
        "Content-Disposition": contentDisposition,
      },
    });
  } catch {
    return NextResponse.json({ error: "Falha ao conectar no backend." }, { status: 502 });
  }
}
