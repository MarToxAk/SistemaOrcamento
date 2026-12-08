"use client";

import { useId, useRef, useState } from "react";
import { chamarApi } from "../_shared/api";
import { lerArquivoImportacao, validarArquivo } from "../_shared/arquivo";
import { mensagemDoErro } from "../_shared/regras";
import type { ResumoImportacao } from "../_shared/tipos-respostas";
import { useCotacao } from "./cotacao-contexto";

const LIMITE_ERROS_NA_TELA = 100;

/** Tamanho em texto (so divisao de bytes para exibir; nenhum dinheiro). */
function tamanhoTexto(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  return `${Math.ceil(bytes / 1024)} KB`;
}

export interface ImportarPainelProps {
  /** Busca os payloads da pagina de novo depois de uma importacao. */
  onRecarregar: () => Promise<void>;
}

/**
 * Passo 2 da etapa Respostas (D-03, D-17): importa o CSV ou o .xlsx preenchido. O CSV e decodificado no navegador
 * (UTF-8 com recuo para Windows-1252) e enviado como texto; o .xlsx vai em base64. Nenhuma regra de conteudo mora
 * aqui: o servidor valida e devolve o resumo e cada erro com o numero da linha. Tudo importado entra PENDENTE.
 */
export default function ImportarPainel({ onRecarregar }: ImportarPainelProps) {
  const { cotacao } = useCotacao();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erro, setErro] = useState("");
  const [importando, setImportando] = useState(false);
  const [resumo, setResumo] = useState<ResumoImportacao | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const baseId = useId();

  if (!cotacao) return null;
  const cotacaoId = cotacao.id;
  const aceitaImportacao = cotacao.status === "RASCUNHO" || cotacao.status === "ABERTA";

  function escolher(novo: File | undefined) {
    setResumo(null);
    setErro("");
    if (!novo) {
      setArquivo(null);
      return;
    }
    const validacao = validarArquivo({ nome: novo.name, tamanho: novo.size });
    if (!validacao.ok) {
      setErro(validacao.erro);
      setArquivo(null);
      if (entrada.current) entrada.current.value = "";
      return;
    }
    setArquivo(novo);
  }

  async function importar() {
    if (!arquivo || importando) return;
    setErro("");
    setResumo(null);
    setImportando(true);
    try {
      const leitura = await lerArquivoImportacao(arquivo);
      if (!leitura.ok) {
        setErro(leitura.erro);
        return;
      }
      const corpo =
        leitura.formato === "csv"
          ? { tipo: "fornecedor", formato: "csv", arquivoNome: leitura.arquivoNome, texto: leitura.texto }
          : { tipo: "fornecedor", formato: "xlsx", arquivoNome: leitura.arquivoNome, conteudoBase64: leitura.conteudoBase64 };
      const r = await chamarApi<ResumoImportacao>(`/${cotacaoId}/importar`, { method: "POST", json: corpo });
      if (!r.ok || !r.dados) {
        setErro(mensagemDoErro(r.dados, "Não foi possível importar o arquivo."));
        return;
      }
      setResumo(r.dados);
      setArquivo(null);
      if (entrada.current) entrada.current.value = "";
      await onRecarregar();
    } catch {
      setErro("Não foi possível importar o arquivo.");
    } finally {
      setImportando(false);
    }
  }

  return (
    <div className="pa-card mb-3">
      <div className="pa-card-header">
        <span className="fw-semibold">2. Importar respostas</span>
      </div>
      <div className="pa-card-body">
        {!aceitaImportacao ? (
          <div className="small text-muted">Esta cotação não aceita mais importação de respostas.</div>
        ) : (
          <>
            <div className="d-flex flex-wrap align-items-end gap-2 mb-2">
              <div>
                <label className="form-label small text-muted mb-1" htmlFor={`${baseId}-arquivo`}>
                  Arquivo preenchido (.csv ou .xlsx)
                </label>
                <input
                  ref={entrada}
                  id={`${baseId}-arquivo`}
                  type="file"
                  accept=".csv,.xlsx"
                  className="form-control form-control-sm"
                  disabled={importando}
                  onChange={(e) => escolher(e.target.files?.[0])}
                />
              </div>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={!arquivo || importando}
                onClick={() => void importar()}
              >
                {importando ? "Importando..." : "Importar"}
              </button>
            </div>
            {arquivo ? (
              <div className="small text-muted mb-2">
                {arquivo.name} ({tamanhoTexto(arquivo.size)})
              </div>
            ) : null}
          </>
        )}

        {erro ? (
          <div className="small mb-2" role="alert" style={{ color: "var(--pa-danger-text)" }}>
            {erro}
          </div>
        ) : null}

        {resumo ? (
          <div className="mt-2" role="status">
            <div className="small">
              {resumo.linhasLidas} linha(s) lida(s), {resumo.linhasGravadas} gravada(s), {resumo.linhasMantidas}{" "}
              mantida(s), {resumo.semPreco} sem preço.
            </div>
            {resumo.avisos.map((texto, i) => (
              <div key={`aviso-${i}`} className="small text-muted">
                {texto}
              </div>
            ))}
            {resumo.errosTotal > 0 ? (
              <div className="mt-2">
                <div className="small fw-semibold" style={{ color: "var(--pa-danger-text)" }}>
                  {resumo.errosTotal} linha(s) com erro
                  {resumo.errosTotal > LIMITE_ERROS_NA_TELA ? ` (mostrando as ${LIMITE_ERROS_NA_TELA} primeiras)` : ""}
                </div>
                <div className="table-responsive">
                  <table className="pa-table">
                    <thead>
                      <tr>
                        <th>Linha</th>
                        <th>Problema</th>
                      </tr>
                    </thead>
                    <tbody>
                      {resumo.erros.slice(0, LIMITE_ERROS_NA_TELA).map((e, i) => (
                        <tr key={`${e.linha}-${i}`}>
                          <td className="text-nowrap">{e.linha}</td>
                          <td>{e.mensagem}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
