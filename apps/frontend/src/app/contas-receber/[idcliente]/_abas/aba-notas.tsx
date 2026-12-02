"use client";

import { useState } from "react";
import NotasFiscais from "../../_componentes/notas-fiscais";
import { lerNumeroNota } from "../../_shared/notas-util";
import { CONFIG_NOTAS_CLIENTE, lerOrdenacao, ordenacaoParaUrl } from "../../_shared/ordenacao";
import { useFiltrosUrl } from "../../_shared/use-filtros-url";

interface AbaNotasProps {
  idcliente: string;
  onRecarregar: (mostrarCarregando?: boolean) => void;
}

/** Lista unica de NFS-e e NF-e do cliente (inclusive as vinculadas a titulos dele) com PDF, XML, ZIP e busca exata por numero. */
export function AbaNotas({ idcliente, onRecarregar }: AbaNotasProps) {
  // Sem id valido nao ha filtro: a lista geral nunca pode aparecer na tela de um cliente.
  const idClienteAthos = Number(idcliente);
  const idValido = Number.isInteger(idClienteAthos) && idClienteAthos > 0;

  // Ordem das notas na URL da tela do cliente: so por data de emissao (sem Nome, D-03); ordem=nome ou pago cai no padrao.
  const { obter, definir } = useFiltrosUrl();
  const ordenacao = lerOrdenacao(obter("ordem"), obter("dir"), CONFIG_NOTAS_CLIENTE);

  // Busca por numero exato (D-06): o texto digitado so vira filtro ao clicar em Buscar ou apertar Enter.
  const [numeroDigitado, setNumeroDigitado] = useState("");
  const [numeroAplicado, setNumeroAplicado] = useState("");
  const numeroValido = lerNumeroNota(numeroDigitado);

  function aplicarNumero() {
    if (numeroValido) setNumeroAplicado(numeroValido);
  }

  function limparNumero() {
    setNumeroDigitado("");
    setNumeroAplicado("");
  }

  /** Remove o anexo local da NFS-e (mesmo confirm e mesmo DELETE de antes); a lista recarrega pelo componente. */
  async function removerAnexo(
    nota: { id: number; numero: string | null },
    recarregarLista: () => void,
  ) {
    if (
      !confirm(
        `Remover anexo da NFS-e ${nota.numero ? `#${nota.numero}` : `(ID ${nota.id})`}?\n\nIsso NÃO cancela a nota na prefeitura, apenas remove o registro local e libera o título para novo anexo.`,
      )
    )
      return;
    try {
      const res = await fetch(`/api/cobranca/nfse/${nota.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        alert((d as { error?: string }).error ?? "Erro ao cancelar NFS-e.");
      } else {
        recarregarLista();
        onRecarregar();
      }
    } catch {
      alert("Falha na conexão.");
    }
  }

  return (
    <>
      {idValido ? (
        <>
          <div className="pa-card mb-3">
            <div className="pa-card-body">
              <p className="small text-muted mb-2">
                NF-e emitidas no Athos para este cliente, inclusive as vinculadas a títulos dele.
              </p>
              <div className="d-flex flex-wrap gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  className="form-control form-control-sm"
                  style={{ maxWidth: "240px" }}
                  placeholder="Buscar por número da nota"
                  aria-label="Buscar por número da nota"
                  maxLength={15}
                  value={numeroDigitado}
                  onChange={(e) => setNumeroDigitado(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") aplicarNumero();
                  }}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-outline-primary"
                  onClick={aplicarNumero}
                  disabled={!numeroValido}
                >
                  Buscar
                </button>
                {numeroAplicado !== "" && (
                  <button type="button" className="btn btn-sm btn-outline-secondary" onClick={limparNumero}>
                    Limpar
                  </button>
                )}
              </div>
            </div>
          </div>

          <NotasFiscais
            idclienteAthos={idClienteAthos}
            numero={numeroAplicado || undefined}
            mostrarCliente={false}
            ordenacao={ordenacao}
            onMudarOrdenacao={(nova) => definir(ordenacaoParaUrl(nova, CONFIG_NOTAS_CLIENTE))}
            acoesExtrasNfse={(nota, recarregar) => (
              <button
                type="button"
                className="btn btn-sm btn-outline-danger text-nowrap"
                title="Remove o anexo local. Não cancela a nota na prefeitura."
                onClick={() => void removerAnexo(nota, recarregar)}
              >
                Remover Anexo
              </button>
            )}
          />
        </>
      ) : (
        <div className="pa-card">
          <div className="pa-empty pa-empty-erro">
            <span>Cliente inválido.</span>
          </div>
        </div>
      )}
    </>
  );
}

export default AbaNotas;
