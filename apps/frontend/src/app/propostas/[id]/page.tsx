"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import AdminShell from "../../contas-receber/admin-shell";
import RecursosBootstrap from "../../contas-receber/_shared/recursos-bootstrap";
import { ChatwootGateEstado } from "@/components/chatwoot-gate/chatwoot-gate-estado";
import { useChatwootGate } from "@/components/chatwoot-gate/use-chatwoot-gate";
import type {
  AnaliseLista,
  Assinante,
  AssinanteProposta,
  CamposCabecalho,
  ItemAvulsoEntrada,
  PropostaComImportacao,
  PropostaComPulados,
  PropostaDetalhe,
  PuladoMargem,
  ResumoImportacaoOrcamento,
} from "../_shared/tipos";
import {
  classeStatus,
  estadoVisualAssinatura,
  formatarDinheiro,
  mensagemDeErro,
  nomeClienteProposta,
  numeroDaProposta,
  podeEditar,
  rotuloStatus,
  type ItemLote,
} from "../_shared/formatadores";
import BuscaProduto from "../_componentes/busca-produto";
import ColarListaModal from "../_componentes/colar-lista-modal";
import ImportarOrcamentoModal from "../_componentes/importar-orcamento-modal";
import ItemAvulsoForm from "../_componentes/item-avulso-form";
import TabelaItens, { type IntencaoItem } from "../_componentes/tabela-itens";
import ClientePainel from "../_componentes/cliente-painel";
import OrgaoPainel from "../_componentes/orgao-painel";
import CondicoesPainel from "../_componentes/condicoes-painel";
import AcoesProposta from "../_componentes/acoes-proposta";
import { BannerAssinatura, SeloAssinatura } from "../_componentes/selo-assinatura";

const ASSINANTE_VAZIO: Assinante = { nome: "", cargo: "", cpf: "" };

function paraAssinante(servidor: AssinanteProposta | null): Assinante {
  return servidor
    ? { nome: servidor.nome, cargo: servidor.cargo ?? "", cpf: servidor.cpf ?? "" }
    : { ...ASSINANTE_VAZIO };
}

/** Rascunho do assinante guardado so nesta aba (o servidor o recebe ao gerar, D-19); valida o formato lido. */
function lerAssinanteSalvo(chave: string): Assinante | null {
  try {
    const bruto = window.sessionStorage.getItem(chave);
    if (!bruto) return null;
    const dado: unknown = JSON.parse(bruto);
    if (dado === null || typeof dado !== "object") return null;
    const { nome, cargo, cpf } = dado as Record<string, unknown>;
    if (typeof nome !== "string" || typeof cargo !== "string" || typeof cpf !== "string") return null;
    return { nome, cargo, cpf };
  } catch {
    return null;
  }
}

/** Banner de status (D-08): rascunho neutro; lancada/fechada/cancelada somente leitura; LANCANDO em andamento. */
function BannerStatus({ proposta }: { proposta: PropostaDetalhe }) {
  if (proposta.status === "RASCUNHO") {
    return (
      <div className="alert alert-secondary" role="status">
        Rascunho: ainda não foi gerado e pode ser editado.
      </div>
    );
  }
  if (proposta.status === "LANCANDO") {
    return (
      <div className="alert alert-warning" role="status">
        Lançamento no Athos em andamento. A proposta está bloqueada para edição até o lançamento terminar.
      </div>
    );
  }
  const numero = numeroDaProposta(proposta);
  let texto: string;
  if (numero === null) {
    texto = "Proposta cancelada antes de ser gerada. Não pode ser editada; duplique para alterar.";
  } else if (proposta.numeroExibicao && proposta.idorcamentoAthos != null) {
    texto = `Proposta ${numero} gerada. Não pode ser editada; duplique para alterar. Lançada no Athos: orçamento nº ${proposta.idorcamentoAthos}.`;
  } else if (proposta.numeroExibicao) {
    texto = `Proposta ${numero} gerada. Não pode ser editada; duplique para alterar.`;
  } else {
    texto = `Proposta nº ${numero} lançada no Athos. Não pode ser editada; duplique para alterar.`;
  }
  return (
    <div className="alert alert-warning" role="status">
      {texto}
    </div>
  );
}

/**
 * Tela da proposta. O estado e sempre a resposta do servidor: nenhum preco e calculado no navegador (D-02),
 * so intencoes sao enviadas. Todo texto vindo da API e renderizado como texto React.
 */
