"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  JUSTIFICATIVA_MAX,
  JUSTIFICATIVA_MIN,
  TEXTOS_MANIFESTACAO,
  mensagemErroManifestacao,
  montarCorpoManifestacao,
  normalizarJustificativa,
  validarJustificativa,
  type NotaEntradaItem,
  type TipoManifestacao,
} from "./notas-entrada-util";

interface ManifestacaoDialogoProps {
  item: NotaEntradaItem;
  tipo: TipoManifestacao;
  /** Ambiente da SEFAZ da loja (homologacao ou producao); so informa o operador. */
  ambiente: string | null;
  onFechar: () => void;
  /** Resposta aceita pela SEFAZ: a lista recarrega e o dialogo fecha. */
  onConcluida: () => void;
}

/**
 * Confirmacao da manifestacao do destinatario. Nada e enviado antes do clique em "Confirmar envio". A resposta
 * aceita pela SEFAZ e registrada em nome da empresa e nao pode ser desfeita; por isso o aviso e sempre mostrado.
 * Em caso de rejeicao o dialogo continua aberto com o motivo (texto React, nunca HTML) para tentar de novo.
 */
export default function ManifestacaoDialogo({ item, tipo, ambiente, onFechar, onConcluida }: ManifestacaoDialogoProps) {
  const titulo = useId();
  const campo = useId();
  const [justificativa, setJustificativa] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const emEnvio = useRef(false);

  const texto = TEXTOS_MANIFESTACAO[tipo];
  const exigeJustificativa = tipo === "nao_realizada";
  const validacao = exigeJustificativa ? validarJustificativa(justificativa) : null;
  const justificativaInvalida = validacao !== null && !validacao.ok;
  const tamanho = normalizarJustificativa(justificativa).length;

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key === "Escape" && !emEnvio.current) onFechar();
    }
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [onFechar]);

  async function confirmar() {
    if (emEnvio.current || justificativaInvalida) return;
    const corpo = montarCorpoManifestacao(tipo, exigeJustificativa ? justificativa : undefined);
    if (!corpo) return;
    emEnvio.current = true;
    setEnviando(true);
    setErro("");
    try {
      const res = await fetch(`/api/cobranca/notas-entrada/${item.id}/manifestacao`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
        cache: "no-store",
      });
      if (!res.ok) {
        const resposta: unknown = await res.json().catch(() => null);
        setErro(mensagemErroManifestacao(res.status, resposta));
        return;
      }
      onConcluida();
    } catch {
      setErro(mensagemErroManifestacao(0, null));
    } finally {
      emEnvio.current = false;
      setEnviando(false);
    }
  }

  return (
    <>
      <div className="modal-backdrop show" />
      <div className="modal d-block" tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titulo}>
        <div className="modal-dialog modal-dialog-centered">
          <div className="modal-content">
            <div className="modal-header">
              <h5 className="modal-title" id={titulo}>
                {texto.titulo}
              </h5>
            </div>
            <div className="modal-body">
              <p className="small mb-2">
                <strong>NF-e {item.numero ?? item.id}</strong>
                {item.emitenteNome ? ` · ${item.emitenteNome}` : ""}
              </p>
              <p className="small mb-2">{texto.descricao}</p>
              <div className="alert alert-warning small py-2 mb-2" role="note">
                A resposta é registrada na SEFAZ em nome da empresa e não pode ser desfeita.
              </div>
              {ambiente === "homologacao" && (
                <div className="alert alert-info small py-2 mb-2" role="note">
                  Esta loja está no ambiente de homologação da SEFAZ: o envio vai para o ambiente de testes.
                </div>
              )}
              {exigeJustificativa && (
                <div className="mb-2">
                  <label className="form-label small fw-semibold" htmlFor={campo}>
                    Justificativa
                  </label>
                  <textarea
                    id={campo}
                    className="form-control form-control-sm"
                    rows={3}
                    maxLength={JUSTIFICATIVA_MAX * 2}
                    value={justificativa}
                    disabled={enviando}
                    onChange={(e) => setJustificativa(e.target.value)}
                  />
                  <div className={`small mt-1 ${justificativaInvalida && tamanho > 0 ? "text-danger" : "text-muted"}`}>
                    {tamanho}/{JUSTIFICATIVA_MAX} (mínimo {JUSTIFICATIVA_MIN})
                  </div>
                </div>
              )}
              {erro && (
                <div role="alert" className="alert alert-danger small py-2 mb-0">
                  {erro}
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-sm btn-outline-secondary" disabled={enviando} onClick={onFechar}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={enviando || justificativaInvalida}
                onClick={() => void confirmar()}
              >
                {enviando ? "Enviando..." : "Confirmar envio"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
