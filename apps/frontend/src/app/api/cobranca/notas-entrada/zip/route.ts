import { type NextRequest, NextResponse } from "next/server";

import { backendFetch } from "@/lib/backend-client";
import { requireAdminSession } from "@/lib/admin-session";

// ZIP em lote com XML + PDF das notas de entrada marcadas (quick 261212-cmy). Espelha LIMITE_NOTAS_ZIP do backend.
// So os ids sao repassados; qualquer outra chave do corpo e descartada.
const LIMITE_NOTAS_ZIP = 50;

const inteiroPositivo = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v > 0 && v <= 2147483647;

export async function POST(req: NextRequest) {
  if (!requireAdminSession(req)) {
    return NextResponse.json({ error: "Sessão de administrador necessária." }, { status: 401 });
  }

  const corpo = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) {
    return NextResponse.json({ error: "Corpo inválido ou ausente." }, { status: 400 });
  }
  if (!Array.isArray(corpo.ids) || !corpo.ids.every(inteiroPositivo)) {
    return NextResponse.json({ error: "ids deve ser uma lista de inteiros positivos." }, { status: 400 });
  }

  const ids = [...new Set(corpo.ids as number[])];
  if (ids.length === 0) {
    return NextResponse.json({ error: "Selecione ao menos uma nota." }, { status: 400 });
  }
  if (ids.length > LIMITE_NOTAS_ZIP) {
    return NextResponse.json(
      { error: `Selecione no máximo ${LIMITE_NOTAS_ZIP} notas por arquivo ZIP.` },
      { status: 400 },
    );
  }

  try {
    const res = await backendFetch("/cobranca/notas-entrada/zip", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({ error: "Erro ao gerar o ZIP das notas." }));
      return NextResponse.json(data, { status: res.status });
    }

    const arrayBuffer = await res.arrayBuffer();
    const contentDisposition = res.headers.get("content-disposition") ?? 'attachment; filename="notas-entrada.zip"';

    return new NextResponse(Buffer.from(arrayBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": contentDisposition,
      },
    });
  } catch {
    return NextResponse.json({ error: "Falha ao conectar no backend." }, { status: 502 });
  }
}
