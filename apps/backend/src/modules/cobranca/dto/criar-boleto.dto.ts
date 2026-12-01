import { ArrayMinSize, IsArray, IsBoolean, IsDateString, IsInt, IsOptional, IsPositive, IsString, MaxLength } from "class-validator";

export class CriarBoletoDto {
  @IsInt()
  @IsPositive()
  idclienteAthos!: number;

  @IsArray()
  @ArrayMinSize(1)
  @IsInt({ each: true })
  @IsPositive({ each: true })
  idcontasReceber!: number[];

  @IsDateString()
  expireAt!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  observacao?: string;

  /**
   * Opt-in (padrao false), somente na primeira emissao: depois de emitir o boleto, troca o vencimento
   * dos titulos no Athos para expireAt (como "Alterar Venc." do Athos). Quick 261130-p5k.
   */
  @IsOptional()
  @IsBoolean({ message: "trocarVencimentoAthos deve ser verdadeiro ou falso." })
  trocarVencimentoAthos?: boolean;
}
