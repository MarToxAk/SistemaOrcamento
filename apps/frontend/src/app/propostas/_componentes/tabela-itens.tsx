"use client";

import { useEffect, useState } from "react";
import type { ItemProposta, PuladoMargem } from "../_shared/tipos";
import BuscaProduto from "./busca-produto";
import {
  codigoItem,
  ehItemAvulso,
  formatarDinheiro,
  formatarMargem,
  linhaEstado,
  resumoPulados,
  rotuloAjuste,
  temCusto,
  tiposDeAjuste,
} from "../_shared/formatadores";
import type { TipoAjusteTela } from "../_shared/formatadores";

/**
 * Intencoes enviadas ao servidor ao editar um item. Nunca ha preco calculado no navegador: o servidor recalcula
 * tudo (D-02). O ajuste PERCENTUAL nao existe mais no envio (Fase 56).
 */
export interface IntencaoItem {
  quantidade?: number;
  nome?: string;
  descricaoCurta?: string | null;
  /** Custo unitario em reais; o servidor recalcula o preco quando o ajuste e margem. */
  custoUnitario?: number;
  unidade?: string | null;
  ajuste?: { tipo: "NENHUM" | "VALOR" | "MARGEM"; valor?: number };
}

interface TabelaItensProps {
  itens: ItemProposta[];
  /** Total da proposta como o servidor devolveu (texto). */
  total: string;
  /** Verdadeiro quando a proposta nao esta em RASCUNHO (decidido pela pagina por `!podeEditar(status)`). */
  desabilitado: boolean;
  /** Cada callback devolve a mensagem de erro, ou null quando o servidor aceitou. */
  onEditar: (itemId: string, intencao: IntencaoItem) => Promise<string | null>;
  onRemover: (itemId: string) => Promise<string | null>;
  /** Aplica a mesma margem sobre o custo de todos os itens; devolve o erro (ou null) e os itens pulados. */
  onAplicarMargem: (margem: number) => Promise<{ erro: string | null; pulados: PuladoMargem[] }>;
  /** Decisao do servidor: o item pode ser associado a um produto do Athos (vale tambem com `desabilitado`). */
  podeAssociarProduto: boolean;
  /** Associa o item ao produto do Athos (ou desfaz com null); devolve a mensagem de erro, ou null quando deu certo. */
  onAssociarProduto: (itemId: string, idproduto: number | null) => Promise<string | null>;
}

type TipoAjuste = TipoAjusteTela;

/** Tipo de ajuste do seletor para o ajuste do servidor; PERCENTUAL (legado) nao e oferecido e volta a Nenhum. */
function tipoDoSeletor(tipo: string | undefined): TipoAjuste {
  return tipo === "VALOR" || tipo === "MARGEM" ? tipo : "NENHUM";
}

const MARGEM_MIN = -99.999;
const MARGEM_MAX = 100000;
const CUSTO_MAX = 1000000;

/** Texto do servidor ("2.000", "10.500") para o campo de edicao (virgula decimal, sem zeros finais). */
function paraCampo(texto: string | undefined, minCasas = 0): string {
  if (!texto) return "";
  const [inteiro, fracao = ""] = texto.split(".");
  let f = fracao.replace(/0+$/, "");
  if (f.length < minCasas) f = fracao.slice(0, minCasas).padEnd(minCasas, "0");
  return f ? `${inteiro},${f}` : inteiro;
}

function lerQuantidade(texto: string, permiteFracionar: boolean): { valor: number } | { erro: string } {
  const limpo = texto.trim().replace(",", ".");
  if (!/^\d{1,5}(\.\d{1,3})?$/.test(limpo)) return { erro: "Quantidade inválida (até 3 casas decimais)." };
  const valor = Number(limpo);
  if (!(valor >= 0.001)) return { erro: "A quantidade deve ser maior que zero." };
  if (valor > 10000) return { erro: "A quantidade máxima é 10.000." };
  if (!permiteFracionar && !Number.isInteger(valor)) return { erro: "Este produto não permite quantidade fracionada." };
  return { valor };
}

function lerMargem(texto: string): { valor: number } | { erro: string } {
  const limpo = texto.trim().replace(",", ".");
  if (!/^-?\d{1,6}(\.\d{1,3})?$/.test(limpo)) return { erro: "Margem inválida (até 3 casas decimais)." };
  const valor = Number(limpo);
  if (valor < MARGEM_MIN || valor > MARGEM_MAX) {
    return { erro: "A margem deve ficar entre -99,999 e 100.000." };
  }
  return { valor };
}

