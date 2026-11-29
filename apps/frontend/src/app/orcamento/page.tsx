
"use client";

import { useEffect, useState } from "react";
import AdminShell from "@/components/admin-shell/admin-shell";
import EmpresaResumo from "@/components/admin-shell/empresa-resumo";
import RecursosBootstrap from "@/components/recursos-bootstrap";
import { ChatwootGateEstado } from "@/components/chatwoot-gate/chatwoot-gate-estado";
import { useChatwootGate } from "@/components/chatwoot-gate/use-chatwoot-gate";

type QuoteRow = {
  id: string;
  internalNumber?: number;
  statusLabel?: string;
  statusKey?: string;
  updatedAt?: string;
  saleExternalId?: number | string | null;
  paymentConfirmedAt?: string | null;
  orderNumber?: string | null;
  approved?: boolean;
  approvedAt?: string | null;
  isAssociated?: boolean;
  availableNextStatuses?: Array<{ value: string; label: string }>;
  body?: {
    idorcamento?: number;
    cliente?: { nome?: string | null };
    vendedorNome?: string | null;
    totais?: { valor?: number };
  };
};

function getCreateQuoteHref() {
  if (typeof window === "undefined") {
    return "/orcamento/novo#condPagamento";
  }

  const query = window.location.search.replace(/^\?/, "");
  return query ? `/orcamento/novo?${query}#condPagamento` : "/orcamento/novo#condPagamento";
}

function getQuoteDetailHref(identifier: string) {
  if (typeof window === "undefined") {
    return `/orcamento/${encodeURIComponent(identifier)}`;
  }

  const query = window.location.search.replace(/^\?/, "");
  const basePath = `/orcamento/${encodeURIComponent(identifier)}`;
  return query ? `${basePath}?${query}` : basePath;
}

function getQuoteIdentifier(quote: QuoteRow): string {
  if (quote.body?.idorcamento && Number.isFinite(quote.body.idorcamento)) {
    return String(Math.trunc(quote.body.idorcamento));
  }
  if (quote.internalNumber && Number.isFinite(quote.internalNumber)) {
    return String(Math.trunc(quote.internalNumber));
  }
  return quote.id;
}


const STATUS_PILL: Record<string, string> = {
  aprovado: "pa-pill-success",
  em_producao: "pa-pill-info",
  pronto_para_entrega: "pa-pill-success",
  entregue: "pa-pill-secondary",
  cancelado: "pa-pill-danger",
  pendente: "pa-pill-warning",
  enviado: "pa-pill-secondary",
  recusado: "pa-pill-danger",
};

function showToast(message: string, type: "success" | "danger") {
  if (typeof window === "undefined") return;
  const bs = (window as any).bootstrap;
  if (!bs?.Toast) return;
  const container = document.getElementById("toast-container");
  if (!container) return;

  const wrapper = document.createElement("div");
  wrapper.className = `toast align-items-center text-bg-${type} border-0`;
  wrapper.setAttribute("role", "alert");
  wrapper.setAttribute("aria-live", "assertive");
  wrapper.setAttribute("aria-atomic", "true");
  // IN-06: o texto entra como textContent (nunca como HTML), pois a mensagem pode trazer dados vindos da rede.
  const linha = document.createElement("div");
  linha.className = "d-flex";
  const corpo = document.createElement("div");
  corpo.className = "toast-body";
  corpo.textContent = message;
  const fechar = document.createElement("button");
  fechar.type = "button";
  fechar.className = "btn-close btn-close-white me-2 m-auto";
  fechar.setAttribute("data-bs-dismiss", "toast");
  fechar.setAttribute("aria-label", "Fechar");
  linha.append(corpo, fechar);
  wrapper.appendChild(linha);
  container.appendChild(wrapper);
  const toast = new bs.Toast(wrapper, { delay: 3500 });
  toast.show();
  wrapper.addEventListener("hidden.bs.toast", () => wrapper.remove());
}

const FILTER_OPTIONS = [
  { value: "", label: "Todos" },
  { value: "PENDENTE", label: "Pendente" },
  { value: "ENVIADO", label: "Enviado" },
  { value: "APROVADO", label: "Aprovado" },
  { value: "EM_PRODUCAO", label: "Em Produção" },
  { value: "PRONTO_PARA_ENTREGA", label: "Pronto p/ Entrega" },
  { value: "ENTREGUE", label: "Entregue" },
  { value: "CANCELADO", label: "Cancelado" },
] as const;

