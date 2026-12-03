"use client";

import { useEffect, useState } from "react";
import { linhaStatusBusca, normalizarStatusBusca, type StatusBuscaReceita } from "../_shared/receita-util";

const INTERVALO_ANDAMENTO_MS = 5000;

/**
 * Linha discreta com o estado da busca na Receita (ultima busca, novas, sugestoes, job diario).
 * Falha de rede ou corpo invalido esconde a linha sem quebrar a pagina. Enquanto a busca estiver em
 * andamento, consulta de novo a cada 5 s para o indicador sair sozinho.
 */
export default function StatusBuscaReceitaLinha({ recarregarChave = 0 }: { recarregarChave?: number }) {
  const [status, setStatus] = useState<StatusBuscaReceita | null>(null);
  const emAndamento = status?.emAndamento === true;

  useEffect(() => {
    let ativo = true;

    async function consultar() {
      try {
        const res = await fetch("/api/cobranca/notas/buscar-receita/status", { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const corpo: unknown = await res.json();
        if (ativo) setStatus(normalizarStatusBusca(corpo));
      } catch {
        if (ativo) setStatus(null);
      }
    }

    void consultar();
    return () => {
      ativo = false;
    };
  }, [recarregarChave]);

  useEffect(() => {
    if (!emAndamento) return;
    let ativo = true;
    const timer = setInterval(() => {
      void (async () => {
        try {
          const res = await fetch("/api/cobranca/notas/buscar-receita/status", { cache: "no-store" });
          if (!res.ok) return;
          const corpo: unknown = await res.json();
          if (ativo) setStatus(normalizarStatusBusca(corpo));
        } catch {
          // Falha pontual: tenta de novo no proximo intervalo.
        }
      })();
    }, INTERVALO_ANDAMENTO_MS);
    return () => {
      ativo = false;
      clearInterval(timer);
    };
  }, [emAndamento]);

  if (!status) return null;

  return (
    <div className="small text-muted mb-3" data-testid="status-busca-receita">
      <i className="bi bi-cloud-check me-1" aria-hidden="true" />
      {linhaStatusBusca(status)}
    </div>
  );
}
