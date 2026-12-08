"use client";

import { useEffect, useRef, useState } from "react";
import { chamarApi } from "../_shared/api";
import { dataCurta, formatarDocumentoTexto, mensagemDoErro } from "../_shared/regras";
import type { SugestaoFornecedor } from "../_shared/tipos";
import { useCotacao } from "./cotacao-contexto";
import type { PreenchimentoFornecedor } from "./fornecedor-form";

/** Corpo de GET /api/cotacoes/:id/sugestoes-fornecedores. */
interface RespostaSugestoes {
  cotacaoId: string;
  totalItens: number;
  fornecedores: Array<SugestaoFornecedor & { fontes?: string[] }>;
  athosIndisponivel: boolean;
}

interface Props {
  /** Abre o formulario de fornecedor ja preenchido: o operador confirma ou edita antes de adicionar (D-12). */
  onEscolher: (dados: PreenchimentoFornecedor) => void;
}

/** A ultima compra chega como dia puro (AAAA-MM-DD): formata sem passar pelo fuso para nao recuar um dia. */
function diaDaCompra(valor: string | null | undefined): string {
  if (!valor) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return dataCurta(valor).split(" ")[0] ?? "";
}

function rotuloFonte(fonte: string): string {
  return fonte === "athos" ? "Athos" : fonte === "nfe" ? "NF-e" : fonte;
}

/**
 * "Sugerir fornecedores": lista, em ordem, quem ja vendeu os itens da cotacao (historico do Athos e linhas de NF-e).
 * E so uma sugestao: "Adicionar" abre o mesmo formulario de fornecedor, preenchido, e nada entra na cotacao sem a
 * confirmacao do operador. Todo texto vindo da API e renderizado como texto React.
 */
export default function SugestoesPainel({ onEscolher }: Props) {
  const { cotacao } = useCotacao();
  const [aberto, setAberto] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [resposta, setResposta] = useState<RespostaSugestoes | null>(null);
  const requisicao = useRef(0);

  const cotacaoId = cotacao?.id ?? null;
  const totalFornecedores = cotacao?.fornecedores.length ?? 0;
  const algumItemNoAthos = (cotacao?.itens ?? []).some((i) => i.idprodutoAthos !== null);

  async function buscar() {
    if (!cotacaoId) return;
    const minha = ++requisicao.current;
    setCarregando(true);
    setErro("");
    try {
      const r = await chamarApi<RespostaSugestoes>(`/${cotacaoId}/sugestoes-fornecedores`);
      if (minha !== requisicao.current) return;
      if (!r.ok || !r.dados || !Array.isArray(r.dados.fornecedores)) {
        setResposta(null);
        setErro(mensagemDoErro(r.dados, "Não foi possível buscar sugestões de fornecedores."));
      } else {
        setResposta(r.dados);
      }
    } catch {
      if (minha !== requisicao.current) return;
      setResposta(null);
      setErro("Não foi possível buscar sugestões de fornecedores.");
    } finally {
      if (minha === requisicao.current) setCarregando(false);
    }
  }

  // Depois de adicionar (ou remover) um fornecedor a lista aberta e lida de novo, para o "Já na cotação" acompanhar.
  useEffect(() => {
    if (aberto) void buscar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalFornecedores]);

  function alternar() {
    if (aberto) {
      requisicao.current++;
      setAberto(false);
      setCarregando(false);
      return;
    }
    setAberto(true);
    void buscar();
  }

  function escolher(s: SugestaoFornecedor) {
    onEscolher({
      origem: s.origem,
      registroId: s.registroId,
      idfornecedorAthos: s.idfornecedorAthos,
      documento: s.documento,
      nome: s.nome ?? "",
      whatsapp: s.whatsapp,
      email: s.email,
    });
  }

  return (
    <div>
      <button
        type="button"
        className="btn btn-sm btn-outline-primary"
        aria-expanded={aberto}
        disabled={carregando}
        onClick={alternar}
      >
        {carregando ? "Buscando..." : aberto ? "Ocultar sugestões" : "Sugerir fornecedores"}
      </button>

      {aberto ? (
        <div className="mt-2" aria-live="polite">
          {erro ? (
            <div className="small" role="alert" style={{ color: "var(--pa-danger-text)" }}>
              {erro}
            </div>
          ) : null}

          {resposta ? (
            <>
              {resposta.athosIndisponivel ? (
                <div className="alert alert-warning small py-2 mb-2">
                  O Athos não respondeu agora: as sugestões abaixo vêm só das notas fiscais (NF-e).
                </div>
              ) : !algumItemNoAthos && resposta.totalItens > 0 ? (
                <div className="alert alert-info small py-2 mb-2">
                  Nenhum item está associado a um produto do Athos, então o histórico de compras do Athos não foi consultado.
                </div>
              ) : null}

              {resposta.totalItens === 0 ? (
                <div className="small text-muted">Adicione itens à cotação para receber sugestões.</div>
              ) : resposta.fornecedores.length === 0 ? (
                <div className="small text-muted">Nenhum fornecedor com compras desses itens foi encontrado.</div>
              ) : (
                <ul className="list-group">
                  {resposta.fornecedores.map((s) => {
                    const fontes = Array.isArray(s.fontes) ? s.fontes : [];
                    const ultima = diaDaCompra(s.ultimaCompra);
                    const nome = s.nome ?? "(sem nome)";
                    return (
                      <li key={s.chave} className="list-group-item d-flex flex-wrap align-items-center gap-2">
                        <div className="flex-grow-1" style={{ minWidth: 220 }}>
                          <div className="fw-semibold">{nome}</div>
                          <div className="small text-muted">
                            {s.documento ? formatarDocumentoTexto(s.documento) : "Sem documento"}
                            {ultima ? ` · Última compra: ${ultima}` : ""}
                          </div>
                          <div className="small text-muted">
                            {s.itensCobertos} de {s.totalItens} itens
                            {s.itens.length > 0 ? ` (${s.itens.join(", ")})` : ""}
                          </div>
                        </div>
                        <div className="d-flex flex-wrap gap-1">
                          {fontes.map((f) => (
                            <span key={f} className={`pa-pill pa-pill-${f === "athos" ? "info" : "secondary"}`}>
                              {rotuloFonte(f)}
                            </span>
                          ))}
                        </div>
                        {s.jaNaCotacao ? (
                          <span className="pa-pill pa-pill-success">Já na cotação</span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-primary"
                            aria-label={`Adicionar ${nome} à cotação`}
                            onClick={() => escolher(s)}
                          >
                            Adicionar
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
