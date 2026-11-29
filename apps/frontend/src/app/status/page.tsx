"use client";

import { useEffect, useRef, useState } from "react";
import AdminShell from "@/components/admin-shell/admin-shell";
import EmpresaResumo from "@/components/admin-shell/empresa-resumo";
import RecursosBootstrap from "@/components/recursos-bootstrap";

type StatusOption = {
  value: string;
  label: string;
};

type QuoteRow = {
  id: string;
  internalNumber: number;
  updatedAt: string;
  statusKey: string;
  statusLabel: string;
  orderNumber?: string | null;
  paidInCashier?: boolean;
  saleExternalId?: number | string | null;
  paymentConfirmedAt?: string | null;
  latestPdfUrl: string | null;
  chatwootConversationUrl: string | null;
  availableNextStatuses: StatusOption[];
  body: {
    idorcamento?: number;
    cliente?: {
      nome?: string | null;
      telefone?: string | null;
    };
    vendedorNome?: string | null;
    totais?: {
      valor?: number;
    };
  };
};

const PRODUCTION_STATUSES = ["APROVADO", "EM_PRODUCAO", "PRONTO_PARA_ENTREGA"];
const LS_LAST_PAYMENT = "orcamento_last_caixa_payment";
const LS_DISMISSED = "orcamento_last_caixa_dismissed";

function getQuoteIdentifier(quote: QuoteRow): string {
  if (quote.body.idorcamento && Number.isFinite(quote.body.idorcamento)) {
    return String(Math.trunc(quote.body.idorcamento));
  }
  if (quote.internalNumber && Number.isFinite(quote.internalNumber)) {
    return String(Math.trunc(quote.internalNumber));
  }
  return quote.id;
}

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
  const toast = new bs.Toast(wrapper, { delay: 4000 });
  toast.show();
  wrapper.addEventListener("hidden.bs.toast", () => wrapper.remove());
}

