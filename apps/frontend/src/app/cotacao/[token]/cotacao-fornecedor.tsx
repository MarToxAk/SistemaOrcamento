"use client";

// Fase 61 (plano 61-08, D-17): formulario publico de precos do fornecedor. Unico Client Component da rota: o estado
// inicial e resolvido no servidor (page.tsx). A pagina e envolvida pelo PublicShell (cabecalho de marca, fundo creme,
// coluna de 560px). Estilos 100% locais (classe com prefixo `cotacao-`), sem Bootstrap CSS; cores vem dos tokens do
// PublicShell (--pub-*). Todo texto e renderizado pelo React (nenhum HTML bruto).

import { useEffect, useRef, useState } from "react";

import PublicShell, { PublicContato } from "@/components/public-shell/public-shell";
import {
  TEXTO_ERRO_CARREGAMENTO,
  TEXTO_INDISPONIVEL,
  TEXTO_PRECO_INVALIDO,
  TEXTO_SEM_PRECO,
  contarPreenchidos,
  dataLimiteTexto,
  errosPorItem,
  mensagemErroEnvio,
  montarCorpoEnvio,
  quantidadeTexto,
  textoSalvo,
  valoresIniciais,
  type EstadoPaginaCotacao,
  type ItemPublico,
  type ValoresFormulario,
} from "@/lib/cotacao-publica";

type Empresa = { nome: string; logoUrl: string; whatsapp: string; telefones: string; cor: string };

const ESTILOS = `
.cotacao-pagina { display: flex; flex-direction: column; gap: 16px; }
.cotacao-card {
  box-sizing: border-box;
  width: 100%;
  background: var(--pub-surface);
  border: 1px solid #e6e9f0;
  border-radius: 12px;
  padding: 16px;
}
@media (min-width: 480px) { .cotacao-card { padding: 24px; } }
.cotacao-titulo { font-size: 1.25rem; font-weight: 600; line-height: 1.2; margin: 0 0 8px; }
.cotacao-titulo:focus { outline: none; }
.cotacao-texto { font-size: 1rem; line-height: 1.5; color: var(--pub-ink-soft); margin: 0 0 8px; }
.cotacao-item-nome { font-size: 1rem; font-weight: 600; line-height: 1.4; margin: 0; word-break: break-word; }
.cotacao-item-qtd { font-size: 0.875rem; color: var(--pub-ink-soft); margin: 0 0 12px; }
.cotacao-campo { margin-bottom: 12px; }
.cotacao-label { display: block; font-size: 0.875rem; font-weight: 600; margin-bottom: 4px; }
.cotacao-opcional { font-weight: 400; color: var(--pub-ink-soft); }
.cotacao-input {
  box-sizing: border-box;
  width: 100%;
  min-height: 44px;
  padding: 8px 10px;
  font-size: 1rem;
  font-family: inherit;
  color: var(--pub-ink);
  background: #ffffff;
  border: 1px solid #8a94a3;
  border-radius: 8px;
}
.cotacao-input:focus-visible { outline: 3px solid var(--pub-foco); outline-offset: 2px; }
.cotacao-input-erro { border-color: #b02a37; }
.cotacao-erro-item { color: #b02a37; font-size: 0.875rem; line-height: 1.4; margin: 4px 0 0; }
.cotacao-alerta {
  box-sizing: border-box;
  background: #fbe5e6;
  color: #b02a37;
  border: 1px solid #e5484d;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 0.875rem;
  line-height: 1.4;
}
.cotacao-linha { display: grid; grid-template-columns: 1fr; gap: 0 12px; }
@media (min-width: 480px) { .cotacao-linha { grid-template-columns: 1fr 1fr; } }
.cotacao-botao {
  box-sizing: border-box;
  width: 100%;
  min-height: 48px;
  border: none;
  border-radius: 8px;
  background: var(--pub-cta);
  color: var(--pub-cta-texto);
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.cotacao-botao:disabled { opacity: 0.65; cursor: default; }
.cotacao-botao:focus-visible { outline: 3px solid var(--pub-foco); outline-offset: 2px; }
.cotacao-botao-sec { background: transparent; color: var(--pub-ink); border: 1px solid #8a94a3; }
.cotacao-spinner {
  width: 1rem;
  height: 1rem;
  border: 2px solid rgba(255, 255, 255, 0.4);
  border-top-color: currentColor;
  border-radius: 50%;
  animation: cotacao-girar 0.8s linear infinite;
}
@keyframes cotacao-girar { to { transform: rotate(360deg); } }
`;

