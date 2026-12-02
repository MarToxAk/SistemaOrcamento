import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, Max, Min } from "class-validator";

/**
 * Corpo do POST /cobranca/notas/por-titulos (Fase 59, D-08/D-13): de 1 a 200 ids de conta_receber
 * do Athos, inteiros positivos que cabem em int4. O limite protege o Athos (uma consulta por leitor).
 */
export class NotasPorTitulosDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(2147483647, { each: true })
  idcontasReceber!: number[];
}
