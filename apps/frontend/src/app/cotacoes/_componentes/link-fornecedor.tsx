"use client";

import { useId, useRef, useState } from "react";
import { chamarApi } from "../_shared/api";
import { dataCurta, mensagemDoErro, rotuloLink } from "../_shared/regras";
import type { FornecedorCotacao, LinkGerado } from "../_shared/tipos";

interface Props {
  cotacaoId: string;
  fornecedor: FornecedorCotacao;
  /** Gerar e substituir so valem enquanto a cotacao e rascunho ou aberta; revogar vale sempre. */
  podeGerar: boolean;
  /** Recarrega a cotacao para o estado do link (linkAtivo, validade) voltar do servidor. */
  onAlterado: () => Promise<void>;
}

/**
 * Link publico de um fornecedor (D-17): gerar (um novo invalida o anterior), copiar e revogar. A URL devolvida pelo
 * servidor fica somente neste estado do componente, aparece uma vez na caixa de copia e some ao revogar, ao gerar de
 * novo ou ao sair da tela. O token nunca e listado, guardado, registrado nem usado para montar outro endereco.
 */
export default function LinkFornecedor({ cotacaoId, fornecedor, podeGerar, onAlterado }: Props) {
  const baseId = useId();
  const campo = useRef<HTMLInputElement>(null);
  const [gerado, setGerado] = useState<LinkGerado | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");

  const ativo = fornecedor.linkAtivo;
  const caminho = `/${cotacaoId}/fornecedores/${fornecedor.id}/link`;

  async function gerar() {
    if (ocupado) return;
    if (
      ativo &&
      !window.confirm(`O link atual de ${fornecedor.codigo} deixará de funcionar e será substituído por um novo. Continuar?`)
    ) {
      return;
    }
    setOcupado(true);
    setErro("");
    setAviso("");
    try {
      const r = await chamarApi<LinkGerado>(caminho, { method: "POST", json: {} });
      if (!r.ok || !r.dados || typeof r.dados.url !== "string") {
        setErro(mensagemDoErro(r.dados, "Não foi possível gerar o link."));
        return;
      }
      setGerado({ url: r.dados.url, expiraEm: r.dados.expiraEm });
      await onAlterado();
    } catch {
      setErro("Não foi possível gerar o link.");
    } finally {
      setOcupado(false);
    }
  }

  async function revogar() {
    if (ocupado) return;
    if (!window.confirm(`Revogar o link de ${fornecedor.codigo}? Quem tiver o endereço não conseguirá mais responder.`)) return;
    setOcupado(true);
    setErro("");
    setAviso("");
    try {
      const r = await chamarApi(caminho, { method: "DELETE" });
      if (!r.ok) {
        setErro(mensagemDoErro(r.dados, "Não foi possível revogar o link."));
        return;
      }
      setGerado(null);
      await onAlterado();
    } catch {
      setErro("Não foi possível revogar o link.");
    } finally {
      setOcupado(false);
    }
  }

  async function copiar() {
    if (!gerado) return;
    setAviso("");
    try {
      if (typeof navigator === "undefined" || !navigator.clipboard) throw new Error("sem area de transferencia");
      await navigator.clipboard.writeText(gerado.url);
      setAviso("Link copiado.");
    } catch {
      // Area de transferencia bloqueada (por exemplo dentro do Chatwoot): deixa o texto selecionado para copiar na mao.
      campo.current?.focus();
      campo.current?.select();
      setAviso("Selecione e copie o texto (Ctrl+C).");
    }
  }

  const mostrarRevogar = ativo || gerado !== null;
  return (
    <div style={{ minWidth: 200 }}>
      <div className="small text-muted">{rotuloLink(fornecedor)}</div>
      <div className="d-flex flex-wrap gap-1 mt-1">
        {podeGerar ? (
          <button
            type="button"
            className="btn btn-sm btn-outline-primary"
            aria-label={`${ativo ? "Gerar novo link" : "Gerar link"} do fornecedor ${fornecedor.codigo}`}
            disabled={ocupado}
            onClick={() => void gerar()}
          >
            {ativo ? "Novo link" : "Gerar link"}
          </button>
        ) : null}
        {mostrarRevogar ? (
          <button
            type="button"
            className="btn btn-sm btn-outline-danger"
            aria-label={`Revogar link do fornecedor ${fornecedor.codigo}`}
            disabled={ocupado}
            onClick={() => void revogar()}
          >
            Revogar
          </button>
        ) : null}
      </div>
      {gerado ? (
        <div className="mt-2">
          <label className="form-label small text-muted mb-1" htmlFor={`${baseId}-url`}>
            Link de {fornecedor.codigo}
            {dataCurta(gerado.expiraEm) ? ` (válido até ${dataCurta(gerado.expiraEm)})` : ""}
          </label>
          <div className="input-group input-group-sm">
            <input
              id={`${baseId}-url`}
              ref={campo}
              type="text"
              className="form-control"
              readOnly
              value={gerado.url}
              onFocus={(e) => e.currentTarget.select()}
            />
            <button type="button" className="btn btn-outline-secondary" onClick={() => void copiar()}>
              Copiar
            </button>
          </div>
          <div className="form-text">Este endereço aparece só agora: copie e envie ao fornecedor.</div>
        </div>
      ) : null}
      <div className="small" role="status" aria-live="polite">
        {aviso}
      </div>
      {erro ? (
        <div className="small" role="alert" style={{ color: "var(--pa-danger-text)" }}>
          {erro}
        </div>
      ) : null}
    </div>
  );
}
