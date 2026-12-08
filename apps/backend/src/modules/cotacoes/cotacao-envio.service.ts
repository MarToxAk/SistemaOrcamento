/**
 * Envio da cotacao e do pedido de compra ao fornecedor (Fase 61, plano 61-13; D-13, D-15, D-16, D-17, D-19).
 * Orquestra pecas dos planos anteriores: canais e mensagens (61-03), planilha (61-07), link publico (61-08),
 * pedido e PDF (61-10, 61-19). Todo envio e uma requisicao explicita do admin com confirmar true, para UM fornecedor,
 * e deixa uma linha em CotacaoEnvio com somente codigos e ids. O destinatario sempre vem da linha do fornecedor desta
 * cotacao. Nunca grava no Athos. Telefone, e-mail, link e token nunca vao para log, auditoria nem lista (T-61-59).
 */
import { HttpStatus, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { PrismaService } from "../database/prisma.service";
import { ChatwootContatosService, ChatwootSaidaError } from "../integrations/chatwoot/chatwoot-contatos.service";
import { sortearAtrasoHumanoMs } from "../integrations/chatwoot/chatwoot-etiquetas";
import { ChatwootService } from "../integrations/chatwoot/chatwoot.service";
import { LimitadorJanela, normalizarTelefone } from "../pesquisa/pesquisa-regras";
import { resolverCanais } from "./cotacao-canais.util";
import type { CanalEstado } from "./cotacao-canais.util";
import { CotacaoEmailService } from "./cotacao-email.service";
import {
  calcularEspera,
  emailValido,
  ESPERA_MAXIMA_S,
  ESPERA_MINIMA_S,
  LIMITE_WHATSAPP_POR_HORA,
  nomeAnexoCotacao,
  nomeAnexoPedido,
  planejarCanais,
} from "./cotacao-envio.util";
import type { CanalEnvio, PlanoCanal } from "./cotacao-envio.util";
import { CotacaoImportacaoService } from "./cotacao-importacao.service";
import { CotacaoLinkService } from "./cotacao-link.service";
import {
  montarAssuntoCotacao,
  montarAssuntoPedido,
  montarMensagemCotacao,
  montarMensagemPedido,
} from "./cotacao-mensagem.util";
import { formatarNumeroCotacao, formatarNumeroPedido } from "./cotacao-numero.util";
import { CotacaoPedidoPdfService } from "./cotacao-pedido-pdf.service";
import { CotacaoError } from "./cotacoes.errors";
import type { CotacaoCodigo } from "./cotacoes.errors";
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

export interface EnviarOpcoes {
  canais: CanalEnvio[];
  confirmar: boolean;
  reenviar?: boolean;
}

/** Tudo que um canal precisa para enviar: texto, assunto, anexo e os campos da auditoria (cotacao e pedido iguais). */
interface PacoteEnvio {
  tipo: "cotacao" | "pedido";
  cotacaoId: string;
  fornecedor: { id: string; nome: string; whatsapp: string | null; email: string | null };
  pedidoCompraId: string | null;
  texto: string;
  assunto: string;
  anexo: { conteudo: Buffer; nome: string; contentType: string } | null;
  /** Avisos do preparo (link ou anexo indisponivel), copiados para cada resultado. */
  avisos: string[];
  /** Aviso quando o anexo falha depois de o texto ja ter ido pelo WhatsApp. */
  avisoAnexoFalha: string;
}

const STATUS_POR_CODIGO: Record<string, number> = {
  CANAL_INDISPONIVEL: HttpStatus.CONFLICT,
  CONTATO_AUSENTE: HttpStatus.UNPROCESSABLE_ENTITY,
  JA_ENVIADO: HttpStatus.CONFLICT,
  ENVIO_FALHOU: HttpStatus.BAD_GATEWAY,
};

const MENSAGEM_FALHA = "Nao foi possivel enviar por este canal.";
const MENSAGEM_POR_CODIGO: Record<string, string> = {
  CANAL_INDISPONIVEL: "O canal esta indisponivel no momento.",
  CONTATO_AUSENTE: "O contato do fornecedor para este canal e invalido.",
  ENVIO_FALHOU: MENSAGEM_FALHA,
};
const CONTENT_TYPE_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function publico(estado: CanalEstado): CanalPublico {
  return estado.ativo ? { ativo: true } : { ativo: false, motivo: estado.motivo };
}

@Injectable()
export class CotacaoEnvioService {
  private readonly logger = new Logger(CotacaoEnvioService.name);

  /** Instante (ms) do ultimo WhatsApp enviado por este processo; base do intervalo humano. */
  protected ultimoEnvioChatwootEm: number | null = null;
  /** Fila dos envios de WhatsApp: dois pedidos simultaneos nao furam o intervalo humano. */
  private filaWhatsapp: Promise<unknown> = Promise.resolve();
  /** Envios em andamento (fornecedor + tipo + pedido): um duplo clique nao envia duas vezes. */
  private readonly emAndamento = new Set<string>();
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

  // ---------------------------------------------------------------------------------------------
  // Envio da cotacao
  // ---------------------------------------------------------------------------------------------

  /** Envia a cotacao a UM fornecedor pelos canais pedidos. O destinatario vem da linha do fornecedor. */
  async enviarCotacao(
    cotacaoId: string,
    fornecedorId: string,
    opcoes: EnviarOpcoes,
  ): Promise<{ resultados: ResultadoEnvio[] }> {
    this.exigirConfirmacao(opcoes);

    const cotacao = (await this.prisma.cotacao.findUnique({
      where: { id: cotacaoId },
      select: {
        id: true,
        numeroCotacao: true,
        status: true,
        itens: { orderBy: { sequencia: "asc" }, select: { nome: true, quantidade: true, unidade: true } },
      },
    })) as {
      id: string;
      numeroCotacao: number;
      status: string;
      itens: Array<{ nome: string; quantidade: unknown; unidade: string | null }>;
    } | null;
    if (!cotacao) throw new CotacaoError("COTACAO_NAO_ENCONTRADA", "Cotacao nao encontrada.", HttpStatus.NOT_FOUND);
    if (cotacao.status !== "ABERTA") {
      throw new CotacaoError("COTACAO_NAO_EDITAVEL", "So e possivel enviar uma cotacao aberta.", HttpStatus.CONFLICT);
    }
    if (cotacao.itens.length === 0) {
      throw new CotacaoError(
        "COTACAO_SEM_ITENS",
        "A cotacao nao tem itens para enviar.",
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    const fornecedor = await this.carregarFornecedor(cotacaoId, fornecedorId);
    const jaEnviados = await this.canaisJaEnviados({ cotacaoFornecedorId: fornecedor.id, tipo: "cotacao" });
    const plano = this.planejar(opcoes, fornecedor, jaEnviados);
    return this.semConcorrencia(`cotacao|${fornecedor.id}`, () =>
      this.prepararEDespacharCotacao(cotacao, fornecedor, plano),
    );
  }

  private async prepararEDespacharCotacao(
    cotacao: { id: string; numeroCotacao: number; itens: Array<{ nome: string; quantidade: unknown; unidade: string | null }> },
    fornecedor: { id: string; codigo: string; nome: string; whatsapp: string | null; email: string | null },
    plano: PlanoCanal[],
  ): Promise<{ resultados: ResultadoEnvio[] }> {
    const cotacaoId = cotacao.id;
    this.reservarWhatsapp(plano);

    // Preparo: link e planilha nunca cancelam o envio do texto (viram avisos).
    const avisos: string[] = [];
    let linkUrl: string | null = null;
    try {
      linkUrl = (await this.links.garantirLink(cotacaoId, fornecedor.id)).url;
    } catch {
      avisos.push("link_indisponivel");
    }
    const numero = formatarNumeroCotacao(cotacao.numeroCotacao);
    let anexo: PacoteEnvio["anexo"] = null;
    try {
      const modelo = await this.importacao.gerarModeloXlsx(cotacaoId, fornecedor.codigo);
      anexo = {
        conteudo: modelo.conteudo,
        nome: nomeAnexoCotacao(numero, fornecedor.codigo),
        contentType: CONTENT_TYPE_XLSX,
      };
    } catch {
      avisos.push("planilha_indisponivel");
    }

    const lojaNome = this.lojaNome();
    const pacote: PacoteEnvio = {
      tipo: "cotacao",
      cotacaoId,
      fornecedor,
      pedidoCompraId: null,
      // Lista branca: so nome, quantidade e unidade do item chegam ao fornecedor (T-61-56).
      texto: montarMensagemCotacao({
        lojaNome,
        numeroCotacao: numero,
        fornecedorNome: fornecedor.nome,
        itens: cotacao.itens.map((i) => ({
          nome: i.nome,
          quantidade: Number(String(i.quantidade)),
          unidade: i.unidade,
        })),
        linkUrl,
        planilhaAnexada: anexo !== null,
      }),
      assunto: montarAssuntoCotacao({ lojaNome, numeroCotacao: numero }),
      anexo,
      avisos,
      avisoAnexoFalha: "planilha_nao_enviada",
    };
    return this.despachar(pacote, plano);
  }

  // ---------------------------------------------------------------------------------------------
  // Envio do pedido de compra (D-15)
  // ---------------------------------------------------------------------------------------------

  /** Envia o pedido de compra ao fornecedor vencedor, com o PDF anexo, pelos mesmos canais da cotacao. */
  async enviarPedido(pedidoId: string, opcoes: EnviarOpcoes): Promise<{ resultados: ResultadoEnvio[] }> {
    this.exigirConfirmacao(opcoes);

    // 404 PEDIDO_NAO_ENCONTRADO e 409 TRANSICAO_INVALIDA (cancelado) vem daqui.
    const pedido = await this.pedidos.obterParaEnvio(pedidoId);

    const cotacao = (await this.prisma.cotacao.findUnique({
      where: { id: pedido.cotacaoId },
      select: { id: true, status: true },
    })) as { id: string; status: string } | null;
    if (!cotacao) throw new CotacaoError("COTACAO_NAO_ENCONTRADA", "Cotacao nao encontrada.", HttpStatus.NOT_FOUND);
    if (cotacao.status !== "ABERTA" && cotacao.status !== "FECHADA") {
      throw new CotacaoError(
        "COTACAO_NAO_EDITAVEL",
        "Nao e possivel enviar o pedido de uma cotacao cancelada ou ainda em rascunho.",
        HttpStatus.CONFLICT,
      );
    }

    // O destinatario e a linha do fornecedor do pedido, nunca o corpo da requisicao (T-61-57).
    const fornecedor = await this.carregarFornecedor(pedido.cotacaoId, pedido.fornecedorId);
    const jaEnviados = await this.canaisJaEnviados({
      cotacaoFornecedorId: fornecedor.id,
      tipo: "pedido",
      pedidoCompraId: pedido.id,
    });
    const plano = this.planejar(opcoes, fornecedor, jaEnviados);

    return this.semConcorrencia(`pedido|${pedido.id}`, async () => {
      this.reservarWhatsapp(plano);

      const avisos: string[] = [];
      let anexo: PacoteEnvio["anexo"] = null;
      try {
        anexo = {
          conteudo: await this.pedidoPdf.obterPdf(pedido.id),
          nome: nomeAnexoPedido(pedido.numero),
          contentType: "application/pdf",
        };
      } catch {
        avisos.push("pdf_indisponivel");
      }

      const lojaNome = pedido.lojaNome || this.lojaNome();
      const pacote: PacoteEnvio = {
        tipo: "pedido",
        cotacaoId: pedido.cotacaoId,
        fornecedor,
        pedidoCompraId: pedido.id,
        texto: montarMensagemPedido({
          lojaNome,
          numeroPedido: pedido.numero,
          fornecedorNome: pedido.fornecedorNome,
          itens: pedido.itens.map((i) => ({
            nome: i.nome,
            // ja vem formatado em pt-BR ("2,5"); volta a numero para a mesma formatacao do builder
            quantidade: Number(i.quantidade.replace(/\./g, "").replace(",", ".")),
            unidade: i.unidade,
            precoUnitario: i.precoUnitario,
            totalLinha: i.total,
          })),
          total: pedido.total,
        }),
        assunto: montarAssuntoPedido({ lojaNome, numeroPedido: pedido.numero }),
        anexo,
        avisos,
        avisoAnexoFalha: "pdf_nao_enviado",
      };
      return this.despachar(pacote, plano);
    });
  }

  // ---------------------------------------------------------------------------------------------
  // Mecanica comum (cotacao e pedido usam exatamente os mesmos canais)
  // ---------------------------------------------------------------------------------------------

  /** Recusa um segundo envio identico enquanto o primeiro ainda corre (o log so existe depois do envio). */
  protected async semConcorrencia<T>(chave: string, fn: () => Promise<T>): Promise<T> {
    if (this.emAndamento.has(chave)) {
      throw new CotacaoError("JA_ENVIADO", "Ja existe um envio em andamento para este fornecedor.", HttpStatus.CONFLICT);
    }
    this.emAndamento.add(chave);
    try {
      return await fn();
    } finally {
      this.emAndamento.delete(chave);
    }
  }

  protected exigirConfirmacao(opcoes: EnviarOpcoes): void {
    if (opcoes?.confirmar !== true) {
      throw new CotacaoError(
        "VALOR_INVALIDO",
        "Confirme o envio (confirmar: true) para contatar o fornecedor.",
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  protected lojaNome(): string {
    return (this.config.get<string>("EMPRESA_NOME") ?? "").trim();
  }

  protected async carregarFornecedor(
    cotacaoId: string,
    fornecedorId: string,
  ): Promise<{ id: string; codigo: string; nome: string; whatsapp: string | null; email: string | null }> {
    const forn = (await this.prisma.cotacaoFornecedor.findFirst({
      where: { id: fornecedorId, cotacaoId },
      select: { id: true, codigo: true, nome: true, whatsapp: true, email: true },
    })) as { id: string; codigo: string; nome: string; whatsapp: string | null; email: string | null } | null;
    if (!forn) {
      throw new CotacaoError("FORNECEDOR_NAO_ENCONTRADO", "Fornecedor nao encontrado nesta cotacao.", HttpStatus.NOT_FOUND);
    }
    return forn;
  }

  /** Canais com um envio bem-sucedido anterior do mesmo tipo (e do mesmo pedido, quando for pedido). */
  protected async canaisJaEnviados(onde: {
    cotacaoFornecedorId: string;
    tipo: "cotacao" | "pedido";
    pedidoCompraId?: string;
  }): Promise<CanalEnvio[]> {
    const linhas = (await this.prisma.cotacaoEnvio.findMany({
      where: { ...onde, status: "enviado" },
      select: { canal: true },
    })) as Array<{ canal: string }>;
    const canais = new Set<CanalEnvio>();
    for (const l of linhas) if (l.canal === "chatwoot" || l.canal === "email") canais.add(l.canal);
    return [...canais];
  }

  /** Aplica planejarCanais; se nenhum canal segue, a primeira recusa vira o erro da requisicao. */
  protected planejar(
    opcoes: EnviarOpcoes,
    fornecedor: { whatsapp: string | null; email: string | null },
    jaEnviados: CanalEnvio[],
  ): PlanoCanal[] {
    const estado = this.estadoCanais();
    const r = planejarCanais({
      pedidos: opcoes.canais ?? [],
      estado: { chatwoot: estado.chatwoot, email: estado.email },
      fornecedor,
      jaEnviados,
      reenviar: opcoes.reenviar === true,
    });
    if (!r.ok) throw new CotacaoError("VALOR_INVALIDO", r.erro, HttpStatus.BAD_REQUEST);
    const todosPulados = r.plano.every((p) => p.acao === "pular");
    const primeiro = r.plano[0];
    if (todosPulados && primeiro && primeiro.acao === "pular") {
      throw new CotacaoError(primeiro.codigo, primeiro.motivo, STATUS_POR_CODIGO[primeiro.codigo] ?? HttpStatus.CONFLICT);
    }
    return r.plano;
  }

  /** Teto de 30 WhatsApps por hora por processo: consultado antes de qualquer envio da requisicao. */
  protected reservarWhatsapp(plano: PlanoCanal[]): void {
    const vaiPeloWhatsapp = plano.some((p) => p.canal === "chatwoot" && p.acao === "enviar");
    if (vaiPeloWhatsapp && !this.limitador.permitir("whatsapp")) {
      throw new CotacaoError(
        "CANAL_INDISPONIVEL",
        `Limite de ${LIMITE_WHATSAPP_POR_HORA} envios de WhatsApp por hora atingido. Tente novamente mais tarde.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** Executa o plano canal a canal. Falha de um canal nao aborta o outro; se todos os tentados falham, a falha sobe. */
  protected async despachar(pacote: PacoteEnvio, plano: PlanoCanal[]): Promise<{ resultados: ResultadoEnvio[] }> {
    const estado = this.estadoCanais();
    const resultados: ResultadoEnvio[] = [];
    for (const item of plano) {
      if (item.acao === "pular") {
        resultados.push({ canal: item.canal, status: "ignorado", codigo: item.codigo, mensagem: item.motivo, avisos: [] });
      } else if (item.canal === "chatwoot") {
        const exec = this.filaWhatsapp.then(() => this.enviarPorChatwoot(pacote, estado.chatwoot));
        this.filaWhatsapp = exec.catch(() => undefined);
        resultados.push(await exec);
      } else {
        resultados.push(await this.enviarPorEmail(pacote));
      }
    }

    const algumEnviado = resultados.some((r) => r.status === "enviado");
    const primeiroErro = resultados.find((r) => r.status === "erro");
    if (!algumEnviado && primeiroErro) {
      const codigo = primeiroErro.codigo ?? "ENVIO_FALHOU";
      throw new CotacaoError(
        codigo as CotacaoCodigo,
        primeiroErro.mensagem ?? MENSAGEM_FALHA,
        STATUS_POR_CODIGO[codigo] ?? HttpStatus.BAD_GATEWAY,
      );
    }
    return { resultados };
  }

  private async enviarPorChatwoot(pacote: PacoteEnvio, estado: CanalEstado): Promise<ResultadoEnvio> {
    const avisos = [...pacote.avisos];
    let conversationId: number | null = null;
    try {
      if (!estado.ativo || !("inboxId" in estado)) {
        throw new CotacaoError("CANAL_INDISPONIVEL", "WhatsApp indisponivel.", HttpStatus.CONFLICT);
      }
      // Intervalo humano desde o WhatsApp anterior (3 a 9 s, nunca mais que 9 s de espera).
      const espera = calcularEspera({
        ultimoEnvioEm: this.ultimoEnvioChatwootEm,
        agora: this.agora(),
        sorteioMs: this.sortearAtraso(),
      });
      if (espera > 0) await this.dormir(espera);

      const conversa = await this.contatos.garantirConversa({
        inboxId: estado.inboxId,
        nome: pacote.fornecedor.nome,
        telefone: pacote.fornecedor.whatsapp ?? "",
      });
      conversationId = conversa.conversationId;
      const saida = (await this.chatwoot.sendOutgoingMessage(String(conversationId), pacote.texto)) as
        | { enabled?: boolean }
        | undefined;
      if (saida && saida.enabled === false) {
        throw new CotacaoError("CANAL_INDISPONIVEL", "WhatsApp indisponivel.", HttpStatus.CONFLICT);
      }
      this.ultimoEnvioChatwootEm = this.agora();
    } catch (err) {
      return this.falhaDoCanal("chatwoot", pacote, err, conversationId, avisos);
    }

    // O texto ja foi: falha no anexo vira aviso e nunca desfaz o envio.
    if (pacote.anexo) {
      try {
        const anexado = (await this.chatwoot.sendAttachment(
          String(conversationId),
          pacote.anexo.conteudo,
          pacote.anexo.nome,
          pacote.anexo.contentType,
        )) as { enabled?: boolean } | undefined;
        if (anexado && anexado.enabled === false) avisos.push(pacote.avisoAnexoFalha);
      } catch {
        avisos.push(pacote.avisoAnexoFalha);
      }
    }

    try {
      await this.prisma.cotacaoFornecedor.update({
        where: { id: pacote.fornecedor.id },
        data: { chatwootConversationId: conversationId },
      });
    } catch {
      this.logger.warn(`Nao foi possivel guardar a conversa do fornecedor=${pacote.fornecedor.id}`);
    }
    await this.registrarEnvio(pacote, "chatwoot", "enviado", null, conversationId);
    this.logger.log(`Envio ${pacote.tipo} canal=chatwoot status=enviado fornecedor=${pacote.fornecedor.id}`);
    return { canal: "chatwoot", status: "enviado", avisos };
  }

  private async enviarPorEmail(pacote: PacoteEnvio): Promise<ResultadoEnvio> {
    const avisos = [...pacote.avisos];
    try {
      await this.email.enviar({
        para: pacote.fornecedor.email ?? "",
        assunto: pacote.assunto,
        texto: pacote.texto,
        anexos: pacote.anexo
          ? [{ filename: pacote.anexo.nome, content: pacote.anexo.conteudo, contentType: pacote.anexo.contentType }]
          : [],
      });
    } catch (err) {
      return this.falhaDoCanal("email", pacote, err, null, avisos);
    }
    await this.registrarEnvio(pacote, "email", "enviado", null, null);
    this.logger.log(`Envio ${pacote.tipo} canal=email status=enviado fornecedor=${pacote.fornecedor.id}`);
    return { canal: "email", status: "enviado", avisos };
  }

  private sortearAtraso(): number {
    return sortearAtrasoHumanoMs(ESPERA_MINIMA_S, ESPERA_MAXIMA_S);
  }

  /** Mapeia o erro do colaborador para um codigo (nunca a mensagem, que pode ter telefone ou e-mail) e audita. */
  private async falhaDoCanal(
    canal: CanalEnvio,
    pacote: PacoteEnvio,
    err: unknown,
    conversationId: number | null,
    avisos: string[],
  ): Promise<ResultadoEnvio> {
    const codigo = this.codigoDoErro(err);
    await this.registrarEnvio(pacote, canal, "erro", codigo, conversationId);
    this.logger.warn(`Envio ${pacote.tipo} canal=${canal} status=erro codigo=${codigo} fornecedor=${pacote.fornecedor.id}`);
    return { canal, status: "erro", codigo, mensagem: MENSAGEM_POR_CODIGO[codigo] ?? MENSAGEM_FALHA, avisos };
  }

  /** Codigos do Chatwoot e do e-mail viram os codigos do modulo; qualquer outra coisa e ENVIO_FALHOU. */
  private codigoDoErro(err: unknown): string {
    if (err instanceof ChatwootSaidaError) {
      if (err.codigo === "CHATWOOT_NAO_CONFIGURADO") return "CANAL_INDISPONIVEL";
      if (err.codigo === "TELEFONE_INVALIDO") return "CONTATO_AUSENTE";
      return "ENVIO_FALHOU";
    }
    if (err instanceof CotacaoError) {
      return err.codigo === "EMAIL_INVALIDO" || err.codigo === "WHATSAPP_INVALIDO" ? "CONTATO_AUSENTE" : err.codigo;
    }
    return "ENVIO_FALHOU";
  }

  /** Auditoria: somente codigos e ids. Falha ao gravar nao desfaz um envio que ja saiu. */
  private async registrarEnvio(
    pacote: PacoteEnvio,
    canal: CanalEnvio,
    status: "enviado" | "erro",
    erroCodigo: string | null,
    chatwootConversationId: number | null,
  ): Promise<void> {
    try {
      await this.prisma.cotacaoEnvio.create({
        data: {
          cotacaoId: pacote.cotacaoId,
          cotacaoFornecedorId: pacote.fornecedor.id,
          pedidoCompraId: pacote.pedidoCompraId,
          tipo: pacote.tipo,
          canal,
          status,
          erroCodigo,
          chatwootConversationId,
        },
      });
    } catch {
      this.logger.error(
        `Falha ao gravar a auditoria do envio ${pacote.tipo} canal=${canal} fornecedor=${pacote.fornecedor.id}`,
      );
    }
  }

  protected async exigirCotacao(cotacaoId: string): Promise<void> {
    const cot = await this.prisma.cotacao.findUnique({ where: { id: cotacaoId }, select: { id: true } });
    if (!cot) throw new CotacaoError("COTACAO_NAO_ENCONTRADA", "Cotacao nao encontrada.", 404);
  }
}
