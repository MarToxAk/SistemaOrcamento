"use client";

import { useEffect, useId, useState } from "react";
import { chamarApi } from "../_shared/api";
import { formatarDocumentoTexto, mensagemDoErro } from "../_shared/regras";
import type { ErroApi, FornecedorCotacao, OrigemFornecedor } from "../_shared/tipos";

/** Origem com que o fornecedor entra na cotacao: as tres fontes da busca mais o cadastro digitado na hora. */
export type OrigemFormulario = OrigemFornecedor | "manual";

/** Dados conhecidos do fornecedor ANTES de o operador completar o cadastro (resultado de busca ou sugestao). */
export interface PreenchimentoFornecedor {
  origem: OrigemFormulario;
  registroId?: string | null;
  idfornecedorAthos?: number | null;
  documento: string | null;
  nome: string;
  whatsapp: string | null;
  email: string | null;
}

export type ModoFornecedorForm =
  | { tipo: "adicionar"; dados: PreenchimentoFornecedor }
  | { tipo: "editar"; fornecedor: FornecedorCotacao };

/** Ponto de partida do botao "Fornecedor novo". */
export const PREENCHIMENTO_MANUAL: PreenchimentoFornecedor = {
  origem: "manual",
  documento: null,
  nome: "",
  whatsapp: null,
  email: null,
};

interface Props {
  cotacaoId: string;
  modo: ModoFornecedorForm;
  /** Chamado depois que o servidor aceitou; o painel recarrega a cotacao e fecha o formulario. */
  onSalvo: () => Promise<void>;
  onFechar: () => void;
}

interface Erros {
  nome?: string;
  whatsapp?: string;
  email?: string;
  observacao?: string;
  geral?: string;
}

/** Leva a mensagem do servidor para junto do campo certo (T-61-94); o resto vai para a linha geral. */
function distribuirErro(dados: unknown, padrao: string): Erros {
  const codigo = (dados as ErroApi | null)?.codigo;
  const mensagem = mensagemDoErro(dados, padrao);
  if (codigo === "WHATSAPP_INVALIDO") return { whatsapp: mensagem };
  if (codigo === "EMAIL_INVALIDO") return { email: mensagem };
  return { geral: mensagem };
}

const TITULO_ORIGEM: Record<OrigemFormulario, string> = {
  registro: "Fornecedor do cadastro",
  athos: "Fornecedor do Athos",
  sefaz: "Emitente de NF-e",
  manual: "Fornecedor novo",
};

/**
 * Formulario para adicionar ou editar um fornecedor da cotacao (D-11). Completa WhatsApp, e-mail e observacao no
 * cadastro deste sistema; nada daqui chega ao Athos. O servidor valida e normaliza os contatos e a mensagem dele
 * aparece ao lado do campo. Todo texto vindo da API e renderizado como texto React.
 */
