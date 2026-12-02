/**
 * Regra unica do "Sem nota" de um titulo (Fase 59, D-08, D-10, D-11).
 *
 * Espelha o portao do boleto: `AthosService.verificarNFTitulos` (lote NFS-e ou NF-e ativa com chave
 * via venda_nota), mais a promocao por NfseEmitidaTitulo com numeroNfse e a isencao de valor negativo
 * de `cobranca.service.ts`. Titulos CAN (cancelados) tambem sao isentos (D-11): as telas mostram
 * "Nao Exige Nota". So notas NAO canceladas contam como "tem nota" (D-10); um titulo cuja unica NF-e
 * e cancelada fica "nfe_cancelada" e conta como Sem nota.
 *
 * Funcao pura, sem dependencias do Nest.
 */
export type SituacaoNotaTitulo = "isento" | "com_nota" | "nfe_cancelada" | "sem_nota";

export interface EntradaSituacaoNota {
  valor: number | null;
  statusconta: string | null;
  lotenfse: boolean;
  nfeAtivas: number;
  nfeCanceladas: number;
  temNfseLocal: boolean;
}

export function classificarSituacaoNotaTitulo(entrada: EntradaSituacaoNota): {
  situacao: SituacaoNotaTitulo;
  semNota: boolean;
} {
  const valor = entrada.valor ?? 0;
  const status = (entrada.statusconta ?? "").trim().toUpperCase();
  if (valor < 0 || status === "CAN") return { situacao: "isento", semNota: false };
  if (entrada.lotenfse || entrada.nfeAtivas > 0 || entrada.temNfseLocal) {
    return { situacao: "com_nota", semNota: false };
  }
  if (entrada.nfeCanceladas > 0) return { situacao: "nfe_cancelada", semNota: true };
  return { situacao: "sem_nota", semNota: true };
}
