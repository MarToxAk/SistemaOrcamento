"use client";

import { useEffect, useId, useState } from "react";
import { chamarApi } from "../_shared/api";
import { lerQuantidadeTexto } from "../_shared/regras";
import type { ProdutoBuscaCotacao } from "../_shared/tipos";
import { formatarDinheiro } from "../../propostas/_shared/formatadores";

interface PropsBase {
  desabilitado?: boolean;
}

/** Escolhe um produto do Athos e a quantidade para ADICIONAR um item novo. */
interface PropsAdicionar extends PropsBase {
  modo?: "adicionar";
  /** Pede ao servidor para adicionar. Devolve a mensagem de erro, ou null quando deu certo. */
  onAdicionar: (idproduto: number, quantidade: string) => Promise<string | null>;
}

/** Escolhe o produto do Athos para um item que ja existe na cotacao (sem quantidade). */
interface PropsAssociar extends PropsBase {
  modo: "associar";
  /** Pede ao servidor para associar. Devolve a mensagem de erro, ou null quando deu certo. */
  onAssociar: (idproduto: number) => Promise<string | null>;
  onCancelar?: () => void;
}

type Props = PropsAdicionar | PropsAssociar;

const MIN_CHARS = 2;
const DEBOUNCE_MS = 350;
const LIMITE = 10;

/**
 * Busca remota (com atraso de 350 ms, minimo de 2 caracteres) de produto do Athos para montar a cotacao. Resultados
 * antigos sao descartados. Mostra o preco de venda so como apoio; todo texto vindo da API e renderizado como texto
 * React. O produto do Athos nunca e alterado por aqui.
 */
