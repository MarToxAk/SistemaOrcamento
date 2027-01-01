import { Body, Controller, HttpCode, HttpException, Post, UseGuards } from "@nestjs/common";
import { ApiSecurity, ApiTags } from "@nestjs/swagger";

import { CalculadoraAppAuthGuard } from "../../security/calculadora-app-auth.guard";
import { CalculadoraRtcService } from "./calculadora-rtc.service";
import type { RespostaConferencia } from "./calculadora-rtc.util";
import { ConferirIbsCbsDto } from "./dto/conferir-ibscbs.dto";

@ApiTags("Calculadora RTC")
@ApiSecurity("InternalApiKey")
// Exige as duas chaves: a interna (guard global) e a dedicada
@UseGuards(CalculadoraAppAuthGuard)
@Controller("athos/produtos/conferencia-ibscbs")
export class CalculadoraRtcController {
  constructor(private readonly service: CalculadoraRtcService) {}

  @Post()
  @HttpCode(200)
  async conferir(@Body() dto: ConferirIbsCbsDto): Promise<RespostaConferencia> {
    const { httpStatus, corpo } = await this.service.conferir(dto);
    if (httpStatus !== 200) throw new HttpException(corpo, httpStatus);
    return corpo;
  }
}
