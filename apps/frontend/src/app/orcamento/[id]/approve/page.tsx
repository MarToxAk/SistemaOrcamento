"use client";

import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useEmpresa } from "@/lib/empresa";
import RecursosBootstrap from "@/components/recursos-bootstrap";
import PublicShell, { PublicContato } from "@/components/public-shell/public-shell";

type ApproveState = "loading-quote" | "idle" | "submitting" | "success" | "already-approved" | "error" | "no-token";

export default function ApprovePage() {
  const { EMPRESA_NOME, EMPRESA_LOGO_URL, EMPRESA_COR_PRIMARIA, EMPRESA_TELEFONES, EMPRESA_WHATSAPP } = useEmpresa();
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";

  const [state, setState] = useState<ApproveState>("loading-quote");
  const [quoteNumber, setQuoteNumber] = useState<number | null>(null);
  const [clientName, setClientName] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [quoteTotal, setQuoteTotal] = useState<number | null>(null);
  const [quoteItems, setQuoteItems] = useState<Array<{
    descricao: string;
    quantidade: number;
    valorUnitario: number;
    subtotal: number;
  }>>([]);

  useEffect(() => {
    if (!token) {
      setState("no-token");
      return;
    }

    const load = async () => {
      try {
        const res = await fetch(`/api/quotes/${encodeURIComponent(id)}`);
        if (!res.ok) throw new Error("Orçamento não encontrado.");
        const data = await res.json();
        setQuoteNumber(data?.body?.idorcamento_interno ?? null);
        setClientName(data?.body?.cliente?.nome ?? "");
        setQuoteTotal(data?.body?.totais?.valor ?? null);
        setQuoteItems(
          (data?.body?.itens ?? []).map((item: Record<string, unknown>) => ({
            descricao:
              String((item.produto as Record<string, unknown>)?.descricaocurta ?? '') ||
              String((item.produto as Record<string, unknown>)?.descricaoproduto ?? ''),
            quantidade: Number(item.quantidadeitem ?? 0),
            valorUnitario: Number(item.valoritem ?? 0),
            subtotal: Number(item.orcamentovalorfinalitem ?? 0),
          }))
        );

        // If already approved, show dedicated already-approved state
        if (data?.approved) {
          setState("already-approved");
        } else {
          setState("idle");
        }
      } catch {
        setErrorMessage("Não foi possível carregar o orçamento.");
        setState("error");
      }
    };

    void load();
  }, [id, token]);

  const handleApprove = async () => {
    setState("submitting");
    try {
      const res = await fetch(
        `/api/quotes/${encodeURIComponent(id)}/approve?token=${encodeURIComponent(token)}`,
        { method: "POST" },
      );
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        // Idempotency: treat "já aprovado" as success
        const msg: string = String(data?.message ?? data?.error ?? "");
        if (msg.toLowerCase().includes("aprovado")) {
          setState("success");
          return;
        }
        throw new Error(msg || "Erro ao aprovar orçamento.");
      }

      setState("success");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Erro desconhecido.");
      setState("error");
    }
  };

  return (
    <>
      <RecursosBootstrap />
      <PublicShell nome={EMPRESA_NOME} logoUrl={EMPRESA_LOGO_URL} corPrimaria={EMPRESA_COR_PRIMARIA}>
        <div className="pa-public-card text-center">
          {/* Loading quote */}
          {state === "loading-quote" && (
            <div className="py-4">
              <div className="spinner-border" style={{ color: "var(--pub-cta)" }} role="status" />
              <div className="mt-3 text-muted">Carregando orçamento...</div>
            </div>
          )}

          {/* No token */}
          {state === "no-token" && (
            <div className="alert alert-warning">
              Link de aprovação inválido. Solicite um novo link à equipe.
            </div>
          )}

          {/* Idle — awaiting customer action */}
          {state === "idle" && (
            <>
              <h5 className="mb-1">Aprovação de Orçamento</h5>
              {quoteNumber && (
                <div className="text-muted mb-1">
                  Orçamento <strong>#{quoteNumber}</strong>
                </div>
              )}
              {clientName && <div className="text-muted mb-4 small text-break">{clientName}</div>}
              {quoteItems.length > 0 && (
                <div className="mb-4 text-start">
                  <table className="table table-sm table-borderless mb-1" style={{ fontSize: 14 }}>
                    <thead>
                      <tr className="small text-muted border-bottom">
                        <th>Item</th>
                        <th className="text-end">Qtd</th>
                        <th className="text-end">Unit.</th>
                        <th className="text-end">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {quoteItems.map((item, idx) => (
                        <tr key={idx} className="small">
                          <td className="text-break">{item.descricao}</td>
                          <td className="text-end">{item.quantidade}</td>
                          <td className="text-end">
                            {item.valorUnitario.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                          </td>
                          <td className="text-end">
                            {item.subtotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {quoteTotal !== null && (
                    <div className="text-end fw-semibold small border-top pt-1">
                      Total:{" "}
                      {quoteTotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                    </div>
                  )}
                </div>
              )}
              <p className="mb-4">
                Ao clicar no botão abaixo, você confirma a aprovação deste orçamento e autoriza o
                início da produção.
              </p>
              <button className="pa-public-btn" onClick={handleApprove}>
                Aprovar Orçamento
              </button>
            </>
          )}

          {/* Submitting */}
          {state === "submitting" && (
            <>
              <h5 className="mb-3">Aprovação de Orçamento</h5>
              <button className="pa-public-btn" disabled>
                <span className="spinner-border spinner-border-sm" role="status" />
                Aprovando...
              </button>
            </>
          )}

          {/* Success */}
          {state === "success" && (
            <div className="py-2">
              <div
                className="rounded-circle d-flex align-items-center justify-content-center mx-auto mb-3 bg-success-subtle"
                style={{ width: 64, height: 64 }}
              >
                <i className="bi bi-check-lg text-success" style={{ fontSize: 32 }} aria-hidden="true" />
              </div>
              <h5 className="mb-2">Orçamento Aprovado!</h5>
              <p className="text-muted">
                Nossa equipe já foi notificada e em breve seu pedido entra em produção. Avisaremos assim que estiver pronto.
              </p>
              <PublicContato whatsapp={EMPRESA_WHATSAPP} telefones={EMPRESA_TELEFONES} />
            </div>
          )}

          {/* Already approved */}
          {state === "already-approved" && (
            <div className="py-2">
              <div
                className="rounded-circle d-flex align-items-center justify-content-center mx-auto mb-3 bg-success-subtle"
                style={{ width: 64, height: 64 }}
              >
                <i className="bi bi-check-lg text-success" style={{ fontSize: 32 }} aria-hidden="true" />
              </div>
              <h5 className="mb-2">Orçamento já aprovado</h5>
              {quoteNumber && (
                <div className="text-muted mb-2 small">Orçamento <strong>#{quoteNumber}</strong></div>
              )}
              <p className="text-muted">
                Você já aprovou este orçamento anteriormente. Nossa equipe está cuidando do seu pedido.
              </p>
              <PublicContato whatsapp={EMPRESA_WHATSAPP} telefones={EMPRESA_TELEFONES} />
            </div>
          )}

          {/* Error */}
          {state === "error" && (
            <div className="py-2">
              <div className="alert alert-danger text-break">{errorMessage || "Ocorreu um erro inesperado."}</div>
              <p className="small text-muted">Tente novamente em instantes ou fale com a loja pelo WhatsApp.</p>
              <PublicContato whatsapp={EMPRESA_WHATSAPP} telefones={EMPRESA_TELEFONES} rotulo="Entre em contato:" />
            </div>
          )}
        </div>
      </PublicShell>
    </>
  );
}
