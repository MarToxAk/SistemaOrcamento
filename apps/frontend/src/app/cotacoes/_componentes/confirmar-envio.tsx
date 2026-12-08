"use client";

import { useEffect, useId, useRef, useState } from "react";
import { chamarApi } from "../_shared/api";
import { podeEnviarPor, rotuloErroEnvio, textoResultadoEnvio } from "../_shared/comparacao";
import { mensagemDoErro } from "../_shared/regras";
import type { CanaisApi, CanalEnvio, FornecedorCanal, ResultadoEnvioApi } from "../_shared/tipos-comparacao";

/** O que o dialogo vai enviar: a cotacao para um fornecedor, ou um pedido de compra (com o PDF) ao vencedor. */
export type AlvoEnvio =
  | { tipo: "cotacao"; fornecedorId: string; codigo: string; nome: string; fornecedor: FornecedorCanal }
  | { tipo: "pedido"; pedidoId: string; numero: string; fornecedorNome: string; fornecedor: FornecedorCanal | null };

export type EstadoEnvio = "enviando" | "enviado" | "erro";

export interface ConfirmarEnvioProps {
  cotacaoId: string;
  alvo: AlvoEnvio;
  canais: CanaisApi;
  /**
   * Avisa o painel a cada mudanca do envio. Quando `enviando` lanca, o envio NAO e feito (a fila ja tem um envio em
   * andamento): nunca ha dois pedidos ao mesmo tempo.
   */
  onEstado: (estado: EstadoEnvio) => void;
  onFechar: () => void;
}

const CANAIS: CanalEnvio[] = ["chatwoot", "email"];

const ROTULO_OPCAO: Record<CanalEnvio, string> = {
  chatwoot: "WhatsApp pela caixa dedicada",
  email: "E-mail comercial@",
};

function nomeDoAlvo(alvo: AlvoEnvio): string {
  return alvo.tipo === "cotacao" ? alvo.nome : alvo.fornecedorNome;
}

function descricaoDoConteudo(alvo: AlvoEnvio): string {
  return alvo.tipo === "cotacao"
    ? "a lista de itens, o link para o fornecedor preencher e a planilha"
    : `o pedido ${alvo.numero} com o PDF`;
}

/**
 * Dialogo de confirmacao de envio (D-13, D-16, D-19). Nao tem campo de destinatario: o corpo leva so os canais,
 * `confirmar: true` e, depois de um JA_ENVIADO, `reenviar`. Os contatos do fornecedor sao lidos no servidor.
 */
