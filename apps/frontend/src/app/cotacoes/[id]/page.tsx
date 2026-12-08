"use client";

import FornecedoresPainel from "../_componentes/fornecedores-painel";
import ItensPainel from "../_componentes/itens-painel";

/** Etapa 1 da cotacao: itens e fornecedores. */
export default function EtapaItensEFornecedores() {
  return (
    <>
      <ItensPainel />
      <FornecedoresPainel />
    </>
  );
}
