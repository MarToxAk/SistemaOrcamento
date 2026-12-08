"use client";

import { useEffect, useId, useState } from "react";
import { chamarApi } from "../_shared/api";
import { acoesDoStatus, formatarDocumentoTexto, mensagemDoErro } from "../_shared/regras";
import { STATUS_ROTULO, type FornecedorBusca, type FornecedorCotacao } from "../_shared/tipos";
import { useCotacao } from "./cotacao-contexto";
import FornecedorForm, { PREENCHIMENTO_MANUAL } from "./fornecedor-form";
import type { ModoFornecedorForm, PreenchimentoFornecedor } from "./fornecedor-form";
import LinkFornecedor from "./link-fornecedor";
import SugestoesPainel from "./sugestoes-painel";

/** Corpo de GET /api/cotacoes/busca/fornecedores?q=. */
interface RespostaBusca {
  resultados: FornecedorBusca[];
  athosIndisponivel: boolean;
}

const MIN_CHARS = 2;
const DEBOUNCE_MS = 350;

const ORIGEM_PILL: Record<FornecedorBusca["origem"], { rotulo: string; variante: string }> = {
  registro: { rotulo: "Cadastro", variante: "success" },
  athos: { rotulo: "Athos", variante: "info" },
  sefaz: { rotulo: "NF-e", variante: "secondary" },
};

