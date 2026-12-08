"use client";

import { useCallback, useEffect, useState } from "react";
import { useCotacao } from "../../_componentes/cotacao-contexto";
import ImportarPainel from "../../_componentes/importar-painel";
import ModelosPainel from "../../_componentes/modelos-painel";
import NfePainel from "../../_componentes/nfe-painel";
import RevisaoTabela from "../../_componentes/revisao-tabela";
import type { ItemParaConferir } from "../../_componentes/revisao-tabela";
import { chamarApi } from "../../_shared/api";
import { mensagemDoErro } from "../../_shared/regras";
import type { ListaRespostas, UltimosPrecos } from "../../_shared/tipos-respostas";

interface Carga {
  lista: ListaRespostas;
  ultimos: UltimosPrecos | null;
}

/** Etapa 2 da cotacao: exportar modelos, importar respostas, revisar precos e conferir o ultimo preco pago. */
export default function EtapaRespostas() {
  const { cotacao } = useCotacao();
  const cotacaoId = cotacao?.id ?? null;
  const [carga, setCarga] = useState<Carga | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [conferir, setConferir] = useState<ItemParaConferir | null>(null);

  const carregar = useCallback(async () => {
    if (!cotacaoId) return;
    setErro(null);
    try {
      const [lista, ultimos] = await Promise.all([
        chamarApi<ListaRespostas>(`/${cotacaoId}/respostas`),
        chamarApi<UltimosPrecos>(`/${cotacaoId}/ultimos-precos`),
      ]);
      if (!lista.ok || !lista.dados) {
        setErro(mensagemDoErro(lista.dados, "Não foi possível carregar as respostas."));
        return;
      }
      setCarga({ lista: lista.dados, ultimos: ultimos.ok ? ultimos.dados : null });
    } catch {
      setErro("Não foi possível carregar as respostas.");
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
          Não foi possível consultar os últimos preços pagos agora (Athos ou notas fiscais). A revisão segue sem a
          comparação com o último preço.
        </div>
      ) : null}
      <ModelosPainel />
      <ImportarPainel onRecarregar={carregar} />
      {carga ? (
        <RevisaoTabela lista={carga.lista} ultimos={carga.ultimos} onRecarregar={carregar} onConferirNotas={setConferir} />
      ) : null}
      <NfePainel
        cobertura={carga?.ultimos?.cobertura ?? null}
        itemParaConferir={conferir}
        onFecharConferencia={() => setConferir(null)}
        onRecarregar={carregar}
      />
    </>
  );
}
