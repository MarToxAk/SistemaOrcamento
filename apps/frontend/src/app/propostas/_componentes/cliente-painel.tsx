"use client";

import { useState, type ReactNode } from "react";
import type { PropostaDetalhe } from "../_shared/tipos";
import TomadorAthosSearch, { type TomadorAthosCliente } from "../../orcamento/[id]/tomador-athos-search";
import { IndicadorGravacao, useGravacao, type SalvarCabecalho } from "./campos-cabecalho";
import ClienteDigitado from "./cliente-digitado";
import SugestaoClienteChatwoot from "./sugestao-cliente-chatwoot";

interface ClientePainelProps {
  proposta: PropostaDetalhe;
  /** Verdadeiro fora de RASCUNHO (a pagina decide por `!podeEditar(status)`, D-08). */
  desabilitado: boolean;
  onSalvar: SalvarCabecalho;
}

/** CPF (11 digitos) ou CNPJ (14) formatado; outro tamanho volta como veio. */
function formatarDocumento(documento: string | null | undefined): string | null {
  if (!documento) return null;
  const digitos = documento.replace(/\D/g, "");
  if (digitos.length === 11) return digitos.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (digitos.length === 14) return digitos.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return documento;
}

function formatarCep(cep: string | null | undefined): string | null {
  if (!cep) return null;
  const digitos = cep.replace(/\D/g, "");
  return digitos.length === 8 ? digitos.replace(/(\d{5})(\d{3})/, "$1-$2") : cep;
}

/** Campo ausente aparece como "não informado" em estilo discreto, nunca com valor inventado (D-25). */
function Valor({ texto }: { texto: string | null | undefined }): ReactNode {
  const limpo = typeof texto === "string" ? texto.trim() : "";
  if (limpo === "") return <span className="text-muted fst-italic">não informado</span>;
  return <span className="text-break">{limpo}</span>;
}

function Linha({ rotulo, texto, coluna = "col-md-4" }: { rotulo: string; texto: string | null | undefined; coluna?: string }) {
  return (
    <div className={coluna}>
      <div className="small text-muted">{rotulo}</div>
      <div>
        <Valor texto={texto} />
      </div>
    </div>
  );
}

type ModoCliente = "athos" | "digitado";

/**
 * Cliente da proposta: do Athos (busca, D-14; snapshot gravado pelo servidor com razao social real, D-25; troca e
 * remocao) OU digitado, para orgao sem cadastro (dados em `clienteOverride`). Rascunho pode ficar sem cliente;
 * gerar exige ao menos o nome; lancar no Athos exige cliente do Athos.
 */
