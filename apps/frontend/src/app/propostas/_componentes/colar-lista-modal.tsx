"use client";

import { useEffect, useId, useState } from "react";
import type { AnaliseLista } from "../_shared/tipos";
import { formatarQuantidade, montarItensLote, podeConfirmarLote, resumoAnalise } from "../_shared/formatadores";
import type { ItemLote } from "../_shared/formatadores";

interface ColarListaModalProps {
  /** Pede a previa ao servidor (nunca ha parser de colagem no navegador). `erro` e a mensagem original do servidor. */
  onAnalisar: (texto: string) => Promise<{ erro: string | null; analise: AnaliseLista | null }>;
  /** Cria os itens avulsos de uma vez; devolve a mensagem de erro do servidor ou null quando aceitou. */
  onConfirmar: (itens: ItemLote[]) => Promise<string | null>;
  onFechar: () => void;
}

/**
 * "Colar lista": cola o pedido do orgao, ve a previa do que o servidor entendeu e cria os itens avulsos com uma
 * confirmacao. Todo texto (colado ou vindo da API) e renderizado como texto React.
 */
export default function ColarListaModal({ onAnalisar, onConfirmar, onFechar }: ColarListaModalProps) {
  const titulo = useId();
  const [texto, setTexto] = useState("");
  const [analise, setAnalise] = useState<AnaliseLista | null>(null);
  const [pendente, setPendente] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key === "Escape" && !pendente) onFechar();
    }
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [pendente, onFechar]);

  async function analisar() {
    if (pendente) return;
    setPendente(true);
    setErro(null);
    const resposta = await onAnalisar(texto);
    setPendente(false);
    if (resposta.erro || !resposta.analise) {
      setErro(resposta.erro ?? "Não foi possível analisar a lista.");
      return;
    }
    setAnalise(resposta.analise);
  }

  const linhas = analise?.linhas ?? [];
  const itens = montarItensLote(linhas);

  async function confirmar() {
    if (!podeConfirmarLote({ itens, pendente })) return;
    setPendente(true);
    setErro(null);
    const mensagem = await onConfirmar(itens);
    setPendente(false);
    if (mensagem) {
      setErro(mensagem);
      return;
    }
    setTexto("");
    setAnalise(null);
    onFechar();
  }

  return (
    <>
      <div className="modal-backdrop show" />
      <div className="modal d-block" tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titulo}>
        <div className="modal-dialog modal-lg modal-dialog-scrollable">
          <div className="modal-content">
            <div className="modal-header">
              <h5 className="modal-title" id={titulo}>
                Colar lista
              </h5>
            </div>
            <div className="modal-body">
              <label className="form-label small mb-1" htmlFor={`${titulo}-texto`}>
                Cole aqui a lista (um item por linha)
              </label>
              <textarea
                id={`${titulo}-texto`}
                className="form-control form-control-sm"
                rows={6}
                value={texto}
                disabled={pendente}
                onChange={(e) => setTexto(e.target.value)}
              />
              <div className="form-text mb-2">
                Formatos aceitos: &quot;nome; quantidade&quot;, &quot;nome; quantidade; unidade&quot;, colunas de planilha, ou a
                quantidade no início ou no fim da linha.
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline-primary mb-3"
                disabled={pendente || texto.trim() === ""}
                onClick={() => void analisar()}
              >
                {pendente ? "Aguarde..." : "Analisar"}
              </button>

              {analise ? (
                <>
                  <div className="small text-muted mb-2">{resumoAnalise(analise)}</div>
                  <div className="table-responsive">
                    <table className="table table-sm align-middle">
                      <thead>
                        <tr>
                          <th scope="col">Linha</th>
                          <th scope="col">Nome</th>
                          <th scope="col">Quantidade</th>
                          <th scope="col">Unidade</th>
                        </tr>
                      </thead>
                      <tbody>
                        {linhas.map((l) => (
                          <tr key={l.linha} className={l.erro ? "table-warning" : l.ignorada ? "text-muted" : ""}>
                            <td>{l.linha}</td>
                            {l.ignorada ? (
                              <td colSpan={3}>Cabeçalho ignorado: {l.textoOriginal}</td>
                            ) : l.erro ? (
                              <td colSpan={3}>
                                {l.textoOriginal} — {l.erro}
                              </td>
                            ) : (
                              <>
                                <td>{l.nome}</td>
                                <td>{l.quantidade !== undefined ? formatarQuantidade(String(l.quantidade)) : ""}</td>
                                <td>{l.unidade ?? "UN"}</td>
                              </>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : null}

              {erro ? (
                <div className="alert alert-warning mt-3 mb-0" role="alert">
                  {erro}
                </div>
              ) : null}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-outline-secondary" disabled={pendente} onClick={onFechar}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!podeConfirmarLote({ itens, pendente })}
                onClick={() => void confirmar()}
              >
                {itens.length === 1 ? "Adicionar 1 item" : `Adicionar ${itens.length} itens`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
