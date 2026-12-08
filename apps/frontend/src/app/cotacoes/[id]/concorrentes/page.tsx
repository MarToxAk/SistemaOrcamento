"use client";

import { useCallback, useEffect, useState } from "react";
import ConcorrentesPainel from "../../_componentes/concorrentes-painel";
import { useCotacao } from "../../_componentes/cotacao-contexto";
import { chamarApi } from "../../_shared/api";
import { mensagemDoErro } from "../../_shared/regras";
import type { ListaConcorrentes, UltimosPrecos } from "../../_shared/tipos-respostas";

interface Carga {
  concorrentes: ListaConcorrentes["itens"];
  ultimos: UltimosPrecos | null;
}

/** Etapa 3 da cotacao: precos de concorrentes e sites como referencia de preco de venda (COT-11). */
export default function EtapaConcorrentes() {
  const { cotacao } = useCotacao();
  const cotacaoId = cotacao?.id ?? null;
  const [carga, setCarga] = useState<Carga | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!cotacaoId) return;
    setErro(null);
    try {
      const [lista, ultimos] = await Promise.all([
        chamarApi<ListaConcorrentes>(`/${cotacaoId}/concorrentes`),
        chamarApi<UltimosPrecos>(`/${cotacaoId}/ultimos-precos`),
      ]);
      if (!lista.ok || !lista.dados) {
        setErro(mensagemDoErro(lista.dados, "Não foi possível carregar os preços de concorrentes."));
        return;
      }
      setCarga({ concorrentes: lista.dados.itens, ultimos: ultimos.ok ? ultimos.dados : null });
    } catch {
      setErro("Não foi possível carregar os preços de concorrentes.");
    } finally {
      setCarregando(false);
    }
  }, [cotacaoId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (!cotacao) return null;

  if (carregando && !carga) {
    return (
      <div className="text-center py-5">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Carregando...</span>
        </div>
      </div>
    );
  }

  if (erro && !carga) {
    return (
      <div className="pa-empty pa-empty-erro" role="alert">
        <span>{erro}</span>
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary"
          onClick={() => {
            setCarregando(true);
            void carregar();
          }}
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  return (
    <>
      {erro ? (
        <div className="small mb-2" role="alert" style={{ color: "var(--pa-danger-text)" }}>
          {erro}
        </div>
      ) : null}
      {carga && carga.ultimos === null ? (
        <div className="small mb-2" role="status" style={{ color: "var(--pa-danger-text)" }}>
          Não foi possível consultar os preços de venda do Athos agora. Os preços de concorrentes continuam disponíveis.
        </div>
      ) : null}
      <ConcorrentesPainel concorrentes={carga?.concorrentes ?? []} ultimos={carga?.ultimos ?? null} onRecarregar={carregar} />
    </>
  );
}