export default function ClientePainel({ proposta, desabilitado, onSalvar }: ClientePainelProps) {
  const { estado, erro, salvar } = useGravacao(onSalvar);
  const [trocando, setTrocando] = useState(false);

  const cliente = proposta.cliente;
  const temCliente = proposta.idclienteAthos !== null;
  const endereco = cliente?.endereco ?? null;

  const digitado = proposta.clienteOverride;
  const temDigitado = (digitado?.razaoSocial ?? "").trim() !== "";
  // O modo digitado abre sozinho quando a proposta ja tem cliente digitado; depois disso e escolha do operador.
  const [modo, setModo] = useState<ModoCliente>(temDigitado ? "digitado" : "athos");

  async function selecionar(escolhido: TomadorAthosCliente) {
    // Escolher um cliente do Athos descarta o cliente digitado: do contrario ele ficaria invisivel e venceria o
    // cadastro no PDF e na lista (WR-01). Edicoes intencionais de PDF continuam possiveis pela API (D-16).
    const mensagem = await salvar({ idclienteAthos: escolhido.idcliente, clienteOverride: null });
    if (!mensagem) setTrocando(false);
  }

  async function remover() {
    if (!window.confirm("Remover o cliente desta proposta?")) return;
    const mensagem = await salvar({ idclienteAthos: null });
    if (!mensagem) setTrocando(false);
  }

  const semClienteAthos = !temCliente;
  const mostrarEscolha = !desabilitado && semClienteAthos;
  const mostrarBusca = !desabilitado && (semClienteAthos ? modo === "athos" : trocando);
  const mostrarFormDigitado = mostrarEscolha && modo === "digitado";
  const mostrarResumoDigitado = semClienteAthos && temDigitado && (desabilitado || modo === "athos");

  return (
    <div className="pa-card mb-3">
      <div className="pa-card-header">
        <span className="fw-semibold">Cliente</span>
        <IndicadorGravacao estado={estado} erro={erro} />
      </div>
      <div className="pa-card-body">
        {mostrarEscolha ? (
          <div className="btn-group btn-group-sm mb-3" role="group" aria-label="Origem do cliente">
            <button
              type="button"
              className={`btn ${modo === "athos" ? "btn-primary" : "btn-outline-secondary"}`}
              aria-pressed={modo === "athos"}
              onClick={() => setModo("athos")}
            >
              Cliente do Athos
            </button>
            <button
              type="button"
              className={`btn ${modo === "digitado" ? "btn-primary" : "btn-outline-secondary"}`}
              aria-pressed={modo === "digitado"}
              onClick={() => setModo("digitado")}
            >
              Cliente sem cadastro (digitar)
            </button>
          </div>
        ) : null}

        {mostrarBusca ? (
          <div className="mb-3">
            <SugestaoClienteChatwoot onSelecionar={(c) => void selecionar(c)} desabilitado={estado === "salvando"} />
            <TomadorAthosSearch onSelecionar={(c) => void selecionar(c)} disabled={estado === "salvando"} />
            <div className="small text-muted mt-2">
              Órgão não encontrado? Cadastre o cliente no Athos desktop e busque de novo, ou use &quot;Cliente sem
              cadastro (digitar)&quot;. Gerar exige ao menos o nome do cliente. Lançar no Athos exige cliente do Athos.
            </div>
            {trocando ? (
              <button type="button" className="btn btn-sm btn-link px-0" onClick={() => setTrocando(false)}>
                Manter o cliente atual
              </button>
            ) : null}
          </div>
        ) : null}

        {mostrarFormDigitado ? (
          <ClienteDigitado override={digitado} desabilitado={false} onSalvar={onSalvar} />
        ) : null}

        {mostrarResumoDigitado ? (
          <>
            <div className="small fw-semibold text-muted mb-2">Cliente digitado (sem cadastro no Athos)</div>
            <div className="row g-3">
              <Linha rotulo="Razão social" texto={digitado?.razaoSocial} coluna="col-md-8" />
              <Linha rotulo="CPF/CNPJ" texto={formatarDocumento(digitado?.documento)} />
              <Linha rotulo="Logradouro" texto={digitado?.logradouro} coluna="col-md-6" />
              <Linha rotulo="Número" texto={digitado?.numero} coluna="col-6 col-md-3" />
              <Linha rotulo="Complemento" texto={digitado?.complemento} coluna="col-6 col-md-3" />
              <Linha rotulo="Bairro" texto={digitado?.bairro} coluna="col-6 col-md-4" />
              <Linha rotulo="Cidade" texto={digitado?.cidade} coluna="col-6 col-md-4" />
              <Linha rotulo="UF" texto={digitado?.uf} coluna="col-6 col-md-2" />
              <Linha rotulo="CEP" texto={formatarCep(digitado?.cep)} coluna="col-6 col-md-2" />
            </div>
          </>
        ) : null}

        {temCliente ? (
          <>
            <div className="row g-3">
              <Linha rotulo="Razão social" texto={cliente?.razaoSocial} coluna="col-md-6" />
              <Linha rotulo="Nome fantasia" texto={cliente?.nomeFantasia} coluna="col-md-6" />
              <Linha rotulo="CPF/CNPJ" texto={formatarDocumento(cliente?.documento)} />
              <Linha rotulo="E-mail" texto={cliente?.email} />
              <Linha rotulo="Telefone" texto={cliente?.telefone} coluna="col-6 col-md-4" />
              <Linha rotulo="Logradouro" texto={endereco?.logradouro} coluna="col-md-6" />
              <Linha rotulo="Número" texto={endereco?.numero} coluna="col-6 col-md-3" />
              <Linha rotulo="Complemento" texto={endereco?.complemento} coluna="col-6 col-md-3" />
              <Linha rotulo="Bairro" texto={endereco?.bairro} coluna="col-6 col-md-4" />
              <Linha rotulo="Cidade" texto={endereco?.cidade} coluna="col-6 col-md-4" />
              <Linha rotulo="UF" texto={endereco?.uf} coluna="col-6 col-md-2" />
              <Linha rotulo="CEP" texto={formatarCep(endereco?.cep)} coluna="col-6 col-md-2" />
            </div>
            <div className="small text-muted mt-2">Cliente do Athos nº {proposta.idclienteAthos}</div>
            {!desabilitado && !trocando ? (
              <div className="d-flex gap-2 mt-3">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  disabled={estado === "salvando"}
                  onClick={() => setTrocando(true)}
                >
                  Trocar cliente
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-danger"
                  disabled={estado === "salvando"}
                  onClick={() => void remover()}
                >
                  Remover cliente
                </button>
              </div>
            ) : null}
          </>
        ) : desabilitado && !temDigitado ? (
          <div className="text-muted">Sem cliente.</div>
        ) : null}
      </div>
    </div>
  );
}
