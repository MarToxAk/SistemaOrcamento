"use client";

import { useState } from "react";
import { chamarApi } from "../_shared/api";
import { acaoDaResposta, montarMatriz, textoAlerta } from "../_shared/matriz";
import { formatarPrecoTexto } from "../_shared/precos";
import { mensagemDoErro, rotuloOrigemResposta } from "../_shared/regras";
import type { ListaRespostas, LinhaMatriz, UltimoPrecoItem, UltimosPrecos } from "../_shared/tipos-respostas";
import { useCotacao } from "./cotacao-contexto";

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

/** AAAA-MM-DD em dd/mm/aaaa so cortando texto; qualquer outra coisa volta vazia. */
function diaBrasileiro(dia: string | null | undefined): string {
  const m = typeof dia === "string" ? /^(\d{4})-(\d{2})-(\d{2})/.exec(dia) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

interface Rascunho {
  preco: string;
  prazo: string;
  observacao: string;
}

const RASCUNHO_VAZIO: Rascunho = { preco: "", prazo: "", observacao: "" };

export interface ItemParaConferir {
  id: string;
  codigo: string;
  nome: string;
}

export interface RevisaoTabelaProps {
  lista: ListaRespostas;
  /** Payload de ultimos-precos; null quando a rota falhou (a matriz segue sem ultimo preco nem alerta). */
  ultimos: UltimosPrecos | null;
  /** Busca os payloads da pagina de novo no servidor. */
  onRecarregar: () => Promise<void>;
  /** Abre a conferencia de notas (D-10) para um item sem referencia de compra. */
  onConferirNotas: (item: ItemParaConferir) => void;
}

function UltimoPago({ ultimo, onConferir }: { ultimo: UltimoPrecoItem | null; onConferir: (() => void) | null }) {
  if (!ultimo) return <div className="small text-muted">Último preço pago indisponível.</div>;
  if (ultimo.semReferencia) {
    return (
      <div className="small text-muted">
        Sem referência de compra
        {onConferir ? (
          <button type="button" className="btn btn-sm btn-outline-secondary ms-2 py-0" onClick={onConferir}>
            Conferir notas
          </button>
        ) : null}
      </div>
    );
  }
  const fonte = ultimo.ultimo;
  if (!fonte) return <div className="small text-muted">Sem último preço pago.</div>;
  const somenteAthos = fonte.fonte === "athos" && ultimo.nfe === null;
  const data = diaBrasileiro(fonte.dia);
  return (
    <div className="small">
      <div>
        <span className="text-muted">Último pago: </span>
        <span className="fw-semibold">{formatarPrecoTexto(fonte.preco)}</span>
        {fonte.unidade ? <span> / {fonte.unidade}</span> : null}
      </div>
      <div className="d-flex flex-wrap align-items-center gap-1 text-muted">
        {fonte.fornecedorNome ? <span>{fonte.fornecedorNome}</span> : null}
        <span className={`pa-pill pa-pill-${fonte.fonte === "nfe" ? "info" : "secondary"}`}>
          {fonte.fonte === "nfe" ? "NF-e" : "Athos"}
        </span>
        {data ? <span>{data}</span> : null}
        {somenteAthos ? <span className="fst-italic">somente Athos</span> : null}
      </div>
    </div>
  );
}

/**
 * Passo 3 da etapa Respostas (D-06, D-08, D-09, D-21, D-22, COT-05): matriz item x fornecedor com origem, prazo,
 * situacao e alerta de preco, mais o ultimo preco pago ao lado de cada item. Somente precos ACEITOS contam na
 * comparacao. O navegador nao calcula dinheiro: formata os textos do servidor e envia o que o operador digitou como
 * texto. Todo texto da API e renderizado como texto React.
 */
export default function RevisaoTabela({ lista, ultimos, onRecarregar, onConferirNotas }: RevisaoTabelaProps) {
  const { cotacao } = useCotacao();
  const [erroGeral, setErroGeral] = useState("");
  const [aviso, setAviso] = useState("");
  const [aceitandoTodas, setAceitandoTodas] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [editando, setEditando] = useState<string | null>(null);
  const [rascunho, setRascunho] = useState<Rascunho>(RASCUNHO_VAZIO);

  if (!cotacao) return null;
  const cotacaoId = cotacao.id;
  const status = cotacao.status;
  const podeAlterar = acaoDaResposta(status, "PENDENTE").aceitar;
  const matriz: LinhaMatriz[] = montarMatriz({
    itens: lista.itens,
    fornecedores: lista.fornecedores,
    respostas: lista.respostas,
    ultimos,
  });

  function definirErro(chave: string, mensagem: string | null) {
    setErros((atual) => {
      const copia = { ...atual };
      if (mensagem) copia[chave] = mensagem;
      else delete copia[chave];
      return copia;
    });
  }

  async function aceitarTodas() {
    if (aceitandoTodas) return;
    setAceitandoTodas(true);
    setErroGeral("");
    setAviso("");
    try {
      const r = await chamarApi<{ aceitas: number }>(`/${cotacaoId}/respostas/aceitar`, {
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

  async function mudarSituacao(chave: string, respostaId: string, situacao: "ACEITA" | "DESCARTADA") {
    if (ocupado) return;
    setOcupado(chave);
    definirErro(chave, null);
    try {
      const r = await chamarApi(`/${cotacaoId}/respostas/${respostaId}`, { method: "PATCH", json: { situacao } });
      if (!r.ok) {
        definirErro(chave, mensagemDoErro(r.dados, "Não foi possível salvar o preço."));
        return;
      }
      await onRecarregar();
    } catch {
      definirErro(chave, "Não foi possível salvar o preço.");
    } finally {
      setOcupado(null);
    }
  }

  function abrirEdicao(chave: string, inicial: Rascunho) {
    setEditando(chave);
    setRascunho(inicial);
    definirErro(chave, null);
  }

  function fecharEdicao() {
    setEditando(null);
    setRascunho(RASCUNHO_VAZIO);
  }

  /** Prazo digitado: vazio = sem prazo, so digitos ate 3 posicoes; qualquer outra coisa e recusada. */
  function lerPrazo(texto: string): { ok: true; valor: number | null } | { ok: false } {
    const t = texto.trim();
    if (t === "") return { ok: true, valor: null };
    if (!/^\d{1,3}$/.test(t)) return { ok: false };
    return { ok: true, valor: Number.parseInt(t, 10) };
  }

  async function salvarEdicao(chave: string, respostaId: string, original: Rascunho) {
    const prazo = lerPrazo(rascunho.prazo);
    if (!prazo.ok) {
      definirErro(chave, "O prazo deve ter só números, em dias (de 0 a 365).");
      return;
    }
    const corpo: Record<string, unknown> = {};
    if (rascunho.preco.trim() !== original.preco) corpo.precoUnitario = rascunho.preco.trim();
    if (rascunho.prazo.trim() !== original.prazo) corpo.prazoDias = prazo.valor;
    if (rascunho.observacao.trim() !== original.observacao) corpo.observacao = rascunho.observacao.trim();
    if (Object.keys(corpo).length === 0) {
      fecharEdicao();
      return;
    }
    if (ocupado) return;
    setOcupado(chave);
    definirErro(chave, null);
    try {
      const r = await chamarApi(`/${cotacaoId}/respostas/${respostaId}`, { method: "PATCH", json: corpo });
      if (!r.ok) {
        definirErro(chave, mensagemDoErro(r.dados, "Não foi possível salvar o preço."));
        return;
      }
      fecharEdicao();
      await onRecarregar();
    } catch {
      definirErro(chave, "Não foi possível salvar o preço.");
    } finally {
      setOcupado(null);
    }
  }

  async function digitarPreco(chave: string, itemCodigo: string, fornecedorCodigo: string) {
    const prazo = lerPrazo(rascunho.prazo);
    if (rascunho.preco.trim() === "") {
      definirErro(chave, "Informe o preço.");
      return;
    }
    if (!prazo.ok) {
      definirErro(chave, "O prazo deve ter só números, em dias (de 0 a 365).");
      return;
    }
    if (ocupado) return;
    setOcupado(chave);
    definirErro(chave, null);
    try {
      const corpo: Record<string, unknown> = { itemCodigo, fornecedorCodigo, precoUnitario: rascunho.preco.trim() };
      if (prazo.valor !== null) corpo.prazoDias = prazo.valor;
      if (rascunho.observacao.trim() !== "") corpo.observacao = rascunho.observacao.trim();
      const r = await chamarApi(`/${cotacaoId}/respostas`, { method: "POST", json: corpo });
      if (!r.ok) {
        definirErro(chave, mensagemDoErro(r.dados, "Não foi possível salvar o preço."));
        return;
      }
      fecharEdicao();
      await onRecarregar();
    } catch {
      definirErro(chave, "Não foi possível salvar o preço.");
    } finally {
      setOcupado(null);
    }
  }

  function mudar(campo: keyof Rascunho, valor: string) {
    setRascunho((atual) => ({ ...atual, [campo]: valor }));
  }

  function Campos({ rotulo, trabalhando }: { rotulo: string; trabalhando: boolean }) {
    return (
      <div className="d-flex flex-column gap-1 mt-1">
        <input
          type="text"
          inputMode="decimal"
          className="form-control form-control-sm"
          aria-label={`Preço de ${rotulo}`}
          placeholder="Preço unitário"
          maxLength={30}
          value={rascunho.preco}
          disabled={trabalhando}
          onChange={(e) => mudar("preco", e.target.value)}
        />
        <input
          type="text"
          inputMode="numeric"
          className="form-control form-control-sm"
          aria-label={`Prazo em dias de ${rotulo}`}
          placeholder="Prazo (dias)"
          maxLength={3}
          value={rascunho.prazo}
          disabled={trabalhando}
          onChange={(e) => mudar("prazo", e.target.value)}
        />
        <input
          type="text"
          className="form-control form-control-sm"
          aria-label={`Observação de ${rotulo}`}
          placeholder="Observação"
          maxLength={500}
          value={rascunho.observacao}
          disabled={trabalhando}
          onChange={(e) => mudar("observacao", e.target.value)}
        />
      </div>
    );
  }

  return (
    <div className="pa-card mb-3">
      <div className="pa-card-header">
        <span className="fw-semibold">3. Revisar os preços</span>
        <span className="pa-card-header-count">({lista.resumo.total})</span>
      </div>
      <div className="pa-card-body">
        <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
          <span className="pa-pill pa-pill-warning">{lista.resumo.pendentes} pendente(s)</span>
          <span className="pa-pill pa-pill-success">{lista.resumo.aceitas} aceita(s)</span>
          <span className="pa-pill pa-pill-secondary">{lista.resumo.descartadas} descartada(s)</span>
          {podeAlterar ? (
            <button
              type="button"
              className="btn btn-sm btn-primary ms-auto"
              disabled={aceitandoTodas || lista.resumo.pendentes === 0}
              onClick={() => void aceitarTodas()}
            >
              {aceitandoTodas ? "Aceitando..." : `Aceitar todas as pendentes (${lista.resumo.pendentes})`}
            </button>
          ) : null}
        </div>

        <p className="small text-muted mb-3">
          Somente os preços aceitos contam na comparação. Preços importados entram como pendentes até você aceitar. O
          alerta aparece quando o preço cotado é maior que o último pago, na mesma unidade.
        </p>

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
        {ultimos?.cobertura.athosIndisponivel ? (
          <div className="small mb-2" role="status" style={{ color: "var(--pa-danger-text)" }}>
            O Athos está indisponível: parte dos últimos preços pagos não pôde ser consultada.
          </div>
        ) : null}

        {matriz.length === 0 || lista.fornecedores.length === 0 ? (
          <div className="pa-empty">
            <span>
              {matriz.length === 0
                ? "Esta cotação ainda não tem itens."
                : "Esta cotação ainda não tem fornecedores."}
            </span>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="pa-table">
              <thead>
                <tr>
                  <th style={{ minWidth: 240 }}>Item</th>
                  {lista.fornecedores.map((f) => (
                    <th key={f.id} style={{ minWidth: 200 }}>
                      <span className="text-nowrap">{f.codigo}</span> {f.nome}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matriz.map((linha) => (
                  <tr key={linha.item.id}>
                    <td>
                      <div>
                        <span className="fw-semibold">{linha.item.codigo}</span> {linha.item.nome}
                      </div>
                      <div className="small text-muted mb-1">
                        {linha.item.quantidade}
                        {linha.item.unidade ? ` ${linha.item.unidade}` : ""}
                      </div>
                      <UltimoPago
                        ultimo={linha.ultimo}
                        onConferir={
                          linha.ultimo && linha.ultimo.idprodutoAthos !== null && linha.ultimo.semReferencia && podeAlterar
                            ? () => onConferirNotas({ id: linha.item.id, codigo: linha.item.codigo, nome: linha.item.nome })
                            : null
                        }
                      />
                    </td>
                    {linha.celulas.map(({ fornecedor, celula }) => {
                      const chave = `${linha.item.codigo}|${fornecedor.codigo}`;
                      const rotulo = `${linha.item.codigo} de ${fornecedor.nome}`;
                      const trabalhando = ocupado === chave;
                      const emEdicao = editando === chave;
                      const erro = erros[chave];
                      const blocoErro = erro ? (
                        <div className="small mt-1" role="alert" style={{ color: "var(--pa-danger-text)" }}>
                          {erro}
                        </div>
                      ) : null;

                      if (celula.situacao === "SEM_RESPOSTA") {
                        const acoes = acaoDaResposta(status, "SEM_RESPOSTA");
                        return (
                          <td key={fornecedor.id}>
                            <span className="text-muted">Sem resposta</span>
                            {acoes.digitar && !emEdicao ? (
                              <div>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-secondary mt-1"
                                  onClick={() => abrirEdicao(chave, RASCUNHO_VAZIO)}
                                >
                                  Digitar preço
                                </button>
                              </div>
                            ) : null}
                            {acoes.digitar && emEdicao ? (
                              <>
                                {Campos({ rotulo, trabalhando })}
                                <div className="d-flex gap-1 mt-1">
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-primary"
                                    disabled={trabalhando}
                                    onClick={() => void digitarPreco(chave, linha.item.codigo, fornecedor.codigo)}
                                  >
                                    Salvar
                                  </button>
                                  <button type="button" className="btn btn-sm btn-outline-secondary" disabled={trabalhando} onClick={fecharEdicao}>
                                    Cancelar
                                  </button>
                                </div>
                              </>
                            ) : null}
                            {blocoErro}
                          </td>
                        );
                      }

                      const acoes = acaoDaResposta(status, celula.situacao);
                      const original: Rascunho = {
                        preco: celula.precoUnitario,
                        prazo: celula.prazoDias === null ? "" : String(celula.prazoDias),
                        observacao: celula.observacao ?? "",
                      };
                      const mostraAlerta = celula.alerta !== null && celula.situacao !== "DESCARTADA";
                      return (
                        <td key={fornecedor.id}>
                          <div className="fw-semibold">{formatarPrecoTexto(celula.precoUnitario)}</div>
                          <div className="small text-muted">
                            {celula.prazoDias !== null ? `${celula.prazoDias} dia(s)` : "Sem prazo"}
                          </div>
                          {celula.observacao ? <div className="small text-muted">{celula.observacao}</div> : null}
                          <div className="d-flex flex-wrap gap-1 my-1">
                            <span className="pa-pill pa-pill-secondary">{rotuloOrigemResposta(celula.origem)}</span>
                            <span className={`pa-pill pa-pill-${PILL_SITUACAO[celula.situacao] ?? "secondary"}`}>
                              {ROTULO_SITUACAO[celula.situacao] ?? celula.situacao}
                            </span>
                          </div>
                          {mostraAlerta && celula.alerta ? (
                            <div className="small mb-1">
                              <span className="pa-pill pa-pill-warning me-1">Acima do último pago</span>
                              {textoAlerta(celula.alerta)}
                            </div>
                          ) : null}
                          {emEdicao ? (
                            <>
                              {Campos({ rotulo, trabalhando })}
                              <div className="d-flex gap-1 mt-1">
                                <button
                                  type="button"
                                  className="btn btn-sm btn-primary"
                                  disabled={trabalhando}
                                  onClick={() => void salvarEdicao(chave, celula.respostaId, original)}
                                >
                                  Salvar
                                </button>
                                <button type="button" className="btn btn-sm btn-outline-secondary" disabled={trabalhando} onClick={fecharEdicao}>
                                  Cancelar
                                </button>
                              </div>
                            </>
                          ) : (
                            <div className="d-flex flex-wrap gap-1">
                              {acoes.aceitar ? (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-primary"
                                  disabled={trabalhando}
                                  aria-label={`${celula.situacao === "DESCARTADA" ? "Restaurar" : "Aceitar"} ${rotulo}`}
                                  onClick={() => void mudarSituacao(chave, celula.respostaId, "ACEITA")}
                                >
                                  {celula.situacao === "DESCARTADA" ? "Restaurar" : "Aceitar"}
                                </button>
                              ) : null}
                              {acoes.descartar ? (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-danger"
                                  disabled={trabalhando}
                                  aria-label={`Descartar ${rotulo}`}
                                  onClick={() => void mudarSituacao(chave, celula.respostaId, "DESCARTADA")}
                                >
                                  Descartar
                                </button>
                              ) : null}
                              {acoes.editar ? (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-secondary"
                                  disabled={trabalhando}
                                  aria-label={`Editar ${rotulo}`}
                                  onClick={() => abrirEdicao(chave, original)}
                                >
                                  Editar
                                </button>
                              ) : null}
                            </div>
                          )}
                          {blocoErro}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
