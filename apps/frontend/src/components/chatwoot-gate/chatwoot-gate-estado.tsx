import type { EstadoValidacao } from "./chatwoot-gate-logica";

type ChatwootGateEstadoProps = {
  validationState: EstadoValidacao;
  validationMessage: string;
  // Frase mostrada quando nao ha mensagem especifica (novo/[id] usam outras frases).
  mensagemPadrao?: string;
  // /orcamento mostra o link para /status (painel admin de producao); novo, [id] e /propostas nao.
  mostrarLinkStatus?: boolean;
};

// Os dois blocos do gate (autenticando / acesso restrito) com o markup Bootstrap original (D-29).
// Fica com as classes legadas de proposito: o gate e renderizado fora do AdminShell.
export function ChatwootGateEstado({
  validationState,
  validationMessage,
  mensagemPadrao = "Por favor, volte ao Chatwoot.",
  mostrarLinkStatus = true,
}: ChatwootGateEstadoProps) {
  if (validationState === "checking") {
    return (
      <div className="container my-5">
        <div className="row justify-content-center">
          <div className="col-md-6 text-center">
            <div className="spinner-border text-primary mb-3" role="status">
              <span className="visually-hidden">Carregando...</span>
            </div>
            <h5 className="text-muted">Autenticando com Chatwoot...</h5>
            <p className="text-secondary small">Por favor, aguarde...</p>
          </div>
        </div>
      </div>
    );
  }

  if (validationState === "invalid") {
    return (
      <div className="container my-5">
        <div className="row justify-content-center">
          <div className="col-md-6">
            <div className="alert alert-danger d-flex gap-2 align-items-start" role="alert">
              <i className="bi bi-exclamation-triangle-fill mt-1" style={{ fontSize: "1.25rem" }}></i>
              <div>
                <h5 className="alert-heading mb-2">Acesso Restrito</h5>
                <p className="mb-0">Esta página só pode ser acessada através do <strong>Chatwoot Dashboard</strong>.</p>
                <hr className="my-2" />
                <p className="mb-0 small text-muted">{validationMessage || mensagemPadrao}</p>
                {mostrarLinkStatus && (
                  <a href="/status" className="btn btn-sm btn-outline-primary mt-3">
                    Abrir painel de produção (/status)
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
