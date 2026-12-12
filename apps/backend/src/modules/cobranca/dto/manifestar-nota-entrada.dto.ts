import { IsIn, IsString, Length, ValidateIf } from "class-validator";

import { TIPOS_MANIFESTACAO, type TipoManifestacao } from "../../integrations/nfse/nfe-manifestacao-conclusiva.util";

/**
 * Corpo do POST /cobranca/notas-entrada/:id/manifestacao (quick 261212-cmy). A justificativa so e exigida
 * (15 a 255 caracteres) para "nao_realizada"; o servico recusa justificativa nos outros dois tipos e
 * repete a regra depois de normalizar o texto.
 */
export class ManifestarNotaEntradaDto {
  @IsIn([...TIPOS_MANIFESTACAO], { message: "tipo deve ser confirmacao, desconhecimento ou nao_realizada." })
  tipo!: TipoManifestacao;

  @ValidateIf((o: ManifestarNotaEntradaDto) => o.tipo === "nao_realizada")
  @IsString({ message: "A justificativa deve ter de 15 a 255 caracteres." })
  @Length(15, 255, { message: "A justificativa deve ter de 15 a 255 caracteres." })
  justificativa?: string;
}
