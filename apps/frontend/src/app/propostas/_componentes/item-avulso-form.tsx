"use client";

import { useId, useRef, useState } from "react";
import type { ItemAvulsoEntrada } from "../_shared/tipos";

interface ItemAvulsoFormProps {
  /** Pede ao servidor para adicionar o item avulso. Devolve a mensagem de erro, ou null quando deu certo. */
  onAdicionar: (item: ItemAvulsoEntrada) => Promise<string | null>;
  desabilitado?: boolean;
}

const QUANTIDADE_MAXIMA = 10000;
const CUSTO_MAXIMO = 1000000;

/** Le a quantidade digitada (ate 3 casas, virgula ou ponto), no mesmo formato da busca do Athos. */
function lerQuantidade(texto: string): { valor: number } | { erro: string } {
  const limpo = texto.trim().replace(",", ".");
  if (!/^\d{1,5}(\.\d{1,3})?$/.test(limpo)) {
    return { erro: "Informe uma quantidade válida (até 3 casas decimais)." };
  }
  const valor = Number(limpo);
  if (!(valor >= 0.001)) return { erro: "A quantidade deve ser maior que zero." };
  if (valor > QUANTIDADE_MAXIMA) return { erro: "A quantidade máxima é 10.000." };
  return { valor };
}

/** Le o custo unitario digitado (ate 3 casas, nao negativo). Vazio = sem custo (`valor` indefinido). */
function lerCusto(texto: string): { valor: number | undefined } | { erro: string } {
  const limpo = texto.trim().replace(",", ".");
  if (limpo === "") return { valor: undefined };
  if (!/^\d{1,7}(\.\d{1,3})?$/.test(limpo)) {
    return { erro: "Informe um custo válido (até 3 casas decimais, sem sinal)." };
  }
  const valor = Number(limpo);
  if (valor > CUSTO_MAXIMO) return { erro: "O custo máximo é 1.000.000." };
  return { valor };
}

/**
 * Item avulso: produto sem cadastro no Athos, informado so com nome, unidade, quantidade e custo (opcional). O
 * formulario nunca envia preco: o servidor cria o item sem preco e o vendedor define o preco final ou a margem na
 * tabela. A validacao daqui so evita uma viagem inutil; quem decide e o servidor. Texto da API e sempre texto React.
 */
export default function ItemAvulsoForm({ onAdicionar, desabilitado = false }: ItemAvulsoFormProps) {
  const [nome, setNome] = useState("");
  const [quantidade, setQuantidade] = useState("1");
  const [unidade, setUnidade] = useState("UN");
  const [custo, setCusto] = useState("");
  const [erro, setErro] = useState("");
  const [adicionando, setAdicionando] = useState(false);

  const nomeRef = useRef<HTMLInputElement>(null);
  const baseId = useId();

  async function confirmar() {
    if (adicionando) return;
    const nomeLimpo = nome.trim();
    if (nomeLimpo === "") {
      setErro("Informe o nome do item.");
      return;
    }
    const qtd = lerQuantidade(quantidade);
    if ("erro" in qtd) {
      setErro(qtd.erro);
      return;
    }
    const cst = lerCusto(custo);
    if ("erro" in cst) {
      setErro(cst.erro);
      return;
    }
    const unidadeLimpa = unidade.trim();

    const item: ItemAvulsoEntrada = { nome: nomeLimpo, quantidade: qtd.valor };
    if (unidadeLimpa !== "") item.unidade = unidadeLimpa;
    if (cst.valor !== undefined) item.custoUnitario = cst.valor;

    setAdicionando(true);
    setErro("");
    const mensagem = await onAdicionar(item);
    setAdicionando(false);
    if (mensagem) {
      setErro(mensagem);
      return;
    }
    setNome("");
    setQuantidade("1");
    setUnidade("UN");
    setCusto("");
    nomeRef.current?.focus();
  }

  const bloqueado = desabilitado || adicionando;

  return (
    <div className="ia-form">
      <div className="row g-2 align-items-end">
        <div className="col-12 col-md-5">
          <label className="form-label small text-muted mb-1" htmlFor={`${baseId}-nome`}>
            Nome
          </label>
          <input
            id={`${baseId}-nome`}
            ref={nomeRef}
            type="text"
            className="form-control form-control-sm"
            maxLength={200}
            placeholder="Ex.: Camiseta personalizada"
            value={nome}
            disabled={bloqueado}
            onChange={(e) => setNome(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void confirmar();
              }
            }}
          />
        </div>
        <div className="col-4 col-md-2">
          <label className="form-label small text-muted mb-1" htmlFor={`${baseId}-qtd`}>
            Quantidade
          </label>
          <input
            id={`${baseId}-qtd`}
            type="text"
            inputMode="decimal"
            className="form-control form-control-sm text-end"
            value={quantidade}
            disabled={bloqueado}
            onChange={(e) => setQuantidade(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void confirmar();
              }
            }}
          />
        </div>
        <div className="col-3 col-md-1">
          <label className="form-label small text-muted mb-1" htmlFor={`${baseId}-un`}>
            Unid.
          </label>
          <input
            id={`${baseId}-un`}
            type="text"
            className="form-control form-control-sm"
            maxLength={10}
            value={unidade}
            disabled={bloqueado}
            onChange={(e) => setUnidade(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void confirmar();
              }
            }}
          />
        </div>
        <div className="col-5 col-md-2">
          <label className="form-label small text-muted mb-1" htmlFor={`${baseId}-custo`}>
            Custo unit. (opcional)
          </label>
          <input
            id={`${baseId}-custo`}
            type="text"
            inputMode="decimal"
            className="form-control form-control-sm text-end"
            placeholder="0,00"
            value={custo}
            disabled={bloqueado}
            onChange={(e) => setCusto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void confirmar();
              }
            }}
          />
        </div>
        <div className="col-12 col-md-2">
          <button
            type="button"
            className="btn btn-sm btn-primary w-100"
            disabled={bloqueado}
            onClick={() => void confirmar()}
          >
            {adicionando ? "Adicionando..." : "Adicionar item avulso"}
          </button>
        </div>
      </div>
      <div className="small text-muted mt-1">
        O item entra sem preço: depois informe o preço final ou use a margem sobre o custo na tabela.
      </div>
      {erro ? (
        <div className="small ia-erro mt-1" role="alert">
          {erro}
        </div>
      ) : null}

      <style>{`
        .ia-form { width: 100%; }
        .ia-erro { color: #b02a37; }
      `}</style>
    </div>
  );
}
