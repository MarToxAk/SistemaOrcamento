import { Transform } from "class-transformer";
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateIf } from "class-validator";

const INT4_MAX = 2147483647;

export const ORIGENS_FORNECEDOR = ["athos", "registro", "sefaz", "manual"] as const;
export type OrigemFornecedor = (typeof ORIGENS_FORNECEDOR)[number];

const aparar = ({ value }: { value: unknown }): unknown => (typeof value === "string" ? value.trim() : value);

/**
 * Fornecedor da cotacao (Fase 61, D-11). Campos condicionais por `origem`:
 * - athos: `idfornecedorAthos` (nome, documento e contatos padrao vem do Athos);
 * - registro: `registroId` (copia a linha do cadastro proprio);
 * - sefaz: `documento` e `nome` do emitente da NF-e;
 * - manual: `nome` obrigatorio, `documento` opcional.
 * `whatsapp`, `email` e `observacao` completam o cadastro proprio (nunca o Athos). Texto vazio ou null limpa o campo.
 */
export class AdicionarFornecedorDto {
  @IsIn([...ORIGENS_FORNECEDOR])
  origem!: OrigemFornecedor;

  @ValidateIf((o: AdicionarFornecedorDto) => o.origem === "athos")
  @IsInt()
  @Min(1)
  @Max(INT4_MAX)
  idfornecedorAthos?: number;

  @ValidateIf((o: AdicionarFornecedorDto) => o.origem === "registro")
  @IsUUID()
  registroId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  nome?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  documento?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  whatsapp?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  email?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(600)
  observacao?: string | null;
}

/** Edicao do fornecedor DENTRO da cotacao; os contatos tambem sao gravados no cadastro quando ha vinculo. */
export class AtualizarFornecedorDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  nome?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  whatsapp?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  email?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(600)
  observacao?: string | null;
}

/** Query da busca de fornecedores (cadastro proprio, Athos e emitentes da SEFAZ). */
export class BuscarFornecedoresQueryDto {
  @Transform(aparar)
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  q!: string;
}
