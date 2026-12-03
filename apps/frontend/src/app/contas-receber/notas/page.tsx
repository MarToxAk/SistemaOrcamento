"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import PasswordGate from "@/components/password-gate";
import AdminShell from "../admin-shell";
import NotasFiscais from "../_componentes/notas-fiscais";
import StatusBuscaReceita from "../_componentes/status-busca-receita";
import SugestoesVinculo from "../_componentes/sugestoes-vinculo";
import { lerData, lerInteiroPositivo, lerOpcao, lerTexto } from "../_shared/filtros-url";
import { lerNumeroNota, mensagemBuscaReceita } from "../_shared/notas-util";
import { CONFIG_NOTAS, lerOrdenacao, ordenacaoParaUrl } from "../_shared/ordenacao";
import RecursosBootstrap from "../_shared/recursos-bootstrap";
import { useFiltrosUrl } from "../_shared/use-filtros-url";

type TipoNota = "" | "nfse" | "nfe";
const TIPOS_NOTA: readonly TipoNota[] = ["", "nfse", "nfe"];

const OPCOES_TIPO: Array<{ valor: TipoNota; rotulo: string }> = [
  { valor: "", rotulo: "Todas" },
  { valor: "nfse", rotulo: "NFS-e" },
  { valor: "nfe", rotulo: "NF-e" },
];

/** Filtros (tipo, periodo, busca, ordem e pagina) ficam na URL; mudar filtro ou ordem volta para a pagina 1 (D-04, D-07). */
function NotasComFiltros({ recarregarChave }: { recarregarChave: number }) {
  const { obter, definir } = useFiltrosUrl();
  const tipo = lerOpcao(obter("tipo"), TIPOS_NOTA, "");
  const de = lerData(obter("de"));
  const ate = lerData(obter("ate"));
  const busca = lerTexto(obter("busca"), 80);
  const numero = lerNumeroNota(obter("numero"));
  const pagina = lerInteiroPositivo(obter("pagina"), 1);
  // ordem=pago (notas nao tem "pago") ou valor desconhecido cai no padrao (emissao mais recente primeiro).
  const ordenacao = lerOrdenacao(obter("ordem"), obter("dir"), CONFIG_NOTAS);

  // A busca e digitada localmente e gravada na URL com atraso, para nao perder letras a cada router.replace.
  const [buscaDigitada, setBuscaDigitada] = useState(busca);
  const buscaGravada = useRef(busca);
  const definirRef = useRef(definir);
  definirRef.current = definir;

  useEffect(() => {
    // Mudanca externa da URL (voltar do navegador, link colado): reflete no campo.
    if (busca !== buscaGravada.current) {
      buscaGravada.current = busca;
      setBuscaDigitada(busca);
    }
  }, [busca]);

  useEffect(() => {
    const alvo = lerTexto(buscaDigitada, 80);
    if (alvo === buscaGravada.current) return;
    const timer = setTimeout(() => {
      buscaGravada.current = alvo;
      definirRef.current({ busca: alvo || null, pagina: null });
    }, 300);
    return () => clearTimeout(timer);
  }, [buscaDigitada]);

  // Nº da Nota (filtro exato no servidor, D-06): mesmo padrao do campo de busca; texto que nao e numero valido nao grava a URL.
  const [numeroDigitado, setNumeroDigitado] = useState(numero);
  const numeroGravado = useRef(numero);

  useEffect(() => {
    if (numero !== numeroGravado.current) {
      numeroGravado.current = numero;
      setNumeroDigitado(numero);
    }
  }, [numero]);

  useEffect(() => {
    const texto = numeroDigitado.trim();
    const alvo = lerNumeroNota(texto);
    if (texto !== "" && alvo === "") return;
    if (alvo === numeroGravado.current) return;
    const timer = setTimeout(() => {
      numeroGravado.current = alvo;
      definirRef.current({ numero: alvo || null, pagina: null });
    }, 300);
    return () => clearTimeout(timer);
  }, [numeroDigitado]);

  function limparFiltros() {
    buscaGravada.current = "";
    numeroGravado.current = "";
    setBuscaDigitada("");
    setNumeroDigitado("");
    definir({ tipo: null, de: null, ate: null, numero: null, busca: null, pagina: null });
  }

  const temFiltro =
    tipo !== "" ||
    de !== "" ||
    ate !== "" ||
    numero !== "" ||
    numeroDigitado !== "" ||
    busca !== "" ||
    buscaDigitada !== "";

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
                  onClick={() => definir({ tipo: opt.valor || null, pagina: null })}
                >
                  {opt.rotulo}
                </button>
              ))}
            </div>
          </div>
          <div className="pa-filtro">
            <label className="pa-filtro-rotulo" htmlFor="filtro-notas-de">
              Emissão De
            </label>
            <input
              id="filtro-notas-de"
              type="date"
              className="form-control form-control-sm"
              value={de}
              onChange={(e) => definir({ de: lerData(e.target.value) || null, pagina: null })}
            />
          </div>
          <div className="pa-filtro">
            <label className="pa-filtro-rotulo" htmlFor="filtro-notas-ate">
              Até
            </label>
            <input
              id="filtro-notas-ate"
              type="date"
              className="form-control form-control-sm"
              value={ate}
              onChange={(e) => definir({ ate: lerData(e.target.value) || null, pagina: null })}
            />
          </div>
          <div className="pa-filtro">
            <label className="pa-filtro-rotulo" htmlFor="filtro-notas-numero">
              Nº da Nota
            </label>
            <input
              id="filtro-notas-numero"
              type="text"
              inputMode="numeric"
              className="form-control form-control-sm"
              style={{ maxWidth: "10rem" }}
              placeholder="Número exato"
              maxLength={15}
              value={numeroDigitado}
              onChange={(e) => setNumeroDigitado(e.target.value)}
            />
          </div>
          <div className="pa-filtro pa-filtro-busca">
            <label className="pa-filtro-rotulo" htmlFor="filtro-notas-busca">
              Buscar Cliente ou Número
            </label>
            <input
              id="filtro-notas-busca"
              type="search"
              className="form-control form-control-sm"
              placeholder="Nome, número do cliente ou da nota"
              maxLength={80}
              value={buscaDigitada}
              onChange={(e) => setBuscaDigitada(e.target.value)}
            />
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

      <NotasFiscais
        de={de || undefined}
        ate={ate || undefined}
        tipo={tipo}
        busca={busca}
        numero={numero || undefined}
        pagina={pagina}
        recarregarChave={recarregarChave}
        ordenacao={ordenacao}
        onMudarOrdenacao={(nova) => definir({ ...ordenacaoParaUrl(nova, CONFIG_NOTAS), pagina: null })}
        onMudarPagina={(nova) => definir({ pagina: nova > 1 ? String(nova) : null })}
      />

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

