import type { PropostaDetalhe } from "../_shared/tipos";
import { estadoVisualAssinatura } from "../_shared/formatadores";

/**
 * Selo "Assinado digitalmente" (Fase 57, D-10). Apresenta o estado informado pelo servidor (pdfAssinado); nao e prova de
 * validade, que esta no proprio arquivo. Quem usa decide quando renderizar.
 */
export function SeloAssinatura({ className = "" }: { className?: string }) {
  return (
    <span
      className={`pa-pill pa-pill-success ${className}`.trim()}
      title="O PDF oficial guardado leva assinatura digital ICP-Brasil"
    >
      <i className="bi bi-patch-check-fill me-1" aria-hidden="true" />
      Assinado digitalmente
    </span>
  );
}

/**
 * Aviso de vencimento do certificado (D-09) e motivo discreto de o PDF nao estar assinado (D-02, D-07, D-08). Os textos
 * vem prontos do servidor; sem nada a mostrar, nao renderiza.
 */
export function BannerAssinatura({ proposta }: { proposta: PropostaDetalhe }) {
  const { aviso, informacao } = estadoVisualAssinatura(proposta);
  if (aviso === null && informacao === null) return null;
  return (
    <>
      {aviso !== null ? (
        <div className="alert alert-warning mb-3" role="status">
          <i className="bi bi-exclamation-triangle me-2" aria-hidden="true" />
          {aviso}
        </div>
      ) : null}
      {informacao !== null ? (
        <div className="small text-muted mb-3">
          <i className="bi bi-info-circle me-1" aria-hidden="true" />
          {informacao}
        </div>
      ) : null}
    </>
  );
}
