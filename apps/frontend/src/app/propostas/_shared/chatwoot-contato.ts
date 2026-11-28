/**
 * Parser puro do contato do Chatwoot para a sugestao de cliente da proposta (Fase 56, P56-A3). Sem imports e so com
 * sintaxe apagavel pelo type stripping do Node (sem enum nem namespace), para a checagem executavel importar o
 * modulo direto. Nenhuma funcao lanca: entrada estranha vira null.
 *
 * A origem da mensagem e validada aqui (`contatoDaMensagem`): so conta o que vem da janela pai (T-56-36).
 */

export interface ContatoChatwoot {
  nome: string | null;
  /** Somente digitos; 11 (CPF) ou 14 (CNPJ). */
  documento: string | null;
  email: string | null;
  telefone: string | null;
}

type Objeto = Record<string, unknown>;

const NOME_MAX = 200;
const CHAVES_DOCUMENTO = ["cpf", "cnpj", "documento", "cpf_cnpj"];
const MIN_NOME_CONSULTA = 3;
const TAKE_SUGESTAO = 5;

/** Objeto simples (nao array) ou string JSON que contem um; senao null. */
function comoObjeto(valor: unknown): Objeto | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === "object") return Array.isArray(valor) ? null : (valor as Objeto);
  if (typeof valor !== "string") return null;
  try {
    const lido = JSON.parse(valor) as unknown;
    return lido !== null && typeof lido === "object" && !Array.isArray(lido) ? (lido as Objeto) : null;
  } catch {
    return null;
  }
}

function texto(valor: unknown, max: number): string | null {
  if (typeof valor !== "string") return null;
  const aparado = valor.trim();
  return aparado === "" ? null : aparado.slice(0, max);
}

function somenteDigitos(valor: unknown): string {
  if (typeof valor === "number" && Number.isFinite(valor)) return String(Math.trunc(Math.abs(valor)));
  return typeof valor === "string" ? valor.replace(/\D/g, "") : "";
}

function documentoValido(digitos: string): boolean {
  return digitos.length === 11 || digitos.length === 14;
}

/** Localiza o objeto do contato nos mesmos lugares que a tela de orcamento ja trata. */
function localizarContato(bruto: Objeto): Objeto | null {
  const dados = comoObjeto(bruto.data) ?? comoObjeto(bruto.payload) ?? bruto;
  const aninhado = comoObjeto(dados.data) ?? dados;
  const meta = (o: Objeto) => comoObjeto(o.meta);

  const candidatos: Array<Objeto | null> = [
    comoObjeto(aninhado.contact),
    comoObjeto(dados.contact),
    comoObjeto(meta(aninhado)?.sender),
    comoObjeto(meta(dados)?.sender),
    comoObjeto(meta(bruto)?.sender),
    comoObjeto(bruto.contact),
    comoObjeto(bruto.sender),
  ];
  for (const candidato of candidatos) if (candidato) return candidato;

  const proprio = aninhado.name || aninhado.email || aninhado.phone_number || aninhado.phone ? aninhado : null;
  return proprio;
}

/** Documento (CPF/CNPJ) nos atributos do contato; atributo com tamanho errado e pulado. */
function acharDocumento(contato: Objeto, telefone: string | null): string | null {
  for (const grupo of [contato.custom_attributes, contato.additional_attributes]) {
    const atributos = comoObjeto(grupo);
    if (!atributos) continue;
    const porChave = new Map<string, unknown>();
    for (const [chave, valor] of Object.entries(atributos)) porChave.set(chave.toLowerCase(), valor);
    for (const chave of CHAVES_DOCUMENTO) {
      const digitos = somenteDigitos(porChave.get(chave));
      if (documentoValido(digitos)) return digitos;
    }
  }

  // `identifier` e um id externo livre: so vale como documento se parecer um (sem "+", mascara comum) e nao for o telefone.
  const identificador = texto(contato.identifier, 40);
  if (identificador && /^[\d.\-/\s]+$/.test(identificador)) {
    const digitos = identificador.replace(/\D/g, "");
    const digitosTelefone = (telefone ?? "").replace(/\D/g, "");
    const ehTelefone = digitosTelefone !== "" && digitosTelefone.endsWith(digitos);
    if (documentoValido(digitos) && !ehTelefone) return digitos;
  }
  return null;
}

/**
 * Extrai `{ nome, documento, email, telefone }` do que o Chatwoot mandou (objeto ou string JSON). Devolve null
 * quando nao ha nenhum dado util; nunca lanca.
 */
export function extrairContatoChatwoot(data: unknown): ContatoChatwoot | null {
  try {
    const bruto = comoObjeto(data);
    if (!bruto) return null;
    const contato = localizarContato(bruto);
    if (!contato) return null;

    const nome = texto(contato.name, NOME_MAX);
    const email = texto(contato.email, 200) ?? texto(contato.inbox_email, 200);
    const telefone = texto(contato.phone_number, 50) ?? texto(contato.phoneNumber, 50) ?? texto(contato.phone, 50);
    const documento = acharDocumento(contato, telefone);

    if (!nome && !documento && !email && !telefone) return null;
    return { nome, documento, email, telefone };
  } catch {
    return null;
  }
}

/**
 * Query string para GET /api/athos/clientes: documento (11 ou 14 digitos) tem prioridade; senao o nome com 3 ou
 * mais caracteres; senao null (contato so com telefone nao sugere nada).
 */
export function montarConsultaCliente(contato: ContatoChatwoot | null | undefined): string | null {
  if (!contato) return null;
  const params = new URLSearchParams();
  params.set("take", String(TAKE_SUGESTAO));

  const documento = somenteDigitos(contato.documento);
  if (documentoValido(documento)) {
    params.set("documento", documento);
    return params.toString();
  }

  const nome = typeof contato.nome === "string" ? contato.nome.trim() : "";
  if (nome.length >= MIN_NOME_CONSULTA) {
    params.set("nome", nome);
    return params.toString();
  }
  return null;
}

/**
 * Contato da mensagem recebida, SOMENTE quando ela veio da janela pai (`source === pai`, comparacao estrita) e o
 * conteudo produz um contato util. Origem indefinida ou nula nunca conta, mesmo que `pai` tambem seja (T-56-36).
 */
export function contatoDaMensagem(entrada: { source: unknown; pai: unknown; data: unknown }): ContatoChatwoot | null {
  const { source, pai, data } = entrada;
  if (source === null || source === undefined || pai === null || pai === undefined) return null;
  if (source !== pai) return null;
  return extrairContatoChatwoot(data);
}
