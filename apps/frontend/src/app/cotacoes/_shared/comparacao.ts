/**
 * Regras puras da comparacao, dos pedidos e do envio (Fase 61, plano 61-15). Importa apenas o comparador de decimais
 * em texto de ./precos e usa so sintaxe apagavel pelo type stripping do Node. O navegador NAO calcula dinheiro:
 * estas funcoes escolhem destaque, montam corpos de requisicao e traduzem codigos do servidor em texto de tela.
 */
import { compararDecimais } from "./precos";

interface OfertaMinima {
  fornecedorCodigo: string;
  precoUnitario: string;
  melhor: boolean;
}

interface ItemMinimo {
  ofertas: ReadonlyArray<OfertaMinima>;
}

export type DestaqueOferta = "melhor" | "empate" | "normal" | "sem";

export interface Permissao {
  ok: boolean;
  /** Motivo em portugues quando `ok` e false; null quando liberado. */
  motivo: string | null;
}

/** "Todos os itens (10)", "8 de 10 itens" ou "Nenhum item cotado". */
export function rotuloCobertura(f: { itensCotados: number; totalItens: number }): string {
  if (!(f.itensCotados > 0)) return "Nenhum item cotado";
  if (f.itensCotados >= f.totalItens) return `Todos os itens (${f.totalItens})`;
  return `${f.itensCotados} de ${f.totalItens} itens`;
}

/**
 * Destaque da celula do fornecedor num item: "melhor" para a oferta vencedora, "empate" para outra oferta com o mesmo
 * menor preco, "normal" para as demais e "sem" quando o fornecedor nao cotou o item. Compara texto decimal.
 */
export function destaqueDaOferta(item: ItemMinimo, fornecedorCodigo: string): DestaqueOferta {
  const oferta = item.ofertas.find((o) => o.fornecedorCodigo === fornecedorCodigo);
  if (!oferta) return "sem";
  if (oferta.melhor) return "melhor";
  const vencedora = item.ofertas.find((o) => o.melhor);
  if (vencedora && compararDecimais(oferta.precoUnitario, vencedora.precoUnitario) === 0) return "empate";
  return "normal";
}

/** Quantas ofertas aceitas existem na comparacao (contagem, nao soma de dinheiro). */
export function contarOfertas(itens: ReadonlyArray<ItemMinimo>): number {
  let n = 0;
  for (const item of itens) n += item.ofertas.length;
  return n;
}

/** Corpo manual do pedido: so codigos de item e de fornecedor, em ordem de item; escolhas vazias sao descartadas. */
export function montarEscolhasManuais(
  selecao: Readonly<Record<string, string | null | undefined>>,
): Array<{ itemCodigo: string; fornecedorCodigo: string }> {
  const itens = Object.keys(selecao).sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
  const escolhas: Array<{ itemCodigo: string; fornecedorCodigo: string }> = [];
  for (const itemCodigo of itens) {
    const fornecedorCodigo = selecao[itemCodigo];
    if (typeof fornecedorCodigo === "string" && fornecedorCodigo.trim() !== "") {
      escolhas.push({ itemCodigo, fornecedorCodigo: fornecedorCodigo.trim() });
    }
  }
  return escolhas;
}

/** Pedidos so saem de cotacao Aberta ou Fechada e com ao menos uma resposta aceita. */
export function podeGerarPedidos(entrada: { statusCotacao: string; respostasAceitas: number }): Permissao {
  if (entrada.statusCotacao !== "ABERTA" && entrada.statusCotacao !== "FECHADA") {
    return entrada.statusCotacao === "CANCELADA"
      ? { ok: false, motivo: "A cotação está cancelada: não é possível gerar pedidos." }
      : { ok: false, motivo: "Abra a cotação para gerar pedidos." };
  }
  if (!(entrada.respostasAceitas > 0)) {
    return { ok: false, motivo: "Aceite ao menos um preço na etapa Respostas para gerar pedidos." };
  }
  return { ok: true, motivo: null };
}

/** A cotacao so e enviada aos fornecedores enquanto esta Aberta. */
export function podeEnviarCotacao(statusCotacao: string): Permissao {
  if (statusCotacao === "ABERTA") return { ok: true, motivo: null };
  return { ok: false, motivo: "A cotação precisa estar Aberta para ser enviada aos fornecedores." };
}

/** O pedido de compra sai com a cotacao Aberta ou Fechada. */
export function podeEnviarPedido(statusCotacao: string): Permissao {
  if (statusCotacao === "ABERTA" || statusCotacao === "FECHADA") return { ok: true, motivo: null };
  return { ok: false, motivo: "O pedido só pode ser enviado com a cotação Aberta ou Fechada." };
}

/** Disponibilidade de um canal para um fornecedor: canal ligado no servidor e contato valido (so o booleano). */
export function podeEnviarPor(entrada: {
  canalEstado: { ativo: boolean; motivo?: string } | null | undefined;
  fornecedor: { whatsappValido: boolean; emailValido: boolean } | null | undefined;
  canal: "chatwoot" | "email";
}): Permissao {
  const { canalEstado, fornecedor, canal } = entrada;
  if (!canalEstado || canalEstado.ativo !== true) {
    const motivo = canalEstado && typeof canalEstado.motivo === "string" && canalEstado.motivo.trim() !== ""
      ? canalEstado.motivo
      : "Canal desligado ou não configurado.";
    return { ok: false, motivo };
  }
  if (canal === "chatwoot" && !(fornecedor && fornecedor.whatsappValido)) {
    return { ok: false, motivo: "Fornecedor sem WhatsApp válido" };
  }
  if (canal === "email" && !(fornecedor && fornecedor.emailValido)) {
    return { ok: false, motivo: "Fornecedor sem e-mail válido" };
  }
  return { ok: true, motivo: null };
}

