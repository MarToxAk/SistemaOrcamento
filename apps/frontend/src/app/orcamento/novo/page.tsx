"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CARIMBOS_CONFIG } from "./carimbos-config";
import styles from "./page.module.css";
import RecursosBootstrap from "@/components/recursos-bootstrap";
import AdminShell from "@/components/admin-shell/admin-shell";
import EmpresaResumo from "@/components/admin-shell/empresa-resumo";
import { ChatwootGateEstado } from "@/components/chatwoot-gate/chatwoot-gate-estado";

type ItemForm = {
  descricao: string;
  quantidade: number;
  valor: number;
  desconto: number;
  total: number;
};

type CarimboForm = {
  numero: number;
  carimbo: string;
  dimensoes: string;
  descricao: string;
};

const CORES_VALIDAS_CARIMBO = [...CARIMBOS_CONFIG.coresValidas];

function descricaoTemCorValida(descricao: string) {
  return !!CARIMBOS_CONFIG.extrairCor(descricao || "");
}

function sugerirCarcacaTexto(carimbo: CarimboForm) {
  const base = `${carimbo.carimbo || ""} ${carimbo.dimensoes || ""}`.trim();
  const match = CARIMBOS_CONFIG.buscarCarimboCarcaca(base);
  return match?.desc || "";
}

function ehBorrachaPersonalizada(descricao: string) {
  const texto = (descricao || "").toUpperCase();
  return texto.includes("BORRACHA") && texto.includes("CARIMBO") && texto.includes("PERSONALIZADO");
}

function ehCarimboModelo(descricao: string) {
  if (!descricao) return false;
  return CARIMBOS_CONFIG.isAutomatico(descricao) || CARIMBOS_CONFIG.isMadeira(descricao);
}

