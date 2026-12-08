import { HttpException } from "@nestjs/common";

/**
 * Codigos de erro do modulo de cotacoes (Fase 61), declarados uma unica vez aqui para que nenhum plano
 * posterior edite este arquivo. Mensagens em portugues, sem nome de fornecedor, documento nem token.
 */
export type CotacaoCodigo =
  | "COTACAO_NAO_ENCONTRADA"
  | "COTACAO_NAO_EDITAVEL"
  | "TRANSICAO_INVALIDA"
  | "LIMITE_ITENS"
  | "LIMITE_FORNECEDORES"
  | "ITEM_NAO_ENCONTRADO"
  | "FORNECEDOR_NAO_ENCONTRADO"
  | "PRODUTO_INEXISTENTE"
  | "VALOR_INVALIDO"
  | "QUANTIDADE_FRACIONADA"
  | "WHATSAPP_INVALIDO"
  | "EMAIL_INVALIDO"
  | "ARQUIVO_INVALIDO"
  | "FORMATO_NAO_SUPORTADO"
  | "RESPOSTA_NAO_ENCONTRADA"
  | "COTACAO_SEM_ITENS"
  | "COTACAO_SEM_FORNECEDORES"
  | "COTACAO_COM_PEDIDO"
  | "FORNECEDOR_JA_NA_COTACAO"
  | "ITEM_JA_NO_PEDIDO"
  | "ESCOLHA_INVALIDA"
  | "SEM_RESPOSTAS_ACEITAS"
  | "PEDIDO_NAO_ENCONTRADO"
  | "CANAL_INDISPONIVEL"
  | "CONTATO_AUSENTE"
  | "JA_ENVIADO"
  | "ENVIO_FALHOU"
  | "LINK_INDISPONIVEL"
  | "ATHOS_INDISPONIVEL";

/** Erro legivel pelo frontend: corpo { statusCode, codigo, mensagem } (mesmo formato de PropostaError). */
export class CotacaoError extends HttpException {
  readonly codigo: CotacaoCodigo;

  constructor(codigo: CotacaoCodigo, mensagem: string, status: number) {
    super({ statusCode: status, codigo, mensagem }, status);
    this.name = "CotacaoError";
    this.codigo = codigo;
  }
}
