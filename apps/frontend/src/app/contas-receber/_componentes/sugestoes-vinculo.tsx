"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  descricaoSugestao,
  diferencaValor,
  mensagemAcaoSugestao,
  normalizarSugestoes,
  textoMotivo,
  type AcaoSugestao,
  type MensagemAcao,
  type SugestaoVinculoItem,
} from "../_shared/receita-util";

interface SugestoesVinculoProps {
  /** Mudar este numero recarrega as duas listas (ex.: depois de "Buscar notas na Receita"). */
  recarregarChave?: number;
  /** Chamado sem argumentos depois de qualquer acao que terminou (sucesso, 404 ou 409), para recarregar a lista de notas. */
  aoMudar?: () => void;
}

async function carregarLista(status: "pendente" | "automatica"): Promise<SugestaoVinculoItem[]> {
  const res = await fetch(`/api/cobranca/notas/sugestoes-vinculo?status=${status}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const corpo: unknown = await res.json();
  return normalizarSugestoes(corpo);
}

function formatarReais(valor: number): string {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Painel recolhivel de revisao dos vinculos nota -> titulo: pendentes (Vincular/Descartar) e automaticos recentes (Desfazer). */
export default function SugestoesVinculo({ recarregarChave = 0, aoMudar }: SugestoesVinculoProps) {
  const [pendentes, setPendentes] = useState<SugestaoVinculoItem[]>([]);
  const [automaticas, setAutomaticas] = useState<SugestaoVinculoItem[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState(false);
  const [aberto, setAberto] = useState<boolean | null>(null);
  const [ocupados, setOcupados] = useState<Set<number>>(new Set());
  const [mensagem, setMensagem] = useState<MensagemAcao | null>(null);
  const requisicao = useRef(0);
  // Ids em andamento tambem num ref: dois cliques no mesmo tick nao disparam duas chamadas.
  const ocupadosRef = useRef<Set<number>>(new Set());

  const carregar = useCallback(async () => {
    const minha = ++requisicao.current;
    try {
      const [p, a] = await Promise.all([carregarLista("pendente"), carregarLista("automatica")]);
      if (minha !== requisicao.current) return;
      setPendentes(p);
      setAutomaticas(a);
      setErro(false);
      // O painel comeca aberto quando ha pendentes e fechado quando nao ha; depois disso o usuario decide.
      setAberto((atual) => (atual === null ? p.length > 0 : atual));
    } catch {
      if (minha !== requisicao.current) return;
      setErro(true);
    } finally {
      if (minha === requisicao.current) setCarregado(true);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar, recarregarChave]);

  async function executar(item: SugestaoVinculoItem, acao: AcaoSugestao) {
    if (ocupadosRef.current.has(item.id)) return;
    ocupadosRef.current.add(item.id);
    setOcupados(new Set(ocupadosRef.current));
    setMensagem(null);
    let terminou = false;
    try {
      const res = await fetch(`/api/cobranca/notas/sugestoes-vinculo/${item.id}/${acao}`, {
        method: "POST",
        cache: "no-store",
      });
      const corpo: unknown = await res.json().catch(() => null);
      setMensagem(mensagemAcaoSugestao(acao, res.status, corpo));
      terminou = res.ok || res.status === 404 || res.status === 409;
    } catch {
      setMensagem({ tipo: "erro", texto: "Falha na conexão ao atualizar o vínculo." });
    } finally {
      ocupadosRef.current.delete(item.id);
      setOcupados(new Set(ocupadosRef.current));
    }
    if (terminou) {
      await carregar();
      aoMudar?.();
    }
  }

  // Sem nada para mostrar (e sem erro): o painel nao ocupa espaco na pagina.
  if (carregado && !erro && pendentes.length === 0 && automaticas.length === 0 && !mensagem) return null;
  if (!carregado) return null;

  function linha(item: SugestaoVinculoItem, acoes: "pendente" | "automatica") {
    const diferenca = diferencaValor(item);
    const cliente = item.nomeCliente ?? item.nota.tomadorNome;
    const trabalhando = ocupados.has(item.id);
    return (
      <li
        key={item.id}
        className="d-flex flex-wrap align-items-center justify-content-between gap-2 px-3 py-2 border-bottom"
      >
        <div className="flex-grow-1" style={{ minWidth: "14rem" }}>
          <div>{descricaoSugestao(item)}</div>
          <div className="small text-muted">
            {cliente ? <span className="me-2">{cliente}</span> : null}
            {acoes === "pendente" ? (
              <span className="pa-pill pa-pill-warning">{textoMotivo(item.motivo)}</span>
            ) : null}
            {diferenca > 0 ? <span className="ms-2">Diferença de {formatarReais(diferenca)}</span> : null}
          </div>
        </div>
        <div className="d-flex align-items-center gap-2">
          {acoes === "pendente" ? (
            <>
              <button
                type="button"
                className="pa-btn-accent"
                disabled={trabalhando}
                onClick={() => void executar(item, "confirmar")}
              >
                Vincular
              </button>
              <button
                type="button"
                className="pa-link-btn bg-transparent text-nowrap"
                disabled={trabalhando}
                onClick={() => void executar(item, "rejeitar")}
              >
                Descartar
              </button>
            </>
          ) : (
            <button
              type="button"
              className="pa-link-btn bg-transparent text-nowrap"
              disabled={trabalhando}
              onClick={() => void executar(item, "desfazer")}
            >
              Desfazer
            </button>
          )}
        </div>
      </li>
    );
  }

  return (
    <div className="pa-card mb-3">
      <div className="pa-card-header">
        <div>
          <strong>Sugestões de vínculo</strong>
          <span className="pa-card-header-count">({pendentes.length})</span>
        </div>
        <button
          type="button"
          className="pa-link-btn bg-transparent text-nowrap"
          aria-expanded={aberto === true}
          onClick={() => setAberto((atual) => !atual)}
        >
          {aberto ? "Recolher" : "Mostrar"}
        </button>
      </div>
      {mensagem && (
        <div
          role="status"
          className={`alert ${mensagem.tipo === "sucesso" ? "alert-success" : "alert-warning"} small py-2 mx-3 mt-3 mb-0`}
        >
          {mensagem.texto}
        </div>
      )}
      {erro && (
        <div className="pa-empty pa-empty-erro">
          <span>Não foi possível carregar as sugestões de vínculo.</span>
          <button type="button" className="pa-link-btn bg-transparent mt-2" onClick={() => void carregar()}>
            Atualizar
          </button>
        </div>
      )}
      {aberto && !erro && (
        <div className="pa-card-body pa-card-body-flush">
          {pendentes.length === 0 ? (
            <div className="pa-empty">
              <span>Nenhuma sugestão pendente.</span>
            </div>
          ) : (
            <ul className="list-unstyled mb-0">{pendentes.map((item) => linha(item, "pendente"))}</ul>
          )}
          {automaticas.length > 0 && (
            <>
              <div className="px-3 py-2 small text-muted border-bottom">
                <strong>Vínculos automáticos recentes</strong>
                <span className="ms-1">({automaticas.length})</span>
              </div>
              <ul className="list-unstyled mb-0">{automaticas.map((item) => linha(item, "automatica"))}</ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
