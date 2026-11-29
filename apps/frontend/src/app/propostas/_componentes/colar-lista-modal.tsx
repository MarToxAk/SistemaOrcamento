"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { AnaliseLista } from "../_shared/tipos";
import {
  contarPrevia,
  linhasDaAnalise,
  montarItensLote,
  podeConfirmarLote,
  resumoAnalise,
  validarTextoColado,
} from "../_shared/formatadores";
import type { ItemLote, LinhaPrevia } from "../_shared/formatadores";
import { INSTRUCAO_IA_CSV, decodificarBytes, interpretarCsvItens } from "../_shared/importar-csv";

const LIMITE_BYTES_CSV = 200 * 1024;

interface ColarListaModalProps {
  /** Pede a previa ao servidor (nunca ha parser de colagem no navegador). `erro` e a mensagem original do servidor. */
  onAnalisar: (texto: string) => Promise<{ erro: string | null; analise: AnaliseLista | null }>;
  /** Cria os itens avulsos de uma vez; devolve a mensagem de erro do servidor ou null quando aceitou. */
  onConfirmar: (itens: ItemLote[]) => Promise<string | null>;
  onFechar: () => void;
}

/**
 * "Colar lista": cola o pedido do orgao, ve a previa do que o servidor entendeu, corrige ou remove as linhas
 * marcadas e cria os itens avulsos com uma confirmacao. A previa e exatamente o que o servidor devolveu; o navegador
 * so deixa o operador corrigir campos. Todo texto (colado ou vindo da API) e renderizado como texto React.
 */
