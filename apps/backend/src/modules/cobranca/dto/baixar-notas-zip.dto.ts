import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from "class-validator";

/**
 * Uma NF-e do ZIP, em um de dois formatos:
 * - `{ idnota }` (Fase 59, D-16): nota lida direto da tabela nota do Athos;
 * - legado `{ cobrancaBoletoId, numero }` (Fase 47): o XML vem do Athos pelos titulos do boleto.
 * O par legado so e validado (e exigido) quando `idnota` nao e enviado.
 */
export class NotaNfeZipDto {
  @ValidateIf((o: NotaNfeZipDto) => o.idnota !== undefined)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  idnota?: number;

  @ValidateIf((o: NotaNfeZipDto) => o.idnota === undefined)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  cobrancaBoletoId?: number;

  @ValidateIf((o: NotaNfeZipDto) => o.idnota === undefined)
  @IsString()
  @Matches(/^\d{1,15}$/, { message: "numero deve conter apenas digitos (ate 15)." })
  numero?: string;
}

/**
 * Corpo do POST /cobranca/notas/zip (Fase 47, D-12). Maximo de 50 notas por pedido;
 * o limite somado (nfseIds + nfe) e conferido no servico (LIMITE_NOTAS_ZIP).
 */
export class BaixarNotasZipDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(2147483647, { each: true })
  nfseIds?: number[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => NotaNfeZipDto)
  nfe?: NotaNfeZipDto[];
}