/** Rotulo amigavel de um codigo de erro do envio; codigo desconhecido ou ausente vira "Erro no envio". */
export function rotuloErroEnvio(codigo: string | null | undefined): string {
  switch (codigo) {
    case "CANAL_INDISPONIVEL":
      return "Canal desligado ou não configurado";
    case "CONTATO_AUSENTE":
      return "Fornecedor sem contato para este canal";
    case "JA_ENVIADO":
      return "Já enviado antes (marque Reenviar)";
    case "ENVIO_FALHOU":
      return "Falha no envio";
    default:
      return "Erro no envio";
  }
}

const ROTULO_CANAL: Record<string, string> = { chatwoot: "WhatsApp", email: "E-mail" };

/** "WhatsApp" ou "E-mail"; canal desconhecido volta como veio. */
export function rotuloCanal(canal: string): string {
  return ROTULO_CANAL[canal] ?? canal;
}

const ROTULO_AVISO: Record<string, string> = {
  link_indisponivel: "Enviado sem o link (APP_BASE_URL não configurada)",
  planilha_nao_enviada: "A planilha não foi entregue; o texto e o link foram enviados",
  planilha_indisponivel: "Enviado sem a planilha",
  pdf_indisponivel: "Enviado sem o PDF do pedido",
  pdf_nao_enviado: "O PDF não foi entregue; o texto do pedido foi enviado",
};

/** Texto de um aviso do servidor; aviso desconhecido e ignorado (nunca se mostra texto cru do servidor). */
export function rotuloAviso(aviso: string): string | null {
  return ROTULO_AVISO[aviso] ?? null;
}

/**
 * Linhas de tela de UM resultado de canal: a primeira diz o que aconteceu (enviado, erro com o rotulo do codigo ou
 * ignorado com o motivo) e as seguintes trazem os avisos conhecidos.
 */
export function textoResultadoEnvio(resultado: {
  canal: string;
  status: string;
  codigo?: string;
  mensagem?: string;
  avisos?: ReadonlyArray<string>;
}): string[] {
  const canal = rotuloCanal(resultado.canal);
  const linhas: string[] = [];
  if (resultado.status === "enviado") {
    linhas.push(`${canal}: enviado`);
  } else if (resultado.status === "ignorado") {
    const motivo = resultado.mensagem && resultado.mensagem.trim() !== "" ? resultado.mensagem : rotuloErroEnvio(resultado.codigo);
    linhas.push(`${canal}: não enviado - ${motivo}`);
  } else {
    linhas.push(`${canal}: erro - ${rotuloErroEnvio(resultado.codigo)}`);
  }
  for (const aviso of resultado.avisos ?? []) {
    const texto = rotuloAviso(aviso);
    if (texto) linhas.push(`${canal}: ${texto}`);
  }
  return linhas;
}

interface EntradaFilaMinima {
  fornecedorId: string;
  estado: string;
}

/** Primeira entrada que ainda aguarda envio, ou null. Nunca devolve entrada enquanto outra esta enviando. */
export function proximaFila<T extends EntradaFilaMinima>(fila: ReadonlyArray<T>): T | null {
  if (fila.some((e) => e.estado === "enviando")) return null;
  return fila.find((e) => e.estado === "aguardando") ?? null;
}

/** Marca o fornecedor como "enviando". Lanca quando ja ha um envio em andamento ou o fornecedor nao aguarda. */
export function iniciarEnvioFila<T extends EntradaFilaMinima>(fila: ReadonlyArray<T>, fornecedorId: string): T[] {
  if (fila.some((e) => e.estado === "enviando")) {
    throw new Error("Já existe um envio em andamento: aguarde terminar antes de iniciar outro.");
  }
  const alvo = fila.find((e) => e.fornecedorId === fornecedorId);
  if (!alvo || alvo.estado !== "aguardando") {
    throw new Error("Este fornecedor não está aguardando envio na fila.");
  }
  return fila.map((e) => (e.fornecedorId === fornecedorId ? { ...e, estado: "enviando" } : e)) as T[];
}

/** Fecha o envio em andamento do fornecedor com o resultado ("enviado" ou "erro"). */
export function concluirEnvioFila<T extends EntradaFilaMinima>(
  fila: ReadonlyArray<T>,
  fornecedorId: string,
  resultado: "enviado" | "erro",
): T[] {
  return fila.map((e) => (e.fornecedorId === fornecedorId && e.estado === "enviando" ? { ...e, estado: resultado } : e)) as T[];
}

/** Para a fila: o que ainda aguardava fica "cancelado"; o que ja foi enviado ou falhou permanece. */
export function pararFila<T extends EntradaFilaMinima>(fila: ReadonlyArray<T>): T[] {
  return fila.map((e) => (e.estado === "aguardando" ? { ...e, estado: "cancelado" } : e)) as T[];
}
