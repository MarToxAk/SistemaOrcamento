"use client";

import { useEffect, useId, useState } from "react";
import type { ResumoImportacaoOrcamento } from "../_shared/tipos";
import { lerNumeroOrcamento, resumoImportacaoOrcamento } from "../_shared/formatadores";

interface ImportarOrcamentoModalProps {
  /** Importa o orcamento do Athos no rascunho; `erro` e a mensagem original do servidor. */
  onImportar: (numero: number) => Promise<{ erro: string | null; resumo: ResumoImportacaoOrcamento | null }>;
  onFechar: () => void;
}

/**
 * "Importar orcamento do Athos": o operador digita o numero do orcamento e o servidor anexa os itens ao fim do
 * rascunho. O numero e validado aqui so para habilitar o botao; a regra de preco e do servidor. Todo texto vindo da
 * API e renderizado como texto React.
 */
export default function ImportarOrcamentoModal({ onImportar, onFechar }: ImportarOrcamentoModalProps) {
  const titulo = useId();
  const [texto, setTexto] = useState("");
  const [pendente, setPendente] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [resumo, setResumo] = useState<ResumoImportacaoOrcamento | null>(null);

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key === "Escape" && !pendente) onFechar();
    }
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [pendente, onFechar]);

  const leitura = lerNumeroOrcamento(texto);
  const numeroValido = "numero" in leitura;

  async function importar() {
    if (pendente || !("numero" in leitura)) return;
    setPendente(true);
    setErro(null);
    const resposta = await onImportar(leitura.numero);
    setPendente(false);
    if (resposta.erro || !resposta.resumo) {
      setErro(resposta.erro ?? "Não foi possível importar o orçamento.");
      return;
    }
    setResumo(resposta.resumo);
  }

  const linhasResumo = resumo ? resumoImportacaoOrcamento(resumo) : [];

  return (
    <>
      <div className="modal-backdrop show" />
      <div className="modal d-block" tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titulo}>
        <div className="modal-dialog">
          <div className="modal-content">
            <div className="modal-header">
              <h5 className="modal-title" id={titulo}>
                Importar orçamento do Athos
              </h5>
            </div>
            <div className="modal-body">
              {resumo ? (
                <>
                  <div className="alert alert-success" role="status">
                    {linhasResumo[0] ?? "Orçamento importado."}
                  </div>
                  {linhasResumo.slice(1).map((linha) => (
                    <div key={linha} className="alert alert-warning small" role="status">
                      {linha}
                    </div>
                  ))}
                </>
              ) : (
                <>
                  <label className="form-label small mb-1" htmlFor={`${titulo}-numero`}>
                    Número do orçamento no Athos
                  </label>
                  <input
                    id={`${titulo}-numero`}
                    type="text"
                    inputMode="numeric"
                    className="form-control form-control-sm"
                    maxLength={10}
                    autoFocus
                    value={texto}
                    disabled={pendente}
                    onChange={(e) => setTexto(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void importar();
                      }
                    }}
                  />
                  <div className="form-text">
                    Os itens entram no fim da proposta. O preço de cada item é o valor do orçamento, com os descontos já
                    incluídos. O número é o do orçamento, não a senha do balcão.
                  </div>
                  {erro ? (
                    <div className="alert alert-warning mt-3 mb-0" role="alert">
                      {erro}
                    </div>
                  ) : null}
                </>
              )}
            </div>
            <div className="modal-footer">
              {resumo ? (
                <button type="button" className="btn btn-primary" onClick={onFechar}>
                  Fechar
                </button>
              ) : (
                <>
                  <button type="button" className="btn btn-outline-secondary" disabled={pendente} onClick={onFechar}>
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={pendente || !numeroValido}
                    onClick={() => void importar()}
                  >
                    {pendente ? "Aguarde..." : "Importar"}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