export default function BuscaProdutoCotacao(props: Props) {
  const { desabilitado = false } = props;
  const associar = props.modo === "associar";
  const [termo, setTermo] = useState("");
  const [produtos, setProdutos] = useState<ProdutoBuscaCotacao[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [escolhido, setEscolhido] = useState<ProdutoBuscaCotacao | null>(null);
  const [quantidade, setQuantidade] = useState("1");
  const [erroAcao, setErroAcao] = useState("");
  const [enviando, setEnviando] = useState(false);
  const baseId = useId();

  useEffect(() => {
    const texto = termo.trim();
    if (texto.length < MIN_CHARS) {
      setProdutos([]);
      setErro("");
      setCarregando(false);
      return;
    }
    const controller = new AbortController();
    const t = window.setTimeout(() => {
      setCarregando(true);
      setErro("");
      const qs = new URLSearchParams({ q: texto, limit: String(LIMITE) });
      chamarApi<ProdutoBuscaCotacao[]>(`/busca/produtos?${qs.toString()}`, { signal: controller.signal })
        .then((r) => {
          if (controller.signal.aborted) return;
          if (!r.ok || !Array.isArray(r.dados)) {
            setProdutos([]);
            setErro("Falha ao buscar produto no Athos.");
          } else {
            setProdutos(r.dados);
          }
        })
        .catch((e: unknown) => {
          if ((e as { name?: string })?.name === "AbortError") return;
          setProdutos([]);
          setErro("Falha ao buscar produto no Athos.");
        })
        .finally(() => {
          if (!controller.signal.aborted) setCarregando(false);
        });
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(t);
      controller.abort();
    };
  }, [termo]);

  function escolher(p: ProdutoBuscaCotacao) {
    setEscolhido(p);
    setQuantidade("1");
    setErroAcao("");
  }

  async function confirmar() {
    if (!escolhido || enviando) return;
    let mensagem: string | null;
    if (props.modo === "associar") {
      setEnviando(true);
      setErroAcao("");
      mensagem = await props.onAssociar(escolhido.idproduto);
    } else {
      const lida = lerQuantidadeTexto(quantidade, escolhido.permiteFracionar);
      if (!lida.ok) {
        setErroAcao(lida.mensagem);
        return;
      }
      setEnviando(true);
      setErroAcao("");
      mensagem = await props.onAdicionar(escolhido.idproduto, lida.texto);
    }
    setEnviando(false);
    if (mensagem) {
      setErroAcao(mensagem);
      return;
    }
    setEscolhido(null);
    setTermo("");
    setProdutos([]);
  }

  const mostrarLista = !escolhido && termo.trim().length >= MIN_CHARS;

  return (
    <div className="w-100" style={{ maxWidth: 640 }}>
      <label className="form-label small text-muted mb-1" htmlFor={`${baseId}-campo`}>
        {associar ? "Associar a um produto do Athos" : "Adicionar produto do Athos"}
      </label>
      <div className="input-group input-group-sm">
        <span className="input-group-text bg-white">
          <i className="bi bi-search" />
        </span>
        <input
          id={`${baseId}-campo`}
          type="text"
          className="form-control"
          placeholder="Buscar por nome, código ou referência (mín. 2 caracteres)..."
          value={termo}
          disabled={desabilitado}
          onChange={(e) => {
            setTermo(e.target.value);
            setEscolhido(null);
          }}
        />
        {carregando ? (
          <span className="input-group-text bg-white">
            <span className="spinner-border spinner-border-sm" role="status">
              <span className="visually-hidden">Buscando...</span>
            </span>
          </span>
        ) : null}
        {associar && props.onCancelar ? (
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={props.onCancelar}>
            Cancelar
          </button>
        ) : null}
      </div>

      {mostrarLista ? (
        <ul className="list-group mt-1" aria-label="Produtos encontrados" style={{ maxHeight: 320, overflowY: "auto" }}>
          {erro ? (
            <li className="list-group-item small" role="alert" style={{ color: "var(--pa-danger-text)" }}>
              {erro}
            </li>
          ) : carregando && produtos.length === 0 ? (
            <li className="list-group-item small text-muted">Buscando...</li>
          ) : produtos.length === 0 ? (
            <li className="list-group-item small text-muted">
              Produto não encontrado? Cadastre no Athos desktop e busque de novo, ou use “Item sem cadastro”.
            </li>
          ) : (
            produtos.map((p) => (
              <li key={p.idproduto} className="list-group-item list-group-item-action p-0">
                <button
                  type="button"
                  className="btn w-100 text-start d-flex align-items-center gap-2 py-2"
                  onClick={() => escolher(p)}
                >
                  <span className="badge text-bg-light">#{p.idproduto}</span>
                  <span className="flex-grow-1" style={{ minWidth: 0 }}>
                    <span className="d-block small fw-semibold text-truncate">{p.descricao}</span>
                    <span className="d-block small text-muted">
                      {p.referencia ? `Ref. ${p.referencia} · ` : ""}
                      {p.codigoBarra ? `${p.codigoBarra} · ` : ""}
                      {p.unidade ?? "sem unidade"}
                    </span>
                  </span>
                  <span className="small text-muted text-nowrap">Venda {formatarDinheiro(p.preco)}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}

      {escolhido ? (
        <div
          className="border rounded p-2 mt-2 bg-white"
          role="group"
          aria-label={associar ? "Produto escolhido" : "Quantidade do produto escolhido"}
        >
          <div className="small">
            <strong>{escolhido.descricao}</strong>
            <span className="text-muted">
              {" "}
              · #{escolhido.idproduto}
              {escolhido.unidade ? ` · ${escolhido.unidade}` : ""}
            </span>
          </div>
          <div className="d-flex flex-wrap align-items-center gap-2 mt-1">
            {associar ? null : (
              <>
                <label className="small text-muted mb-0" htmlFor={`${baseId}-qtd`}>
                  Quantidade
                </label>
                <input
                  id={`${baseId}-qtd`}
                  type="text"
                  inputMode="decimal"
                  className="form-control form-control-sm"
                  style={{ width: "7rem" }}
                  value={quantidade}
                  disabled={desabilitado || enviando}
                  onChange={(e) => setQuantidade(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void confirmar();
                    }
                  }}
                />
              </>
            )}
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={desabilitado || enviando}
              onClick={() => void confirmar()}
            >
              {associar ? (enviando ? "Associando..." : "Associar") : enviando ? "Adicionando..." : "Adicionar"}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary"
              disabled={enviando}
              onClick={() => {
                setEscolhido(null);
                setErroAcao("");
              }}
            >
              Voltar à busca
            </button>
          </div>
          {erroAcao ? (
            <div className="small mt-1" role="alert" style={{ color: "var(--pa-danger-text)" }}>
              {erroAcao}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
