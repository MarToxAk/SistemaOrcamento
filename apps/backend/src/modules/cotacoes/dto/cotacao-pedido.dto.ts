import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  Matches,
  Validate,
  ValidateIf,
  ValidateNested,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from "class-validator";

export const MODOS_PEDIDO = ["otimizada", "manual"] as const;
export type ModoPedido = (typeof MODOS_PEDIDO)[number];

export const LIMITE_ESCOLHAS_PEDIDO = 200;

const CODIGO = /^[IiFf]\d{2,3}$/;

const aparar = ({ value }: { value: unknown }): unknown => (typeof value === "string" ? value.trim() : value);

/** Escolha manual do operador: qual fornecedor leva qual item (codigos estaveis do CSV, D-04). */
export class EscolhaPedidoDto {
  @Transform(aparar)
  @Matches(CODIGO, { message: "itemCodigo deve ser um codigo como I01" })
  itemCodigo!: string;

  @Transform(aparar)
  @Matches(CODIGO, { message: "fornecedorCodigo deve ser um codigo como F01" })
  fornecedorCodigo!: string;
}

/** `escolhas` e exigido no modo manual e proibido no modo otimizada. */
@ValidatorConstraint({ name: "escolhasConformeModo", async: false })
export class EscolhasConformeModo implements ValidatorConstraintInterface {
  validate(valor: unknown, args: ValidationArguments): boolean {
    const modo = (args.object as { modo?: unknown }).modo;
    if (modo === "otimizada") return valor === undefined;
    return true;
  }

  defaultMessage(): string {
    return "escolhas so e permitido no modo manual";
  }
}

export class GerarPedidosDto {
  @IsIn([...MODOS_PEDIDO])
  modo!: ModoPedido;

  @ValidateIf((o: GerarPedidosDto) => o.modo === "manual" || o.escolhas !== undefined)
  @Validate(EscolhasConformeModo)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(LIMITE_ESCOLHAS_PEDIDO)
  @ValidateNested({ each: true })
  @Type(() => EscolhaPedidoDto)
  escolhas?: EscolhaPedidoDto[];
}
