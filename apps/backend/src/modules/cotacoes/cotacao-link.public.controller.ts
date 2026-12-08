/**
 * Rotas PUBLICAS do link de fornecedor (Fase 61, D-17, COT-13), no mesmo molde de PesquisaPublicController.
 *
 * O throttler global por IP nao serve aqui (todos chegam pelo proxy do Next, que compartilha um IP). A classe usa
 * @SkipThrottle e tres limites proprios em memoria, consultados antes do servico (portanto antes de qualquer acesso
 * ao banco), nesta ordem: IP real, teto da rota inteira e token. O IP real vem de `x-client-ip` (enviado pelo proxy
 * do Next) e SO vale com `x-internal-api-key` valida; sem ela vale o IP do socket, num balde compartilhado e mais
 * estrito. A chave interna NAO autentica a rota (e @Public): ela so decide se o IP encaminhado e confiavel.
 *
 * Prefixo `cotacao/publica` (singular), distinto de `cotacoes/...` (admin). Nenhuma rota recebe id de fornecedor,
 * item ou cotacao: o fornecedor e resolvido so pelo token.
 */
import { Body, Controller, Get, HttpCode, HttpException, HttpStatus, Inject, Optional, Param, Post, Req } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { SkipThrottle } from "@nestjs/throttler";

import { LimitadorJanela, chaveInternaValida, resolverIpCliente } from "../pesquisa/pesquisa-regras";
import { Public } from "../security/public.decorator";
import { INTERNAL_API_KEY_HEADER } from "../security/security.constants";
import { LIMITES_COTACAO_PUBLICA } from "./cotacao-link.util";
import { CotacaoLinkService } from "./cotacao-link.service";
import type { CotacaoPublicaView } from "./cotacao-link.service";
import { ResponderCotacaoPublicaDto } from "./dto/cotacao-link.dto";

export const LIMITADORES_COTACAO_PUBLICA = Symbol("LIMITADORES_COTACAO_PUBLICA");

export type LimitadoresCotacaoPublica = {
  porIpReal: LimitadorJanela;
  porIpSocketCompartilhado: LimitadorJanela;
  porToken: LimitadorJanela;
  tetoDaRota: LimitadorJanela;
};

type RequisicaoPublica = {
  headers?: Record<string, string | string[] | undefined>;
  ip?: string;
  socket?: { remoteAddress?: string };
};

const HEADER_IP_CLIENTE = "x-client-ip";

function criarLimitadoresPadrao(): LimitadoresCotacaoPublica {
  const l = LIMITES_COTACAO_PUBLICA;
  return {
    porIpReal: new LimitadorJanela(l.porIpReal.max, l.porIpReal.janelaMs),
    porIpSocketCompartilhado: new LimitadorJanela(l.porIpSocketCompartilhado.max, l.porIpSocketCompartilhado.janelaMs),
    porToken: new LimitadorJanela(l.porToken.max, l.porToken.janelaMs),
    tetoDaRota: new LimitadorJanela(l.tetoDaRota.max, l.tetoDaRota.janelaMs),
  };
}

function primeiroValor(valor: string | string[] | undefined): string | undefined {
  return Array.isArray(valor) ? valor[0] : valor;
}

@Public()
@SkipThrottle()
@Controller("cotacao/publica")
export class CotacaoLinkPublicController {
  private readonly limitadores: LimitadoresCotacaoPublica;

  constructor(
    private readonly service: CotacaoLinkService,
    private readonly config: ConfigService,
    @Optional() @Inject(LIMITADORES_COTACAO_PUBLICA) limitadores?: Partial<LimitadoresCotacaoPublica>,
  ) {
    this.limitadores = { ...criarLimitadoresPadrao(), ...(limitadores ?? {}) };
  }

  /** Estado generico INDISPONIVEL com HTTP 200 para qualquer token que nao sirva (a pagina decide o que mostrar). */
  @Get(":token")
  async obter(@Param("token") token: string, @Req() req?: RequisicaoPublica): Promise<CotacaoPublicaView> {
    this.aplicarLimites(token, req);
    return this.service.obterPublica(token);
  }

  @Post(":token/respostas")
  @HttpCode(200)
  async responder(
    @Param("token") token: string,
    @Body() dto: ResponderCotacaoPublicaDto,
    @Req() req?: RequisicaoPublica,
  ): Promise<{ estado: "OK"; gravadas: number; mantidas: number; semPreco: number; expiraEm: Date }> {
    this.aplicarLimites(token, req);
    const resultado = await this.service.responderPublica(token, dto.itens);
    if (resultado.tipo === "OK") {
      return {
        estado: "OK",
        gravadas: resultado.gravadas,
        mantidas: resultado.mantidas,
        semPreco: resultado.semPreco,
        expiraEm: resultado.expiraEm,
      };
    }
    if (resultado.tipo === "INVALIDO") {
      throw new HttpException({ estado: "INVALIDO", erros: resultado.erros }, HttpStatus.UNPROCESSABLE_ENTITY);
    }
    throw new HttpException({ estado: "INDISPONIVEL" }, HttpStatus.NOT_FOUND);
  }

  /** Ordem: IP (um IP recusado nao consome o teto), teto da rota, token. A primeira recusa vira 429. */
  private aplicarLimites(token: string, req?: RequisicaoPublica): void {
    const headers = req?.headers ?? {};
    const chaveValida = chaveInternaValida(
      primeiroValor(headers[INTERNAL_API_KEY_HEADER]),
      this.config.get<string>("INTERNAL_API_KEY"),
    );
    const { ip, confiavel } = resolverIpCliente({
      ipSocket: req?.socket?.remoteAddress ?? req?.ip,
      ipEncaminhado: primeiroValor(headers[HEADER_IP_CLIENTE]),
      chaveValida,
    });

    const passouIp = confiavel
      ? this.limitadores.porIpReal.permitir(`ip:${ip}`)
      : this.limitadores.porIpSocketCompartilhado.permitir(`socket:${ip}`);
    if (!passouIp) this.recusar();
    if (!this.limitadores.tetoDaRota.permitir("rota")) this.recusar();
    // O token so e chave do balde (memoria); nunca vai para log nem para a resposta.
    if (!this.limitadores.porToken.permitir(`token:${token}`)) this.recusar();
  }

  private recusar(): never {
    throw new HttpException({ estado: "LIMITE" }, HttpStatus.TOO_MANY_REQUESTS);
  }
}
