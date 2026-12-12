"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatBRL } from "../contas-receber/_shared/formatadores";
import { lerData, lerOpcao, lerTexto } from "../contas-receber/_shared/filtros-url";
import { baixarArquivo, formatarDataEmissao } from "../contas-receber/_shared/notas-util";
import { useFiltrosUrl } from "../contas-receber/_shared/use-filtros-url";
import ManifestacaoDialogo from "./manifestacao-dialogo";
import {
  LIMITE_NOTAS_ZIP_ENTRADA,
  OPCOES_MANIFESTACAO,
  acoesManifestacao,
  montarPayloadZipEntrada,
  montarQueryEntradas,
  nomePadraoEntrada,
  normalizarRespostaEntradas,
  podeBaixarEntrada,
  situacaoEntrada,
  type NotaEntradaItem,
  type RespostaEntradas,
  type TipoManifestacao,
} from "./notas-entrada-util";

type TipoEntrada = "" | "nfse" | "nfe";
const TIPOS_ENTRADA: readonly TipoEntrada[] = ["", "nfse", "nfe"];

const OPCOES_TIPO: Array<{ valor: TipoEntrada; rotulo: string }> = [
  { valor: "", rotulo: "Todas" },
  { valor: "nfse", rotulo: "NFS-e" },
  { valor: "nfe", rotulo: "NF-e" },
];

const TITLE_SEM_XML = "Somente o resumo da nota foi recebido; o XML completo ainda não está disponível.";
const FRASE_LIMITE = "Mostrando as notas mais recentes. Use o período para ver outras.";

/** CPF/CNPJ formatado apenas como texto; qualquer outro tamanho volta como veio. */
function formatarDocumento(doc: string | null): string {
  if (!doc) return "";
  const d = doc.replace(/\D/g, "");
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return doc;
}

