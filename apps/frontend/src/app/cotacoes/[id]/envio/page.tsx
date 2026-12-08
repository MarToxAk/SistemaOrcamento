"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useCotacao } from "../../_componentes/cotacao-contexto";
import EnvioPainel from "../../_componentes/envio-painel";
import { chamarApi } from "../../_shared/api";
import { mensagemDoErro } from "../../_shared/regras";
import type { CanaisApi, EnvioLinha, PedidoResumo } from "../../_shared/tipos-comparacao";

interface Carga {
  canais: CanaisApi;
  envios: EnvioLinha[];
  pedidos: PedidoResumo[];
}

/** Etapa 5 da cotacao: estado dos canais, envio confirmado a fornecedores e historico de envios. */
export default function EtapaEnvio() {
  const { cotacao } = useCotacao();
  const cotacaoId = cotacao?.id ?? null;
  const [carga, setCarga] = useState<Carga | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!cotacaoId) return;
    setErro(null);
    try {
      const [canais, envios, pedidos] = await Promise.all([
        chamarApi<CanaisApi>(`/${cotacaoId}/canais`),
        chamarApi<EnvioLinha[]>(`/${cotacaoId}/envios`),
        chamarApi<PedidoResumo[]>(`/${cotacaoId}/pedidos`),
      ]);
      if (!canais.ok || !canais.dados) {
        setErro(mensagemDoErro(canais.dados, "Não foi possível carregar os canais de envio."));
        return;
      }
      if (!envios.ok || !Array.isArray(envios.dados)) {
        setErro(mensagemDoErro(envios.dados, "Não foi possível carregar o histórico de envios."));
        return;
      }
      if (!pedidos.ok || !Array.isArray(pedidos.dados)) {
        setErro(mensagemDoErro(pedidos.dados, "Não foi possível carregar os pedidos."));
        return;
      }
      setCarga({ canais: canais.dados, envios: envios.dados, pedidos: pedidos.dados });
    } catch {
      setErro("Não foi possível carregar a etapa de envio.");
    } finally {
      setCarregando(false);
    }
  }, [cotacaoId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const nomes = useMemo(() => {
    const mapa: Record<string, string> = {};
    for (const f of cotacao?.fornecedores ?? []) mapa[f.id] = f.nome;
    return mapa;
  }, [cotacao]);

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

  if (!carga) {
    return (
      <div className="pa-empty pa-empty-erro" role="alert">
        <span>{erro ?? "Não foi possível carregar a etapa de envio."}</span>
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
      <EnvioPainel
        cotacaoId={cotacao.id}
        statusCotacao={cotacao.status}
        canais={carga.canais}
        envios={carga.envios}
        pedidos={carga.pedidos}
        nomes={nomes}
        onRecarregar={carregar}
      />
    </>
  );
}
