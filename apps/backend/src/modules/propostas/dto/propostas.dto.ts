import { Transform, Type } from "class-transformer";
import { PropostaStatus } from "@prisma/client";
import {
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  Matches,
  MinLength,
  ValidateIf,
  ValidationArguments,
  registerDecorator,
  ValidateNested,
} from "class-validator";

/**
 * DTOs do modulo de propostas (Fase 55). Nenhum DTO aceita preco final: o servidor recalcula o preco de
 * cada item a partir do snapshot do preco base e do ajuste (T-55-20).
 */

const INT4_MAX = 2147483647;

/** Sobrescritas de cliente para o PDF (D-16). Somente estas chaves sao aceitas. */
export class ClienteOverrideDto {
  @IsOptional() @IsString() @MaxLength(200) razaoSocial?: string;
  @IsOptional() @IsString() @MaxLength(30) documento?: string;
  @IsOptional() @IsString() @MaxLength(200) logradouro?: string;
  @IsOptional() @IsString() @MaxLength(30) numero?: string;
  @IsOptional() @IsString() @MaxLength(100) complemento?: string;
  @IsOptional() @IsString() @MaxLength(100) bairro?: string;
  @IsOptional() @IsString() @MaxLength(100) cidade?: string;
  @IsOptional() @IsString() @MaxLength(2) uf?: string;
  @IsOptional() @IsString() @MaxLength(12) cep?: string;
}

/** Cabecalho da proposta: todos os campos opcionais (D-14..D-16, D-20, D-21). */
export class CreatePropostaDto {
  /** Cliente do Athos; null limpa o cliente e o snapshot. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(INT4_MAX)
  idclienteAthos?: number | null;

  @IsOptional() @IsString() @MaxLength(100) numeroProcesso?: string | null;
  @IsOptional() @IsString() @MaxLength(200) setorResponsavel?: string | null;

  /** Validacao de formato simples feita no servico (e-mail de orgao e opcional). */
  @IsOptional() @IsString() @MaxLength(200) contatoEmail?: string | null;

  @IsOptional() @IsString() @MaxLength(50) contatoTelefone?: string | null;

  @IsOptional() @IsInt() @Min(1) @Max(365) validadeDias?: number;
  @IsOptional() @IsInt() @Min(1) @Max(365) prazoEntregaDias?: number;

  @IsOptional() @IsString() @MaxLength(2000) observacao?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => ClienteOverrideDto)
  clienteOverride?: ClienteOverrideDto | null;
}

/**
 * Adicionar item. Com `idproduto` o servidor busca nome, unidade, custo e preco no Athos (D-01). Sem `idproduto`
 * o item e AVULSO (Fase 56): nome, unidade e custo digitados, sem preco ate o vendedor definir margem ou valor.
 * Nenhum campo de preco final e aceito (T-55-20, T-56-19): o servidor sempre recalcula.
 */
export class AddItemPropostaDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(INT4_MAX)
  idproduto?: number;

  /** So item avulso. */
  @IsOptional() @IsString() @MaxLength(200) nome?: string;

  /** So item avulso; padrao "UN". */
  @IsOptional() @IsString() @MaxLength(10) unidade?: string;

  /** So item avulso: custo unitario em reais (ate 3 casas). */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(1000000)
  custoUnitario?: number;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(10000)
  quantidade!: number;
}

/**
 * Um item da colagem em lote (Fase 56, "Colar lista"): sempre avulso, sem custo e sem preco. Nenhum campo de preco
 * ou custo e aceito (T-55-20, T-56-19): o custo vem depois, linha a linha.
 */
export class ItemLoteDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  nome!: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(10000)
  quantidade!: number;

  /** Padrao "UN" quando vazio ou ausente. */
  @IsOptional() @IsString() @MaxLength(10) unidade?: string;
}

/** Criar varios itens avulsos de uma vez (ate 200, em transacao unica; T-56-23, T-56-24). */
export class AddItensLoteDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ItemLoteDto)
  itens!: ItemLoteDto[];
}

/** Texto colado para a previa da colagem (Fase 56). Vazio e aceito (devolve lista vazia); ate 20000 caracteres (T-56-23). */
export class AnalisarListaDto {
  @IsString()
  @MaxLength(20000)
  texto!: string;
}

