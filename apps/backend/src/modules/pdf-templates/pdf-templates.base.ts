/**
 * Template base com instrucoes para IA (quick 261128-g1i).
 *
 * Gera UM arquivo .hbs por familia de PDF (D-22): um bloco de instrucoes em comentario Handlebars de duas
 * travessoes, seguido do template padrao da familia (lido do disco) com um comentario antes de cada bloco.
 * Comentarios Handlebars somem na renderizacao: o HTML gerado e identico ao do template padrao.
 *
 * Modulo PURO: sem injecao de dependencia, sem Prisma, sem ConfigService, sem process.env, sem rede. So le o
 * .hbs empacotado do disco. Todos os dados de exemplo sao FICTICIOS e fixos (PROPOSTA_MOCK, MOCK_QUOTE_PAYLOAD):
 * o repositorio e publico e o arquivo e entregue a uma IA de terceiros, entao nenhum dado real da empresa entra.
 *
 * A lista de variaveis e o JSON de exemplo saem do BUILDER REAL do contexto (montarContextoProposta), nunca de
 * uma copia: `variaveisSemDocumentacao` e `documentadasSemContexto` alimentam um teste que FALHA quando o
 * builder ganha (ou perde) uma variavel que o catalogo nao acompanha.
 */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { PdfTemplateFamilia } from "@prisma/client";

import { montarContextoProposta, PROPOSTA_MOCK } from "../propostas/propostas-pdf.util";
import { EmpresaOrcamentoPdf, montarContextoOrcamento } from "../quotes/quotes-pdf-context.util";

// ---------------------------------------------------------------------------
// Payload de orcamento de exemplo (preview + template base)
// ---------------------------------------------------------------------------

/**
 * Payload de orçamento MOCK usado no preview (D-08) e no template base. Nunca persiste nada no banco/MinIO.
 * `dataorcamento` e um instante fixo para o download ser deterministico.
 */
export const MOCK_QUOTE_PAYLOAD = {
  idorcamento_interno: 999999,
  idorcamento: 999999,
  dataorcamento: "2026-01-15T12:00:00.000Z",
  cliente: { nome: "Cliente Exemplo", telefone: "(12) 99999-9999", email: "cliente@exemplo.com" },
  vendedorNome: "Vendedor Exemplo",
  validade: "10 dias",
  prazoEntrega: "5 dias úteis",
  condicaoPagamento: "50% entrada + 50% na entrega",
  observacoes: "Orçamento de exemplo gerado apenas para preview de template.",
  itens: [
    {
      sequenciaitem: 1,
      produto: { descricaoproduto: "Produto Exemplo A", descricaocurta: "Exemplo A" },
      quantidadeitem: 2,
      valoritem: 50,
      valordesconto: 0,
      orcamentovalorfinalitem: 100,
    },
    {
      sequenciaitem: 2,
      produto: { descricaoproduto: "Produto Exemplo B", descricaocurta: "Exemplo B" },
      quantidadeitem: 1,
      valoritem: 75,
      valordesconto: 0,
      orcamentovalorfinalitem: 75,
    },
  ],
  carimbos: {
    itens: [{ numero: 1, carimbo: "BORRACHA", dimensoes: "10x5cm", descricao: "Exemplo de carimbo" }],
  },
  totais: { valor: 175, desconto: 0, valoracrescimo: 0 },
};

// ---------------------------------------------------------------------------
// Catalogo de variaveis
// ---------------------------------------------------------------------------

export interface VariavelDoc {
  /** Cabecalho do grupo na lista de variaveis. */
  grupo: string;
  /** Caminho no contexto: `a.b`, ou `lista[].campo` para o campo de cada elemento da lista. */
  caminho: string;
  descricao: string;
  /** Sobrescreve o tipo derivado do exemplo; obrigatorio quando o valor de exemplo e null ou undefined. */
  tipo?: string;
  /** Verdadeiro quando o valor pode vir null ou vazio e o template deve proteger com um bloco if. */
  opcional?: boolean;
}

