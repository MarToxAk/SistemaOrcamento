import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";

export class CreateProdutoDto {
  @ApiProperty({ example: "Papel A4 75g Resma 500fls", description: "Descricao do produto (obrigatorio)" })
  @IsString()
  @IsNotEmpty()
  descricaoproduto!: string;

  @ApiPropertyOptional({ example: "Papel A4", description: "Descricao curta (max 40 caracteres)" })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  descricaocurta?: string;

  @ApiPropertyOptional({ example: "7891234567890", description: "Codigo de barras 1" })
  @IsOptional()
  @IsString()
  codigobarra1?: string;

  @ApiPropertyOptional({ example: "7891234567891", description: "Codigo de barras 2" })
  @IsOptional()
  @IsString()
  codigobarra2?: string;

  @ApiPropertyOptional({ example: "REF-001", description: "Referencia interna do produto" })
  @IsOptional()
  @IsString()
  referencia?: string;

  @ApiPropertyOptional({ example: "48026190", description: "Codigo NCM do produto" })
  @IsOptional()
  @IsString()
  ncm?: string;

  @ApiPropertyOptional({ example: "Produto de alta qualidade", description: "Informacao adicional do produto" })
  @IsOptional()
  @IsString()
  informacaoadicional?: string;

  @ApiPropertyOptional({ example: "Observacao interna", description: "Observacao interna do produto" })
  @IsOptional()
  @IsString()
  observacao?: string;

