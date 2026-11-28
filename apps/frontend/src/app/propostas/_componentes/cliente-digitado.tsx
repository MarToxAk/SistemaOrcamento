"use client";

import { useEffect, useRef } from "react";
import type { ClienteOverride } from "../_shared/tipos";
import { CampoTexto, IndicadorGravacao, useGravacao, type SalvarCabecalho } from "./campos-cabecalho";

interface ClienteDigitadoProps {
  /** Sobrescritas gravadas no servidor (`clienteOverride` da proposta). */
  override: ClienteOverride | null;
  /** Verdadeiro fora de RASCUNHO (a pagina decide por `!podeEditar(status)`, D-08). */
  desabilitado: boolean;
  onSalvar: SalvarCabecalho;
}

type ChaveOverride = keyof ClienteOverride;

interface CampoDigitado {
  chave: ChaveOverride;
  rotulo: string;
  maxLength: number;
  coluna: string;
}

// Mesmas chaves e limites aceitos pelo servidor (montarDadosCabecalho: ate 200 caracteres por chave).
const CAMPOS: CampoDigitado[] = [
  { chave: "razaoSocial", rotulo: "Razão social / nome do cliente", maxLength: 200, coluna: "col-md-8" },
  { chave: "documento", rotulo: "CPF/CNPJ", maxLength: 30, coluna: "col-md-4" },
  { chave: "logradouro", rotulo: "Logradouro", maxLength: 200, coluna: "col-md-6" },
  { chave: "numero", rotulo: "Número", maxLength: 30, coluna: "col-md-3" },
  { chave: "complemento", rotulo: "Complemento", maxLength: 100, coluna: "col-md-3" },
  { chave: "bairro", rotulo: "Bairro", maxLength: 100, coluna: "col-md-4" },
  { chave: "cidade", rotulo: "Cidade", maxLength: 100, coluna: "col-md-4" },
  { chave: "uf", rotulo: "UF", maxLength: 2, coluna: "col-md-2" },
  { chave: "cep", rotulo: "CEP", maxLength: 12, coluna: "col-md-2" },
];

/** Somente as chaves conhecidas com texto nao vazio; qualquer outra coisa do servidor e ignorada. */
function normalizar(origem: unknown): ClienteOverride {
  const saida: ClienteOverride = {};
  if (origem === null || typeof origem !== "object") return saida;
  const bruto = origem as Record<string, unknown>;
  for (const { chave } of CAMPOS) {
    const valor = bruto[chave];
    if (typeof valor === "string" && valor.trim() !== "") saida[chave] = valor;
  }
  return saida;
}

/**
 * Cliente sem cadastro no Athos: o operador digita os dados, gravados nas sobrescritas do PDF (`clienteOverride`).
 * O servidor troca TODO o objeto a cada PATCH, entao a base da mesclagem e o ultimo estado enviado (ref), nao a
 * tela: duas edicoes seguidas nao perdem a primeira e as chaves nao editadas sao preservadas.
 */
export default function ClienteDigitado({ override, desabilitado, onSalvar }: ClienteDigitadoProps) {
  const { estado, erro, salvar } = useGravacao(onSalvar);

  const overrideAtual = useRef<ClienteOverride>(normalizar(override));
  useEffect(() => {
    overrideAtual.current = normalizar(override);
  }, [override]);

  async function gravar(chave: ChaveOverride, novo: string) {
    const anterior = overrideAtual.current;
    const proximo = { ...anterior };
    if (novo === "") delete proximo[chave];
    else proximo[chave] = novo;
    overrideAtual.current = proximo;
    const mensagem = await salvar({ clienteOverride: Object.keys(proximo).length > 0 ? proximo : null });
    if (mensagem) overrideAtual.current = anterior;
  }

  const semNome = (override?.razaoSocial ?? "").trim() === "";

  return (
    <div>
      <div className="d-flex justify-content-between align-items-center mb-2">
        <span className="small text-muted">
          Informe ao menos o nome do cliente; os demais campos são opcionais.
        </span>
        <IndicadorGravacao estado={estado} erro={erro} />
      </div>
      <div className="row g-3">
        {CAMPOS.map((campo) => (
          <div key={campo.chave} className={campo.coluna}>
            <CampoTexto
              rotulo={campo.chave === "razaoSocial" ? `${campo.rotulo} (obrigatório para gerar)` : campo.rotulo}
              valor={override?.[campo.chave] ?? null}
              maxLength={campo.maxLength}
              desabilitado={desabilitado}
              transformar={campo.chave === "uf" ? (t) => t.toUpperCase() : undefined}
              onConfirmar={(novo) => void gravar(campo.chave, novo)}
            />
            {campo.chave === "razaoSocial" && semNome && !desabilitado ? (
              <div className="small text-warning-emphasis mt-1">Falta o nome do cliente para gerar a proposta.</div>
            ) : null}
          </div>
        ))}
      </div>
      <div className="small text-muted mt-3">
        O cliente digitado vale só para esta proposta e não cria cadastro no Athos. E-mail e telefone de contato ficam
        em Dados do órgão.
      </div>
    </div>
  );
}