export default function OrcamentoListaPage() {
  const [quotes, setQuotes] = useState<QuoteRow[]>([]);
  const [loadingQuotes, setLoadingQuotes] = useState(false);
  const [quotesError, setQuotesError] = useState("");
  const [statusSavingId, setStatusSavingId] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<string>("");
  const [linkSendingId, setLinkSendingId] = useState<string | null>(null);
  const createQuoteHref = getCreateQuoteHref();

  useEffect(() => {
    const es = new EventSource("/api/events/pagamentos");
    es.onmessage = (event: MessageEvent<string>) => {
      try {
        const data = JSON.parse(event.data) as { numeroordem?: string };
        const ordem = data?.numeroordem ?? "—";
        showToast(`Pagamento do Pedido #${ordem} confirmado no caixa`, "success");
      } catch {
        // payload inesperado — ignora
      }
    };
    es.onerror = () => es.close();
    return () => es.close();
  }, []);

  const { validationState, validationMessage, conversationId, chatwootContactId } = useChatwootGate();

  useEffect(() => {
    if (validationState !== "valid") {
      return;
    }

    const fetchQuotes = async () => {
      setLoadingQuotes(true);
      setQuotesError("");

      try {
        const query = new URLSearchParams();
        if (chatwootContactId && chatwootContactId > 0) {
          query.set("chatwootContactId", String(chatwootContactId));
        } else if (conversationId && conversationId > 0) {
          query.set("conversationId", String(conversationId));
        }

        if (activeFilter) {
          query.set("status", activeFilter);
        }

        const response = await fetch(`/api/quotes?${query.toString()}`, { cache: "no-store" });
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data?.error || "Erro ao buscar orçamentos do contato.");
        }

        const data = (await response.json()) as unknown;
        const parsed = Array.isArray(data)
          ? (data as QuoteRow[])
          : Array.isArray((data as any)?.data)
            ? ((data as any).data as QuoteRow[])
            : [];
        setQuotes(parsed);
      } catch (error) {
        setQuotesError(error instanceof Error ? error.message : "Falha ao carregar orçamentos.");
      } finally {
        setLoadingQuotes(false);
      }
    };

    void fetchQuotes();
  }, [validationState, chatwootContactId, conversationId, activeFilter]);

  async function handleEnviarLink(quote: QuoteRow) {
    setLinkSendingId(quote.id);
    try {
      const identifier = getQuoteIdentifier(quote);
      const response = await fetch(`/api/quotes/${encodeURIComponent(identifier)}/enviar`, { method: "POST" });
      const data = (await response.json().catch(() => ({}))) as { message?: string; approvalLink?: string | null; error?: string };
      if (!response.ok) throw new Error(data?.error || "Falha ao enviar link de aprovação.");
      const linkMsg = data.approvalLink
        ? ` Link: ${data.approvalLink}`
        : " Mensagem enviada via Chatwoot.";
      showToast(`Link de aprovação enviado!${linkMsg}`, "success");
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Falha ao enviar link.";
      showToast(msg, "danger");
    } finally {
      setLinkSendingId(null);
    }
  }

  async function handleStatusChange(quote: QuoteRow, nextStatus: string) {
    setStatusSavingId(quote.id);
    setQuotesError("");
    try {
      const identifier = getQuoteIdentifier(quote);
      const response = await fetch(`/api/quotes/${encodeURIComponent(identifier)}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newStatus: nextStatus, changedBy: "Lista de orcamentos" }),
      });
      const data = (await response.json().catch(() => ({}))) as QuoteRow & { message?: string; error?: string };
      if (!response.ok) throw new Error(data?.message || data?.error || "Falha ao atualizar status.");
      setQuotes((current) => current.map((q) => (q.id === quote.id ? { ...q, ...data } : q)));
      const newLabel = (data as any).statusLabel ?? nextStatus;
      showToast(`Status atualizado para ${newLabel}.`, "success");
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Falha ao atualizar status.";
      setQuotesError(msg);
      showToast(msg, "danger");
    } finally {
      setStatusSavingId(null);
    }
  }

  return (
    <>
      <RecursosBootstrap />
      <ChatwootGateEstado validationState={validationState} validationMessage={validationMessage} />
      {validationState === "valid" && (
      <AdminShell
        activeHref="/orcamento"
        title="Lista de Orçamentos"
        actions={
          <a href={createQuoteHref} className="pa-btn-accent">
            <i className="bi bi-plus-circle me-1" />
            Adicionar Orçamento
          </a>
        }
      >
        <div className="pa-card">
        <div className="pa-card-body">
          <EmpresaResumo />
          {quotesError ? (
            <div className="pa-empty pa-empty-erro mb-3" role="alert">
              <span>{quotesError}</span>
            </div>
          ) : null}

          <nav className="pa-seg mb-3" aria-label="Filtrar por status">
            {FILTER_OPTIONS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                className={`pa-seg-btn${activeFilter === value ? " pa-seg-btn-active" : ""}`}
                onClick={() => setActiveFilter(value)}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="pa-table-scroll">
            <table className="pa-table">
              <thead>
                <tr>
                  <th scope="col">Nº</th>
                  <th scope="col">Pedido/Pagamento</th>
                  <th scope="col">Cliente</th>
                  <th scope="col">Data</th>
                  <th scope="col">Vendedor</th>
                  <th scope="col">Total</th>
                  <th scope="col">Status</th>
                  <th scope="col">Ações</th>
                </tr>
              </thead>
              <tbody>
                {loadingQuotes ? (
                  <tr>
                    <td colSpan={8} className="text-center py-4">
                      <span className="spinner-border spinner-border-sm pa-spinner me-2" role="status" aria-hidden="true" />
                      Carregando orçamentos do contato...
                    </td>
                  </tr>
                ) : quotes.length === 0 ? (
                  <tr>
                    <td colSpan={8}>
                      <div className="pa-empty flex-column">
                        <strong>
                          {activeFilter
                            ? `Nenhum orçamento com status "${activeFilter}" para este contato.`
                            : "Nenhum orçamento encontrado para este contato."}
                        </strong>
                        <span>
                          {activeFilter
                            ? "Escolha outro status no filtro ou crie um novo orçamento."
                            : "Crie um novo orçamento para começar."}
                        </span>
                      </div>
                    </td>
                  </tr>
                ) : (
                  quotes.map((quote) => {
                    const status = quote.statusLabel || quote.statusKey || "-";
                    const quoteNumber = quote.body?.idorcamento ?? quote.internalNumber;
                    const quoteIdentifier = getQuoteIdentifier(quote);
                    const statusPill = STATUS_PILL[(quote.statusKey ?? "").toLowerCase()] ?? "pa-pill-secondary";
                    const orderNumber = quote.orderNumber ?? (quote.saleExternalId != null ? String(quote.saleExternalId) : null);
                    const isPaid = Boolean(orderNumber || quote.paymentConfirmedAt);
                    const isAssociated = Boolean(quote.isAssociated);
                    const approved = Boolean(quote.approved);
                    const needsApproval = isAssociated && !approved;
                    const linkBusy = linkSendingId === quote.id;

                    return (
                      <tr key={quote.id} className={isPaid ? "pa-row-pago" : ""}>
                        <td>{quoteNumber ?? "-"}</td>
                        <td>
                          <div className="d-flex flex-column gap-1">
                            <span className={`pa-pill ${orderNumber ? "pa-pill-success" : "pa-pill-secondary"}`}>
                              Pedido: {orderNumber ? `#${orderNumber}` : "nao gerado"}
                            </span>
                            <span className={`pa-pill ${isPaid ? "pa-pill-success" : "pa-pill-warning"}`}>
                              {isPaid ? "Pagamento confirmado" : "Aguardando pagamento"}
                            </span>
                          </div>
                        </td>
                        <td className="pa-td-cliente">
                          <span className="text-truncate" title={quote.body?.cliente?.nome || undefined}>
                            {quote.body?.cliente?.nome || "Não informado"}
                          </span>
                        </td>
                        <td>{quote.updatedAt ? new Date(quote.updatedAt).toLocaleDateString("pt-BR") : "-"}</td>
                        <td>{quote.body?.vendedorNome || "-"}</td>
                        <td>{(quote.body?.totais?.valor ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</td>
                        <td>
                          <span className={`pa-pill ${statusPill}`}>{status}</span>
                          {isAssociated && (
                            <div className="mt-1">
                              {approved ? (
                                <span className="pa-pill pa-pill-success" title={quote.approvedAt ? `Aprovado em ${new Date(quote.approvedAt).toLocaleString("pt-BR")}` : ""}>
                                  <i className="bi bi-check-circle me-1" />Cliente aprovou
                                </span>
                              ) : (
                                <span className="pa-pill pa-pill-warning">
                                  <i className="bi bi-hourglass-split me-1" />Aguardando aprovação
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td>
                          <div className="d-flex gap-2 flex-wrap align-items-center">
                            <a href={getQuoteDetailHref(quoteIdentifier)} className="pa-icon-btn" title="Visualizar orçamento" aria-label="Visualizar orçamento"><i className="bi bi-eye"></i></a>
                            {needsApproval && (
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-warning"
                                onClick={() => void handleEnviarLink(quote)}
                                disabled={linkBusy}
                                title="Enviar link de aprovação para o cliente"
                              >
                                <i className="bi bi-send me-1" />
                                {linkBusy ? "Enviando..." : "Enviar Link"}
                              </button>
                            )}
                            {quote.availableNextStatuses && quote.availableNextStatuses.length > 0 && (
                              <select
                                className="form-select form-select-sm"
                                style={{ minWidth: 140 }}
                                value=""
                                disabled={statusSavingId === quote.id}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  e.target.value = "";
                                  if (val) void handleStatusChange(quote, val);
                                }}
                              >
                                <option value="">{statusSavingId === quote.id ? "Salvando..." : "Alterar status"}</option>
                                {quote.availableNextStatuses.map((s) => (
                                  <option key={s.value} value={s.value}>{s.label}</option>
                                ))}
                              </select>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
        </div>
      </AdminShell>
      )}
      <div
        id="toast-container"
        className="toast-container position-fixed bottom-0 end-0 p-3"
        style={{ zIndex: 1100 }}
      />
    </>
  );
}
