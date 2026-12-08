/**
 * Envio da cotacao e do pedido de compra ao fornecedor (Fase 61, plano 61-13; D-13, D-15, D-16, D-17, D-19).
 * Orquestra pecas dos planos anteriores: canais e mensagens (61-03), planilha (61-07), link publico (61-08),
 * pedido e PDF (61-10, 61-19). Todo envio e uma requisicao explicita do admin com confirmar true, para UM fornecedor,
 * e deixa uma linha em CotacaoEnvio com somente codigos e ids. O destinatario sempre vem da linha do fornecedor desta
 * cotacao. Nunca grava no Athos. Telefone, e-mail, link e token nunca vao para log, auditoria nem lista (T-61-59).
 */
import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { PrismaService } from "../database/prisma.service";
import { ChatwootContatosService } from "../integrations/chatwoot/chatwoot-contatos.service";
import { ChatwootService } from "../integrations/chatwoot/chatwoot.service";
import { LimitadorJanela, normalizarTelefone } from "../pesquisa/pesquisa-regras";
import { resolverCanais } from "./cotacao-canais.util";
import type { CanalEstado } from "./cotacao-canais.util";
import { CotacaoEmailService } from "./cotacao-email.service";
import { emailValido, LIMITE_WHATSAPP_POR_HORA } from "./cotacao-envio.util";
import type { CanalEnvio } from "./cotacao-envio.util";
import { CotacaoImportacaoService } from "./cotacao-importacao.service";
import { CotacaoLinkService } from "./cotacao-link.service";
import { formatarNumeroPedido } from "./cotacao-numero.util";
import { CotacaoPedidoPdfService } from "./cotacao-pedido-pdf.service";
import { CotacaoError } from "./cotacoes.errors";
import { PedidoCompraService } from "./pedido-compra.service";

const HORA_MS = 3_600_000;
export const LIMITE_LISTA_ENVIOS = 200;

/** Variaveis lidas para decidir o estado dos canais (os motivos citam so os nomes). */
const VARIAVEIS_ENVIO = [
  "COTACAO_CHATWOOT_INBOX_ID",
  "COTACAO_SMTP_HOST",
  "COTACAO_SMTP_PORT",
  "COTACAO_SMTP_USER",
  "COTACAO_SMTP_PASS",
  "COTACAO_SMTP_FROM",
  "COTACAO_LINK_VALIDADE_DIAS",
  "CHATWOOT_BASE_URL",
  "CHATWOOT_ACCOUNT_ID",
  "CHATWOOT_API_TOKEN",
  "CHATWOOT_AUTOMATION_INBOX_IDS",
] as const;

/** Estado publico de um canal: nunca expoe host, usuario, senha nem id da caixa. */
export type CanalPublico = { ativo: true } | { ativo: false; motivo: string };

export interface FornecedorCanais {
  id: string;
  codigo: string;
  whatsappValido: boolean;
  emailValido: boolean;
  linkAtivo: boolean;
  enviadoChatwootEm: Date | null;
  enviadoEmailEm: Date | null;
}

export interface CanaisCotacao {
  chatwoot: CanalPublico;
  email: CanalPublico;
  linkValidadeDias: number;
  fornecedores: FornecedorCanais[];
}

export interface EnvioListado {
  id: string;
  tipo: string;
  canal: string;
  status: string;
  erroCodigo: string | null;
  fornecedorCodigo: string | null;
  pedidoNumero: string | null;
  criadoEm: Date;
}

export interface ResultadoEnvio {
  canal: CanalEnvio;
  status: "enviado" | "erro" | "ignorado";
  codigo?: string;
  mensagem?: string;
  avisos: string[];
}

function publico(estado: CanalEstado): CanalPublico {
  return estado.ativo ? { ativo: true } : { ativo: false, motivo: estado.motivo };
}

@Injectable()
export class CotacaoEnvioService {
  private readonly logger = new Logger(CotacaoEnvioService.name);