function idPreco(codigo: string): string {
  return `cotacao-preco-${codigo}`;
}

export default function CotacaoFornecedor({
  token,
  estadoInicial,
  empresa,
}: {
  token: string;
  estadoInicial: EstadoPaginaCotacao;
  empresa: Empresa;
}) {
  const [fase, setFase] = useState<EstadoPaginaCotacao>(estadoInicial);
  const [valores, setValores] = useState<ValoresFormulario>(() =>
    estadoInicial.tipo === "ABERTA" || estadoInicial.tipo === "ENVIADA" ? valoresIniciais(estadoInicial.itens) : {},
  );
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const emEnvio = useRef(false);
  const tituloEnviadoRef = useRef<HTMLHeadingElement>(null);
  const focoPendente = useRef<string | null>(null);

  useEffect(() => {
    if (fase.tipo === "ENVIADA") tituloEnviadoRef.current?.focus();
  }, [fase.tipo]);

  useEffect(() => {
    if (focoPendente.current) {
      document.getElementById(focoPendente.current)?.focus();
      focoPendente.current = null;
    }
  }, [erros, erroGeral]);

  function alterar(codigo: string, campo: "preco" | "prazoDias" | "observacao", valor: string) {
    setValores((atual) => ({ ...atual, [codigo]: { ...(atual[codigo] ?? { preco: "", prazoDias: "", observacao: "" }), [campo]: valor } }));
    if (erros[codigo]) {
      setErros((atual) => {
        const { [codigo]: _removido, ...resto } = atual;
        return resto;
      });
    }
  }

  async function enviar(itens: ItemPublico[], numero: string, fornecedorNome: string, expiraEm: string) {
    if (emEnvio.current) return;
    setErros({});
    setErroGeral(null);

    if (contarPreenchidos(valores) === 0) {
      setErroGeral(TEXTO_SEM_PRECO);
      focoPendente.current = itens[0] ? idPreco(itens[0].codigo) : null;
      return;
    }

    emEnvio.current = true;
    setEnviando(true);
    try {
      const res = await fetch(`/cotacao/${encodeURIComponent(token)}/responder`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(montarCorpoEnvio(valores)),
      });
      const data: unknown = await res.json().catch(() => null);

      if (res.ok) {
        setFase({ tipo: "ENVIADA", numero, fornecedorNome, expiraEm, itens });
      } else if (res.status === 422) {
        const porItem = errosPorItem((data as { erros?: unknown } | null)?.erros);
        setErros(porItem);
        const primeiro = itens.find((i) => porItem[i.codigo] !== undefined);
        if (primeiro) {
          focoPendente.current = idPreco(primeiro.codigo);
        } else {
          setErroGeral(TEXTO_PRECO_INVALIDO);
        }
      } else if (res.status === 404) {
        setFase({ tipo: "INDISPONIVEL" });
      } else {
        setErroGeral(mensagemErroEnvio(res.status));
      }
    } catch {
      setErroGeral(mensagemErroEnvio("rede"));
    } finally {
      emEnvio.current = false;
      setEnviando(false);
    }
  }

  return (
    <PublicShell nome={empresa.nome} logoUrl={empresa.logoUrl} corPrimaria={empresa.cor} largura={560}>
      <div className="cotacao-pagina">
        <style>{ESTILOS}</style>

        {fase.tipo === "ABERTA" && (
          <form
            className="cotacao-pagina"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void enviar(fase.itens, fase.numero, fase.fornecedorNome, fase.expiraEm);
            }}
          >
            <section className="cotacao-card" aria-labelledby="cotacao-titulo">
              <h1 id="cotacao-titulo" className="cotacao-titulo">
                Olá, {fase.fornecedorNome}
              </h1>
              <p className="cotacao-texto">
                Cotação {fase.numero} de {empresa.nome}. Informe o preço unitário de cada item que você consegue fornecer. Itens sem
                preço podem ficar em branco.
              </p>
              <p className="cotacao-texto">Você pode corrigir os preços reabrindo este link até {dataLimiteTexto(fase.expiraEm)}.</p>
            </section>

            {fase.itens.map((item) => {
              const v = valores[item.codigo] ?? { preco: "", prazoDias: "", observacao: "" };
              const erro = erros[item.codigo];
              return (
                <section key={item.codigo} className="cotacao-card" aria-label={item.nome}>
                  <h2 className="cotacao-item-nome">{item.nome}</h2>
                  <p className="cotacao-item-qtd">Quantidade: {quantidadeTexto(item.quantidade, item.unidade)}</p>

                  <div className="cotacao-campo">
                    <label className="cotacao-label" htmlFor={idPreco(item.codigo)}>
                      Preço unitário (R$)
                    </label>
                    <input
                      id={idPreco(item.codigo)}
                      className={`cotacao-input${erro ? " cotacao-input-erro" : ""}`}
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="12,50"
                      value={v.preco}
                      maxLength={30}
                      aria-invalid={erro ? true : undefined}
                      aria-describedby={erro ? `cotacao-erro-${item.codigo}` : undefined}
                      onChange={(e) => alterar(item.codigo, "preco", e.target.value)}
                    />
                    {erro && (
                      <p id={`cotacao-erro-${item.codigo}`} className="cotacao-erro-item" role="alert">
                        {erro}
                      </p>
                    )}
                  </div>

                  <div className="cotacao-linha">
                    <div className="cotacao-campo">
                      <label className="cotacao-label" htmlFor={`cotacao-prazo-${item.codigo}`}>
                        Prazo (dias) <span className="cotacao-opcional">opcional</span>
                      </label>
                      <input
                        id={`cotacao-prazo-${item.codigo}`}
                        className="cotacao-input"
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        value={v.prazoDias}
                        maxLength={4}
                        onChange={(e) => alterar(item.codigo, "prazoDias", e.target.value)}
                      />
                    </div>
                    <div className="cotacao-campo">
                      <label className="cotacao-label" htmlFor={`cotacao-obs-${item.codigo}`}>
                        Observação <span className="cotacao-opcional">opcional</span>
                      </label>
                      <input
                        id={`cotacao-obs-${item.codigo}`}
                        className="cotacao-input"
                        type="text"
                        autoComplete="off"
                        value={v.observacao}
                        maxLength={500}
                        onChange={(e) => alterar(item.codigo, "observacao", e.target.value)}
                      />
                    </div>
                  </div>
                </section>
              );
            })}

            {erroGeral && (
              <div className="cotacao-alerta" role="alert">
                {erroGeral}
              </div>
            )}

            <button type="submit" className="cotacao-botao" disabled={enviando} aria-busy={enviando}>
              {enviando && <span className="cotacao-spinner" aria-hidden="true" />}
              {enviando ? "Enviando..." : "Enviar preços"}
            </button>
          </form>
        )}

        {fase.tipo === "ENVIADA" && (
          <section className="cotacao-card" aria-labelledby="cotacao-enviada">
            <h1 id="cotacao-enviada" ref={tituloEnviadoRef} tabIndex={-1} className="cotacao-titulo">
              Preços enviados
            </h1>
            <p className="cotacao-texto">{textoSalvo(dataLimiteTexto(fase.expiraEm))}</p>
            <p className="cotacao-texto">Obrigado, {fase.fornecedorNome}.</p>
            <button
              type="button"
              className="cotacao-botao cotacao-botao-sec"
              onClick={() => setFase({ tipo: "ABERTA", numero: fase.numero, fornecedorNome: fase.fornecedorNome, expiraEm: fase.expiraEm, itens: fase.itens })}
            >
              Corrigir preços
            </button>
          </section>
        )}

        {fase.tipo === "INDISPONIVEL" && (
          <section className="cotacao-card" aria-labelledby="cotacao-indisponivel">
            <h1 id="cotacao-indisponivel" className="cotacao-titulo">
              Link indisponível
            </h1>
            <p className="cotacao-texto">{TEXTO_INDISPONIVEL}</p>
            <PublicContato whatsapp={empresa.whatsapp} telefones={empresa.telefones} />
          </section>
        )}

        {fase.tipo === "ERRO" && (
          <section className="cotacao-card" aria-labelledby="cotacao-erro">
            <h1 id="cotacao-erro" className="cotacao-titulo">
              Não foi possível abrir a cotação
            </h1>
            <p className="cotacao-texto">{TEXTO_ERRO_CARREGAMENTO}</p>
            <PublicContato whatsapp={empresa.whatsapp} telefones={empresa.telefones} />
          </section>
        )}
      </div>
    </PublicShell>
  );
}
