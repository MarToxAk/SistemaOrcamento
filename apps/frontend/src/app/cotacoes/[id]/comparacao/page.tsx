"use client";

import { useCallback, useEffect, useState } from "react";
import { useCotacao } from "../../_componentes/cotacao-contexto";
import ComparacaoTabela from "../../_componentes/comparacao-tabela";
import type { ModoPedido } from "../../_componentes/comparacao-tabela";
import PedidosPainel from "../../_componentes/pedidos-painel";
import { chamarApi } from "../../_shared/api";
import { contarOfertas } from "../../_shared/comparacao";
import { mensagemDoErro } from "../../_shared/regras";
import type { PedidoResumo, RespostaComparacao } from "../../_shared/tipos-comparacao";

interface Carga {
  comparacao: RespostaComparacao;
  pedidos: PedidoResumo[];
}

/** Etapa 4 da cotacao: comparar os precos aceitos e gerar, baixar e cancelar pedidos de compra. */
export default function EtapaComparacao() {
  const { cotacao } = useCotacao();
  const cotacaoId = cotacao?.id ?? null;
  const [carga, setCarga] = useState<Carga | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [modo, setModo] = useState<ModoPedido>("otimizada");
  const [selecao, setSelecao] = useState<Record<string, string | null>>({});

  const carregar = useCallback(async () => {
    if (!cotacaoId) return;
    setErro(null);
    try {
      const [comparacao, pedidos] = await Promise.all([
        chamarApi<RespostaComparacao>(`/${cotacaoId}/comparacao`),
        chamarApi<PedidoResumo[]>(`/${cotacaoId}/pedidos`),
      ]);
      if (!comparacao.ok || !comparacao.dados) {
        setErro(mensagemDoErro(comparacao.dados, "Não foi possível carregar a comparação."));
        return;
      }
      if (!pedidos.ok || !Array.isArray(pedidos.dados)) {
        setErro(mensagemDoErro(pedidos.dados, "Não foi possível carregar os pedidos."));
        return;
      }
      setCarga({ comparacao: comparacao.dados, pedidos: pedidos.dados });
    } catch {
      setErro("Não foi possível carregar a comparação.");
    } finally {
      setCarregando(false);
    }
  }, [cotacaoId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const selecionar = useCallback((itemCodigo: string, fornecedorCodigo: string | null) => {
    setSelecao((atual) => ({ ...atual, [itemCodigo]: fornecedorCodigo }));
  }, []);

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
        <span>{erro ?? "Não foi possível carregar a comparação."}</span>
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
      <ComparacaoTabela
        cotacaoId={cotacao.id}
        dados={carga.comparacao}
        modo={modo}
        selecao={selecao}
        onSelecionar={selecionar}
      />
      <PedidosPainel
        cotacaoId={cotacao.id}
        statusCotacao={cotacao.status}
        respostasAceitas={contarOfertas(carga.comparacao.comparacao.itens)}
        modo={modo}
        onModo={setModo}
        selecao={selecao}
        pedidos={carga.pedidos}
        onRecarregar={carregar}
      />
    </>
  );
}
