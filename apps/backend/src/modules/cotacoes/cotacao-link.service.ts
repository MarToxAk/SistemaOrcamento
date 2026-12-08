/**
 * Link publico de fornecedor (Fase 61, D-17, COT-13). Admin: gerar (renova), revogar e garantir o link. Publico:
 * ler a cotacao do proprio fornecedor e responder precos. As respostas passam pelo MESMO validador e gravador do CSV
 * (origem LINK) e entram PENDENTE na tabela de revisao (D-06). O fornecedor vem somente do token; nada no corpo ou na
 * query escolhe fornecedor, item ou cotacao. O token nunca e registrado em log nem embutido em mensagens.
 */
import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";

import { PrismaService } from "../database/prisma.service";
import { resolverValidadeLinkDias, VALIDADE_LINK_MAXIMA_DIAS } from "./cotacao-canais.util";
import {
  classificarLink,
  gerarTokenLink,
  montarLinhasDoLink,
  montarUrlLink,
  tokenLinkValido,
} from "./cotacao-link.util";
import type { ItemEnviadoPeloLink } from "./cotacao-link.util";
import { formatarNumeroCotacao } from "./cotacao-numero.util";
import { formatarPrecoParaCsv } from "./cotacao-preco.util";
import { montarContextoValidacao, validarLinhas } from "./cotacao-respostas.util";
import { gravarRespostas } from "./cotacao-respostas.writer";
import { CotacaoError } from "./cotacoes.errors";

const MS_POR_DIA = 86_400_000;
const TENTATIVAS_TOKEN = 3;

export interface LinkGerado {
  url: string;
  expiraEm: Date;
}

export interface ItemPublicoView {
  codigo: string;
  nome: string;
  quantidade: string;
  unidade: string | null;
  preco: string | null;
  prazoDias: number | null;
  observacao: string | null;
}

export type CotacaoPublicaView =
  | { estado: "INDISPONIVEL" }
  | { estado: "ABERTA"; numero: string; fornecedorNome: string; expiraEm: Date; itens: ItemPublicoView[] };

export interface ErroPublico {
  item: string;
  mensagem: string;
}

export type ResultadoResponderPublico =
  | { tipo: "INDISPONIVEL" }
  | { tipo: "INVALIDO"; erros: ErroPublico[] }
  | { tipo: "OK"; gravadas: number; mantidas: number; semPreco: number; expiraEm: Date };

/** "10.000" -> "10"; "2.500" -> "2.5". */
function quantidadeCurta(valor: unknown): string {
  const texto = new Prisma.Decimal(valor as Prisma.Decimal.Value).toFixed(3);
  return texto.replace(/\.?0+$/, "");
}

@Injectable()
export class CotacaoLinkService {
  private readonly logger = new Logger(CotacaoLinkService.name);

  /** Relogio injetavel pelos testes (expiracao no limite exato). */
  agora: () => Date = () => new Date();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  // ---------------------------------------------------------------------------------------------
  // Admin
  // ---------------------------------------------------------------------------------------------

  /** Gera um token NOVO a cada chamada: o anterior deixa de funcionar. */
  async gerar(cotacaoId: string, fornecedorId: string, opcoes: { validadeDias?: number } = {}): Promise<LinkGerado> {
    const forn = await this.carregarFornecedorAdmin(cotacaoId, fornecedorId);
    if (forn.cotacao.status !== "RASCUNHO" && forn.cotacao.status !== "ABERTA") {
      throw new CotacaoError("COTACAO_NAO_EDITAVEL", "A cotação não aceita novo link: só rascunho ou aberta.", 409);
    }
    const dias = this.resolverValidade(opcoes.validadeDias);
    const expiraEm = new Date(this.agora().getTime() + dias * MS_POR_DIA);

    for (let tentativa = 1; tentativa <= TENTATIVAS_TOKEN; tentativa += 1) {
      const token = gerarTokenLink();
      // Monta a URL antes de gravar: sem APP_BASE_URL nada e alterado (o token antigo continua valendo).
      const url = montarUrlLink(this.config.get<string>("APP_BASE_URL"), token);
      try {
        await this.prisma.cotacaoFornecedor.update({
          where: { id: forn.id },
          data: { linkToken: token, linkExpiraEm: expiraEm, linkRevogadoEm: null },
        });
        this.logger.log(`Link gerado cotacao=${cotacaoId} fornecedor=${forn.id} validadeDias=${dias}`);
        return { url, expiraEm };
      } catch (e) {
        // Colisao de token unico (praticamente impossivel com 192 bits): tenta outro.
        if ((e as { code?: string }).code === "P2002" && tentativa < TENTATIVAS_TOKEN) continue;
        throw e;
      }
    }
    throw new CotacaoError("LINK_INDISPONIVEL", "Não foi possível gerar o link. Tente novamente.", 409);
  }

