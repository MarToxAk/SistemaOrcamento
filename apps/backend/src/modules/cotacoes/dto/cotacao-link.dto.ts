import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";

/** Gera (ou renova) o link de um fornecedor. Sem `validadeDias` vale COTACAO_LINK_VALIDADE_DIAS (padrao 7). */
export class GerarLinkDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  validadeDias?: number;
}

/** Um item da resposta publica. Todos os valores sao texto: quem interpreta e o validador compartilhado. */
export class ItemRespostaPublicaDto {
  @IsString()
  @Matches(/^[Ii]\d{2,3}$/, { message: "codigo do item invalido" })
  codigo!: string;

  @IsString()
  @MaxLength(30)
  preco!: string;

  @IsOptional()
  @IsString()
  @MaxLength(4)
  prazoDias?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  observacao?: string;
}

/** Corpo do POST publico: so a lista de itens. Nenhum campo escolhe fornecedor, cotacao ou id (whitelist do pipe). */
export class ResponderCotacaoPublicaDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ItemRespostaPublicaDto)
  itens!: ItemRespostaPublicaDto[];
}
