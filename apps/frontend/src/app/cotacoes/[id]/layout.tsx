"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, usePathname } from "next/navigation";
import PasswordGate from "@/components/password-gate";
import AdminShell from "@/components/admin-shell/admin-shell";
import RecursosBootstrap from "../../contas-receber/_shared/recursos-bootstrap";
import { CotacaoProvider } from "../_componentes/cotacao-contexto";
import { chamarApi } from "../_shared/api";
import { acoesDoStatus, motivoNaoAbrir, mensagemDoErro } from "../_shared/regras";
import { STATUS_PILL, STATUS_ROTULO, type CotacaoDetalhe } from "../_shared/tipos";

type AcaoCiclo = "abrir" | "fechar" | "reabrir" | "cancelar";

const CONFIRMACOES: Partial<Record<AcaoCiclo, string>> = {
  cancelar: "Cancelar esta cotação? Os links enviados aos fornecedores deixam de funcionar.",
  reabrir: "Reabrir esta cotação? Ela volta a aceitar respostas de preço.",
};

const ROTULO_ACAO: Record<AcaoCiclo, string> = {
  abrir: "Abrir cotação",
  fechar: "Fechar cotação",
  reabrir: "Reabrir",
  cancelar: "Cancelar cotação",
};

const ETAPAS: { sufixo: string; rotulo: string }[] = [
  { sufixo: "", rotulo: "Itens e fornecedores" },
  { sufixo: "/respostas", rotulo: "Respostas" },
  { sufixo: "/concorrentes", rotulo: "Concorrentes" },
  { sufixo: "/comparacao", rotulo: "Comparação" },
  { sufixo: "/envio", rotulo: "Envio" },
];

