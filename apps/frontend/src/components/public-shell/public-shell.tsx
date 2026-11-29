import type { CSSProperties, ReactNode } from "react";
import { COR_PRIMARIA_PADRAO, corDoFoco, corDoTextoSobre, normalizarHex } from "./contraste";

/**
 * Layout das paginas voltadas ao cliente (Fase 58, D-04): sem sidebar, sem topbar, sem navegacao admin. Fundo creme,
 * cabecalho de marca no gradiente pastel e uma unica coluna centralizada (480px, ou 560px na pesquisa).
 *
 * So props, sem hooks e sem diretiva de cliente: o client component pesquisa/[token]/pesquisa-cliente.tsx tambem
 * renderiza este componente (o page.tsx so busca os dados). As paginas cliente repassam os valores da configuracao da
 * empresa. O Bootstrap NAO e carregado aqui; cada
 * pagina escolhe o carregador com SRI ou o link de icones.
 *
 * A cor primaria do CTA vem so da prop (D-09); o texto do botao e o anel de foco seguem a regra D3 (contraste.ts), e
 * normalizarHex garante que so #rgb/#rrggbb entra no estilo inline (T-58-25). Os tokens ficam sob .pa-public (--pub-*)
 * para nao colidir com --bg, --line e --accent do globals.css das paginas legadas.
 */

export interface PublicShellProps {
  nome: string;
  logoUrl?: string | null;
  corPrimaria?: string | null;
  /** Largura maxima da coluna: 480 (aprovar, status) ou 560 (pesquisa). */
  largura?: 480 | 560;
  children?: ReactNode;
}

export interface PublicContatoProps {
  whatsapp?: string | null;
  telefones?: string | null;
  rotulo?: string;
}

const ESTILOS = `
.pa-public {
  --pub-bg: #f9f7ed;
  --pub-surface: #ffffff;
  --pub-ink: #1b2431;
  --pub-ink-soft: #5b6772;
  --pub-line: #ececec;
  --pub-font: Inter, "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif;
  min-height: 100vh;
  background: var(--pub-bg);
  color: var(--pub-ink);
  font-family: var(--pub-font);
  font-size: 16px;
  font-weight: 400;
  line-height: 1.5;
}
.pa-public-header {
  background: linear-gradient(135deg, #c5f2e8 0%, #cbe1f9 25%, #e7d8f9 50%, #f9e7f5 75%, #f0cacb 100%);
  padding: 24px 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  text-align: center;
}
.pa-public-logo {
  background: var(--pub-surface);
  border-radius: 8px;
  padding: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--pub-ink-soft);
  font-size: 20px;
}
.pa-public-logo img {
  display: block;
  max-width: 140px;
  max-height: 80px;
  object-fit: contain;
}
.pa-public-nome {
  font-size: 16px;
  font-weight: 600;
  color: var(--pub-ink);
}
.pa-public-main {
  width: 100%;
  margin: 0 auto;
  padding: 16px;
  box-sizing: border-box;
}
.pa-public-card {
  background: var(--pub-surface);
  border: 1px solid var(--pub-line);
  border-radius: 16px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
  padding: 24px;
}
.pa-public-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  min-height: 44px;
  padding: 8px 24px;
  border: 0;
  border-radius: 8px;
  background: var(--pub-cta);
  color: var(--pub-cta-texto);
  font-family: inherit;
  font-size: 16px;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
  transition: filter 0.2s;
}
.pa-public-btn:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}
.pa-public-btn:hover:not(:disabled) {
  filter: brightness(0.95);
}
.pa-public a:focus-visible,
.pa-public button:focus-visible {
  outline: 2px solid var(--pub-foco);
  outline-offset: 2px;
}
.pa-public-pill {
  display: inline-block;
  padding: 8px 24px;
  border-radius: 999px;
  font-size: 16px;
  font-weight: 600;
  background: var(--pill-bg, #6c757d);
  color: var(--pill-texto, #ffffff);
}
.pa-public-contato {
  margin-top: 24px;
  padding-top: 16px;
  border-top: 1px solid var(--pub-line);
  font-size: 14px;
  color: var(--pub-ink-soft);
  text-align: center;
}
@media (min-width: 576px) {
  .pa-public-main {
    padding: 64px 24px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .pa-public-btn {
    transition: none;
  }
}
`;

export default function PublicShell({ nome, logoUrl, corPrimaria, largura = 480, children }: PublicShellProps) {
  const cta = normalizarHex(corPrimaria) ?? COR_PRIMARIA_PADRAO;
  const estiloRaiz = {
    "--pub-cta": cta,
    "--pub-cta-texto": corDoTextoSobre(cta),
    "--pub-foco": corDoFoco(cta),
  } as CSSProperties;

  return (
    <div className="pa-public" style={estiloRaiz}>
      <style>{ESTILOS}</style>
      <header className="pa-public-header">
        <div className="pa-public-logo">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt={nome} />
          ) : (
            <i className="bi bi-shop" aria-hidden="true" />
          )}
        </div>
        <span className="pa-public-nome">{nome}</span>
      </header>
      <main className="pa-public-main" style={{ maxWidth: largura }}>
        {children}
      </main>
    </div>
  );
}

/** Linha "Duvidas? Fale conosco:" com link wa.me; nada quando nao ha WhatsApp (mesmo comportamento das paginas hoje). */
export function PublicContato({ whatsapp, telefones, rotulo = "Dúvidas? Fale conosco:" }: PublicContatoProps) {
  if (!whatsapp) return null;
  const digitos = String(whatsapp).replace(/\D/g, "");
  return (
    <div className="pa-public-contato">
      {rotulo}{" "}
      <a href={`https://wa.me/${digitos}`} target="_blank" rel="noopener noreferrer">
        {telefones || whatsapp}
      </a>
    </div>
  );
}