  /** Marca o link como revogado e mantem o token (a consulta publica continua respondendo o estado generico). */
  async revogar(cotacaoId: string, fornecedorId: string): Promise<{ revogado: true }> {
    const forn = await this.carregarFornecedorAdmin(cotacaoId, fornecedorId);
    await this.prisma.cotacaoFornecedor.update({ where: { id: forn.id }, data: { linkRevogadoEm: this.agora() } });
    this.logger.log(`Link revogado cotacao=${cotacaoId} fornecedor=${forn.id}`);
    return { revogado: true };
  }

  /** Reaproveita o link ativo (enviar duas vezes compartilha uma URL); sem link ativo gera um novo. */
  async garantirLink(cotacaoId: string, fornecedorId: string): Promise<LinkGerado> {
    const forn = await this.carregarFornecedorAdmin(cotacaoId, fornecedorId);
    const agora = this.agora();
    const ativo =
      forn.linkToken !== null &&
      forn.linkRevogadoEm === null &&
      forn.linkExpiraEm !== null &&
      forn.linkExpiraEm.getTime() > agora.getTime();
    if (ativo && forn.linkToken && forn.linkExpiraEm) {
      return { url: montarUrlLink(this.config.get<string>("APP_BASE_URL"), forn.linkToken), expiraEm: forn.linkExpiraEm };
    }
    return this.gerar(cotacaoId, fornecedorId);
  }

  // ---------------------------------------------------------------------------------------------
  // Publico
  // ---------------------------------------------------------------------------------------------

  async obterPublica(token: string): Promise<CotacaoPublicaView> {
    if (!tokenLinkValido(token)) return { estado: "INDISPONIVEL" };

    const forn = await this.prisma.cotacaoFornecedor.findUnique({
      where: { linkToken: token },
      select: {
        id: true,
        nome: true,
        linkToken: true,
        linkExpiraEm: true,
        linkRevogadoEm: true,
        cotacao: {
          select: {
            numeroCotacao: true,
            status: true,
            itens: {
              orderBy: { sequencia: "asc" },
              select: { id: true, codigo: true, nome: true, quantidade: true, unidade: true },
            },
          },
        },
        respostas: {
          select: { cotacaoItemId: true, precoUnitario: true, prazoDias: true, observacao: true, situacao: true },
        },
      },
    });
    if (!forn) return { estado: "INDISPONIVEL" };
    const agora = this.agora();
    if (classificarLink({ fornecedor: forn, cotacao: forn.cotacao, agora }) !== "OK") {
      return { estado: "INDISPONIVEL" };
    }

    const proprias = new Map<string, (typeof forn.respostas)[number]>(
      forn.respostas.filter((r) => r.situacao !== "DESCARTADA").map((r) => [r.cotacaoItemId, r]),
    );
    const itens: ItemPublicoView[] = forn.cotacao.itens.map((i) => {
      const r = proprias.get(i.id);
      return {
        codigo: i.codigo,
        nome: i.nome,
        quantidade: quantidadeCurta(i.quantidade),
        unidade: i.unidade ?? null,
        preco: r ? formatarPrecoParaCsv(new Prisma.Decimal(r.precoUnitario).toFixed(4)) : null,
        prazoDias: r ? (r.prazoDias ?? null) : null,
        observacao: r ? (r.observacao ?? null) : null,
      };
    });

    await this.prisma.cotacaoFornecedor.update({ where: { id: forn.id }, data: { linkUltimoAcessoEm: agora } });

    return {
      estado: "ABERTA",
      numero: formatarNumeroCotacao(forn.cotacao.numeroCotacao),
      fornecedorNome: forn.nome,
      expiraEm: forn.linkExpiraEm as Date,
      itens,
    };
  }