/** Custo unitario digitado: virgula ou ponto, ate 3 casas, nao negativo. Vazio vale zero (sem custo). */
function lerCusto(texto: string): { valor: number } | { erro: string } {
  const limpo = texto.trim().replace(",", ".");
  if (limpo === "") return { valor: 0 };
  if (!/^\d{1,7}(\.\d{1,3})?$/.test(limpo)) return { erro: "Custo inválido (até 3 casas decimais, sem sinal)." };
  const valor = Number(limpo);
  if (valor > CUSTO_MAX) return { erro: "O custo máximo é 1.000.000." };
  return { valor };
}

function lerPrecoFinal(texto: string): { valor: number } | { erro: string } {
  const limpo = texto.trim().replace(",", ".");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(limpo)) return { erro: "Preço inválido (até 2 casas decimais)." };
  const valor = Number(limpo);
  if (!(valor > 0)) return { erro: "O preço final deve ser maior que zero." };
  return { valor };
}

interface LinhaItemProps {
  item: ItemProposta;
  desabilitado: boolean;
  onEditar: TabelaItensProps["onEditar"];
  onRemover: TabelaItensProps["onRemover"];
  podeAssociarProduto: boolean;
  onAssociarProduto: TabelaItensProps["onAssociarProduto"];
}

function LinhaItem({ item, desabilitado, onEditar, onRemover, podeAssociarProduto, onAssociarProduto }: LinhaItemProps) {
  const [nome, setNome] = useState(item.nome);
  const [descricao, setDescricao] = useState(item.descricaoCurta ?? "");
  const [quantidade, setQuantidade] = useState(paraCampo(item.quantidade));
  const [unidade, setUnidade] = useState(item.unidade ?? "");
  const [custo, setCusto] = useState(paraCampo(item.custoUnitario ?? undefined, 2));
  const [tipo, setTipo] = useState<TipoAjuste>(tipoDoSeletor(item.ajuste?.tipo));
  const [valorAjuste, setValorAjuste] = useState(
    paraCampo(item.ajuste?.valor, item.ajuste?.tipo === "VALOR" ? 2 : 0),
  );
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [painelAssociar, setPainelAssociar] = useState(false);

  // Cada campo volta ao valor do servidor quando o servidor o muda (a resposta e a fonte da verdade).
  useEffect(() => setNome(item.nome), [item.nome]);
  useEffect(() => setDescricao(item.descricaoCurta ?? ""), [item.descricaoCurta]);
  useEffect(() => setQuantidade(paraCampo(item.quantidade)), [item.quantidade]);
  useEffect(() => setUnidade(item.unidade ?? ""), [item.unidade]);
  useEffect(() => setCusto(paraCampo(item.custoUnitario ?? undefined, 2)), [item.custoUnitario]);
  useEffect(() => {
    setTipo(tipoDoSeletor(item.ajuste?.tipo));
    setValorAjuste(paraCampo(item.ajuste?.valor, item.ajuste?.tipo === "VALOR" ? 2 : 0));
  }, [item.ajuste?.tipo, item.ajuste?.valor]);

  const estado = linhaEstado(item);
  const bloqueado = desabilitado || salvando;
  const avulso = ehItemAvulso(item);
  // Item legado com ajuste percentual: so rotulo de leitura; o seletor oferece apenas Nenhum, Preço final e Margem.
  const legado = item.ajuste?.tipo === "PERCENTUAL";
  const rotulo = `${item.sequencia}`;

  async function enviar(intencao: IntencaoItem): Promise<boolean> {
    setSalvando(true);
    setErro("");
    const mensagem = await onEditar(item.id, intencao);
    setSalvando(false);
    if (mensagem) {
      setErro(mensagem);
      return false;
    }
    return true;
  }

  function salvarNome() {
    const novo = nome.trim();
    if (novo === item.nome) return;
    if (novo === "") {
      setErro("O nome não pode ficar vazio.");
      setNome(item.nome);
      return;
    }
    void enviar({ nome: novo });
  }

  function salvarDescricao() {
    const nova = descricao.trim();
    if (nova === (item.descricaoCurta ?? "")) return;
    void enviar({ descricaoCurta: nova === "" ? null : nova });
  }

  function salvarQuantidade() {
    const lida = lerQuantidade(quantidade, item.permiteFracionar);
    if ("erro" in lida) {
      setErro(lida.erro);
      return;
    }
    if (lida.valor === Number(item.quantidade)) {
      setErro("");
      return;
    }
    void enviar({ quantidade: lida.valor });
  }

  function salvarUnidade() {
    const nova = unidade.trim();
    if (nova === (item.unidade ?? "")) return;
    void enviar({ unidade: nova === "" ? null : nova });
  }

  function salvarCusto() {
    const lido = lerCusto(custo);
    if ("erro" in lido) {
      setErro(lido.erro);
      return;
    }
    if (lido.valor === Number(item.custoUnitario ?? 0)) {
      setErro("");
      setCusto(paraCampo(item.custoUnitario ?? undefined, 2));
      return;
    }
    void enviar({ custoUnitario: lido.valor });
  }

  function mudarTipo(novo: TipoAjuste) {
    setTipo(novo);
    setErro("");
    if (novo === "NENHUM") {
      setValorAjuste("");
      if (item.ajuste) void enviar({ ajuste: { tipo: "NENHUM" } });
    } else if (novo === tipoDoSeletor(item.ajuste?.tipo)) {
      // Voltou ao tipo gravado: restaura o valor gravado.
      setValorAjuste(paraCampo(item.ajuste?.valor, item.ajuste?.tipo === "VALOR" ? 2 : 0));
    } else {
      // Outro tipo: o texto antigo seria lido na unidade errada (R$ virar %, ou o contrario), entao limpa o campo.
      setValorAjuste("");
    }
  }

  function confirmarAjuste() {
    if (tipo === "NENHUM") return;
    const lida = tipo === "MARGEM" ? lerMargem(valorAjuste) : lerPrecoFinal(valorAjuste);
    if ("erro" in lida) {
      setErro(lida.erro);
      return;
    }
    void enviar({ ajuste: { tipo, valor: lida.valor } });
  }

  async function remover() {
    if (!window.confirm(`Remover "${item.nome}" da proposta?`)) return;
    setSalvando(true);
    setErro("");
    const mensagem = await onRemover(item.id);
    if (mensagem) {
      setSalvando(false);
      setErro(mensagem);
    }
  }

  /** Chamado pela busca em modo associar: fecha o painel quando o servidor aceitou; senao mostra o erro na linha. */
  async function associar(idproduto: number): Promise<string | null> {
    setErro("");
    const mensagem = await onAssociarProduto(item.id, idproduto);
    if (mensagem) {
      setErro(mensagem);
      return mensagem;
    }
    setPainelAssociar(false);
    return null;
  }

  async function desfazerAssociacao() {
    if (
      !window.confirm(
        `Desfazer a associação do item "${item.nome}" com o produto do Athos? O item volta a ser avulso e não poderá ser lançado no Athos até ser associado de novo.`,
      )
    ) {
      return;
    }
    setSalvando(true);
    setErro("");
    setPainelAssociar(false);
    const mensagem = await onAssociarProduto(item.id, null);
    setSalvando(false);
    if (mensagem) setErro(mensagem);
  }

  const ajusteInalterado =
    tipo === tipoDoSeletor(item.ajuste?.tipo) &&
    valorAjuste.trim() === paraCampo(item.ajuste?.valor, item.ajuste?.tipo === "VALOR" ? 2 : 0);

  return (
    <>
      <tr className={estado.classe}>
        <td className="ti-codigo" data-label="Código">{codigoItem(item)}</td>
        <td className="ti-texto" data-label="Nome e descrição">
          <div className="d-flex align-items-center gap-2">
            <span className={`badge ti-selo ${avulso ? "ti-selo-avulso" : "ti-selo-athos"}`}>
              {avulso ? "Avulso" : "Athos"}
            </span>
            <input
              type="text"
              className="form-control form-control-sm"
              aria-label={`Nome do item ${rotulo}`}
              maxLength={200}
              value={nome}
              disabled={bloqueado}
              onChange={(e) => setNome(e.target.value)}
              onBlur={salvarNome}
            />
          </div>
          <input
            type="text"
            className="form-control form-control-sm mt-1"
            aria-label={`Descrição curta do item ${rotulo}`}
            placeholder="Descrição curta (opcional)"
            maxLength={300}
            value={descricao}
            disabled={bloqueado}
            onChange={(e) => setDescricao(e.target.value)}
            onBlur={salvarDescricao}
          />
          {!avulso && item.nomeAthos && item.nomeAthos !== item.nome ? (
            <div className="ti-ajuda">Produto no Athos: {item.nomeAthos}</div>
          ) : null}
          {podeAssociarProduto ? (
            <div className="ti-assoc-acoes">
              {avulso ? (
                <button
                  type="button"
                  className="btn btn-sm btn-outline-primary"
                  disabled={salvando}
                  aria-expanded={painelAssociar}
                  onClick={() => setPainelAssociar((aberto) => !aberto)}
                >
                  Associar ao Athos
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-primary"
                    disabled={salvando}
                    aria-expanded={painelAssociar}
                    onClick={() => setPainelAssociar((aberto) => !aberto)}
                  >
                    Trocar produto
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary"
                    disabled={salvando}
                    onClick={() => void desfazerAssociacao()}
                  >
                    Desfazer associação
                  </button>
                </>
              )}
            </div>
          ) : null}
          {podeAssociarProduto && painelAssociar ? (
            <div className="ti-assoc-painel">
              <BuscaProduto modo="associar" onAssociar={associar} desabilitado={salvando} />
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary mt-2"
                disabled={salvando}
                onClick={() => setPainelAssociar(false)}
              >
                Cancelar
              </button>
            </div>
          ) : null}
        </td>
        <td className="ti-un" data-label="Unid.">
          <input
            type="text"
            className="form-control form-control-sm"
            aria-label={`Unidade do item ${rotulo}`}
            maxLength={10}
            value={unidade}
            disabled={bloqueado}
            onChange={(e) => setUnidade(e.target.value)}
            onBlur={salvarUnidade}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
        </td>
        <td className="ti-qtd" data-label="Qtd.">
          <input
            type="text"
            inputMode="decimal"
            className="form-control form-control-sm text-end"
            aria-label={`Quantidade do item ${rotulo}`}
            value={quantidade}
            disabled={bloqueado}
            onChange={(e) => setQuantidade(e.target.value)}
            onBlur={salvarQuantidade}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
        </td>
        <td className="text-end ti-base" data-label="Preço base">{avulso || !(Number(item.precoBase) > 0) ? "—" : formatarDinheiro(item.precoBase)}</td>
        <td className="ti-ajuste" data-label="Ajuste">
          {legado ? (
            <div className="ti-legado">
              {rotuloAjuste("PERCENTUAL")}: {paraCampo(item.ajuste?.valor)}%
            </div>
          ) : null}
          <div className="d-flex gap-1">
            <select
              className="form-select form-select-sm"
              aria-label={`Ajuste do item ${rotulo}`}
              value={tipo}
              disabled={bloqueado}
              onChange={(e) => mudarTipo(e.target.value as TipoAjuste)}
            >
              {tiposDeAjuste(item.custoUnitario).map((opcao) => (
                <option key={opcao} value={opcao}>
                  {rotuloAjuste(opcao)}
                </option>
              ))}
            </select>
            {tipo !== "NENHUM" ? (
              <>
                <input
                  type="text"
                  inputMode="decimal"
                  className="form-control form-control-sm text-end ti-ajuste-valor"
                  aria-label={`Valor do ajuste do item ${rotulo}`}
                  value={valorAjuste}
                  disabled={bloqueado}
                  onChange={(e) => setValorAjuste(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      confirmarAjuste();
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-outline-primary"
                  disabled={bloqueado || ajusteInalterado}
                  onClick={confirmarAjuste}
                >
                  OK
                </button>
              </>
            ) : null}
          </div>
          {tipo === "VALOR" ? (
            <div className="ti-ajuda">
              O valor digitado vira o preço unitário final do item (substitui o preço base; não é acréscimo).
            </div>
          ) : null}
          {tipo === "MARGEM" ? (
            <div className="ti-ajuda">
              O preço final é o custo mais a margem sobre o custo, arredondado para cima no centavo (não é desconto).
            </div>
          ) : null}
          {!temCusto(item.custoUnitario) ? (
            <div className="ti-ajuda">Sem custo: informe o custo unitário para usar a margem.</div>
          ) : null}
        </td>
        <td className="text-end fw-semibold ti-final" data-label="Preço final">{formatarDinheiro(item.precoUnitario)}</td>
        <td className="text-end ti-total" data-label="Total">{formatarDinheiro(item.totalLinha)}</td>
        <td className="ti-custo" data-label="Custo unit.">
          <input
            type="text"
            inputMode="decimal"
            className="form-control form-control-sm text-end"
            aria-label={`Custo unitário do item ${rotulo}`}
            placeholder="0,00"
            value={custo}
            disabled={bloqueado}
            onChange={(e) => setCusto(e.target.value)}
            onBlur={salvarCusto}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
          <div className="ti-ajuda">Alterar o custo recalcula o preço quando o ajuste é margem</div>
        </td>
        <td className="text-end ti-margem" data-label="Margem s/ custo">
          {formatarMargem(item.margemPercentual)}
          {estado.alerta ? (
            <div className={estado.classe === "table-danger" ? "ti-alerta" : "ti-alerta-aviso"} role="alert">
              <i className="bi bi-exclamation-triangle-fill me-1" aria-hidden="true" />
              {estado.alerta}
            </div>
          ) : null}
        </td>
        <td className="text-end ti-acoes">
          {salvando ? <span className="ti-salvando">Salvando...</span> : null}
          <button
            type="button"
            className="btn btn-sm btn-outline-danger ms-1"
            aria-label={`Remover o item ${rotulo}`}
            disabled={bloqueado}
            onClick={() => void remover()}
          >
            <i className="bi bi-trash" aria-hidden="true" />
          </button>
        </td>
      </tr>
      {erro ? (
        <tr className="ti-linha-erro">
          <td colSpan={11} role="alert">
            {erro}
          </td>
        </tr>
      ) : null}
    </>
  );
}

/**
 * Tabela de itens editavel da proposta. So envia intencoes (quantidade, nome, descricao, unidade, custo, ajuste por
 * preco final ou margem); preco final, total, custo e margem sao exibidos como o servidor devolveu (D-02), e os
 * destaques (abaixo do custo, sem preco) vem de `linhaEstado`, que le as flags do servidor (D-13). Todo texto vindo
 * da API e renderizado como texto React, nunca como HTML.
 */
export default function TabelaItens({
  itens,
  total,
  desabilitado,
  onEditar,
  onRemover,
  onAplicarMargem,
  podeAssociarProduto,
  onAssociarProduto,
}: TabelaItensProps) {
  const [margem, setMargem] = useState("");
  const [aplicando, setAplicando] = useState(false);
  const [erroMargem, setErroMargem] = useState("");
  const [avisoPulados, setAvisoPulados] = useState("");

  async function aplicar() {
    const lido = lerMargem(margem);
    if ("erro" in lido) {
      setErroMargem(lido.erro);
      setAvisoPulados("");
      return;
    }
    setAplicando(true);
    setErroMargem("");
    setAvisoPulados("");
    const resposta = await onAplicarMargem(lido.valor);
    setAplicando(false);
    if (resposta.erro) {
      setErroMargem(resposta.erro);
      return;
    }
    setAvisoPulados(resumoPulados(resposta.pulados));
  }

  const semItens = itens.length === 0;
  const avisoAssociarEnviada = desabilitado && podeAssociarProduto && itens.some((i) => ehItemAvulso(i));

  return (
    <div>
      <div className="ti-barra">
        <label className="small fw-semibold" htmlFor="ti-margem-todos">
          Aplicar margem em todos os itens
        </label>
        <input
          id="ti-margem-todos"
          type="text"
          inputMode="decimal"
          className="form-control form-control-sm ti-percentual"
          placeholder="Ex.: 50 ou 0"
          value={margem}
          disabled={desabilitado || aplicando || semItens}
          onChange={(e) => {
            setMargem(e.target.value);
            setErroMargem("");
            setAvisoPulados("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void aplicar();
            }
          }}
        />
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={desabilitado || aplicando || semItens || margem.trim() === ""}
          onClick={() => void aplicar()}
        >
          {aplicando ? "Aplicando..." : "Aplicar"}
        </button>
        <span className="ti-ajuda">
          Mesma margem sobre o custo de cada item, arredondando para cima no centavo; itens sem custo ficam como
          estão. 0 deixa o preço igual ao custo.
        </span>
        {erroMargem ? (
          <span className="ti-erro" role="alert">
            {erroMargem}
          </span>
        ) : null}
        {avisoPulados ? (
          <span className="ti-aviso" role="status">
            {avisoPulados}
          </span>
        ) : null}
        {avisoAssociarEnviada ? (
          <span className="ti-ajuda">
            Itens avulsos podem ser associados a um produto do Athos mesmo com a proposta enviada: só o vínculo é
            gravado; o PDF emitido, os preços e o total não mudam.
          </span>
        ) : null}
      </div>

      {semItens ? (
        <div className="pa-empty">
          <span>Esta proposta ainda não tem itens.</span>
        </div>
      ) : (
        <div className="table-responsive ti-caixa">
          <table className="pa-table ti-tabela">
            <thead>
              <tr>
                <th>Código</th>
                <th>Nome e descrição</th>
                <th>Unid.</th>
                <th className="text-end">Qtd.</th>
                <th className="text-end">Preço base</th>
                <th>Ajuste</th>
                <th className="text-end">Preço final</th>
                <th className="text-end">Total</th>
                <th className="text-end">Custo unit.</th>
                <th
                  className="text-end"
                  title="Margem sobre o custo: (preço final - custo) / custo"
                >
                  Margem s/ custo
                </th>
                <th aria-label="Ações" />
              </tr>
            </thead>
            <tbody>
              {itens.map((item) => (
                <LinhaItem
                  key={item.id}
                  item={item}
                  desabilitado={desabilitado}
                  onEditar={onEditar}
                  onRemover={onRemover}
                  podeAssociarProduto={podeAssociarProduto}
                  onAssociarProduto={onAssociarProduto}
                />
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={7} className="text-end fw-semibold ti-rodape-rotulo">
                  Total da proposta ({itens.length} {itens.length === 1 ? "item" : "itens"})
                </td>
                <td className="text-end fw-semibold ti-rodape-valor">{formatarDinheiro(total)}</td>
                <td colSpan={3} className="ti-rodape-vazio" />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <style>{`
        .ti-barra { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; padding: 0.75rem 1.1rem; border-bottom: 1px solid #e9ecef; }
        .ti-percentual { width: 8rem; }
        .ti-ajuda { color: #6c757d; font-size: 0.75rem; margin-top: 0.2rem; }
        .ti-barra .ti-ajuda { margin-top: 0; }
        .ti-erro { color: #b02a37; font-size: 0.8rem; }
        .ti-aviso { color: #7a5b00; font-size: 0.8rem; font-weight: 600; flex-basis: 100%; }
        .ti-tabela td { vertical-align: top; }
        .ti-texto { min-width: 16rem; }
        .ti-qtd { width: 6.5rem; }
        .ti-un { width: 5rem; }
        .ti-custo { width: 8.5rem; min-width: 8.5rem; }
        .ti-selo { font-weight: 600; font-size: 0.65rem; }
        .ti-selo-avulso { background: #fff3cd; color: #664d03; border: 1px solid #ffecb5; }
        .ti-selo-athos { background: #e9ecef; color: #495057; border: 1px solid #dee2e6; }
        .ti-legado { color: #6c757d; font-size: 0.75rem; margin-bottom: 0.25rem; }
        .ti-ajuste { min-width: 13rem; }
        .ti-ajuste-valor { width: 5.5rem; }
        .ti-tabela tr.table-danger > td { background: #f8d7da; }
        .ti-tabela tr.table-warning > td { background: #fff3cd; }
        .ti-alerta { color: #b02a37; font-size: 0.75rem; font-weight: 600; }
        .ti-alerta-aviso { color: #7a5b00; font-size: 0.75rem; font-weight: 600; }
        .ti-salvando { color: #6c757d; font-size: 0.75rem; }
        .ti-linha-erro td { color: #b02a37; font-size: 0.8rem; padding-top: 0; }
        .ti-assoc-acoes { display: flex; flex-wrap: wrap; gap: 0.4rem; margin-top: 0.4rem; }
        .ti-assoc-painel { margin-top: 0.5rem; }

        /* Espaco curto (painel do Chatwoot, notebook, celular): cada item vira um cartao com rotulos,
           sem rolagem lateral. Mede a largura do quadro de itens (container query), nao da tela. */
        .ti-caixa { container-type: inline-size; }
        @container (max-width: 1200px) {
          .pa-table.ti-tabela { min-width: 0; }
          .pa-table.ti-tabela thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
          .pa-table.ti-tabela, .pa-table.ti-tabela tbody, .pa-table.ti-tabela tfoot, .pa-table.ti-tabela tr, .pa-table.ti-tabela td { display: block; width: 100%; }
          .pa-table.ti-tabela tbody tr:not(.ti-linha-erro) {
            display: grid;
            grid-template-columns: repeat(6, minmax(0, 1fr));
            grid-template-areas:
              "cod cod cod cod cod cod"
              "txt txt txt txt txt txt"
              "un qtd base fin tot tot"
              "aj aj aj cus cus mar"
              "ac ac ac ac ac ac";
            gap: 12px 16px;
            padding: 16px 20px;
            border-bottom: 1px solid var(--pa-border, #e3e7ee);
          }
          .pa-table.ti-tabela tbody td { border: none; padding: 0; text-align: left !important; min-width: 0; width: auto; }
          .pa-table.ti-tabela td[data-label]::before {
            content: attr(data-label);
            display: block;
            font-size: 0.75rem;
            font-weight: 600;
            color: var(--pa-text-muted, #5f6d82);
            margin-bottom: 4px;
          }
          .pa-table.ti-tabela .ti-codigo { grid-area: cod; font-size: 0.75rem; color: var(--pa-text-muted, #5f6d82); }
          .pa-table.ti-tabela .ti-codigo::before { display: inline; margin-right: 4px; }
          .pa-table.ti-tabela .ti-texto { grid-area: txt; }
          .pa-table.ti-tabela .ti-un { grid-area: un; }
          .pa-table.ti-tabela .ti-qtd { grid-area: qtd; }
          .pa-table.ti-tabela .ti-base { grid-area: base; padding-top: 0; }
          .pa-table.ti-tabela .ti-final { grid-area: fin; }
          .pa-table.ti-tabela .ti-total { grid-area: tot; font-size: 1.05rem; font-weight: 700; white-space: nowrap; }
          .pa-table.ti-tabela .ti-ajuste { grid-area: aj; }
          .pa-table.ti-tabela .ti-custo { grid-area: cus; }
          .pa-table.ti-tabela .ti-margem { grid-area: mar; }
          .pa-table.ti-tabela .ti-acoes { grid-area: ac; display: flex; justify-content: flex-end; align-items: center; gap: 8px; }
          .pa-table.ti-tabela .ti-acoes .btn, .pa-table.ti-tabela .ti-assoc-acoes .btn { min-height: 44px; min-width: 44px; }
          .pa-table.ti-tabela .ti-final, .pa-table.ti-tabela .ti-base { white-space: nowrap; }
          .pa-table.ti-tabela .ti-ajuste select { flex: 1 1 6rem; min-width: 0; width: auto; }
          .pa-table.ti-tabela .ti-ajuste-valor { flex: 0 1 5.5rem; width: 5.5rem; min-width: 0; }
          .pa-table.ti-tabela .ti-linha-erro td { padding: 0 20px 12px; }
          .pa-table.ti-tabela tfoot tr { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 16px 20px; }
          .pa-table.ti-tabela tfoot td { width: auto; border: none; padding: 0; }
          .pa-table.ti-tabela .ti-rodape-rotulo { text-align: left !important; }
          .pa-table.ti-tabela .ti-rodape-valor { font-size: 1.1rem; }
          .pa-table.ti-tabela .ti-rodape-vazio { display: none; }
        }
        /* Bem estreito (Chatwoot ~400px, celular): cartao em duas colunas. */
        @container (max-width: 576px) {
          .pa-table.ti-tabela tbody tr:not(.ti-linha-erro) {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            grid-template-areas:
              "cod cod"
              "txt txt"
              "un qtd"
              "base fin"
              "tot mar"
              "aj aj"
              "cus cus"
              "ac ac";
            gap: 12px;
            padding: 16px;
          }
          .pa-table.ti-tabela .ti-ajuste-valor { flex: 1 1 6rem; width: auto; }
          .pa-table.ti-tabela .ti-linha-erro td { padding: 0 16px 12px; }
          .pa-table.ti-tabela tfoot tr { padding: 16px; }
        }
        @media (max-width: 576px) {
          .ti-barra .ti-percentual { flex: 1 1 8rem; }
        }
      `}</style>
    </div>
  );
}
