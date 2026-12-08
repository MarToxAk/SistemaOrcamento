"use client";

import { destaqueDaOferta, rotuloCobertura } from "../_shared/comparacao";
import type { RespostaComparacao } from "../_shared/tipos-comparacao";
import { formatarPrecoTexto } from "../_shared/precos";
import { formatarQuantidade, formatarDinheiro } from "../../propostas/_shared/formatadores";

export type ModoPedido = "otimizada" | "manual";

export interface ComparacaoTabelaProps {
  cotacaoId: string;
  dados: RespostaComparacao;
  /** Com "manual" cada celula com oferta mostra um botao de escolha do fornecedor para o item. */
  modo: ModoPedido;
  /** Escolha manual: codigo do item para codigo do fornecedor. */
  selecao: Readonly<Record<string, string | null | undefined>>;
  onSelecionar: (itemCodigo: string, fornecedorCodigo: string | null) => void;
}

/**
 * Matriz item x fornecedor com SOMENTE precos aceitos, ja calculada pelo servidor (D-14). Nada e somado nem
 * comparado aqui: totais, vencedor, empate, cobertura e "comparavel" chegam prontos.
 */
export default function ComparacaoTabela({ cotacaoId, dados, modo, selecao, onSelecionar }: ComparacaoTabelaProps) {
  const { comparacao, pendentes } = dados;
  const manual = modo === "manual";

  return (
    <div className="pa-card mb-3">
      <div className="pa-card-header">
        <span className="fw-semibold">Comparação</span>
        <span className="pa-card-header-count">
          ({comparacao.itens.length} {comparacao.itens.length === 1 ? "item" : "itens"})
        </span>
      </div>
      <div className="pa-card-body">
        {pendentes > 0 ? (
          <div className="small mb-3" role="status" style={{ color: "var(--pa-danger-text)" }}>
            {pendentes} {pendentes === 1 ? "preço pendente não entra" : "preços pendentes não entram"} na comparação. Revise
            na etapa{" "}
            <a href={`/cotacoes/${cotacaoId}/respostas`}>Respostas</a>.
          </div>
        ) : null}

        {comparacao.itens.length === 0 || comparacao.fornecedores.length === 0 ? (
          <div className="pa-empty">
            <span>Esta cotação ainda não tem itens e fornecedores para comparar.</span>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="pa-table">
              <thead>
                <tr>
                  <th style={{ minWidth: 220 }}>Item</th>
                  {comparacao.fornecedores.map((f) => (
                    <th key={f.codigo} style={{ minWidth: 190 }}>
                      <div>
                        <span className="text-nowrap">{f.codigo}</span> {f.nome}
                      </div>
                      <div className="small fw-normal text-muted">{rotuloCobertura(f)}</div>
                      <div className="fw-semibold">{formatarDinheiro(f.total)}</div>
                      <div className="d-flex flex-wrap gap-1 mt-1">
                        {!f.comparavel ? <span className="pa-pill pa-pill-warning">Não comparável</span> : null}
                        {f.maisBarato ? <span className="pa-pill pa-pill-success">Menor total</span> : null}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {comparacao.itens.map((item) => (
                  <tr key={item.codigo}>
                    <td>
                      <div>
                        <span className="text-nowrap text-muted">{item.codigo}</span> {item.nome}
                      </div>
                      <div className="small text-muted">
                        {formatarQuantidade(item.quantidade)}
                        {item.unidade ? ` ${item.unidade}` : ""}
                      </div>
                      {item.melhorFornecedorCodigo === null ? (
                        <div className="small mt-1">
                          <span className="pa-pill pa-pill-secondary">Ninguém cotou</span>
                        </div>
                      ) : item.empate ? (
                        <div className="small mt-1">
                          <span className="pa-pill pa-pill-info">Empate no menor preço</span>
                        </div>
                      ) : null}
                    </td>
                    {comparacao.fornecedores.map((f) => {
                      const oferta = item.ofertas.find((o) => o.fornecedorCodigo === f.codigo);
                      const destaque = destaqueDaOferta(item, f.codigo);
                      if (!oferta) {
                        return (
                          <td key={f.codigo} className="text-muted">
                            —
                          </td>
                        );
                      }
                      const escolhido = selecao[item.codigo] === f.codigo;
                      return (
                        <td key={f.codigo} style={destaque === "melhor" ? { background: "var(--pa-success-bg, #ecfdf3)" } : undefined}>
                          <div className="fw-semibold">{formatarPrecoTexto(oferta.precoUnitario)}</div>
                          <div className="small text-muted">
                            Total {formatarDinheiro(oferta.total)}
                            {oferta.prazoDias !== null ? ` · ${oferta.prazoDias} ${oferta.prazoDias === 1 ? "dia" : "dias"}` : ""}
                          </div>
                          <div className="d-flex flex-wrap gap-1 mt-1">
                            {destaque === "melhor" ? <span className="pa-pill pa-pill-success">Menor preço</span> : null}
                            {destaque === "empate" ? <span className="pa-pill pa-pill-info">Empate</span> : null}
                          </div>
                          {manual ? (
                            <label className="small d-flex align-items-center gap-1 mt-1">
                              <input
                                type="radio"
                                name={`escolha-${item.codigo}`}
                                checked={escolhido}
                                onChange={() => onSelecionar(item.codigo, f.codigo)}
                                aria-label={`Comprar ${item.nome} de ${f.nome}`}
                              />
                              Comprar daqui
                            </label>
                          ) : null}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {manual && comparacao.itens.length > 0 ? (
          <div className="small text-muted mt-2">
            Escolha o fornecedor de cada item. Itens sem escolha ficam fora dos pedidos.
            {Object.values(selecao).some((v) => typeof v === "string" && v !== "") ? (
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary ms-2 py-0"
                onClick={() => {
                  for (const item of comparacao.itens) onSelecionar(item.codigo, null);
                }}
              >
                Limpar escolhas
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="mt-3">
          <div className="fw-semibold mb-1">Compra otimizada</div>
          <div>
            Total: <span className="fw-semibold">{formatarDinheiro(comparacao.otimizada.total)}</span>
            <span className="small text-muted"> (menor preço de cada item)</span>
          </div>
          {comparacao.otimizada.porFornecedor.length > 0 ? (
            <ul className="small mb-1 mt-1">
              {comparacao.otimizada.porFornecedor.map((g) => (
                <li key={g.fornecedorCodigo}>
                  <span className="fw-semibold">
                    {g.fornecedorCodigo} {g.fornecedorNome}
                  </span>
                  : {g.itens.length} {g.itens.length === 1 ? "item" : "itens"}, subtotal {formatarDinheiro(g.subtotal)}
                </li>
              ))}
            </ul>
          ) : null}
          {comparacao.otimizada.itensSemOferta.length > 0 ? (
            <div className="small" role="status" style={{ color: "var(--pa-danger-text)" }}>
              Itens que ninguém cotou (fora do total): {comparacao.otimizada.itensSemOferta.join(", ")}.
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