export default function ConfirmarEnvio({ cotacaoId, alvo, canais, onEstado, onFechar }: ConfirmarEnvioProps) {
  const baseId = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const [escolhidos, setEscolhidos] = useState<Record<CanalEnvio, boolean>>(() => ({
    chatwoot: podeEnviarPor({ canalEstado: canais.chatwoot, fornecedor: alvo.fornecedor, canal: "chatwoot" }).ok,
    email: podeEnviarPor({ canalEstado: canais.email, fornecedor: alvo.fornecedor, canal: "email" }).ok,
  }));
  const [reenviar, setReenviar] = useState(false);
  const [mostrarReenviar, setMostrarReenviar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [linhas, setLinhas] = useState<string[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [jaEnviou, setJaEnviou] = useState(false);

  useEffect(() => {
    raiz.current?.focus();
  }, []);

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key === "Escape" && !enviando) onFechar();
    }
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [enviando, onFechar]);

  const permissoes: Record<CanalEnvio, { ok: boolean; motivo: string | null }> = {
    chatwoot: podeEnviarPor({ canalEstado: canais.chatwoot, fornecedor: alvo.fornecedor, canal: "chatwoot" }),
    email: podeEnviarPor({ canalEstado: canais.email, fornecedor: alvo.fornecedor, canal: "email" }),
  };
  const canaisMarcados = CANAIS.filter((c) => escolhidos[c] && permissoes[c].ok);

  async function confirmar() {
    if (enviando || canaisMarcados.length === 0) return;
    setErro(null);
    setLinhas([]);
    try {
      // Lanca quando a fila ja tem um envio em andamento: nada e enviado.
      onEstado("enviando");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Já existe um envio em andamento.");
      return;
    }
    setEnviando(true);
    let estado: EstadoEnvio = "erro";
    try {
      const caminho =
        alvo.tipo === "cotacao"
          ? `/${cotacaoId}/fornecedores/${alvo.fornecedorId}/enviar`
          : `/pedidos/${alvo.pedidoId}/enviar`;
      const corpo: { canais: CanalEnvio[]; confirmar: true; reenviar?: true } = { canais: canaisMarcados, confirmar: true };
      if (reenviar) corpo.reenviar = true;
      const r = await chamarApi<{ resultados?: ResultadoEnvioApi[]; codigo?: string }>(caminho, { method: "POST", json: corpo });
      if (r.ok && r.dados && Array.isArray(r.dados.resultados)) {
        const resultados = r.dados.resultados;
        setLinhas(resultados.flatMap((x) => textoResultadoEnvio(x)));
        if (resultados.some((x) => x.codigo === "JA_ENVIADO")) setMostrarReenviar(true);
        if (resultados.some((x) => x.status === "enviado")) {
          estado = "enviado";
          setJaEnviou(true);
        }
      } else {
        const codigo = (r.dados as { codigo?: unknown } | null)?.codigo;
        const codigoTexto = typeof codigo === "string" ? codigo : undefined;
        if (codigoTexto === "JA_ENVIADO") setMostrarReenviar(true);
        const base = r.status === 429 ? "Limite de envios por hora atingido." : rotuloErroEnvio(codigoTexto);
        const servidor = mensagemDoErro(r.dados, "");
        setErro(servidor !== "" && servidor !== base ? `${base} ${servidor}` : base);
      }
    } catch {
      setErro("Não foi possível enviar agora. Tente novamente.");
    } finally {
      setEnviando(false);
      onEstado(estado);
    }
  }

  const tituloId = `${baseId}-titulo`;
  const nome = nomeDoAlvo(alvo);
  return (
    <div className="pa-modal-backdrop">
      <div
        ref={raiz}
        tabIndex={-1}
        className="pa-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        style={{ width: "min(520px, calc(100vw - 24px))" }}
      >
        <div className="pa-modal-header">
          <h2 className="h6 mb-0" id={tituloId}>
            {alvo.tipo === "cotacao" ? "Enviar cotação" : `Enviar pedido ${alvo.numero}`}
          </h2>
        </div>
        <div className="pa-modal-body">
          <p className="mb-2">
            Você vai enviar {descricaoDoConteudo(alvo)} para <span className="fw-semibold">{nome}</span>
            {alvo.tipo === "cotacao" ? ` (${alvo.codigo})` : ""}.
          </p>
          <div className="small text-muted mb-2">Escolha os canais. O envio só acontece quando você clicar em Confirmar envio.</div>
          <div className="d-flex flex-column gap-2">
            {CANAIS.map((canal) => {
              const permissao = permissoes[canal];
              return (
                <div key={canal}>
                  <label className="d-flex align-items-center gap-2">
                    <input
                      type="checkbox"
                      checked={escolhidos[canal] && permissao.ok}
                      disabled={!permissao.ok || enviando || jaEnviou}
                      onChange={(e) => setEscolhidos((atual) => ({ ...atual, [canal]: e.target.checked }))}
                    />
                    <span>{ROTULO_OPCAO[canal]}</span>
                  </label>
                  {!permissao.ok ? <div className="small text-muted ms-4">{permissao.motivo}</div> : null}
                </div>
              );
            })}
          </div>
          {mostrarReenviar && !jaEnviou ? (
            <label className="d-flex align-items-center gap-2 mt-3">
              <input
                type="checkbox"
                checked={reenviar}
                disabled={enviando}
                onChange={(e) => setReenviar(e.target.checked)}
              />
              <span>Reenviar (já foi enviado antes por este canal)</span>
            </label>
          ) : null}
          {linhas.length > 0 ? (
            <ul className="small mt-3 mb-0" role="status">
              {linhas.map((linha, i) => (
                <li key={`${i}-${linha}`}>{linha}</li>
              ))}
            </ul>
          ) : null}
          {erro ? (
            <div className="small mt-3" role="alert" style={{ color: "var(--pa-danger-text)" }}>
              {erro}
            </div>
          ) : null}
          {canaisMarcados.length === 0 && !jaEnviou ? (
            <div className="small text-muted mt-3">Marque ao menos um canal disponível para enviar.</div>
          ) : null}
        </div>
        <div className="pa-modal-footer">
          <button type="button" className="btn btn-sm btn-outline-secondary" disabled={enviando} onClick={onFechar}>
            {jaEnviou || linhas.length > 0 || erro ? "Fechar" : "Cancelar"}
          </button>
          {!jaEnviou ? (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={enviando || canaisMarcados.length === 0}
              onClick={() => void confirmar()}
            >
              {enviando ? "Enviando..." : "Confirmar envio"}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
