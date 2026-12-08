"use client";

import { useState } from "react";
import { baixarArquivo } from "../_shared/download";
import { useCotacao } from "./cotacao-contexto";

/**
 * Passo 1 da etapa Respostas (D-03, D-04, D-17): baixa o modelo CSV (todos os fornecedores ou um) e a planilha .xlsx
 * de UM fornecedor. Os arquivos sao gerados pelo servidor; o navegador so dispara o download. Todo texto da API e
 * renderizado como texto React.
 */
export default function ModelosPainel() {
  const { cotacao } = useCotacao();
  const [baixando, setBaixando] = useState<string | null>(null);
  const [erro, setErro] = useState("");

  if (!cotacao) return null;
  const cotacaoId = cotacao.id;
  const semItens = cotacao.itens.length === 0;
  const semFornecedores = cotacao.fornecedores.length === 0;
  const motivo = semItens
    ? "Adicione itens à cotação para baixar os modelos."
    : semFornecedores
      ? "Adicione fornecedores à cotação para baixar os modelos."
      : "";
  const bloqueado = motivo !== "";

  async function baixar(chave: string, caminho: string, nomePadrao: string) {
    if (baixando) return;
    setBaixando(chave);
    setErro("");
    try {
      const r = await baixarArquivo(caminho, nomePadrao);
      if (!r.ok) setErro(r.erro);
    } finally {
      setBaixando(null);
    }
  }

  return (
    <div className="pa-card mb-3">
      <div className="pa-card-header">
        <span className="fw-semibold">1. Exportar a lista</span>
      </div>
      <div className="pa-card-body">
        <ol className="small text-muted ps-3 mb-3">
          <li>Baixe o CSV (todos os fornecedores) ou a planilha de um fornecedor.</li>
          <li>Entregue o arquivo e as respostas dos fornecedores ao seu assistente de IA para preencher os preços.</li>
          <li>Importe o arquivo preenchido no passo 2. Tudo entra como pendente até você revisar.</li>
        </ol>

        <div className="d-flex flex-wrap gap-2 mb-2">
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={bloqueado || baixando !== null}
            onClick={() => void baixar("todos", `/${cotacaoId}/modelo-csv`, "cotacao-modelo.csv")}
          >
            {baixando === "todos" ? "Baixando..." : "Baixar CSV (todos os fornecedores)"}
          </button>
        </div>

        {!bloqueado ? (
          <div className="table-responsive">
            <table className="pa-table">
              <thead>
                <tr>
                  <th>Fornecedor</th>
                  <th>Arquivos do fornecedor</th>
                </tr>
              </thead>
              <tbody>
                {cotacao.fornecedores.map((f) => (
                  <tr key={f.id}>
                    <td>
                      <span className="fw-semibold text-nowrap">{f.codigo}</span> {f.nome}
                    </td>
                    <td>
                      <div className="d-flex flex-wrap gap-1">
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary"
                          aria-label={`Baixar CSV de ${f.nome}`}
                          disabled={baixando !== null}
                          onClick={() =>
                            void baixar(`csv-${f.codigo}`, `/${cotacaoId}/modelo-csv?fornecedor=${encodeURIComponent(f.codigo)}`, `cotacao-${f.codigo}.csv`)
                          }
                        >
                          {baixando === `csv-${f.codigo}` ? "Baixando..." : "CSV"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary"
                          aria-label={`Baixar planilha de ${f.nome}`}
                          disabled={baixando !== null}
                          onClick={() =>
                            void baixar(`xlsx-${f.codigo}`, `/${cotacaoId}/modelo-xlsx?fornecedor=${encodeURIComponent(f.codigo)}`, `cotacao-${f.codigo}.xlsx`)
                          }
                        >
                          {baixando === `xlsx-${f.codigo}` ? "Baixando..." : "Planilha (.xlsx)"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="small text-muted">{motivo}</div>
        )}

        {erro ? (
          <div className="small mt-2" role="alert" style={{ color: "var(--pa-danger-text)" }}>
            {erro}
          </div>
        ) : null}
      </div>
    </div>
  );
}