export const CATALOGO_PROPOSTA: VariavelDoc[] = [
  // Empresa
  { grupo: "Empresa", caminho: "empresaNome", descricao: "Nome da empresa emitente." },
  { grupo: "Empresa", caminho: "empresaCnpj", descricao: "CNPJ da empresa, ja formatado." },
  { grupo: "Empresa", caminho: "empresaEndereco", descricao: "Endereco completo da empresa em uma unica linha." },
  {
    grupo: "Empresa",
    caminho: "empresaTelefones",
    descricao: "Telefones da empresa; null quando nao configurado.",
    opcional: true,
  },
  {
    grupo: "Empresa",
    caminho: "empresaEmail",
    descricao: "E-mail da empresa; null quando nao configurado.",
    opcional: true,
  },
  {
    grupo: "Empresa",
    caminho: "empresaLogoUrl",
    tipo: "texto",
    descricao: "Logo como data URI (imagem embutida) ou null. Use so no src de uma tag img, dentro de um if.",
    opcional: true,
  },
  // Documento
  {
    grupo: "Documento",
    caminho: "previa",
    descricao: "Verdadeiro na previa: o documento sai com marca d'agua e SEM numero de proposta.",
  },
  {
    grupo: "Documento",
    caminho: "numero",
    tipo: "texto",
    descricao: "Numero da proposta (ex.: 12345); null na previa.",
    opcional: true,
  },
  { grupo: "Documento", caminho: "dataEmissao", descricao: "Data de emissao, ja formatada (dd/mm/aaaa)." },
  {
    grupo: "Documento",
    caminho: "horaEmissao",
    tipo: "texto",
    descricao: "Hora de emissao (ex.: 14:30); null na previa.",
    opcional: true,
  },
  // Cliente
  { grupo: "Cliente", caminho: "cliente", descricao: "Dados do cliente (orgao comprador)." },
  { grupo: "Cliente", caminho: "cliente.razaoSocial", descricao: "Razao social do cliente." },
  {
    grupo: "Cliente",
    caminho: "cliente.nomeFantasia",
    descricao: "Nome fantasia; so vem quando difere da razao social.",
    opcional: true,
  },
  {
    grupo: "Cliente",
    caminho: "cliente.rotuloDocumento",
    descricao: "Rotulo do documento: CNPJ, CPF ou CNPJ/CPF, conforme o numero.",
  },
  { grupo: "Cliente", caminho: "cliente.documento", descricao: "CNPJ ou CPF do cliente, ja formatado." },
  { grupo: "Cliente", caminho: "cliente.logradouro", descricao: "Logradouro do cliente." },
  { grupo: "Cliente", caminho: "cliente.numero", descricao: "Numero do endereco do cliente." },
  {
    grupo: "Cliente",
    caminho: "cliente.complemento",
    descricao: "Complemento do endereco; null quando vazio.",
    opcional: true,
  },
  { grupo: "Cliente", caminho: "cliente.bairro", descricao: "Bairro do cliente." },
  { grupo: "Cliente", caminho: "cliente.cidade", descricao: "Cidade do cliente." },
  { grupo: "Cliente", caminho: "cliente.uf", descricao: "UF do cliente." },
  { grupo: "Cliente", caminho: "cliente.cep", descricao: "CEP do cliente, ja formatado." },
  // Orgao
  {
    grupo: "Orgao",
    caminho: "orgao",
    descricao: "Dados do processo de compra do orgao; proteja o bloco inteiro com orgao.temDados.",
  },
  {
    grupo: "Orgao",
    caminho: "orgao.numeroProcesso",
    descricao: "Numero do processo ou pregao; null quando nao informado.",
    opcional: true,
  },
  {
    grupo: "Orgao",
    caminho: "orgao.setorResponsavel",
    descricao: "Setor ou responsavel pela compra; null quando nao informado.",
    opcional: true,
  },
  {
    grupo: "Orgao",
    caminho: "orgao.contatoEmail",
    descricao: "E-mail de contato do orgao; null quando nao informado.",
    opcional: true,
  },
  {
    grupo: "Orgao",
    caminho: "orgao.contatoTelefone",
    descricao: "Telefone de contato do orgao; null quando nao informado.",
    opcional: true,
  },
  {
    grupo: "Orgao",
    caminho: "orgao.temDados",
    descricao: "Verdadeiro quando ao menos um campo do orgao esta preenchido; protege o bloco inteiro do orgao.",
  },
  // Itens
  { grupo: "Itens", caminho: "itens", descricao: "Lista de itens da proposta; repita com each." },
  { grupo: "Itens", caminho: "itens[].sequencia", descricao: "Numero de ordem do item (1, 2, 3...)." },
  { grupo: "Itens", caminho: "itens[].codigo", descricao: "Codigo do produto." },
  { grupo: "Itens", caminho: "itens[].nome", descricao: "Nome do produto." },
  {
    grupo: "Itens",
    caminho: "itens[].descricaoCurta",
    descricao: "Descricao curta do produto; null quando nao ha.",
    opcional: true,
  },
  { grupo: "Itens", caminho: "itens[].unidade", descricao: "Unidade de medida (UN, RM, CX...)." },
  { grupo: "Itens", caminho: "itens[].quantidade", descricao: "Quantidade, ja formatada (ex.: 2,5)." },
  { grupo: "Itens", caminho: "itens[].valorUnitario", descricao: "Valor unitario em reais, ja formatado (R$ 1.234,56)." },
  { grupo: "Itens", caminho: "itens[].total", descricao: "Total da linha em reais, ja formatado." },
  // Totais e condicoes
  { grupo: "Totais e condicoes", caminho: "totalGeral", descricao: "Total geral da proposta, ja formatado (R$ 1.234,56)." },
  {
    grupo: "Totais e condicoes",
    caminho: "validade",
    descricao: "Validade por extenso, com a data limite (ex.: 15 dias (ate 30/01/2026)).",
  },
  { grupo: "Totais e condicoes", caminho: "prazoEntrega", descricao: "Prazo de entrega por extenso (ex.: 15 dias)." },
  {
    grupo: "Totais e condicoes",
    caminho: "observacao",
    descricao: "Observacao livre da proposta; null quando vazia.",
    opcional: true,
  },
  // Banco
  { grupo: "Banco", caminho: "banco", descricao: "Dados bancarios da empresa para pagamento." },
  { grupo: "Banco", caminho: "banco.bancoNome", descricao: "Nome do banco." },
  { grupo: "Banco", caminho: "banco.agencia", descricao: "Agencia." },
  { grupo: "Banco", caminho: "banco.conta", descricao: "Conta." },
  { grupo: "Banco", caminho: "banco.titular", descricao: "Titular da conta." },
  { grupo: "Banco", caminho: "banco.documentoTitular", descricao: "CNPJ ou CPF do titular, ja formatado." },
  // Assinante
  {
    grupo: "Assinante",
    caminho: "assinante",
    descricao: "Quem assina a proposta; null quando nao ha assinante.",
    opcional: true,
  },
  { grupo: "Assinante", caminho: "assinante.nome", descricao: "Nome do assinante." },
  {
    grupo: "Assinante",
    caminho: "assinante.cargo",
    descricao: "Cargo do assinante; null quando nao informado.",
    opcional: true,
  },
  {
    grupo: "Assinante",
    caminho: "assinante.cpf",
    descricao: "CPF do assinante, ja formatado; null quando nao informado.",
    opcional: true,
  },
];