function DetalheProposta({ id, conversationId }: { id: string; conversationId?: number }) {
  const [proposta, setProposta] = useState<PropostaDetalhe | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const requisicao = useRef(0);
  const [colando, setColando] = useState(false);
  const [importando, setImportando] = useState(false);
  const [assinante, setAssinante] = useState<Assinante>(ASSINANTE_VAZIO);
  const assinanteIniciado = useRef(false);
  const chaveAssinante = `proposta-assinante:${id}`;

  const carregar = useCallback(async () => {
    const atual = ++requisicao.current;
    setCarregando(true);
    setErro(null);
    try {
      const res = await fetch(`/api/propostas/${encodeURIComponent(id)}`, { cache: "no-store" });
      const dados: unknown = await res.json().catch(() => null);
      if (atual !== requisicao.current) return;
      if (!res.ok) {
        setErro(mensagemDeErro(dados, "Não foi possível carregar a proposta."));
        setProposta(null);
      } else {
        setProposta(dados as PropostaDetalhe);
      }
    } catch {
      if (atual !== requisicao.current) return;
      setErro("Não foi possível carregar a proposta.");
      setProposta(null);
    } finally {
      if (atual === requisicao.current) setCarregando(false);
    }
  }, [id]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  /**
   * Envia uma intencao ao servidor (nunca preco final). A resposta completa vira o estado da tela; devolve a
   * mensagem de erro ou null quando o servidor aceitou.
   */
  const enviar = useCallback(
    async (metodo: "POST" | "PATCH" | "DELETE", caminho: string, corpo: unknown, padrao: string): Promise<string | null> => {
      try {
        const res = await fetch(`/api/propostas/${encodeURIComponent(id)}${caminho}`, {
          method: metodo,
          headers: corpo === undefined ? undefined : { "Content-Type": "application/json" },
          body: corpo === undefined ? undefined : JSON.stringify(corpo),
        });
        const dados: unknown = await res.json().catch(() => null);
        if (!res.ok) return mensagemDeErro(dados, padrao);
        setProposta(dados as PropostaDetalhe);
        return null;
      } catch {
        return padrao;
      }
    },
    [id],
  );

  // O assinante parte do que o servidor ja tem (proposta lancada) ou do rascunho guardado nesta aba.
  useEffect(() => {
    if (!proposta || assinanteIniciado.current) return;
    assinanteIniciado.current = true;
    setAssinante(lerAssinanteSalvo(chaveAssinante) ?? paraAssinante(proposta.assinante));
  }, [proposta, chaveAssinante]);

  const alterarAssinante = useCallback(
    (novo: Assinante) => {
      setAssinante(novo);
      try {
        window.sessionStorage.setItem(chaveAssinante, JSON.stringify(novo));
      } catch {
        // Sem armazenamento da aba: o assinante continua na tela, so nao sobrevive a recarregar.
      }
    },
    [chaveAssinante],
  );

  /** Grava so os campos alterados do cabecalho (PATCH); a resposta completa vira o estado da tela. */
  const salvarCabecalho = useCallback(
    (campos: CamposCabecalho) => enviar("PATCH", "", campos, "Não foi possível salvar o cabeçalho."),
    [enviar],
  );

  const adicionarItem = useCallback(
    (idproduto: number, quantidade: number) =>
      enviar("POST", "/itens", { idproduto, quantidade }, "Não foi possível adicionar o item."),
    [enviar],
  );

  /** Item avulso: so nome, quantidade, unidade e custo; nunca preco (o servidor cria o item sem preco). */
  const adicionarAvulso = useCallback(
    (item: ItemAvulsoEntrada) => {
      const corpo: Record<string, unknown> = { nome: item.nome, quantidade: item.quantidade };
      if (item.unidade !== undefined && item.unidade !== "") corpo.unidade = item.unidade;
      if (item.custoUnitario !== undefined) corpo.custoUnitario = item.custoUnitario;
      return enviar("POST", "/itens", corpo, "Não foi possível adicionar o item.");
    },
    [enviar],
  );

  /** Previa da lista colada: o servidor entende o texto (rota sem id); nada e gravado. */
  const analisarLista = useCallback(
    async (texto: string): Promise<{ erro: string | null; analise: AnaliseLista | null }> => {
      const padrao = "Não foi possível analisar a lista.";
      try {
        const res = await fetch("/api/propostas/lista/analisar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ texto }),
        });
        const dados: unknown = await res.json().catch(() => null);
        if (!res.ok) return { erro: mensagemDeErro(dados, padrao), analise: null };
        if (dados === null || typeof dados !== "object" || !Array.isArray((dados as AnaliseLista).linhas)) {
          return { erro: padrao, analise: null };
        }
        return { erro: null, analise: dados as AnaliseLista };
      } catch {
        return { erro: padrao, analise: null };
      }
    },
    [],
  );

  /** Cria os itens avulsos da lista colada em uma chamada; so nome, quantidade e unidade (nunca preco nem custo). */
  const adicionarLote = useCallback(
    (itens: ItemLote[]) =>
      enviar("POST", "/itens/lote", { itens }, "Não foi possível adicionar os itens."),
    [enviar],
  );

  const editarItem = useCallback(
    (itemId: string, intencao: IntencaoItem) =>
      enviar("PATCH", `/itens/${encodeURIComponent(itemId)}`, intencao, "Não foi possível salvar o item."),
    [enviar],
  );

  const removerItem = useCallback(
    (itemId: string) =>
      enviar("DELETE", `/itens/${encodeURIComponent(itemId)}`, undefined, "Não foi possível remover o item."),
    [enviar],
  );

  /**
   * Associa o item a um produto do Athos (ou desfaz com null). So o vinculo e gravado: preco, quantidade e PDF emitido
   * nao mudam; o servidor decide quando isso e permitido (podeAssociarProduto).
   */
  const associarProduto = useCallback(
    (itemId: string, idproduto: number | null) =>
      enviar(
        "PATCH",
        `/itens/${encodeURIComponent(itemId)}/produto`,
        { idproduto },
        idproduto === null ? "Não foi possível desfazer a associação." : "Não foi possível associar o produto.",
      ),
    [enviar],
  );

  /**
   * Aplica a mesma margem sobre o custo de todos os itens. A resposta e o detalhe da proposta mais `pulados`
   * (itens sem custo, que ficaram como estavam): le o corpo uma vez, usa o detalhe como novo estado da tela e
   * devolve os pulados ao componente.
   */
  const aplicarMargem = useCallback(
    async (margem: number): Promise<{ erro: string | null; pulados: PuladoMargem[] }> => {
      const padrao = "Não foi possível aplicar a margem.";
      try {
        const res = await fetch(`/api/propostas/${encodeURIComponent(id)}/aplicar-margem`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ margem }),
        });
        const dados: unknown = await res.json().catch(() => null);
        if (!res.ok) return { erro: mensagemDeErro(dados, padrao), pulados: [] };
        const { pulados, ...detalhe } = dados as PropostaComPulados;
        setProposta(detalhe as PropostaDetalhe);
        return { erro: null, pulados: Array.isArray(pulados) ? pulados : [] };
      } catch {
        return { erro: padrao, pulados: [] };
      }
    },
    [id],
  );

  /**
   * Importa os itens de um orcamento do Athos no fim do rascunho (quick 261211-eo9). A resposta e o detalhe da
   * proposta mais `importacao`: o detalhe vira o novo estado da tela e o resumo volta para o modal.
   */
  const importarOrcamento = useCallback(
    async (numero: number): Promise<{ erro: string | null; resumo: ResumoImportacaoOrcamento | null }> => {
      const padrao = "Não foi possível importar o orçamento.";
      try {
        const res = await fetch(`/api/propostas/${encodeURIComponent(id)}/importar-orcamento`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ numero }),
        });
        const dados: unknown = await res.json().catch(() => null);
        if (!res.ok) return { erro: mensagemDeErro(dados, padrao), resumo: null };
        const { importacao, ...detalhe } = dados as PropostaComImportacao;
        setProposta(detalhe as PropostaDetalhe);
        return { erro: null, resumo: importacao ?? null };
      } catch {
        return { erro: padrao, resumo: null };
      }
    },
    [id],
  );

  if (carregando && !proposta) {
    return (
      <div className="text-center py-5">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Carregando...</span>
        </div>
      </div>
    );
  }

  if (erro || !proposta) {
    return (
      <div className="pa-empty pa-empty-erro" role="alert">
        <span>{erro ?? "Proposta não encontrada."}</span>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => void carregar()}>
          Tentar novamente
        </button>
      </div>
    );
  }

  const nomeCliente = nomeClienteProposta(proposta);
  const numeroProposta = numeroDaProposta(proposta);
  // Regra de edicao decidida em um so lugar (D-08) e repassada aos paineis e a tabela.
  const desabilitado = !podeEditar(proposta.status);

  return (
    <>
      <div className="pa-card mb-3">
        <div className="pa-card-header">
          <div className="d-flex flex-wrap align-items-center gap-2">
            <span className="fw-semibold">
              {numeroProposta !== null ? `Proposta ${numeroProposta}` : "Proposta (rascunho)"}
            </span>
            <span className={`badge ${classeStatus(proposta.status)}`}>{rotuloStatus(proposta.status)}</span>
            {estadoVisualAssinatura(proposta).assinada ? <SeloAssinatura /> : null}
          </div>
        </div>
        <div className="pa-card-body">
          <div className="row g-3">
            <div className="col-md-8">
              <div className="small text-muted">Cliente</div>
              <div>{nomeCliente ?? "Sem cliente"}</div>
              {proposta.numeroExibicao && proposta.idorcamentoAthos != null ? (
                <div className="small text-muted mt-1">
                  Athos: orçamento nº {proposta.idorcamentoAthos}
                  {proposta.senhaBalcao != null ? ` · Senha do balcão: ${proposta.senhaBalcao}` : ""}
                </div>
              ) : null}
            </div>
            <div className="col-md-4">
              <div className="small text-muted">Total</div>
              <div className="fw-semibold">{formatarDinheiro(proposta.total)}</div>
            </div>
          </div>
        </div>
      </div>

      <BannerStatus proposta={proposta} />

      <BannerAssinatura proposta={proposta} />

      <AcoesProposta
        proposta={proposta}
        assinante={assinante}
        onAssinanteChange={alterarAssinante}
        onAtualizar={carregar}
        conversationId={conversationId}
      />

      <ClientePainel proposta={proposta} desabilitado={desabilitado} onSalvar={salvarCabecalho} />
      <OrgaoPainel proposta={proposta} desabilitado={desabilitado} onSalvar={salvarCabecalho} />
      <CondicoesPainel
        proposta={proposta}
        desabilitado={desabilitado}
        onSalvar={salvarCabecalho}
        assinante={desabilitado ? paraAssinante(proposta.assinante) : assinante}
        onAssinanteChange={alterarAssinante}
      />

      {!desabilitado ? (
        <div className="pa-card mb-3">
          <div className="pa-card-header">
            <span className="fw-semibold">Adicionar item</span>
          </div>
          <div className="pa-card-body">
            <div className="fw-semibold small mb-2">Buscar produto do Athos</div>
            <BuscaProduto onAdicionar={adicionarItem} />
            <hr className="my-3" />
            <div className="fw-semibold small mb-2">Item avulso (sem cadastro no Athos)</div>
            <ItemAvulsoForm onAdicionar={adicionarAvulso} />
            <hr className="my-3" />
            <div className="fw-semibold small mb-2">Lista do pedido</div>
            <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setColando(true)}>
              <i className="bi bi-clipboard me-1" />
              Colar lista
            </button>
            <hr className="my-3" />
            <div className="fw-semibold small mb-2">Orçamento do Athos</div>
            <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setImportando(true)}>
              <i className="bi bi-box-arrow-in-down me-1" />
              Importar orçamento do Athos
            </button>
          </div>
        </div>
      ) : null}

      {importando && !desabilitado ? (
        <ImportarOrcamentoModal onImportar={importarOrcamento} onFechar={() => setImportando(false)} />
      ) : null}

      {colando && !desabilitado ? (
        <ColarListaModal
          onAnalisar={analisarLista}
          onConfirmar={adicionarLote}
          onFechar={() => setColando(false)}
        />
      ) : null}

      <div className="pa-card">
        <div className="pa-card-header">
          <span className="fw-semibold">Itens</span>
          <span className="pa-card-header-count">({proposta.itens.length})</span>
        </div>
        <div className="pa-card-body pa-card-body-flush">
          <TabelaItens
            itens={proposta.itens}
            total={proposta.total}
            desabilitado={desabilitado}
            onEditar={editarItem}
            onRemover={removerItem}
            onAplicarMargem={aplicarMargem}
            podeAssociarProduto={proposta.podeAssociarProduto === true}
            onAssociarProduto={associarProduto}
          />
        </div>
      </div>
    </>
  );
}

export default function PropostaPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const gate = useChatwootGate({ exigirOrigemPai: true });

  if (gate.validationState !== "valid") {
    return (
      <>
        <RecursosBootstrap />
        <ChatwootGateEstado
          validationState={gate.validationState}
          validationMessage={gate.validationMessage}
          mostrarLinkStatus={false}
        />
      </>
    );
  }

  return (
    <>
      <RecursosBootstrap />
      <AdminShell
        activeHref="/propostas"
        title="Proposta"
        subtitle="Itens e total calculados pelo servidor"
        actions={
          <a href="/propostas" className="pa-link-btn">
            <i className="bi bi-arrow-left me-1" />
            Voltar para a lista
          </a>
        }
      >
        {id ? <DetalheProposta key={id} id={id} conversationId={gate.conversationId} /> : null}
      </AdminShell>
    </>
  );
}