export default function FornecedorForm({ cotacaoId, modo, onSalvo, onFechar }: Props) {
  const baseId = useId();
  const editando = modo.tipo === "editar";

  const inicial = editando
    ? {
        nome: modo.fornecedor.nome,
        documento: modo.fornecedor.documento ?? "",
        whatsapp: modo.fornecedor.whatsapp ?? "",
        email: modo.fornecedor.email ?? "",
        observacao: modo.fornecedor.observacao ?? "",
      }
    : {
        nome: modo.dados.nome,
        documento: modo.dados.documento ?? "",
        whatsapp: modo.dados.whatsapp ?? "",
        email: modo.dados.email ?? "",
        observacao: "",
      };

  const [nome, setNome] = useState(inicial.nome);
  const [documento, setDocumento] = useState(inicial.documento);
  const [whatsapp, setWhatsapp] = useState(inicial.whatsapp);
  const [email, setEmail] = useState(inicial.email);
  const [observacao, setObservacao] = useState(inicial.observacao);
  const [erros, setErros] = useState<Erros>({});
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key === "Escape" && !enviando) onFechar();
    }
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [enviando, onFechar]);

  const manual = !editando && modo.dados.origem === "manual";
  // Nome fixo quando vem do cadastro, do Athos ou da NF-e; editavel no cadastro novo, no sem nome e no fornecedor
  // sem vinculo com o Athos (a cotacao guarda so uma copia do nome).
  const nomeEditavel = editando ? modo.fornecedor.idfornecedorAthos === null : manual || inicial.nome.trim() === "";
  const documentoEditavel = manual;
  const origemTitulo = editando ? `Editar fornecedor ${modo.fornecedor.codigo}` : TITULO_ORIGEM[modo.dados.origem];

  async function salvar() {
    if (enviando) return;
    const nomeLimpo = nome.trim();
    if (nomeEditavel && nomeLimpo === "") {
      setErros({ nome: "Informe o nome do fornecedor." });
      return;
    }
    const w = whatsapp.trim();
    const e = email.trim();
    const o = observacao.trim();

    setEnviando(true);
    setErros({});
    try {
      let r;
      if (modo.tipo === "editar") {
        const corpo: Record<string, string> = {
          whatsapp: w,
          email: e,
          observacao: o,
        };
        if (nomeEditavel && nomeLimpo !== modo.fornecedor.nome) corpo.nome = nomeLimpo;
        r = await chamarApi(`/${cotacaoId}/fornecedores/${modo.fornecedor.id}`, { method: "PATCH", json: corpo });
      } else {
        const d = modo.dados;
        const corpo: Record<string, unknown> = { origem: d.origem };
        if (d.origem === "athos") corpo.idfornecedorAthos = d.idfornecedorAthos;
        if (d.origem === "registro") corpo.registroId = d.registroId;
        if (d.origem === "sefaz") {
          corpo.documento = d.documento;
          corpo.nome = nomeLimpo;
        }
        if (d.origem === "manual") {
          corpo.nome = nomeLimpo;
          const doc = documento.trim();
          if (doc !== "") corpo.documento = doc;
        }
        // So o que o operador mudou: o que ficou igual segue o cadastro (um campo vazio apagaria o contato).
        if (w !== inicial.whatsapp.trim()) corpo.whatsapp = w;
        if (e !== inicial.email.trim()) corpo.email = e;
        if (o !== "") corpo.observacao = o;
        r = await chamarApi(`/${cotacaoId}/fornecedores`, { method: "POST", json: corpo });
      }
      if (!r.ok) {
        setErros(distribuirErro(r.dados, "Não foi possível salvar o fornecedor."));
        return;
      }
      await onSalvo();
    } catch {
      setErros({ geral: "Não foi possível salvar o fornecedor." });
    } finally {
      setEnviando(false);
    }
  }

  const tituloId = `${baseId}-titulo`;
  return (
    <div className="pa-modal-backdrop">
      <div
        className="pa-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        style={{ width: "min(560px, calc(100vw - 24px))" }}
      >
        <div className="pa-modal-header">
          <h2 className="h6 mb-0" id={tituloId}>
            {origemTitulo}
          </h2>
        </div>
        <div className="pa-modal-body">
          <div className="mb-2">
            <label className="form-label small text-muted mb-1" htmlFor={`${baseId}-nome`}>
              Nome
            </label>
            <input
              id={`${baseId}-nome`}
              type="text"
              className="form-control form-control-sm"
              maxLength={200}
              value={nome}
              readOnly={!nomeEditavel}
              disabled={enviando}
              aria-invalid={erros.nome ? true : undefined}
              onChange={(ev) => setNome(ev.target.value)}
            />
            {erros.nome ? (
              <div className="small mt-1" role="alert" style={{ color: "var(--pa-danger-text)" }}>
                {erros.nome}
              </div>
            ) : null}
          </div>

          <div className="mb-2">
            <label className="form-label small text-muted mb-1" htmlFor={`${baseId}-doc`}>
              {documentoEditavel ? "CPF ou CNPJ (opcional)" : "Documento"}
            </label>
            <input
              id={`${baseId}-doc`}
              type="text"
              className="form-control form-control-sm"
              maxLength={30}
              value={documentoEditavel ? documento : formatarDocumentoTexto(documento) || "Sem documento"}
              readOnly={!documentoEditavel}
              disabled={enviando}
              onChange={(ev) => setDocumento(ev.target.value)}
            />
          </div>

          <div className="row g-2 mb-2">
            <div className="col-12 col-md-6">
              <label className="form-label small text-muted mb-1" htmlFor={`${baseId}-whatsapp`}>
                WhatsApp
              </label>
              <input
                id={`${baseId}-whatsapp`}
                type="text"
                inputMode="tel"
                className="form-control form-control-sm"
                maxLength={40}
                placeholder="12 99999-0000"
                value={whatsapp}
                disabled={enviando}
                aria-invalid={erros.whatsapp ? true : undefined}
                aria-describedby={`${baseId}-whatsapp-dica`}
                onChange={(ev) => setWhatsapp(ev.target.value)}
              />
              <div className="form-text" id={`${baseId}-whatsapp-dica`}>
                com DDD, ex.: 12 99999-0000
              </div>
              {erros.whatsapp ? (
                <div className="small mt-1" role="alert" style={{ color: "var(--pa-danger-text)" }}>
                  {erros.whatsapp}
                </div>
              ) : null}
            </div>
            <div className="col-12 col-md-6">
              <label className="form-label small text-muted mb-1" htmlFor={`${baseId}-email`}>
                E-mail
              </label>
              <input
                id={`${baseId}-email`}
                type="text"
                inputMode="email"
                className="form-control form-control-sm"
                maxLength={250}
                placeholder="vendas@fornecedor.com.br"
                value={email}
                disabled={enviando}
                aria-invalid={erros.email ? true : undefined}
                onChange={(ev) => setEmail(ev.target.value)}
              />
              {erros.email ? (
                <div className="small mt-1" role="alert" style={{ color: "var(--pa-danger-text)" }}>
                  {erros.email}
                </div>
              ) : null}
            </div>
          </div>

          <div className="mb-2">
            <label className="form-label small text-muted mb-1" htmlFor={`${baseId}-obs`}>
              Observações
            </label>
            <textarea
              id={`${baseId}-obs`}
              className="form-control form-control-sm"
              rows={3}
              maxLength={500}
              value={observacao}
              disabled={enviando}
              onChange={(ev) => setObservacao(ev.target.value)}
            />
            <div className="form-text">Até 500 caracteres.</div>
          </div>

          <div className="small text-muted">
            Estes dados são salvos no cadastro de fornecedores deste sistema e nunca alteram o Athos.
          </div>

          {erros.geral ? (
            <div className="small mt-2" role="alert" style={{ color: "var(--pa-danger-text)" }}>
              {erros.geral}
            </div>
          ) : null}
        </div>
        <div className="pa-modal-footer">
          <button type="button" className="btn btn-sm btn-outline-secondary" disabled={enviando} onClick={onFechar}>
            Cancelar
          </button>
          <button type="button" className="btn btn-sm btn-primary" disabled={enviando} onClick={() => void salvar()}>
            {enviando ? "Salvando..." : editando ? "Salvar" : "Adicionar à cotação"}
          </button>
        </div>
      </div>
    </div>
  );
}