  @ApiPropertyOptional({ example: 2, description: "ID da unidade de medida no Athos" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  idunidade?: number;

  @ApiPropertyOptional({ example: 2, description: "ID do departamento no Athos" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  iddepartamento?: number;

  @ApiPropertyOptional({ example: 5, description: "ID do grupo no Athos" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  idgrupo?: number;

  @ApiPropertyOptional({ example: 3, description: "ID da marca no Athos" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  idmarca?: number;

  @ApiPropertyOptional({ example: 42, description: "ID do fornecedor no Athos" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  idfornecedor?: number;

  @ApiPropertyOptional({ example: 1, description: "ID do deposito no Athos" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  iddeposito?: number;

  @ApiPropertyOptional({ example: 2, description: "ID da unidade tributaria no Athos" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  idunidadetrib?: number;

  @ApiPropertyOptional({ example: 29.9, description: "Valor de venda 1" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  valorvenda1?: number;

  @ApiPropertyOptional({ example: 30, description: "Margem de venda 1 (percentual)" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  margemvenda1?: number;

  @ApiPropertyOptional({ example: 28.5, description: "Valor de venda 2" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  valorvenda2?: number;

  @ApiPropertyOptional({ example: 27.0, description: "Valor de venda 3" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  valorvenda3?: number;

  @ApiPropertyOptional({ example: 26.5, description: "Valor de venda 4" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  valorvenda4?: number;

  @ApiPropertyOptional({ example: 25.9, description: "Valor de venda 5" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  valorvenda5?: number;

  @ApiPropertyOptional({ example: 24.9, description: "Valor de venda 6" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  valorvenda6?: number;

  @ApiPropertyOptional({ example: 22.5, description: "Valor de venda promocional" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  valorvendapromocao?: number;

  @ApiPropertyOptional({ example: 20.0, description: "Valor de venda atacado 1" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  valorvendaatacado1?: number;

  @ApiPropertyOptional({ example: 18.5, description: "Valor de custo unitario. Na criacao, se omitido, e derivado do custo informado; 0.01 apenas quando nenhum custo e informado" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  valorcustounitario?: number;

  @ApiPropertyOptional({ example: 0.01, description: "Valor de custo por caixa. Na criacao, se omitido, e derivado do custo informado; 0.01 apenas quando nenhum custo e informado" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  valorcustocaixa?: number;

  @ApiPropertyOptional({ example: 1, description: "Quantidade por caixa (default 1 na criacao)" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  quantidadecaixa?: number;

  @ApiPropertyOptional({ example: 0.01, description: "Custo real por caixa. Na criacao, se omitido, e derivado do custo informado; 0.01 apenas quando nenhum custo e informado" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  custorealcaixa?: number;

  @ApiPropertyOptional({ example: 0.01, description: "Custo real unitario. Na criacao, se omitido, e derivado do custo informado; 0.01 apenas quando nenhum custo e informado" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  custorealunitario?: number;

  @ApiPropertyOptional({ example: 15.0, description: "Desconto maximo permitido (0 a 100)" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  descontomaximo?: number;

  @ApiPropertyOptional({ example: false, description: "Tipo de produto: false = produto fisico, true = servico" })
  @IsOptional()
  @IsBoolean()
  tipoproduto?: boolean;

  @ApiPropertyOptional({ example: true, description: "Indica se o produto controla estoque" })
  @IsOptional()
  @IsBoolean()
  controlaestoque?: boolean;

  @ApiPropertyOptional({ example: true, description: "Status do produto: true = ativo, false = inativo" })
  @IsOptional()
  @IsBoolean()
  statusproduto?: boolean;

  @ApiPropertyOptional({ example: true, description: "Indica se o produto e vendavel" })
  @IsOptional()
  @IsBoolean()
  vendeproduto?: boolean;

  @ApiPropertyOptional({ example: true, description: "Indica se o produto da baixa automatica no estoque ao vender" })
  @IsOptional()
  @IsBoolean()
  baixarestoque?: boolean;

  @ApiPropertyOptional({ example: "10", description: "Estoque inicial na loja" })
  @IsOptional()
  @IsString()
  estoqueloja?: string;

  @ApiPropertyOptional({ example: "5", description: "Estoque inicial no deposito" })
  @IsOptional()
  @IsString()
  estoquedeposito?: string;

  @ApiPropertyOptional({ example: "2", description: "Estoque minimo do produto" })
  @IsOptional()
  @IsString()
  estoqueminimo?: string;

  @ApiPropertyOptional({ example: "NAO", description: "Situacao tributaria do ICMS" })
  @IsOptional()
  @IsString()
  icms?: string;

  @ApiPropertyOptional({ example: "NAO", description: "Situacao tributaria do ICMS na NF-e" })
  @IsOptional()
  @IsString()
  icmsnfe?: string;

  @ApiPropertyOptional({ example: "60", description: "Tributacao do produto" })
  @IsOptional()
  @IsString()
  tributacao?: string;

  @ApiPropertyOptional({ example: "60", description: "Tributacao do produto na NF-e" })
  @IsOptional()
  @IsString()
  tributacaonfe?: string;

  @ApiPropertyOptional({ example: "400", description: "Codigo CSOSN" })
  @IsOptional()
  @IsString()
  codigocsosn?: string;

  @ApiPropertyOptional({ example: "400", description: "Codigo CSOSN na NF-e" })
  @IsOptional()
  @IsString()
  codigocsosnnfe?: string;

  @ApiPropertyOptional({ example: "00", description: "Tipo do item fiscal" })
  @IsOptional()
  @IsString()
  tipoitem?: string;

  @ApiPropertyOptional({ example: "07", description: "Situacao tributaria do PIS" })
  @IsOptional()
  @IsString()
  piscst?: string;

  @ApiPropertyOptional({ example: "07", description: "Situacao tributaria do COFINS" })
  @IsOptional()
  @IsString()
  cofinscst?: string;

  @ApiPropertyOptional({ example: "5102", description: "ID do CFOP de saida" })
  @IsOptional()
  @IsString()
  idcfopsaida?: string;

  @ApiPropertyOptional({ example: "5102", description: "CFOP para SAT" })
  @IsOptional()
  @IsString()
  cfopsat?: string;

  @ApiPropertyOptional({ example: 0, description: "Origem da mercadoria (0 = nacional)" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  origem?: number;

  @ApiPropertyOptional({ example: 0, description: "Origem da mercadoria na NF-e" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  origemnfe?: number;

  // Campos fiscais e de IBS/CBS (261231-iuu): sem exemplo, nenhum valor fiscal e sugerido

  @ApiPropertyOptional({ description: "CST de IBS/CBS (3 digitos), junto com cclasstribibscbs. Ver lookup/ibscbs" })
  @IsOptional()
  @IsString()
  @Matches(/^\d{3}$/)
  cstibscbs?: string;

  @ApiPropertyOptional({ description: "Classificacao tributaria de IBS/CBS (6 digitos) do CST informado. Ver lookup/ibscbs" })
  @IsOptional()
  @IsString()
  @Matches(/^\d{6}$/)
  cclasstribibscbs?: string;

  @ApiPropertyOptional({ description: "Aliquota de IBS (0 a 100)" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  ibsaliquota?: number;

  @ApiPropertyOptional({ description: "Aliquota de CBS (0 a 100)" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  cbsaliquota?: number;

  @ApiPropertyOptional({ description: "Indica se ha reducao de IBS/CBS" })
  @IsOptional()
  @IsBoolean()
  utilizareducaoibscbs?: boolean;

  @ApiPropertyOptional({ description: "Percentual de reducao do IBS (0 a 100). Acima de 0 exige utilizareducaoibscbs" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  porcreducaoibs?: number;

  @ApiPropertyOptional({ description: "Percentual de reducao da CBS (0 a 100). Acima de 0 exige utilizareducaoibscbs" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  porcreducaocbs?: number;

  @ApiPropertyOptional({ description: "CEST (7 digitos)" })
  @IsOptional()
  @IsString()
  @Matches(/^\d{7}$/)
  cest?: string;

  @ApiPropertyOptional({ description: "Excecao (EX) do NCM" })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  ncmex?: string;

  @ApiPropertyOptional({ description: "Tipo do NCM" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  ncmtipo?: number;

  @ApiPropertyOptional({ description: "CFOP de saida interestadual (4 digitos comecando com 6)" })
  @IsOptional()
  @IsString()
  @Matches(/^6\d{3}$/)
  idcfopsaidaiterestadual?: string;

  @ApiPropertyOptional({ description: "CFOP de troca (4 digitos)" })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}$/)
  cfoptroca?: string;

  @ApiPropertyOptional({ description: "CST do PIS na NF-e (2 digitos)" })
  @IsOptional()
  @IsString()
  @Matches(/^\d{2}$/)
  piscstnfe?: string;

  @ApiPropertyOptional({ description: "CST do COFINS na NF-e (2 digitos)" })
  @IsOptional()
  @IsString()
  @Matches(/^\d{2}$/)
  cofinscstnfe?: string;

  @ApiPropertyOptional({ description: "Aliquota de PIS (0 a 100)" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  pisaliquota?: number;

  @ApiPropertyOptional({ description: "Aliquota de PIS na NF-e (0 a 100)" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  pisaliquotanfe?: number;

  @ApiPropertyOptional({ description: "Aliquota de COFINS (0 a 100)" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  cofinsaliquota?: number;

  @ApiPropertyOptional({ description: "Aliquota de COFINS na NF-e (0 a 100)" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  cofinsaliquotanfe?: number;

  @ApiPropertyOptional({
    description: "Aliquota de IPI na entrada (0 a 100). Entra no custo real e nas margens",
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  ipi?: number;

  @ApiPropertyOptional({ description: "CST do IPI (2 digitos)" })
  @IsOptional()
  @IsString()
  @Matches(/^\d{2}$/)
  ipicst?: string;

  @ApiPropertyOptional({ description: "Aliquota de IPI na saida (0 a 100)" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  ipisaida?: number;

  @ApiPropertyOptional({ description: "Codigo de enquadramento do IPI (3 digitos)" })
  @IsOptional()
  @IsString()
  @Matches(/^\d{3}$/)
  codigoenquadramentoipi?: string;

  @ApiPropertyOptional({ description: "Codigo de beneficio fiscal" })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  codigobeneficiofiscal?: string;

  @ApiPropertyOptional({ description: "Codigo de beneficio fiscal na NF-e" })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  codigobeneficiofiscalnfe?: string;

  @ApiPropertyOptional({ description: "Tributacao na NF-e para destinatario do Simples (2 digitos)" })
  @IsOptional()
  @IsString()
  @Matches(/^\d{2}$/)
  tributacaonfesimples?: string;

  @ApiPropertyOptional({ description: "Tributacao na NF-e para destinatario de lucro real ou presumido (2 digitos)" })
  @IsOptional()
  @IsString()
  @Matches(/^\d{2}$/)
  tributacaonfelucro?: string;
}
