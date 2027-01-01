import { Body, Controller, HttpCode, HttpException, Post, UseGuards } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiSecurity,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from "@nestjs/swagger";

import { CalculadoraAppAuthGuard } from "../../security/calculadora-app-auth.guard";
import { CALCULADORA_APP_KEY_HEADER } from "../../security/security.constants";
import { CalculadoraRtcService } from "./calculadora-rtc.service";
import type { RespostaConferencia } from "./calculadora-rtc.util";
import { ConferirIbsCbsDto } from "./dto/conferir-ibscbs.dto";

@ApiTags("Calculadora RTC")
@ApiSecurity("InternalApiKey")
@ApiHeader({
  name: CALCULADORA_APP_KEY_HEADER,
  required: true,
  description: "Chave dedicada da conferencia, enviada alem da chave interna",
})
// Exige as duas chaves: a interna (guard global) e a dedicada
@UseGuards(CalculadoraAppAuthGuard)
@Controller("athos/produtos/conferencia-ibscbs")
export class CalculadoraRtcController {
  constructor(private readonly service: CalculadoraRtcService) {}

  @ApiOperation({
    summary: "Conferir a classificacao de IBS/CBS de um produto na calculadora do Simples Nacional",
    description:
      "Chamar antes de gravar o produto (POST ou PATCH athos/produtos) e gravar o cclasstribibscbs conferido " +
      "somente depois de um 200. Confere a classificacao com a atividade, a data e o modelo do documento; " +
      "os demais campos fiscais, inclusive o NCM, voltam em camposNaoConferidos. Vale so para mercadorias " +
      "(NF-e e NFC-e, anexos I e II). Nao escolhe nem sugere classificacao e nao grava nada. Limite de 60 " +
      "requisicoes por minuto: 429 significa nao conferido.",
  })
  @ApiOkResponse({
    description:
      "resultado conferido: { resultado, estadoItem, camposConferidos, camposNaoConferidos, ncmConferido, " +
      "erros, avisos, calculo, calculadora }",
  })
  @ApiBadRequestResponse({ description: "Requisicao incompleta ou fora do formato: nao conferido" })
  @ApiUnauthorizedResponse({ description: "Chave interna ou chave dedicada ausente ou invalida: nao conferido" })
  @ApiUnprocessableEntityResponse({
    description:
      "A calculadora respondeu sem aprovar: resultado reprovado (ver erros) ou nao_conferido (caso nao " +
      "implementado). camposConferidos vazio",
  })
  @ApiServiceUnavailableResponse({
    description:
      "resultado nao_conferido: calculadora nao configurada, fora do ar, lenta ou com resposta inesperada. " +
      "camposConferidos vazio",
  })
  @Post()
  @HttpCode(200)
  async conferir(@Body() dto: ConferirIbsCbsDto): Promise<RespostaConferencia> {
    const { httpStatus, corpo } = await this.service.conferir(dto);
    if (httpStatus !== 200) throw new HttpException(corpo, httpStatus);
    return corpo;
  }
}
