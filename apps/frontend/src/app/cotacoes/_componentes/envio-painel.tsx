"use client";

import { useRef, useState } from "react";
import {
  concluirEnvioFila,
  iniciarEnvioFila,
  pararFila,
  podeEnviarCotacao,
  podeEnviarPedido,
  podeEnviarPor,
  proximaFila,
  rotuloCanal,
  rotuloErroEnvio,
} from "../_shared/comparacao";
import { dataCurta } from "../_shared/regras";
import type {
  CanaisApi,
  CanalEstadoApi,
  EntradaFila,
  EnvioLinha,
  FornecedorCanal,
  PedidoResumo,
} from "../_shared/tipos-comparacao";
import ConfirmarEnvio from "./confirmar-envio";
import type { AlvoEnvio, EstadoEnvio } from "./confirmar-envio";

export interface EnvioPainelProps {
  cotacaoId: string;
  statusCotacao: string;
  canais: CanaisApi;
  envios: EnvioLinha[];
  pedidos: PedidoResumo[];
  /** Nome de cada fornecedor da cotacao pelo id (o payload de canais traz so codigo e booleanos). */
  nomes: Readonly<Record<string, string>>;
  /** Busca canais, envios e pedidos de novo no servidor. */
  onRecarregar: () => Promise<void>;
}

const ROTULO_FILA: Record<EntradaFila["estado"], string> = {
  aguardando: "Aguardando",
  enviando: "Enviando",
  enviado: "Enviado",
  erro: "Erro",
  cancelado: "Cancelado",
};

const PILL_FILA: Record<EntradaFila["estado"], string> = {
  aguardando: "secondary",
  enviando: "warning",
  enviado: "success",
  erro: "danger",
  cancelado: "secondary",
};

function EstadoCanal({ titulo, estado }: { titulo: string; estado: CanalEstadoApi }) {
  return (
    <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
      <span className="fw-semibold">{titulo}</span>
      <span className={`pa-pill pa-pill-${estado.ativo ? "success" : "danger"}`}>{estado.ativo ? "Ativo" : "Desligado"}</span>
      {!estado.ativo ? <span className="small text-muted">{estado.motivo}</span> : null}
    </div>
  );
}

function Selo({ ok, ligado, desligado }: { ok: boolean; ligado: string; desligado: string }) {
  return <span className={`pa-pill pa-pill-${ok ? "success" : "secondary"}`}>{ok ? ligado : desligado}</span>;
}

function UltimoEnvio({ f }: { f: FornecedorCanal }) {
  const wa = f.enviadoChatwootEm ? dataCurta(f.enviadoChatwootEm) : "";
  const em = f.enviadoEmailEm ? dataCurta(f.enviadoEmailEm) : "";
  if (!wa && !em) return <span className="text-muted">Nunca enviado</span>;
  return (
    <div className="small">
      {wa ? <div>WhatsApp: {wa}</div> : null}
      {em ? <div>E-mail: {em}</div> : null}
    </div>
  );
}

/**
 * Etapa Envio: estado dos canais, envio um fornecedor por vez com confirmacao, fila que pede uma confirmacao por
 * fornecedor, envio de pedidos e historico (D-13, D-15, D-16, D-19). Nada e enviado sem um clique em "Confirmar
 * envio" no dialogo; nunca ha duas requisicoes ao mesmo tempo.
 */