function chaveDocumento(documento: string | null | undefined): string {
  return (documento ?? "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
}

/** True quando o resultado da busca ja e um dos fornecedores da cotacao (so para desabilitar o botao; o servidor decide). */
function jaNaCotacao(hit: FornecedorBusca, fornecedores: FornecedorCotacao[]): boolean {
  const doc = chaveDocumento(hit.documento);
  return fornecedores.some(
    (f) =>
      (hit.registroId !== undefined && f.registroId === hit.registroId) ||
      (hit.idfornecedorAthos !== undefined && f.idfornecedorAthos === hit.idfornecedorAthos) ||
      (doc !== "" && chaveDocumento(f.documento) === doc),
  );
}

function dadosDoResultado(hit: FornecedorBusca): PreenchimentoFornecedor {
  return {
    origem: hit.origem,
    registroId: hit.registroId ?? null,
    idfornecedorAthos: hit.idfornecedorAthos ?? null,
    documento: hit.documento,
    nome: hit.nome,
    whatsapp: hit.whatsapp,
    email: hit.email,
  };
}

/**
 * Fornecedores da cotacao (D-11, D-12, D-17): busca nas tres fontes (cadastro proprio, Athos e emitentes de NF-e),
 * complemento de WhatsApp, e-mail e observacoes no cadastro deste sistema (nunca no Athos), edicao, remocao, codigos
 * F01.., link publico por fornecedor e sugestoes por historico. Todo texto da API e renderizado como texto React.
 */
export default function FornecedoresPainel() {
  const { cotacao, recarregar } = useCotacao();
  const [termo, setTermo] = useState("");
  const [resultados, setResultados] = useState<FornecedorBusca[]>([]);
  const [athosIndisponivel, setAthosIndisponivel] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [erroBusca, setErroBusca] = useState("");
  const [formulario, setFormulario] = useState<ModoFornecedorForm | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState<string | null>(null);
  const baseId = useId();

  useEffect(() => {
    const texto = termo.trim();
    if (texto.length < MIN_CHARS) {
      setResultados([]);
      setAthosIndisponivel(false);
      setErroBusca("");
      setBuscando(false);
      return;
    }
    const controller = new AbortController();
    const t = window.setTimeout(() => {
      setBuscando(true);
      setErroBusca("");
      const qs = new URLSearchParams({ q: texto });
      chamarApi<RespostaBusca>(`/busca/fornecedores?${qs.toString()}`, { signal: controller.signal })
        .then((r) => {
          if (controller.signal.aborted) return;
          if (!r.ok || !r.dados || !Array.isArray(r.dados.resultados)) {
            setResultados([]);
            setAthosIndisponivel(false);
            setErroBusca(mensagemDoErro(r.dados, "Falha ao buscar fornecedores."));
          } else {
            setResultados(r.dados.resultados);
            setAthosIndisponivel(r.dados.athosIndisponivel === true);
          }
        })
        .catch((e: unknown) => {
          if ((e as { name?: string })?.name === "AbortError") return;
          setResultados([]);
          setErroBusca("Falha ao buscar fornecedores.");
        })
        .finally(() => {
          if (!controller.signal.aborted) setBuscando(false);
        });
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(t);
      controller.abort();
    };
  }, [termo]);

  if (!cotacao) return null;
  const acoes = acoesDoStatus(cotacao.status);
  const editavel = acoes.editarFornecedores;
  const id = cotacao.id;
  const fornecedores = cotacao.fornecedores;

  function definirErro(fornecedorId: string, mensagem: string | null) {
    setErros((atual) => {
      const copia = { ...atual };
      if (mensagem) copia[fornecedorId] = mensagem;
      else delete copia[fornecedorId];
      return copia;
    });
  }

  async function aoSalvar() {
    setFormulario(null);
    await recarregar();
  }

  async function remover(f: FornecedorCotacao) {
    if (ocupado) return;
    if (
      !window.confirm(
        `Remover o fornecedor ${f.codigo} (${f.nome}) da cotação? As respostas de preço dele também serão removidas e o código não será reaproveitado.`,
      )
    ) {
      return;
    }
    setOcupado(f.id);
    definirErro(f.id, null);
    try {
      const r = await chamarApi(`/${id}/fornecedores/${f.id}`, { method: "DELETE" });
      if (!r.ok) {
        definirErro(f.id, mensagemDoErro(r.dados, "Não foi possível remover o fornecedor."));
        return;
      }
      await recarregar();
    } catch {
      definirErro(f.id, "Não foi possível remover o fornecedor.");
    } finally {
      setOcupado(null);
    }
  }

  return (
    <div className="pa-card mb-3">
      <div className="pa-card-header">
        <span className="fw-semibold">Fornecedores</span>
        <span className="pa-card-header-count">({fornecedores.length})</span>
      </div>
      <div className="pa-card-body">
        {editavel ? (
          <div className="d-flex flex-column gap-3 mb-3">
            <SugestoesPainel onEscolher={(dados) => setFormulario({ tipo: "adicionar", dados })} />

            <div>
              <label className="form-label small fw-semibold mb-1" htmlFor={`${baseId}-busca`}>
                Buscar fornecedor
              </label>
              <div className="d-flex flex-wrap gap-2">
                <input
                  id={`${baseId}-busca`}
                  type="search"
                  className="form-control form-control-sm"
                  style={{ maxWidth: 420 }}
                  placeholder="Nome ou CNPJ (cadastro, Athos e notas fiscais)"
                  maxLength={60}
                  value={termo}
                  onChange={(e) => setTermo(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  onClick={() => setFormulario({ tipo: "adicionar", dados: PREENCHIMENTO_MANUAL })}
                >
                  Fornecedor novo
                </button>
              </div>
              <div className="form-text">Digite ao menos 2 letras. Os contatos que você completar ficam só neste sistema.</div>

              {athosIndisponivel ? (
                <div className="alert alert-warning small py-2 mt-2 mb-0">
                  O Athos não respondeu agora: o resultado traz só o cadastro próprio e as notas fiscais.
                </div>
              ) : null}
              {erroBusca ? (
                <div className="small mt-2" role="alert" style={{ color: "var(--pa-danger-text)" }}>
                  {erroBusca}
                </div>
              ) : null}
              {buscando ? <div className="small text-muted mt-2">Buscando...</div> : null}
              {!buscando && !erroBusca && termo.trim().length >= MIN_CHARS && resultados.length === 0 ? (
                <div className="small text-muted mt-2">Nenhum fornecedor encontrado. Use &quot;Fornecedor novo&quot; para cadastrar.</div>
              ) : null}

              {resultados.length > 0 ? (
                <ul className="list-group mt-2">
                  {resultados.map((hit, i) => {
                    const pill = ORIGEM_PILL[hit.origem] ?? { rotulo: String(hit.origem), variante: "secondary" };
                    const repetido = jaNaCotacao(hit, fornecedores);
                    const contatos = [hit.whatsapp, hit.email].filter((c): c is string => !!c);
                    return (
                      <li
                        key={`${hit.origem}-${hit.registroId ?? hit.idfornecedorAthos ?? hit.documento ?? i}`}
                        className="list-group-item d-flex flex-wrap align-items-center gap-2"
                      >
                        <div className="flex-grow-1" style={{ minWidth: 220 }}>
                          <div className="fw-semibold">{hit.nome}</div>
                          <div className="small text-muted">
                            {hit.documento ? formatarDocumentoTexto(hit.documento) : "Sem documento"}
                            {contatos.length > 0 ? ` · ${contatos.join(" · ")}` : ""}
                          </div>
                        </div>
                        <span className={`pa-pill pa-pill-${pill.variante}`}>{pill.rotulo}</span>
                        {repetido ? (
                          <span className="pa-pill pa-pill-success">Já na cotação</span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-primary"
                            aria-label={`Adicionar ${hit.nome} à cotação`}
                            onClick={() => setFormulario({ tipo: "adicionar", dados: dadosDoResultado(hit) })}
                          >
                            Adicionar
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="small text-muted mb-3">
            Cotação {STATUS_ROTULO[cotacao.status] ?? cotacao.status}: os fornecedores não podem mais ser alterados.
          </div>
        )}

        {fornecedores.length === 0 ? (
          <div className="pa-empty">
            <span>Nenhum fornecedor ainda. Busque no cadastro, no Athos ou nas notas fiscais, ou use as sugestões.</span>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="pa-table">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Nome</th>
                  <th>Documento</th>
                  <th>WhatsApp</th>
                  <th>E-mail</th>
                  <th>Link público</th>
                  {editavel ? <th>Ações</th> : null}
                </tr>
              </thead>
              <tbody>
                {fornecedores.map((f) => {
                  const trabalhando = ocupado === f.id;
                  const erro = erros[f.id];
                  return (
                    <tr key={f.id}>
                      <td className="fw-semibold text-nowrap">{f.codigo}</td>
                      <td>
                        {f.nome}
                        {f.observacao ? <div className="small text-muted">{f.observacao}</div> : null}
                        {erro ? (
                          <div className="small mt-1" role="alert" style={{ color: "var(--pa-danger-text)" }}>
                            {erro}
                          </div>
                        ) : null}
                      </td>
                      <td className="text-nowrap">{f.documento ? formatarDocumentoTexto(f.documento) : ""}</td>
                      <td className="text-nowrap">{f.whatsapp ?? ""}</td>
                      <td>{f.email ?? ""}</td>
                      <td>
                        <LinkFornecedor cotacaoId={id} fornecedor={f} podeGerar={editavel} onAlterado={recarregar} />
                      </td>
                      {editavel ? (
                        <td>
                          <div className="d-flex flex-wrap gap-1">
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-secondary"
                              aria-label={`Editar fornecedor ${f.codigo}`}
                              disabled={trabalhando}
                              onClick={() => setFormulario({ tipo: "editar", fornecedor: f })}
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-danger"
                              aria-label={`Remover fornecedor ${f.codigo}`}
                              disabled={trabalhando}
                              onClick={() => void remover(f)}
                            >
                              Remover
                            </button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {formulario ? (
        <FornecedorForm
          key={formulario.tipo === "editar" ? formulario.fornecedor.id : `novo-${formulario.dados.origem}-${formulario.dados.nome}`}
          cotacaoId={id}
          modo={formulario}
          onSalvo={aoSalvar}
          onFechar={() => setFormulario(null)}
        />
      ) : null}
    </div>
  );
}
