import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  IsDefined,
  IsIn,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  ValidateIf,
  ValidateNested,
} from "class-validator";

const ALIQUOTA = /^\d{1,3}(\.\d{1,10})?$/;

export class AliquotaAnexoDto {
  @ApiProperty({ description: "Aliquota efetiva de IBS do Simples Nacional, texto com ponto decimal (ate 10 casas)" })
  @IsString()
  @Matches(ALIQUOTA)
  pIBSSN!: string;

  @ApiProperty({ description: "Aliquota efetiva de CBS do Simples Nacional, texto com ponto decimal (ate 10 casas)" })
  @IsString()
  @Matches(ALIQUOTA)
  pCBSSN!: string;
}

/** Linha de aliquotas efetivas do periodo: ao menos um dos dois anexos de mercadorias. */
export class AliquotasEfetivasDto {
  @ApiPropertyOptional({ type: () => AliquotaAnexoDto, description: "Anexo I (comercio)" })
  // Sem nenhum dos anexos, anexoI e exigido e a requisicao e recusada
  @ValidateIf((o: AliquotasEfetivasDto) => o.anexoI !== undefined || o.anexoII === undefined)
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => AliquotaAnexoDto)
  anexoI?: AliquotaAnexoDto;

  @ApiPropertyOptional({ type: () => AliquotaAnexoDto, description: "Anexo II (industria)" })
  @ValidateIf((o: AliquotasEfetivasDto) => o.anexoII !== undefined)
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => AliquotaAnexoDto)
  anexoII?: AliquotaAnexoDto;
}

/** Nenhum campo tem valor padrao: classificacao, atividade e aliquotas vem sempre do aplicativo. */
export class ConferirIbsCbsDto {
  @ApiProperty({ description: "Data do fato gerador, no formato AAAA-MM-DD" })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  data!: string;

  @ApiProperty({ enum: ["55", "65"], description: "Modelo do documento: 55 (NF-e) ou 65 (NFC-e)" })
  @IsIn(["55", "65"])
  tpDoc!: string;

  @ApiProperty({ description: "Codigo de atividade do Simples Nacional do produto (1 ou 2 digitos)" })
  @IsString()
  @Matches(/^\d{1,2}$/)
  cAtivSN!: string;

  @ApiProperty({ description: "Classificacao tributaria de IBS/CBS a conferir (6 digitos)" })
  @IsString()
  @Matches(/^\d{6}$/)
  cclasstribibscbs!: string;

  @ApiPropertyOptional({ description: "NCM do produto (8 digitos). A calculadora nao prova que o NCM esta certo" })
  @IsOptional()
  @IsString()
  @Matches(/^\d{8}$/)
  ncm?: string;

  @ApiProperty({ description: "Base de calculo do item, texto com ponto decimal (ate 2 casas)" })
  @IsString()
  @Matches(/^\d{1,13}(\.\d{1,2})?$/)
  baseCalculo!: string;

  @ApiProperty({ type: () => AliquotasEfetivasDto, description: "Aliquotas efetivas do periodo, por anexo" })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => AliquotasEfetivasDto)
  aliquotasEfetivas!: AliquotasEfetivasDto;
}