/** Atualizacao parcial do cabecalho (rascunho): mesmos campos da criacao; null limpa o campo. */
export class UpdatePropostaDto extends CreatePropostaDto {}

/**
 * Ajuste de preco de um item. VALOR: o novo preco unitario final em reais (substitui o preco base, nao e
 * acrescimo, D-02a). MARGEM: margem % sobre o CUSTO do item, maior que -100 (o teto de 100000 e aplicado no
 * util; D-31). NENHUM: item do Athos volta ao preco do cadastro; item avulso volta a "sem preco". O ajuste
 * PERCENTUAL foi removido da entrada (Fase 56): existe so como leitura de item legado e responde 400 aqui.
 */
export class AjusteItemDto {
  @IsIn(["VALOR", "MARGEM", "NENHUM"])
  tipo!: "VALOR" | "MARGEM" | "NENHUM";

  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: 3 },
    { message: "valor deve ser numero: margem (ate 3 casas) ou preco unitario em reais (ate 3 casas)" },
  )
  @Min(-99.999, { message: "valor abaixo do minimo: margem maior que -100 ou preco unitario maior que zero" })
  @Max(1000000, { message: "valor acima do maximo aceito para margem ou preco unitario" })
  valor?: number;
}

/** Edicao de item em rascunho: nunca recebe preco final (T-55-20). */
export class UpdateItemPropostaDto {
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(10000)
  quantidade?: number;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  nome?: string;

  /** Vazio ou null limpa a descricao curta. */
  @IsOptional()
  @IsString()
  @MaxLength(300)
  descricaoCurta?: string | null;

  /** Custo unitario em reais (ate 3 casas); zero deixa a margem indisponivel para o item. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(1000000)
  custoUnitario?: number;

  /** Vazio ou null limpa a unidade. */
  @IsOptional()
  @IsString()
  @MaxLength(10)
  unidade?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => AjusteItemDto)
  ajuste?: AjusteItemDto;
}

/**
 * Associar (ou desfazer) o produto do Athos de um item (quick 261130-gzw). O campo e obrigatorio: `null` desfaz a
 * associacao (o item volta a ser avulso); ausente e 400. Nenhum campo de preco, quantidade ou nome e aceito.
 */
export class AssociarProdutoItemDto {
  @ValidateIf((o: AssociarProdutoItemDto) => o.idproduto !== null)
  @IsInt()
  @Min(1)
  @Max(INT4_MAX)
  idproduto!: number | null;
}

/**
 * Importar um orcamento do Athos em uma proposta em RASCUNHO (quick 261211-eo9). `numero` e o `idorcamento` do Athos
 * (o mesmo numero exibido como "orcamento n." nas propostas lancadas), NAO a senha do balcao.
 */
export class ImportarOrcamentoAthosDto {
  @IsInt()
  @Min(1)
  @Max(INT4_MAX)
  numero!: number;
}

/**
 * Aplicar a mesma margem % sobre o CUSTO de cada item com custo (Fase 56, substitui "Aplicar % em todos").
 * Maior que -100; margem 0 = preco igual ao custo (nao limpa o ajuste). Itens sem custo sao pulados.
 */
export class AplicarMargemDto {
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(-99.999)
  @Max(100000)
  margem!: number;
}

/** Filtros da listagem (paginada, tamanho maximo 100). */
export class ListarPropostasQueryDto {
  @IsOptional()
  @IsEnum(PropostaStatus)
  status?: PropostaStatus;

  /** Numero da proposta (P-0001), numero do orcamento do Athos ou nome do cliente. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pagina?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  tamanho?: number;
}

/**
 * Preview de template da familia PROPOSTA: `source` direto (validado por validateUpload no controller) ou
 * `templateId` de um template salvo. Ao menos um dos dois e exigido no controller.
 */
export class PreviewTemplatePropostaDto {
  @IsOptional() @IsString() @MaxLength(200000) source?: string;
  @IsOptional() @IsString() @MaxLength(100) templateId?: string;
}

/** Marcar a proposta como FECHADA ou CANCELADA manualmente (D-06). Nenhum outro status e aceito. */
export class AtualizarStatusPropostaDto {
  @IsIn(["FECHADA", "CANCELADA"], { message: "status deve ser FECHADA ou CANCELADA" })
  status!: "FECHADA" | "CANCELADA";
}

/**
 * Gerar a proposta: emite o PDF oficial com numero proprio, sem Athos (D-07 revisado). `confirmar` e a
 * confirmacao explicita do botao de gerar e tambem e exigida no servidor. Assinante do documento (D-19).
 */
export class GerarPropostaDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  assinanteNome!: string;