export default function EnvioPainel({ cotacaoId, statusCotacao, canais, envios, pedidos, nomes, onRecarregar }: EnvioPainelProps) {
  const [alvo, setAlvo] = useState<AlvoEnvio | null>(null);
  const [selecionados, setSelecionados] = useState<ReadonlySet<string>>(new Set());
  const [fila, setFila] = useState<EntradaFila[]>([]);
  // A ref e a fonte da verdade da fila: a checagem de "ja ha um envio" precisa ser sincrona.
  const filaRef = useRef<EntradaFila[]>([]);

  function trocarFila(nova: EntradaFila[]) {
    filaRef.current = nova;
    setFila(nova);
  }

  const permissaoCotacao = podeEnviarCotacao(statusCotacao);
  const permissaoPedido = podeEnviarPedido(statusCotacao);
  const nomeDe = (f: FornecedorCanal) => nomes[f.id] ?? f.codigo;
  const pedidosAtivos = pedidos.filter((p) => p.canceladoEm === null);
  const proximo = proximaFila(fila);
  const filaAtiva = fila.some((e) => e.estado === "aguardando" || e.estado === "enviando");
  const algumCanalLivre = (f: FornecedorCanal) =>
    podeEnviarPor({ canalEstado: canais.chatwoot, fornecedor: f, canal: "chatwoot" }).ok ||
    podeEnviarPor({ canalEstado: canais.email, fornecedor: f, canal: "email" }).ok;

  function abrirCotacao(f: FornecedorCanal) {
    setAlvo({ tipo: "cotacao", fornecedorId: f.id, codigo: f.codigo, nome: nomeDe(f), fornecedor: f });
  }

  function abrirPedido(p: PedidoResumo) {
    const f = canais.fornecedores.find((x) => x.codigo === p.fornecedorCodigo) ?? null;
    setAlvo({ tipo: "pedido", pedidoId: p.id, numero: p.numero, fornecedorNome: p.fornecedorNome, fornecedor: f });
  }

  function alternar(id: string) {
    setSelecionados((atual) => {
      const nova = new Set(atual);
      if (nova.has(id)) nova.delete(id);
      else nova.add(id);
      return nova;
    });
  }

  function iniciarFila() {
    if (filaAtiva || !permissaoCotacao.ok) return;
    const escolhidos = canais.fornecedores.filter((f) => selecionados.has(f.id) && algumCanalLivre(f));
    if (escolhidos.length === 0) return;
    const nova: EntradaFila[] = escolhidos.map((f) => ({
      fornecedorId: f.id,
      codigo: f.codigo,
      nome: nomeDe(f),
      estado: "aguardando",
    }));
    trocarFila(nova);
    setSelecionados(new Set());
    // So abre a confirmacao do primeiro: cada fornecedor seguinte pede a sua propria.
    abrirCotacao(escolhidos[0]);
  }

  function abrirProximo() {
    if (!proximo) return;
    const f = canais.fornecedores.find((x) => x.id === proximo.fornecedorId);
    if (f) abrirCotacao(f);
  }

  /** Atualiza a fila a cada mudanca do envio; para "enviando" LANCA se ja houver outro envio em andamento. */
  function aoEstadoEnvio(estado: EstadoEnvio) {
    if (!alvo || alvo.tipo !== "cotacao") {
      if (estado !== "enviando") void onRecarregar();
      return;
    }
    const fornecedorId = alvo.fornecedorId;
    const atual = filaRef.current;
    if (atual.some((e) => e.fornecedorId === fornecedorId)) {
      if (estado === "enviando") {
        // Repetir um fornecedor que deu erro (por exemplo marcando Reenviar) volta a aguardar antes de iniciar.
        const base: EntradaFila[] = atual.map((e) =>
          e.fornecedorId === fornecedorId && e.estado === "erro" ? { ...e, estado: "aguardando" } : e,
        );
        trocarFila(iniciarEnvioFila(base, fornecedorId));
      } else {
        trocarFila(concluirEnvioFila(atual, fornecedorId, estado));
      }
    }
    if (estado !== "enviando") void onRecarregar();
  }

  return (
    <>
      <div className="pa-card mb-3">
        <div className="pa-card-header">
          <span className="fw-semibold">Canais</span>
        </div>
        <div className="pa-card-body">
          <EstadoCanal titulo="WhatsApp (caixa de fornecedores)" estado={canais.chatwoot} />
          <EstadoCanal titulo="E-mail (comercial@)" estado={canais.email} />
          <div className="small text-muted mt-1">
            O link enviado ao fornecedor vale {canais.linkValidadeDias} {canais.linkValidadeDias === 1 ? "dia" : "dias"}.
          </div>
        </div>
      </div>

      <div className="pa-card mb-3">
        <div className="pa-card-header">
          <span className="fw-semibold">Fornecedores</span>
          <span className="pa-card-header-count">({canais.fornecedores.length})</span>
        </div>
        <div className="pa-card-body">
          {!permissaoCotacao.ok ? (
            <div className="small mb-2" role="status" style={{ color: "var(--pa-danger-text)" }}>
              {permissaoCotacao.motivo}
            </div>
          ) : null}
          <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={!permissaoCotacao.ok || filaAtiva || selecionados.size === 0 || alvo !== null}
              onClick={iniciarFila}
            >
              Enviar para os selecionados
            </button>
            <span className="small text-muted">
              Cada fornecedor pede a sua confirmação; nada é enviado sozinho nem ao mesmo tempo.
            </span>
          </div>

          {fila.length > 0 ? (
            <div className="mb-3" aria-label="Fila de envio">
              <div className="fw-semibold small mb-1">Fila de envio</div>
              <ul className="list-unstyled mb-2">
                {fila.map((e) => (
                  <li key={e.fornecedorId} className="d-flex align-items-center gap-2 small">
                    <span className={`pa-pill pa-pill-${PILL_FILA[e.estado]}`}>{ROTULO_FILA[e.estado]}</span>
                    <span>
                      {e.codigo} {e.nome}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="d-flex flex-wrap gap-2">
                {proximo ? (
                  <button type="button" className="btn btn-sm btn-primary" disabled={alvo !== null} onClick={abrirProximo}>
                    Confirmar o envio para {proximo.nome}
                  </button>
                ) : null}
                {filaAtiva ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-danger"
                    disabled={fila.some((e) => e.estado === "enviando")}
                    onClick={() => trocarFila(pararFila(filaRef.current))}
                  >
                    Parar fila
                  </button>
                ) : (
                  <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => trocarFila([])}>
                    Limpar fila
                  </button>
                )}
              </div>
            </div>
          ) : null}

          {canais.fornecedores.length === 0 ? (
            <div className="pa-empty">
              <span>Esta cotação ainda não tem fornecedores.</span>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="pa-table">
                <thead>
                  <tr>
                    <th aria-label="Selecionar" />
                    <th>Fornecedor</th>
                    <th>Contatos</th>
                    <th>Último envio</th>
                    <th aria-label="Ações" />
                  </tr>
                </thead>
                <tbody>
                  {canais.fornecedores.map((f) => {
                    const livre = algumCanalLivre(f);
                    return (
                      <tr key={f.id}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Selecionar ${nomeDe(f)}`}
                            checked={selecionados.has(f.id)}
                            disabled={!livre || !permissaoCotacao.ok || filaAtiva}
                            title={livre ? undefined : "Nenhum canal disponível para este fornecedor"}
                            onChange={() => alternar(f.id)}
                          />
                        </td>
                        <td>
                          <span className="text-nowrap text-muted">{f.codigo}</span> {nomeDe(f)}
                        </td>
                        <td>
                          <div className="d-flex flex-wrap gap-1">
                            <Selo ok={f.whatsappValido} ligado="WhatsApp válido" desligado="Sem WhatsApp" />
                            <Selo ok={f.emailValido} ligado="E-mail válido" desligado="Sem e-mail" />
                            <Selo ok={f.linkAtivo} ligado="Link ativo" desligado="Sem link ativo" />
                          </div>
                        </td>
                        <td>
                          <UltimoEnvio f={f} />
                        </td>
                        <td className="text-end">
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            disabled={!permissaoCotacao.ok || !livre || alvo !== null || fila.some((e) => e.estado === "enviando")}
                            title={permissaoCotacao.motivo ?? (livre ? undefined : "Nenhum canal disponível para este fornecedor")}
                            onClick={() => abrirCotacao(f)}
                          >
                            Enviar
                          </button>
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

      <div className="pa-card mb-3">
        <div className="pa-card-header">
          <span className="fw-semibold">Pedidos de compra</span>
          <span className="pa-card-header-count">({pedidosAtivos.length})</span>
        </div>
        <div className="pa-card-body">
          {!permissaoPedido.ok ? (
            <div className="small mb-2" role="status" style={{ color: "var(--pa-danger-text)" }}>
              {permissaoPedido.motivo}
            </div>
          ) : null}
          {pedidosAtivos.length === 0 ? (
            <div className="pa-empty">
              <span>Nenhum pedido ativo. Gere os pedidos na etapa Comparação.</span>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="pa-table">
                <thead>
                  <tr>
                    <th>Pedido</th>
                    <th>Fornecedor</th>
                    <th aria-label="Ações" />
                  </tr>
                </thead>
                <tbody>
                  {pedidosAtivos.map((p) => (
                    <tr key={p.id}>
                      <td className="fw-semibold text-nowrap">{p.numero}</td>
                      <td>
                        <span className="text-nowrap text-muted">{p.fornecedorCodigo}</span> {p.fornecedorNome}
                      </td>
                      <td className="text-end">
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary"
                          disabled={!permissaoPedido.ok || alvo !== null}
                          title={permissaoPedido.motivo ?? undefined}
                          onClick={() => abrirPedido(p)}
                        >
                          Enviar pedido
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="pa-card mb-3">
        <div className="pa-card-header">
          <span className="fw-semibold">Histórico de envios</span>
          <span className="pa-card-header-count">({envios.length})</span>
        </div>
        <div className="pa-card-body">
          {envios.length === 0 ? (
            <div className="pa-empty">
              <span>Nenhum envio feito ainda.</span>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="pa-table">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Tipo</th>
                    <th>Fornecedor</th>
                    <th>Canal</th>
                    <th>Status</th>
                    <th>Detalhe</th>
                  </tr>
                </thead>
                <tbody>
                  {envios.map((e) => {
                    const erro = e.status === "erro";
                    return (
                      <tr key={e.id}>
                        <td className="text-nowrap">{dataCurta(e.criadoEm)}</td>
                        <td>{e.tipo === "pedido" ? `Pedido ${e.pedidoNumero ?? ""}`.trim() : "Cotação"}</td>
                        <td>{e.fornecedorCodigo ?? "—"}</td>
                        <td>{rotuloCanal(e.canal)}</td>
                        <td>
                          <span className={`pa-pill pa-pill-${e.status === "enviado" ? "success" : erro ? "danger" : "secondary"}`}>
                            {e.status === "enviado" ? "Enviado" : erro ? "Erro" : e.status}
                          </span>
                        </td>
                        <td className="small">{erro || e.erroCodigo ? rotuloErroEnvio(e.erroCodigo) : ""}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {alvo ? (
        <ConfirmarEnvio
          key={alvo.tipo === "cotacao" ? `c-${alvo.fornecedorId}` : `p-${alvo.pedidoId}`}
          cotacaoId={cotacaoId}
          alvo={alvo}
          canais={canais}
          onEstado={aoEstadoEnvio}
          onFechar={() => setAlvo(null)}
        />
      ) : null}
    </>
  );
}