/** Empresa FICTICIA do template base de orcamento (nunca le ConfigService nem process.env). */
export const EMPRESA_EXEMPLO_ORCAMENTO: EmpresaOrcamentoPdf = {
  nome: PROPOSTA_MOCK.empresa.nome,
  cnpj: PROPOSTA_MOCK.empresa.cnpj,
  endereco: PROPOSTA_MOCK.empresa.endereco,
  cor: "#0d6efd",
  telefones: PROPOSTA_MOCK.empresa.telefones ?? "",
  email: PROPOSTA_MOCK.empresa.email ?? "",
  instagram: "@empresaexemplo",
};

export const CATALOGO_ORCAMENTO: VariavelDoc[] = [
  // Empresa
  { grupo: "Empresa", caminho: "empresaNome", descricao: "Nome da empresa emitente." },
  { grupo: "Empresa", caminho: "empresaCnpj", descricao: "CNPJ da empresa." },
  { grupo: "Empresa", caminho: "empresaEndereco", descricao: "Endereco completo da empresa em uma unica linha." },
  {
    grupo: "Empresa",
    caminho: "empresaLogoUrl",
    tipo: "texto",
    descricao:
      "Logo como data URI (imagem embutida); ausente (null) quando nao ha logo. Use so no src de uma tag img, dentro de um if.",
    opcional: true,
  },
  {
    grupo: "Empresa",
    caminho: "empresaCor",
    descricao:
      "Cor primaria da empresa em hexadecimal (ex.: #0d6efd); sempre presente. O padrao a usa na variavel CSS --primary.",
  },
  {
    grupo: "Empresa",
    caminho: "empresaTelefones",
    descricao: "Telefones da empresa; texto vazio quando nao configurado.",
    opcional: true,
  },
  {
    grupo: "Empresa",
    caminho: "empresaEmail",
    descricao: "E-mail da empresa; texto vazio quando nao configurado.",
    opcional: true,
  },
  {
    grupo: "Empresa",
    caminho: "empresaInstagram",
    descricao: "Instagram da empresa; texto vazio quando nao configurado.",
    opcional: true,
  },
  // Documento
  { grupo: "Documento", caminho: "idorcamento", descricao: "Numero do orcamento." },
  {
    grupo: "Documento",
    caminho: "dataorcamento",
    descricao: "Data do orcamento, ja formatada (dd/mm/aaaa); Nao informado quando ausente.",
  },
  // Cliente
  { grupo: "Cliente", caminho: "cliente", descricao: "Dados do cliente." },
  { grupo: "Cliente", caminho: "cliente.nome", descricao: "Nome do cliente; Nao informado quando ausente." },
  { grupo: "Cliente", caminho: "cliente.telefone", descricao: "Telefone do cliente; Nao informado quando ausente." },
  { grupo: "Cliente", caminho: "cliente.email", descricao: "E-mail do cliente; Nao informado quando ausente." },
  // Itens
  { grupo: "Itens", caminho: "itens", descricao: "Lista de itens do orcamento; repita com each." },
  { grupo: "Itens", caminho: "itens[].sequenciaitem", descricao: "Numero de ordem do item; um hifen quando ausente." },
  { grupo: "Itens", caminho: "itens[].produto", descricao: "Dados do produto do item." },
  {
    grupo: "Itens",
    caminho: "itens[].produto.descricaoproduto",
    descricao: "Descricao do produto; Item sem descricao quando ausente.",
  },
  {
    grupo: "Itens",
    caminho: "itens[].produto.descricaocurta",
    tipo: "texto",
    descricao: "Descricao curta do produto; ausente quando nao ha.",
    opcional: true,
  },
  {
    grupo: "Itens",
    caminho: "itens[].quantidadeitem",
    descricao: "Quantidade, ja formatada com duas casas (ex.: 2,00).",
  },
  { grupo: "Itens", caminho: "itens[].valoritem", descricao: "Valor unitario em reais, ja formatado (R$ 1.234,56)." },
  {
    grupo: "Itens",
    caminho: "itens[].orcamentovalorfinalitem",
    descricao: "Valor final da linha em reais, ja formatado.",
  },
  // Carimbos
  { grupo: "Carimbos", caminho: "carimbos", descricao: "Carimbos do orcamento (aprovacao visual)." },
  {
    grupo: "Carimbos",
    caminho: "carimbos.itens",
    descricao: "Lista de carimbos; pode ser vazia (proteja a secao com carimbos.itens.length).",
  },
  { grupo: "Carimbos", caminho: "carimbos.itens[].numero", descricao: "Numero do carimbo (pela ordem quando ausente)." },
  { grupo: "Carimbos", caminho: "carimbos.itens[].carimbo", descricao: "Modelo do carimbo; BORRACHA quando ausente." },
  {
    grupo: "Carimbos",
    caminho: "carimbos.itens[].dimensoes",
    descricao: "Dimensoes do carimbo; um hifen quando ausente.",
  },
  {
    grupo: "Carimbos",
    caminho: "carimbos.itens[].descricao",
    descricao: "Texto do carimbo; um hifen quando ausente.",
  },
  // Totais e condicoes
  { grupo: "Totais e condicoes", caminho: "totais", descricao: "Totais do orcamento, ja formatados em reais." },
  { grupo: "Totais e condicoes", caminho: "totais.valor", descricao: "Valor total do orcamento (R$ 1.234,56)." },
  {
    grupo: "Totais e condicoes",
    caminho: "totais.desconto",
    descricao: "Desconto total (R$ 0,00 quando nao ha desconto); sempre texto formatado.",
  },
  { grupo: "Totais e condicoes", caminho: "vendedorNome", descricao: "Nome do vendedor; Nao informado quando ausente." },
  {
    grupo: "Totais e condicoes",
    caminho: "validade",
    descricao: "Validade do orcamento, texto livre como veio (ex.: 10 dias); Nao informado quando ausente.",
  },
  {
    grupo: "Totais e condicoes",
    caminho: "prazoEntrega",
    descricao:
      "Prazo de entrega: data valida vem como dd/mm/aaaa, texto livre fica como veio; Nao informado quando ausente.",
  },
  {
    grupo: "Totais e condicoes",
    caminho: "condicaoPagamento",
    descricao: "Condicao de pagamento, texto livre; Nao informado quando ausente.",
  },
  {
    grupo: "Totais e condicoes",
    caminho: "observacoes",
    descricao: "Observacoes do orcamento; o servidor sempre envia texto (padrao Sem observacoes).",
  },
];

