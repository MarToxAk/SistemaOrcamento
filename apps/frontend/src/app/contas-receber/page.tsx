"use client";

import { Suspense, useEffect, useState } from "react";
import PasswordGate from "@/components/password-gate";
import AdminShell from "./admin-shell";
import ClienteAutocomplete from "./cliente-autocomplete";
import { ResumoBoletos } from "./_componentes/boletos-consolidados";
import SeletorOrdenacao, { ThOrdenavel } from "./_componentes/seletor-ordenacao";
import RecursosBootstrap from "./_shared/recursos-bootstrap";
import { lerOpcao, lerTexto } from "./_shared/filtros-url";
import { formatBRL, formatDate, formatPercent } from "./_shared/formatadores";
import {
  normalizarResumoSemNota,
  semNotaDoCliente,
  urlClienteSemNota,
} from "./_shared/notas-titulo-util";
import { useFiltrosUrl } from "./_shared/use-filtros-url";
import {
  CONFIG_CLIENTES,
  lerOrdenacao,
  ordenacaoParaUrl,
  ordenarClientes,
  type Ordenacao,
  type OrdemClientes,
} from "./_shared/ordenacao";

interface DashboardSummary {
  total_a_receber: number;
  total_atrasado: number;
  total_clientes_devedores: number;
  total_recebido_mes: number;
  taxa_inadimplencia: number;
  aging: {
    d1_30: number;
    d31_60: number;
    d61_90: number;
    d90_mais: number;
  };
  a_vencer: {
    d7: number;
    d15: number;
    d30: number;
  };
}

interface ClienteDevedor {
  idcliente: number;
  nome_cliente: string;
  telefone_completo: string | null;
  emailcliente: string | null;
  emailcobrancacliente: string | null;
  limitecredito: number;
  bloqueaprazo: string | null;
  total_devido: number;
  total_atrasado: number;
  titulos_pendentes: number;
  maior_atraso_dias: number | null;
  // total já pago (histórico do Athos), Fase 48; null se o cálculo falhou
  total_pago?: number | null;
}

interface TopItemVendido {
  idproduto: number;
  descricao: string;
  quantidade: number;
  valorTotal: number;
  compras: number;
}

interface ClienteInativo {
  idcliente: number;
  nome_cliente: string;
  telefone_completo: string | null;
  emailcliente: string | null;
  ultimoPedido: string | null;
  diasInativo: number | null;
  totalPedidos: number;
}

interface IndicadoresContasReceber {
  topProduto: TopItemVendido | null;
  topServico: TopItemVendido | null;
  clientesInativos: ClienteInativo[];
  totalClientesInativos: number;
  truncado: boolean;
}

function getDiasInativoPillClass(diasInativo: number | null): string {
  if (diasInativo === null) return "pa-pill pa-pill-secondary";
  if (diasInativo > 365) return "pa-pill pa-pill-danger";
  return "pa-pill pa-pill-warning";
}


function getBadgeClass(maior_atraso_dias: number | null): string {
  if (maior_atraso_dias === null || maior_atraso_dias === 0) return "badge bg-success";
  if (maior_atraso_dias <= 30) return "badge bg-warning text-dark";
  if (maior_atraso_dias <= 90) return "badge bg-orange text-white";
  return "badge bg-danger";
}

function getBadgeLabel(dias: number | null): string {
  if (dias === null || dias === 0) return "Em dia";
  return `${dias}d atraso`;
}

type StatusFiltro = "AVC" | "VEN" | "REC" | "CAN" | "";

const STATUS_PERMITIDOS: readonly StatusFiltro[] = ["", "AVC", "VEN", "REC", "CAN"];

const STATUS_OPTIONS: { value: StatusFiltro; label: string; cls: string }[] = [
  { value: "",    label: "Todos (abertos)", cls: "btn-outline-secondary" },
  { value: "AVC", label: "A Vencer",        cls: "btn-outline-info"      },
  { value: "VEN", label: "Vencidos",        cls: "btn-outline-danger"    },
  { value: "REC", label: "Recebidos",       cls: "btn-outline-success"   },
  { value: "CAN", label: "Cancelados",      cls: "btn-outline-dark"      },
];

