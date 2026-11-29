"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import AdminShell from "@/components/admin-shell/admin-shell";
import EmpresaResumo from "@/components/admin-shell/empresa-resumo";
import { ChatwootGateEstado } from "@/components/chatwoot-gate/chatwoot-gate-estado";
import RecursosBootstrap from "@/components/recursos-bootstrap";
import TomadorAthosSearch, { type TomadorAthosCliente } from "./tomador-athos-search";

type QuoteItem = {
  sequenciaitem?: number;
  produto?: { descricaoproduto?: string; descricaocurta?: string };
  quantidadeitem?: number;
  valoritem?: number;
  valordesconto?: number;
  orcamentovalorfinalitem?: number;
};

type QuoteDetail = {
  id?: string;
  statusKey?: string;
  availableNextStatuses?: Array<{ value: string; label: string }>;
  // integration status fields (added in 05-03)
  nfseNumero?: string | null;
  nfseLink?: string | null;
  nfseEmitidaEm?: string | null;
  paymentConfirmedAt?: string | null;
  orderNumber?: string | null;
  saleExternalId?: number | null;
  approved?: boolean;
  approvedAt?: string | null;
  latestPdfUrl?: string | null;
  // ---
  body?: {
    idorcamento_interno?: number;
    idorcamento?: number;
    dataorcamento?: string;
    status?: string;
    vendedorNome?: string;
    cliente?: { nome?: string; telefone?: string; email?: string };
    observacoes?: string;
    validade?: string;
    prazoEntrega?: string;
    condicaoPagamento?: string;
    itens?: QuoteItem[];
    carimbos?: {
      itens?: Array<{ numero?: number; carimbo?: string; dimensoes?: string; descricao?: string }>;
    };
    totais?: { valor?: number; desconto?: number; valoracrescimo?: number };
    documentoPdf?: Array<{ publicUrl?: string; generatedAt?: string }>;
  };
};

// Fase 54 (D-08): resposta de GET /api/quotes/:id/nfse/pagamento (espelha o backend, plano 54-06).
// A decisao de liberar a emissao e sempre do backend; a tela so reflete a situacao.
type PagamentoNfse = {
  situacao: "INTEGRAL" | "PARCIAL" | "SEM_PAGAMENTO";
  origem: "PIX" | "CAIXA" | "NENHUMA";
  exigeSenha: boolean;
  valorTotal: number;
  valorDevido: number;
  valorPago: number;
  desconto: number;
  pendente: number;
  valorSugeridoNota: number;
  valorMaximoNota: number;
  pagoEm: string | null;
  pagamentos: Array<{ e2eId: string | null; txid: string | null; valor: number; pagoEm: string; metodo: string }>;
  pagamentoCaixa: string | null;
};

const MAX_LIBERADO_POR = 80;