export default function StatusPage() {
  const [quotes, setQuotes] = useState<QuoteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState("");
  const [pdfLoadingId, setPdfLoadingId] = useState<string | null>(null);
  const [badgeFilter, setBadgeFilter] = useState<"TODOS" | "PAGO_CAIXA" | "PIX" | "AGUARDANDO">("TODOS");
  const [efiStatus, setEfiStatus] = useState<{ enabled: boolean; message?: string } | null>(null);
  const [lastPayment, setLastPayment] = useState<string | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [activeMobileTab, setActiveMobileTab] = useState<string>("APROVADO");
  const fetchRef = useRef<(() => Promise<void>) | null>(null);

  function getBadgeType(quote: QuoteRow): string {
    const orderNumber = quote.orderNumber ?? (quote.saleExternalId != null ? String(quote.saleExternalId) : null);
    const paidInCashier = quote.paidInCashier ?? Boolean(orderNumber);
    if (paidInCashier) return "PAGO_CAIXA";
    if (quote.paymentConfirmedAt) return "PIX_CONFIRMADO";
    return "AGUARDANDO";
  }

  function hasBadge(quote: QuoteRow): boolean {
    const orderNumber = quote.orderNumber ?? (quote.saleExternalId != null ? String(quote.saleExternalId) : null);
    const paidInCashier = quote.paidInCashier ?? Boolean(orderNumber);
    return paidInCashier || Boolean(quote.paymentConfirmedAt);
  }

  // Banner persistente do localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem(LS_LAST_PAYMENT);
      const dismissed = localStorage.getItem(LS_DISMISSED);
      if (stored) {
        setLastPayment(stored);
        if (dismissed === stored) setBannerDismissed(true);
      }
    } catch { /* noop */ }
  }, []);

  // Carga inicial
  useEffect(() => {
    void fetchQuotes();
    void fetch("/api/efi/status")
      .then((r) => r.json())
      .then((d) => setEfiStatus(d as { enabled: boolean; message?: string }))
      .catch(() => setEfiStatus({ enabled: false, message: "Falha ao verificar EFI" }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // SSE — pagamentos em tempo real
  useEffect(() => {
    const es = new EventSource("/api/events/pagamentos");
    es.onmessage = (event: MessageEvent<string>) => {
      try {
        const data = JSON.parse(event.data) as { numeroordem?: string };
        const ordem = data?.numeroordem ?? "—";
        const label = `Pedido #${ordem} — ${new Date().toLocaleTimeString("pt-BR")}`;
        showToast(`Pagamento do Pedido #${ordem} confirmado no caixa!`, "success");
        try {
          localStorage.setItem(LS_LAST_PAYMENT, label);
          localStorage.removeItem(LS_DISMISSED);
        } catch { /* noop */ }
        setLastPayment(label);
        setBannerDismissed(false);
        void fetchRef.current?.();
      } catch { /* noop */ }
    };
    es.onerror = () => es.close();
    return () => es.close();
  }, []);

  async function fetchQuotes() {
    setLoading(true);
    setErro("");
    try {
      const query = new URLSearchParams({ status: PRODUCTION_STATUSES.join(",") });
      const response = await fetch(`/api/quotes?${query.toString()}`, { cache: "no-store" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error((data as any)?.error || "Erro ao buscar produção.");
      }
      const data = (await response.json()) as unknown;
      const newQuotes = Array.isArray(data)
        ? (data as QuoteRow[])
        : Array.isArray((data as any)?.data)
          ? ((data as any).data as QuoteRow[])
          : [];
      setQuotes((prev) => {
        const changedId = newQuotes.find((nq) => prev.some((oq) => oq.id === nq.id && oq.statusKey !== nq.statusKey))?.id ?? null;
        if (changedId) {
          window.setTimeout(() => {
            setHighlightedId(changedId);
            window.setTimeout(() => setHighlightedId(null), 3000);
          }, 0);
        }
        return newQuotes;
      });
    } catch (error) {
      setErro(error instanceof Error ? error.message : "Não foi possível carregar a produção.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { fetchRef.current = fetchQuotes; });

  const visibleQuotes = badgeFilter === "TODOS"
    ? quotes
    : quotes.filter((q) => {
        const type = getBadgeType(q);
        if (badgeFilter === "PAGO_CAIXA") return type === "PAGO_CAIXA";
        if (badgeFilter === "PIX") return type === "PIX_CONFIRMADO";
        if (badgeFilter === "AGUARDANDO") return type === "AGUARDANDO";
        return true;
      });


  async function handlePdf(quote: QuoteRow) {
    setPdfLoadingId(quote.id);
    setErro("");
    try {
      const identifier = getQuoteIdentifier(quote);
      const response = await fetch(`/api/quotes/${encodeURIComponent(identifier)}/pdf`, { method: "POST" });
      const data = (await response.json().catch(() => ({}))) as { publicUrl?: string; error?: string };
      if (!response.ok) throw new Error(data?.error || "Falha ao gerar PDF.");
      if (data.publicUrl) {
        setQuotes((current) =>
          current.map((q) => q.id === quote.id ? { ...q, latestPdfUrl: data.publicUrl ?? q.latestPdfUrl } : q)
        );
        window.open(data.publicUrl, "_blank", "noopener,noreferrer");
      }
    } catch (error) {
      setErro(error instanceof Error ? error.message : "Falha ao gerar PDF.");
    } finally {
      setPdfLoadingId(null);
    }
  }

  function dismissBanner() {
    try { if (lastPayment) localStorage.setItem(LS_DISMISSED, lastPayment); } catch { /* noop */ }
    setBannerDismissed(true);
  }

  function renderQuoteCard(quote: QuoteRow) {
    const customerName = quote.body.cliente?.nome || "Cliente não informado";
    const phone = quote.body.cliente?.telefone || "Sem telefone";
    const total = quote.body.totais?.valor ?? 0;
    const totalBRL = total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    const quoteNumber = quote.body.idorcamento ?? quote.internalNumber;
    const badgeType = getBadgeType(quote);
    const orderNumber = quote.orderNumber ?? (quote.saleExternalId != null ? String(quote.saleExternalId) : null);
    const canOpenPdf = Boolean(quote.latestPdfUrl);
    const pdfBusy = pdfLoadingId === quote.id;
    const isHighlighted = highlightedId === quote.id;
    const detailsHref = `/orcamento/${getQuoteIdentifier(quote)}`;

    const BADGE_PILL: Record<string, string> = {
      PAGO_CAIXA: "pa-pill-success",
      PIX_CONFIRMADO: "pa-pill-info",
      AGUARDANDO: "pa-pill-warning",
    };
    const badgeClass = BADGE_PILL[badgeType] ?? "pa-pill-secondary";
    const badgeLabel =
      badgeType === "PAGO_CAIXA" ? `Pago no Caixa${orderNumber ? ` #${orderNumber}` : ""}` :
      badgeType === "PIX_CONFIRMADO" ? "PIX Confirmado" :
      "Aguardando pagamento";
    const badgeIcon = badgeType === "PAGO_CAIXA" ? "bi-cash-coin" : badgeType === "PIX_CONFIRMADO" ? "bi-check-circle" : "bi-hourglass-split";

    return (
      <div
        key={quote.id}
        className={`pa-kanban-card ${isHighlighted ? "pa-kanban-card-destaque" : ""}`}
      >
        <div className="pa-kanban-card-header flex-wrap">
          <span className="pa-kanban-card-numero">#{quoteNumber}</span>
          <span className={`pa-pill ${badgeClass}`}>
            <i className={`bi ${badgeIcon} me-1`} />{badgeLabel}
          </span>
        </div>
        <div className="pa-kanban-card-cliente text-break">{customerName}</div>
        <div className="pa-kanban-card-meta d-flex flex-wrap align-items-center justify-content-between gap-2">
          <span className="pa-kanban-card-total">{totalBRL}</span>
          <span className="text-break">{phone}</span>
        </div>
        <div className="pa-kanban-card-acoes">
          {!canOpenPdf && (
            <button
              type="button"
              className="btn btn-sm btn-outline-primary"
              onClick={() => void handlePdf(quote)}
              disabled={pdfBusy}
            >
              {pdfBusy ? "Gerando..." : "Gerar PDF"}
            </button>
          )}
          {quote.latestPdfUrl && (
            <a className="btn btn-sm btn-outline-secondary" href={quote.latestPdfUrl} target="_blank" rel="noreferrer">
              <i className="bi bi-file-earmark-pdf me-1" />PDF
            </a>
          )}
          {quote.chatwootConversationUrl && (
            <a className="btn btn-sm btn-outline-primary" href={quote.chatwootConversationUrl} target="_blank" rel="noreferrer">
              <i className="bi bi-chat me-1" />Chatwoot
            </a>
          )}
          <a className="btn btn-sm btn-outline-secondary" href={detailsHref}>
            <i className="bi bi-box-arrow-up-right me-1" />Detalhes
          </a>
        </div>
      </div>
    );
  }

  return (
    <>
      <RecursosBootstrap />
      <AdminShell
        activeHref="/status"
        title="Produção"
        subtitle="Produção de Orçamentos"
        actions={
          <>
            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => void fetchQuotes()} title="Atualizar lista">
              <i className="bi bi-arrow-clockwise me-1" />Atualizar lista
            </button>
            <a href="/contas-receber" className="btn btn-sm btn-outline-secondary">
              <i className="bi bi-receipt me-1" />Contas a Receber
            </a>
            <a href="/orcamento/novo#condPagamento" className="btn btn-sm btn-outline-secondary">
              <i className="bi bi-plus-circle me-1" />Novo Orçamento
            </a>
          </>
        }
      >
        <EmpresaResumo />

        {/* Banner persistente */}
        {lastPayment && !bannerDismissed && (
          <div className="pa-empty pa-empty-sucesso mb-3" role="alert">
            <span><i className="bi bi-cash-coin me-2" /><strong>Último pagamento no caixa:</strong> {lastPayment}</span>
            <button type="button" className="btn-close" aria-label="Fechar" onClick={dismissBanner} />
          </div>
        )}

        <div className="d-flex align-items-center flex-wrap gap-2 mb-3">
          <span className="pa-pill pa-pill-success">
            <i className="bi bi-broadcast me-1" />Tempo real
          </span>
          <span className="small text-muted">Aprovados, em produção e prontos para entrega.</span>
          <span className="small text-muted ms-auto">{visibleQuotes.length}/{quotes.length} orçamento(s)</span>
          {efiStatus !== null && (
            <span className={`pa-pill ${efiStatus.enabled ? "pa-pill-success" : "pa-pill-danger"}`} title={efiStatus.message ?? ""}>
              EFI: <i className={`bi ${efiStatus.enabled ? "bi-check-circle" : "bi-x-circle"}`} />
            </span>
          )}
        </div>

        <div className="pa-card">
          <div className="pa-card-body">
          {erro ? <div className="pa-empty pa-empty-erro mb-3" role="alert">{erro}</div> : null}

          <div className="pa-seg mb-3" role="group" aria-label="Filtrar por tipo de pagamento">
            {([
              { value: "TODOS", label: "Todos", icon: "bi-funnel" },
              { value: "PAGO_CAIXA", label: "Pago Caixa", icon: "bi-cash-coin" },
              { value: "PIX", label: "PIX", icon: "bi-lightning-charge" },
              { value: "AGUARDANDO", label: "Aguardando", icon: "bi-hourglass-split" },
            ] as const).map((opt) => {
              const count = opt.value === "TODOS"
                ? quotes.length
                : quotes.filter((q) => {
                    const type = getBadgeType(q);
                    if (opt.value === "PAGO_CAIXA") return type === "PAGO_CAIXA";
                    if (opt.value === "PIX") return type === "PIX_CONFIRMADO";
                    return type === "AGUARDANDO";
                  }).length;
              const active = badgeFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  className={`pa-seg-btn ${active ? "pa-seg-btn-active" : ""}`}
                  onClick={() => setBadgeFilter(opt.value)}
                  aria-pressed={active}
                >
                  <i className={`bi ${opt.icon} me-1`} />{opt.label}
                  <span className="pa-kanban-col-count ms-2">{count}</span>
                </button>
              );
            })}
          </div>

          {loading ? (
            <div className="text-center py-5 text-muted">
              <div className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true" />
              Carregando produção...
            </div>
          ) : visibleQuotes.length === 0 ? (
            <div className="pa-empty">
              <div>
                <div>{"Nenhum orçamento no fluxo de produção no momento."}</div>
                <div className="small text-muted">Os orçamentos aparecem aqui assim que forem aprovados.</div>
              </div>
            </div>
          ) : (
            <>
            <div className="d-md-none">
              <div className="pa-seg mb-3" role="tablist">
                {PRODUCTION_STATUSES.map((statusKey) => {
                  const count = visibleQuotes.filter((q) => q.statusKey === statusKey).length;
                  const label =
                    statusKey === "APROVADO" ? "APROVADO" :
                    statusKey === "EM_PRODUCAO" ? "EM PRODUÇÃO" :
                    "PRONTO";
                  return (
                    <button
                      key={statusKey}
                      type="button"
                      className={`pa-seg-btn ${activeMobileTab === statusKey ? "pa-seg-btn-active" : ""}`}
                      onClick={() => setActiveMobileTab(statusKey)}
                      role="tab"
                      aria-selected={activeMobileTab === statusKey}
                    >
                      {label} <span className="pa-kanban-col-count ms-1">{count}</span>
                    </button>
                  );
                })}
              </div>
              <div className="pa-kanban">
                <div className={`pa-kanban-col pa-kanban-col-${activeMobileTab.toLowerCase()}`}>
                  <div className="pa-kanban-col-body">
                    {visibleQuotes.filter((q) => q.statusKey === activeMobileTab).length === 0 ? (
                      <div className="pa-kanban-col-vazia small">Sem orçamentos</div>
                    ) : (
                      visibleQuotes
                        .filter((q) => q.statusKey === activeMobileTab)
                        .map((quote) => renderQuoteCard(quote))
                    )}
                  </div>
                </div>
              </div>
            </div>
            <div className="pa-kanban d-none d-md-flex">
              {PRODUCTION_STATUSES.map((statusKey) => {
                const columnQuotes = visibleQuotes.filter((q) => q.statusKey === statusKey);
                const columnLabel =
                  statusKey === "APROVADO" ? "APROVADO" :
                  statusKey === "EM_PRODUCAO" ? "EM PRODUÇÃO" :
                  "PRONTO PARA ENTREGA";
                return (
                  <div key={statusKey} className={`pa-kanban-col pa-kanban-col-${statusKey.toLowerCase()}`}>
                    <div className="pa-kanban-col-title">
                      <span>{columnLabel}</span>
                      <span className="pa-kanban-col-count">{columnQuotes.length}</span>
                    </div>
                    <div className="pa-kanban-col-body">
                      {columnQuotes.length === 0 ? (
                        <div className="pa-kanban-col-vazia small">Sem orçamentos</div>
                      ) : (
                        columnQuotes.map((quote) => renderQuoteCard(quote))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            </>
          )}
          </div>
        </div>
      </AdminShell>

      <div id="toast-container" className="toast-container position-fixed bottom-0 end-0 p-3" style={{ zIndex: 1100 }} />
    </>
  );
}
