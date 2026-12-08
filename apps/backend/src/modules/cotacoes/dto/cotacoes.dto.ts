import { Transform, Type } from "class-transformer";
import { CotacaoStatus } from "@prisma/client";
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";

/**
 * DTOs do modulo de cotacoes (Fase 61). Texto livre e aparado (trim) antes de validar o tamanho.
 */

const aparar = ({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value);

/** Cabecalho da cotacao: tudo opcional (D-23). */
export class CriarCotacaoDto {
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(120)
  titulo?: string;

  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(2000)
  observacao?: string;
}

/** Edicao do cabecalho (so RASCUNHO ou ABERTA): texto vazio ou null limpa o campo; ao menos um campo. */
export class AtualizarCotacaoDto {
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(120)
  titulo?: string | null;

  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(2000)
  observacao?: string | null;
}

export class ListarCotacoesQueryDto {
  @IsOptional()
  @IsEnum(CotacaoStatus)
  status?: CotacaoStatus;

  /** Numero (C-0002 ou 2) ou parte do titulo. */
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(60)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  pagina?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  tamanho?: number;
}