export default function NotasPage() {
  const [recarregarChave, setRecarregarChave] = useState(0);
  const [buscando, setBuscando] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: "sucesso" | "erro"; texto: string } | null>(null);

  /** Dispara a importacao das NFS-e emitidas na Receita e recarrega a lista no fim. */
  async function buscarNaReceita() {
    if (buscando) return;
    setBuscando(true);
    setMensagem(null);
    try {
      const res = await fetch("/api/cobranca/notas/buscar-receita", { method: "POST", cache: "no-store" });
      const corpo: unknown = await res.json().catch(() => null);
      setMensagem(mensagemBuscaReceita(res.status, corpo));
      if (res.ok) setRecarregarChave((k) => k + 1);
    } catch {
      setMensagem({ tipo: "erro", texto: "Falha na conexão ao buscar notas na Receita." });
    } finally {
      setBuscando(false);
    }
  }

  return (
    <PasswordGate
      title="Notas Fiscais"
      description="Esta area exibe dados financeiros de clientes. Digite a senha de configuracoes para continuar."
    >
      <RecursosBootstrap />
      <AdminShell
        activeHref="/contas-receber/notas"
        title="Notas Fiscais"
        subtitle="NFS-e e NF-e emitidas, em PDF e XML"
        actions={
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm text-nowrap"
            disabled={buscando}
            onClick={() => void buscarNaReceita()}
            title="Importar as NFS-e emitidas, inclusive as feitas direto no portal da Receita"
          >
            <i className="bi bi-cloud-download me-1" />
            {buscando ? "Buscando..." : "Buscar notas na Receita"}
          </button>
        }
      >
        {mensagem && (
          <div
            role="status"
            className={`alert ${mensagem.tipo === "sucesso" ? "alert-success" : "alert-warning"} small py-2`}
          >
            {mensagem.texto}
          </div>
        )}
        <StatusBuscaReceita recarregarChave={recarregarChave} />
        <SugestoesVinculo
          recarregarChave={recarregarChave}
          aoMudar={() => setRecarregarChave((k) => k + 1)}
        />
        <Suspense
          fallback={
            <div className="text-center py-5">
              <div className="spinner-border text-primary" role="status">
                <span className="visually-hidden">Carregando...</span>
              </div>
            </div>
          }
        >
          <NotasComFiltros recarregarChave={recarregarChave} />
        </Suspense>
      </AdminShell>
    </PasswordGate>
  );
}
