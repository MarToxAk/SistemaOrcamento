import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, Max, Min } from "class-validator";

/**
 * Corpo do POST /cobranca/notas-entrada/zip (quick 261212-cmy, D-16): ids das notas de entrada marcadas na tela.
 * Maximo de 50 por pedido, o mesmo limite do ZIP das notas emitidas (LIMITE_NOTAS_ZIP).
 */
export class BaixarNotasEntradaZipDto {
  @IsArray({ message: "Selecione de 1 a 50 notas." })
  @ArrayMinSize(1, { message: "Selecione de 1 a 50 notas." })
  @ArrayMaxSize(50, { message: "Selecione de 1 a 50 notas." })
  @IsInt({ each: true, message: "Cada nota deve ser um número inteiro." })
  @Min(1, { each: true, message: "Cada nota deve ser um número inteiro positivo." })
  @Max(2147483647, { each: true, message: "Identificador de nota inválido." })
  ids!: number[];
}
