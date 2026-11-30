import { HttpException } from "@nestjs/common";

/** Codigos de erro do modulo de propostas (Fase 55). Mensagens em portugues, sem detalhes internos. */
export type PropostaCodigo =
  | "PROPOSTA_NAO_ENCONTRADA"
  | "PROPOSTA_NAO_EDITAVEL"
  | "PRODUTO_INEXISTENTE"
  | "PRECO_INDISPONIVEL"
  | "QUANTIDADE_FRACIONADA"
  | "LIMITE_ITENS"
  | "CLIENTE_INEXISTENTE"
  | "CLIENTE_OBRIGATORIO"
  | "SEM_ITENS"
  | "ASSINANTE_OBRIGATORIO"
  | "TRANSICAO_INVALIDA"
  | "EXCLUSAO_NAO_PERMITIDA"
  | "LANCAMENTO_EM_ANDAMENTO"
  | "PDF_INDISPONIVEL"
  | "VALOR_INVALIDO"
  | "PRECO_SEM_VALOR"
  | "NOME_OBRIGATORIO"
  | "LANCAR_INDISPONIVEL"
  | "JA_LANCADA_NO_ATHOS"
  | "ENVIO_NAO_PERMITIDO"
  | "CHATWOOT_INDISPONIVEL"
  | "CONVERSA_NAO_ENCONTRADA"
  | "CHATWOOT_FALHA"
  | "ENVIO_LIMITE"
  | "CLIENTE_SEM_CONTATO"
  | "CONVERSA_DE_OUTRO_CLIENTE";

/** Erro legivel pelo frontend: corpo { statusCode, codigo, mensagem } (mesmo formato de OrcamentoAthosError). */
export class PropostaError extends HttpException {
  readonly codigo: PropostaCodigo;

  constructor(codigo: PropostaCodigo, mensagem: string, status: number) {
    super({ statusCode: status, codigo, mensagem }, status);
    this.name = "PropostaError";
    this.codigo = codigo;
  }
}