  @IsOptional() @IsString() @MaxLength(120) assinanteCargo?: string;
  @IsOptional() @IsString() @MaxLength(20) assinanteCpf?: string;

  @Equals(true, { message: "confirmar deve ser true: gerar emite o PDF oficial com numero proprio e nao pode ser desfeito" })
  confirmar!: boolean;
}

/**
 * Lancar no Athos (Fase 56, plano 08): acao opcional posterior a gerar. `confirmar` e a caixa de ciencia da
 * tela e tambem e exigida no servidor, porque o lancamento cria um orcamento real no Athos de producao.
 */
export class LancarNoAthosDto {
  @Equals(true, {
    message: "confirmar deve ser true: lancar cria um orcamento real no Athos de producao e nao pode ser desfeito",
  })
  confirmar!: boolean;
}

/**
 * Dados bancarios impressos no PDF da proposta (D-18), editados em Configuracoes > Propostas.
 * Ficam SO no banco do Sistema (o repositorio e publico); nunca em migration, seed ou codigo.
 */
const aparar = ({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value);
const apararMaiusculo = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim().replace(/\s+/g, "").toUpperCase() : value;

/** CPF (11 digitos) ou CNPJ (14 digitos) com digitos verificadores validos; pontuacao opcional. */
export function documentoCpfCnpjValido(valor: unknown): boolean {
  if (typeof valor !== "string" || !/^[0-9./\- ]+$/.test(valor)) return false;
  const d = valor.replace(/\D/g, "");
  if (/^(\d)\1+$/.test(d)) return false;
  const dv = (base: string, pesos: number[]) => {
    const soma = pesos.reduce((acc, p, i) => acc + Number(base[i]) * p, 0);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  if (d.length === 11) {
    const p1 = [10, 9, 8, 7, 6, 5, 4, 3, 2];
    const p2 = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2];
    return dv(d, p1) === Number(d[9]) && dv(d, p2) === Number(d[10]);
  }
  if (d.length === 14) {
    const p1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const p2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    return dv(d, p1) === Number(d[12]) && dv(d, p2) === Number(d[13]);
  }
  return false;
}

function IsCpfCnpj() {
  return (alvo: object, propriedade: string) =>
    registerDecorator({
      name: "isCpfCnpj",
      target: alvo.constructor,
      propertyName: propriedade,
      options: { message: (a: ValidationArguments) => `${a.property}: CPF ou CNPJ invalido` },
      validator: { validate: (v: unknown) => documentoCpfCnpjValido(v) },
    });
}

export class SalvarConfigBancariaDto {
  @Transform(aparar) @IsString() @MinLength(2) @MaxLength(80) bancoNome!: string;
  /** Agencia: 3 a 6 digitos, opcionalmente com digito verificador (ex. 1234 ou 1234-5). */
  @Transform(apararMaiusculo) @IsString() @Matches(/^\d{3,6}(-?[0-9X])?$/, { message: "agencia invalida" }) agencia!: string;
  /** Conta: 3 a 13 digitos, opcionalmente com digito verificador (ex. 13005559-4 ou 123456-X). */
  @Transform(apararMaiusculo) @IsString() @Matches(/^\d{3,13}(-?[0-9X])?$/, { message: "conta invalida" }) conta!: string;
  @Transform(aparar) @IsString() @MinLength(2) @MaxLength(200) titular!: string;
  @Transform(aparar) @IsString() @MaxLength(20) @IsCpfCnpj() documentoTitular!: string;
}

/** Envio do PDF oficial da proposta para uma conversa do Chatwoot (Fase 58, D-17). */
export class EnviarPropostaChatwootDto {
  @IsInt()
  @Min(1)
  @Max(INT4_MAX)
  conversationId!: number;
}
