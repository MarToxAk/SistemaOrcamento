"use client";

import { useId, useState } from "react";
import { chamarApi } from "../_shared/api";
import { acoesDoStatus, lerQuantidadeTexto, mensagemDoErro } from "../_shared/regras";
import { STATUS_ROTULO, type ItemCotacao } from "../_shared/tipos";
import { formatarQuantidade } from "../../propostas/_shared/formatadores";
import BuscaProdutoCotacao from "./busca-produto-cotacao";
import { useCotacao } from "./cotacao-contexto";

interface Rascunho {
  nome: string;
  unidade: string;
  quantidade: string;
}

function rascunhoDe(item: ItemCotacao): Rascunho {
  return { nome: item.nome, unidade: item.unidade ?? "", quantidade: formatarQuantidade(item.quantidade) };
}

function ehAvulso(item: ItemCotacao): boolean {
  return item.idprodutoAthos === null;
}

/** Formulario de item sem cadastro: nome (1 a 200), unidade (padrao UN) e quantidade. */
function ItemAvulsoForm({ cotacaoId, desabilitado, onAdicionado }: { cotacaoId: string; desabilitado: boolean; onAdicionado: () => Promise<void> }) {
  const [nome, setNome] = useState("");
  const [unidade, setUnidade] = useState("UN");
  const [quantidade, setQuantidade] = useState("1");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const baseId = useId();

  async function adicionar() {
    if (enviando) return;
    const nomeLimpo = nome.trim();
    if (nomeLimpo === "") {
      setErro("Informe o nome do item.");
      return;
    }
    const q = lerQuantidadeTexto(quantidade);
    if (!q.ok) {
      setErro(q.mensagem);
      return;
    }
    setEnviando(true);
    setErro("");
    try {
      const r = await chamarApi(`/${cotacaoId}/itens`, {
        method: "POST",
        json: { nome: nomeLimpo, unidade: unidade.trim() || "UN", quantidade: q.texto },
      });
      if (!r.ok) {
        setErro(mensagemDoErro(r.dados, "Não foi possível adicionar o item."));
        return;
      }
      setNome("");
      setUnidade("UN");
      setQuantidade("1");
      await onAdicionado();
    } catch {
      setErro("Não foi possível adicionar o item.");
    } finally {
      setEnviando(false);
    }
  }

  const bloqueado = desabilitado || enviando;
  return (
    <div>
      <div className="small fw-semibold mb-1">Item sem cadastro</div>
      <div className="row g-2 align-items-end">
        <div className="col-12 col-md-6">
          <label className="form-label small text-muted mb-1" htmlFor={`${baseId}-nome`}>
            Nome
          </label>
          <input
            id={`${baseId}-nome`}
            type="text"
            className="form-control form-control-sm"
            maxLength={200}
            placeholder="Ex.: Papel kraft 80 g"
            value={nome}
            disabled={bloqueado}
            onChange={(e) => setNome(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void adicionar();
              }
            }}
          />
        </div>
        <div className="col-4 col-md-2">
          <label className="form-label small text-muted mb-1" htmlFor={`${baseId}-un`}>
            Unidade
          </label>
          <input
            id={`${baseId}-un`}
            type="text"
            className="form-control form-control-sm"
            maxLength={10}
            value={unidade}
            disabled={bloqueado}
            onChange={(e) => setUnidade(e.target.value)}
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
            className="form-control form-control-sm"
            value={quantidade}
            disabled={bloqueado}
            onChange={(e) => setQuantidade(e.target.value)}
          />
        </div>
        <div className="col-4 col-md-2">
          <button type="button" className="btn btn-sm btn-primary w-100" disabled={bloqueado} onClick={() => void adicionar()}>
            {enviando ? "Adicionando..." : "Adicionar"}
          </button>
        </div>
      </div>
      {erro ? (
        <div className="small mt-1" role="alert" style={{ color: "var(--pa-danger-text)" }}>
          {erro}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Painel de itens da cotacao (D-07): busca no Athos como atalho, item sem cadastro, edicao de nome, unidade e
 * quantidade SO dentro da cotacao, remocao e associacao ou desassociacao de produto do Athos. Nenhum preco nem total
 * e calculado ou mostrado aqui. Todo texto vindo da API e renderizado como texto React.
 */
export default function ItensPainel() {
  const { cotacao, recarregar } = useCotacao();
  const [rascunhos, setRascunhos] = useState<Record<string, Rascunho>>({});
  const [erros, setErros] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [associando, setAssociando] = useState<string | null>(null);

  if (!cotacao) return null;
  const acoes = acoesDoStatus(cotacao.status);
  const editavel = acoes.editarItens;
  const id = cotacao.id;

  function definirErro(itemId: string, mensagem: string | null) {
    setErros((atual) => {
      const copia = { ...atual };
      if (mensagem) copia[itemId] = mensagem;
      else delete copia[itemId];
      return copia;
    });
  }

  function mudar(item: ItemCotacao, campo: keyof Rascunho, valor: string) {
    setRascunhos((atual) => ({ ...atual, [item.id]: { ...(atual[item.id] ?? rascunhoDe(item)), [campo]: valor } }));
  }

  async function executarLinha(itemId: string, fn: () => Promise<string | null>, aoConcluir?: () => void) {
    if (ocupado) return;
    setOcupado(itemId);
    definirErro(itemId, null);
    try {
      const mensagem = await fn();
      if (mensagem) {
        definirErro(itemId, mensagem);
        return;
      }
      aoConcluir?.();
      await recarregar();
    } catch {
      definirErro(itemId, "Não foi possível concluir a ação.");
    } finally {
      setOcupado(null);
    }
  }

  async function salvar(item: ItemCotacao) {
    const rascunho = rascunhos[item.id];
    if (!rascunho) return;
    const original = rascunhoDe(item);
    const corpo: Record<string, string> = {};
    const nome = rascunho.nome.trim();
    if (nome === "") {
      definirErro(item.id, "O nome do item não pode ficar vazio.");
      return;
    }
    if (nome !== item.nome) corpo.nome = nome;
    if (rascunho.unidade.trim() !== original.unidade) corpo.unidade = rascunho.unidade.trim();
    if (rascunho.quantidade.trim() !== original.quantidade) {
      const q = lerQuantidadeTexto(rascunho.quantidade, item.permiteFracionar);
      if (!q.ok) {
        definirErro(item.id, q.mensagem);
        return;
      }
      corpo.quantidade = q.texto;
    }
    if (Object.keys(corpo).length === 0) return;
    await executarLinha(
      item.id,
      async () => {
        const r = await chamarApi(`/${id}/itens/${item.id}`, { method: "PATCH", json: corpo });
        return r.ok ? null : mensagemDoErro(r.dados, "Não foi possível salvar o item.");
      },
      () =>
        setRascunhos((atual) => {
          const copia = { ...atual };
          delete copia[item.id];
          return copia;
        }),
    );
  }

  async function remover(item: ItemCotacao) {
    if (!window.confirm(`Remover o item ${item.codigo} (${item.nome}) da cotação? O código não será reaproveitado.`)) return;
    await executarLinha(item.id, async () => {
      const r = await chamarApi(`/${id}/itens/${item.id}`, { method: "DELETE" });
      return r.ok ? null : mensagemDoErro(r.dados, "Não foi possível remover o item.");
    });
  }

  async function desassociar(item: ItemCotacao) {
    await executarLinha(item.id, async () => {
      const r = await chamarApi(`/${id}/itens/${item.id}/produto`, { method: "PATCH", json: { idproduto: null } });
      return r.ok ? null : mensagemDoErro(r.dados, "Não foi possível desfazer a associação.");
    });
  }

  async function associar(item: ItemCotacao, idproduto: number): Promise<string | null> {
    const r = await chamarApi(`/${id}/itens/${item.id}/produto`, { method: "PATCH", json: { idproduto } });
    if (!r.ok) return mensagemDoErro(r.dados, "Não foi possível associar o produto.");
    setAssociando(null);
    await recarregar();
    return null;
  }

  async function adicionarDoAthos(idproduto: number, quantidade: string): Promise<string | null> {
    const r = await chamarApi(`/${id}/itens`, { method: "POST", json: { idproduto, quantidade } });
    if (!r.ok) return mensagemDoErro(r.dados, "Não foi possível adicionar o item.");
    await recarregar();
    return null;
  }

  return (
    <div className="pa-card mb-3">
      <div className="pa-card-header">
        <span className="fw-semibold">Itens</span>
        <span className="pa-card-header-count">({cotacao.itens.length})</span>
      </div>
      <div className="pa-card-body">
        {editavel ? (
          <div className="d-flex flex-column gap-3 mb-3">
            <BuscaProdutoCotacao onAdicionar={adicionarDoAthos} />
            <ItemAvulsoForm cotacaoId={id} desabilitado={false} onAdicionado={recarregar} />
          </div>
        ) : (
          <div className="small text-muted mb-3">
            Cotação {STATUS_ROTULO[cotacao.status] ?? cotacao.status}: os itens não podem mais ser alterados.
          </div>
        )}

        {cotacao.itens.length === 0 ? (
          <div className="pa-empty">
            <span>Nenhum item ainda. Busque um produto do Athos ou adicione um item sem cadastro.</span>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="pa-table">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Nome</th>
                  <th>Origem</th>
                  <th>Unidade</th>
                  <th className="text-end">Quantidade</th>
                  <th>Observação</th>
                  {editavel ? <th>Ações</th> : null}
                </tr>
              </thead>
              <tbody>
                {cotacao.itens.map((item) => {
                  const rascunho = rascunhos[item.id];
                  const atual = rascunho ?? rascunhoDe(item);
                  const alterado = !!rascunho && JSON.stringify(rascunho) !== JSON.stringify(rascunhoDe(item));
                  const avulso = ehAvulso(item);
                  const trabalhando = ocupado === item.id;
                  const erro = erros[item.id];
                  return (
                    <tr key={item.id}>
                      <td className="fw-semibold text-nowrap">{item.codigo}</td>
                      <td>
                        {editavel ? (
                          <input
                            type="text"
                            className="form-control form-control-sm"
                            aria-label={`Nome do item ${item.codigo}`}
                            maxLength={200}
                            value={atual.nome}
                            disabled={trabalhando}
                            onChange={(e) => mudar(item, "nome", e.target.value)}
                          />
                        ) : (
                          item.nome
                        )}
                        {item.nomeAthos && item.nomeAthos !== atual.nome ? (
                          <div className="small text-muted">Athos: {item.nomeAthos}</div>
                        ) : null}
                        {erro ? (
                          <div className="small mt-1" role="alert" style={{ color: "var(--pa-danger-text)" }}>
                            {erro}
                          </div>
                        ) : null}
                      </td>
                      <td>
                        <span className={`pa-pill pa-pill-${avulso ? "secondary" : "info"}`}>{avulso ? "Avulso" : "Athos"}</span>
                        {!avulso ? <div className="small text-muted">#{item.idprodutoAthos}</div> : null}
                      </td>
                      <td style={{ minWidth: 80 }}>
                        {editavel ? (
                          <input
                            type="text"
                            className="form-control form-control-sm"
                            aria-label={`Unidade do item ${item.codigo}`}
                            maxLength={10}
                            value={atual.unidade}
                            disabled={trabalhando}
                            onChange={(e) => mudar(item, "unidade", e.target.value)}
                          />
                        ) : (
                          (item.unidade ?? "")
                        )}
                      </td>
                      <td className="text-end" style={{ minWidth: 110 }}>
                        {editavel ? (
                          <input
                            type="text"
                            inputMode="decimal"
                            className="form-control form-control-sm text-end"
                            aria-label={`Quantidade do item ${item.codigo}`}
                            value={atual.quantidade}
                            disabled={trabalhando}
                            onChange={(e) => mudar(item, "quantidade", e.target.value)}
                          />
                        ) : (
                          formatarQuantidade(item.quantidade)
                        )}
                      </td>
                      <td className="small text-muted">{item.observacao ?? ""}</td>
                      {editavel ? (
                        <td>
                          <div className="d-flex flex-wrap gap-1">
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={trabalhando || !alterado}
                              onClick={() => void salvar(item)}
                            >
                              Salvar
                            </button>
                            {avulso ? (
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary"
                                disabled={trabalhando}
                                onClick={() => setAssociando(associando === item.id ? null : item.id)}
                              >
                                Associar ao Athos
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary"
                                disabled={trabalhando}
                                onClick={() => void desassociar(item)}
                              >
                                Desassociar
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-danger"
                              aria-label={`Remover item ${item.codigo}`}
                              disabled={trabalhando}
                              onClick={() => void remover(item)}
                            >
                              Remover
                            </button>
                          </div>
                          {associando === item.id ? (
                            <div className="mt-2">
                              <BuscaProdutoCotacao
                                modo="associar"
                                onAssociar={(idproduto) => associar(item, idproduto)}
                                onCancelar={() => setAssociando(null)}
                              />
                            </div>
                          ) : null}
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
    </div>
  );
}
