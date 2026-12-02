/**
 * Numero da NF-e derivado da chave de acesso (Fase 59).
 *
 * Layout da chave de 44 digitos: cUF (2), AAMM (4), CNPJ (14), modelo (2), serie (3), nNF (9),
 * tpEmis (1), cNF (8), DV (1). O nNF ocupa as posicoes 26-34 (1-based), isto e slice(25, 34).
 * Usado so quando a coluna nota.numero do Athos vem vazia (notas canceladas com chave valida).
 * Devolve null quando a chave nao tem exatamente 44 digitos ou o numero e zero.
 */
export function numeroDaChave(chave: string | null | undefined): string | null {
  if (typeof chave !== "string") return null;
  const limpa = chave.trim();
  if (!/^\d{44}$/.test(limpa)) return null;
  const numero = limpa.slice(25, 34).replace(/^0+/, "");
  return numero === "" ? null : numero;
}
