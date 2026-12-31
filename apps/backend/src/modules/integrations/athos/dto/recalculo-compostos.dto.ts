import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  Min,
  ValidateNested,
} from "class-validator";

import { BaseSoma } from "../athos-composto-custo.util";
import { CreateProdutoCompostoDto } from "./create-produto-composto.dto";

const BASES_SOMA: BaseSoma[] = ["unidade", "caixa"];

/** Composto escolhido pelo operador e, quando preciso, o que a soma dos itens representa. */
export class EscolhaRecalculoDto {
  @ApiProperty({ example: 29562, description: "ID do composto" })
  @Type(() => Number)
  @IsInt()
  idproduto!: number;

  @ApiPropertyOptional({
    enum: BASES_SOMA,
    description:
      "unidade: caixa = soma x quantidadecaixa; caixa: caixa = soma. " +
      "Obrigatoria para gravar quando a previa traz base null",
  })
  @IsOptional()
  @IsIn(BASES_SOMA)
  base?: BaseSoma;
}

export class PreviaRecalculoCompostosDto {
  @ApiPropertyOptional({ example: 4, description: "Novo custo da caixa a simular" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  valorcustocaixa?: number;

  @ApiPropertyOptional({ example: 1, description: "Nova quantidade por caixa a simular" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  quantidadecaixa?: number;

  @ApiPropertyOptional({ description: "Novo custo unitario a simular" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  valorcustounitario?: number;

  @ApiPropertyOptional({ description: "Novo custo real da caixa a simular" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  custorealcaixa?: number;

  @ApiPropertyOptional({ description: "Novo custo real unitario a simular" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  custorealunitario?: number;

  @ApiPropertyOptional({
    type: [CreateProdutoCompostoDto],
    description: "Composicao simulada do produto (substitui a atual). Nao combinar com campos de custo",
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateProdutoCompostoDto)
  composicao?: CreateProdutoCompostoDto[];

  @ApiPropertyOptional({
    type: [EscolhaRecalculoDto],
    description: "Compostos a considerar confirmados na simulacao, com a base escolhida",
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => EscolhaRecalculoDto)
  confirmar?: EscolhaRecalculoDto[];
}

export class ConfirmacaoRecalculoDto extends EscolhaRecalculoDto {
  @ApiProperty({
    example: 8,
    description: "custoNovo (da caixa) exibido pela previa para a base escolhida",
  })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  custoNovo!: number;
}

export class AplicarRecalculoCompostosDto {
  @ApiProperty({ type: [ConfirmacaoRecalculoDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => ConfirmacaoRecalculoDto)
  confirmacoes!: ConfirmacaoRecalculoDto[];
}