// ---------------------------------------------------------------------------
// Caminhos do contexto (derivados do builder real)
// ---------------------------------------------------------------------------

function ehObjeto(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function coletarCaminhos(valor: unknown, prefixo: string, saida: Set<string>): void {
  if (ehObjeto(valor)) {
    for (const chave of Object.keys(valor)) {
      const caminho = prefixo ? `${prefixo}.${chave}` : chave;
      saida.add(caminho);
      coletarCaminhos(valor[chave], caminho, saida);
    }
    return;
  }
  if (Array.isArray(valor) && prefixo) {
    const elementos = valor.filter(ehObjeto);
    const chaves = new Set<string>();
    for (const el of elementos) for (const k of Object.keys(el)) chaves.add(k);
    for (const chave of chaves) {
      const caminho = `${prefixo}[].${chave}`;
      saida.add(caminho);
      // Recursao pela uniao dos valores do campo em todos os elementos.
      coletarCaminhosDeLista(elementos, chave, caminho, saida);
    }
  }
}

function coletarCaminhosDeLista(
  elementos: Array<Record<string, unknown>>,
  chave: string,
  caminho: string,
  saida: Set<string>,
): void {
  const valores = elementos.map((el) => el[chave]);
  const objetos = valores.filter(ehObjeto);
  const listas = valores.filter(Array.isArray) as unknown[][];
  if (objetos.length > 0) {
    const uniao: Record<string, unknown> = {};
    for (const o of objetos) for (const k of Object.keys(o)) uniao[k] = uniao[k] ?? o[k];
    coletarCaminhos(uniao, caminho, saida);
  }
  if (listas.length > 0) coletarCaminhos(listas.flat(), caminho, saida);
}

/** Lista ordenada e sem repeticao de todos os caminhos do contexto (containers e folhas). */
export function caminhosDoContexto(contexto: Record<string, unknown>): string[] {
  const saida = new Set<string>();
  coletarCaminhos(contexto, "", saida);
  return [...saida].sort();
}

/** Caminhos do contexto real que o catalogo NAO documenta. */
export function variaveisSemDocumentacao(contexto: Record<string, unknown>, catalogo: VariavelDoc[]): string[] {
  const documentados = new Set(catalogo.map((v) => v.caminho));
  return caminhosDoContexto(contexto).filter((c) => !documentados.has(c));
}

/** Caminhos do catalogo que o contexto real NAO tem (variavel documentada que nao existe). */
export function documentadasSemContexto(contexto: Record<string, unknown>, catalogo: VariavelDoc[]): string[] {
  const reais = new Set(caminhosDoContexto(contexto));
  return catalogo
    .map((v) => v.caminho)
    .filter((c) => !reais.has(c))
    .sort();
}

/**
 * Valor de exemplo de um caminho: para `lista[].campo`, o primeiro valor nao nulo entre os elementos.
 * Devolve undefined quando nenhum elemento tem valor.
 */
function valorNoCaminho(contexto: unknown, caminho: string): unknown {
  let atuais: unknown[] = [contexto];
  for (const segmento of caminho.split(".")) {
    const emLista = segmento.endsWith("[]");
    const nome = emLista ? segmento.slice(0, -2) : segmento;
    const proximos: unknown[] = [];
    for (const atual of atuais) {
      if (!ehObjeto(atual)) continue;
      const v = atual[nome];
      if (emLista) {
        if (Array.isArray(v)) proximos.push(...v);
      } else {
        proximos.push(v);
      }
    }
    atuais = proximos;
  }
  return atuais.find((v) => v !== null && v !== undefined) ?? atuais.find((v) => v === null);
}

// ---------------------------------------------------------------------------
// Texto das instrucoes
// ---------------------------------------------------------------------------

const LIMITE_EXEMPLO = 50;

function tipoDe(variavel: VariavelDoc, valor: unknown): string {
  if (variavel.tipo) return variavel.tipo;
  if (valor === null || valor === undefined) {
    throw new Error(`Variavel "${variavel.caminho}" sem valor de exemplo e sem tipo explicito no catalogo.`);
  }
  if (Array.isArray(valor)) return "lista";
  if (typeof valor === "string") return "texto";
  if (typeof valor === "number") return "numero";
  if (typeof valor === "boolean") return "booleano";
  return "objeto";
}

function exemploDe(valor: unknown): string {
  if (Array.isArray(valor)) return `(lista de ${valor.length})`;
  if (ehObjeto(valor)) return "(objeto)";
  const json = JSON.stringify(valor ?? null);
  return json.length > LIMITE_EXEMPLO ? `${json.slice(0, LIMITE_EXEMPLO - 3)}...` : json;
}

function listarVariaveis(catalogo: VariavelDoc[], contexto: Record<string, unknown>): string[] {
  const linhas: string[] = [];
  let grupoAtual = "";
  for (const variavel of catalogo) {
    if (variavel.grupo !== grupoAtual) {
      if (grupoAtual !== "") linhas.push("");
      linhas.push(`  [${variavel.grupo}]`);
      grupoAtual = variavel.grupo;
    }
    const valor = valorNoCaminho(contexto, variavel.caminho);
    const sufixo = variavel.opcional ? " (opcional: proteja com if)" : "";
    linhas.push(
      `  ${variavel.caminho} | ${tipoDe(variavel, valor)} | ${exemploDe(valor)} | ${variavel.descricao}${sufixo}`,
    );
  }
  return linhas;
}

interface Ancora {
  /** Trecho literal que ocorre UMA vez no template padrao; o comentario entra na linha anterior a ele. */
  trecho: string;
  /** De uma a tres linhas, sem tag aberta e sem sinal de igual. */
  comentario: string[];
}

interface ConfigBase {
  /** Nome do arquivo do template padrao em apps/backend/templates. */
  arquivoPreset: string;
  titulo: string;
  notasPagina: string[];
  lacos: string[];
  catalogo: VariavelDoc[];
  ancoras: Ancora[];
  montarContexto: () => Record<string, unknown>;
}

function montarInstrucoes(config: ConfigBase, contexto: Record<string, unknown>): string {
  const dadosExemplo = JSON.stringify(contexto, (_chave, valor: unknown) => (valor === undefined ? null : valor), 2);
  const linhas: string[] = [
    `{{!--`,
    `TEMPLATE BASE COM INSTRUCOES PARA IA - ${config.titulo}`,
    ``,
    `OBJETIVO`,
    `Este arquivo e um template Handlebars VALIDO e FUNCIONANDO para o PDF de ${config.titulo}.`,
    `Depois deste bloco de instrucoes vem o template padrao, com um comentario antes de cada bloco`,
    `explicando o que ele imprime. Crie o novo layout a partir dele e entregue UM arquivo .hbs completo.`,
    `Comentarios Handlebars (como este) nao aparecem no PDF; pode manter ou apagar.`,
    ``,
    `REGRAS QUE NAO PODEM SER QUEBRADAS`,
    `1. NAO PERDER DADOS: toda variavel da lista abaixo continua impressa no novo layout. Variaveis`,
    `   marcadas como opcionais ficam protegidas por um bloco if. Posicao e visual podem mudar; o dado, nao.`,
    `2. So construcoes nativas do Handlebars: expressao de caminho, if/else, unless, each, with, lookup,`,
    `   this, ../, @index, @first e @last. Sem helpers e sem parciais: o servidor compila com`,
    `   knownHelpersOnly e nao registra helper algum; qualquer outro helper derruba a geracao do PDF.`,
    `3. Sem chave tripla e sem a forma de chave dupla seguida de e comercial (ampersand): todo valor sai`,
    `   escapado. Nunca imprima um valor sem escape.`,
    `4. Os valores ja chegam formatados pelo servidor (moeda, quantidade, data, documento): nao reformate,`,
    `   nao some e nao calcule nada no template; so imprima.`,
    `5. Sem recurso externo: sem URL http ou https, sem CDN de fonte ou de icone (a rede e bloqueada na`,
    `   geracao do PDF). Use fontes do sistema (Liberation Sans, Arial). Imagem so por data URI (o logo vem`,
    `   pronto em empresaLogoUrl). Icone, so como SVG inline.`,
    `6. O servidor REJEITA o envio (validateUpload) quando: o arquivo passa de 512 KB; contem a tag de`,
    `   abertura ou de fechamento de script; contem atributo de evento (qualquer atributo que comece com`,
    `   on, como onclick e onload, precedido de espaco); contem pseudo-URL de javascript; contem as tags`,
    `   iframe, object ou embed; contem o protocolo file (com dois-pontos); ou a sanitizacao remove mais de`,
    `   30% do conteudo. Escreva CSS e HTML simples e sem nenhum desses itens.`,
    `7. Nenhum dado real de empresa, cliente ou banco dentro do template: tudo vem das variaveis.`,
    `8. Arquivo em UTF-8, em portugues do Brasil, mantendo a tag meta charset no head.`,
    ``,
    `PAGINA`,
    ...config.notasPagina.map((nota) => `- ${nota}`),
    ``,
    `VARIAVEIS`,
    `Cada linha abaixo tem o formato: caminho | tipo | exemplo | descricao. Um caminho como lista[].campo`,
    `e o campo de cada elemento da lista, usado dentro do each correspondente.`,
    ``,
    ...listarVariaveis(config.catalogo, contexto),
    ``,
    `LACOS E CONDICIONAIS`,
    ...config.lacos.map((laco) => `- ${laco}`),
    ``,
    `DADOS DE EXEMPLO`,
    `Este JSON e exatamente o objeto que o template recebe ao renderizar (os exemplos sao ficticios).`,
    ``,
    dadosExemplo,
    ``,
    `COMO TESTAR E ENVIAR`,
    `- Renderize localmente com Handlebars em modo knownHelpersOnly (sem helpers) usando os dados de exemplo`,
    `  acima e confira que todas as variaveis aparecem no resultado.`,
    `- No sistema: Configuracoes, Templates de PDF, aba da familia, selecione o arquivo, use "Pre-visualizar`,
    `  antes de enviar", depois "Enviar template" e, por fim, "Usar este".`,
    `--}}`,
  ];
  return linhas.join("\n");
}

// ---------------------------------------------------------------------------
// Configuracao por familia
// ---------------------------------------------------------------------------

const ANCORAS_PROPOSTA: Ancora[] = [
  {
    trecho: "<title>",
    comentario: ["BLOCO: titulo da aba/documento. Usa numero (so fora da previa) e empresaNome."],
  },
  {
    trecho: "<style>",
    comentario: [
      "BLOCO: CSS embutido do documento (A4, fontes do sistema, sem fonte ou imagem externa).",
      "As cores ficam em variaveis CSS no inicio; troque-as para mudar o visual.",
    ],
  },
  {
    trecho: '{{#if previa}}<div class="watermark">',
    comentario: ["BLOCO: marca d'agua PREVIA, impressa somente quando previa e verdadeiro (repete em todas as paginas)."],
  },
  {
    trecho: '<div class="head">',
    comentario: [
      "BLOCO: cabecalho da empresa. Usa empresaLogoUrl, empresaNome, empresaCnpj, empresaEndereco,",
      "empresaTelefones e empresaEmail (logo, telefones e e-mail so quando existem).",
    ],
  },
  {
    trecho: '<div class="title">',
    comentario: [
      "BLOCO: titulo do documento, numero da proposta (so fora da previa), data e hora de emissao.",
      "Usa numero, dataEmissao e horaEmissao.",
    ],
  },
  {
    trecho: "<h3>Cliente</h3>",
    comentario: [
      "BLOCO: dados do cliente. Usa todo o objeto cliente: razaoSocial, nomeFantasia (opcional),",
      "rotuloDocumento, documento, logradouro, numero, complemento (opcional), bairro, cidade, uf e cep.",
    ],
  },
  {
    trecho: "{{#if orgao.temDados}}",
    comentario: [
      "BLOCO: dados do orgao (processo, setor, contatos). O bloco inteiro some quando orgao.temDados e falso;",
      "cada campo interno e opcional e fica protegido por if.",
    ],
  },
  {
    trecho: '<table class="itens">',
    comentario: [
      "BLOCO: tabela de itens. O cabecalho se repete a cada pagina e cada linha nao quebra no meio.",
      "Colunas: codigo, descricao, unidade, quantidade, valor unitario e total.",
    ],
  },
  {
    trecho: "{{#each itens}}",
    comentario: [
      "LACO: uma linha por item. Dentro do each o escopo e o item: codigo, nome, descricaoCurta (opcional),",
      "unidade, quantidade, valorUnitario e total. Para variaveis de fora do laco use ../ antes do nome.",
    ],
  },
  {
    trecho: '<div class="total">',
    comentario: ["BLOCO: total geral da proposta. Usa totalGeral."],
  },
  {
    trecho: "<h3>Condições</h3>",
    comentario: ["BLOCO: condicoes comerciais. Usa validade e prazoEntrega."],
  },
  {
    trecho: "<h3>Dados bancários</h3>",
    comentario: [
      "BLOCO: dados bancarios para pagamento. Usa banco.bancoNome, banco.agencia, banco.conta,",
      "banco.documentoTitular e banco.titular.",
    ],
  },
  {
    trecho: "{{#if observacao}}",
    comentario: ["BLOCO: observacoes. So existe quando observacao tem texto (opcional)."],
  },
  {
    trecho: "{{#if assinante}}",
    comentario: [
      "BLOCO: assinatura. So existe quando ha assinante; dentro dele, cargo e cpf sao opcionais.",
      "Usa assinante.nome, assinante.cargo e assinante.cpf.",
    ],
  },
];

const ANCORAS_ORCAMENTO: Ancora[] = [
  {
    trecho: "<title>",
    comentario: ["BLOCO: titulo da aba/documento. Usa idorcamento e empresaNome."],
  },
  {
    trecho: "<style>",
    comentario: [
      "BLOCO: CSS embutido do documento (A4, margem 0, fontes do sistema, sem fonte ou imagem externa).",
      "A cor principal vem de empresaCor na variavel CSS --primary; as demais cores ficam em variaveis CSS.",
    ],
  },
  {
    trecho: "{{#if pencilsTopUrl}}<img",
    comentario: [
      "BLOCO: faixas decorativas de lapis (pencilsTopUrl e pencilsBottomUrl). O servidor NAO fornece essas",
      "variaveis: as faixas sao decorativas e inertes e podem ser removidas sem perder dado algum.",
    ],
  },
  {
    trecho: '<header class="doc-header">',
    comentario: [
      "BLOCO: cabecalho. Logo (so se existir), empresaNome, empresaCnpj, empresaEndereco, telefones, e-mail,",
      "instagram (cada contato so quando existe) e o numero e a data do orcamento (idorcamento, dataorcamento).",
    ],
  },
  {
    trecho: '<div class="customer">',
    comentario: ["BLOCO: dados do cliente. Usa cliente.nome, cliente.telefone e cliente.email."],
  },
  {
    trecho: '<table class="items">',
    comentario: [
      "BLOCO: tabela de itens do orcamento. Colunas: numero, descricao, quantidade, valor unitario,",
      "valor original e total.",
    ],
  },
  {
    trecho: "{{#each itens}}",
    comentario: [
      "LACO: uma linha por item. Dentro do each o escopo e o item: sequenciaitem, produto.descricaoproduto,",
      "produto.descricaocurta (opcional), quantidadeitem, valoritem e orcamentovalorfinalitem.",
    ],
  },
  {
    trecho: "{{#if carimbos.itens.length}}",
    comentario: [
      "BLOCO: secao de carimbos (aprovacao visual). So existe quando ha carimbos; o each interno repete um",
      "cartao por carimbo com numero, descricao, dimensoes e carimbo.",
    ],
  },
  {
    trecho: '<div class="foot-row">',
    comentario: ["BLOCO: observacoes (observacoes) e quadro de totais (totais.valor e totais.desconto) lado a lado."],
  },
  {
    trecho: '<div class="section-label section-label--terms">',
    comentario: ["BLOCO: condicoes comerciais. Usa vendedorNome, validade, prazoEntrega e condicaoPagamento."],
  },
  {
    trecho: '<p class="signoff">',
    comentario: ["BLOCO: fecho do documento. Usa empresaNome."],
  },
];

const CONFIGS_BASE: Record<PdfTemplateFamilia, ConfigBase> = {
  [PdfTemplateFamilia.ORCAMENTO]: {
    arquivoPreset: "quote-default.hbs",
    titulo: "ORCAMENTO",
    notasPagina: [
      "Documento de UMA unica pagina A4 (largura util de 794 px a 96 dpi, altura de 1122 px). O servidor mede a altura do conteudo e, se passar de uma pagina, reduz a escala para caber: conteudo muito longo fica pequeno, entao mantenha o layout compacto.",
      "A margem do PDF e zero: use @page com size A4 e margin 0 e controle o espaco com o padding do proprio layout.",
      "Nao use altura fixa maior que a pagina.",
      "Use fontes do sistema (Liberation Sans, Arial), como o template padrao.",
    ],
    lacos: [
      "{{#each itens}} ... {{/each}}: uma linha por item. Dentro do each o escopo e o item (sequenciaitem, produto.descricaoproduto, quantidadeitem, valoritem, orcamentovalorfinalitem); use ../ para variaveis de fora (ex.: ../totais.valor). @index, @first e @last estao disponiveis.",
      "{{#if carimbos.itens.length}} ... {{/if}} com {{#each carimbos.itens}} dentro: a secao de carimbos so existe quando ha carimbos.",
      "{{#if observacoes}} ... {{/if}}: bloco de observacoes; o servidor sempre envia texto (padrao Sem observacoes).",
      "{{#if totais.desconto}} ... {{else}} ... {{/if}}: o desconto chega sempre formatado (R$ 0,00 quando nao ha desconto).",
      "Campos opcionais (empresaLogoUrl, empresaTelefones, empresaEmail, empresaInstagram, produto.descricaocurta): sempre dentro de um if.",
    ],
    catalogo: CATALOGO_ORCAMENTO,
    ancoras: ANCORAS_ORCAMENTO,
    montarContexto: () => montarContextoOrcamento(MOCK_QUOTE_PAYLOAD, EMPRESA_EXEMPLO_ORCAMENTO),
  },
  [PdfTemplateFamilia.PROPOSTA]: {
    arquivoPreset: "proposta-institucional.hbs",
    titulo: "PROPOSTA COMERCIAL",
    notasPagina: [
      "Documento A4 com varias paginas e SEM escala: o conteudo flui e quebra de pagina como um HTML impresso.",
      "As margens sao do servidor: 16 mm no topo, 18 mm embaixo e 14 mm nas laterais. Nao defina margem em @page (so size A4).",
      'O rodape "Pagina N de M" e desenhado pelo servidor: nao desenhe rodape nem numeracao de pagina.',
      "Tabela de itens: mantenha o cabecalho repetido a cada pagina (display table-header-group no thead) e as linhas inteiras (page-break-inside avoid).",
      "Blocos (cliente, condicoes, banco, assinatura) com page-break-inside avoid. Nao use altura fixa nem 100vh.",
      "Previa: quando previa for verdadeiro, imprima a marca d'agua; ela se repete em todas as paginas.",
    ],
    lacos: [
      "{{#each itens}} ... {{/each}}: repete uma linha por item. Dentro do each o escopo e o item (codigo, nome, quantidade...); use ../ para variaveis de fora (ex.: ../totalGeral). @index, @first e @last estao disponiveis.",
      "{{#if orgao.temDados}} ... {{/if}}: protege o bloco inteiro do orgao; dentro dele proteja cada campo opcional com if.",
      "{{#if assinante}} ... {{/if}}: o bloco de assinatura so existe quando ha assinante; dentro dele proteja cargo e cpf com if.",
      "{{#if previa}} ... {{/if}}: marca d'agua da previa. {{#if numero}} ... {{/if}}: o numero so existe fora da previa.",
      "Campos opcionais (nomeFantasia, complemento, descricaoCurta, observacao, logo, telefones, e-mail): sempre dentro de um if.",
    ],
    catalogo: CATALOGO_PROPOSTA,
    ancoras: ANCORAS_PROPOSTA,
    montarContexto: () => montarContextoProposta(PROPOSTA_MOCK) as unknown as Record<string, unknown>,
  },
};

function configDa(familia: PdfTemplateFamilia): ConfigBase {
  return CONFIGS_BASE[familia];
}

/** Contexto de exemplo (builder real + mock fixo) de uma familia. */
export function contextoDeExemplo(familia: PdfTemplateFamilia): Record<string, unknown> {
  return configDa(familia).montarContexto();
}

/** Catalogo de variaveis documentadas de uma familia. */
export function catalogoDa(familia: PdfTemplateFamilia): VariavelDoc[] {
  return configDa(familia).catalogo;
}

// ---------------------------------------------------------------------------
// Geracao
// ---------------------------------------------------------------------------

/** Mesmos 3 candidatos de PropostasPdfService; o Dockerfile copia a pasta para apps/backend/templates. */
function lerPreset(nome: string): string {
  const candidatos = [
    path.resolve(process.cwd(), "apps/backend/templates", nome),
    path.resolve(process.cwd(), "templates", nome),
    path.resolve(__dirname, "../../../templates", nome),
  ];
  const achado = candidatos.find((c) => existsSync(c));
  if (!achado) {
    throw new Error(`Template padrao "${nome}" nao encontrado para gerar o template base.`);
  }
  return readFileSync(achado, "utf-8");
}

/** Remove o comentario de cabecalho de UMA bang no inicio do preset (as instrucoes o substituem). */
function removerCabecalho(fonte: string): string {
  return fonte.replace(/^\s*\{\{![^-][\s\S]*?\}\}[ \t]*\r?\n/, "");
}

function inserirAncoras(corpo: string, ancoras: Ancora[]): string {
  const insercoes = ancoras.map((ancora) => {
    const ocorrencias = corpo.split(ancora.trecho).length - 1;
    if (ocorrencias !== 1) {
      throw new Error(
        `Ancora "${ancora.trecho}" deveria ocorrer exatamente uma vez no template padrao, mas ocorre ${ocorrencias}.`,
      );
    }
    const posicao = corpo.indexOf(ancora.trecho);
    const inicioLinha = corpo.lastIndexOf("\n", posicao) + 1;
    const indentacao = /^[ \t]*/.exec(corpo.slice(inicioLinha))?.[0] ?? "";
    const [primeira, ...resto] = ancora.comentario;
    const linhas = [`${indentacao}{{!-- ${primeira}`, ...resto.map((l) => `${indentacao}     ${l}`)];
    linhas[linhas.length - 1] += " --}}";
    return { inicioLinha, texto: `${linhas.join("\n")}\n` };
  });
  // Do fim para o inicio, para as posicoes calculadas no original continuarem validas.
  let resultado = corpo;
  for (const { inicioLinha, texto } of insercoes.sort((a, b) => b.inicioLinha - a.inicioLinha)) {
    resultado = resultado.slice(0, inicioLinha) + texto + resultado.slice(inicioLinha);
  }
  return resultado;
}

/**
 * Gera o template base (.hbs) da familia: instrucoes para IA + template padrao anotado. O nome do arquivo
 * vem SO da tabela de configuracao (nunca de entrada do usuario). O contexto e montado uma unica vez.
 */
export function gerarTemplateBase(familia: PdfTemplateFamilia): string {
  const config = configDa(familia);
  const corpo = inserirAncoras(removerCabecalho(lerPreset(config.arquivoPreset)), config.ancoras);
  const contexto = config.montarContexto();
  return `${montarInstrucoes(config, contexto)}\n\n${corpo}`;
}