export default function ContasReceberPage() {
  return (
    <PasswordGate title="Contas a Receber" description="Esta area exibe dados financeiros de clientes. Digite a senha de configuracoes para continuar.">
      <Suspense
        fallback={
          <div className="text-center py-5">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">Carregando...</span>
            </div>
          </div>
        }
      >
        <ContasReceberDashboard />
      </Suspense>
    </PasswordGate>
  );
}

function ContasReceberDashboard() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [clientes, setClientes] = useState<ClienteDevedor[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState("");
  const { obter, definir } = useFiltrosUrl();
  const statusFiltro = lerOpcao<StatusFiltro>(obter("status"), STATUS_PERMITIDOS, "");
  const [busca, setBusca] = useState(() => lerTexto(obter("busca")));
  const ordenacao = lerOrdenacao(obter("ordem"), obter("dir"), CONFIG_CLIENTES);

  const [indicadores, setIndicadores] = useState<IndicadoresContasReceber | null>(null);
  const [loadingIndicadores, setLoadingIndicadores] = useState(true);
  const [erroIndicadores, setErroIndicadores] = useState("");

  async function fetchIndicadores() {
    setLoadingIndicadores(true);
    setErroIndicadores("");
    try {
      const res = await fetch("/api/athos/contas-receber/dashboard/indicadores", { cache: "no-store" });
      if (!res.ok) {
        throw new Error("Erro ao carregar indicadores de contas a receber.");
      }
      const data = (await res.json()) as IndicadoresContasReceber;
      setIndicadores(data);
    } catch {
      setErroIndicadores("Erro ao carregar indicadores de contas a receber.");
    } finally {
      setLoadingIndicadores(false);
    }
  }

  useEffect(() => {
    void fetchIndicadores();
  }, []);

  // Fase 59 (D-12): titulos em aberto sem nota fiscal por cliente. Falha = sem selo; a pagina nao depende disso.
  const [resumoSemNota, setResumoSemNota] = useState(() => normalizarResumoSemNota(null));
  useEffect(() => {
    let ignorar = false;
    (async () => {
      try {
        const res = await fetch("/api/cobranca/notas/sem-nota/resumo", { cache: "no-store" });
        if (!res.ok) return;
        const resumo = normalizarResumoSemNota(await res.json());
        if (!ignorar) setResumoSemNota(resumo);
      } catch {
        /* silently ignore */
      }
    })();
    return () => {
      ignorar = true;
    };
  }, []);

  async function fetchDashboard(status: StatusFiltro = statusFiltro) {
    setLoading(true);
    setErro("");
    try {
      const qs = status ? `?status=${status}` : "";
      const res = await fetch(`/api/athos/contas-receber/dashboard${qs}`, { cache: "no-store" });
      if (!res.ok) {
        throw new Error("Erro ao carregar dashboard de contas a receber.");
      }
      const data = (await res.json()) as { summary: DashboardSummary; clientes: ClienteDevedor[] };
      setSummary(data.summary);
      setClientes(data.clientes);
    } catch {
      setErro("Erro ao carregar dashboard de contas a receber.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchDashboard(statusFiltro);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFiltro]);

  function alterarBusca(texto: string) {
    setBusca(texto);
    definir({ busca: lerTexto(texto) || null });
  }

  function mudarOrdenacao(nova: Ordenacao<OrdemClientes>) {
    definir(ordenacaoParaUrl(nova, CONFIG_CLIENTES));
  }

  const buscaNormalizada = busca.trim().toLowerCase();
  const clientesFiltrados = buscaNormalizada
    ? clientes.filter(
        (c) =>
          c.nome_cliente.toLowerCase().includes(buscaNormalizada) ||
          String(c.idcliente).includes(buscaNormalizada),
      )
    : clientes;

  const clientesOrdenados = ordenarClientes(clientesFiltrados, ordenacao);

  return (
    <>
      <RecursosBootstrap />

      <AdminShell
        activeHref="/contas-receber"
        title="Contas a Receber"
        subtitle="Monitoramento de inadimplência"
        actions={
          <>
            <ClienteAutocomplete
              clientes={clientes}
              valor={busca}
              onValorChange={alterarBusca}
              onSelecionar={(id) => {
                window.location.href = `/contas-receber/${Number(id)}`;
              }}
            />
            <div className="pa-seg">
              {STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`pa-seg-btn${statusFiltro === opt.value ? " pa-seg-btn-active" : ""}`}
                  onClick={() => definir({ status: opt.value || null })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="pa-icon-btn"
              onClick={() => void fetchDashboard(statusFiltro)}
              title="Atualizar"
            >
              <i className="bi bi-arrow-clockwise" />
            </button>
          </>
        }
      >
        <ResumoBoletos />

        {loading ? (
          <div className="text-center py-5">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">Carregando...</span>
            </div>
          </div>
        ) : erro ? (
          <div className="alert alert-danger">{erro}</div>
        ) : (
          <>
            {/* SEÇÃO 1 — Fileira 1: resumo (D-02) */}
            {summary && (
              <div className="pa-stat-grid">
                <div className="pa-card pa-stat">
                  <div className="pa-stat-icon">
                    <i className="bi bi-cash-stack" />
                  </div>
                  <div className="pa-stat-body">
                    <p className="pa-stat-label">Total a Receber</p>
                    <h4 className="pa-stat-value pa-stat-value-accent">{formatBRL(summary.total_a_receber)}</h4>
                  </div>
                </div>
                <div className="pa-card pa-stat">
                  <div className="pa-stat-icon">
                    <i className="bi bi-exclamation-triangle-fill" />
                  </div>
                  <div className="pa-stat-body">
                    <p className="pa-stat-label">Inadimplência Ativa</p>
                    <h4 className="pa-stat-value pa-stat-value-danger">{formatBRL(summary.total_atrasado)}</h4>
                  </div>
                </div>
                <div className="pa-card pa-stat">
                  <div className="pa-stat-icon">
                    <i className="bi bi-graph-up-arrow" />
                  </div>
                  <div className="pa-stat-body">
                    <p className="pa-stat-label">Recebido no Mês</p>
                    <h4 className="pa-stat-value pa-stat-value-success">{formatBRL(summary.total_recebido_mes)}</h4>
                  </div>
                </div>
                <div className="pa-card pa-stat">
                  <div className="pa-stat-icon">
                    <i className="bi bi-percent" />
                  </div>
                  <div className="pa-stat-body">
                    <p className="pa-stat-label">Taxa de Inadimplência</p>
                    <h4 className="pa-stat-value pa-stat-value-text">{formatPercent(summary.taxa_inadimplencia)}</h4>
                    <small className="text-muted">
                      {summary.total_clientes_devedores} cliente(s) com título em aberto
                    </small>
                  </div>
                </div>
              </div>
            )}

            {/* SEÇÃO 1B — Fileira 2: aging da inadimplência (D-07) */}
            {summary && (
              <div className="mb-4">
                <p className="small text-muted fw-bold mb-2">Inadimplência por faixa</p>
                <div className="pa-aging-grid">
                  <div className="pa-card pa-aging-card pa-aging-1">
                    <span className="text-muted small">1-30 dias</span>
                    <div className="fw-bold">{formatBRL(summary.aging.d1_30)}</div>
                  </div>
                  <div className="pa-card pa-aging-card pa-aging-2">
                    <span className="text-muted small">31-60 dias</span>
                    <div className="fw-bold">{formatBRL(summary.aging.d31_60)}</div>
                  </div>
                  <div className="pa-card pa-aging-card pa-aging-3">
                    <span className="text-muted small">61-90 dias</span>
                    <div className="fw-bold">{formatBRL(summary.aging.d61_90)}</div>
                  </div>
                  <div className="pa-card pa-aging-card pa-aging-4">
                    <span className="text-muted small">Mais de 90 dias</span>
                    <div className="fw-bold">{formatBRL(summary.aging.d90_mais)}</div>
                  </div>
                </div>
              </div>
            )}

            {/* SEÇÃO 1C — Fileira 3: próximos vencimentos (D-09) */}
            {summary && (
              <div className="mb-4">
                <p className="small text-muted fw-bold mb-2">A vencer</p>
                <div className="pa-vencer-grid">
                  <div className="pa-card pa-vencer-card">
                    <p className="text-muted small mb-1">
                      <i className="bi bi-calendar-event pa-icon-muted me-1" />Próximos 7 dias
                    </p>
                    <div className="fw-bold">{formatBRL(summary.a_vencer.d7)}</div>
                    <small className="text-muted">Acumulado a partir de hoje</small>
                  </div>
                  <div className="pa-card pa-vencer-card">
                    <p className="text-muted small mb-1">
                      <i className="bi bi-calendar-event pa-icon-muted me-1" />Próximos 15 dias
                    </p>
                    <div className="fw-bold">{formatBRL(summary.a_vencer.d15)}</div>
                    <small className="text-muted">Acumulado a partir de hoje</small>
                  </div>
                  <div className="pa-card pa-vencer-card">
                    <p className="text-muted small mb-1">
                      <i className="bi bi-calendar-event pa-icon-muted me-1" />Próximos 30 dias
                    </p>
                    <div className="fw-bold">{formatBRL(summary.a_vencer.d30)}</div>
                    <small className="text-muted">Acumulado a partir de hoje</small>
                  </div>
                </div>
              </div>
            )}

            {/* SEÇÃO 2 — Tabela de clientes */}
            {clientes.length === 0 ? (
              <div className="alert alert-info">
                <i className="bi bi-info-circle me-2" />Nenhum cliente com contas em aberto.
              </div>
            ) : clientesFiltrados.length === 0 ? (
              <div className="alert alert-info">
                <i className="bi bi-info-circle me-2" />Nenhum cliente encontrado para &quot;{busca}&quot;.
              </div>
            ) : (
              <div className="pa-card">
                <div className="pa-card-header">
                  <div>
                    <strong>Clientes</strong>
                    <span className="pa-card-header-count">({clientesFiltrados.length})</span>
                  </div>
                  <SeletorOrdenacao
                    id="ordenar-clientes"
                    config={CONFIG_CLIENTES}
                    ordenacao={ordenacao}
                    onMudar={mudarOrdenacao}
                  />
                </div>
                <div className="pa-card-body pa-card-body-flush">
                  <table className="pa-table">
                    <thead>
                      <tr>
                        <ThOrdenavel ordem="nome" rotulo="Cliente" config={CONFIG_CLIENTES} ordenacao={ordenacao} onMudar={mudarOrdenacao} />
                        <ThOrdenavel ordem="devido" rotulo="Total devido" config={CONFIG_CLIENTES} ordenacao={ordenacao} onMudar={mudarOrdenacao} />
                        <ThOrdenavel ordem="atrasado" rotulo="Atrasado" config={CONFIG_CLIENTES} ordenacao={ordenacao} onMudar={mudarOrdenacao} />
                        <ThOrdenavel ordem="pago" rotulo="Pago" config={CONFIG_CLIENTES} ordenacao={ordenacao} onMudar={mudarOrdenacao} />
                        <th>Títulos</th>
                        <th>Limite de crédito</th>
                        <th>Atraso</th>
                        <th>Ação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {clientesOrdenados.map((cliente) => {
                        const pct =
                          cliente.limitecredito > 0
                            ? Math.min(100, Math.round((cliente.total_devido / cliente.limitecredito) * 100))
                            : 0;
                        const progressBarClass =
                          pct >= 80 ? "pa-progress-bar-danger" : pct >= 50 ? "pa-progress-bar-warning" : "pa-progress-bar-success";
                        const critico = cliente.maior_atraso_dias !== null && cliente.maior_atraso_dias > 90;

                        return (
                          <tr key={cliente.idcliente} className={critico ? "pa-row-critico" : ""}>
                            <td className="pa-td-cliente">
                              <span className="pa-id-badge">#{cliente.idcliente}</span>
                              <span className="text-truncate" title={cliente.nome_cliente}>
                                {cliente.nome_cliente}
                              </span>
                            </td>
                            <td className="fw-semibold text-nowrap">{formatBRL(cliente.total_devido)}</td>
                            <td className="text-nowrap">
                              {cliente.total_atrasado > 0 ? (
                                <span style={{ color: "var(--pa-danger)" }} className="fw-semibold">
                                  {formatBRL(cliente.total_atrasado)}
                                </span>
                              ) : (
                                <span className="text-muted">—</span>
                              )}
                            </td>
                            <td className="text-nowrap" title="Total já pago pelo cliente (histórico do Athos)">
                              {typeof cliente.total_pago === "number" ? (
                                formatBRL(cliente.total_pago)
                              ) : (
                                <span className="text-muted">—</span>
                              )}
                            </td>
                            <td className="text-muted small">
                              {cliente.titulos_pendentes}
                              {semNotaDoCliente(resumoSemNota, cliente.idcliente) > 0 && (
                                <a
                                  href={urlClienteSemNota(cliente.idcliente)}
                                  className="pa-pill pa-pill-danger ms-2 text-decoration-none text-nowrap"
                                  title="Títulos em aberto (a vencer e vencidos) sem nota fiscal válida. Abre a lista filtrada do cliente."
                                >
                                  {semNotaDoCliente(resumoSemNota, cliente.idcliente)}
                                  {resumoSemNota.truncado ? "+" : ""} sem nota
                                </a>
                              )}
                            </td>
                            <td style={{ minWidth: "160px" }}>
                              {cliente.limitecredito > 0 ? (
                                <>
                                  <div className="d-flex justify-content-between small text-muted mb-1">
                                    <span>{formatBRL(cliente.limitecredito)}</span>
                                    <span>{pct}%</span>
                                  </div>
                                  <div className="pa-progress">
                                    <div
                                      className={`pa-progress-bar ${progressBarClass}`}
                                      role="progressbar"
                                      style={{ width: `${pct}%` }}
                                      aria-valuenow={pct}
                                      aria-valuemin={0}
                                      aria-valuemax={100}
                                    />
                                  </div>
                                </>
                              ) : (
                                <span className="text-muted small">—</span>
                              )}
                            </td>
                            <td>
                              <span className={getBadgeClass(cliente.maior_atraso_dias)}>
                                {getBadgeLabel(cliente.maior_atraso_dias)}
                              </span>
                            </td>
                            <td>
                              <a href={`/contas-receber/${cliente.idcliente}`} className="pa-link-btn text-nowrap">
                                Ver Detalhe
                              </a>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* SEÇÃO 3 — Item Mais Vendido (Histórico) — QT-GXV-01 */}
            <div className="pa-card">
              <div className="pa-card-header">
                <strong>Item Mais Vendido (Histórico)</strong>
              </div>
              <div className="pa-card-body">
                {loadingIndicadores ? (
                  <div className="text-center py-4">
                    <div className="spinner-border text-primary" role="status">
                      <span className="visually-hidden">Carregando...</span>
                    </div>
                  </div>
                ) : erroIndicadores ? (
                  <div className="pa-empty pa-empty-erro">
                    <span>{erroIndicadores}</span>
                    <button
                      type="button"
                      className="pa-icon-btn"
                      onClick={() => void fetchIndicadores()}
                      title="Atualizar"
                    >
                      <i className="bi bi-arrow-clockwise" />
                    </button>
                  </div>
                ) : (
                  <div className="pa-stat-grid" style={{ gridTemplateColumns: "repeat(2, 1fr)" }}>
                    <div className="pa-card pa-stat">
                      <div className="pa-stat-icon">
                        <i className="bi bi-box-seam" />
                      </div>
                      <div className="pa-stat-body">
                        <p className="pa-stat-label">Produto Mais Vendido</p>
                        {indicadores?.topProduto ? (
                          <>
                            <h4 className="pa-stat-value pa-stat-value-text">
                              {indicadores.topProduto.descricao}
                            </h4>
                            <div className="fw-bold">{formatBRL(indicadores.topProduto.valorTotal)}</div>
                            <small className="text-muted">
                              {indicadores.topProduto.compras} compra(s)
                            </small>
                          </>
                        ) : (
                          <h4 className="pa-stat-value pa-stat-value-text">—</h4>
                        )}
                      </div>
                    </div>
                    <div className="pa-card pa-stat">
                      <div className="pa-stat-icon">
                        <i className="bi bi-tools" />
                      </div>
                      <div className="pa-stat-body">
                        <p className="pa-stat-label">Serviço Mais Vendido</p>
                        {indicadores?.topServico ? (
                          <>
                            <h4 className="pa-stat-value pa-stat-value-text">
                              {indicadores.topServico.descricao}
                            </h4>
                            <div className="fw-bold">{formatBRL(indicadores.topServico.valorTotal)}</div>
                            <small className="text-muted">
                              {indicadores.topServico.compras} compra(s)
                            </small>
                          </>
                        ) : (
                          <h4 className="pa-stat-value pa-stat-value-text">—</h4>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* SEÇÃO 4 — Clientes Inativos — QT-GXV-02 */}
            <div className="pa-card">
              <div className="pa-card-header">
                <div>
                  <strong>Clientes Inativos</strong>
                  <span className="pa-card-header-count">({indicadores?.totalClientesInativos ?? 0})</span>
                </div>
              </div>
              <div className="pa-card-body pa-card-body-flush">
                {loadingIndicadores ? (
                  <div className="text-center py-4">
                    <div className="spinner-border text-primary" role="status">
                      <span className="visually-hidden">Carregando...</span>
                    </div>
                  </div>
                ) : erroIndicadores ? (
                  <div className="pa-empty pa-empty-erro">
                    <span>{erroIndicadores}</span>
                  </div>
                ) : !indicadores || indicadores.clientesInativos.length === 0 ? (
                  <div className="pa-empty">
                    <strong>Nenhum cliente inativo</strong>
                    <div className="small mt-1 text-muted">
                      Todos os clientes com pedido compraram novamente nos últimos 180 dias.
                    </div>
                  </div>
                ) : (
                  <>
                    <table className="pa-table">
                      <thead>
                        <tr>
                          <th>Cliente</th>
                          <th>Telefone</th>
                          <th>E-mail</th>
                          <th>Último Pedido</th>
                          <th>Dias sem Pedido</th>
                          <th>Pedidos</th>
                          <th>Ação</th>
                        </tr>
                      </thead>
                      <tbody>
                        {indicadores.clientesInativos.map((cliente) => (
                          <tr key={cliente.idcliente}>
                            <td className="pa-td-cliente">
                              <span className="pa-id-badge">#{cliente.idcliente}</span>
                              <span className="text-truncate" title={cliente.nome_cliente}>
                                {cliente.nome_cliente}
                              </span>
                            </td>
                            <td className="text-nowrap small">{cliente.telefone_completo ?? "—"}</td>
                            <td className="text-nowrap small">{cliente.emailcliente ?? "—"}</td>
                            <td className="text-nowrap small">
                              {cliente.ultimoPedido ? formatDate(cliente.ultimoPedido) : "—"}
                            </td>
                            <td>
                              <span className={getDiasInativoPillClass(cliente.diasInativo)}>
                                {cliente.diasInativo !== null ? `${cliente.diasInativo}d` : "—"}
                              </span>
                            </td>
                            <td className="text-muted small">{cliente.totalPedidos}</td>
                            <td>
                              <a href={`/contas-receber/${cliente.idcliente}`} className="pa-link-btn text-nowrap">
                                Ver Detalhe
                              </a>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {indicadores.truncado && (
                      <div className="small text-muted p-3">
                        Mostrando os 100 clientes inativos há mais tempo. A contagem no cabeçalho cobre o total.
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </AdminShell>
    </>
  );
}
