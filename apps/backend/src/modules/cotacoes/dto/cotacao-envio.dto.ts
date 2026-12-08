import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsOptional } from "class-validator";

export const CANAIS_ENVIO = ["chatwoot", "email"] as const;
export type CanalEnvioDto = (typeof CANAIS_ENVIO)[number];

/**
 * Corpo dos envios (cotacao e pedido). Nao ha campo de destinatario: telefone e e-mail vem somente da linha do
 * fornecedor desta cotacao (T-61-57). Com forbidNonWhitelisted qualquer campo extra e 400.
 * `confirmar` e booleano aqui e o servico exige true: o envio sempre e uma decisao explicita do operador.
 */
export class EnviarDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @ArrayUnique()
  @IsIn(CANAIS_ENVIO, { each: true })
  canais!: CanalEnvioDto[];

  @IsBoolean()
  confirmar!: boolean;

  @IsOptional()
  @IsBoolean()
  reenviar?: boolean;
}
