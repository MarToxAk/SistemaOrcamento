import { IsBoolean, IsOptional, IsUUID } from "class-validator";

/**
 * Confirmacao de casamento (Fase 61, D-10): id da linha de NF-e (NotaEntradaItem, chave uuid no schema) que o
 * operador escolheu para o produto do item. Qualquer outro campo e recusado pelo ValidationPipe (400).
 */
export class VincularNfeDto {
  @IsUUID()
  notaEntradaItemId!: string;
}

/** Sincronizacao dos itens de NF-e e do casamento. `reprocessar` tenta de novo as linhas sem casamento. */
export class SincronizarNfeDto {
  @IsOptional()
  @IsBoolean()
  reprocessar?: boolean;
}
