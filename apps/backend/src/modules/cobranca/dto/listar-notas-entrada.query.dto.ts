import { Type } from "class-transformer";
import { IsIn, IsInt, IsOptional, Length, Matches, Max, Min } from "class-validator";

/**
 * Query do GET /cobranca/notas-entrada (Fase 60). Todos os filtros sao opcionais; datas AAAA-MM-DD
 * (dia de Sao Paulo, inclusive). Parametro desconhecido da 400 (forbidNonWhitelisted).
 */
export class ListarNotasEntradaQueryDto {
  @IsOptional()
  @IsIn(["nfse", "nfe"], { message: "tipo deve ser nfse ou nfe." })
  tipo?: "nfse" | "nfe";

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "de deve estar no formato AAAA-MM-DD." })
  de?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "ate deve estar no formato AAAA-MM-DD." })
  ate?: string;

  /** Texto livre: numero, nome ou documento do emitente. */
  @IsOptional()
  @Length(2, 60, { message: "busca deve ter de 2 a 60 caracteres." })
  busca?: string;

  @IsOptional()
  @IsIn(["true", "false"], { message: "incluirCanceladas deve ser true ou false." })
  incluirCanceladas?: "true" | "false";

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limite?: number;
}
