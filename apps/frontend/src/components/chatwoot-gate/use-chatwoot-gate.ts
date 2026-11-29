"use client";

import { useEffect, useState } from "react";
import {
  ATRASO_RETENTATIVA_MS,
  ATRASO_VALIDACAO_MS,
  aceitaMensagem,
  contextoDaUrl,
  decidirEstadoNoTimeout,
  ehAmbienteDeDesenvolvimento,
  extrairContextoDaMensagem,
  resolverOrigemEsperada,
  type EstadoValidacao,
} from "./chatwoot-gate-logica";

type OpcoesChatwootGate = {
  // false (padrao) = comportamento atual de /orcamento: aceita mensagem de qualquer origem.
  // true = so aceita mensagens cuja origem e window.parent (D-22).
  exigirOrigemPai?: boolean;
};

// Handshake com o Chatwoot movido sem mudancas de /orcamento/page.tsx (D-21).
export function useChatwootGate(opcoes?: OpcoesChatwootGate) {
  const exigirOrigemPai = opcoes?.exigirOrigemPai ?? false;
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
  }, [exigirOrigemPai]);

  return { validationState, validationMessage, conversationId, chatwootContactId };
}