function formatarMoedaBrl(valor: number): string {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatarDataHoraSaoPaulo(iso: string | null | undefined): string {
  if (!iso) return "—";
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return "—";
  return data.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
}

const SITUACAO_PAGAMENTO_ROTULO: Record<PagamentoNfse["situacao"], { texto: string; classe: string }> = {
  INTEGRAL: { texto: "Pagamento integral", classe: "pa-pill-success" },
  PARCIAL: { texto: "Pagamento parcial", classe: "pa-pill-warning" },
  SEM_PAGAMENTO: { texto: "Sem pagamento", classe: "pa-pill-secondary" },
};

// UI-SPEC: statusKey do orcamento -> variante de pa-pill (desconhecido cai em pa-pill-secondary).
const STATUS_PILL: Record<string, string> = {
  pendente: "pa-pill-warning",
  enviado: "pa-pill-secondary",
  aprovado: "pa-pill-success",
  pagamento_parcial: "pa-pill-warning",
  em_producao: "pa-pill-info",
  pronto_para_entrega: "pa-pill-success",
  entregue: "pa-pill-secondary",
  cancelado: "pa-pill-danger",
};

function rotuloOrigemPagamento(origem: PagamentoNfse["origem"]): string {
  if (origem === "PIX") return "PIX";
  if (origem === "CAIXA") return "Caixa (confirmado no Athos)";
  return "—";
}

// Fase 54 (D-08): bloco "Pagamento identificado" do card de emissao de NFS-e.
function PagamentoIdentificado({ pagamento }: { pagamento: PagamentoNfse }) {
  const selo = SITUACAO_PAGAMENTO_ROTULO[pagamento.situacao] ?? SITUACAO_PAGAMENTO_ROTULO.SEM_PAGAMENTO;
  return (
    <div className="pa-card pa-card-body mb-3">
      <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
        <h6 className="mb-0">Pagamento identificado</h6>
        <span className={`pa-pill ${selo.classe}`}>{selo.texto}</span>
      </div>
      <dl className="row mb-0 small">
        <dt className="col-sm-5">Valor pago</dt>
        <dd className="col-sm-7 mb-1">{formatarMoedaBrl(pagamento.valorPago)}</dd>
        {pagamento.desconto > 0 ? (
          <>
            <dt className="col-sm-5">Desconto PIX à vista</dt>
            <dd className="col-sm-7 mb-1">{formatarMoedaBrl(pagamento.desconto)}</dd>
          </>
        ) : null}
        <dt className="col-sm-5">Total do orçamento</dt>
        <dd className="col-sm-7 mb-1">{formatarMoedaBrl(pagamento.valorTotal)}</dd>
        {pagamento.pendente > 0 ? (
          <>
            <dt className="col-sm-5">Pendente</dt>
            <dd className="col-sm-7 mb-1">{formatarMoedaBrl(pagamento.pendente)}</dd>
          </>
        ) : null}
        <dt className="col-sm-5">Data e hora do pagamento</dt>
        <dd className="col-sm-7 mb-1">{formatarDataHoraSaoPaulo(pagamento.pagoEm)}</dd>
        <dt className="col-sm-5">Origem</dt>
        <dd className="col-sm-7 mb-1">
          {rotuloOrigemPagamento(pagamento.origem)}
          {pagamento.origem === "CAIXA" && pagamento.pagamentoCaixa ? ` — ${pagamento.pagamentoCaixa}` : ""}
        </dd>
        {pagamento.pagamentos.map((pix, indice) => (
          <div className="col-12" key={`${pix.e2eId ?? "pix"}-${indice}`}>
            <div className="row">
              <dt className="col-sm-5">E2E {pagamento.pagamentos.length > 1 ? `(${formatarMoedaBrl(pix.valor)})` : ""}</dt>
              <dd className="col-sm-7 mb-1">
                <code className="user-select-all text-break">{pix.e2eId ?? "—"}</code>
              </dd>
            </div>
          </div>
        ))}
      </dl>
    </div>
  );
}

function parseMaybeNumber(value: unknown): number | undefined {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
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

function normalizeChatwootPayload(raw: Record<string, any>) {
  const dataObj = parseObjectMaybe(raw.data) ?? parseObjectMaybe(raw.payload) ?? raw;
  const nestedDataObj = parseObjectMaybe(dataObj?.data) ?? dataObj;

  const conversation =
    nestedDataObj?.conversation ??
    dataObj?.conversation ??
    nestedDataObj?.meta?.conversation ??
    raw?.conversation ??
    {};

  return { conversation };
}

export default function OrcamentoDetailPage() {
  const params = useParams<{ id: string }>();
  const quoteId = typeof params?.id === "string" ? params.id : "";

  const [validationState, setValidationState] = useState<"checking" | "valid" | "invalid">("checking");
  const [validationMessage, setValidationMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [quote, setQuote] = useState<QuoteDetail | null>(null);
  const [externalPdfUrl, setExternalPdfUrl] = useState<string | null>(null);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [sendingState, setSendingState] = useState<"idle" | "sending" | "success" | "error">("idle");
  const [sendMessage, setSendMessage] = useState("");
  const [statusSavingState, setStatusSavingState] = useState<"idle" | "saving">("idle");
  const [statusError, setStatusError] = useState("");
  // Emissão automática de NFS-e (SOAP) foi descontinuada pela prefeitura.
  // A nota agora é emitida manualmente e o XML assinado é anexado aqui.
  const [nfseState, setNfseState] = useState<"idle" | "enviando" | "sucesso" | "erro">("idle");
  const [nfseMsg, setNfseMsg] = useState("");
  const [nfseNumero, setNfseNumero] = useState<string | null>(null);
  const [nfseLink, setNfseLink] = useState<string | null>(null);

  // Emissão automática de NFS-e via API do Sistema Nacional (ADN/Sefin Nacional).
  const [emitirFormOpen, setEmitirFormOpen] = useState(false);
  const [emitirState, setEmitirState] = useState<"idle" | "enviando">("idle");
  const [emitirCodigoServico, setEmitirCodigoServico] = useState("130501");
  const [emitirDocumentoTomador, setEmitirDocumentoTomador] = useState("");
  const [emitirNomeTomador, setEmitirNomeTomador] = useState("");
  const [emitirValorServico, setEmitirValorServico] = useState("");
  const [emitirDescricaoServico, setEmitirDescricaoServico] = useState("");
  const [emitirIncluirIbsCbs, setEmitirIncluirIbsCbs] = useState(false);
  const [emitirEnderecoLogradouro, setEmitirEnderecoLogradouro] = useState("");
  const [emitirEnderecoNumero, setEmitirEnderecoNumero] = useState("");
  const [emitirEnderecoBairro, setEmitirEnderecoBairro] = useState("");
  const [emitirEnderecoCep, setEmitirEnderecoCep] = useState("");
  const [emitirEnderecoCodigoMunicipio, setEmitirEnderecoCodigoMunicipio] = useState("");
  const [emitirPrefillMotivo, setEmitirPrefillMotivo] = useState<string | null>(null);
  const [emitirPrefill, setEmitirPrefill] = useState<"idle" | "carregando" | "pronto" | "sem-cliente">("idle");

  // Fase 54: pagamento identificado e liberacao por senha (D-07, D-08, D-09). O front nunca decide
  // "pago": so exibe o que o backend devolveu e envia a senha digitada (T-54-20: so em estado local).
  const [pagamentoNfse, setPagamentoNfse] = useState<PagamentoNfse | null>(null);
  const [pagamentoNfseEstado, setPagamentoNfseEstado] = useState<"idle" | "carregando" | "pronto" | "erro">("idle");
  const [emitirSenhaLiberacao, setEmitirSenhaLiberacao] = useState("");
  const [emitirLiberadoPor, setEmitirLiberadoPor] = useState("");
  const [emitirForcarSenha, setEmitirForcarSenha] = useState(false);
  const [emitirErroLiberacao, setEmitirErroLiberacao] = useState("");

  function limparCamposEndereco() {
    setEmitirEnderecoLogradouro("");
    setEmitirEnderecoNumero("");
    setEmitirEnderecoBairro("");
    setEmitirEnderecoCep("");
    setEmitirEnderecoCodigoMunicipio("");
  }

  useEffect(() => {
    const isDevBypass =
      (typeof process !== "undefined" && process.env.NODE_ENV === "development") ||
      (typeof window !== "undefined" &&
        (window.location.hostname === "localhost" ||
          window.location.hostname === "127.0.0.1" ||
          window.location.hostname === "0.0.0.0"));
    if (isDevBypass) {
      setValidationState("valid");
      setValidationMessage("");
      return;
    }

    let validated = false;

    const handleMessage = (event: MessageEvent) => {
      const payload = parseIncomingMessagePayload(event.data);
      if (!payload) return;

      const { conversation } = normalizeChatwootPayload(payload);
      const convId = parseMaybeNumber(conversation?.id);
      if (convId !== undefined && convId > 0) {
        validated = true;
        setValidationState("valid");
        setValidationMessage("");
      }
    };

    const requestChatwootInfo = () => {
      try {
        window.parent?.postMessage("chatwoot-dashboard-app:fetch-info", "*");
        window.parent?.postMessage({ event: "chatwoot-dashboard-app:fetch-info" }, "*");
      } catch {
        // noop
      }
    };

    window.addEventListener("message", handleMessage);
    requestChatwootInfo();

    const retryId = window.setTimeout(() => requestChatwootInfo(), 1200);
    const validationTimeout = window.setTimeout(() => {
      const isInIframe = window.parent !== window;
      if (!isInIframe) {
        setValidationMessage("Esta página deve ser acessada através do Chatwoot");
        setValidationState("invalid");
      } else if (!validated) {
        setValidationMessage("Não foi possível validar o contexto da conversa no Chatwoot");
        setValidationState("invalid");
      }
    }, 3500);

    return () => {
      window.removeEventListener("message", handleMessage);
      window.clearTimeout(retryId);
      window.clearTimeout(validationTimeout);
    };
  }, []);

  // Fase 54 (D-08): le o pagamento identificado do orcamento. Devolve null quando nao for possivel
  // ler (o valor do servico cai entao para o total do orcamento, D-07).
  async function carregarPagamentoNfse(): Promise<PagamentoNfse | null> {
    setPagamentoNfseEstado("carregando");
    try {
      const res = await fetch(`/api/quotes/${encodeURIComponent(quoteId)}/nfse/pagamento`, { cache: "no-store" });
      if (!res.ok) throw new Error("pagamento-indisponivel");
      const data = (await res.json()) as PagamentoNfse;
      if (!data || typeof data.valorSugeridoNota !== "number" || !Number.isFinite(data.valorSugeridoNota)) {
        throw new Error("pagamento-invalido");
      }
      const pagamento: PagamentoNfse = { ...data, pagamentos: Array.isArray(data.pagamentos) ? data.pagamentos : [] };
      setPagamentoNfse(pagamento);
      setPagamentoNfseEstado("pronto");
      return pagamento;
    } catch {
      setPagamentoNfse(null);
      setPagamentoNfseEstado("erro");
      return null;
    }
  }

  // T-54-20: a senha so existe no estado local do formulario e e apagada em cancelar, fechar, erro e sucesso.
  function limparSenhaLiberacao() {
    setEmitirSenhaLiberacao("");
    setEmitirLiberadoPor("");
  }

  function fecharFormularioEmissao() {
    setEmitirFormOpen(false);
    limparSenhaLiberacao();
    setEmitirForcarSenha(false);
    setEmitirErroLiberacao("");
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const externalUrl = params.get("pdfUrl") ?? params.get("nfseUrl") ?? params.get("documentUrl");
    if (externalUrl) {
      setExternalPdfUrl(externalUrl);
    }
  }, []);

  useEffect(() => {
    if (validationState !== "valid" || !quoteId) {
      return;
    }

    const fetchDetail = async () => {
      setLoading(true);
      setError("");

      try {
        const response = await fetch(`/api/quotes/${encodeURIComponent(quoteId)}`, { cache: "no-store" });
        const data = (await response.json().catch(() => ({}))) as QuoteDetail & { error?: string; message?: string };

        if (!response.ok) {
          throw new Error(data?.message || data?.error || "Erro ao carregar orçamento.");
        }

        setQuote(data);
        setNfseNumero(data.nfseNumero ?? null);
        setNfseLink(data.nfseLink ?? null);
        // D-07: o valor da nota nasce do valor efetivamente pago; so cai para o total do orcamento
        // quando o pagamento nao puder ser lido.
        const pagamento = await carregarPagamentoNfse();
        setEmitirValorServico(
          pagamento ? pagamento.valorSugeridoNota.toFixed(2) : String(data.body?.totais?.valor ?? ""),
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "Falha ao carregar orçamento.");
      } finally {
        setLoading(false);
      }
    };

    void fetchDetail();
  }, [validationState, quoteId]);

  async function handleStatusChange(nextStatus: string) {
    setStatusSavingState("saving");
    setStatusError("");
    try {
      const response = await fetch(`/api/quotes/${encodeURIComponent(quoteId)}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newStatus: nextStatus, changedBy: "Detalhe do orcamento" }),
      });
      const data = (await response.json().catch(() => ({}))) as QuoteDetail & { message?: string; error?: string };
      if (!response.ok) throw new Error(data?.message || data?.error || "Falha ao atualizar status.");
      setQuote(data as QuoteDetail);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "Erro ao atualizar status.");
    } finally {
      setStatusSavingState("idle");
    }
  }

  // Emissão automática (SOAP) foi descontinuada pela prefeitura — a nota é
  // emitida manualmente fora do sistema e o XML assinado é anexado aqui.
  async function handleAnexarNfseFile(file: File) {
    setNfseState("enviando");
    setNfseMsg("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/quotes/${encodeURIComponent(quoteId)}/nfse`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json().catch(() => ({})) as { numero?: string; link?: string; message?: string; error?: string };
      if (!res.ok) throw new Error(data?.message || data?.error || "Falha ao anexar NFS-e.");
      setNfseNumero(data.numero ?? null);
      setNfseLink(data.link ?? null);
      setNfseState("sucesso");
      setNfseMsg(`NFS-e anexada com sucesso! Número: ${data.numero}`);
    } catch (err) {
      setNfseState("erro");
      setNfseMsg(err instanceof Error ? err.message : "Erro ao anexar NFS-e.");
    }
  }

  async function handleRemoverNfse() {
    if (!confirm("Remover o anexo da NFS-e? Isso não cancela a nota emitida, apenas libera para reenviar o XML.")) return;
    try {
      const res = await fetch(`/api/quotes/${encodeURIComponent(quoteId)}/nfse`, { method: "DELETE" });
      if (!res.ok) throw new Error("Falha ao remover anexo.");
      setNfseNumero(null);
      setNfseLink(null);
      setNfseState("idle");
      setNfseMsg("");
    } catch (err) {
      setNfseMsg(err instanceof Error ? err.message : "Erro ao remover anexo.");
    }
  }

  // Abre o card de emissao automatica, semeia valor/descricao a partir do
  // orcamento e, sem bloquear a UI, busca CPF/CNPJ/nome/endereco do tomador
  // no cadastro do cliente Athos vinculado (D-01/D-02/D-04).
  function abrirFormularioEmissao() {
    setEmitirFormOpen(true);
    limparSenhaLiberacao();
    setEmitirForcarSenha(false);
    setEmitirErroLiberacao("");

    // D-07: valor sugerido = valor efetivamente pago (cache da carga); total do orcamento so como ultimo recurso.
    const valorTotal = quote?.body?.totais?.valor;
    let valorSemente: string | null = null;
    if (pagamentoNfse) {
      valorSemente = pagamentoNfse.valorSugeridoNota.toFixed(2);
    } else if (typeof valorTotal === "number" && Number.isFinite(valorTotal)) {
      valorSemente = valorTotal.toFixed(2);
    }
    if (valorSemente !== null) setEmitirValorServico(valorSemente);

    // O webhook pode ter confirmado o PIX depois da carga: reconsulta ao abrir e so troca o valor
    // se o operador ainda nao mexeu no campo.
    void carregarPagamentoNfse().then((pagamento) => {
      if (!pagamento) return;
      const novoValor = pagamento.valorSugeridoNota.toFixed(2);
      setEmitirValorServico((atual) => (atual === (valorSemente ?? "") ? novoValor : atual));
    });

    const itens = Array.isArray(quote?.body?.itens) ? quote!.body!.itens! : [];
    const descricao = itens
      .map((item) => {
        const nome = item.produto?.descricaoproduto ?? item.produto?.descricaocurta;
        if (!nome) return null;
        return `${item.quantidadeitem ?? 1}x ${nome}`;
      })
      .filter((v): v is string => Boolean(v))
      .join("; ");
    setEmitirDescricaoServico(descricao);

    limparCamposEndereco();
    setEmitirPrefillMotivo(null);
    setEmitirPrefill("carregando");
    fetch(`/api/quotes/${encodeURIComponent(quoteId)}/nfse/tomador`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            idclienteAthos?: number | null;
            documento?: string | null;
            nome?: string | null;
            endereco?: { logradouro: string; numero: string; bairro: string; cep: string; codigoMunicipio: string; uf: string } | null;
            motivo?: string | null;
          } | null,
        ) => {
          setEmitirPrefillMotivo(data?.motivo ?? null);
          if (!data?.idclienteAthos) {
            setEmitirPrefill("sem-cliente");
            return;
          }
          if (data.documento) setEmitirDocumentoTomador(data.documento);
          if (data.nome) setEmitirNomeTomador(data.nome);
          if (data.endereco) {
            const e = data.endereco;
            setEmitirEnderecoLogradouro(e.logradouro ?? "");
            setEmitirEnderecoNumero(e.numero ?? "");
            setEmitirEnderecoBairro(e.bairro ?? "");
            setEmitirEnderecoCep(e.cep ?? "");
            setEmitirEnderecoCodigoMunicipio(e.codigoMunicipio ?? "");
          }
          setEmitirPrefill("pronto");
        },
      )
      .catch(() => {
        setEmitirPrefillMotivo("falha-consulta");
        setEmitirPrefill("sem-cliente");
      });
  }

  const MOTIVO_TEXTO: Record<string, string> = {
    "sem-vinculo-athos":
      "Este orcamento nao tem vinculo com um cliente do Athos. Use a busca de cliente abaixo ou preencha os campos a mao.",
    "orcamento-nao-encontrado":
      "O orcamento nao foi localizado no Athos. Use a busca de cliente abaixo ou preencha os campos a mao.",
    "cliente-nao-vinculado":
      "O orcamento no Athos nao tem cliente vinculado. Use a busca de cliente abaixo ou preencha os campos a mao.",
    "cliente-sem-cadastro":
      "O cliente vinculado nao tem cadastro completo no Athos. Use a busca de cliente abaixo ou preencha os campos a mao.",
    "athos-indisponivel":
      "O Athos esta indisponivel no momento. Use a busca de cliente abaixo ou preencha os campos a mao.",
    "falha-consulta":
      "Falha ao consultar o tomador. Use a busca de cliente abaixo ou preencha os campos a mao.",
  };

  function handleSelecionarClienteAthos(cliente: TomadorAthosCliente) {
    setEmitirNomeTomador(cliente.nome ?? "");
    setEmitirDocumentoTomador((cliente.documento ?? "").replace(/\D/g, ""));
    if (cliente.endereco) {
      setEmitirEnderecoLogradouro(cliente.endereco.logradouro ?? "");
      setEmitirEnderecoNumero(cliente.endereco.numero ?? "");
      setEmitirEnderecoBairro(cliente.endereco.bairro ?? "");
      setEmitirEnderecoCep(cliente.endereco.cep ?? "");
      setEmitirEnderecoCodigoMunicipio(cliente.endereco.codigoMunicipio ?? "");
      setEmitirPrefillMotivo(null);
    } else {
      limparCamposEndereco();
      setEmitirPrefillMotivo("cliente-sem-cadastro");
    }
  }

  // D-09: a liberacao por senha so existe quando o backend diz que o pagamento nao esta integral
  // (exigeSenha na leitura do pagamento) ou quando a emissao foi recusada com PAGAMENTO_INTEGRAL_NAO_CONFIRMADO.
  const modoLiberacaoSenha = (pagamentoNfse?.exigeSenha ?? false) || emitirForcarSenha;
  const liberacaoSenhaCompleta = emitirSenhaLiberacao.length > 0 && emitirLiberadoPor.trim().length > 0;

  async function handleEmitirNfseAutomatica() {
    setEmitirState("enviando");
    setNfseState("idle");
    setNfseMsg("");
    setEmitirErroLiberacao("");
    try {
      const documento = emitirDocumentoTomador.replace(/\D/g, "");
      if (documento.length !== 11 && documento.length !== 14) {
        throw new Error("Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.");
      }
      const valor = Number(emitirValorServico.replace(",", "."));
      if (!Number.isFinite(valor) || valor <= 0) {
        throw new Error("Informe um valor de serviço válido.");
      }
      if (modoLiberacaoSenha && !liberacaoSenhaCompleta) {
        throw new Error("Informe a senha de liberação e quem está liberando.");
      }

      const descricaoServicoTrimada = emitirDescricaoServico.trim();
      const logradouroTrimado = emitirEnderecoLogradouro.trim();
      const numeroTrimado = emitirEnderecoNumero.trim();
      const bairroTrimado = emitirEnderecoBairro.trim();
      const cepDigitos = emitirEnderecoCep.replace(/\D/g, "");
      const codigoMunicipioDigitos = emitirEnderecoCodigoMunicipio.replace(/\D/g, "");

      const res = await fetch(`/api/quotes/${encodeURIComponent(quoteId)}/nfse/emitir`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          codigoServico: emitirCodigoServico,
          nomeTomador: emitirNomeTomador,
          valorServico: valor,
          incluirIbsCbs: emitirIncluirIbsCbs,
          ...(descricaoServicoTrimada ? { descricaoServico: descricaoServicoTrimada } : {}),
          ...(documento.length === 14 ? { cnpjTomador: documento } : { cpfTomador: documento }),
          ...(logradouroTrimado ? { enderecoLogradouro: logradouroTrimado } : {}),
          ...(numeroTrimado ? { enderecoNumero: numeroTrimado } : {}),
          ...(bairroTrimado ? { enderecoBairro: bairroTrimado } : {}),
          ...(cepDigitos ? { enderecoCep: cepDigitos } : {}),
          ...(codigoMunicipioDigitos ? { enderecoCodigoMunicipio: codigoMunicipioDigitos } : {}),
          // D-09: so no modo de liberacao por senha; o front nunca envia nem calcula "pago".
          ...(modoLiberacaoSenha
            ? { senhaLiberacao: emitirSenhaLiberacao, liberadoPor: emitirLiberadoPor.trim().slice(0, MAX_LIBERADO_POR) }
            : {}),
        }),
      });
      const data = await res.json().catch(() => ({})) as {
        numero?: string;
        link?: string;
        message?: string;
        error?: string;
        code?: string;
        valorMaximo?: number;
        envioChatwoot?: { enviado: boolean; motivo?: string };
      };
      if (!res.ok) {
        const mensagemBackend = data?.message || data?.error || "Falha ao emitir NFS-e.";
        switch (data?.code) {
          case "PAGAMENTO_INTEGRAL_NAO_CONFIRMADO":
            // Abre os campos de senha: a liberacao fica registrada no backend (D-09).
            setEmitirForcarSenha(true);
            setEmitirErroLiberacao(mensagemBackend);
            return;
          case "SENHA_LIBERACAO_INVALIDA":
          case "LIBERACAO_BLOQUEADA":
          case "LIBERACAO_NAO_CONFIGURADA":
          case "LIBERADO_POR_OBRIGATORIO":
            if (data.code === "SENHA_LIBERACAO_INVALIDA") setEmitirLiberadoPor("");
            setEmitirErroLiberacao(mensagemBackend);
            return;
          case "VALOR_ACIMA_DO_PAGO":
            throw new Error(
              typeof data.valorMaximo === "number" && Number.isFinite(data.valorMaximo)
                ? `O valor do serviço não pode ser maior que o valor pago (máximo ${formatarMoedaBrl(data.valorMaximo)}).`
                : mensagemBackend,
            );
          default:
            throw new Error(mensagemBackend);
        }
      }
      limparSenhaLiberacao();
      setEmitirForcarSenha(false);
      setNfseNumero(data.numero ?? null);
      setNfseLink(data.link ?? null);
      setNfseState("sucesso");
      const entregaMsg = data.envioChatwoot?.enviado
        ? " O DANFSe foi enviado ao cliente pelo Chatwoot."
        : ` A nota foi emitida, mas o envio ao cliente pelo Chatwoot não ocorreu${data.envioChatwoot?.motivo ? ` (${data.envioChatwoot.motivo})` : ""}.`;
      setNfseMsg(`NFS-e emitida automaticamente! Número: ${data.numero}.${entregaMsg}`);
      fecharFormularioEmissao();
    } catch (err) {
      setNfseState("erro");
      setNfseMsg(err instanceof Error ? err.message : "Erro ao emitir NFS-e automaticamente.");
    } finally {
      // T-54-20: a senha digitada nunca sobrevive a uma tentativa, seja qual for o resultado.
      setEmitirSenhaLiberacao("");
      setEmitirState("idle");
    }
  }

  async function handleEnviar() {
    setSendingState("sending");
    setSendMessage("");
    try {
      const res = await fetch(`/api/quotes/${encodeURIComponent(quoteId)}/enviar`, { method: "POST" });
      const data = await res.json().catch(() => ({})) as { message?: string; error?: string };
      if (!res.ok) throw new Error(data?.message || data?.error || "Falha ao enviar.");
      setSendingState("success");
      setSendMessage("Mensagem enviada ao cliente com sucesso.");
      const updated = await fetch(`/api/quotes/${encodeURIComponent(quoteId)}`, { cache: "no-store" });
      if (updated.ok) setQuote(await updated.json() as QuoteDetail);
    } catch (err) {
      setSendingState("error");
      setSendMessage(err instanceof Error ? err.message : "Erro ao enviar.");
    } finally {
      window.setTimeout(() => setSendingState("idle"), 3000);
    }
  }

  const isDevEnv =
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1" ||
      window.location.hostname === "0.0.0.0");

  const canEnviar =
    isDevEnv || Boolean(quote?.availableNextStatuses?.some((s) => s.value === "ENVIADO"));

  const body = quote?.body;
  const itens = body?.itens ?? [];
  const carimbos = body?.carimbos?.itens ?? [];
  const documentoPdf = Array.isArray(body?.documentoPdf) && body?.documentoPdf.length > 0 ? body.documentoPdf[0] : null;
  const pdfViewerUrl = externalPdfUrl ?? documentoPdf?.publicUrl ?? null;
  const quoteNumber = body?.idorcamento ?? body?.idorcamento_interno;

  return (
    <>
      <RecursosBootstrap />

      <ChatwootGateEstado
        validationState={validationState}
        validationMessage={validationMessage}
        mensagemPadrao="Abra esta página pelo Chatwoot."
        mostrarLinkStatus={false}
      />

      {validationState === "valid" && (
        <AdminShell activeHref="/orcamento" title={`Orçamento Nº ${quoteNumber ?? "-"}`}>
          <EmpresaResumo />

          {/* Integration status badges */}
          {(quote?.latestPdfUrl || quote?.nfseNumero || quote?.paymentConfirmedAt || quote?.saleExternalId || quote?.orderNumber || quote?.approved) && (
            <div className="d-flex flex-wrap gap-2 mb-3">
              {quote?.latestPdfUrl && (
                <span className="pa-pill pa-pill-secondary">
                  <i className="bi bi-file-pdf me-1" />PDF Gerado
                </span>
              )}
              {quote?.nfseNumero && (
                <a
                  href={quote.nfseLink ?? "#"}
                  target="_blank"
                  rel="noreferrer"
                  className="pa-pill pa-pill-success text-decoration-none"
                >
                  <i className="bi bi-file-check me-1" />NFS-e #{quote.nfseNumero}
                </a>
              )}
              {(quote?.orderNumber || quote?.saleExternalId) && (
                <span className="pa-pill pa-pill-success">
                  <i className="bi bi-cash-coin me-1" />
                  Pago no Caixa - Pedido #{quote.orderNumber ?? String(quote.saleExternalId)}
                </span>
              )}
              {!quote?.orderNumber && !quote?.saleExternalId && quote?.paymentConfirmedAt && (
                <span className="pa-pill pa-pill-success">
                  <i className="bi bi-check-circle me-1" />PIX Confirmado
                </span>
              )}
              {quote?.approved && (
                <span className="pa-pill pa-pill-info">
                  <i className="bi bi-person-check me-1" />Aprovado pelo Cliente
                </span>
              )}
            </div>
          )}

          <div>
            {loading ? <div className="pa-empty mb-3">Carregando orçamento...</div> : null}
            {error ? <div className="pa-empty pa-empty-erro mb-3" role="alert">{error}</div> : null}

            {!loading && !error && body && (
              <>
                <div className="pa-card">
                  <div className="pa-card-header">
                    <h2 className="h6 fw-semibold mb-0">Dados do orçamento</h2>
                  </div>
                  <div className="pa-card-body">
                    <div className="row g-3 mb-3">
                      <div className="col-md-4">
                        <strong>Status:</strong>{" "}
                        <span className={`pa-pill ${STATUS_PILL[(quote?.statusKey ?? "").toLowerCase()] ?? "pa-pill-secondary"} me-2`}>{body.status ?? "-"}</span>
                        {quote?.availableNextStatuses && quote.availableNextStatuses.length > 0 && (
                          <div className="d-inline-block mt-1">
                            <select
                              className="form-select form-select-sm"
                              style={{ maxWidth: 180 }}
                              value=""
                              disabled={statusSavingState === "saving"}
                              onChange={(e) => {
                                const v = e.target.value;
                                e.target.value = "";
                                if (v) void handleStatusChange(v);
                              }}
                            >
                              <option value="">{statusSavingState === "saving" ? "Salvando..." : "Alterar status"}</option>
                              {quote.availableNextStatuses.map((s) => (
                                <option key={s.value} value={s.value}>{s.label}</option>
                              ))}
                            </select>
                            {statusError && <div className="text-danger small mt-1">{statusError}</div>}
                          </div>
                        )}
                      </div>
                      <div className="col-md-4 text-break"><strong>Vendedor:</strong> {body.vendedorNome ?? "-"}</div>
                      <div className="col-md-4"><strong>Data:</strong> {body.dataorcamento ? new Date(body.dataorcamento).toLocaleDateString("pt-BR") : "-"}</div>
                    </div>

                    <div className="row g-3">
                      <div className="col-md-4 text-break"><strong>Cliente:</strong> {body.cliente?.nome ?? "-"}</div>
                      <div className="col-md-4 text-break"><strong>Telefone:</strong> {body.cliente?.telefone ?? "-"}</div>
                      <div className="col-md-4 text-break"><strong>E-mail:</strong> {body.cliente?.email ?? "-"}</div>
                      <div className="col-md-4"><strong>Validade:</strong> {body.validade ?? "-"}</div>
                      <div className="col-md-4"><strong>Prazo entrega:</strong> {body.prazoEntrega ?? "-"}</div>
                      <div className="col-md-4"><strong>Pagamento:</strong> {body.condicaoPagamento ?? "-"}</div>
                    </div>
                  </div>
                </div>

                <div className="pa-card">
                  <div className="pa-card-header">
                    <h2 className="h6 fw-semibold mb-0">Itens</h2>
                  </div>
                  <div className="pa-card-body pa-card-body-flush">
                    <div className="pa-table-scroll">
                      <table className="pa-table align-middle">
                        <thead>
                          <tr>
                            <th scope="col">#</th>
                            <th scope="col">Descrição</th>
                            <th scope="col">Qtd</th>
                            <th scope="col">Valor</th>
                            <th scope="col">Desconto</th>
                            <th scope="col">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {itens.map((item, idx) => (
                            <tr key={`${item.sequenciaitem ?? idx}-${idx}`}>
                              <td>{item.sequenciaitem ?? idx + 1}</td>
                              <td className="text-break">{item.produto?.descricaocurta || item.produto?.descricaoproduto || "-"}</td>
                              <td>{Number(item.quantidadeitem ?? 0)}</td>
                              <td>{Number(item.valoritem ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</td>
                              <td>{Number(item.valordesconto ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</td>
                              <td>{Number(item.orcamentovalorfinalitem ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                  <div className="pa-card-body border-top">
                    <div className="row g-3">
                      <div className="col-md-4"><strong>Total:</strong> {Number(body.totais?.valor ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</div>
                      <div className="col-md-4"><strong>Desconto:</strong> {Number(body.totais?.desconto ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</div>
                      <div className="col-md-4"><strong>Acréscimo:</strong> {Number(body.totais?.valoracrescimo ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</div>
                    </div>
                    {body.observacoes ? <div className="mt-3 text-break"><strong>Observações:</strong> {body.observacoes}</div> : null}
                  </div>
                </div>

                {carimbos.length > 0 && (
                  <div className="pa-card">
                    <div className="pa-card-header">
                      <h2 className="h6 fw-semibold mb-0">Carimbos</h2>
                    </div>
                    <div className="pa-card-body">
                      <ul className="list-group">
                        {carimbos.map((carimbo, idx) => (
                          <li key={`${carimbo.numero ?? idx}-${idx}`} className="list-group-item text-break">
                            <strong>{carimbo.numero ?? idx + 1}.</strong> {carimbo.carimbo ?? "-"}
                            {carimbo.dimensoes ? ` - ${carimbo.dimensoes}` : ""}
                            {carimbo.descricao ? ` - ${carimbo.descricao}` : ""}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                {sendMessage ? (
                  <div className={`pa-empty ${sendingState === "success" ? "pa-empty-sucesso" : "pa-empty-erro"} mb-3`} role="status">
                    {sendMessage}
                  </div>
                ) : null}

                {nfseMsg ? (
                  <div className={`pa-empty ${nfseState === "sucesso" ? "pa-empty-sucesso" : "pa-empty-erro"} mb-3`} role="status">
                    <i className={`bi ${nfseState === "sucesso" ? "bi-check-circle" : "bi-exclamation-triangle"}`} />
                    <span className="flex-grow-1 text-break">{nfseMsg}</span>
                  </div>
                ) : null}

                <div className="pa-card">
                  <div className="pa-card-body">
                    <div className="d-flex gap-2 flex-wrap align-items-center">
                      {quote?.statusKey && quote.statusKey !== "CANCELADO" && !nfseNumero ? (
                        <>
                          <input
                            id="nfse-xml-input"
                            type="file"
                            accept=".xml,application/xml,text/xml"
                            style={{ display: "none" }}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = "";
                              if (file) void handleAnexarNfseFile(file);
                            }}
                          />
                          <label
                            htmlFor="nfse-xml-input"
                            className={`btn btn-outline-secondary mb-0${nfseState === "enviando" ? " disabled" : ""}`}
                          >
                            {nfseState === "enviando" ? (
                              <>
                                <span className="spinner-border spinner-border-sm me-2" role="status" />
                                Enviando XML...
                              </>
                            ) : (
                              <>
                                <i className="bi bi-file-earmark-arrow-up me-2" />
                                Anexar NFS-e (XML)
                              </>
                            )}
                          </label>
                          <button
                            type="button"
                            className="btn btn-outline-secondary mb-0"
                            onClick={() => (emitirFormOpen ? fecharFormularioEmissao() : abrirFormularioEmissao())}
                          >
                            <i className="bi bi-lightning-charge me-2" />
                            Emitir NFS-e automaticamente
                          </button>
                          {pagamentoNfse ? (
                            <span
                              className={`pa-pill ${SITUACAO_PAGAMENTO_ROTULO[pagamentoNfse.situacao]?.classe ?? "pa-pill-secondary"}`}
                              title="Pagamento identificado do orçamento"
                            >
                              {pagamentoNfse.situacao === "SEM_PAGAMENTO"
                                ? "Sem pagamento identificado"
                                : `${formatarMoedaBrl(pagamentoNfse.valorPago)} pago via ${rotuloOrigemPagamento(pagamentoNfse.origem)}${pagamentoNfse.situacao === "PARCIAL" ? " (parcial)" : ""}`}
                            </span>
                          ) : pagamentoNfseEstado === "erro" ? (
                            <span className="pa-pill pa-pill-secondary" title="Não foi possível consultar o pagamento">
                              Pagamento não consultado
                            </span>
                          ) : null}
                        </>
                      ) : nfseNumero ? (
                        <>
                          <span className="btn btn-outline-success disabled">
                            <i className="bi bi-check-circle me-2" />
                            NFS-e #{nfseNumero}
                          </span>
                          {nfseLink ? (
                            <a className="btn btn-outline-primary" href={nfseLink} target="_blank" rel="noreferrer">
                              <i className="bi bi-box-arrow-up-right me-2" />
                              Abrir XML
                            </a>
                          ) : null}
                          <a className="btn btn-outline-primary" href={`/api/quotes/${encodeURIComponent(quoteId)}/nfse/pdf`}>
                            <i className="bi bi-file-earmark-pdf me-2" />
                            Baixar PDF (DANFSe)
                          </a>
                          <button type="button" className="btn btn-outline-danger" onClick={() => void handleRemoverNfse()}>
                            <i className="bi bi-x-circle me-2" />
                            Remover anexo
                          </button>
                        </>
                      ) : null}
                      {canEnviar ? (
                        <button
                          type="button"
                          className="pa-btn-accent"
                          onClick={() => void handleEnviar()}
                          disabled={sendingState === "sending"}
                        >
                          {sendingState === "sending" ? (
                            <>
                              <span className="spinner-border spinner-border-sm me-2" role="status" />
                              Enviando...
                            </>
                          ) : (
                            <>
                              <i className="bi bi-send me-2" />
                              Enviar ao Cliente
                            </>
                          )}
                        </button>
                      ) : null}
                      {pdfViewerUrl ? (
                        <button type="button" className="btn btn-outline-primary" onClick={() => setPdfModalOpen(true)}>
                          Visualizar PDF
                        </button>
                      ) : null}
                      {documentoPdf?.publicUrl ? (
                        <a className="btn btn-outline-dark" href={documentoPdf.publicUrl} target="_blank" rel="noreferrer">Abrir PDF</a>
                      ) : null}
                      <a className="btn btn-outline-secondary" href="/orcamento">Voltar para lista</a>
                    </div>
                  </div>
                </div>

                {emitirFormOpen ? (
                  <div className="pa-card mt-3">
                    <div className="pa-card-header">
                      <h2 className="h6 fw-semibold mb-0">Emitir NFS-e automaticamente</h2>
                    </div>
                    <div className="pa-card-body">

                      {pagamentoNfse ? (
                        <PagamentoIdentificado pagamento={pagamentoNfse} />
                      ) : pagamentoNfseEstado === "carregando" ? (
                        <div className="small text-muted mb-3">
                          <span className="spinner-border spinner-border-sm me-2" role="status" />
                          Consultando pagamento...
                        </div>
                      ) : pagamentoNfseEstado === "erro" ? (
                        <div className="alert alert-secondary py-2 small">
                          Não foi possível consultar o pagamento deste orçamento. O valor do serviço foi preenchido com o
                          total do orçamento; o sistema confere o pagamento ao emitir.
                        </div>
                      ) : null}

                      {emitirPrefillMotivo ? (
                        <div className="alert alert-info py-2 small">
                          {MOTIVO_TEXTO[emitirPrefillMotivo] ?? MOTIVO_TEXTO["falha-consulta"]}
                        </div>
                      ) : null}

                      <div className="mb-3">
                        <label className="form-label small">Buscar cliente no Athos</label>
                        <TomadorAthosSearch onSelecionar={handleSelecionarClienteAthos} disabled={emitirState === "enviando"} />
                      </div>

                      <div className="row g-2">
                        <div className="col-md-6">
                          <label className="form-label small">Serviço</label>
                          <select
                            className="form-select"
                            value={emitirCodigoServico}
                            onChange={(e) => setEmitirCodigoServico(e.target.value)}
                          >
                            <option value="130501">13.05 — Composição gráfica / impressão</option>
                            <option value="140801">14.08 — Encadernação e acabamento</option>
                            <option value="240101">24.01 — Confecção de carimbos e sinalização</option>
                          </select>
                        </div>
                        <div className="col-md-6">
                          <label className="form-label small">Valor do serviço (R$)</label>
                          <input
                            type="text"
                            className="form-control"
                            value={emitirValorServico}
                            onChange={(e) => setEmitirValorServico(e.target.value)}
                            placeholder="0,00"
                          />
                        </div>
                        <div className="col-md-6">
                          <label className="form-label small">
                            CPF ou CNPJ do tomador
                            {emitirPrefill === "carregando" ? (
                              <span className="spinner-border spinner-border-sm ms-2" role="status" />
                            ) : null}
                          </label>
                          <input
                            type="text"
                            className="form-control"
                            value={emitirDocumentoTomador}
                            onChange={(e) => setEmitirDocumentoTomador(e.target.value)}
                            placeholder="Somente números"
                          />
                        </div>
                        <div className="col-md-6">
                          <label className="form-label small">Nome do tomador</label>
                          <input
                            type="text"
                            className="form-control"
                            value={emitirNomeTomador}
                            onChange={(e) => setEmitirNomeTomador(e.target.value)}
                          />
                        </div>
                        <div className="col-12">
                          <label className="form-label small">Descrição do Serviço</label>
                          <textarea
                            className="form-control"
                            rows={2}
                            maxLength={2000}
                            value={emitirDescricaoServico}
                            onChange={(e) => setEmitirDescricaoServico(e.target.value)}
                          />
                        </div>
                        <div className="col-12">
                          <div className="form-check">
                            <input
                              type="checkbox"
                              className="form-check-input"
                              id="emitir-incluir-ibs-cbs"
                              checked={emitirIncluirIbsCbs}
                              onChange={(e) => setEmitirIncluirIbsCbs(e.target.checked)}
                            />
                            <label className="form-check-label small" htmlFor="emitir-incluir-ibs-cbs">
                              Incluir Grupo IBS/CBS
                            </label>
                          </div>
                          <div className="form-text">
                            O Sistema Nacional calcula os valores a partir da classificação tributária declarada;
                            este campo apenas liga ou desliga o grupo IBS/CBS na nota.
                          </div>
                        </div>
                        <div className="col-12">
                          <label className="form-label small mb-1">Endereço do Tomador</label>
                          <div className="row g-2">
                            <div className="col-md-6">
                              <input
                                type="text"
                                className="form-control"
                                placeholder="Logradouro"
                                aria-label="Logradouro"
                                value={emitirEnderecoLogradouro}
                                onChange={(e) => setEmitirEnderecoLogradouro(e.target.value)}
                              />
                            </div>
                            <div className="col-md-2">
                              <input
                                type="text"
                                className="form-control"
                                placeholder="Número"
                                aria-label="Número"
                                value={emitirEnderecoNumero}
                                onChange={(e) => setEmitirEnderecoNumero(e.target.value)}
                              />
                            </div>
                            <div className="col-md-2">
                              <input
                                type="text"
                                className="form-control"
                                placeholder="Bairro"
                                aria-label="Bairro"
                                value={emitirEnderecoBairro}
                                onChange={(e) => setEmitirEnderecoBairro(e.target.value)}
                              />
                            </div>
                            <div className="col-md-2">
                              <input
                                type="text"
                                className="form-control"
                                placeholder="CEP"
                                aria-label="CEP"
                                value={emitirEnderecoCep}
                                onChange={(e) => setEmitirEnderecoCep(e.target.value)}
                              />
                            </div>
                            <div className="col-md-3">
                              <input
                                type="text"
                                className="form-control"
                                placeholder="Código do município (IBGE, 7 dígitos)"
                                aria-label="Código do município"
                                title="Código IBGE do município (7 dígitos)"
                                value={emitirEnderecoCodigoMunicipio}
                                onChange={(e) => setEmitirEnderecoCodigoMunicipio(e.target.value)}
                              />
                            </div>
                          </div>
                          <div className="form-text">
                            Deixando os campos vazios, vale o endereço do cadastro do cliente no Athos. O código do
                            município é o código IBGE de 7 dígitos.
                          </div>
                        </div>
                      </div>
                      {modoLiberacaoSenha ? (
                        <div className="border border-warning rounded p-3 mt-3">
                          <div className="alert alert-warning py-2 small">
                            <i className="bi bi-shield-lock me-2" />
                            Pagamento integral não confirmado. Para emitir mesmo assim, informe a senha de liberação. A
                            liberação fica registrada (quem, quando e de onde).
                          </div>
                          {emitirErroLiberacao ? (
                            <div className="alert alert-danger py-2 small" role="alert">
                              {emitirErroLiberacao}
                            </div>
                          ) : null}
                          <div className="row g-2">
                            <div className="col-md-6">
                              <label className="form-label small" htmlFor="emitir-liberacao-senha">
                                Senha de liberação
                              </label>
                              <input
                                id="emitir-liberacao-senha"
                                type="password"
                                className="form-control"
                                autoComplete="new-password"
                                autoCorrect="off"
                                autoCapitalize="off"
                                spellCheck={false}
                                value={emitirSenhaLiberacao}
                                onChange={(e) => setEmitirSenhaLiberacao(e.target.value)}
                                disabled={emitirState === "enviando"}
                              />
                            </div>
                            <div className="col-md-6">
                              <label className="form-label small" htmlFor="emitir-liberacao-quem">
                                Quem está liberando
                              </label>
                              <input
                                id="emitir-liberacao-quem"
                                type="text"
                                className="form-control"
                                autoComplete="off"
                                maxLength={MAX_LIBERADO_POR}
                                placeholder="Nome de quem autoriza"
                                value={emitirLiberadoPor}
                                onChange={(e) => setEmitirLiberadoPor(e.target.value)}
                                disabled={emitirState === "enviando"}
                              />
                            </div>
                          </div>
                        </div>
                      ) : null}
                      <div className="d-flex gap-2 mt-3">
                        <button
                          type="button"
                          className="pa-btn-accent"
                          disabled={emitirState === "enviando" || (modoLiberacaoSenha && !liberacaoSenhaCompleta)}
                          onClick={() => void handleEmitirNfseAutomatica()}
                        >
                          {emitirState === "enviando" ? (
                            <>
                              <span className="spinner-border spinner-border-sm me-2" role="status" />
                              Emitindo...
                            </>
                          ) : (
                            <>
                              <i className="bi bi-lightning-charge me-2" />
                              Emitir
                            </>
                          )}
                        </button>
                        <button type="button" className="btn btn-outline-secondary" onClick={() => fecharFormularioEmissao()}>
                          Cancelar
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}

                {!pdfViewerUrl ? (
                  <div className="alert alert-warning mt-3 mb-0">
                    Nenhum PDF disponível para visualização. Gere um PDF primeiro ou envie `pdfUrl` na URL para usar um PDF externo (NFS-e).
                  </div>
                ) : null}
              </>
            )}
          </div>
        </AdminShell>
      )}

      {pdfModalOpen && pdfViewerUrl ? (
        <div className="pa-modal-backdrop" role="dialog" aria-modal="true" aria-label="Visualizador de PDF">
          <div className="pa-modal">
            <div className="pa-modal-header">
              <h5 className="mb-0">Visualização de PDF</h5>
              <button type="button" className="btn-close" aria-label="Fechar" onClick={() => setPdfModalOpen(false)} />
            </div>
            <div className="pa-modal-actions px-3 py-2 border-bottom">
              <a className="btn btn-sm btn-outline-dark" href={pdfViewerUrl} target="_blank" rel="noreferrer">Nova Aba</a>
              <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setPdfModalOpen(false)}>Fechar</button>
            </div>
            <div className="pa-modal-body pa-modal-body-iframe">
              <iframe
                id="iframe_show_document_modal"
                title="Visualização de PDF"
                allowFullScreen
                src={pdfViewerUrl}
              />
            </div>
          </div>
        </div>
      ) : null}

      <style>{`
        body { background: #f9f7ed; }
        .orcamento-header { border-radius: 8px 8px 0 0; display: grid; grid-template-columns: 1fr auto; align-items: start; gap: 1rem; }
        .orcamento-section { border-radius: 0 0 8px 8px; box-shadow: 0 2px 8px #0001; }
        .itens-table thead th { background: #f9e7f5; }
        .pdf-modal-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(0, 0, 0, 0.55);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1050;
          padding: 1rem;
        }
        .pdf-modal-card {
          width: min(1200px, 100%);
          height: min(860px, calc(100vh - 2rem));
          background: #fff;
          border-radius: 10px;
          box-shadow: 0 20px 45px rgba(0,0,0,0.22);
          display: grid;
          grid-template-rows: auto auto 1fr;
          overflow: hidden;
        }
        .pdf-modal-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 0.85rem 1rem;
          border-bottom: 1px solid #ececec;
          background: #f8fafb;
        }
        .pdf-modal-actions {
          display: flex;
          gap: 0.5rem;
          padding: 0.7rem 1rem;
          border-bottom: 1px solid #f0f0f0;
          background: #fff;
        }
        .pdf-modal-body {
          min-height: 0;
          height: 100%;
          background: #2d3339;
        }
        .orcamento-header .small { font-size: 0.85rem; opacity: 0.9; }
        .header-right { text-align: right; display:flex; flex-direction:column; justify-content:flex-start; align-items:flex-end; }
        .header-left { display:flex; align-items:flex-start; gap:1rem; }
        .logo-img { max-width:140px; max-height:100px; }
        @media (max-width: 768px) {
          .orcamento-header { display:block; text-align: center; }
          .header-left { display:flex; align-items:center; justify-content:center; gap:1rem; }
          .header-right { text-align:center; align-items:center; margin-top:0.75rem; }
          .logo-img { margin: 0 auto; }
          .pdf-modal-card { height: calc(100vh - 1.25rem); }
        }
      `}</style>
    </>
  );
}
