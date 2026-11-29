"use client";

import { useEmpresa } from "@/lib/empresa";

/**
 * Dados da empresa em uma linha discreta (CNPJ, endereco, telefones e e-mail), para as paginas que
 * mostravam esses dados no cabecalho legado. Nao renderiza nada quando todos os campos estao vazios.
 */
export default function EmpresaResumo() {
  const { EMPRESA_CNPJ, EMPRESA_ENDERECO, EMPRESA_TELEFONES, EMPRESA_EMAIL } = useEmpresa();

  const partes = [
    EMPRESA_CNPJ ? `CNPJ: ${EMPRESA_CNPJ}` : "",
    EMPRESA_ENDERECO,
    EMPRESA_TELEFONES ? `Telefones: ${EMPRESA_TELEFONES}` : "",
    EMPRESA_EMAIL ? `E-mail: ${EMPRESA_EMAIL}` : "",
  ].filter((parte) => parte.trim() !== "");

  if (partes.length === 0) return null;

  return <div className="pa-empresa-resumo">{partes.join(" · ")}</div>;
}

export { EmpresaResumo };
