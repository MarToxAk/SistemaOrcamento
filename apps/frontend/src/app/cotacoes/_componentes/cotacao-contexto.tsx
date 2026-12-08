"use client";

import { createContext, useContext } from "react";
import type { CotacaoDetalhe } from "../_shared/tipos";

export interface ContextoCotacao {
  /** Detalhe carregado; null enquanto carrega ou quando houve erro. */
  cotacao: CotacaoDetalhe | null;
  carregando: boolean;
  erro: string | null;
  /** Busca o detalhe de novo no servidor. */
  recarregar: () => Promise<void>;
  /** Aplica o detalhe devolvido por uma acao de ciclo de vida, sem nova viagem. */
  aplicarDetalhe: (detalhe: CotacaoDetalhe) => void;
}

const Contexto = createContext<ContextoCotacao | null>(null);

export function CotacaoProvider({ valor, children }: { valor: ContextoCotacao; children: React.ReactNode }) {
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useCotacao(): ContextoCotacao {
  const ctx = useContext(Contexto);
  if (!ctx) throw new Error("useCotacao deve ser usado dentro do layout da cotacao.");
  return ctx;
}
