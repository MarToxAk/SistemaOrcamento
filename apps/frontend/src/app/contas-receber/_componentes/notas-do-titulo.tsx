"use client";

import { useState } from "react";

import type { NfeDoTitulo, NfseDoTitulo } from "../_shared/notas-titulo-util";
import { baixarArquivo, formatarDataEmissao, rotuloModeloNota, xmlIndisponivel } from "../_shared/notas-util";

interface ListaNotasDoTituloProps {
  nfe: NfeDoTitulo[];
  nfse: NfseDoTitulo[];
}

/** Lista compacta das notas (NF-e/NFC-e e NFS-e) de um titulo ou boleto, com download de PDF e XML (Fase 59, D-02, D-07). */
export default function ListaNotasDoTitulo({ nfe, nfse }: ListaNotasDoTituloProps) {
  const [baixando, setBaixando] = useState<string | null>(null);
  const [status, setStatus] = useState<{ tipo: "sucesso" | "erro"; texto: string } | null>(null);
  const [xmlSemArquivo, setXmlSemArquivo] = useState<ReadonlySet<string>>(new Set());

  if (nfe.length === 0 && nfse.length === 0) return null;

  async function executar(chave: string, url: string, nomePadrao: string, rotulo: string, chaveXml?: string) {
    if (baixando !== null) return;
    setBaixando(chave);
    setStatus(null);
    const resultado = await baixarArquivo(url, undefined, nomePadrao);
    if (resultado.ok) {
      setStatus({ tipo: "sucesso", texto: `${rotulo} baixado: ${resultado.nome}` });
    } else {
      if (chaveXml && xmlIndisponivel(resultado.status, resultado.mensagem)) {
        setXmlSemArquivo((prev) => new Set(prev).add(chaveXml));
      }
      setStatus({ tipo: "erro", texto: resultado.mensagem });
    }
    setBaixando(null);
  }

  const ocupado = baixando !== null;

  return (
    <div className="small">
      {nfe.map((nota) => {
        const chaveXml = `nfe:${nota.idnota}`;
        const semXml = !nota.temXml || xmlSemArquivo.has(chaveXml);
        const numero = nota.numero ?? String(nota.idnota);
        return (
          <div key={chaveXml} className="d-flex flex-wrap align-items-center gap-1 mb-1">
            <span className="fw-semibold">
              {rotuloModeloNota(nota.modelo)} {nota.numero ? numero : `#${nota.idnota}`}
            </span>
            <span className="text-muted">{formatarDataEmissao(nota.dataEmissao)}</span>
            {nota.cancelada && <span className="pa-pill pa-pill-danger">Cancelada</span>}
            <button
              type="button"
              className="pa-link-btn bg-transparent text-nowrap"
              disabled={ocupado || semXml}
              title={semXml ? "XML indisponível" : "Baixar o DANFE (PDF) da nota"}
              onClick={() =>
                void executar(
                  `pdf:${chaveXml}`,
                  `/api/cobranca/nfe/${nota.idnota}/danfe`,
                  `NF-e-${numero}.pdf`,
                  "PDF",
                )
              }
            >
              <i className="bi bi-file-earmark-pdf me-1" />
              {baixando === `pdf:${chaveXml}` ? "Baixando..." : "PDF"}
            </button>
            <button
              type="button"
              className="pa-link-btn bg-transparent text-nowrap"
              disabled={ocupado || semXml}
              title={semXml ? "XML indisponível" : "Baixar o XML da nota"}
              onClick={() =>
                void executar(
                  `xml:${chaveXml}`,
                  `/api/cobranca/nfe/${nota.idnota}/xml`,
                  `NF-e-${numero}.xml`,
                  "XML",
                  chaveXml,
                )
              }
            >
              <i className="bi bi-filetype-xml me-1" />
              {baixando === `xml:${chaveXml}` ? "Baixando..." : "XML"}
            </button>
          </div>
        );
      })}
      {nfse.map((nota) => {
        const chaveXml = `nfse:${nota.id}`;
        const semXml = nota.xml === "indisponivel" || xmlSemArquivo.has(chaveXml);
        return (
          <div key={chaveXml} className="d-flex flex-wrap align-items-center gap-1 mb-1">
            <span className="fw-semibold">NFS-e {nota.numero || `#${nota.id}`}</span>
            <span className="text-muted">{formatarDataEmissao(nota.dataEmissao)}</span>
            <button
              type="button"
              className="pa-link-btn bg-transparent text-nowrap"
              disabled={ocupado}
              title="Baixar o PDF (DANFSe) da NFS-e"
              onClick={() =>
                void executar(
                  `pdf:${chaveXml}`,
                  `/api/cobranca/nfse/${nota.id}/pdf`,
                  `NFSe-${nota.numero || nota.id}.pdf`,
                  "PDF",
                )
              }
            >
              <i className="bi bi-file-earmark-pdf me-1" />
              {baixando === `pdf:${chaveXml}` ? "Baixando..." : "PDF"}
            </button>
            <button
              type="button"
              className="pa-link-btn bg-transparent text-nowrap"
              disabled={ocupado || semXml}
              title={semXml ? "XML indisponível" : "Baixar o XML da NFS-e"}
              onClick={() =>
                void executar(
                  `xml:${chaveXml}`,
                  `/api/cobranca/nfse/${nota.id}/xml`,
                  `NFSe-${nota.numero || nota.id}.xml`,
                  "XML",
                  chaveXml,
                )
              }
            >
              <i className="bi bi-filetype-xml me-1" />
              {baixando === `xml:${chaveXml}` ? "Baixando..." : "XML"}
            </button>
          </div>
        );
      })}
      {status && (
        <div role="status" className={status.tipo === "sucesso" ? "text-success small" : "text-danger small"}>
          {status.texto}
        </div>
      )}
    </div>
  );
}
