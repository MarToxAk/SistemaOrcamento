"use client";

import { useState } from "react";
import { chamarApi } from "../_shared/api";
import { montarEscolhasManuais, podeGerarPedidos } from "../_shared/comparacao";
import { baixarArquivo } from "../_shared/download";
import { dataCurta, mensagemDoErro } from "../_shared/regras";
import type { PedidoResumo, ResultadoGerarPedidos } from "../_shared/tipos-comparacao";
import { formatarDinheiro } from "../../propostas/_shared/formatadores";
import type { ModoPedido } from "./comparacao-tabela";

export interface PedidosPainelProps {
  cotacaoId: string;
  statusCotacao: string;
  /** Quantas ofertas aceitas existem na comparacao (contagem do servidor, nao dinheiro). */
  respostasAceitas: number;
  modo: ModoPedido;
  onModo: (modo: ModoPedido) => void;
  /** Escolha manual: codigo do item para codigo do fornecedor. */
  selecao: Readonly<Record<string, string | null | undefined>>;
  pedidos: PedidoResumo[];
  /** Busca comparacao e pedidos de novo no servidor. */
  onRecarregar: () => Promise<void>;
}

/** Pedidos de compra da cotacao: gerar (otimizada ou por item), baixar o PDF, cancelar e ir para o envio. */
export default function PedidosPainel({
  cotacaoId,
  statusCotacao,
  respostasAceitas,
  modo,
  onModo,
  selecao,
  pedidos,
  onRecarregar,
}: PedidosPainelProps) {
  const [gerando, setGerando] = useState(false);
  const [acaoId, setAcaoId] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const permissao = podeGerarPedidos({ statusCotacao, respostasAceitas });
  const escolhas = montarEscolhasManuais(selecao);
  const semEscolha = modo === "manual" && escolhas.length === 0;
  const motivoBloqueio = permissao.ok ? (semEscolha ? "Escolha o fornecedor de pelo menos um item." : null) : permissao.motivo;
  const ocupado = gerando || acaoId !== null;

  async function gerar() {
    if (ocupado || motivoBloqueio !== null) return;
    setGerando(true);
    setErro(null);
    setAviso(null);
    try {
      const corpo = modo === "otimizada" ? { modo: "otimizada" } : { modo: "manual", escolhas };
      const r = await chamarApi<ResultadoGerarPedidos>(`/${cotacaoId}/pedidos`, { method: "POST", json: corpo });
      if (!r.ok || !r.dados) {
        setErro(mensagemDoErro(r.dados, "Não foi possível gerar os pedidos."));
        return;
      }
      const partes: string[] = [];
      if (r.dados.pedidos.length > 0) {
        partes.push(`Pedidos gerados: ${r.dados.pedidos.map((p) => p.numero).join(", ")}.`);
      } else {
        partes.push("Nenhum pedido novo foi gerado.");
      }
      if (r.dados.itensSemOferta.length > 0) {
        partes.push(`Itens que ninguém cotou: ${r.dados.itensSemOferta.join(", ")}.`);
      }
      if (r.dados.jaEmPedido.length > 0) {
        partes.push(`Itens que já estavam em outro pedido: ${r.dados.jaEmPedido.join(", ")}.`);
      }
      setAviso(partes.join(" "));
      await onRecarregar();
    } catch {
      setErro("Não foi possível gerar os pedidos.");
    } finally {
      setGerando(false);
    }
  }

  async function baixar(pedido: PedidoResumo) {
    if (ocupado) return;
    setAcaoId(pedido.id);
    setErro(null);
    try {
      const r = await baixarArquivo(`/pedidos/${pedido.id}/pdf`, `${pedido.numero}.pdf`);
      if (!r.ok) setErro(r.erro);
    } finally {
      setAcaoId(null);
    }
  }

  async function cancelar(pedido: PedidoResumo) {
    if (ocupado) return;
    if (!window.confirm(`Cancelar o pedido ${pedido.numero}? Os itens ficam disponíveis para um novo pedido.`)) return;
    setAcaoId(pedido.id);
    setErro(null);
    setAviso(null);
    try {
      const r = await chamarApi(`/pedidos/${pedido.id}/cancelar`, { method: "POST", json: {} });
      if (!r.ok) {
        setErro(mensagemDoErro(r.dados, "Não foi possível cancelar o pedido."));
        return;
      }
      setAviso(`Pedido ${pedido.numero} cancelado.`);
      await onRecarregar();
    } catch {
      setErro("Não foi possível cancelar o pedido.");
    } finally {
      setAcaoId(null);
    }
  }

  return (
    <div className="pa-card mb-3">
      <div className="pa-card-header">
        <span className="fw-semibold">Pedidos de compra</span>
        <span className="pa-card-header-count">({pedidos.length})</span>
      </div>
      <div className="pa-card-body">
        <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
          <div className="pa-seg" role="group" aria-label="Como gerar os pedidos">
            <button
              type="button"
              className={`pa-seg-btn${modo === "otimizada" ? " pa-seg-btn-active" : ""}`}
              aria-pressed={modo === "otimizada"}
              disabled={ocupado}
              onClick={() => onModo("otimizada")}
            >
              Compra otimizada
            </button>
            <button
              type="button"
              className={`pa-seg-btn${modo === "manual" ? " pa-seg-btn-active" : ""}`}
              aria-pressed={modo === "manual"}
              disabled={ocupado}
              onClick={() => onModo("manual")}
            >
              Escolher por item
            </button>
          </div>
          <button
            type="button"
            className="pa-btn-accent"
            disabled={ocupado || motivoBloqueio !== null}
            title={motivoBloqueio ?? undefined}
            onClick={() => void gerar()}
          >
            {gerando ? "Gerando..." : "Gerar pedidos"}
          </button>
        </div>
        {motivoBloqueio ? <div className="small text-muted mb-2">{motivoBloqueio}</div> : null}
        <div className="small text-muted mb-2">
          {modo === "otimizada"
            ? "Um pedido por fornecedor, com os itens em que ele tem o menor preço."
            : "Um pedido por fornecedor escolhido, só com os itens marcados na tabela acima."}{" "}
          O pedido leva apenas os itens, as quantidades, os preços e os dados da loja.
        </div>
        {erro ? (
          <div className="small mb-2" role="alert" style={{ color: "var(--pa-danger-text)" }}>
            {erro}
          </div>
        ) : null}
        {aviso ? (
          <div className="small mb-2" role="status">
            {aviso}
          </div>
        ) : null}

        {pedidos.length === 0 ? (
          <div className="pa-empty">
            <span>Nenhum pedido gerado ainda.</span>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="pa-table">
              <thead>
                <tr>
                  <th>Pedido</th>
                  <th>Fornecedor</th>
                  <th>Itens</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th>Criado em</th>
                  <th aria-label="Ações" />
                </tr>
              </thead>
              <tbody>
                {pedidos.map((p) => {
                  const cancelado = p.canceladoEm !== null;
                  return (
                    <tr key={p.id}>
                      <td className="fw-semibold text-nowrap">{p.numero}</td>
                      <td>
                        <span className="text-nowrap text-muted">{p.fornecedorCodigo}</span> {p.fornecedorNome}
                      </td>
                      <td>{p.totalItens}</td>
                      <td className="text-nowrap">{formatarDinheiro(p.total)}</td>
                      <td>
                        <span className={`pa-pill pa-pill-${cancelado ? "danger" : "success"}`}>
                          {cancelado ? "Cancelado" : "Ativo"}
                        </span>
                      </td>
                      <td className="text-nowrap">{dataCurta(p.criadoEm)}</td>
                      <td>
                        <div className="d-flex flex-wrap gap-1 justify-content-end">
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            disabled={ocupado}
                            onClick={() => void baixar(p)}
                          >
                            {acaoId === p.id ? "Aguarde..." : "Baixar PDF"}
                          </button>
                          {!cancelado ? (
                            <>
                              <a className="btn btn-sm btn-outline-secondary" href={`/cotacoes/${cotacaoId}/envio`}>
                                Enviar
                              </a>
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-danger"
                                disabled={ocupado}
                                onClick={() => void cancelar(p)}
                              >
                                Cancelar
                              </button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
