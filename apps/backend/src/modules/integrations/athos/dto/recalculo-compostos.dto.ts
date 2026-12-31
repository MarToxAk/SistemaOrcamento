import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  Min,
  ValidateNested,
} from "class-validator";

import { CreateProdutoCompostoDto } from "./create-produto-composto.dto";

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
    type: [Number],
    example: [29562],
    description: "Compostos a considerar confirmados na simulacao",
  })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  confirmar?: number[];
}

export class ConfirmacaoRecalculoDto {
  @ApiProperty({ example: 29562, description: "ID do composto a gravar" })
  @Type(() => Number)
  @IsInt()
  idproduto!: number;

  @ApiProperty({ example: 8, description: "custoNovo (da caixa) exibido pela previa" })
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