function Moldura({ id, children }: { id: string; children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  const [cotacao, setCotacao] = useState<CotacaoDetalhe | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [naoEncontrada, setNaoEncontrada] = useState(false);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [executando, setExecutando] = useState<AcaoCiclo | "titulo" | null>(null);
  const [titulo, setTitulo] = useState("");
  const requisicao = useRef(0);

  const recarregar = useCallback(async () => {
    const n = ++requisicao.current;
    setErro(null);
    try {
      const r = await chamarApi<CotacaoDetalhe>(`/${encodeURIComponent(id)}`);
      if (n !== requisicao.current) return;
      if (r.status === 404) {
        setNaoEncontrada(true);
        setCotacao(null);
      } else if (!r.ok || !r.dados) {
        setErro(mensagemDoErro(r.dados, "Não foi possível carregar a cotação."));
        setCotacao(null);
      } else {
        setNaoEncontrada(false);
        setCotacao(r.dados);
        setTitulo(r.dados.titulo ?? "");
      }
    } catch {
      if (n !== requisicao.current) return;
      setErro("Não foi possível carregar a cotação.");
      setCotacao(null);
    } finally {
      if (n === requisicao.current) setCarregando(false);
    }
  }, [id]);

  const aplicarDetalhe = useCallback((detalhe: CotacaoDetalhe) => {
    requisicao.current++;
    setCotacao(detalhe);
    setTitulo(detalhe.titulo ?? "");
    setCarregando(false);
    setErro(null);
  }, []);

  useEffect(() => {
    setCarregando(true);
    void recarregar();
  }, [recarregar]);

  async function executar(acao: AcaoCiclo) {
    if (executando) return;
    const pergunta = CONFIRMACOES[acao];
    if (pergunta && !window.confirm(pergunta)) return;
    setExecutando(acao);
    setErroAcao(null);
    try {
      const r = await chamarApi<CotacaoDetalhe>(`/${encodeURIComponent(id)}/${acao}`, { method: "POST", json: {} });
      if (!r.ok || !r.dados) {
        setErroAcao(mensagemDoErro(r.dados, "Não foi possível concluir a ação."));
        // Status pode ter mudado em outra aba: relê o servidor.
        if (r.status === 409) await recarregar();
      } else {
        aplicarDetalhe(r.dados);
      }
    } catch {
      setErroAcao("Não foi possível concluir a ação.");
    } finally {
      setExecutando(null);
    }
  }

  async function salvarTitulo() {
    if (!cotacao || executando) return;
    setExecutando("titulo");
    setErroAcao(null);
    try {
      const r = await chamarApi<CotacaoDetalhe>(`/${encodeURIComponent(id)}`, { method: "PATCH", json: { titulo: titulo.trim() } });
      if (!r.ok || !r.dados) setErroAcao(mensagemDoErro(r.dados, "Não foi possível salvar o título."));
      else aplicarDetalhe(r.dados);
    } catch {
      setErroAcao("Não foi possível salvar o título.");
    } finally {
      setExecutando(null);
    }
  }

  const valor = { cotacao, carregando, erro, recarregar, aplicarDetalhe };
  const acoes = acoesDoStatus(cotacao?.status);
  const bloqueioAbrir = cotacao
    ? motivoNaoAbrir({ totalItens: cotacao.itens.length, totalFornecedores: cotacao.fornecedores.length })
    : null;
  const tituloMudou = !!cotacao && titulo.trim() !== (cotacao.titulo ?? "");
  const base = `/cotacoes/${id}`;

  let conteudo: React.ReactNode;
  if (carregando && !cotacao) {
    conteudo = (
      <div className="text-center py-5">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Carregando...</span>
        </div>
      </div>
    );
  } else if (naoEncontrada) {
    conteudo = (
      <div className="pa-empty">
        <span>Cotação não encontrada.</span>
      </div>
    );
  } else if (erro || !cotacao) {
    conteudo = (
      <div className="pa-empty pa-empty-erro" role="alert">
        <span>{erro ?? "Não foi possível carregar a cotação."}</span>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => void recarregar()}>
          Tentar novamente
        </button>
      </div>
    );
  } else {
    conteudo = (
      <CotacaoProvider valor={valor}>
        <div className="pa-card mb-3">
          <div className="pa-card-body">
            <div className="d-flex flex-wrap align-items-center gap-2">
              <span className="fw-semibold">{cotacao.numero}</span>
              <span className={`pa-pill pa-pill-${STATUS_PILL[cotacao.status] ?? "secondary"}`}>
                {STATUS_ROTULO[cotacao.status] ?? cotacao.status}
              </span>
              <div className="ms-auto d-flex flex-wrap gap-2">
                {acoes.abrir && (
                  <button
                    type="button"
                    className="pa-btn-accent"
                    disabled={!!executando || bloqueioAbrir !== null}
                    title={bloqueioAbrir ?? undefined}
                    onClick={() => void executar("abrir")}
                  >
                    {executando === "abrir" ? "Abrindo..." : ROTULO_ACAO.abrir}
                  </button>
                )}
                {acoes.fechar && (
                  <button type="button" className="pa-btn-accent" disabled={!!executando} onClick={() => void executar("fechar")}>
                    {executando === "fechar" ? "Fechando..." : ROTULO_ACAO.fechar}
                  </button>
                )}
                {acoes.reabrir && (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary"
                    disabled={!!executando}
                    onClick={() => void executar("reabrir")}
                  >
                    {executando === "reabrir" ? "Reabrindo..." : ROTULO_ACAO.reabrir}
                  </button>
                )}
                {acoes.cancelar && (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-danger"
                    disabled={!!executando}
                    onClick={() => void executar("cancelar")}
                  >
                    {executando === "cancelar" ? "Cancelando..." : ROTULO_ACAO.cancelar}
                  </button>
                )}
              </div>
            </div>
            {acoes.abrir && bloqueioAbrir && <div className="small text-muted mt-2">{bloqueioAbrir}</div>}
            <div className="d-flex flex-wrap align-items-center gap-2 mt-3">
              <label className="small text-muted mb-0" htmlFor="cotacao-titulo">
                Título
              </label>
              <input
                id="cotacao-titulo"
                type="text"
                className="form-control form-control-sm"
                style={{ maxWidth: 420 }}
                maxLength={200}
                placeholder="Ex.: Material de escritório de dezembro"
                value={titulo}
                disabled={!acoes.editarItens || executando === "titulo"}
                onChange={(e) => setTitulo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && tituloMudou) {
                    e.preventDefault();
                    void salvarTitulo();
                  }
                }}
              />
              {acoes.editarItens && (
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  disabled={!tituloMudou || executando === "titulo"}
                  onClick={() => void salvarTitulo()}
                >
                  {executando === "titulo" ? "Salvando..." : "Salvar título"}
                </button>
              )}
            </div>
            {erroAcao && (
              <div className="small mt-2" role="alert" style={{ color: "var(--pa-danger-text)" }}>
                {erroAcao}
              </div>
            )}
          </div>
        </div>

        <nav className="mb-3" aria-label="Etapas da cotação">
          <div className="pa-seg" style={{ flexWrap: "wrap" }}>
            {ETAPAS.map((e) => {
              const href = `${base}${e.sufixo}`;
              const ativa = e.sufixo === "" ? pathname === base : pathname.startsWith(href);
              return (
                <a
                  key={href}
                  href={href}
                  className={`pa-seg-btn${ativa ? " pa-seg-btn-active" : ""}`}
                  style={{ textDecoration: "none" }}
                  aria-current={ativa ? "page" : undefined}
                >
                  {e.rotulo}
                </a>
              );
            })}
          </div>
        </nav>

        {children}
      </CotacaoProvider>
    );
  }

  return (
    <AdminShell
      activeHref="/cotacoes"
      title={cotacao ? `Cotação ${cotacao.numero}` : "Cotação"}
      subtitle={cotacao?.titulo ?? "Cotação de preços com fornecedores e concorrentes"}
      actions={
        <a href="/cotacoes" className="pa-link-btn">
          <i className="bi bi-arrow-left me-1" />
          Voltar para a lista
        </a>
      }
    >
      {conteudo}
    </AdminShell>
  );
}

export default function CotacaoLayout({ children }: { children: React.ReactNode }) {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  return (
    <PasswordGate
      title="Cotação"
      description="Esta área exibe preços de fornecedores e dados de compra. Digite a senha de configurações para continuar."
    >
      <RecursosBootstrap />
      {id ? <Moldura key={id} id={id}>{children}</Moldura> : null}
    </PasswordGate>
  );
}