function parseMaybeNumber(value: unknown): number | undefined {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function normalizePhone(value: string) {
  let telefone = (value || "").replace(/[\s\-()]/g, "");

  if (telefone.startsWith("+55")) {
    telefone = telefone.slice(3);
  } else if (telefone.startsWith("55") && telefone.length >= 12) {
    telefone = telefone.slice(2);
  }

  if (telefone.length === 11) {
    return `(${telefone.slice(0, 2)}) ${telefone.slice(2, 7)}-${telefone.slice(7)}`;
  }
  if (telefone.length === 10) {
    return `(${telefone.slice(0, 2)}) ${telefone.slice(2, 6)}-${telefone.slice(6)}`;
  }

  return value;
}

function parseIncomingMessagePayload(data: unknown): Record<string, any> | null {
  if (!data) return null;
  if (typeof data === "object") return data as Record<string, any>;
  if (typeof data !== "string") return null;

  try {
    const parsed = JSON.parse(data) as unknown;
    return typeof parsed === "object" && parsed ? (parsed as Record<string, any>) : null;
  } catch {
    return null;
  }
}

function parseObjectMaybe(value: unknown): Record<string, any> | null {
  if (!value) return null;
  if (typeof value === "object") return value as Record<string, any>;
  if (typeof value !== "string") return null;

  try {
    const parsed = JSON.parse(value) as unknown;
    return typeof parsed === "object" && parsed ? (parsed as Record<string, any>) : null;
  } catch {
    return null;
  }
}

function normalizeChatwootPayload(raw: Record<string, any>) {
  const dataObj = parseObjectMaybe(raw.data) ?? parseObjectMaybe(raw.payload) ?? raw;
  const nestedDataObj = parseObjectMaybe(dataObj?.data) ?? dataObj;

  const conversation =
    nestedDataObj?.conversation ??
    dataObj?.conversation ??
    nestedDataObj?.meta?.conversation ??
    raw?.conversation ??
    {};

  const contact =
    nestedDataObj?.contact ??
    dataObj?.contact ??
    nestedDataObj?.meta?.sender ??
    dataObj?.meta?.sender ??
    raw?.meta?.sender ??
    raw?.contact ??
    raw?.sender ??
    (nestedDataObj?.name || nestedDataObj?.email || nestedDataObj?.phone_number || nestedDataObj?.phone
      ? nestedDataObj
      : {});

  return { conversation, contact };
}

const DADOS_EXEMPLO = {
  numero: 0,
  data: "",
  cliente: "",
  telefone: "",
  email: "",
  vendedor: "",
  validade: "",
  prazoEntrega: "",
  condPagamento: "",
  observacoes: "",
  itens: [] as ItemForm[],
  carimbos: [] as CarimboForm[],
};

export default function PreencherOrcamentoPage() {
  const [form, setForm] = useState({ ...DADOS_EXEMPLO });
  const [numeroBusca, setNumeroBusca] = useState("");
  const [conversationId, setConversationId] = useState<number | undefined>(undefined);
  const [chatwootContactId, setChatwootContactId] = useState<number | undefined>(undefined);
  // Acrescimo do cabecalho do Athos (valoracrescimo), em R$. Nao entra na tabela de itens:
  // e reenviado em totais.valoracrescimo e o backend o soma ao total do orcamento.
  const [valorAcrescimo, setValorAcrescimo] = useState(0);
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [sendingState, setSendingState] = useState<'idle' | 'sending' | 'success' | 'error'>('idle');
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState("");
  const [validationState, setValidationState] = useState<"checking" | "valid" | "invalid">("checking");
  const [validationMessage, setValidationMessage] = useState("");
  const router = useRouter();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    const parseOptionalNumber = (...keys: string[]) => {
      for (const key of keys) {
        const raw = params.get(key);
        if (!raw) continue;
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) {
          return parsed;
        }
      }
      return undefined;
    };

    // Compatibilidade com parametros de diferentes integrações Chatwoot.
    setConversationId(parseOptionalNumber("chatid", "conversationId", "conversation_id"));
    setChatwootContactId(parseOptionalNumber("chatwootContactId", "chatwoot_contact_id", "contact_id"));

    // Bypass Chatwoot validation in development/local environment
    const isDevBypass =
      (typeof process !== "undefined" && process.env && process.env.NODE_ENV === "development") ||
      (typeof window !== "undefined" &&
        (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" || window.location.hostname === "0.0.0.0"));
    if (isDevBypass) {
      setValidationState("valid");
      setValidationMessage("");
      return;
    }

    const nomeQuery = params.get("nome") ?? params.get("name") ?? params.get("cliente") ?? "";
    const telefoneQuery = params.get("telefone") ?? params.get("phone") ?? params.get("phone_number") ?? "";
    const emailQuery = params.get("email") ?? "";

    if (nomeQuery || telefoneQuery || emailQuery) {
      setForm((current) => ({
        ...current,
        cliente: nomeQuery || current.cliente,
        telefone: telefoneQuery ? normalizePhone(telefoneQuery) : current.telefone,
        email: emailQuery || current.email,
      }));
    }

    const applyChatwootData = (conversation: Record<string, unknown>, contact: Record<string, unknown>) => {
      const convId = parseMaybeNumber(conversation?.id);
      const contactId = parseMaybeNumber(contact?.id);

      if (convId !== undefined) {
        setConversationId(convId);
      }
      if (contactId !== undefined) {
        setChatwootContactId(contactId);
      }

      const nome = String(
        contact?.name ??
          contact?.display_name ??
          contact?.full_name ??
          contact?.identifier ??
          "",
      ).trim();

      const telefoneRaw = String(
        contact?.phone_number ??
          contact?.phoneNumber ??
          contact?.phone ??
          contact?.identifier ??
          "",
      ).trim();

      const email = String(contact?.email ?? contact?.inbox_email ?? "").trim();

      if (!nome && !telefoneRaw && !email) return;

      setForm((current) => ({
        ...current,
        cliente: nome || current.cliente,
        telefone: telefoneRaw ? normalizePhone(telefoneRaw) : current.telefone,
        email: email || current.email,
      }));
    };

    const handleMessage = (event: MessageEvent) => {
      const payload = parseIncomingMessagePayload(event.data);
      if (!payload) return;

      const { conversation, contact } = normalizeChatwootPayload(payload);
      const hasUsefulContext =
        parseMaybeNumber(conversation?.id) !== undefined ||
        parseMaybeNumber(contact?.id) !== undefined ||
        Boolean(contact?.name || contact?.email || contact?.phone_number || contact?.phone || contact?.identifier);

      if (!hasUsefulContext) return;

      applyChatwootData(conversation, contact);
    };

    const requestChatwootInfo = () => {
      try {
        // Formato oficial da doc do Chatwoot.
        window.parent?.postMessage("chatwoot-dashboard-app:fetch-info", "*");
        // Compatibilidade com integrações antigas que escutam objeto.
        window.parent?.postMessage({ event: "chatwoot-dashboard-app:fetch-info" }, "*");
      } catch {
        // Ignora falha fora de iframe/Chatwoot.
      }
    };

    window.addEventListener("message", handleMessage);
    requestChatwootInfo();

    const retryId = window.setTimeout(() => {
      requestChatwootInfo();
    }, 1200);

    // Validazione: verificar se está no Chatwoot após timeout
    const validationTimeout = window.setTimeout(() => {
      const isInIframe = window.parent !== window;
      if (!isInIframe) {
        setValidationMessage("Esta página deve ser acessada através do Chatwoot");
        setValidationState("invalid");
      }
    }, 3500);

    return () => {
      window.removeEventListener("message", handleMessage);
      window.clearTimeout(retryId);
      window.clearTimeout(validationTimeout);
    };
  }, []);

  // Validação: marcar como válido quando receber dados do Chatwoot
  useEffect(() => {
    if (
      conversationId !== undefined &&
      conversationId > 0
    ) {
      setValidationState("valid");
      setValidationMessage("");
    }
  }, [conversationId]);

  const avisosCarimbo = form.carimbos
    .map((item, idx) => ({
      idx,
      valido: !item.descricao?.trim() || descricaoTemCorValida(item.descricao),
    }))
    .filter((item) => !item.valido)
    .map((item) => `Carimbo ${item.idx + 1}: cor nao reconhecida na descricao.`);

  const itemBorracha = form.itens.find((item) => ehBorrachaPersonalizada(item.descricao));
  const quantidadeBorracha = Number(itemBorracha?.quantidade ?? form.carimbos.length ?? 0);
  const quantidadeCarcaca = form.carimbos.filter((item) => !item.carimbo.toUpperCase().includes("BORRACHA")).length;
  const borrachaSozinha = quantidadeCarcaca === 0 && quantidadeBorracha > 0;

  function atualizarCarimbo(index: number, patch: Partial<CarimboForm>) {
    setForm((f) => ({
      ...f,
      carimbos: f.carimbos.map((c, i) => (i === index ? { ...c, ...patch } : c)),
    }));
  }

  // Busca real no backend/Athos
  async function buscarOrcamento() {
    setLoading(true);
    setErro("");
    setSucesso("");
    try {
      const res = await fetch(`/api/quotes/athos/${numeroBusca}?format=mapped`);
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || "Orçamento não encontrado no Athos.");
      }
      const data = await res.json();
      const funcionario = data.funcionario ?? {};
      const itensDetalhados = Array.isArray(data.itensDetalhados) ? data.itensDetalhados : [];
      const carimbosDetalhados = Array.isArray(data.carimbosDetalhados)
        ? data.carimbosDetalhados
        : (Array.isArray(data.carimbos) ? data.carimbos : []);

      const itens = itensDetalhados.length > 0
        ? itensDetalhados.map((item: any) => {
            const produto = item?.produto ?? {};
            const descricaoProduto =
              produto?.descricaocurta ||
              produto?.descricaoproduto ||
              item?.descricao ||
              "";

            return {
              descricao: descricaoProduto,
              quantidade: Number(item?.quantidade ?? 0),
              valor: Number(item?.valor ?? 0),
              desconto: Number(item?.desconto ?? 0),
              total: Number(item?.total ?? 0),
            };
          })
        : (Array.isArray(data.itens)
            ? data.itens.map((item: any) => ({
                descricao: item?.descricao ?? "",
                quantidade: Number(item?.quantidade ?? 0),
                valor: Number(item?.valor ?? 0),
                desconto: Number(item?.desconto ?? 0),
                total: Number(item?.total ?? 0),
              }))
            : []);

      const carimbosDoBackend: CarimboForm[] = carimbosDetalhados.map((item: any, idx: number) => ({
        numero: Number(item?.numero ?? idx + 1),
        carimbo: String(item?.carimbo ?? ""),
        dimensoes: String(item?.dimensoes ?? ""),
        descricao: String(item?.descricao ?? ""),
      }));

      const carimbosDosItens: CarimboForm[] = itensDetalhados
        .filter((item: any) => {
          const descricaoItem = String(item?.descricao ?? item?.produto?.descricaoproduto ?? item?.produto?.descricaocurta ?? "");
          return ehCarimboModelo(descricaoItem);
        })
        .map((item: any, idx: number) => {
          const produto = item?.produto ?? {};
          const descricaoItem = String(item?.descricao ?? produto?.descricaoproduto ?? produto?.descricaocurta ?? "");
          return {
            numero: idx + 1,
            carimbo: descricaoItem,
            dimensoes: CARIMBOS_CONFIG.extrairDimensoes(descricaoItem) || String(produto?.referencia ?? ""),
            descricao: "",
          };
        });

      const carimbos: CarimboForm[] = carimbosDoBackend.length > 0 ? carimbosDoBackend : carimbosDosItens;

      const borrachaDetalhada = itensDetalhados.find((item: any) => {
        const desc = String(item?.descricao ?? item?.produto?.descricaoproduto ?? item?.produto?.descricaocurta ?? "");
        return ehBorrachaPersonalizada(desc);
      });
      const quantidadeBorrachaDetectada = Number(
        borrachaDetalhada?.itemRaw?.quantidadeitem ??
        borrachaDetalhada?.quantidade ??
        0,
      );

      if (quantidadeBorrachaDetectada > carimbos.length) {
        const faltantes = quantidadeBorrachaDetectada - carimbos.length;
        for (let i = 0; i < faltantes; i++) {
          carimbos.push({
            numero: carimbos.length + 1,
            carimbo: "BORRACHA",
            dimensoes: "",
            descricao: "",
          });
        }
      }

      const acrescimoAthos = Number(data.totais?.valoracrescimo ?? 0);
      setValorAcrescimo(Number.isFinite(acrescimoAthos) && acrescimoAthos > 0 ? acrescimoAthos : 0);

      // Campos de cliente, telefone e email são preservados do Chatwoot.
      // A busca do Athos preenche apenas se ainda estiverem vazios.
      setForm((current) => ({
        numero: data.numero || numeroBusca,
        data: data.data || new Date().toISOString().slice(0, 10),
        cliente: current.cliente || data.cliente || "",
        telefone: current.telefone || data.telefone || funcionario?.celular || funcionario?.telefone || "",
        email: current.email || "",
        vendedor: data.vendedor || funcionario?.nome || "",
        validade: data.validade || "",
        prazoEntrega: data.prazoEntrega || "",
        condPagamento: data.condPagamento || "",
        observacoes: data.observacoes || "",
        itens: itens as ItemForm[],
        carimbos,
      }));
      setErro("");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erro ao carregar orçamento.";
      setErro(message);
    }
    setLoading(false);
  }

  async function gerarOrcamento(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (event.currentTarget && !event.currentTarget.checkValidity()) {
      return;
    }
    setErro("");
    setSucesso("");

    const itensInvalidos = form.itens.some((item) => Number(item.quantidade) <= 0 || Number(item.valor) < 0);
    if (itensInvalidos) {
      setErro("Existem itens com quantidade ou valor invalido.");
      return;
    }

    const payload = {
      idorcamento: Number.isFinite(Number(form.numero)) ? Number(form.numero) : undefined,
      dataorcamento: form.data || undefined,
      vendedorNome: form.vendedor || undefined,
      conversationId,
      chatwootContactId,
      cliente: {
        nome: form.cliente,
        telefone: form.telefone || undefined,
        email: form.email || undefined,
      },
      validade: form.validade || undefined,
      prazoEntrega: form.prazoEntrega || undefined,
      condicaoPagamento: form.condPagamento || undefined,
      observacoes: form.observacoes || undefined,
      itens: form.itens.map((item, idx) => {
        const quantidade = Number(item.quantidade);
        const valor = Number(item.valor);
        const desconto = Number(item.desconto || 0);
        const totalCalculado = Number.isFinite(Number(item.total))
          ? Number(item.total)
          : Number((quantidade * valor - desconto).toFixed(2));

        return {
          sequenciaitem: idx + 1,
          produto: {
            descricaoproduto: item.descricao,
            descricaocurta: item.descricao,
          },
          quantidadeitem: quantidade,
          valoritem: valor,
          valordesconto: desconto,
          orcamentovalorfinalitem: totalCalculado,
        };
      }),
      carimbos: {
        quantidade_total: form.carimbos.length,
        itens: form.carimbos.map((carimbo, idx) => ({
          numero: Number(carimbo.numero || idx + 1),
          carimbo: carimbo.carimbo || "BORRACHA",
          dimensoes: carimbo.dimensoes || undefined,
          descricao: carimbo.descricao || undefined,
        })),
      },
      totais: {
        desconto: Number(form.itens.reduce((acc, item) => acc + Number(item.desconto || 0), 0).toFixed(2)),
        // valor = soma dos totais dos itens (liquido, SEM acrescimo): o backend soma o acrescimo
        // (totais.valoracrescimo) ao total do orcamento. Incluir o acrescimo aqui o contaria duas vezes.
        valor: Number(form.itens.reduce((acc, item) => acc + Number(item.total || 0), 0).toFixed(2)),
        ...(valorAcrescimo > 0 ? { valoracrescimo: Number(valorAcrescimo.toFixed(2)) } : {}),
      },
      source: "MANUAL" as const,
    };

    setSendingState("sending");
    try {
      const res = await fetch("/api/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const responseBody = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(responseBody?.message || responseBody?.error || "Falha ao gerar orcamento.");
      }

      const numeroAthos = responseBody?.body?.idorcamento;
      const numeroInterno = responseBody?.body?.idorcamento_interno;
      setSucesso(
        numeroAthos
          ? `Orcamento gerado com sucesso. Numero Athos: ${numeroAthos}.`
          : numeroInterno
            ? `Orcamento gerado com sucesso. Numero interno: ${numeroInterno}.`
            : "Orcamento gerado com sucesso.",
      );
      setSendingState('success');

      // Redireciona para a página do orçamento criado (preservando query string)
      const identifier = numeroAthos ?? numeroInterno ?? undefined;
      if (identifier) {
        const query = typeof window !== 'undefined' ? window.location.search.replace(/^\?/, '') : '';
        const href = `/orcamento/${encodeURIComponent(String(identifier))}${query ? `?${query}` : ''}`;
        // Pequeno delay para mostrar feedback antes do redirecionamento
        window.setTimeout(() => {
          try {
            router.push(href);
          } catch {
            window.location.href = href;
          }
        }, 600);
      }
      window.setTimeout(() => setSendingState('idle'), 2000);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erro ao gerar orcamento.";
      setErro(message);
      setSendingState('error');
      window.setTimeout(() => setSendingState('idle'), 2000);
    }
  }

  return (
    <>
      <RecursosBootstrap />

      {validationState !== "valid" && (
        <ChatwootGateEstado
          validationState={validationState}
          validationMessage={validationMessage}
          mensagemPadrao="Por favor, volte ao Chatwoot e clique na opção de orçamento novamente."
          mostrarLinkStatus={false}
        />
      )}

      {validationState === "valid" && (
        <AdminShell
          activeHref="/orcamento"
          title={`Orçamento Nº ${form.numero}`}
          subtitle={new Date(form.data || new Date()).toLocaleDateString("pt-BR")}
        >
          <EmpresaResumo />
          <form className={`${styles.formulario} needs-validation${submitted ? " was-validated" : ""}`} noValidate onSubmit={gerarOrcamento}>
            <div className="pa-card">
              <div className="pa-card-header">
                <h2 className="h6 mb-0 fw-semibold">Carregar orçamento existente</h2>
              </div>
              <div className="pa-card-body">
            <div className="row justify-content-center">
              <div className="col-md-6 text-center">
                <div className="d-flex gap-2 justify-content-center align-items-end">
                  <div className={`flex-grow-1 ${styles.campoNumero}`}>
                    <label htmlFor="numeroOrcamento" className="form-label">Número do Orçamento</label>
                    <input
                      type="text"
                      className="form-control form-control-lg text-center"
                      id="numeroOrcamento"
                      value={numeroBusca}
                      onChange={e => setNumeroBusca(e.target.value)}
                      placeholder="Digite o número"
                      disabled={loading}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-lg px-3 text-nowrap"
                    onClick={buscarOrcamento}
                    disabled={loading || !numeroBusca}
                  >
                    {loading ? <span className="spinner-border spinner-border-sm me-2"></span> : <i className="bi bi-search"></i>} Carregar
                  </button>
                </div>
              </div>
            </div>
            {erro && (
              <div className="pa-empty pa-empty-erro mt-3 text-break" role="alert">{erro}</div>
            )}
            {sucesso && (
              <div className="pa-empty pa-empty-sucesso mt-3 text-break" role="status">{sucesso}</div>
            )}
              </div>
            </div>
            <div className="pa-card">
              <div className="pa-card-header">
                <h2 className="h6 mb-0 fw-semibold">Dados do cliente</h2>
              </div>
              <div className="pa-card-body">
            <div className="row g-3">
              <div className="col-md-6">
                <label htmlFor="clienteNome" className="form-label">Nome do Cliente <span className="text-danger" aria-hidden="true">*</span></label>
                <input type="text" className="form-control" id="clienteNome" value={form.cliente} onChange={e => setForm(f => ({...f, cliente: e.target.value}))} required />
                <div className="invalid-feedback">Nome do cliente é obrigatório.</div>
              </div>
              <div className="col-md-3">
                <label htmlFor="clienteTelefone" className="form-label">Telefone <span className="text-danger" aria-hidden="true">*</span></label>
                <input type="text" className="form-control" id="clienteTelefone" value={form.telefone} onChange={e => setForm(f => ({...f, telefone: e.target.value}))} required />
                <div className="invalid-feedback">Telefone é obrigatório.</div>
              </div>
              <div className="col-md-3">
                <label htmlFor="clienteEmail" className="form-label">E-mail</label>
                <input type="email" className="form-control" id="clienteEmail" value={form.email} onChange={e => setForm(f => ({...f, email: e.target.value}))} />
              </div>
            </div>
              </div>
            </div>
            <div className="pa-card">
              <div className="pa-card-header">
                <h2 className="h6 mb-0 fw-semibold">Condições da proposta</h2>
              </div>
              <div className="pa-card-body">
            <div className="row g-3">
              <div className="col-md-6">
                <label htmlFor="observacoes" className="form-label">Observações da Proposta</label>
                <textarea className="form-control" id="observacoes" rows={3} value={form.observacoes} onChange={e => setForm(f => ({...f, observacoes: e.target.value}))}></textarea>
              </div>
              <div className="col-md-6">
                <div className="row">
                  <div className="col-md-12 mb-3">
                    <label htmlFor="vendedor" className="form-label">Vendedor <span className="text-danger" aria-hidden="true">*</span></label>
                    <input type="text" className="form-control" id="vendedor" value={form.vendedor} onChange={e => setForm(f => ({...f, vendedor: e.target.value}))} required />
                    <div className="invalid-feedback">Informe o nome do vendedor.</div>
                  </div>
                  <div className="col-md-12 mb-3">
                    <label htmlFor="validade" className="form-label">Validade da Proposta <span className="text-danger" aria-hidden="true">*</span></label>
                    <input type="text" className="form-control" id="validade" value={form.validade} onChange={e => setForm(f => ({...f, validade: e.target.value}))} required />
                    <div className="invalid-feedback">Informe a validade da proposta.</div>
                  </div>
                  <div className="col-md-12 mb-3">
                    <label htmlFor="prazoEntrega" className="form-label">Prazo de Entrega <span className="text-danger" aria-hidden="true">*</span></label>
                    <input type="date" className="form-control" id="prazoEntrega" value={form.prazoEntrega} onChange={e => setForm(f => ({...f, prazoEntrega: e.target.value}))} required />
                    <div className="invalid-feedback">Informe o prazo de entrega.</div>
                  </div>
                  <div className="col-md-12">
                    <label htmlFor="condPagamento" className="form-label">Condição de Pagamento</label>
                    <select className="form-select" id="condPagamento" value={form.condPagamento} onChange={e => setForm(f => ({...f, condPagamento: e.target.value}))} required>
                      <option value="À vista">À vista</option>
                      <option value="30 dias">30 dias</option>
                      <option value="2x">2x sem juros</option>
                      <option value="3x">3x sem juros</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
              </div>
            </div>
            <div className="pa-card">
              <div className="pa-card-header">
                <h2 className="h6 mb-0 fw-semibold">Itens do Orçamento</h2>
              </div>
              <div className="pa-card-body pa-card-body-flush">
                <div className="pa-table-scroll">
                  <table className="pa-table">
                    <thead>
                      <tr>
                        <th scope="col">Descrição</th>
                        <th scope="col" className="text-center">Quantidade</th>
                        <th scope="col" className="text-end">Valor Unit.</th>
                        <th scope="col" className="text-end">Desconto</th>
                        <th scope="col" className="text-end">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {form.itens.map((item, idx) => (
                        <tr key={idx}>
                          <td className="text-break">{item.descricao}</td>
                          <td className="text-center">{item.quantidade}</td>
                          <td className="text-end">{item.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</td>
                          <td className="text-end">{item.desconto.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</td>
                          <td className="text-end">{item.total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
            {form.carimbos.length > 0 && (
              <div className="pa-card">
                <div className="pa-card-header">
                  <h2 className="h6 mb-0 fw-semibold"><i className="bi bi-stamp me-2"></i>Configuração do Carimbo Personalizado</h2>
                </div>
                <div className="pa-card-body">
                    {quantidadeBorracha > 0 && quantidadeBorracha < quantidadeCarcaca && (
                      <div className="pa-empty pa-empty-erro mb-3 text-break" role="alert">
                        <span><strong>Erro de proporção:</strong> {quantidadeCarcaca} carcaça(s) para apenas {quantidadeBorracha} borracha(s).</span>
                      </div>
                    )}
                    <>
                        {form.carimbos.length > 1 && (
                          <div className="alert alert-primary mb-3">
                            <i className="bi bi-exclamation-triangle me-2"></i>
                            <strong>Múltiplos Carimbos Detectados ({form.carimbos.length}):</strong> Adicione uma descrição para cada bloco abaixo. Deixe em branco se for igual ao anterior.
                          </div>
                        )}

                        {form.carimbos.map((carimbo, idx) => {
                        const base = `${carimbo.carimbo || ""} ${carimbo.dimensoes || ""}`.trim();
                        const label = form.carimbos.length > 1 ? `Descrição do Carimbo ${idx + 1}` : "Descrição do Carimbo Personalizado";
                          const entradaBorracha = borrachaSozinha || carimbo.carimbo.toUpperCase().includes("BORRACHA");

                        return (
                            <div
                              key={idx}
                              className={`mb-3 p-3 rounded ${entradaBorracha ? styles.carimboBorracha : styles.carimboCarcaca}`}
                            >
                              {entradaBorracha ? (
                                <>
                                  <label className="form-label d-flex align-items-center gap-2">
                                    <i className="bi bi-rulers"></i>
                                    <span>Borracha {idx + 1}</span>
                                  </label>
                                  <input
                                    type="text"
                                    className="form-control mb-2"
                                    value={carimbo.dimensoes}
                                    placeholder="Ex: 4x2 cm"
                                    onChange={e => atualizarCarimbo(idx, { dimensoes: e.target.value })}
                                  />
                                  <textarea
                                    className={`form-control ${carimbo.descricao?.trim() && !descricaoTemCorValida(carimbo.descricao) ? "border-warning" : ""}`}
                                    rows={3}
                                    value={carimbo.descricao}
                                    placeholder={`Descrição da borracha ${idx + 1} (cores, fontes, logos, disposição, etc.)`}
                                    onChange={e => atualizarCarimbo(idx, { descricao: e.target.value })}
                                  />
                                </>
                              ) : (
                                <>
                                  <label className="form-label">
                                    <i className="bi bi-pencil-square me-1"></i>{label}
                                    {form.carimbos.length > 1 && (
                                      <span className="badge text-bg-secondary ms-2">{carimbo.carimbo || "BORRACHA"}</span>
                                    )}
                                  </label>
                                  <div className="mb-2 p-2 rounded bg-white border">
                                    <div><strong>Carimbo:</strong> {carimbo.carimbo || "Nao informado"}</div>
                                    {carimbo.dimensoes && <div><strong>Dimensoes:</strong> {carimbo.dimensoes}</div>}
                                  </div>
                                  <textarea
                                    className={`form-control ${carimbo.descricao?.trim() && !descricaoTemCorValida(carimbo.descricao) ? "border-warning" : ""}`}
                                    rows={form.carimbos.length > 1 ? 3 : 4}
                                    value={carimbo.descricao}
                                    placeholder="Especifique cores, fontes, logos, disposição e detalhes do carimbo"
                                    onChange={e => atualizarCarimbo(idx, { descricao: e.target.value })}
                                  />
                                </>
                              )}
                            </div>
                        );
                      })}
                      {avisosCarimbo.length > 0 && (
                        <div className="alert alert-warning mt-3 mb-0">
                          <strong>Validação de cores:</strong>
                          <div>{avisosCarimbo.join(" ")}</div>
                          <small>Cores aceitas: {CORES_VALIDAS_CARIMBO.join(", ")}</small>
                        </div>
                      )}
                      <small className="form-text text-muted d-block mt-3">
                        <i className="bi bi-lightbulb me-1"></i>
                        <strong>Esta descrição será associada a:</strong>
                        <ul className="mb-0 mt-2">
                          {quantidadeCarcaca > 0 && <li><i className="bi bi-check2 me-1" aria-hidden="true"></i>Carcaça(s) do Carimbo Automático (Qtd Total: {quantidadeCarcaca})</li>}
                          {quantidadeBorracha > quantidadeCarcaca && <li><i className="bi bi-check2 me-1" aria-hidden="true"></i>Borracha(s) adicional(is) sem carcaça (Qtd Total: {quantidadeBorracha - quantidadeCarcaca})</li>}
                        </ul>
                      </small>
                    </>
                </div>
              </div>
            )}
            <div className="row mt-4">
              <div className="col-12 d-flex justify-content-center">
                <button type="submit" className="pa-btn-accent" disabled={sendingState === 'sending' || loading}>
                  {sendingState === 'sending' && (
                    <>
                      <span className="spinner-border spinner-border-sm me-2" role="status"></span>
                      Enviando...
                    </>
                  )}
                  {sendingState === 'success' && (
                    <>
                      <i className={`bi bi-check-circle-fill me-2 ${styles.iconeSucesso}`}></i>
                      Enviado
                    </>
                  )}
                  {sendingState === 'error' && (
                    <>
                      <i className={`bi bi-x-circle-fill me-2 ${styles.iconeErro}`}></i>
                      Erro ao enviar
                    </>
                  )}
                  {sendingState === 'idle' && 'Gerar Orçamento'}
                </button>
              </div>
            </div>
          </form>
        </AdminShell>
      )}
    </>
  );
}
