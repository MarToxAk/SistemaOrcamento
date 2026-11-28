"use client";

import { useEffect, useState } from "react";
import type { TomadorAthosCliente } from "../../orcamento/[id]/tomador-athos-search";
import { contatoDaMensagem, montarConsultaCliente, type ContatoChatwoot } from "../_shared/chatwoot-contato";

interface SugestaoClienteChatwootProps {
  /** Chamado SOMENTE quando o operador clica em "Usar este cliente" (nunca automaticamente). */
  onSelecionar: (cliente: TomadorAthosCliente) => void;
  desabilitado?: boolean;
}

type EstadoBusca = "ocioso" | "buscando" | "pronto" | "erro";

const RETENTATIVA_MS = 1200;

/** `endereco.cidade` nao faz parte do contrato do Athos hoje; se vier, aparece. */
type ClienteSugerido = TomadorAthosCliente & { endereco: (TomadorAthosCliente["endereco"] & { cidade?: string }) | null };

function mascararDocumento(documento: string | null): string {
  if (!documento) return "";
  const digitos = documento.replace(/\D/g, "");
  if (digitos.length === 11) return digitos.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (digitos.length === 14) return digitos.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return documento;
}

/** Destino do pedido de dados: a origem do pai (document.referrer) quando valida; senao "*" (o pedido nao carrega segredo). */
function origemDoPai(): string {
  try {
    const url = new URL(document.referrer);
    if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
  } catch {
    // referrer vazio ou invalido
  }
  return "*";
}

/**
 * Sugestao do cliente da conversa quando a tela esta dentro do Chatwoot (P56-A3). Pede os dados do contato ao
 * Chatwoot, procura no Athos pelo CPF/CNPJ ou nome e LISTA os candidatos; anexar exige o clique do operador.
 * Fora de iframe nao renderiza nada nem registra ouvinte. So mensagens da janela pai sao consideradas (T-56-36).
 */
export default function SugestaoClienteChatwoot({ onSelecionar, desabilitado }: SugestaoClienteChatwootProps) {
  const [dentroDoChatwoot, setDentroDoChatwoot] = useState(false);
  const [contato, setContato] = useState<ContatoChatwoot | null>(null);
  const [itens, setItens] = useState<ClienteSugerido[]>([]);
  const [estado, setEstado] = useState<EstadoBusca>("ocioso");

  // Detecta o iframe so no navegador (evita divergencia de hidratacao).
  useEffect(() => {
    setDentroDoChatwoot(window.parent !== window);
  }, []);

  // Ouvinte de mensagens do pai + pedido dos dados do contato (as duas formas ja usadas em orcamento/novo).
  useEffect(() => {
    if (!dentroDoChatwoot) return;

    const aoReceber = (event: MessageEvent) => {
      const recebido = contatoDaMensagem({ source: event.source, pai: window.parent, data: event.data });
      if (recebido) setContato(recebido);
    };

    const pedir = () => {
      try {
        const destino = origemDoPai();
        window.parent.postMessage("chatwoot-dashboard-app:fetch-info", destino);
        window.parent.postMessage({ event: "chatwoot-dashboard-app:fetch-info" }, destino);
      } catch {
        // Sem pai acessivel: segue sem sugestao.
      }
    };

    window.addEventListener("message", aoReceber);
    pedir();
    const retentativa = window.setTimeout(pedir, RETENTATIVA_MS);
    return () => {
      window.removeEventListener("message", aoReceber);
      window.clearTimeout(retentativa);
    };
  }, [dentroDoChatwoot]);

  const consulta = montarConsultaCliente(contato);

  // Busca os candidatos no backend proprio; a consulta anterior e abortada.
  useEffect(() => {
    if (!consulta) {
      setItens([]);
      setEstado("ocioso");
      return;
    }
    const controller = new AbortController();
    setEstado("buscando");
    fetch(`/api/athos/clientes?${consulta}`, { signal: controller.signal, cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((corpo: { items?: ClienteSugerido[] }) => {
        setItens(Array.isArray(corpo?.items) ? corpo.items.slice(0, 5) : []);
        setEstado("pronto");
      })
      .catch((erro: unknown) => {
        if (erro instanceof Error && erro.name === "AbortError") return;
        setItens([]);
        setEstado("erro");
      });
    return () => controller.abort();
  }, [consulta]);

  if (!dentroDoChatwoot || !consulta) return null;

  const rotuloContato = contato?.nome ?? mascararDocumento(contato?.documento ?? null);

  return (
    <div className="border rounded p-2 mb-3 bg-light" aria-live="polite">
      <div className="small fw-semibold mb-1">
        <i className="bi bi-chat-dots me-1" />
        Sugestão do Chatwoot para {rotuloContato}
      </div>
      {estado === "buscando" ? <div className="small text-muted">Buscando no Athos...</div> : null}
      {estado === "erro" ? (
        <div className="small text-muted">Não foi possível buscar a sugestão agora. Use a busca abaixo.</div>
      ) : null}
      {estado === "pronto" && itens.length === 0 ? (
        <div className="small text-muted">
          Nenhum cliente do Athos encontrado para {rotuloContato}. Busque abaixo ou digite o cliente.
        </div>
      ) : null}
      {estado === "pronto" && itens.length > 0 ? (
        <ul className="list-unstyled mb-0">
          {itens.map((cliente) => {
            const documento = mascararDocumento(cliente.documento);
            const cidade = cliente.endereco?.cidade;
            const detalhes = [documento, cidade].filter((parte) => parte && parte.trim() !== "").join(" · ");
            return (
              <li key={cliente.idcliente} className="d-flex align-items-center gap-2 py-1">
                <div className="flex-grow-1 min-w-0">
                  <div className="text-truncate" title={cliente.nome}>
                    {cliente.nome}
                  </div>
                  {detalhes ? <div className="small text-muted">{detalhes}</div> : null}
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-primary text-nowrap"
                  disabled={desabilitado}
                  onClick={() => onSelecionar(cliente)}
                >
                  Usar este cliente
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