  async responderPublica(token: string, itens: ItemEnviadoPeloLink[]): Promise<ResultadoResponderPublico> {
    if (!tokenLinkValido(token)) return { tipo: "INDISPONIVEL" };

    const forn = await this.prisma.cotacaoFornecedor.findUnique({
      where: { linkToken: token },
      select: {
        id: true,
        codigo: true,
        linkToken: true,
        linkExpiraEm: true,
        linkRevogadoEm: true,
        cotacao: {
          select: {
            id: true,
            numeroCotacao: true,
            status: true,
            itens: { select: { id: true, codigo: true } },
          },
        },
      },
    });
    if (!forn) return { tipo: "INDISPONIVEL" };
    if (classificarLink({ fornecedor: forn, cotacao: forn.cotacao, agora: this.agora() }) !== "OK") {
      return { tipo: "INDISPONIVEL" };
    }

    // Contexto SOMENTE com os itens desta cotacao e com ESTE fornecedor: nao ha como escrever em outro.
    const contexto = montarContextoValidacao({
      numeroCotacao: forn.cotacao.numeroCotacao,
      itens: forn.cotacao.itens,
      fornecedores: [{ id: forn.id, codigo: forn.codigo }],
    });
    const linhas = montarLinhasDoLink(itens, {
      numeroCotacao: formatarNumeroCotacao(forn.cotacao.numeroCotacao),
      fornecedorCodigo: forn.codigo,
    });
    const validacao = validarLinhas(linhas, contexto);

    if (validacao.erros.length > 0) {
      const erros = validacao.erros.map((e) => ({
        item: (itens[e.linha - 1]?.codigo ?? "").toUpperCase().slice(0, 10),
        mensagem: e.mensagem.replace("no arquivo", "no envio"),
      }));
      return { tipo: "INVALIDO", erros };
    }

    let gravadas = 0;
    let mantidas = 0;
    if (validacao.validas.length > 0) {
      const resultado = await this.prisma.$transaction(async (tx) => {
        // Reconfere dentro da transacao: a cotacao pode ter sido fechada, o link revogado ou renovado no meio.
        const atual = await tx.cotacaoFornecedor.findUnique({
          where: { id: forn.id },
          select: {
            linkToken: true,
            linkExpiraEm: true,
            linkRevogadoEm: true,
            cotacao: { select: { status: true } },
          },
        });
        if (!atual || atual.linkToken !== token) return null;
        if (classificarLink({ fornecedor: atual, cotacao: atual.cotacao, agora: this.agora() }) !== "OK") return null;
        return gravarRespostas(tx, { linhas: validacao.validas, origem: "LINK" });
      });
      if (resultado === null) return { tipo: "INDISPONIVEL" };
      gravadas = resultado.criadas + resultado.atualizadas;
      mantidas = resultado.mantidas;
    }

    this.logger.log(
      `Resposta publica cotacao=${forn.cotacao.id} fornecedor=${forn.id} gravadas=${gravadas} mantidas=${mantidas} semPreco=${validacao.semPreco}`,
    );
    return { tipo: "OK", gravadas, mantidas, semPreco: validacao.semPreco, expiraEm: forn.linkExpiraEm as Date };
  }

  // ---------------------------------------------------------------------------------------------

  private resolverValidade(validadeDias: number | undefined): number {
    if (validadeDias === undefined) {
      return resolverValidadeLinkDias({ COTACAO_LINK_VALIDADE_DIAS: this.config.get<string>("COTACAO_LINK_VALIDADE_DIAS") });
    }
    if (!Number.isInteger(validadeDias) || validadeDias < 1 || validadeDias > VALIDADE_LINK_MAXIMA_DIAS) {
      throw new CotacaoError(
        "VALOR_INVALIDO",
        `A validade do link deve ser um número inteiro de 1 a ${VALIDADE_LINK_MAXIMA_DIAS} dias.`,
        422,
      );
    }
    return validadeDias;
  }

  private async carregarFornecedorAdmin(cotacaoId: string, fornecedorId: string) {
    const forn = await this.prisma.cotacaoFornecedor.findUnique({
      where: { id: fornecedorId },
      include: { cotacao: { select: { id: true, status: true } } },
    });
    if (!forn || forn.cotacaoId !== cotacaoId) {
      throw new CotacaoError("FORNECEDOR_NAO_ENCONTRADO", "Fornecedor não encontrado nesta cotação.", 404);
    }
    return forn;
  }
}
