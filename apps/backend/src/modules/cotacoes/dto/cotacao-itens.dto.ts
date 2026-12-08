import { Transform } from "class-transformer";
import { IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min, ValidateIf } from "class-validator";

const INT4_MAX = 2147483647;

/** Quantidade viaja como texto; um numero JSON e aceito e convertido para texto antes da validacao. */
const paraTexto = ({ value }: { value: unknown }): unknown => (typeof value === "number" ? String(value) : value);

/**
 * Item da cotacao (Fase 61, D-07). Dois formatos, exatamente um por requisicao:
 * - do Athos: `idproduto` (nome, unidade, codigo de barras e fracionamento sao copiados do Athos);
 * - avulso: `nome` (1 a 200 caracteres), `unidade` opcional (padrao "UN").
 * A regra "um dos dois, nao os dois" e conferida no servico. Nenhum preco e aceito aqui.
 */
export class AdicionarItemDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(INT4_MAX)
  idproduto?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  nome?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  unidade?: string;

  @Transform(paraTexto)
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  quantidade!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  observacao?: string;
}

/** Edicao do item DENTRO da cotacao: nunca altera o Athos nem o snapshot nomeAthos. Ao menos um campo. */
export class AtualizarItemDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  nome?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  unidade?: string;

  @IsOptional()
  @Transform(paraTexto)
  @IsString()
  @MaxLength(30)
  quantidade?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  observacao?: string;
}

/** Associar (ou desfazer) o produto do Athos de um item: `null` desfaz; ausente e 400. */
export class AssociarProdutoDto {
  @ValidateIf((o: AssociarProdutoDto) => o.idproduto !== null)
  @IsInt()
  @Min(1)
  @Max(INT4_MAX)
  idproduto!: number | null;
}
