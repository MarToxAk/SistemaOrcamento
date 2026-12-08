"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import PasswordGate from "@/components/password-gate";
import AdminShell from "@/components/admin-shell/admin-shell";
import RecursosBootstrap from "../contas-receber/_shared/recursos-bootstrap";
import {
  STATUS_PILL,
  STATUS_ROTULO,
  type CotacaoResumo,
  type CotacaoStatus,
  type ErroApi,
  type ListaCotacoes,
} from "./_shared/tipos";
import estilos from "./lista.module.css";

const FILTROS: { valor: CotacaoStatus | ""; rotulo: string }[] = [
  { valor: "", rotulo: "Todas" },
  { valor: "RASCUNHO", rotulo: "Rascunho" },
  { valor: "ABERTA", rotulo: "Aberta" },
  { valor: "FECHADA", rotulo: "Fechada" },
  { valor: "CANCELADA", rotulo: "Cancelada" },
];

const TAMANHO = 20;
const ATRASO_BUSCA_MS = 350;

function mensagemDoErro(dados: unknown, padrao: string): string {
  const e = (dados ?? {}) as ErroApi;
  return e.mensagem ?? e.error ?? padrao;
}

function dataCurta(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function ListaDeCotacoes() {
  const [status, setStatus] = useState<CotacaoStatus | "">("");
  const [campoBusca, setCampoBusca] = useState("");
  const [busca, setBusca] = useState("");
  const [pagina, setPagina] = useState(1);
  const [lista, setLista] = useState<ListaCotacoes | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const requisicao = useRef(0);

  // Envio da busca com atraso; trocar a busca volta para a primeira pagina.
  useEffect(() => {
    const t = setTimeout(() => {
      setBusca(campoBusca.trim());
      setPagina(1);
    }, ATRASO_BUSCA_MS);
    return () => clearTimeout(t);
  }, [campoBusca]);

  const carregar = useCallback(async () => {
    const id = ++requisicao.current;
    setCarregando(true);
    setErro(null);
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (busca) params.set("q", busca);
    params.set("pagina", String(pagina));
    params.set("tamanho", String(TAMANHO));
    try {
      const res = await fetch(`/api/cotacoes?${params.toString()}`, { cache: "no-store" });
      const dados: unknown = await res.json().catch(() => null);
      if (id !== requisicao.current) return;
      if (!res.ok) {
        setErro(mensagemDoErro(dados, "Não foi possível carregar as cotações."));
        setLista(null);
      } else {
        setLista(dados as ListaCotacoes);
      }
    } catch {
      if (id !== requisicao.current) return;
      setErro("Não foi possível carregar as cotações.");
      setLista(null);
    } finally {
      if (id === requisicao.current) setCarregando(false);
    }
  }, [status, busca, pagina]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const totalPaginas = lista ? Math.max(1, Math.ceil(lista.total / lista.tamanho)) : 1;

  return (
    <div className="pa-card">
      <div className="pa-card-header">
        <div className="d-flex flex-wrap align-items-center gap-2 w-100">
          <div className="pa-seg" role="group" aria-label="Filtrar por status">
            {FILTROS.map((f) => (
              <button
                key={f.valor || "todas"}
                type="button"
                className={`pa-seg-btn${status === f.valor ? " pa-seg-btn-active" : ""}`}
                onClick={() => {
                  setStatus(f.valor);
                  setPagina(1);
                }}
              >
                {f.rotulo}
              </button>
            ))}
          </div>
          <input
            type="search"
            className={`form-control form-control-sm ms-auto ${estilos.busca}`}
            style={{ maxWidth: 320 }}
            placeholder="Buscar por número (C-0001) ou título"
            aria-label="Buscar por número (C-0001) ou título"
            value={campoBusca}
            onChange={(e) => setCampoBusca(e.target.value)}
          />
        </div>
      </div>
      <div className="pa-card-body pa-card-body-flush">
        {carregando && !lista ? (
          <div className="text-center py-5">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">Carregando...</span>
            </div>
          </div>
        ) : erro ? (
          <div className="pa-empty pa-empty-erro">
            <span>{erro}</span>
            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => void carregar()}>
              Tentar novamente
            </button>
          </div>
        ) : !lista || lista.itens.length === 0 ? (
          <div className="pa-empty">
            <span>Nenhuma cotação encontrada.</span>
          </div>
        ) : (
          <div className="table-responsive">
            <table className={`pa-table ${estilos.cartoes}`}>
              <thead>
                <tr>
                  <th>Número</th>
                  <th>Título</th>
                  <th className="text-end">Itens</th>
                  <th className="text-end">Fornecedores</th>
                  <th>Status</th>
                  <th>Atualizada em</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {lista.itens.map((c: CotacaoResumo) => (
                  <tr key={c.id}>
                    <td className={estilos.numero}>{c.numero}</td>
                    <td className={estilos.titulo}>{c.titulo ?? "Sem título"}</td>
                    <td className={`text-end ${estilos.contagem}`}>
                      <span className={estilos.soDesktop}>{c.totalItens}</span>
                      <span className={estilos.soMovel}>
                        {c.totalItens} {c.totalItens === 1 ? "item" : "itens"} · {c.totalFornecedores}{" "}
                        {c.totalFornecedores === 1 ? "fornecedor" : "fornecedores"}
                      </span>
                    </td>
                    <td className={`text-end ${estilos.fornecedores}`}>{c.totalFornecedores}</td>
                    <td className={estilos.status}>
                      <span className={`pa-pill pa-pill-${STATUS_PILL[c.status] ?? "secondary"}`}>
                        {STATUS_ROTULO[c.status] ?? c.status}
                      </span>
                    </td>
                    <td className={estilos.data}>{dataCurta(c.atualizadoEm)}</td>
                    <td className={`text-end ${estilos.abrir}`}>
                      <a href={`/cotacoes/${c.id}`} className="pa-link-btn" aria-label={`Abrir cotação ${c.numero}`}>
                        Abrir
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {lista && lista.total > lista.tamanho && (
        <div className="d-flex align-items-center justify-content-between p-3">
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            disabled={carregando || pagina <= 1}
            onClick={() => setPagina((p) => Math.max(1, p - 1))}
          >
            Anterior
          </button>
          <span className="small text-muted">
            Página {lista.pagina} de {totalPaginas}
          </span>
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            disabled={carregando || pagina >= totalPaginas}
            onClick={() => setPagina((p) => p + 1)}
          >
            Próxima
          </button>
        </div>
      )}
    </div>
  );
}

export default function CotacoesPage() {
  const router = useRouter();
  const [criando, setCriando] = useState(false);
  const [erroCriar, setErroCriar] = useState<string | null>(null);

  async function novaCotacao() {
    if (criando) return;
    setCriando(true);
    setErroCriar(null);
    try {
      const res = await fetch("/api/cotacoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const dados: unknown = await res.json().catch(() => null);
      if (!res.ok || !dados || typeof (dados as { id?: unknown }).id !== "string") {
        setErroCriar(mensagemDoErro(dados, "Não foi possível criar a cotação."));
        setCriando(false);
        return;
      }
      // A tela de detalhe e entregue pelo plano 61-11.
      router.push(`/cotacoes/${(dados as { id: string }).id}`);
    } catch {
      setErroCriar("Não foi possível criar a cotação.");
      setCriando(false);
    }
  }

  return (
    <PasswordGate
      title="Cotações"
      description="Esta área exibe preços de fornecedores e dados de compra. Digite a senha de configurações para continuar."
    >
      <RecursosBootstrap />
      <AdminShell
        activeHref="/cotacoes"
        title="Cotações"
        subtitle="Cotação de preços com fornecedores e concorrentes"
        actions={
          <button type="button" className="pa-btn-accent" onClick={() => void novaCotacao()} disabled={criando}>
            <i className="bi bi-plus-lg me-1" />
            {criando ? "Criando..." : "Nova cotação"}
          </button>
        }
      >
        {erroCriar && (
          <div className="pa-empty pa-empty-erro mb-3" role="alert">
            <span>{erroCriar}</span>
          </div>
        )}
        <ListaDeCotacoes />
      </AdminShell>
    </PasswordGate>
  );
}
