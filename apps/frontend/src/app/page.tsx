"use client";
import { useEffect, useState } from "react";
import AdminShell from "@/components/admin-shell/admin-shell";
import RecursosBootstrap from "@/components/recursos-bootstrap";

type Quote = {
  id: string;
  internalNumber?: number;
  body?: { idorcamento?: number; cliente?: { nome?: string; nomefantasia?: string; telefone?: string | null; email?: string | null } };
  statusKey?: string;
  statusLabel?: string;
  customer?: { nome?: string; nomefantasia?: string };
  chatwootConversationUrl?: string | null;
  chatwootContactUrl?: string | null;
  createdAt: string;
  updatedAt: string;
  total?: number;
};

const STATUS_PILL: Record<string, string> = {
  pendente: "pa-pill-warning",
  enviado: "pa-pill-secondary",
  aprovado: "pa-pill-success",
  pagamento_parcial: "pa-pill-warning",
  em_producao: "pa-pill-info",
  pronto_para_entrega: "pa-pill-success",
  entregue: "pa-pill-secondary",
  cancelado: "pa-pill-danger",
  recusado: "pa-pill-danger",
};

function getQuoteIdentifier(quote: Quote): string {
  if (quote.body?.idorcamento && Number.isFinite(quote.body.idorcamento)) {
    return String(Math.trunc(quote.body.idorcamento));
  }
  if (quote.internalNumber && Number.isFinite(quote.internalNumber)) {
    return String(Math.trunc(quote.internalNumber));
  }
  return quote.id;
}

function parseQuotesResponse(data: unknown): Quote[] {
  if (Array.isArray(data)) {
    return data as Quote[];
  }

  if (data && typeof data === "object") {
    const maybeData = (data as { data?: unknown }).data;
    if (Array.isArray(maybeData)) {
      return maybeData as Quote[];
    }
  }

  return [];
}
function getParamFromUrl(param: string): string {
  if (typeof window === "undefined") return "";
  const params = new URLSearchParams(window.location.search);
  return params.get(param) || "";
}

export default function OrcamentosListPage() {
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState("");

  useEffect(() => {
    async function fetchQuotes() {
      setLoading(true);
      setErro("");
      try {
        const res = await fetch("/api/quotes");
        if (!res.ok) throw new Error("Erro ao buscar orçamentos");
        const data: unknown = await res.json();
        setQuotes(parseQuotesResponse(data));
      } catch (e) {
        setErro("Não foi possível carregar os orçamentos.");
      } finally {
        setLoading(false);
      }
    }
    fetchQuotes();
  }, []);

  // Parâmetros do Chatwoot
  const chatid = getParamFromUrl("chatid");
  const accountId = getParamFromUrl("account_id");

  return (
    <>
      <RecursosBootstrap />
      <AdminShell
        activeHref="/orcamento"
        title="Lista de Orçamentos"
        subtitle="Consulte, filtre e acompanhe seus orçamentos em tempo real"
      >
        <div className="pa-card">
          <div className="pa-card-body pa-card-body-flush">
            {loading ? (
              <div className="text-center py-5">
                <div className="spinner-border pa-spinner" role="status">
                  <span className="visually-hidden">Carregando...</span>
                </div>
                <div className="mt-2">Carregando orçamentos...</div>
              </div>
            ) : erro ? (
              <div className="pa-empty pa-empty-erro" role="alert">
                <span>{erro}</span>
              </div>
            ) : quotes.length === 0 ? (
              <div className="pa-empty">
                <div>
                  <div>Nenhum orçamento encontrado.</div>
                  <div className="small text-muted">Crie um novo orçamento para começar.</div>
                </div>
              </div>
            ) : (
              <div className="pa-table-scroll">
                <table className="pa-table">
                  <thead>
                    <tr>
                      <th scope="col">Número</th>
                      <th scope="col">Cliente</th>
                      <th scope="col">Status</th>
                      <th scope="col">Atualizado</th>
                      <th scope="col">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {quotes.map((q) => (
                      <tr key={q.id}>
                        <td>{q.body?.idorcamento ?? q.internalNumber ?? q.id}</td>
                        <td className="pa-td-cliente">
                          <span className="text-truncate">
                            {q.body?.cliente?.nome || q.body?.cliente?.nomefantasia || q.customer?.nome || 'Nome não disponível'}
                          </span>
                        </td>
                        <td>
                          <span className={`pa-pill ${STATUS_PILL[((q.statusKey ?? "").toString()).toLowerCase()] ?? "pa-pill-secondary"}`}>
                            {q.statusLabel ?? q.statusKey ?? 'Indefinido'}
                          </span>
                        </td>
                        <td>{new Date(q.updatedAt).toLocaleString("pt-BR")}</td>
                        <td>
                          <a
                            className="pa-link-btn"
                            href={`/orcamento/${getQuoteIdentifier(q)}?chatid=${chatid}&account_id=${accountId}`}
                          >Detalhes</a>
                          { (q.chatwootConversationUrl || q.chatwootContactUrl) && (
                            <a
                              className="pa-link-btn ms-2"
                              href={q.chatwootConversationUrl ?? q.chatwootContactUrl ?? "#"}
                              target="_blank"
                              rel="noopener noreferrer"
                            >Abrir conversa</a>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </AdminShell>
    </>
  );
}
