"use client";

import { useEffect, useState } from "react";

// true quando a pagina esta dentro de um iframe (painel do Chatwoot). Decidido depois de
// montar, para o HTML do servidor e o do navegador baterem.
export function useEmbutido(): boolean {
  const [embutido, setEmbutido] = useState(false);
  useEffect(() => {
    setEmbutido(window.parent !== window);
  }, []);
  return embutido;
}

// Abre a pagina numa aba nova do navegador. Sem "noopener": a aba nova precisa do
// window.opener para pedir a liberacao do gate do Chatwoot (use-chatwoot-gate).
export function abrirEmNovaAba(url: string): boolean {
  return window.open(url, "_blank") !== null;
}

export function BotaoNovaAba({ href }: { href: string }) {
  const embutido = useEmbutido();
  if (!embutido) return null;
  return (
    <a
      href={href}
      className="pa-link-btn"
      onClick={(e) => {
        if (abrirEmNovaAba(href)) e.preventDefault();
      }}
    >
      <i className="bi bi-box-arrow-up-right me-1" aria-hidden="true" />
      Abrir em nova aba
    </a>
  );
}
