/**
 * Quick 270101-epu: chama a calculadora auto-hospedada. Sem CALCULADORA_RTC_URL nada e chamado.
 * Sem redirecionamento, sem proxy e sem repeticao. Logs: so motivo fixo e codigo de status,
 * nunca a URL, o corpo, os cabecalhos ou o objeto de erro.
 */
import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import axios, { type AxiosRequestConfig } from "axios";

import {
  CAMINHO_CALCULO,
  type Interpretacao,
  type RespostaHttp,
  interpretarResposta,
  montarRequisicao,
  naoAprovado,
} from "./calculadora-rtc.util";
import type { ConferirIbsCbsDto } from "./dto/conferir-ibscbs.dto";

export const TIMEOUT_CALCULADORA_MS = 8000;

function opcoes(): AxiosRequestConfig {
  return {
    timeout: TIMEOUT_CALCULADORA_MS,
    signal: AbortSignal.timeout(TIMEOUT_CALCULADORA_MS),
    maxRedirects: 0,
    proxy: false,
    validateStatus: () => true,
  };
}

@Injectable()
export class CalculadoraRtcService {
  private readonly logger = new Logger(CalculadoraRtcService.name);

  constructor(private readonly config: ConfigService) {}

  /** Nunca lanca: qualquer falha vira "nao_conferido". */
  async conferir(dto: ConferirIbsCbsDto): Promise<Interpretacao> {
    const base = (this.config.get<string>("CALCULADORA_RTC_URL") ?? "").trim().replace(/\/+$/, "");
    if (!base) {
      return naoAprovado(503, "nao_conferido", "nao_configurada", "NAO conferido: calculadora nao configurada");
    }

    const [versao, calculo] = await Promise.all([
      this.chamar(() => axios.get(`${base}/versao`, opcoes())),
      this.chamar(() => axios.post(`${base}${CAMINHO_CALCULO}`, montarRequisicao(dto), opcoes())),
    ]);

    const interpretacao = interpretarResposta(versao, calculo);
    if (interpretacao.httpStatus !== 200) {
      this.logger.warn(
        `Conferencia IBS/CBS nao aprovada motivo=${interpretacao.motivo} status=${calculo?.status ?? "-"}`,
      );
    }
    return interpretacao;
  }

  private async chamar(requisicao: () => Promise<{ status: number; data: unknown }>): Promise<RespostaHttp> {
    try {
      const resposta = await requisicao();
      return { status: resposta.status, data: resposta.data };
    } catch {
      return null;
    }
  }
}