export default function ColarListaModal({ onAnalisar, onConfirmar, onFechar }: ColarListaModalProps) {
  const titulo = useId();
  const [texto, setTexto] = useState("");
  const [linhas, setLinhas] = useState<LinhaPrevia[] | null>(null);
  const [pendente, setPendente] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // Importacao de CSV: numero da linha original de cada linha emitida (D-28) e avisos do leitor (D-27).
  const [mapaLinhas, setMapaLinhas] = useState<number[] | null>(null);
  const [avisosCsv, setAvisosCsv] = useState<string[]>([]);
  const [instrucaoVisivel, setInstrucaoVisivel] = useState(false);
  const [instrucaoAviso, setInstrucaoAviso] = useState<string | null>(null);
  const inputArquivo = useRef<HTMLInputElement>(null);
  const campoInstrucao = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key === "Escape" && !pendente) onFechar();
    }
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [pendente, onFechar]);

  async function analisar(textoParaAnalisar: string = texto) {
    if (pendente) return;
    // WR-04: uma nova analise (ou uma que falha) nunca deixa a previa anterior na tela com dados de outro texto.
    setLinhas(null);
    const recusa = validarTextoColado(textoParaAnalisar);
    if (recusa) {
      setErro(recusa);
      return;
    }
    setPendente(true);
    setErro(null);
    const resposta = await onAnalisar(textoParaAnalisar);
    setPendente(false);
    if (resposta.erro || !resposta.analise) {
      setErro(resposta.erro ?? "Não foi possível analisar a lista.");
      return;
    }
    // Nova analise substitui a previa (e as correcoes) anterior.
    setLinhas(linhasDaAnalise(resposta.analise));
  }

  async function aoEscolherArquivo(evento: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = evento.target.files?.[0];
    // Permite escolher o mesmo arquivo de novo depois.
    evento.target.value = "";
    if (!arquivo || pendente) return;
    if (arquivo.size > LIMITE_BYTES_CSV) {
      setErro("Arquivo grande demais (máximo 200 KB).");
      return;
    }
    let leitura: ReturnType<typeof interpretarCsvItens>;
    try {
      const buffer = await arquivo.arrayBuffer();
      leitura = interpretarCsvItens(decodificarBytes(new Uint8Array(buffer)));
    } catch {
      setErro("Não foi possível ler o arquivo.");
      return;
    }
    if (!leitura.ok) {
      setErro(leitura.erro);
      return;
    }
    setErro(null);
    setTexto(leitura.texto);
    setMapaLinhas(leitura.linhasOrigem);
    setAvisosCsv(leitura.avisos);
    await analisar(leitura.texto);
  }

  async function copiarInstrucao() {
    setInstrucaoAviso(null);
    try {
      if (typeof navigator === "undefined" || !navigator.clipboard) throw new Error("sem area de transferencia");
      await navigator.clipboard.writeText(INSTRUCAO_IA_CSV);
      setInstrucaoAviso("Instrução copiada.");
    } catch {
      // Area de transferencia bloqueada (por exemplo dentro do Chatwoot): mostra o texto para copiar na mao.
      setInstrucaoVisivel(true);
      setInstrucaoAviso("Selecione e copie o texto.");
      setTimeout(() => campoInstrucao.current?.select(), 0);
    }
  }

  function alterar(indice: number, campos: Partial<LinhaPrevia>) {
    setLinhas((atual) =>
      atual ? atual.map((l, i) => (i === indice ? { ...l, ...campos, corrigida: true } : l)) : atual,
    );
  }

  function remover(indice: number) {
    setLinhas((atual) => (atual ? atual.map((l, i) => (i === indice ? { ...l, removida: true } : l)) : atual));
  }

  function linhaExibida(linha: number | undefined): number | undefined {
    if (linha === undefined) return undefined;
    return mapaLinhas ? (mapaLinhas[linha - 1] ?? linha) : linha;
  }

  const itens = montarItensLote(linhas);
  const contagem = contarPrevia(linhas);

  async function confirmar() {
    if (!podeConfirmarLote({ itens, pendente })) return;
    setPendente(true);
    setErro(null);
    const mensagem = await onConfirmar(itens);
    setPendente(false);
    if (mensagem) {
      // O servidor recusou (inclusive limite de itens): nada mudou, a previa continua para o operador ajustar.
      setErro(mensagem);
      return;
    }
    setTexto("");
    setLinhas(null);
    setMapaLinhas(null);
    setAvisosCsv([]);
    onFechar();
  }

  return (
    <>
      <div className="modal-backdrop show" />
      <div className="modal d-block" tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titulo}>
        <div className="modal-dialog modal-xl modal-dialog-scrollable">
          <div className="modal-content">
            <div className="modal-header">
              <h5 className="modal-title" id={titulo}>
                Colar lista
              </h5>
            </div>
            <div className="modal-body">
              <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-primary"
                  disabled={pendente}
                  onClick={() => inputArquivo.current?.click()}
                >
                  <i className="bi bi-filetype-csv me-1" aria-hidden="true" />
                  Importar CSV
                </button>
                <input
                  ref={inputArquivo}
                  type="file"
                  accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
                  className="d-none"
                  aria-label="Arquivo CSV de itens"
                  onChange={(e) => void aoEscolherArquivo(e)}
                />
                <a
                  className="btn btn-sm btn-outline-secondary"
                  href="/modelo-itens-proposta.csv"
                  download="modelo-itens-proposta.csv"
                >
                  <i className="bi bi-download me-1" aria-hidden="true" />
                  Baixar modelo CSV
                </a>
                <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => void copiarInstrucao()}>
                  <i className="bi bi-clipboard me-1" aria-hidden="true" />
                  Copiar instrução para IA
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-link"
                  aria-expanded={instrucaoVisivel}
                  onClick={() => setInstrucaoVisivel((v) => !v)}
                >
                  {instrucaoVisivel ? "Ocultar instrução" : "Ver instrução"}
                </button>
                {/* IN-07: a regiao existe sempre para o leitor de tela anunciar o texto quando ele muda. */}
                <span className="small text-muted" role="status" aria-live="polite">
                  {instrucaoAviso}
                </span>
              </div>
              {instrucaoVisivel ? (
                <textarea
                  ref={campoInstrucao}
                  className="form-control form-control-sm mb-3"
                  rows={9}
                  readOnly
                  aria-label="Instrução para IA"
                  value={INSTRUCAO_IA_CSV}
                  onFocus={(e) => e.currentTarget.select()}
                />
              ) : null}
              <label className="form-label small mb-1" htmlFor={`${titulo}-texto`}>
                Cole aqui a lista (um item por linha)
              </label>
              <textarea
                id={`${titulo}-texto`}
                className="form-control form-control-sm"
                rows={6}
                value={texto}
                disabled={pendente}
                onChange={(e) => {
                  setTexto(e.target.value);
                  // A numeracao e os avisos do CSV deixam de valer quando o texto muda.
                  setMapaLinhas(null);
                  setAvisosCsv([]);
                }}
              />
              <div className="form-text mb-2">
                Formatos aceitos: &quot;nome; quantidade&quot;, &quot;nome; quantidade; unidade&quot;, colunas de planilha, ou a
                quantidade no início ou no fim da linha.
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline-primary mb-3"
                disabled={pendente || texto.trim() === ""}
                onClick={() => void analisar(texto)}
              >
                {pendente ? "Aguarde..." : "Analisar"}
              </button>

              {linhas ? (
                <>
                  {avisosCsv.map((aviso) => (
                    <div key={aviso} className="alert alert-info small">
                      {aviso}
                    </div>
                  ))}
                  <div className="small text-muted mb-2">{resumoAnalise(contagem)}</div>
                  <div className="table-responsive">
                    <table className="table table-sm align-middle">
                      <thead>
                        <tr>
                          <th scope="col">Linha</th>
                          <th scope="col">Nome</th>
                          <th scope="col">Quantidade</th>
                          <th scope="col">Unidade</th>
                          <th scope="col">
                            <span className="visually-hidden">Ações</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {linhas.map((l, i) => {
                          if (l.removida) return null;
                          if (l.ignorada) {
                            return (
                              <tr key={i} className="text-muted">
                                <td>{linhaExibida(l.linha)}</td>
                                <td colSpan={4}>Cabeçalho ignorado: {l.textoOriginal}</td>
                              </tr>
                            );
                          }
                          const pendenteDeCorrecao = !!l.erro && l.corrigida !== true;
                          return (
                            <tr key={i} className={pendenteDeCorrecao ? "table-warning" : ""}>
                              <td>{linhaExibida(l.linha)}</td>
                              <td>
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  aria-label={`Nome da linha ${linhaExibida(l.linha)}`}
                                  maxLength={200}
                                  value={l.nome ?? ""}
                                  disabled={pendente}
                                  onChange={(e) => alterar(i, { nome: e.target.value })}
                                />
                                {l.erro ? <div className="small text-danger mt-1">{l.erro}</div> : null}
                              </td>
                              <td style={{ width: "9rem" }}>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  className="form-control form-control-sm"
                                  aria-label={`Quantidade da linha ${linhaExibida(l.linha)}`}
                                  maxLength={10}
                                  value={String(l.quantidade ?? "")}
                                  disabled={pendente}
                                  onChange={(e) => alterar(i, { quantidade: e.target.value })}
                                />
                              </td>
                              <td style={{ width: "6rem" }}>
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  aria-label={`Unidade da linha ${linhaExibida(l.linha)}`}
                                  maxLength={10}
                                  placeholder="UN"
                                  value={l.unidade ?? ""}
                                  disabled={pendente}
                                  onChange={(e) => alterar(i, { unidade: e.target.value })}
                                />
                              </td>
                              <td className="text-end">
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-danger"
                                  disabled={pendente}
                                  onClick={() => remover(i)}
                                >
                                  Remover linha
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : null}

              {erro ? (
                <div className="alert alert-warning mt-3 mb-0" role="alert">
                  {erro}
                </div>
              ) : null}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-outline-secondary" disabled={pendente} onClick={onFechar}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!podeConfirmarLote({ itens, pendente })}
                onClick={() => void confirmar()}
              >
                {itens.length === 1 ? "Adicionar 1 item" : `Adicionar ${itens.length} itens`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
