import { Transform } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  registerDecorator,
} from "class-validator";
import type { ValidationArguments } from "class-validator";

/**
 * DTOs da importacao e da revisao de respostas (Fase 61, D-03, D-06). Precos viajam como TEXTO e sao lidos por
 * interpretarPreco no servico, nunca como number (T-61-21). O servico aplica as regras de negocio; aqui so
 * formato e tamanho.
 */

const aparar = ({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value);

export const SITUACOES_RESPOSTA = ["PENDENTE", "ACEITA", "DESCARTADA"] as const;

/** Exatamente um dos conteudos: csv usa `texto`, xlsx usa `conteudoBase64`. */
function ConteudoCoerente() {
  return (alvo: object, propriedade: string) =>
    registerDecorator({
      name: "conteudoCoerente",
      target: alvo.constructor,
      propertyName: propriedade,
      options: {
        message: (a: ValidationArguments) =>
          (a.object as ImportarArquivoDto).formato === "xlsx"
            ? "Para xlsx envie somente conteudoBase64."
            : "Para csv envie somente texto.",
      },
      validator: {
        validate: (_valor: unknown, args?: ValidationArguments) => {
          const o = args?.object as ImportarArquivoDto;
          if (o.formato === "csv") return typeof o.texto === "string" && o.conteudoBase64 === undefined;
          if (o.formato === "xlsx") return typeof o.conteudoBase64 === "string" && o.texto === undefined;
          return true;
        },
      },
    });
}

export class ImportarArquivoDto {
  @IsIn(["fornecedor", "concorrente"])
  tipo!: "fornecedor" | "concorrente";

  @IsIn(["csv", "xlsx"])
  @ConteudoCoerente()
  formato!: "csv" | "xlsx";

  @Transform(aparar)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  arquivoNome!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100000)
  texto?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120000)
  @Matches(/^[A-Za-z0-9+/]*={0,2}$/, { message: "conteudoBase64 invalido" })
  conteudoBase64?: string;
}

export class ModeloQueryDto {
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @Matches(/^[Ff]\d{2,3}$/, { message: "fornecedor deve ter o formato F01" })
  fornecedor?: string;
}

/** Modelo xlsx: o fornecedor e obrigatorio (um arquivo por fornecedor). */
export class ModeloXlsxQueryDto {
  @Transform(aparar)
  @IsString()
  @Matches(/^[Ff]\d{2,3}$/, { message: "fornecedor deve ter o formato F01" })
  fornecedor!: string;
}

export class AtualizarRespostaDto {
  /** Texto na mesma gramatica do CSV ("12,50", "1.234,50", "12.50"). */
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(30)
  precoUnitario?: string;

  /** null limpa o prazo. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  prazoDias?: number | null;

  /** null ou vazio limpa a observacao. */
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(500)
  observacao?: string | null;

  @IsOptional()
  @IsIn(SITUACOES_RESPOSTA)
  situacao?: (typeof SITUACOES_RESPOSTA)[number];
}

/** Informe `ids` OU `todasPendentes: true` (o servico recusa os dois ou nenhum com 400). */
export class AceitarRespostasDto {
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsUUID("all", { each: true })
  ids?: string[];

  @IsOptional()
  @IsBoolean()
  todasPendentes?: boolean;
}

export class LancarRespostaManualDto {
  @Transform(aparar)
  @IsString()
  @Matches(/^[Ii]\d{2,6}$/, { message: "itemCodigo deve ter o formato I01" })
  itemCodigo!: string;

  @Transform(aparar)
  @IsString()
  @Matches(/^[Ff]\d{2,6}$/, { message: "fornecedorCodigo deve ter o formato F01" })
  fornecedorCodigo!: string;

  @Transform(aparar)
  @IsString()
  @MaxLength(30)
  precoUnitario!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  prazoDias?: number | null;

  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(500)
  observacao?: string | null;
}

/** Edicao de um preco de concorrente na revisao. Preco em texto (mesma gramatica do CSV); url so http ou https. */
export class AtualizarConcorrenteDto {
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(30)
  preco?: string;

  /** null ou vazio limpa a url. */
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(500)
  url?: string | null;

  /** AAAA-MM-DD; null ou vazio limpa a data. */
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(10)
  dataConsulta?: string | null;

  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(500)
  observacao?: string | null;

  @IsOptional()
  @IsIn(SITUACOES_RESPOSTA)
  situacao?: (typeof SITUACOES_RESPOSTA)[number];
}

/** Informe `ids` OU `todasPendentes: true`. */
export class AceitarConcorrentesDto {
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsUUID("all", { each: true })
  ids?: string[];

  @IsOptional()
  @IsBoolean()
  todasPendentes?: boolean;
}
