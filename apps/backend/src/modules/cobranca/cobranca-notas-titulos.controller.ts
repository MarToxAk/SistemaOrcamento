import { Body, Controller, Get, HttpCode, HttpStatus, Post } from "@nestjs/common";

import { CobrancaNotasTitulosService } from "./cobranca-notas-titulos.service";
import { NotasPorTitulosDto } from "./dto/notas-por-titulos.dto";

/**
 * Notas por titulo e contagem de Sem nota (Fase 59). Rotas SOMENTE LEITURA, protegidas pelo guard global
 * (InternalAuthGuard exige x-internal-api-key); nenhuma rota abre mao dele. Arquivo separado de
 * CobrancaNotasController, que pertence a outros planos da fase.
 */
@Controller("cobranca")
export class CobrancaNotasTitulosController {
  constructor(private readonly service: CobrancaNotasTitulosService) {}

  /** Notas (NF-e do Athos e NFS-e local) e situacao de ate 200 titulos. */
  @Post("notas/por-titulos")
  @HttpCode(HttpStatus.OK)
  async porTitulos(@Body() dto: NotasPorTitulosDto) {
    return this.service.notasPorTitulos(dto.idcontasReceber);
  }

  /** Total e contagem por cliente dos titulos em aberto sem nota. */
  @Get("notas/sem-nota/resumo")
  async resumoSemNota() {
    return this.service.resumoSemNota();
  }
}
