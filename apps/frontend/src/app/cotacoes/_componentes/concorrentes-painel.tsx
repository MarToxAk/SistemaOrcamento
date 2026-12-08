"use client";

import { useId, useRef, useState } from "react";
import { safeHttpUrl } from "@/lib/safe-url";
import { chamarApi } from "../_shared/api";
import { lerArquivoImportacao, validarArquivo } from "../_shared/arquivo";
import { baixarArquivo } from "../_shared/download";
import { acaoDaResposta } from "../_shared/matriz";
import { formatarPrecoTexto, selecionarMenorEMaior } from "../_shared/precos";
import { mensagemDoErro } from "../_shared/regras";
import type { LinhaConcorrente, ResumoImportacao, UltimosPrecos } from "../_shared/tipos-respostas";
import { useCotacao } from "./cotacao-contexto";

const LIMITE_ERROS_NA_TELA = 100;

const PILL_SITUACAO: Record<string, string> = {
  PENDENTE: "warning",
  ACEITA: "success",
  DESCARTADA: "secondary",
};

const ROTULO_SITUACAO: Record<string, string> = {
  PENDENTE: "Pendente",
  ACEITA: "Aceita",
  DESCARTADA: "Descartada",
};

/** AAAA-MM-DD em dd/mm/aaaa, so cortando texto; qualquer outra coisa volta vazia. */
function dataCurtaDia(dia: string | null): string {
  const m = typeof dia === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(dia) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

interface Rascunho {
  preco: string;
  url: string;
  dataConsulta: string;
  observacao: string;
}

function rascunhoDe(linha: LinhaConcorrente): Rascunho {
  return {
    preco: linha.preco,
    url: linha.url ?? "",
    dataConsulta: linha.dataConsulta ?? "",
    observacao: linha.observacao ?? "",
  };
}

/** Link so para http e https; qualquer outro valor aparece como texto simples. */
function LinkConcorrente({ url }: { url: string }) {
  const seguro = safeHttpUrl(url);
  if (!seguro) return <span className="small text-muted text-break">{url}</span>;
  return (
    <a href={seguro} target="_blank" rel="noopener noreferrer" className="small text-break">
      Abrir página
    </a>
  );
}

export interface ConcorrentesPainelProps {
  concorrentes: LinhaConcorrente[];
  /** Payload de ultimos-precos; null quando a rota falhou (o painel segue sem o preco de venda). */
  ultimos: UltimosPrecos | null;
  /** Busca os dois payloads de novo no servidor. */
  onRecarregar: () => Promise<void>;
}

/**
 * Precos de concorrentes e sites (D-05, COT-11): modelo CSV, importacao, revisao linha a linha e, ao lado de cada
 * item, o preco de venda atual do Athos e o menor e o maior preco ACEITO. Estes valores sao so referencia de preco de
 * venda: nunca entram na matriz de fornecedores nem em total algum. O navegador nao calcula dinheiro; todo texto da
 * API e renderizado como texto React.
 */
export default function ConcorrentesPainel({ concorrentes, ultimos, onRecarregar }: ConcorrentesPainelProps) {
  const { cotacao } = useCotacao();
  const [aviso, setAviso] = useState("");
  const [erroGeral, setErroGeral] = useState("");
  const [importando, setImportando] = useState(false);
  const [baixando, setBaixando] = useState(false);
  const [aceitandoTodas, setAceitandoTodas] = useState(false);
  const [resumo, setResumo] = useState<ResumoImportacao | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [editando, setEditando] = useState<string | null>(null);
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const entradaArquivo = useRef<HTMLInputElement>(null);
  const baseId = useId();

  if (!cotacao) return null;
  const cotacaoId = cotacao.id;
  const status = cotacao.status;
  const editavel = acaoDaResposta(status, "PENDENTE").editar;
  const pendentes = concorrentes.filter((c) => c.situacao === "PENDENTE").length;

  function definirErro(id: string, mensagem: string | null) {
    setErros((atual) => {
      const copia = { ...atual };
      if (mensagem) copia[id] = mensagem;
      else delete copia[id];
      return copia;
    });
  }

  async function baixarModelo() {
    if (baixando) return;
    setBaixando(true);
    setErroGeral("");
    try {
      const r = await baixarArquivo(`/${cotacaoId}/modelo-concorrentes`, "modelo-concorrentes.csv");
      if (!r.ok) setErroGeral(r.erro);
    } finally {
      setBaixando(false);
    }
  }

  async function importar(arquivo: File | undefined) {
    if (!arquivo || importando) return;
    setErroGeral("");
    setAviso("");
    setResumo(null);
    const validacao = validarArquivo({ nome: arquivo.name, tamanho: arquivo.size });
    if (!validacao.ok) {
      setErroGeral(validacao.erro);
      return;
    }
    if (validacao.formato !== "csv") {
      setErroGeral("Os preços de concorrentes são importados somente em CSV.");
      return;
    }
    setImportando(true);
    try {
      const leitura = await lerArquivoImportacao(arquivo);
      if (!leitura.ok) {
        setErroGeral(leitura.erro);
        return;
      }
      if (leitura.formato !== "csv") {
        setErroGeral("Os preços de concorrentes são importados somente em CSV.");
        return;
      }
      const r = await chamarApi<ResumoImportacao>(`/${cotacaoId}/importar`, {
        method: "POST",
        json: { tipo: "concorrente", formato: "csv", arquivoNome: leitura.arquivoNome, texto: leitura.texto },
      });
      if (!r.ok || !r.dados) {
        setErroGeral(mensagemDoErro(r.dados, "Não foi possível importar o arquivo."));
        return;
      }
      setResumo(r.dados);
      await onRecarregar();
    } catch {
      setErroGeral("Não foi possível importar o arquivo.");
    } finally {
      setImportando(false);
      if (entradaArquivo.current) entradaArquivo.current.value = "";
    }
  }

  async function aceitarTodas() {
    if (aceitandoTodas) return;
    setAceitandoTodas(true);
    setErroGeral("");
    setAviso("");
    try {
      const r = await chamarApi<{ aceitas: number }>(`/${cotacaoId}/concorrentes/aceitar`, {
        method: "POST",
        json: { todasPendentes: true },
      });
      if (!r.ok) {
        setErroGeral(mensagemDoErro(r.dados, "Não foi possível aceitar os preços pendentes."));
        return;
      }
      setAviso(`${r.dados?.aceitas ?? 0} preço(s) aceito(s).`);
      await onRecarregar();
    } catch {
      setErroGeral("Não foi possível aceitar os preços pendentes.");
    } finally {
      setAceitandoTodas(false);
    }
  }

  async function atualizar(linha: LinhaConcorrente, corpo: Record<string, string>, aoConcluir?: () => void) {
    if (ocupado) return;
    setOcupado(linha.id);
    definirErro(linha.id, null);
    try {
      const r = await chamarApi(`/${cotacaoId}/concorrentes/${linha.id}`, { method: "PATCH", json: corpo });
      if (!r.ok) {
        definirErro(linha.id, mensagemDoErro(r.dados, "Não foi possível salvar o preço."));
        return;
      }
      aoConcluir?.();
      await onRecarregar();
    } catch {
      definirErro(linha.id, "Não foi possível salvar o preço.");
    } finally {
      setOcupado(null);
    }
  }

  function abrirEdicao(linha: LinhaConcorrente) {
    setEditando(linha.id);
    setRascunho(rascunhoDe(linha));
    definirErro(linha.id, null);
  }

  function fecharEdicao() {
    setEditando(null);
    setRascunho(null);
  }

  async function salvarEdicao(linha: LinhaConcorrente) {
    if (!rascunho) return;
    const original = rascunhoDe(linha);
    const corpo: Record<string, string> = {};
    if (rascunho.preco.trim() !== original.preco) corpo.preco = rascunho.preco.trim();
    if (rascunho.url.trim() !== original.url) corpo.url = rascunho.url.trim();
    if (rascunho.dataConsulta.trim() !== original.dataConsulta) corpo.dataConsulta = rascunho.dataConsulta.trim();
    if (rascunho.observacao.trim() !== original.observacao) corpo.observacao = rascunho.observacao.trim();
    if (Object.keys(corpo).length === 0) {
      fecharEdicao();
      return;
    }
    await atualizar(linha, corpo, fecharEdicao);
  }

  function mudar(campo: keyof Rascunho, valor: string) {
    setRascunho((atual) => (atual ? { ...atual, [campo]: valor } : atual));
  }

  return (
    <div className="pa-card mb-3">
      <div className="pa-card-header">
        <span className="fw-semibold">Preços de concorrentes e sites</span>
        <span className="pa-card-header-count">({concorrentes.length})</span>
      </div>
      <div className="pa-card-body">
        <p className="small text-muted mb-3">
          Os valores vêm de um CSV preenchido por uma IA externa: nada é coletado automaticamente de sites. Servem
          apenas como referência de preço de venda e nunca entram na comparação de fornecedores nem em nenhum total.
        </p>

        <div className="d-flex flex-wrap align-items-end gap-2 mb-2">
          <button type="button" className="btn btn-sm btn-outline-secondary" disabled={baixando} onClick={() => void baixarModelo()}>
            {baixando ? "Baixando..." : "Baixar modelo CSV"}
          </button>
          {editavel ? (
            <>
              <div>
                <label className="form-label small text-muted mb-1" htmlFor={`${baseId}-arquivo`}>
                  Importar CSV preenchido
                </label>
                <input
                  ref={entradaArquivo}
                  id={`${baseId}-arquivo`}
                  type="file"
                  accept=".csv"
                  className="form-control form-control-sm"
                  disabled={importando}
                  onChange={(e) => void importar(e.target.files?.[0])}
                />
              </div>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={aceitandoTodas || pendentes === 0}
                onClick={() => void aceitarTodas()}
              >
                {aceitandoTodas ? "Aceitando..." : `Aceitar todas as pendentes (${pendentes})`}
              </button>
            </>
          ) : (
            <span className="small text-muted">Esta cotação não aceita mais alterações nos preços de concorrentes.</span>
          )}
          {importando ? <span className="small text-muted">Importando...</span> : null}
        </div>

        {erroGeral ? (
          <div className="small mb-2" role="alert" style={{ color: "var(--pa-danger-text)" }}>
            {erroGeral}
          </div>
        ) : null}
        {aviso ? (
          <div className="small mb-2" role="status">
            {aviso}
          </div>
        ) : null}

        {resumo ? (
          <div className="mb-3" role="status">
            <div className="small">
              {resumo.linhasLidas} linha(s) lida(s), {resumo.linhasGravadas} gravada(s), {resumo.linhasMantidas}{" "}
              mantida(s), {resumo.semPreco} sem preço.
            </div>
            {resumo.avisos.map((texto, i) => (
              <div key={`aviso-${i}`} className="small text-muted">
                {texto}
              </div>
            ))}
            {resumo.errosTotal > 0 ? (
              <div className="mt-2">
                <div className="small fw-semibold" style={{ color: "var(--pa-danger-text)" }}>
                  {resumo.errosTotal} linha(s) com erro
                  {resumo.errosTotal > LIMITE_ERROS_NA_TELA ? ` (mostrando as ${LIMITE_ERROS_NA_TELA} primeiras)` : ""}
                </div>
                <div className="table-responsive">
                  <table className="pa-table">
                    <thead>
                      <tr>
                        <th>Linha</th>
                        <th>Problema</th>
                      </tr>
                    </thead>
                    <tbody>
                      {resumo.erros.slice(0, LIMITE_ERROS_NA_TELA).map((e, i) => (
                        <tr key={`${e.linha}-${i}`}>
                          <td className="text-nowrap">{e.linha}</td>
                          <td>{e.mensagem}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {ultimos?.cobertura.athosIndisponivel ? (
          <div className="small mb-2" role="status" style={{ color: "var(--pa-danger-text)" }}>
            O Athos está indisponível: os preços de venda atuais não puderam ser consultados.
          </div>
        ) : null}

        {cotacao.itens.length === 0 ? (
          <div className="pa-empty">
            <span>Esta cotação ainda não tem itens.</span>
          </div>
        ) : (
          <div className="d-flex flex-column gap-3">
            {cotacao.itens.map((item) => {
              const linhas = concorrentes.filter((c) => c.itemCodigo === item.codigo);
              const aceitas = linhas.filter((c) => c.situacao === "ACEITA").map((c) => c.preco);
              const { menor, maior } = selecionarMenorEMaior(aceitas);
              const referencia = ultimos?.itens.find((u) => u.itemCodigo === item.codigo) ?? null;
              let precoVenda: React.ReactNode;
              if (!ultimos) precoVenda = <span className="text-muted">—</span>;
              else if (item.idprodutoAthos === null || !referencia || referencia.precoVenda === null) {
                precoVenda = <span className="text-muted">Sem preço de venda no Athos</span>;
              } else {
                precoVenda = (
                  <>
                    <span className="fw-semibold">{formatarPrecoTexto(referencia.precoVenda)}</span>
                    {referencia.precoVendaEmPromocao ? <span className="pa-pill pa-pill-info ms-1">em promoção</span> : null}
                  </>
                );
              }
              return (
                <div key={item.id} className="border rounded p-2">
                  <div className="d-flex flex-wrap align-items-baseline gap-2 mb-2">
                    <span className="fw-semibold">{item.codigo}</span>
                    <span>{item.nome}</span>
                  </div>
                  <div className="row g-2 small mb-2">
                    <div className="col-12 col-md-4">
                      <div className="text-muted">Preço de venda atual (Athos)</div>
                      <div>{precoVenda}</div>
                    </div>
                    <div className="col-6 col-md-4">
                      <div className="text-muted">Menor preço aceito</div>
                      <div className="fw-semibold">{menor === null ? "—" : formatarPrecoTexto(menor)}</div>
                    </div>
                    <div className="col-6 col-md-4">
                      <div className="text-muted">Maior preço aceito</div>
                      <div className="fw-semibold">{maior === null ? "—" : formatarPrecoTexto(maior)}</div>
                    </div>
                  </div>
                  {linhas.length === 0 ? (
                    <div className="small text-muted">Nenhum preço de concorrente para este item.</div>
                  ) : (
                    <div className="table-responsive">
                      <table className="pa-table">
                        <thead>
                          <tr>
                            <th>Fonte</th>
                            <th className="text-end">Preço</th>
                            <th>Link</th>
                            <th>Consulta</th>
                            <th>Situação</th>
                            {editavel ? <th>Ações</th> : null}
                          </tr>
                        </thead>
                        <tbody>
                          {linhas.map((linha) => {
                            const acoes = acaoDaResposta(status, linha.situacao);
                            const trabalhando = ocupado === linha.id;
                            const emEdicao = editando === linha.id && rascunho !== null;
                            const erro = erros[linha.id];
                            return (
                              <tr key={linha.id}>
                                <td>
                                  {linha.fonte}
                                  {linha.observacao ? <div className="small text-muted">{linha.observacao}</div> : null}
                                  {erro ? (
                                    <div className="small mt-1" role="alert" style={{ color: "var(--pa-danger-text)" }}>
                                      {erro}
                                    </div>
                                  ) : null}
                                  {emEdicao && rascunho ? (
                                    <div className="row g-2 mt-1">
                                      <div className="col-6 col-md-3">
                                        <input
                                          type="text"
                                          inputMode="decimal"
                                          className="form-control form-control-sm"
                                          aria-label={`Preço de ${linha.fonte} para ${item.codigo}`}
                                          value={rascunho.preco}
                                          disabled={trabalhando}
                                          onChange={(e) => mudar("preco", e.target.value)}
                                        />
                                      </div>
                                      <div className="col-6 col-md-3">
                                        <input
                                          type="text"
                                          className="form-control form-control-sm"
                                          aria-label={`Data da consulta de ${linha.fonte} para ${item.codigo} (AAAA-MM-DD)`}
                                          placeholder="AAAA-MM-DD"
                                          maxLength={10}
                                          value={rascunho.dataConsulta}
                                          disabled={trabalhando}
                                          onChange={(e) => mudar("dataConsulta", e.target.value)}
                                        />
                                      </div>
                                      <div className="col-12 col-md-6">
                                        <input
                                          type="text"
                                          className="form-control form-control-sm"
                                          aria-label={`Link de ${linha.fonte} para ${item.codigo}`}
                                          placeholder="https://"
                                          maxLength={500}
                                          value={rascunho.url}
                                          disabled={trabalhando}
                                          onChange={(e) => mudar("url", e.target.value)}
                                        />
                                      </div>
                                      <div className="col-12">
                                        <input
                                          type="text"
                                          className="form-control form-control-sm"
                                          aria-label={`Observação de ${linha.fonte} para ${item.codigo}`}
                                          placeholder="Observação"
                                          maxLength={500}
                                          value={rascunho.observacao}
                                          disabled={trabalhando}
                                          onChange={(e) => mudar("observacao", e.target.value)}
                                        />
                                      </div>
                                    </div>
                                  ) : null}
                                </td>
                                <td className="text-end text-nowrap">{formatarPrecoTexto(linha.preco)}</td>
                                <td>{linha.url ? <LinkConcorrente url={linha.url} /> : <span className="text-muted">—</span>}</td>
                                <td className="text-nowrap">{dataCurtaDia(linha.dataConsulta) || "—"}</td>
                                <td>
                                  <span className={`pa-pill pa-pill-${PILL_SITUACAO[linha.situacao] ?? "secondary"}`}>
                                    {ROTULO_SITUACAO[linha.situacao] ?? linha.situacao}
                                  </span>
                                </td>
                                {editavel ? (
                                  <td>
                                    <div className="d-flex flex-wrap gap-1">
                                      {emEdicao ? (
                                        <>
                                          <button
                                            type="button"
                                            className="btn btn-sm btn-primary"
                                            disabled={trabalhando}
                                            onClick={() => void salvarEdicao(linha)}
                                          >
                                            Salvar
                                          </button>
                                          <button
                                            type="button"
                                            className="btn btn-sm btn-outline-secondary"
                                            disabled={trabalhando}
                                            onClick={fecharEdicao}
                                          >
                                            Cancelar
                                          </button>
                                        </>
                                      ) : (
                                        <>
                                          {acoes.aceitar ? (
                                            <button
                                              type="button"
                                              className="btn btn-sm btn-primary"
                                              disabled={trabalhando}
                                              onClick={() => void atualizar(linha, { situacao: "ACEITA" })}
                                            >
                                              {linha.situacao === "DESCARTADA" ? "Restaurar" : "Aceitar"}
                                            </button>
                                          ) : null}
                                          {acoes.descartar ? (
                                            <button
                                              type="button"
                                              className="btn btn-sm btn-outline-danger"
                                              disabled={trabalhando}
                                              onClick={() => void atualizar(linha, { situacao: "DESCARTADA" })}
                                            >
                                              Descartar
                                            </button>
                                          ) : null}
                                          {acoes.editar ? (
                                            <button
                                              type="button"
                                              className="btn btn-sm btn-outline-secondary"
                                              disabled={trabalhando}
                                              onClick={() => abrirEdicao(linha)}
                                            >
                                              Editar
                                            </button>
                                          ) : null}
                                        </>
                                      )}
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
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
