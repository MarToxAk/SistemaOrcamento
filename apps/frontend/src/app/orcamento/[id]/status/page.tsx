"use client";

import type { CSSProperties } from "react";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useEmpresa } from "@/lib/empresa";
import RecursosBootstrap from "@/components/recursos-bootstrap";
import PublicShell, { PublicContato } from "@/components/public-shell/public-shell";
import { corDoTextoSobre } from "@/components/public-shell/contraste";

type StatusState = "loading" | "loaded" | "error";

const STATUS_INFO: Record<string, { icone: string; label: string; description: string; color: string }> = {
  pendente:            { icone: "bi-clock",        label: "Pendente",             description: "Seu orçamento foi recebido e está aguardando confirmação.",                      color: "#6c757d" },
  enviado:             { icone: "bi-send",         label: "Enviado",              description: "O orçamento foi enviado para análise. Aguardando sua aprovação.",                color: "#0d6efd" },
  aprovado:            { icone: "bi-check-circle", label: "Aprovado",             description: "Orçamento aprovado! Em breve seu pedido entra em produção.",                    color: "#198754" },
  pagamento_parcial:   { icone: "bi-cash-coin",    label: "Pagamento Parcial",    description: "Recebemos parte do pagamento. Aguardando quitação para iniciar a produção.",    color: "#fd7e14" },
  em_producao:         { icone: "bi-palette",      label: "Em Produção",          description: "Seu pedido está sendo produzido pela nossa equipe.",                            color: "#e6a817" },
  pronto_para_entrega: { icone: "bi-box-seam",     label: "Pronto para Retirada", description: "Seu pedido está pronto! Pode passar na loja quando quiser.",                   color: "#0aa2c0" },
  entregue:            { icone: "bi-check2-all",   label: "Entregue",             description: "Pedido entregue. Obrigado pela preferência!",                                  color: "#6f42c1" },
  cancelado:           { icone: "bi-x-circle",     label: "Cancelado",            description: "Este orçamento foi cancelado. Dúvidas? Fale conosco.",                          color: "#dc3545" },
};

export default function StatusPage() {
  const { EMPRESA_NOME, EMPRESA_LOGO_URL, EMPRESA_COR_PRIMARIA, EMPRESA_TELEFONES, EMPRESA_WHATSAPP } = useEmpresa();
  const { id } = useParams<{ id: string }>();

  const [pageState, setPageState] = useState<StatusState>("loading");
  const [statusLabel, setStatusLabel] = useState<string>("-");
  const [statusKey, setStatusKey] = useState<string>("");
  const [quoteNumber, setQuoteNumber] = useState<number | null>(null);
  const [orderNumber, setOrderNumber] = useState<string | null>(null);
  const [paymentConfirmedAt, setPaymentConfirmedAt] = useState<string | null>(null);
  const [clientName, setClientName] = useState<string>("");
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>("");

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch(`/api/quotes/${encodeURIComponent(id)}`);
        if (!res.ok) throw new Error("Orçamento não encontrado.");
        const data = await res.json();

        setStatusLabel(data?.statusLabel ?? data?.body?.status ?? "-");
        setStatusKey((data?.statusKey ?? "").toLowerCase());
        setQuoteNumber(data?.body?.idorcamento_interno ?? null);
        setOrderNumber(data?.saleExternalId != null ? String(data.saleExternalId) : null);
        setPaymentConfirmedAt(data?.paymentConfirmedAt ?? null);
        setClientName(data?.body?.cliente?.nome ?? "");
        setUpdatedAt(data?.updatedAt ?? null);
        setPageState("loaded");
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Erro ao carregar status.");
        setPageState("error");
      }
    };

    void load();
  }, [id]);

  const info = STATUS_INFO[statusKey];
  const badgeIcone = info?.icone ?? "";
  const badgeLabel = info?.label ?? statusLabel;
  const badgeDescription = info?.description ?? "";
  const badgeColor = info?.color ?? "#6c757d";
  const badgeTexto = corDoTextoSobre(badgeColor, "#222222");

  return (
    <>
      <RecursosBootstrap />
      <PublicShell nome={EMPRESA_NOME} logoUrl={EMPRESA_LOGO_URL} corPrimaria={EMPRESA_COR_PRIMARIA} largura={480}>
        <div className="pa-public-card text-center">
          {/* Loading */}
          {pageState === "loading" && (
            <div className="py-4">
              <div className="spinner-border" style={{ color: "var(--pub-cta)" }} role="status" />
              <div className="mt-3 text-muted">Carregando status...</div>
            </div>
          )}

          {/* Error */}
          {pageState === "error" && (
            <div className="py-2">
              <div className="alert alert-danger text-break">{errorMessage}</div>
              <p className="small text-muted">Tente novamente em instantes ou fale com a loja pelo WhatsApp.</p>
              <PublicContato whatsapp={EMPRESA_WHATSAPP} telefones={EMPRESA_TELEFONES} rotulo="Entre em contato:" />
            </div>
          )}

          {/* Loaded */}
          {pageState === "loaded" && (
            <>
              <h5 className="mb-1">Status do Pedido</h5>
              {quoteNumber && (
                <div className="text-muted mb-1 small">Orçamento #{quoteNumber}</div>
              )}
              {clientName && (
                <div className="text-muted mb-4 small text-break">{clientName}</div>
              )}

              <div className="row g-2 text-start mb-3">
                <div className="col-12 col-sm-6">
                  <div className="border rounded p-2 h-100 bg-body-tertiary">
                    <div className="text-muted small">Nº do pedido</div>
                    <div className="fw-semibold">{orderNumber ? `#${orderNumber}` : "Aguardando geração"}</div>
                  </div>
                </div>
                <div className="col-12 col-sm-6">
                  <div className="border rounded p-2 h-100 bg-body-tertiary">
                    <div className="text-muted small">Pagamento</div>
                    <div className="fw-semibold">
                      {paymentConfirmedAt
                        ? `Confirmado em ${new Date(paymentConfirmedAt).toLocaleString("pt-BR")}`
                        : "Aguardando confirmação"}
                    </div>
                  </div>
                </div>
              </div>

              <div className="my-4">
                <span
                  className="pa-public-pill"
                  style={{ "--pill-bg": badgeColor, "--pill-texto": badgeTexto } as CSSProperties}
                >
                  {badgeIcone && <i className={"bi " + badgeIcone + " me-1"} aria-hidden="true" />}
                  {badgeLabel}
                </span>
                {badgeDescription && (
                  <p className="text-muted mt-3 mb-0 small px-2 text-break">{badgeDescription}</p>
                )}
              </div>

              {updatedAt && (
                <div className="text-muted small mb-4">
                  Atualizado em{" "}
                  {new Date(updatedAt).toLocaleDateString("pt-BR", {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </div>
              )}

              <PublicContato whatsapp={EMPRESA_WHATSAPP} telefones={EMPRESA_TELEFONES} />
            </>
          )}
        </div>
      </PublicShell>
    </>
  );
}
