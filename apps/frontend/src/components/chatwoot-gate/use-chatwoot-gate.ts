"use client";

import { useEffect, useState } from "react";
import {
  ATRASO_RETENTATIVA_MS,
  ATRASO_VALIDACAO_MS,
  CHAVE_SESSAO_ABA,
  TIPO_PEDIDO_ABA,
  TIPO_RESPOSTA_ABA,
  aceitaMensagem,
  contextoDaUrl,
  decidirEstadoNoTimeout,
  ehAmbienteDeDesenvolvimento,
  ehPedidoDeAba,
  extrairContextoDaMensagem,
  lerContextoAbaSalvo,
  lerRespostaDeAba,
  resolverOrigemEsperada,
  serializarContextoAba,
  type ContextoAba,
  type EstadoValidacao,
} from "./chatwoot-gate-logica";

function lerSessao(): string | null {
  try {
    return window.sessionStorage.getItem(CHAVE_SESSAO_ABA);
  } catch {
    return null;
  }
}

function gravarSessao(ctx: ContextoAba) {
  try {
    window.sessionStorage.setItem(CHAVE_SESSAO_ABA, serializarContextoAba(ctx));
  } catch {
    // Sem sessionStorage a aba continua liberada ate recarregar.
  }
}

type OpcoesChatwootGate = {
  // false (padrao) = comportamento atual de /orcamento: aceita mensagem de qualquer origem.
  // true = so aceita mensagens cuja origem e window.parent (D-22).
  exigirOrigemPai?: boolean;
  // true = a pagina tambem pode rodar numa aba propria do navegador, aberta a partir de uma
  // pagina do sistema ja liberada pelo Chatwoot (window.opener na mesma origem). So propostas.
  permitirAbaPropria?: boolean;
};

// Handshake com o Chatwoot movido sem mudancas de /orcamento/page.tsx (D-21).
export function useChatwootGate(opcoes?: OpcoesChatwootGate) {
  const exigirOrigemPai = opcoes?.exigirOrigemPai ?? false;
  const permitirAbaPropria = opcoes?.permitirAbaPropria ?? false;
  const [validationState, setValidationState] = useState<EstadoValidacao>("checking");
  const [validationMessage, setValidationMessage] = useState("");
  const [conversationId, setConversationId] = useState<number | undefined>(undefined);
  const [chatwootContactId, setChatwootContactId] = useState<number | undefined>(undefined);

  useEffect(() => {
    const isDevBypass = ehAmbienteDeDesenvolvimento(
      typeof process !== "undefined" ? process.env.NODE_ENV : undefined,
      typeof window !== "undefined" ? window.location.hostname : undefined,
    );
    if (isDevBypass) {
      setValidationState("valid");
      setValidationMessage("");
      return;
    }

    let validated = false;
    let liberadaPorAba = false;

    const liberarPorAba = (ctx: ContextoAba) => {
      validated = true;
      liberadaPorAba = true;
      setConversationId(ctx.conversationId);
      setChatwootContactId(ctx.chatwootContactId);
      setValidationState("valid");
      setValidationMessage("");
    };

    // Aba propria: ja liberada antes nesta aba (recarregar, voltar para a lista).
    const noTopo = window.parent === window;
    if (permitirAbaPropria && noTopo) {
      const salvo = lerContextoAbaSalvo(lerSessao());
      if (salvo) {
        liberarPorAba(salvo);
        return;
      }
    }

    const urlCtx = contextoDaUrl(window.location.search);
    if (urlCtx.conversationId !== undefined) {
      setConversationId(urlCtx.conversationId);
    }
    if (urlCtx.chatwootContactId !== undefined) {
      setChatwootContactId(urlCtx.chatwootContactId);
    }

    // WR-02: origem esperada do Chatwoot (so no modo estrito; /orcamento segue como esta).
    const origemEsperada = exigirOrigemPai
      ? resolverOrigemEsperada({
          envOrigem: process.env.NEXT_PUBLIC_CHATWOOT_ORIGIN,
          ancestorOrigins: window.location.ancestorOrigins,
          referrer: document.referrer,
          origemPropria: window.location.origin,
        })
      : null;

    const handleMessage = (event: MessageEvent) => {
      if (permitirAbaPropria && noTopo && !liberadaPorAba) {
        const ctxAba = lerRespostaDeAba({
          data: event.data,
          origem: event.origin,
          origemPropria: window.location.origin,
          source: event.source,
          opener: window.opener,
        });
        if (ctxAba) {
          gravarSessao(ctxAba);
          liberarPorAba(ctxAba);
          return;
        }
      }

      if (
        !aceitaMensagem({
          source: event.source,
          pai: window.parent,
          exigirOrigemPai,
          origem: event.origin,
          origemEsperada,
          janelaPropria: window,
        })
      ) {
        return;
      }

      const ctx = extrairContextoDaMensagem(event.data);
      if (!ctx) return;

      if (ctx.convId !== undefined) {
        validated = true;
        setConversationId(ctx.convId);
        setValidationState("valid");
        setValidationMessage("");
      }

      if (ctx.contactId !== undefined) {
        setChatwootContactId(ctx.contactId);
      }
    };

    const requestChatwootInfo = () => {
      if (permitirAbaPropria && noTopo && window.opener) {
        try {
          (window.opener as Window).postMessage({ tipo: TIPO_PEDIDO_ABA }, window.location.origin);
        } catch {
          // noop
        }
      }
      try {
        window.parent?.postMessage("chatwoot-dashboard-app:fetch-info", "*");
        window.parent?.postMessage({ event: "chatwoot-dashboard-app:fetch-info" }, "*");
      } catch {
        // noop
      }
    };

    window.addEventListener("message", handleMessage);
    requestChatwootInfo();

    const retryId = window.setTimeout(() => requestChatwootInfo(), ATRASO_RETENTATIVA_MS);
    const validationTimeout = window.setTimeout(() => {
      if (liberadaPorAba) return;
      const decisao = decidirEstadoNoTimeout({ noIframe: window.parent === window, validado: validated });
      if (decisao) {
        setValidationMessage(decisao.mensagem);
        setValidationState(decisao.estado);
      }
    }, ATRASO_VALIDACAO_MS);

    return () => {
      window.removeEventListener("message", handleMessage);
      window.clearTimeout(retryId);
      window.clearTimeout(validationTimeout);
    };
  }, [exigirOrigemPai, permitirAbaPropria]);

  // Pagina ja liberada responde ao pedido de uma aba propria que ela mesma abriu.
  useEffect(() => {
    if (!permitirAbaPropria || validationState !== "valid") return;
    const responder = (event: MessageEvent) => {
      if (
        !ehPedidoDeAba({
          data: event.data,
          origem: event.origin,
          origemPropria: window.location.origin,
          source: event.source,
          janelaPropria: window,
        })
      ) {
        return;
      }
      try {
        (event.source as Window).postMessage(
          { tipo: TIPO_RESPOSTA_ABA, conversationId, chatwootContactId },
          window.location.origin,
        );
      } catch {
        // noop
      }
    };
    window.addEventListener("message", responder);
    return () => window.removeEventListener("message", responder);
  }, [permitirAbaPropria, validationState, conversationId, chatwootContactId]);

  return { validationState, validationMessage, conversationId, chatwootContactId };
}
