import { Module } from "@nestjs/common";

import { CalculadoraRtcController } from "./calculadora-rtc.controller";
import { CalculadoraRtcService } from "./calculadora-rtc.service";

/** Conferencia de IBS/CBS: sem dependencia do Athos nem de banco; nao grava nada. */
@Module({
  controllers: [CalculadoraRtcController],
  providers: [CalculadoraRtcService],
})
export class CalculadoraRtcModule {}
