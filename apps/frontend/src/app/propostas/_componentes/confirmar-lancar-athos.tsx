"use client";

import { useEffect, useId, useState } from "react";
import { formatarDinheiro, podeLancar } from "../_shared/formatadores";

interface ConfirmarLancarAthosProps {
  /** Resumo do que sera lancado (texto ja formatado pelo servidor/formatadores; nada e calculado aqui). */
  resumo: { cliente: string; numero: string | null; quantidadeItens: number; total: string };
  /** Verdadeiro enquanto a chamada de lancar esta em andamento: o botao fica travado (sem duplo disparo). */
  pendente: boolean;
  /** Mensagem original do servidor quando a ultima tentativa falhou. */
  erro: string | null;
  onCancelar: () => void;
  onConfirmar: () => void;
}

/**
 * Confirmacao explicita do lancamento OPCIONAL no Athos de producao (acao one-way): cria um orcamento real, o PDF
 * ja emitido nao muda e o cancelamento no sistema e so local. O botao de confirmar e decidido por `podeLancar`
 * (ciencia e nenhuma chamada pendente); se o lancamento e possivel quem decide e o servidor. Todo texto e
 * renderizado como texto React.
 */
export default function ConfirmarLancarAthos({
  resumo,
  pendente,
  erro,
  onCancelar,
  onConfirmar,
}: ConfirmarLancarAthosProps) {
  const titulo = useId();
  const [ciencia, setCiencia] = useState(false);

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key === "Escape" && !pendente) onCancelar();
    }
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [pendente, onCancelar]);

  const habilitado = podeLancar({ ciencia, pendente });

  return (
    <>
      <div className="modal-backdrop show" />
      <div className="modal d-block" tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titulo}>
        <div className="modal-dialog modal-dialog-centered modal-dialog-scrollable">
          <div className="modal-content">
            <div className="modal-header">
              <h5 className="modal-title" id={titulo}>
                Lançar no Athos
              </h5>
            </div>
            <div className="modal-body">
              <div className="alert alert-danger" role="alert">
                Isto cria um orçamento REAL no Athos de produção com os itens e preços desta proposta. O PDF já
                emitido NÃO muda. O cancelamento no sistema é apenas local: o orçamento continua aberto no Athos e
                deve ser cancelado pelo Balcão.
              </div>

              <dl className="row small mb-3">
                <dt className="col-sm-4">Cliente do Athos</dt>
                <dd className="col-sm-8">{resumo.cliente}</dd>
                <dt className="col-sm-4">Proposta</dt>
                <dd className="col-sm-8">{resumo.numero ?? "—"}</dd>
                <dt className="col-sm-4">Itens</dt>
                <dd className="col-sm-8">{resumo.quantidadeItens}</dd>
                <dt className="col-sm-4">Total</dt>
                <dd className="col-sm-8 fw-semibold">{formatarDinheiro(resumo.total)}</dd>
              </dl>

              <div className="form-check">
                <input
                  id={`${titulo}-ciencia`}
                  type="checkbox"
                  className="form-check-input"
                  checked={ciencia}
                  disabled={pendente}
                  onChange={(e) => setCiencia(e.target.checked)}
                />
                <label className="form-check-label" htmlFor={`${titulo}-ciencia`}>
                  Entendi e quero lançar no Athos
                </label>
              </div>

              {erro ? (
                <div className="alert alert-warning mt-3 mb-0" role="alert">
                  {erro}
                </div>
              ) : null}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-outline-secondary" disabled={pendente} onClick={onCancelar}>
                Cancelar
              </button>
              <button type="button" className="btn btn-danger" disabled={!habilitado} onClick={onConfirmar}>
                {pendente ? "Lançando..." : "Lançar no Athos"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