  /** Instante (ms) do ultimo WhatsApp enviado por este processo; base do intervalo humano. */
  protected ultimoEnvioChatwootEm: number | null = null;
  /** No maximo 30 WhatsApps por hora por processo. */
  protected readonly limitador = new LimitadorJanela(LIMITE_WHATSAPP_POR_HORA, HORA_MS);
  /** Espera injetavel (os testes gravam o valor em vez de dormir). */
  dormir: (ms: number) => Promise<void> = (ms) => new Promise((resolver) => setTimeout(resolver, ms));
  /** Relogio injetavel. */
  agora: () => number = () => Date.now();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly contatos: ChatwootContatosService,
    private readonly chatwoot: ChatwootService,
    private readonly email: CotacaoEmailService,
    private readonly links: CotacaoLinkService,
    private readonly importacao: CotacaoImportacaoService,
    private readonly pedidos: PedidoCompraService,
    private readonly pedidoPdf: CotacaoPedidoPdfService,
  ) {}

  /** Estado dos canais lido do ambiente atual (COTACAO_* e CHATWOOT_*). */
  protected estadoCanais(): { chatwoot: CanalEstado; email: CanalEstado; validadeLinkDias: number } {
    const env: Record<string, string | undefined> = {};
    for (const nome of VARIAVEIS_ENVIO) env[nome] = this.config.get<string>(nome);
    return resolverCanais(env);
  }

  // ---------------------------------------------------------------------------------------------
  // Leitura
  // ---------------------------------------------------------------------------------------------

  /** Estado de cada canal, validade do link e, por fornecedor, so booleanos e datas (nada de contato nem token). */
  async canais(cotacaoId: string): Promise<CanaisCotacao> {
    await this.exigirCotacao(cotacaoId);
    const estado = this.estadoCanais();
    const agora = new Date(this.agora());

    const fornecedores = (await this.prisma.cotacaoFornecedor.findMany({
      where: { cotacaoId },
      select: {
        id: true,
        codigo: true,
        whatsapp: true,
        email: true,
        linkToken: true,
        linkExpiraEm: true,
        linkRevogadoEm: true,
      },
    })) as Array<{
      id: string;
      codigo: string;
      whatsapp: string | null;
      email: string | null;
      linkToken: string | null;
      linkExpiraEm: Date | null;
      linkRevogadoEm: Date | null;
    }>;

    const enviados = (await this.prisma.cotacaoEnvio.findMany({
      where: { cotacaoId, tipo: "cotacao", status: "enviado" },
      orderBy: { criadoEm: "desc" },
      select: { cotacaoFornecedorId: true, canal: true, criadoEm: true },
    })) as Array<{ cotacaoFornecedorId: string | null; canal: string; criadoEm: Date }>;

    const ultimo = new Map<string, Date>();
    for (const e of enviados) {
      if (!e.cotacaoFornecedorId) continue;
      const chave = `${e.cotacaoFornecedorId}|${e.canal}`;
      if (!ultimo.has(chave)) ultimo.set(chave, e.criadoEm);
    }

    return {
      chatwoot: publico(estado.chatwoot),
      email: publico(estado.email),
      linkValidadeDias: estado.validadeLinkDias,
      fornecedores: fornecedores
        .sort((a, b) => a.codigo.localeCompare(b.codigo, "en", { numeric: true }))
        .map((f) => ({
          id: f.id,
          codigo: f.codigo,
          whatsappValido: normalizarTelefone(f.whatsapp) !== null,
          emailValido: emailValido(f.email),
          linkAtivo:
            f.linkToken !== null &&
            f.linkRevogadoEm === null &&
            f.linkExpiraEm !== null &&
            f.linkExpiraEm.getTime() > agora.getTime(),
          enviadoChatwootEm: ultimo.get(`${f.id}|chatwoot`) ?? null,
          enviadoEmailEm: ultimo.get(`${f.id}|email`) ?? null,
        })),
    };
  }

  /** Auditoria dos envios, do mais novo para o mais antigo, no maximo 200 linhas e sem contato algum. */
  async listarEnvios(cotacaoId: string): Promise<EnvioListado[]> {
    await this.exigirCotacao(cotacaoId);
    const linhas = (await this.prisma.cotacaoEnvio.findMany({
      where: { cotacaoId },
      orderBy: { criadoEm: "desc" },
      take: LIMITE_LISTA_ENVIOS,
    })) as Array<{
      id: string;
      tipo: string;
      canal: string;
      status: string;
      erroCodigo: string | null;
      cotacaoFornecedorId: string | null;
      pedidoCompraId: string | null;
      criadoEm: Date;
    }>;
    if (linhas.length === 0) return [];

    const fornecedores = (await this.prisma.cotacaoFornecedor.findMany({
      where: { cotacaoId },
      select: { id: true, codigo: true },
    })) as Array<{ id: string; codigo: string }>;
    const pedidos = (await this.prisma.pedidoCompra.findMany({
      where: { cotacaoId },
      select: { id: true, numeroPedido: true },
    })) as Array<{ id: string; numeroPedido: number }>;
    const codigoDe = new Map(fornecedores.map((f) => [f.id, f.codigo]));
    const numeroDe = new Map(pedidos.map((p) => [p.id, formatarNumeroPedido(p.numeroPedido)]));

    return linhas.map((l) => ({
      id: l.id,
      tipo: l.tipo,
      canal: l.canal,
      status: l.status,
      erroCodigo: l.erroCodigo,
      fornecedorCodigo: l.cotacaoFornecedorId ? (codigoDe.get(l.cotacaoFornecedorId) ?? null) : null,
      pedidoNumero: l.pedidoCompraId ? (numeroDe.get(l.pedidoCompraId) ?? null) : null,
      criadoEm: l.criadoEm,
    }));
  }

  protected async exigirCotacao(cotacaoId: string): Promise<void> {
    const cot = await this.prisma.cotacao.findUnique({ where: { id: cotacaoId }, select: { id: true } });
    if (!cot) throw new CotacaoError("COTACAO_NAO_ENCONTRADA", "Cotacao nao encontrada.", 404);
  }
}
