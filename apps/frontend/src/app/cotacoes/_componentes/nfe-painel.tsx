"use client";

import { useEffect, useId, useState } from "react";
import { chamarApi } from "../_shared/api";
import { formatarPrecoTexto } from "../_shared/precos";
import { formatarDocumentoTexto, mensagemDoErro } from "../_shared/regras";
import type { CandidatoNfe, CoberturaNfe } from "../_shared/tipos-respostas";
import { useCotacao } from "./cotacao-contexto";
import type { ItemParaConferir } from "./revisao-tabela";

interface ResultadoSincronizacao {
  itens: { notasProcessadas: number; itensCriados: number; notasSemItens: number; notasInvalidas: number; restantes: number };
  casamento: { avaliadas: number; porEan: number; porMemoria: number; porReferencia: number; ambiguas: number; semCasamento: number };
}

interface ResultadoCandidatos {
  itemId: string;
  itemCodigo: string;
  palavras: string[];
  candidatos: CandidatoNfe[];
}

/** AAAA-MM-DD (ou data ISO) em dd/mm/aaaa so cortando texto; qualquer outra coisa volta vazia. */
function diaBrasileiro(valor: string | null | undefined): string {
  const m = typeof valor === "string" ? /^(\d{4})-(\d{2})-(\d{2})/.exec(valor) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

export interface NfePainelProps {
  /** Cobertura vinda de ultimos-precos; null quando a rota falhou. */
  cobertura: CoberturaNfe | null;
  /** Item aberto para conferencia de notas (D-10); null = dialogo fechado. */
  itemParaConferir: ItemParaConferir | null;
  onFecharConferencia: () => void;
  /** Busca os payloads da pagina de novo no servidor. */
  onRecarregar: () => Promise<void>;
}

/**
 * Itens das NF-e (D-10, COT-06): mostra a cobertura, atualiza os itens das notas e, para um item sem referencia de
 * compra, lista as linhas de NF-e candidatas para o operador confirmar uma. A lista e so sugestao; a confirmacao
 * exige um clique por linha e e gravada somente neste sistema (nunca no Athos). Todo texto da API e texto React.
 */
export default function NfePainel({ cobertura, itemParaConferir, onFecharConferencia, onRecarregar }: NfePainelProps) {
  const { cotacao } = useCotacao();
  const [sincronizando, setSincronizando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoSincronizacao | null>(null);
  const [erro, setErro] = useState("");
  const [candidatos, setCandidatos] = useState<ResultadoCandidatos | null>(null);
  const [carregandoCandidatos, setCarregandoCandidatos] = useState(false);
  const [erroCandidatos, setErroCandidatos] = useState("");
  const [vinculando, setVinculando] = useState<string | null>(null);
  const tituloId = useId();
  const cotacaoId = cotacao?.id ?? null;
  const itemId = itemParaConferir?.id ?? null;

  useEffect(() => {
    if (!cotacaoId || !itemId) {
      setCandidatos(null);
      setErroCandidatos("");
      return;
    }
    let cancelado = false;
    setCarregandoCandidatos(true);
    setErroCandidatos("");
    setCandidatos(null);
    (async () => {
      try {
        const r = await chamarApi<ResultadoCandidatos>(`/${cotacaoId}/itens/${itemId}/candidatos-nfe`);
        if (cancelado) return;
        if (!r.ok || !r.dados) {
          setErroCandidatos(mensagemDoErro(r.dados, "Não foi possível buscar as notas."));
          return;
        }
        setCandidatos(r.dados);
      } catch {
        if (!cancelado) setErroCandidatos("Não foi possível buscar as notas.");
      } finally {
        if (!cancelado) setCarregandoCandidatos(false);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [cotacaoId, itemId]);

  if (!cotacao) return null;
  const idCotacao = cotacao.id;

  async function sincronizar() {
    if (sincronizando) return;
    setSincronizando(true);
    setErro("");
    try {
      const r = await chamarApi<ResultadoSincronizacao>("/nfe-itens/sincronizar", { method: "POST", json: {} });
      if (!r.ok || !r.dados) {
        setErro(mensagemDoErro(r.dados, "Não foi possível atualizar os itens das notas."));
        return;
      }
      setResultado(r.dados);
      await onRecarregar();
    } catch {
      setErro("Não foi possível atualizar os itens das notas.");
    } finally {
      setSincronizando(false);
    }
  }

  async function vincular(candidato: CandidatoNfe) {
    if (!itemParaConferir || vinculando) return;
    setVinculando(candidato.notaEntradaItemId);
    setErroCandidatos("");
    try {
      const r = await chamarApi(`/${idCotacao}/itens/${itemParaConferir.id}/vincular-nfe`, {
        method: "POST",
        json: { notaEntradaItemId: candidato.notaEntradaItemId },
      });
      if (!r.ok) {
        setErroCandidatos(mensagemDoErro(r.dados, "Não foi possível confirmar este produto."));
        return;
      }
      await onRecarregar();
      onFecharConferencia();
    } catch {
      setErroCandidatos("Não foi possível confirmar este produto.");
    } finally {
      setVinculando(null);
    }
  }

  return (
    <>
      <div className="pa-card mb-3">
        <div className="pa-card-header">
          <span className="fw-semibold">Itens das notas fiscais (NF-e)</span>
        </div>
        <div className="pa-card-body">
          <div className="d-flex flex-wrap align-items-center gap-2">
            <span className="small" role="status">
              {cobertura
                ? `${cobertura.nfe.comItens} notas com itens de ${cobertura.nfe.totalNfe} no total`
                : "Cobertura das notas indisponível."}
            </span>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary"
              disabled={sincronizando}
              onClick={() => void sincronizar()}
            >
              {sincronizando ? "Atualizando..." : "Atualizar itens das notas"}
            </button>
          </div>
          <div className="small text-muted mt-1">
            Lê os itens das notas que ainda faltam e tenta ligá-los aos produtos do Athos. Se sobrarem notas, clique de novo.
          </div>
          {resultado ? (
            <div className="small mt-2" role="status">
              {resultado.itens.notasProcessadas} nota(s) lida(s), {resultado.itens.itensCriados} item(ns) novo(s),{" "}
              {resultado.itens.notasSemItens} sem itens, {resultado.itens.notasInvalidas} inválida(s).
              {resultado.itens.restantes > 0
                ? ` Ainda restam ${resultado.itens.restantes} nota(s): clique de novo para continuar.`
                : " Nenhuma nota restante."}
            </div>
          ) : null}
          {erro ? (
            <div className="small mt-2" role="alert" style={{ color: "var(--pa-danger-text)" }}>
              {erro}
            </div>
          ) : null}
        </div>
      </div>

      {itemParaConferir ? (
        <div className="pa-modal-backdrop">
          <div
            className="pa-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby={tituloId}
            style={{ width: "min(960px, calc(100vw - 24px))" }}
          >
            <div className="pa-modal-header">
              <h2 className="h6 mb-0" id={tituloId}>
                Conferir notas: {itemParaConferir.codigo} {itemParaConferir.nome}
              </h2>
            </div>
            <div className="pa-modal-body">
              <p className="small text-muted">
                Estas linhas de notas parecem com o item, mas é só uma sugestão. Confirme apenas se for o mesmo produto.
                A confirmação é salva somente neste sistema e nunca altera o Athos.
              </p>
              {carregandoCandidatos ? (
                <div className="text-center py-3">
                  <div className="spinner-border spinner-border-sm text-primary" role="status">
                    <span className="visually-hidden">Carregando...</span>
                  </div>
                </div>
              ) : null}
              {erroCandidatos ? (
                <div className="small mb-2" role="alert" style={{ color: "var(--pa-danger-text)" }}>
                  {erroCandidatos}
                </div>
              ) : null}
              {candidatos && candidatos.candidatos.length === 0 ? (
                <div className="small text-muted">Nenhuma linha de nota parecida foi encontrada.</div>
              ) : null}
              {candidatos && candidatos.candidatos.length > 0 ? (
                <div className="table-responsive">
                  <table className="pa-table">
                    <thead>
                      <tr>
                        <th>Fornecedor</th>
                        <th>Código</th>
                        <th>Descrição na nota</th>
                        <th>Un.</th>
                        <th className="text-end">Preço unit.</th>
                        <th>Data</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {candidatos.candidatos.map((c) => (
                        <tr key={c.notaEntradaItemId}>
                          <td>
                            <div>{c.emitenteNome ?? "—"}</div>
                            {c.emitenteDocumento ? (
                              <div className="small text-muted text-nowrap">{formatarDocumentoTexto(c.emitenteDocumento)}</div>
                            ) : null}
                          </td>
                          <td className="text-nowrap">{c.cProd}</td>
                          <td>{c.xProd}</td>
                          <td>{c.uCom ?? "—"}</td>
                          <td className="text-end text-nowrap">{formatarPrecoTexto(c.vUnCom)}</td>
                          <td className="text-nowrap">{diaBrasileiro(c.dataEmissao) || "—"}</td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary text-nowrap"
                              disabled={vinculando !== null}
                              aria-label={`É este produto: ${c.xProd}`}
                              onClick={() => void vincular(c)}
                            >
                              {vinculando === c.notaEntradaItemId ? "Salvando..." : "É este produto"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
            <div className="pa-modal-footer">
              <button type="button" className="btn btn-sm btn-outline-secondary" disabled={vinculando !== null} onClick={onFecharConferencia}>
                Fechar
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