/** Filtros (tipo, periodo, busca, canceladas) ficam na URL; a lista e somente leitura. */
export default function NotasEntradaLista() {
  const { obter, definir } = useFiltrosUrl();
  const tipo = lerOpcao(obter("tipo"), TIPOS_ENTRADA, "");
  const de = lerData(obter("de"));
  const ate = lerData(obter("ate"));
  const busca = lerTexto(obter("busca"), 60);
  const canceladas = obter("canceladas") === "true";

  // A busca e digitada localmente e gravada na URL com atraso, para nao perder letras a cada router.replace.
  const [buscaDigitada, setBuscaDigitada] = useState(busca);
  const buscaGravada = useRef(busca);
  const definirRef = useRef(definir);
  definirRef.current = definir;

  useEffect(() => {
    if (busca !== buscaGravada.current) {
      buscaGravada.current = busca;
      setBuscaDigitada(busca);
    }
  }, [busca]);

  useEffect(() => {
    const alvo = lerTexto(buscaDigitada, 60);
    if (alvo === buscaGravada.current) return;
    const timer = setTimeout(() => {
      buscaGravada.current = alvo;
      definirRef.current({ busca: alvo || null });
    }, 300);
    return () => clearTimeout(timer);
  }, [buscaDigitada]);

  const [dados, setDados] = useState<RespostaEntradas | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [baixando, setBaixando] = useState<string | null>(null);
  const [erroDownload, setErroDownload] = useState("");
  const [selecionadas, setSelecionadas] = useState<Set<number>>(new Set());
  const [manifestando, setManifestando] = useState<{ item: NotaEntradaItem; tipo: TipoManifestacao } | null>(null);
  const requisicao = useRef(0);

  const carregar = useCallback(async () => {
    const minha = ++requisicao.current;
    setCarregando(true);
    setErro("");
    try {
      const query = montarQueryEntradas({ tipo, de, ate, busca, canceladas });
      const res = await fetch(`/api/cobranca/notas-entrada${query ? `?${query}` : ""}`, { cache: "no-store" });
      const corpo: unknown = await res.json().catch(() => null);
      if (minha !== requisicao.current) return;
      if (!res.ok) {
        const o = corpo && typeof corpo === "object" ? (corpo as { error?: unknown; message?: unknown }) : {};
        const mensagem =
          typeof o.error === "string" && o.error.trim()
            ? o.error
            : typeof o.message === "string" && o.message.trim()
              ? o.message
              : "Não foi possível carregar as notas de entrada.";
        setErro(mensagem);
        return;
      }
      setDados(normalizarRespostaEntradas(corpo));
    } catch {
      if (minha !== requisicao.current) return;
      setErro("Não foi possível carregar as notas de entrada.");
    } finally {
      if (minha === requisicao.current) setCarregando(false);
    }
  }, [tipo, de, ate, busca, canceladas]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function baixar(item: NotaEntradaItem, arquivo: "xml" | "pdf") {
    if (baixando) return;
    setBaixando(`${arquivo}:${item.id}`);
    setErroDownload("");
    const resultado = await baixarArquivo(
      `/api/cobranca/notas-entrada/${item.id}/${arquivo}`,
      { cache: "no-store" },
      nomePadraoEntrada(item, arquivo),
    );
    if (!resultado.ok) setErroDownload(resultado.mensagem);
    setBaixando(null);
  }

  function alternarNota(id: number) {
    setSelecionadas((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  async function baixarSelecionadas() {
    if (baixando || idsSelecionados.length === 0 || acimaDoLimite) return;
    setBaixando("zip:lote");
    setErroDownload("");
    const resultado = await baixarArquivo(
      "/api/cobranca/notas-entrada/zip",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(montarPayloadZipEntrada(idsSelecionados)),
        cache: "no-store",
      },
      "notas-entrada.zip",
    );
    if (!resultado.ok) setErroDownload(resultado.mensagem);
    setBaixando(null);
  }

  function limparFiltros() {
    buscaGravada.current = "";
    setBuscaDigitada("");
    definir({ tipo: null, de: null, ate: null, busca: null, canceladas: null });
  }

  const temFiltro = tipo !== "" || de !== "" || ate !== "" || busca !== "" || buscaDigitada !== "" || canceladas;
  const itens = dados?.itens ?? [];
  const ocupado = baixando !== null;
  const lojaManifestacao = dados?.manifestacao ?? { disponivel: false, motivo: "Manifestação indisponível.", ambiente: null };
  const algumBotao = itens.some((i) => acoesManifestacao(i, lojaManifestacao).botoes);
  // A selecao so vale para as notas da lista carregada (trocar o filtro nao deixa ids invisiveis marcados).
  const idsSelecionados = itens.filter((i) => selecionadas.has(i.id)).map((i) => i.id);
  const todasSelecionadas = itens.length > 0 && idsSelecionados.length === itens.length;
  const acimaDoLimite = idsSelecionados.length > LIMITE_NOTAS_ZIP_ENTRADA;

  return (
    <>
      <div className="pa-card mb-3">
        <div className="pa-filtros">
          <div className="pa-filtro">
            <span className="pa-filtro-rotulo">Tipo</span>
            <div className="pa-seg">
              {OPCOES_TIPO.map((opt) => (
                <button
                  key={opt.valor || "todas"}
                  type="button"
                  className={`pa-seg-btn${tipo === opt.valor ? " pa-seg-btn-active" : ""}`}
                  onClick={() => definir({ tipo: opt.valor || null })}
                >
                  {opt.rotulo}
                </button>
              ))}
            </div>
          </div>
          <div className="pa-filtro">
            <label className="pa-filtro-rotulo" htmlFor="filtro-entrada-de">
              Emissão De
            </label>
            <input
              id="filtro-entrada-de"
              type="date"
              className="form-control form-control-sm"
              value={de}
              onChange={(e) => definir({ de: lerData(e.target.value) || null })}
            />
          </div>
          <div className="pa-filtro">
            <label className="pa-filtro-rotulo" htmlFor="filtro-entrada-ate">
              Até
            </label>
            <input
              id="filtro-entrada-ate"
              type="date"
              className="form-control form-control-sm"
              value={ate}
              onChange={(e) => definir({ ate: lerData(e.target.value) || null })}
            />
          </div>
          <div className="pa-filtro pa-filtro-busca">
            <label className="pa-filtro-rotulo" htmlFor="filtro-entrada-busca">
              Buscar Emitente ou Número
            </label>
            <input
              id="filtro-entrada-busca"
              type="search"
              className="form-control form-control-sm"
              placeholder="Nome, documento ou número da nota"
              maxLength={60}
              value={buscaDigitada}
              onChange={(e) => setBuscaDigitada(e.target.value)}
            />
          </div>
          <div className="pa-filtro">
            <span className="pa-filtro-rotulo">Situação</span>
            <div className="form-check mb-0">
              <input
                id="filtro-entrada-canceladas"
                type="checkbox"
                className="form-check-input"
                checked={canceladas}
                onChange={(e) => definir({ canceladas: e.target.checked ? "true" : null })}
              />
              <label className="form-check-label small" htmlFor="filtro-entrada-canceladas">
                Mostrar canceladas
              </label>
            </div>
          </div>
          <div className="pa-filtro pa-filtro-limpar">
            <button
              type="button"
              className="pa-link-btn bg-transparent text-nowrap"
              onClick={limparFiltros}
              disabled={!temFiltro}
            >
              Limpar Filtros
            </button>
          </div>
        </div>
      </div>

      {erroDownload && (
        <div role="alert" className="alert alert-warning small py-2">
          {erroDownload}
        </div>
      )}

      {carregando ? (
        <div className="pa-card">
          <div className="text-center py-4">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">Carregando...</span>
            </div>
          </div>
        </div>
      ) : erro ? (
        <div className="pa-card">
          <div className="pa-empty pa-empty-erro" role="alert">
            <span>{erro}</span>
            <button type="button" className="pa-link-btn bg-transparent mt-2" onClick={() => void carregar()}>
              Atualizar
            </button>
          </div>
        </div>
      ) : (
        <>
          {dados?.truncado && <div className="alert alert-info small py-2">{FRASE_LIMITE}</div>}
          {algumBotao && !lojaManifestacao.disponivel && (
            <div className="alert alert-info small py-2">{lojaManifestacao.motivo}</div>
          )}
          {algumBotao && lojaManifestacao.disponivel && lojaManifestacao.ambiente === "homologacao" && (
            <div className="alert alert-warning small py-2">
              Ambiente de homologação da SEFAZ: as respostas enviadas aqui não valem como manifestação real.
            </div>
          )}
          <div className="pa-card">
            <div className="pa-card-header">
              <div>
                <strong>Notas de Entrada</strong>
                <span className="pa-card-header-count">({dados?.total ?? 0})</span>
              </div>
            </div>
            <div className="pa-card-body pa-card-body-flush" style={{ overflowX: "auto" }}>
              {itens.length === 0 ? (
                <div className="pa-empty">
                  <span>Nenhuma nota de entrada encontrada.</span>
                </div>
              ) : (
                <table className="pa-table">
                  <thead>
                    <tr>
                      <th style={{ width: "2rem" }}>
                        <input
                          type="checkbox"
                          className="form-check-input"
                          aria-label="Selecionar todas as notas da lista"
                          checked={todasSelecionadas}
                          disabled={ocupado}
                          onChange={(e) => setSelecionadas(e.target.checked ? new Set(itens.map((i) => i.id)) : new Set())}
                        />
                      </th>
                      <th>Tipo</th>
                      <th>Nº</th>
                      <th>Emitente</th>
                      <th>Emissão</th>
                      <th>Valor</th>
                      <th>Situação</th>
                      <th>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {itens.map((item) => {
                      const podeBaixar = podeBaixarEntrada(item);
                      const situacoes = situacaoEntrada(item);
                      const acoes = acoesManifestacao(item, lojaManifestacao);
                      const selos = acoes.selo && item.manifestacaoStatus === "enviando" ? [...situacoes, acoes.selo] : situacoes;
                      return (
                        <tr key={item.id}>
                          <td>
                            <input
                              type="checkbox"
                              className="form-check-input"
                              aria-label={`Selecionar ${item.tipo === "nfe" ? "NF-e" : "NFS-e"} ${item.numero ?? item.id}`}
                              checked={selecionadas.has(item.id)}
                              disabled={ocupado}
                              onChange={() => alternarNota(item.id)}
                            />
                          </td>
                          <td>
                            <span className="pa-pill pa-pill-secondary">{item.tipo === "nfe" ? "NF-e" : "NFS-e"}</span>
                          </td>
                          <td className="small text-nowrap">{item.numero ?? "—"}</td>
                          <td className="small">
                            <div>{item.emitenteNome ?? "—"}</div>
                            {item.emitenteDocumento && (
                              <div className="text-muted">{formatarDocumento(item.emitenteDocumento)}</div>
                            )}
                          </td>
                          <td className="small text-nowrap">{formatarDataEmissao(item.dataEmissao)}</td>
                          <td className="small text-nowrap">{item.valorTotal == null ? "—" : formatBRL(item.valorTotal)}</td>
                          <td className="small">
                            {selos.length === 0
                              ? "—"
                              : selos.map((s) => (
                                  <span key={s.rotulo} className={`pa-pill ${s.classe} me-1`}>
                                    {s.rotulo}
                                  </span>
                                ))}
                          </td>
                          <td>
                            <div className="d-flex flex-wrap gap-1">
                              <button
                                type="button"
                                className="pa-link-btn bg-transparent text-nowrap"
                                disabled={ocupado || !podeBaixar}
                                title={podeBaixar ? "Baixar o XML da nota" : TITLE_SEM_XML}
                                onClick={() => void baixar(item, "xml")}
                              >
                                <i className="bi bi-filetype-xml me-1" />
                                {baixando === `xml:${item.id}` ? "Baixando..." : "XML"}
                              </button>
                              <button
                                type="button"
                                className="pa-link-btn bg-transparent text-nowrap"
                                disabled={ocupado || !podeBaixar}
                                title={podeBaixar ? "Baixar o PDF da nota" : TITLE_SEM_XML}
                                onClick={() => void baixar(item, "pdf")}
                              >
                                <i className="bi bi-file-earmark-pdf me-1" />
                                {baixando === `pdf:${item.id}` ? "Baixando..." : "PDF"}
                              </button>
                            </div>
                            {acoes.botoes && (
                              <div className="mt-1">
                                <div className="d-flex flex-wrap gap-1" role="group" aria-label="Manifestação do destinatário">
                                  {OPCOES_MANIFESTACAO.map((opcao) => (
                                    <button
                                      key={opcao.tipo}
                                      type="button"
                                      className="btn btn-sm btn-outline-secondary py-0 text-nowrap"
                                      disabled={ocupado || !acoes.habilitado}
                                      title={acoes.habilitado ? `Responder à SEFAZ: ${opcao.rotulo}` : (acoes.motivo ?? undefined)}
                                      onClick={() => setManifestando({ item, tipo: opcao.tipo })}
                                    >
                                      {opcao.rotulo}
                                    </button>
                                  ))}
                                </div>
                                {acoes.ultimoErro && (
                                  <div className="small text-danger mt-1">Última resposta da SEFAZ: {acoes.ultimoErro}</div>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {idsSelecionados.length > 0 && (
            <div className="pa-actionbar d-flex align-items-center gap-3 flex-wrap">
              <span className="small fw-semibold">{idsSelecionados.length} nota(s) selecionada(s)</span>
              <button
                type="button"
                className="pa-btn-accent"
                disabled={ocupado || acimaDoLimite}
                onClick={() => void baixarSelecionadas()}
              >
                <i className="bi bi-file-earmark-zip me-1" />
                {baixando === "zip:lote" ? "Baixando..." : "Baixar Selecionadas (ZIP)"}
              </button>
              <button
                type="button"
                className="pa-link-btn bg-transparent"
                disabled={ocupado}
                onClick={() => setSelecionadas(new Set())}
              >
                Limpar Seleção
              </button>
              {acimaDoLimite && (
                <span className="small text-danger" role="alert">
                  Selecione no máximo {LIMITE_NOTAS_ZIP_ENTRADA} notas por arquivo ZIP.
                </span>
              )}
            </div>
          )}
        </>
      )}

      {manifestando && (
        <ManifestacaoDialogo
          item={manifestando.item}
          tipo={manifestando.tipo}
          ambiente={lojaManifestacao.ambiente}
          onFechar={() => setManifestando(null)}
          onConcluida={() => {
            setManifestando(null);
            void carregar();
          }}
        />
      )}

      <style>{`
        .pa-filtros {
          display: flex;
          flex-wrap: wrap;
          align-items: flex-end;
          gap: 0.75rem 1rem;
          padding: 0.8rem 1.1rem;
        }
        .pa-filtro { display: flex; flex-direction: column; gap: 0.2rem; }
        .pa-filtro-rotulo { color: var(--pa-text-muted); font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; margin: 0; }
        .pa-filtro-busca { flex: 1 1 14rem; min-width: 12rem; }
        .pa-filtro-limpar { margin-left: auto; }
      `}</style>
    </>
  );
}
