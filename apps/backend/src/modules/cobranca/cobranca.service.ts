import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import axios, { AxiosInstance } from "axios";
import { ConfigService } from "@nestjs/config";

import { AthosService } from "../integrations/athos/athos.service";
import { DanfseNacionalPdfService } from "../integrations/nfse/danfse-nacional-pdf.service";
import { DanfsePdfService } from "../integrations/nfse/danfse-pdf.service";
import { NfseNacionalDistribuicaoService } from "../integrations/nfse/nfse-nacional-distribuicao.service";
import { NfseNacionalService } from "../integrations/nfse/nfse-nacional.service";
import { NfseService, UploadedXmlFile } from "../integrations/nfse/nfse.service";
import { PrismaService } from "../database/prisma.service";
import { hojeSaoPaulo } from "../integrations/athos/athos-conta-receber-baixa.service";
import { CobrancaBaixaAthosService, OrigemBaixa } from "./cobranca-baixa-athos.service";
import {
  SituacaoVencimento,
  calcularDiasParaVencer,
  classificarVencimento,
} from "./cobranca-aviso-vencimento.util";
import {
  CobrancaVencimentoAthosService,
  VENCIMENTO_ATHOS_NAO_SOLICITADO,
  VencimentoAthosResultado,
} from "./cobranca-vencimento-athos.service";
import { DadosPagamentoEfi, chavesBoletoEfi, extrairDadosPagamentoEfi } from "./cobranca-efi-detalhe.util";
import { AnexarNfseCobrancaDto } from "./dto/anexar-nfse-cobranca.dto";
import { CriarBoletoDto } from "./dto/criar-boleto.dto";
import { EmitirNfseCobrancaDto } from "./dto/emitir-nfse-cobranca.dto";

export type NfseStatusBoleto = "completa" | "parcial" | "pendente";

export interface CriarBoletoResponseDto {
  cobrancaId: number;
  chargeId: number;
  linkBoleto: string;
  barcodeLinhaDigitavel: string;
  valor: number;
  expireAt: string;
  nomeArquivo: string;
  /** Resultado da troca opcional de vencimento no Athos (quick 261130-p5k). */
  vencimentoAthos: VencimentoAthosResultado;
}

/** Contexto compartilhado para emitir cobranca na EFI (Fase 50): cliente autenticado, customer e webhook. */
export interface ContextoEmissaoEfi {
  cli: AxiosInstance;
  token: string;
  customer: Record<string, unknown>;
  nomeCliente: string;
  notificationUrl?: string;
}

export interface DetalheBoleto {
  id: number;
  status: string;
  linhaDigitavel: string | null;
  pixCopiaECola: string | null;
  consultaEfi: "ok" | "sem_charge" | "falha";
  avisoEfi: string | null;
  titulos: Array<{ idcontareceber: number; valor: number }>;
}

/** Validade, em ms, dos dados de pagamento da EFI guardados em memoria por boleto (Fase 47, D-13). */
const TTL_DETALHE_EFI_MS = 60_000;

@Injectable()
export class CobrancaService {
  private readonly logger = new Logger(CobrancaService.name);

  /**
   * Cache em memoria (por processo) da linha digitavel e do PIX lidos na EFI, 60 s por boleto.
   * Evita bater na EFI a cada expansao de linha. So guarda leitura bem-sucedida COM linha digitavel;
   * status e titulos nunca ficam em cache (sempre vem do banco).
   */
  private readonly cacheDetalheEfi = new Map<
    number,
    { expira: number; txidEfi: string; dados: DadosPagamentoEfi }
  >();

  constructor(
    private readonly athosService: AthosService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly nfseService: NfseService,
    private readonly nfseNacionalService: NfseNacionalService,
    private readonly danfsePdfService: DanfsePdfService,
    private readonly danfseNacionalPdfService: DanfseNacionalPdfService,
    private readonly nfseNacionalDistribuicaoService: NfseNacionalDistribuicaoService,
    private readonly baixaAthos: CobrancaBaixaAthosService,
    // Opcional e ultimo: construtores posicionais existentes nos testes continuam validos.
    private readonly vencimentoAthos?: CobrancaVencimentoAthosService,
  ) {}

  /**
   * Gancho da baixa automatica no Athos (Fase 43). Chamado SOMENTE na transicao para "pago".
   * Defesa em profundidade: o orquestrador ja nao lanca, mas aqui nada pode escapar para
   * o webhook (que responde 200 sempre) nem para o job de reconciliacao.
   */
  private async dispararBaixaAthos(
    cobrancaBoletoId: number,
    origem: OrigemBaixa,
    payloadEfi?: unknown,
  ): Promise<void> {
    try {
      await this.baixaAthos.executarAposPagamento(cobrancaBoletoId, { origem, payloadEfi });
    } catch (err) {
      this.logger.error(
        `Baixa Athos: excecao inesperada no gancho cobrancaId=${cobrancaBoletoId} origem=${origem}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * Fase 43 (T-43-20): boleto ja baixado no Athos nao pode ser cancelado nem removido; a ligacao
   * com a baixa (rastreabilidade para o estorno) precisa ser preservada.
   */
  private garantirNaoBaixadoNoAthos(cobranca: { id: number; athosBaixaStatus?: string | null }, acao: "cancelar" | "remover"): void {
    if (cobranca.athosBaixaStatus === "baixado") {
      throw new BadRequestException(
        `Cobrança ${cobranca.id} já foi baixada no Athos: estorne a baixa no Athos antes de ${acao} o boleto.`,
      );
    }
  }

  async criarBoleto(dto: CriarBoletoDto): Promise<CriarBoletoResponseDto> {
    // Passo 1: Buscar todos os títulos do cliente e filtrar pelos IDs solicitados
    const todosTitulos = await this.athosService.buscarTitulosClienteContasReceber(dto.idclienteAthos);
    const titulosFiltrados = todosTitulos.filter((t) =>
      dto.idcontasReceber.includes(t.idcontareceber),
    );

    for (const id of dto.idcontasReceber) {
      if (!titulosFiltrados.find((t) => t.idcontareceber === id)) {
        throw new BadRequestException(`Título ${id} não encontrado para este cliente.`);
      }
    }

    if (titulosFiltrados.length !== dto.idcontasReceber.length) {
      throw new BadRequestException("Alguns títulos solicitados não foram encontrados para este cliente.");
    }

    // Passo 3: Verificar duplicidade — títulos já com boleto pendente/pago
    const titulosJaUsados = await this.prisma.cobrancaBoletoTitulo.findMany({
      where: {
        idcontareceber: { in: dto.idcontasReceber },
        cobrancaBoleto: { status: { in: ["pendente", "pago"] } },
      },
      select: { idcontareceber: true, cobrancaBoleto: { select: { id: true, status: true } } },
    });
    if (titulosJaUsados.length > 0) {
      const ids = [...new Set(titulosJaUsados.map((t) => t.idcontareceber))];
      throw new BadRequestException(
        `Os títulos ${ids.join(", ")} já possuem boleto ${titulosJaUsados[0].cobrancaBoleto.status}. ` +
        "Cancele o boleto anterior antes de gerar um novo.",
      );
    }

    // Passo 4: Validar NF emitida (mantém regra "boleto requer NF" mesmo com itens vindos de venda_item)
    const nfInfo = await this.athosService.verificarNFTitulos(dto.idcontasReceber);
    const nfseEmitidasTitulos = await this.prisma.nfseEmitidaTitulo.findMany({
      where: {
        idcontareceber: { in: dto.idcontasReceber },
        nfseEmitida: { numeroNfse: { not: null } },
      },
      select: { idcontareceber: true },
    });
    const titulosComNfseLocal = new Set(nfseEmitidasTitulos.map((t) => t.idcontareceber));
    for (const item of nfInfo) {
      if (item.tipoNf === null && titulosComNfseLocal.has(item.idcontareceber)) {
        item.tipoNf = "NFS-e";
      }
    }
    // Títulos de valor negativo (desconto/abatimento) reduzem o total do boleto
    // e não representam produto ou serviço próprio — não exigem NF.
    const idsValorNegativo = new Set(
      titulosFiltrados.filter((t) => Number(t.valor) < 0).map((t) => t.idcontareceber),
    );
    const semNf = nfInfo.filter((n) => n.tipoNf === null && !idsValorNegativo.has(n.idcontareceber));
    if (semNf.length > 0) {
      throw new BadRequestException(
        `Os títulos ${semNf.map((n) => n.idcontareceber).join(", ")} não possuem nota fiscal emitida. ` +
        "Apenas títulos com NF-e ou NFS-e podem gerar boleto.",
      );
    }

    const totalValorRaw = titulosFiltrados.reduce((acc, t) => acc + Number(t.valor), 0);
    const totalValor = Number(totalValorRaw.toFixed(2));

    // Montar itens EFI a partir de venda_item do Athos (1 EFI item por produto/serviço da venda)
    const itemMap = await this.montarItensEfiPorVendaItem(titulosFiltrados, totalValor);

    // Passo 4: Validar expireAt
    const hoje = new Date().toISOString().slice(0, 10);
    if (dto.expireAt < hoje) {
      throw new BadRequestException(
        "A data de vencimento informada já passou. Informe uma data futura.",
      );
    }

    // Passo 5: Buscar dados do cliente
    const dadosCliente = await this.athosService.buscarDadosClienteContasReceber(dto.idclienteAthos);
    const nomeCliente = dadosCliente?.nome_cliente ?? `Cliente ${dto.idclienteAthos}`;

    let cpfOuCnpj: Record<string, unknown> = {};
    try {
      const clienteCompleto = await this.athosService.buscarClientePorId(dto.idclienteAthos);
      const doc = clienteCompleto?.documento;
      if (doc) {
        const digitsOnly = doc.replace(/\D/g, "");
        if (digitsOnly.length === 11) {
          // PF: cpf direto no customer
          cpfOuCnpj = { cpf: digitsOnly };
        } else if (digitsOnly.length === 14) {
          // PJ: EFI exige juridical_person.cnpj (não cnpj diretamente)
          cpfOuCnpj = { juridical_person: { corporate_name: nomeCliente.slice(0, 80), cnpj: digitsOnly } };
        }
      }
    } catch (err: unknown) {
      this.logger.warn(`Não foi possível buscar documento do cliente ${dto.idclienteAthos}: ${String(err)}`);
    }

    // Montar itens EFI a partir dos venda_item do Athos
    const valorCentavos = Math.round(totalValor * 100);
    const efiItems = [...itemMap.values()].map((item) => ({
      name: item.name.slice(0, 255),
      value: item.valueCentavos,
      amount: item.amount,
    }));

    // Passo 6: Criar boleto na EFI
    const baseUrl =
      this.config.get<string>("EFI_COBRANCA_BASE_URL") ??
      "https://cobrancas-h.api.efipay.com.br";

    const clientId = this.getRequiredConfig("EFI_CLIENT_ID");
    const clientSecret = this.getRequiredConfig("EFI_CLIENT_SECRET");
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");

    const cobrancaClient = axios.create({ baseURL: baseUrl, timeout: 15_000 });

    let token: string;
    try {
      const authResp = await cobrancaClient.post(
        "/v1/authorize",
        { grant_type: "client_credentials" },
        { headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/json" } },
      );
      token = authResp.data?.access_token;
      if (!token) throw new Error("Token não retornado pela EFI");
    } catch (e: unknown) {
      const detail = (e as { response?: { data?: unknown }; message?: string })?.response?.data ??
        (e as { message?: string })?.message;
      this.logger.error(`Falha ao autenticar na API Cobranças EFI: ${JSON.stringify(detail)}`);
      throw new InternalServerErrorException("Não foi possível autenticar na API Cobranças EFI.");
    }

    // APP_BASE_URL e a variavel efetivamente injetada no container em producao
    // (docker-compose.vps.yml / stack.env.example). WEBHOOK_BASE_URL/APP_URL nunca
    // sao definidas no deploy — mantidas como fallback legado, mas sem elas a
    // notification_url ficava sempre undefined e o boleto nunca era confirmado
    // automaticamente (dependia de clique manual em "verificar pagamento").
    const webhookBase =
      this.config.get<string>("APP_BASE_URL") ??
      process.env["WEBHOOK_BASE_URL"] ??
      process.env["APP_URL"] ??
      "";
    const isPublicUrl = webhookBase.length > 0 && !/localhost|127\.0\.0\.1/.test(webhookBase);
    const notificationUrl = isPublicUrl
      ? `${webhookBase.replace(/\/$/, "")}/api/cobranca/boleto/notificacao`
      : undefined;

    const body: Record<string, unknown> = {
      items: efiItems,
      payment: {
        banking_billet: {
          expire_at: dto.expireAt,
          customer: cpfOuCnpj && "juridical_person" in cpfOuCnpj
            ? cpfOuCnpj  // PJ: { juridical_person: { corporate_name, cnpj } }
            : { name: nomeCliente.slice(0, 80), ...cpfOuCnpj }, // PF ou sem doc
          ...(dto.observacao?.trim() ? { message: dto.observacao.trim().slice(0, 255) } : {}),
        },
      },
      metadata: {
        custom_id: `cr-${dto.idclienteAthos}-${Date.now()}`.slice(0, 50),
        ...(notificationUrl ? { notification_url: notificationUrl } : {}),
      },
    };

    this.logger.log(`EFI boleto payload: items=${JSON.stringify(body.items)} valorCentavos=${valorCentavos}`);

    let chargeId: number;
    let linkBoleto: string;
    let barcode: string;

    try {
      const resp = await cobrancaClient.post(
        "/v1/charge/one-step",
        body,
        { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } },
      );

      // EFI /v1/charge/one-step retorna data como array: { data: [{ charge_id, pdf: { charge: url }, barcode, ... }] }
      const item = Array.isArray(resp.data?.data) ? resp.data.data[0] : resp.data?.data;
      chargeId = item?.charge_id as number;
      // PDF URL direto em pdf.charge (ex: https://download.sejaefi.com.br/...)
      linkBoleto = (item?.pdf?.charge ?? item?.pdf ?? item?.link) as string;
      barcode = item?.barcode as string;

      this.logger.log(`EFI response item: ${JSON.stringify({ chargeId, linkBoleto: linkBoleto?.slice(0, 60), barcode: barcode?.slice(0, 20) })}`);

      if (!chargeId) throw new Error("charge_id não retornado pela EFI");
      if (!linkBoleto) throw new Error("PDF URL não retornada pela EFI (pdf.charge ausente)");
    } catch (e: unknown) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      const detail = (e as { response?: { data?: unknown }; message?: string })?.response?.data ??
        (e as { message?: string })?.message;
      this.logger.error(
        `Falha ao criar boleto na EFI. status=${status} detalhe=${JSON.stringify(detail)}`,
      );
      const efiCode = (detail as { code?: string | number })?.code;
      if (String(efiCode) === "4600210") {
        throw new BadRequestException(
          "A EFI bloqueou a emissão: muitas tentativas com os mesmos dados (cliente + valor + vencimento). " +
          "Aguarde alguns minutos e tente novamente com uma data de vencimento diferente, ou entre em contato com o suporte da EFI.",
        );
      }
      throw new InternalServerErrorException("Não foi possível gerar o boleto na EFI.");
    }

    // Passo 7: Gerar nome do arquivo antes de salvar
    const nomeArquivo = `${dto.idclienteAthos} - ${nomeCliente.trim().toUpperCase()} ${dto.expireAt}.pdf`;

    // Passo 8: Salvar no Prisma com nested write
    const boleto = await this.prisma.cobrancaBoleto.create({
      data: {
        txidEfi: String(chargeId),
        idclienteAthos: dto.idclienteAthos,
        valor: totalValor,
        status: "pendente",
        linkBoleto: linkBoleto,
        pixPayload: null,
        nomeArquivo: nomeArquivo,
        expireAt: dto.expireAt,
        titulos: {
          createMany: {
            data: titulosFiltrados.map((t) => ({
              idcontareceber: t.idcontareceber,
              valor: t.valor,
            })),
          },
        },
      },
    });

    // Passo 9: troca opcional do vencimento no Athos. So depois de o boleto estar emitido e salvo;
    // falha aqui nunca derruba a emissao (o resultado vai na resposta e pode ser repetido).
    let vencimentoAthos: VencimentoAthosResultado = VENCIMENTO_ATHOS_NAO_SOLICITADO;
    if (dto.trocarVencimentoAthos === true) {
      vencimentoAthos = this.vencimentoAthos
        ? await this.vencimentoAthos.aplicar({
            idclienteAthos: dto.idclienteAthos,
            idcontasReceber: dto.idcontasReceber,
            expireAt: dto.expireAt,
          })
        : {
            ...VENCIMENTO_ATHOS_NAO_SOLICITADO,
            status: "falhou",
            mensagem: "Serviço de troca de vencimento indisponível.",
          };
    }

    // Passo 10: Retornar resposta
    return {
      cobrancaId: boleto.id,
      chargeId,
      linkBoleto,
      barcodeLinhaDigitavel: barcode ?? "",
      valor: totalValor,
      expireAt: dto.expireAt,
      nomeArquivo,
      vencimentoAthos,
    };
  }

  /**
   * Anexa manualmente o XML da NFS-e (emissao SOAP descontinuada pela prefeitura)
   * aos títulos selecionados de um cliente.
   */
  async anexarNfse(dto: AnexarNfseCobrancaDto, file: UploadedXmlFile): Promise<{
    nfseEmitidaId: number;
    numeroNfse: string;
    valor: number;
    linkNfse: string | null;
  }> {
    // Passo 1: Buscar todos os títulos do cliente e filtrar pelos IDs solicitados
    const todosTitulos = await this.athosService.buscarTitulosClienteContasReceber(dto.idclienteAthos);
    const titulosFiltrados = todosTitulos.filter((t) =>
      dto.idcontasReceber.includes(t.idcontareceber),
    );

    for (const id of dto.idcontasReceber) {
      if (!titulosFiltrados.find((t) => t.idcontareceber === id)) {
        throw new BadRequestException(`Título ${id} não encontrado para este cliente.`);
      }
    }

    // Passo 2: Verificação de duplicidade por idvenda (D-08, D-09, D-10)
    const idvendasUnicas = [...new Set(titulosFiltrados.map((t) => t.idvenda).filter((v): v is number => v != null))];
    for (const idvenda of idvendasUnicas) {
      const existente = await this.prisma.nfseEmitida.findFirst({ where: { idvenda } });
      if (existente) {
        throw new BadRequestException(
          `NFS-e já anexada para venda ${idvenda} (Nº ${existente.numeroNfse})`,
        );
      }
    }

    // Passo 3: Parsear XML e guardar arquivo no MinIO
    const parsed = this.nfseService.parseXml(file.buffer);
    const { publicUrl, objectName } = await this.nfseService.storeXml(
      file.buffer,
      parsed.numeroNfse!,
      `cobranca/${dto.idclienteAthos}`,
    );

    const valorTotal = parsed.valorServico ?? titulosFiltrados.reduce((s, t) => s + t.valor, 0);

    // Passo 4: Persistir em NfseEmitida com nested write
    const nfseEmitida = await this.prisma.nfseEmitida.create({
      data: {
        numeroNfse: parsed.numeroNfse,
        idclienteAthos: dto.idclienteAthos,
        valorServico: valorTotal,
        idvenda: idvendasUnicas[0] ?? null,
        chaveAcesso: parsed.chaveAcesso,
        linkNfse: publicUrl,
        arquivoPath: objectName,
        arquivoNome: file.originalname,
        dataEmissao: parsed.dataEmissao ?? new Date(),
        titulos: {
          createMany: {
            data: titulosFiltrados.map((t) => ({
              idcontareceber: t.idcontareceber,
              valor: t.valor,
            })),
          },
        },
      },
    });

    this.logger.log(`NFS-e #${parsed.numeroNfse} anexada manualmente — ${titulosFiltrados.length} título(s).`);

    return {
      nfseEmitidaId: nfseEmitida.id,
      numeroNfse: parsed.numeroNfse!,
      valor: valorTotal,
      linkNfse: publicUrl,
    };
  }

  /** Resolve CPF/CNPJ, nome e endereço do tomador direto do Athos, para pre-preencher a emissao automatica. */
  async buscarTomadorNfse(idclienteAthos: number): Promise<{
    documento: string | null;
    nome: string | null;
    endereco: { logradouro: string; numero: string; bairro: string; cep: string; codigoMunicipio: string; uf: string } | null;
  }> {
    const cliente = await this.athosService.buscarClientePorId(idclienteAthos);
    return {
      documento: cliente?.documento ?? null,
      nome: cliente?.name ?? null,
      endereco: cliente?.endereco ?? null,
    };
  }

  /** Emite a NFS-e automaticamente via API do Sistema Nacional e vincula aos títulos selecionados. */
  async emitirNfseAutomatica(dto: EmitirNfseCobrancaDto): Promise<{
    nfseEmitidaId: number;
    numeroNfse: string;
    valor: number;
    linkNfse: string | null;
  }> {
    const todosTitulos = await this.athosService.buscarTitulosClienteContasReceber(dto.idclienteAthos);
    const titulosFiltrados = todosTitulos.filter((t) => dto.idcontasReceber.includes(t.idcontareceber));

    for (const id of dto.idcontasReceber) {
      if (!titulosFiltrados.find((t) => t.idcontareceber === id)) {
        throw new BadRequestException(`Título ${id} não encontrado para este cliente.`);
      }
    }

    const idvendasUnicas = [...new Set(titulosFiltrados.map((t) => t.idvenda).filter((v): v is number => v != null))];
    for (const idvenda of idvendasUnicas) {
      const existente = await this.prisma.nfseEmitida.findFirst({ where: { idvenda } });
      if (existente) {
        throw new BadRequestException(`NFS-e já anexada para venda ${idvenda} (Nº ${existente.numeroNfse})`);
      }
    }

    const valorTotal = dto.valorServico ?? titulosFiltrados.reduce((s, t) => s + t.valor, 0);

    // Endereco sempre resolvido aqui no backend a partir do Athos (nunca do
    // que o frontend mandar) para nao divergir do cadastro oficial do cliente.
    const clienteAthos = await this.athosService.buscarClientePorId(dto.idclienteAthos);
    const endereco = clienteAthos?.endereco
      ? {
          logradouro: clienteAthos.endereco.logradouro,
          numero: clienteAthos.endereco.numero,
          bairro: clienteAthos.endereco.bairro,
          cep: clienteAthos.endereco.cep,
          codigoMunicipio: clienteAthos.endereco.codigoMunicipio,
        }
      : undefined;

    const { chaveAcesso, nfseXml } = await this.nfseNacionalService.emitir({
      codigoServico: dto.codigoServico,
      descricaoServico: dto.descricaoServico,
      valorServico: valorTotal,
      incluirIbsCbs: dto.incluirIbsCbs,
      tomador: { cpf: dto.cpfTomador, cnpj: dto.cnpjTomador, nome: dto.nomeTomador, endereco },
    });

    const buffer = Buffer.from(nfseXml, "utf-8");
    const parsed = this.nfseService.parseXml(buffer);
    const { publicUrl, objectName } = await this.nfseService.storeXml(
      buffer,
      parsed.numeroNfse ?? chaveAcesso,
      `cobranca/${dto.idclienteAthos}`,
    );

    const nfseEmitida = await this.prisma.nfseEmitida.create({
      data: {
        numeroNfse: parsed.numeroNfse,
        idclienteAthos: dto.idclienteAthos,
        valorServico: valorTotal,
        idvenda: idvendasUnicas[0] ?? null,
        chaveAcesso: parsed.chaveAcesso ?? chaveAcesso,
        // A propria resposta da emissao ja traz o XML nacional completo e
        // assinado (nfseXml) — cachear direto em xmlNacional evita que o
        // primeiro baixarDanfsePdf() dependa de uma consulta a Distribuicao
        // DF-e do ADN (Tier 2), que pode falhar logo apos a emissao por o NSU
        // ainda nao estar indexado, derrubando o PDF para o template legado
        // simplificado (Tier 3) sem aviso nenhum ao usuario.
        xmlNacional: nfseXml,
        linkNfse: publicUrl,
        arquivoPath: objectName,
        arquivoNome: `NFSe-${parsed.numeroNfse ?? chaveAcesso}.xml`,
        dataEmissao: parsed.dataEmissao ?? new Date(),
        titulos: {
          createMany: {
            data: titulosFiltrados.map((t) => ({ idcontareceber: t.idcontareceber, valor: t.valor })),
          },
        },
      },
    });

    this.logger.log(`NFS-e #${parsed.numeroNfse} emitida automaticamente — ${titulosFiltrados.length} título(s).`);

    return {
      nfseEmitidaId: nfseEmitida.id,
      numeroNfse: parsed.numeroNfse!,
      valor: valorTotal,
      linkNfse: publicUrl,
    };
  }

  /**
   * Retorna o PDF de uma NFS-e emitida para cobrança, em 3 níveis de prioridade:
   *
   *  1. `xmlNacional` presente (cache do XML assinado, preenchido pelo backfill
   *     de Distribuição DF-e ou por uma consulta anterior): renderiza o DANFSe
   *     nacional (NT 008/2026, com canhoto) via `DanfseNacionalPdfService`
   *     (`nfse-node`).
   *  2. senão, `chaveAcesso` presente: consulta a NFS-e por chave no SEFIN
   *     (`consultarXmlPorChave`), persiste o XML em `xmlNacional` e renderiza
   *     como no nível 1. Falha na consulta cai no fallback do nível 3.
   *  3. fallback (comportamento legado): baixa `linkNfse`.
   *     - NFS-e da era iiBrasil (Ilhabela, `chaveAcesso` nulo): o link já devolve
   *       um PDF pronto do provedor — repassamos os bytes como estão.
   *     - NFS-e do padrão Nacional sem cache: o link devolve XML e o DANFSe é
   *       renderizado localmente pelo `DanfsePdfService` (Handlebars/Puppeteer).
   *     Faz sniff dos primeiros bytes (`%PDF`) para decidir, sem depender só de
   *     `chaveAcesso`.
   */
  async baixarDanfsePdf(
    nfseEmitidaId: number,
  ): Promise<{ pdfBuffer: Buffer; nomeArquivo: string; xml?: string; xmlNomeArquivo?: string }> {
    const nfseEmitida = await this.prisma.nfseEmitida.findUnique({ where: { id: nfseEmitidaId } });
    if (!nfseEmitida) throw new BadRequestException(`NFS-e ${nfseEmitidaId} não encontrada.`);

    const nomeArquivo = `NFSe-${nfseEmitida.numeroNfse ?? nfseEmitidaId}.pdf`;
    const xmlNomeArquivo = `NFSe-${nfseEmitida.numeroNfse ?? nfseEmitidaId}.xml`;

    // Tier 1: xmlNacional em cache.
    if (nfseEmitida.xmlNacional) {
      const pdfBuffer = await this.danfseNacionalPdfService.gerar(nfseEmitida.xmlNacional);
      return { pdfBuffer, nomeArquivo, xml: nfseEmitida.xmlNacional, xmlNomeArquivo };
    }

    // Tier 2: chaveAcesso conhecida — consulta, persiste em cache e renderiza.
    if (nfseEmitida.chaveAcesso) {
      try {
        const xml = await this.nfseNacionalDistribuicaoService.consultarXmlPorChave(nfseEmitida.chaveAcesso);
        await this.prisma.nfseEmitida.update({ where: { id: nfseEmitidaId }, data: { xmlNacional: xml } });
        const pdfBuffer = await this.danfseNacionalPdfService.gerar(xml);
        return { pdfBuffer, nomeArquivo, xml, xmlNomeArquivo };
      } catch (err) {
        this.logger.warn(
          `consultarNfse falhou p/ NFS-e ${nfseEmitidaId} (chave ${nfseEmitida.chaveAcesso}): ${err instanceof Error ? err.message : String(err)}; caindo no fallback.`,
        );
      }
    }

    // Tier 3: fallback legado (linkNfse).
    if (!nfseEmitida.linkNfse) throw new BadRequestException(`NFS-e ${nfseEmitidaId} não possui documento armazenado.`);

    const resp = await axios.get<ArrayBuffer>(nfseEmitida.linkNfse, {
      responseType: "arraybuffer",
      timeout: 15_000,
    });
    const raw = Buffer.from(resp.data);

    // O provedor iiBrasil já entrega PDF pronto — repassa direto. Sem XML de origem neste caso.
    if (raw.subarray(0, 5).toString("latin1") === "%PDF-") {
      return { pdfBuffer: raw, nomeArquivo };
    }

    // Padrão Nacional (sem cache): o link é XML, renderiza o DANFSe legado localmente.
    const xmlText = raw.toString("utf8");
    const pdfBuffer = await this.danfsePdfService.gerarPdfDoXml(xmlText);
    return { pdfBuffer, nomeArquivo, xml: xmlText, xmlNomeArquivo };
  }

  /**
   * Backfill manual: caminha a Distribuição DF-e do ADN e preenche chaveAcesso
   * + xmlNacional nas NfseEmitida. Idempotente.
   */
  async sincronizarNfseDfe() {
    return this.nfseNacionalDistribuicaoService.sincronizar();
  }

  async processarNotificacaoEFI(token: string): Promise<void> {
    if (!token) {
      this.logger.warn("Webhook EFI recebido sem token — ignorando.");
      return;
    }

    const baseUrl =
      this.config.get<string>("EFI_COBRANCA_BASE_URL") ??
      "https://cobrancas-h.api.efipay.com.br";

    const clientId = this.getRequiredConfig("EFI_CLIENT_ID");
    const clientSecret = this.getRequiredConfig("EFI_CLIENT_SECRET");
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");

    const cobrancaClient = axios.create({ baseURL: baseUrl, timeout: 15_000 });

    let efiToken: string;
    try {
      const authResp = await cobrancaClient.post(
        "/v1/authorize",
        { grant_type: "client_credentials" },
        { headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/json" } },
      );
      efiToken = authResp.data?.access_token as string;
      if (!efiToken) throw new Error("Token não retornado");
    } catch (e: unknown) {
      this.logger.error(`Webhook EFI: falha ao autenticar para consultar notificação: ${String(e)}`);
      return;
    }

    let chargeId: number;
    let status: string;
    try {
      const resp = await cobrancaClient.get(`/v1/notification/${token}`, {
        headers: { Authorization: `Bearer ${efiToken}` },
      });
      chargeId = resp.data?.data?.charge?.charge_id as number;
      status = resp.data?.data?.charge?.status as string;
    } catch (e: unknown) {
      const detail = (e as { response?: { data?: unknown }; message?: string })?.response?.data ??
        (e as { message?: string })?.message;
      this.logger.error(
        `Webhook EFI: falha ao consultar notificação token=${token}: ${JSON.stringify(detail)}`,
      );
      return;
    }

    if (!chargeId) {
      this.logger.warn(`Webhook EFI: charge_id não encontrado na notificação token=${token}`);
      return;
    }

    const boleto = await this.prisma.cobrancaBoleto.findFirst({
      where: { txidEfi: String(chargeId) },
    });

    if (!boleto) {
      this.logger.warn(`Webhook EFI: CobrancaBoleto não encontrado para chargeId=${chargeId}`);
      return;
    }

    if (status === "paid") {
      if (boleto.status === "pago") {
        this.logger.log(`Webhook EFI: boleto ${boleto.id} já marcado como pago — idempotência OK.`);
        return;
      }
      const estavaCancelado = boleto.status === "cancelado";
      await this.prisma.cobrancaBoleto.update({
        where: { id: boleto.id },
        data: { status: "pago" },
      });
      this.logger.log(`Webhook EFI: boleto ${boleto.id} (chargeId=${chargeId}) marcado como pago.`);
      // D-15: o cliente pagou um original que ja foi substituido pelo boleto atualizado. So alerta.
      if (estavaCancelado) await this.alertarPagamentoBoletoSubstituido(boleto.id, "webhook");

      // D-03: busca a cobranca para obter a data real do pagamento (campo do payload EFI).
      // Falha aqui so deixa a data indefinida (a baixa usa hoje em America/Sao_Paulo).
      let payloadCobranca: unknown;
      try {
        const cobrancaResp = await cobrancaClient.get(`/v1/charge/${chargeId}`, {
          headers: { Authorization: `Bearer ${efiToken}` },
        });
        const dadosCobranca = cobrancaResp?.data?.data;
        payloadCobranca = Array.isArray(dadosCobranca) ? dadosCobranca[0] : dadosCobranca;
      } catch (e: unknown) {
        this.logger.warn(
          `Webhook EFI: nao foi possivel consultar a cobranca chargeId=${chargeId} para obter a data do pagamento: ${(e as { message?: string })?.message ?? String(e)}`,
        );
      }
      await this.dispararBaixaAthos(boleto.id, "webhook", payloadCobranca);
    } else {
      this.logger.log(
        `Webhook EFI: notificação recebida com status='${status}' para chargeId=${chargeId} — sem ação.`,
      );
    }
  }

  /**
   * D-15 (Fase 50): boleto original ja cancelado e substituido pelo atualizado foi pago na EFI
   * (o cliente imprimiu antes). Apenas alerta em log (ids e status, sem dados do cliente): nada e
   * cancelado nem alterado. Nunca lanca, para nao derrubar o webhook (a EFI retentaria).
   */
  private async alertarPagamentoBoletoSubstituido(
    boletoId: number,
    origem: "webhook" | "reconciliacao",
  ): Promise<void> {
    try {
      const sucessor = await this.prisma.cobrancaBoleto.findFirst({
        where: { boletoOrigemId: boletoId, status: { not: "cancelado" } },
        select: { id: true, status: true },
      });
      if (!sucessor) return;
      this.logger.warn(
        `ALERTA pagamento em dobro possivel: boleto original ${boletoId} (cancelado e substituido pelo boleto atualizado ${sucessor.id}, status ${sucessor.status}) foi pago na EFI (origem ${origem}). Nada foi cancelado automaticamente; verifique com o cliente.`,
      );
    } catch (e: unknown) {
      this.logger.error(
        `Falha ao montar o alerta de pagamento do boleto cancelado ${boletoId}: ${e instanceof Error ? e.name : "erro"}`,
      );
    }
  }

  async buscarTitulosComBoletoAtivo(idcontasReceber: number[]): Promise<Array<{
    idcontareceber: number;
    cobrancaId: number;
    status: string;
    linkBoleto: string | null;
    nomeArquivo: string | null;
    expireAt: string | null;
    dataPagamento: string | null;
    /** CobrancaBoleto.valor (no boleto atualizado inclui juros e multa). */
    valorBoleto: number | null;
    boletoOrigemId: number | null;
    valorJuros: number | null;
    valorMulta: number | null;
    jurosTitulo: number | null;
    multaTitulo: number | null;
    diasAtrasoTitulo: number | null;
    /** D-15: original pago OU (este pago E sucessor nao cancelado). */
    alertaPagamentoDuplicado: boolean;
    /** O outro boleto do alerta (original ou sucessor). */
    boletoRelacionadoId: number | null;
    ultimoEmail: {
      status: string;
      destinatario: string;
      cc: string[];
      enviadoEm: Date;
      abertoEm: Date | null;
      confirmadoEm: Date | null;
    } | null;
  }>> {
    if (idcontasReceber.length === 0) return [];
    const rows = await this.prisma.cobrancaBoletoTitulo.findMany({
      where: {
        idcontareceber: { in: idcontasReceber },
        cobrancaBoleto: { status: { in: ["pendente", "pago"] } },
      },
      // Mais novo por ultimo: o mapa da tela fica com o boleto atualizado por titulo (Pitfall 6).
      orderBy: { cobrancaBoletoId: "asc" },
      select: {
        idcontareceber: true,
        juros: true,
        multa: true,
        diasAtraso: true,
        cobrancaBoleto: {
          select: {
            id: true,
            status: true,
            linkBoleto: true,
            nomeArquivo: true,
            expireAt: true,
            athosBaixaDataPagamento: true,
            valor: true,
            boletoOrigemId: true,
            valorJuros: true,
            valorMulta: true,
            boletoOrigem: { select: { id: true, status: true } },
            boletosAtualizados: {
              where: { status: { not: "cancelado" } },
              select: { id: true, status: true },
            },
            // Só o envio de e-mail mais recente — é só um indicador de leitura na tela, não histórico completo.
            emailEnvios: {
              orderBy: { enviadoEm: "desc" },
              take: 1,
              select: { status: true, destinatario: true, cc: true, enviadoEm: true, abertoEm: true, confirmadoEm: true },
            },
          },
        },
      },
    });
    // Conversao defensiva: null/undefined -> null; Decimal/string -> number finito (nunca NaN).
    const num = (v: unknown): number | null => {
      if (v === null || v === undefined) return null;
      const n = Number(String(v));
      return Number.isFinite(n) ? n : null;
    };
    return rows.map((r) => {
      const b = r.cobrancaBoleto;
      const ultimo = b.emailEnvios[0];
      const origem = b.boletoOrigem ?? null;
      const sucessor = (b.boletosAtualizados ?? [])[0] ?? null;
      const origemPaga = origem?.status === "pago";
      const sucessorAtivoComEstePago = b.status === "pago" && sucessor !== null;
      return {
        valorBoleto: num(b.valor),
        boletoOrigemId: b.boletoOrigemId ?? null,
        valorJuros: num(b.valorJuros),
        valorMulta: num(b.valorMulta),
        jurosTitulo: num(r.juros),
        multaTitulo: num(r.multa),
        diasAtrasoTitulo: num(r.diasAtraso),
        alertaPagamentoDuplicado: origemPaga || sucessorAtivoComEstePago,
        boletoRelacionadoId: origemPaga ? (origem?.id ?? null) : sucessorAtivoComEstePago ? sucessor.id : null,
        idcontareceber: r.idcontareceber,
        cobrancaId: r.cobrancaBoleto.id,
        status: r.cobrancaBoleto.status,
        linkBoleto: r.cobrancaBoleto.linkBoleto,
        nomeArquivo: r.cobrancaBoleto.nomeArquivo,
        expireAt: r.cobrancaBoleto.expireAt ?? null,
        // So boleto pago tem data de pagamento (AAAA-MM-DD resolvida na baixa do Athos; null em pagos antes da Fase 43).
        dataPagamento:
          r.cobrancaBoleto.status === "pago" ? (r.cobrancaBoleto.athosBaixaDataPagamento ?? null) : null,
        ultimoEmail: ultimo
          ? {
              status: ultimo.status,
              destinatario: ultimo.destinatario,
              cc: ultimo.cc,
              enviadoEm: ultimo.enviadoEm,
              abertoEm: ultimo.abertoEm,
              confirmadoEm: ultimo.confirmadoEm,
            }
          : null,
      };
    });
  }

  async downloadBoletoPdf(cobrancaId: number): Promise<{ pdfBuffer: Buffer; nomeArquivo: string }> {
    const cobranca = await this.prisma.cobrancaBoleto.findUnique({ where: { id: cobrancaId } });
    if (!cobranca) {
      throw new BadRequestException(`Cobrança ${cobrancaId} não encontrada.`);
    }
    if (!cobranca.linkBoleto) {
      throw new BadRequestException(`Cobrança ${cobrancaId} não possui URL do PDF armazenada.`);
    }

    // URL do PDF já salva em linkBoleto (ex: https://download.sejaefi.com.br/...)
    // Busca o PDF diretamente pela URL sem precisar de nova autenticação EFI
    const pdfResp = await axios.get(cobranca.linkBoleto, { responseType: "arraybuffer", timeout: 30_000 });

    const nomeArquivo = cobranca.nomeArquivo
      ?? (cobranca.txidEfi
        ? `${cobranca.idclienteAthos} - boleto-${cobranca.txidEfi}.pdf`
        : `${cobranca.idclienteAthos} - boleto-${cobrancaId}.pdf`);
    return { pdfBuffer: Buffer.from(pdfResp.data as ArrayBuffer), nomeArquivo };
  }

  /** Cancela boleto na EFI e marca como cancelado no banco */
  async cancelarBoleto(cobrancaId: number): Promise<{ ok: boolean; mensagem: string }> {
    const cobranca = await this.prisma.cobrancaBoleto.findUnique({
      where: { id: cobrancaId },
      include: { titulos: true },
    });
    if (!cobranca) throw new BadRequestException(`Cobrança ${cobrancaId} não encontrada.`);
    this.garantirNaoBaixadoNoAthos(cobranca, "cancelar");
    if (cobranca.status === "cancelado") return { ok: true, mensagem: "Boleto já estava cancelado." };

    // Cancelar na EFI via PUT /v1/charge/:chargeId/cancel
    // Doc: https://dev.efipay.com.br/docs/api-cobrancas/boleto
    // Statuses canceláveis: new, waiting, unpaid, link
    if (cobranca.txidEfi) {
      try {
        const baseUrl = this.config.get<string>("EFI_COBRANCA_BASE_URL") ?? "https://cobrancas-h.api.efipay.com.br";
        const basic = Buffer.from(`${this.getRequiredConfig("EFI_CLIENT_ID")}:${this.getRequiredConfig("EFI_CLIENT_SECRET")}`).toString("base64");
        const cli = axios.create({ baseURL: baseUrl, timeout: 15_000 });
        const authResp = await cli.post("/v1/authorize", { grant_type: "client_credentials" }, {
          headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/json" },
        });
        const token: string = authResp.data?.access_token;
        if (token) {
          const cancelResp = await cli.put(
            `/v1/charge/${cobranca.txidEfi}/cancel`,
            {},
            { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } },
          );
          if (cancelResp.data?.code === 200) {
            this.logger.log(`EFI: boleto chargeId=${cobranca.txidEfi} cancelado com sucesso (code 200).`);
          } else {
            this.logger.warn(`EFI: resposta inesperada ao cancelar chargeId=${cobranca.txidEfi}: ${JSON.stringify(cancelResp.data)}`);
          }
        }
      } catch (e: unknown) {
        const detail = (e as { response?: { data?: unknown } })?.response?.data;
        this.logger.warn(`Falha ao cancelar boleto na EFI (prosseguindo com remoção do banco): ${JSON.stringify(detail ?? String(e))}`);
        // Não bloqueia: mesmo se EFI falhar, remove do banco para liberar os títulos
      }
    }

    // Cancela e remove do banco — libera títulos para novo boleto
    await this.prisma.cobrancaBoletoTitulo.deleteMany({ where: { cobrancaBoletoId: cobrancaId } });
    await this.prisma.cobrancaBoleto.delete({ where: { id: cobrancaId } });
    return { ok: true, mensagem: "Boleto cancelado e removido. Títulos disponíveis para novo boleto." };
  }

  /** Verifica status do boleto na EFI e atualiza o banco */
  async verificarPagamentoBoleto(cobrancaId: number): Promise<{ status: string; atualizado: boolean }> {
    const cobranca = await this.prisma.cobrancaBoleto.findUnique({ where: { id: cobrancaId } });
    if (!cobranca) throw new BadRequestException(`Cobrança ${cobrancaId} não encontrada.`);
    if (!cobranca.txidEfi) return { status: cobranca.status, atualizado: false };

    try {
      const baseUrl = this.config.get<string>("EFI_COBRANCA_BASE_URL") ?? "https://cobrancas-h.api.efipay.com.br";
      const basic = Buffer.from(`${this.getRequiredConfig("EFI_CLIENT_ID")}:${this.getRequiredConfig("EFI_CLIENT_SECRET")}`).toString("base64");
      const cli = axios.create({ baseURL: baseUrl, timeout: 15_000 });
      const authResp = await cli.post("/v1/authorize", { grant_type: "client_credentials" }, {
        headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/json" },
      });
      const token: string = authResp.data?.access_token;
      if (!token) throw new Error("Token não retornado pela EFI");

      const resp = await cli.get(`/v1/charge/${cobranca.txidEfi}`, { headers: { Authorization: `Bearer ${token}` } });
      const efiStatus: string = resp.data?.data?.status ?? resp.data?.data?.[0]?.status ?? "desconhecido";
      const novoStatus = efiStatus === "paid" ? "pago" : efiStatus === "canceled" ? "cancelado" : cobranca.status;

      if (novoStatus !== cobranca.status) {
        await this.prisma.cobrancaBoleto.update({ where: { id: cobrancaId }, data: { status: novoStatus } });
        if (novoStatus === "pago" && cobranca.status === "cancelado") {
          await this.alertarPagamentoBoletoSubstituido(cobrancaId, "reconciliacao");
        }
        if (novoStatus === "pago") {
          const dadosCobranca = resp.data?.data;
          await this.dispararBaixaAthos(
            cobrancaId,
            "reconciliacao",
            Array.isArray(dadosCobranca) ? dadosCobranca[0] : dadosCobranca,
          );
        }
        return { status: novoStatus, atualizado: true };
      }
      return { status: novoStatus, atualizado: false };
    } catch (err) {
      this.logger.error(`Erro ao verificar pagamento do boleto ${cobrancaId} na EFI: ${err instanceof Error ? err.message : String(err)}`);
      throw new InternalServerErrorException(`Erro ao verificar pagamento na EFI: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /**
   * Detalhe do boleto para a tela (Fase 47, D-06): linha digitavel e PIX copia e cola lidos na EFI
   * (GET /v1/charge, somente leitura) e titulos com valor. NAO grava nada: nao atualiza status, nao
   * dispara baixa no Athos (D-03) e nunca loga a linha digitavel nem o PIX. Falha da EFI vira
   * consultaEfi "falha" com aviso, nunca erro HTTP.
   */
  async buscarDetalheBoleto(cobrancaId: number): Promise<DetalheBoleto> {
    const cobranca = await this.prisma.cobrancaBoleto.findUnique({
      where: { id: cobrancaId },
      include: { titulos: { select: { idcontareceber: true, valor: true } } },
    });
    if (!cobranca) throw new NotFoundException(`Cobrança ${cobrancaId} não encontrada.`);

    const base = {
      id: cobranca.id,
      status: cobranca.status,
      titulos: cobranca.titulos.map((t) => ({ idcontareceber: t.idcontareceber, valor: Number(t.valor) })),
    };
    const semDados = { linhaDigitavel: null, pixCopiaECola: null };

    if (!cobranca.txidEfi) {
      return {
        ...base,
        ...semDados,
        consultaEfi: "sem_charge",
        avisoEfi: "Boleto sem identificador da EFI; linha digitável indisponível.",
      };
    }

    const emCache = this.cacheDetalheEfi.get(cobrancaId);
    if (emCache && emCache.txidEfi === cobranca.txidEfi && emCache.expira > Date.now()) {
      return { ...base, ...emCache.dados, consultaEfi: "ok", avisoEfi: null };
    }

    try {
      const baseUrl = this.config.get<string>("EFI_COBRANCA_BASE_URL") ?? "https://cobrancas-h.api.efipay.com.br";
      const basic = Buffer.from(`${this.getRequiredConfig("EFI_CLIENT_ID")}:${this.getRequiredConfig("EFI_CLIENT_SECRET")}`).toString("base64");
      const cli = axios.create({ baseURL: baseUrl, timeout: 15_000 });
      const authResp = await cli.post("/v1/authorize", { grant_type: "client_credentials" }, {
        headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/json" },
      });
      const token: string = authResp.data?.access_token;
      if (!token) throw new Error("Token não retornado pela EFI");

      const resp = await cli.get(`/v1/charge/${cobranca.txidEfi}`, { headers: { Authorization: `Bearer ${token}` } });
      const dados = extrairDadosPagamentoEfi(resp.data);

      if (!dados.linhaDigitavel) {
        // So os NOMES das chaves vao para o log: ajuda a achar o caminho real sem expor valores.
        this.logger.warn(
          `Detalhe do boleto ${cobrancaId}: EFI sem linha digitável; chaves de banking_billet: [${chavesBoletoEfi(resp.data).join(", ")}]`,
        );
        return {
          ...base,
          ...dados,
          consultaEfi: "ok",
          avisoEfi: "A EFI não devolveu a linha digitável deste boleto.",
        };
      }

      const agora = Date.now();
      for (const [id, entrada] of this.cacheDetalheEfi) {
        if (entrada.expira <= agora) this.cacheDetalheEfi.delete(id);
      }
      this.cacheDetalheEfi.set(cobrancaId, { expira: agora + TTL_DETALHE_EFI_MS, txidEfi: cobranca.txidEfi, dados });
      return { ...base, ...dados, consultaEfi: "ok", avisoEfi: null };
    } catch (err) {
      this.logger.warn(
        `Detalhe do boleto ${cobrancaId}: consulta à EFI falhou: ${err instanceof Error ? err.message : String(err)}`,
      );
      return {
        ...base,
        ...semDados,
        consultaEfi: "falha",
        avisoEfi: "Não foi possível consultar a EFI agora. Tente novamente.",
      };
    }
  }

  /** Remove boleto do banco (cleanup) — libera títulos para novo boleto */
  async removerBoletoBanco(cobrancaId: number): Promise<{ ok: boolean }> {
    const cobranca = await this.prisma.cobrancaBoleto.findUnique({ where: { id: cobrancaId } });
    if (!cobranca) throw new BadRequestException(`Cobrança ${cobrancaId} não encontrada.`);
    this.garantirNaoBaixadoNoAthos(cobranca, "remover");
    await this.prisma.cobrancaBoletoTitulo.deleteMany({ where: { cobrancaBoletoId: cobrancaId } });
    await this.prisma.cobrancaBoleto.delete({ where: { id: cobrancaId } });
    this.logger.log(`CobrancaBoleto ${cobrancaId} removido do banco (cleanup).`);
    return { ok: true };
  }

  /** Busca boletos de um cliente com seus títulos vinculados */
  async buscarBoletosCliente(idclienteAthos: number): Promise<Array<{
    id: number; status: string; valor: number; expireAt: string | null;
    linkBoleto: string | null; nomeArquivo: string | null; txidEfi: string | null;
    criadoEm: Date; titulos: Array<{ idcontareceber: number; valor: number }>;
  }>> {
    const boletos = await this.prisma.cobrancaBoleto.findMany({
      where: { idclienteAthos },
      orderBy: { criadoEm: "desc" },
      include: { titulos: { select: { idcontareceber: true, valor: true } } },
    });
    return boletos.map((b) => ({
      id: b.id, status: b.status, valor: Number(b.valor),
      expireAt: b.expireAt, linkBoleto: b.linkBoleto, nomeArquivo: b.nomeArquivo,
      txidEfi: b.txidEfi, criadoEm: b.criadoEm,
      titulos: b.titulos.map((t) => ({ idcontareceber: t.idcontareceber, valor: Number(t.valor) })),
    }));
  }

  /**
   * Lista consolidada de boletos nao cancelados de TODOS os clientes (painel do dashboard, D-06/D-08).
   *
   * Fase 45: "hoje" e a data de America/Sao_Paulo e a situacao de vencimento usa o mesmo util
   * (calcularDiasParaVencer/classificarVencimento) do job de aviso, para painel e job concordarem.
   * O ultimo aviso vem por include aninhado (sem segunda consulta).
   */
  async buscarBoletosDashboard(): Promise<Array<{
    id: number;
    idclienteAthos: number;
    nomeCliente: string;
    status: string;
    valor: number;
    expireAt: string | null;
    diasParaVencer: number | null;
    situacaoVencimento: SituacaoVencimento | null;
    ultimoAviso: { tipo: string; status: string; enviadoEm: Date | null; criadoEm: Date } | null;
    linkBoleto: string | null;
    criadoEm: Date;
    titulos: number[];
    nfseStatus: NfseStatusBoleto;
    athosBaixaStatus: string | null;
    athosBaixaErroCodigo: string | null;
    athosBaixaErroMensagem: string | null;
    dataPagamento: string | null;
  }>> {
    const boletos = await this.prisma.cobrancaBoleto.findMany({
      where: { status: { not: "cancelado" } },
      orderBy: { criadoEm: "desc" },
      include: {
        titulos: { select: { idcontareceber: true } },
        avisos: {
          orderBy: { criadoEm: "desc" },
          take: 1,
          select: { tipo: true, status: true, enviadoEm: true, criadoEm: true },
        },
      },
    });

    const idsClientes = [...new Set(boletos.map((b) => b.idclienteAthos))];
    const nomes = await this.athosService.buscarNomesClientes(idsClientes);
    const mapaNomes = new Map(nomes.map((n) => [n.idcliente, n.nome_cliente]));

    const todosIdcontareceber = boletos.flatMap((b) => b.titulos.map((t) => t.idcontareceber));
    const nfseEmitidas =
      todosIdcontareceber.length > 0 ? await this.buscarNfseEmitidaParaTitulos(todosIdcontareceber) : [];
    const idsComNfse = new Set(nfseEmitidas.map((n) => n.idcontareceber));

    const hoje = hojeSaoPaulo();

    const linhas = boletos.map((b) => {
      const idsTitulos = b.titulos.map((t) => t.idcontareceber);
      const totalComNfse = idsTitulos.filter((id) => idsComNfse.has(id)).length;
      let nfseStatus: NfseStatusBoleto = "pendente";
      if (idsTitulos.length > 0 && totalComNfse === idsTitulos.length) {
        nfseStatus = "completa";
      } else if (totalComNfse > 0) {
        nfseStatus = "parcial";
      }

      const diasParaVencer = calcularDiasParaVencer(b.expireAt, hoje);
      // Encadeamento opcional: mocks antigos nao trazem a relacao avisos.
      const ultimo = b.avisos?.[0];

      return {
        id: b.id,
        idclienteAthos: b.idclienteAthos,
        nomeCliente: mapaNomes.get(b.idclienteAthos) ?? `Cliente #${b.idclienteAthos}`,
        status: b.status,
        valor: Number(b.valor),
        expireAt: b.expireAt,
        diasParaVencer,
        situacaoVencimento: classificarVencimento(diasParaVencer, b.status),
        ultimoAviso: ultimo
          ? {
              tipo: ultimo.tipo,
              status: ultimo.status,
              enviadoEm: ultimo.enviadoEm ?? null,
              criadoEm: ultimo.criadoEm,
            }
          : null,
        linkBoleto: b.linkBoleto,
        criadoEm: b.criadoEm,
        titulos: idsTitulos,
        nfseStatus,
        athosBaixaStatus: b.athosBaixaStatus ?? null,
        athosBaixaErroCodigo: b.athosBaixaErroCodigo ?? null,
        athosBaixaErroMensagem: b.athosBaixaErroMensagem ?? null,
        dataPagamento: b.status === "pago" ? (b.athosBaixaDataPagamento ?? null) : null,
      };
    });

    return linhas.sort((a, b) => {
      if (a.expireAt === null && b.expireAt === null) return 0;
      if (a.expireAt === null) return 1;
      if (b.expireAt === null) return -1;
      return a.expireAt < b.expireAt ? -1 : a.expireAt > b.expireAt ? 1 : 0;
    });
  }

  /** Retorna quais idcontareceber já possuem NFS-e emitida no nosso banco */
  async buscarNfseEmitidaParaTitulos(idcontasReceber: number[]): Promise<Array<{
    idcontareceber: number;
    nfseEmitidaId: number;
    numeroNfse: string | null;
    linkNfse: string | null;
  }>> {
    if (idcontasReceber.length === 0) return [];
    const rows = await this.prisma.nfseEmitidaTitulo.findMany({
      where: { idcontareceber: { in: idcontasReceber } },
      select: {
        idcontareceber: true,
        nfseEmitidaId: true,
        nfseEmitida: { select: { numeroNfse: true, linkNfse: true } },
      },
    });
    return rows.map((r) => ({
      idcontareceber: r.idcontareceber,
      nfseEmitidaId: r.nfseEmitidaId,
      numeroNfse: r.nfseEmitida.numeroNfse ?? null,
      linkNfse: r.nfseEmitida.linkNfse ?? null,
    }));
  }

  /** Busca todas as NFS-e emitidas de um cliente com seus títulos vinculados */
  async buscarNfseEmitidaCliente(idclienteAthos: number): Promise<Array<{
    id: number; numeroNfse: string | null; numeroRps: number | null;
    valorServico: number; linkNfse: string | null; dataEmissao: Date;
    titulos: number[];
  }>> {
    const nfses = await this.prisma.nfseEmitida.findMany({
      where: { idclienteAthos },
      orderBy: { dataEmissao: "desc" },
      include: { titulos: { select: { idcontareceber: true } } },
    });
    return nfses.map((n) => ({
      id: n.id,
      numeroNfse: n.numeroNfse ?? null,
      numeroRps: n.numeroRps,
      valorServico: Number(n.valorServico),
      linkNfse: n.linkNfse ?? null,
      dataEmissao: n.dataEmissao,
      titulos: n.titulos.map((t) => t.idcontareceber),
    }));
  }

  /**
   * Remove o anexo local da NFS-e (todos os registros com o mesmo numeroNfse —
   * segurança para notas duplicadas). Não cancela a nota na prefeitura: a
   * emissão agora é manual, então o cancelamento também deve ser feito lá.
   */
  async cancelarNfseEmitida(nfseEmitidaId: number): Promise<{ ok: boolean; mensagem: string }> {
    const nfse = await this.prisma.nfseEmitida.findUnique({ where: { id: nfseEmitidaId } });
    if (!nfse) throw new BadRequestException(`NFS-e emitida ${nfseEmitidaId} não encontrada.`);

    const numeroNfse = nfse.numeroNfse;
    const registros = numeroNfse
      ? await this.prisma.nfseEmitida.findMany({ where: { numeroNfse }, select: { id: true } })
      : [{ id: nfseEmitidaId }];

    await this.prisma.$transaction(async (tx) => {
      for (const r of registros) {
        await tx.nfseEmitidaTitulo.deleteMany({ where: { nfseEmitidaId: r.id } });
        await tx.nfseEmitida.delete({ where: { id: r.id } });
      }
    });

    this.logger.log(`NFS-e #${numeroNfse ?? "?"} removida: ${registros.length} registro(s).`);

    return {
      ok: true,
      mensagem: `NFS-e #${numeroNfse ?? nfseEmitidaId}: ${registros.length} registro(s) removido(s) do banco. Isso não cancela a nota na prefeitura.`,
    };
  }

  /** Calcula os itens que serão enviados à EFI sem criar o boleto — usado para preview no frontend. */
  async previewBoleto(idclienteAthos: number, idcontasReceber: number[]): Promise<{
    nomeCliente: string;
    total: number;
    itens: Array<{ nome: string; valor: number; quantidade: number }>;
  }> {
    const todosTitulos = await this.athosService.buscarTitulosClienteContasReceber(idclienteAthos);
    const titulosFiltrados = todosTitulos.filter(t => idcontasReceber.includes(t.idcontareceber));

    const total = Number(titulosFiltrados.reduce((acc, t) => acc + Number(t.valor), 0).toFixed(2));
    const itemMap = await this.montarItensEfiPorVendaItem(titulosFiltrados, total);

    const dadosCliente = await this.athosService.buscarDadosClienteContasReceber(idclienteAthos);
    const nomeCliente = dadosCliente?.nome_cliente ?? `Cliente ${idclienteAthos}`;

    return {
      nomeCliente,
      total,
      itens: [...itemMap.values()].map(item => ({
        nome: item.name,
        valor: item.valueCentavos / 100,
        quantidade: item.amount,
      })),
    };
  }

  /**
   * Monta os itens EFI com UM item por Nota Fiscal (cada NFS-e e cada NF-e).
   * Para cada título:
   *  - Split serviço/produto via venda_item.tipoFisico (mesma lógica do NFS-e).
   *  - Parte de serviço alocada à(s) NFS-e do título (uma por número).
   *  - Parte de produto alocada à(s) NF-e do título (distribuição igual entre NF-es do mesmo venda).
   * Resultado: Map<numeroNF, item>, agregando o mesmo número que apareça em vários títulos.
   * Garante Σ valueCentavos == round(totalValor * 100) aplicando delta de arredondamento no último item.
   */
  async montarItensEfiPorVendaItem(
    titulos: Array<{ idcontareceber: number; idvenda: number | null; valor: number }>,
    totalValor: number,
  ): Promise<Map<string, { name: string; valueCentavos: number; amount: number }>> {
    const idsContas = titulos.map((t) => t.idcontareceber);

    // Busca NFS-e do nosso banco — inclui valorServico (fonte autoritativa do valor de serviço)
    const nfseRows = await this.prisma.nfseEmitidaTitulo.findMany({
      where: { idcontareceber: { in: idsContas }, nfseEmitida: { numeroNfse: { not: null } } },
      select: {
        idcontareceber: true,
        nfseEmitida: { select: { numeroNfse: true, valorServico: true } },
      },
    });
    this.logger.log(
      `[SPLIT-BOLETO-RAW-NFSE-DB] ${JSON.stringify(
        nfseRows.map(r => ({ idcr: r.idcontareceber, nfse: r.nfseEmitida.numeroNfse, valorServico: Number(r.nfseEmitida.valorServico ?? 0) }))
      )}`,
    );

    const nfseInfoPorTitulo = new Map<number, Array<{ numero: string; valorServico: number }>>();
    for (const row of nfseRows) {
      const num = row.nfseEmitida.numeroNfse;
      if (!num) continue;
      const arr = nfseInfoPorTitulo.get(row.idcontareceber) ?? [];
      if (!arr.find((x) => x.numero === num)) {
        arr.push({ numero: num, valorServico: Number(row.nfseEmitida.valorServico ?? 0) });
      }
      nfseInfoPorTitulo.set(row.idcontareceber, arr);
    }

    // Busca números de NF-e (do Athos) por idcontareceber
    const nfesRows = await this.athosService.buscarTodasNfesParaTitulos(idsContas);
    this.logger.log(`[SPLIT-BOLETO-RAW-NFE-ATHOS] ${JSON.stringify(nfesRows)}`);

    const nfeNumsPorTitulo = new Map<number, string[]>();
    for (const r of nfesRows) {
      if (!r.numero) continue;
      const arr = nfeNumsPorTitulo.get(r.idcontareceber) ?? [];
      if (!arr.includes(r.numero)) arr.push(r.numero);
      nfeNumsPorTitulo.set(r.idcontareceber, arr);
    }

    // LOG: resumo por título — id, idvenda, valor, nfse[], nfe[]
    {
      const debugTitulos = titulos.map(t => ({
        id: t.idcontareceber,
        idvenda: t.idvenda,
        valor: t.valor,
        nfse: (nfseInfoPorTitulo.get(t.idcontareceber) ?? []).map(n => n.numero),
        nfe: nfeNumsPorTitulo.get(t.idcontareceber) ?? [],
      }));
      this.logger.log(`[SPLIT-BOLETO-TITULOS-RECEBIDOS] ${JSON.stringify(debugTitulos)}`);
    }

    // Agrupa títulos por idvenda + busca venda_item (com tipoFisico) e valortotal
    const vendasUnicas = [...new Set(titulos.map((t) => t.idvenda).filter((v): v is number => v != null))];
    const dadosPorVenda = new Map<number, {
      itens: Array<{ nome: string; quantidade: number; valor: number; tipoFisico: boolean; sequencia: number }>;
      valorTotal: number;
    }>();
    await Promise.all(
      vendasUnicas.map(async (idv) => {
        const itens = await this.athosService.buscarItensVenda(idv);
        // Calcula valorTotal direto da soma dos itens — evita dependência
        // de coluna "valortotal" que não existe em todas as versões do Athos.
        const valorTotal = itens.reduce((s, i) => s + i.valor, 0);
        dadosPorVenda.set(idv, { itens, valorTotal });
      }),
    );

    // Novo: 1 item por nota fiscal, mas só valor de produto (NF-e) ou serviço (NFS-e) conforme o tipo
    const notaToCentavos = new Map<string, number>();
    const notaToLabel = new Map<string, string>();
    let totalCentavos = 0;
    for (const titulo of titulos) {
      const valorTituloCent = Math.round(Number(titulo.valor) * 100);
      totalCentavos += valorTituloCent;
      const dados = titulo.idvenda != null ? dadosPorVenda.get(titulo.idvenda) : undefined;
      const itensVenda = dados?.itens ?? [];
      const valorTotalVenda = dados?.valorTotal ?? 0;
      const nfseInfos = nfseInfoPorTitulo.get(titulo.idcontareceber) ?? [];
      const nfeNums = nfeNumsPorTitulo.get(titulo.idcontareceber) ?? [];

      // Split produto/serviço igual ao anterior
      const somaValorServicoNfse = nfseInfos.reduce((s, n) => s + n.valorServico, 0);
      let servCent = 0;
      let prodCent = 0;
      if (itensVenda.length > 0 && valorTotalVenda > 0) {
        const fator = Number(titulo.valor) / valorTotalVenda;
        const totalSrv = itensVenda.filter((i) => !i.tipoFisico).reduce((s, i) => s + i.valor, 0);
        const totalPrd = itensVenda.filter((i) => i.tipoFisico).reduce((s, i) => s + i.valor, 0);
        servCent = Math.round(totalSrv * fator * 100);
        prodCent = Math.round(totalPrd * fator * 100);
        const delta = valorTituloCent - (servCent + prodCent);
        if (delta !== 0) {
          if (prodCent > 0) prodCent += delta;
          else servCent += delta;
        }
      } else if (nfseInfos.length > 0 && somaValorServicoNfse > 0) {
        servCent = Math.min(Math.round(somaValorServicoNfse * 100), valorTituloCent);
        prodCent = valorTituloCent - servCent;
      } else {
        if (nfseInfos.length > 0 && nfeNums.length === 0) servCent = valorTituloCent;
        else if (nfseInfos.length === 0 && nfeNums.length > 0) prodCent = valorTituloCent;
        else prodCent = valorTituloCent;
      }

      // LOG: detalhes do split por título
      this.logger.log(
        `[SPLIT-BOLETO-TITULO] idcontareceber=${titulo.idcontareceber} valor=${valorTituloCent}` +
        ` NF-es=[${nfeNums.join(",")}] NFS-es=[${nfseInfos.map(n => n.numero).join(",")}]` +
        ` prodCent=${prodCent} servCent=${servCent}`,
      );

      // Serviço vai para cada NFS-e do título
      if (servCent > 0 && nfseInfos.length > 0) {
        let restante = servCent;
        const usaProporcional = somaValorServicoNfse > 0;
        nfseInfos.forEach((nfse, idx) => {
          const frac = usaProporcional
            ? nfse.valorServico / somaValorServicoNfse
            : 1 / nfseInfos.length;
          const parte = idx === nfseInfos.length - 1
            ? restante
            : Math.round(servCent * frac);
          restante -= parte;
          const key = `NFS-e-${nfse.numero}`;
          notaToCentavos.set(key, (notaToCentavos.get(key) ?? 0) + parte);
          notaToLabel.set(key, `NFS-e #${nfse.numero}`);
        });
      }

      // Produto vai para cada NF-e do título (sempre distribui entre todas as NF-es associadas)
      if (prodCent > 0) {
        if (nfeNums.length > 0) {
          let restante = prodCent;
          nfeNums.forEach((num, idx) => {
            const parte = idx === nfeNums.length - 1
              ? restante
              : Math.round(prodCent / nfeNums.length);
            restante -= parte;
            const key = `NF-e-${num}`;
            notaToCentavos.set(key, (notaToCentavos.get(key) ?? 0) + parte);
            notaToLabel.set(key, `NF-e #${num}`);
          });
        } else {
          // Se não tem NF-e, mas tem produto, agrupa em "Produtos"
          const key = `PRODUTOS-TIT-${titulo.idcontareceber}`;
          notaToCentavos.set(key, (notaToCentavos.get(key) ?? 0) + prodCent);
          notaToLabel.set(key, "Produtos");
        }
      }

      // Se não tem nota nenhuma, agrupa em "Outros"
      if (nfseInfos.length === 0 && nfeNums.length === 0 && prodCent === 0 && servCent === 0) {
        const key = `OUTROS-TIT-${titulo.idcontareceber}`;
        notaToCentavos.set(key, (notaToCentavos.get(key) ?? 0) + valorTituloCent);
        notaToLabel.set(key, "Outros");
      }
    }

    // Monta o itemMap final
    const itemMap = new Map<string, { name: string; valueCentavos: number; amount: number }>();
    for (const [key, cent] of notaToCentavos.entries()) {
      if (cent <= 0) continue;
      itemMap.set(key, { name: notaToLabel.get(key)!, valueCentavos: cent, amount: 1 });
    }

    // Ajuste final: garante Σ items.value === round(totalValor * 100)
    const target = Math.round(totalValor * 100);
    const soma = [...itemMap.values()].reduce((s, i) => s + i.valueCentavos, 0);
    const diff = target - soma;
    if (diff !== 0) {
      if (itemMap.size > 0) {
        const ultimaKey = [...itemMap.keys()].pop()!;
        const it = itemMap.get(ultimaKey)!;
        itemMap.set(ultimaKey, { ...it, valueCentavos: it.valueCentavos + diff });
      } else if (target > 0) {
        itemMap.set("cobranca", { name: "Cobrança", valueCentavos: target, amount: 1 });
      }
    }

    // LOG DETALHADO DO RESULTADO FINAL
    this.logger.log(`[SPLIT-BOLETO-FINAL] Itens do boleto: ${JSON.stringify([...itemMap.values()])}`);

    return itemMap;
  }

  /**
   * Fase 50: prepara a emissao de uma cobranca na EFI (autenticacao, customer PF/PJ e notification_url),
   * com a mesma regra de criarBoleto. Nao altera criarBoleto.
   */
  async prepararEmissaoEfi(idclienteAthos: number): Promise<ContextoEmissaoEfi> {
    const dadosCliente = await this.athosService.buscarDadosClienteContasReceber(idclienteAthos);
    const nomeCliente = dadosCliente?.nome_cliente ?? `Cliente ${idclienteAthos}`;

    let cpfOuCnpj: Record<string, unknown> = {};
    try {
      const clienteCompleto = await this.athosService.buscarClientePorId(idclienteAthos);
      const doc = clienteCompleto?.documento;
      if (doc) {
        const digitsOnly = doc.replace(/\D/g, "");
        if (digitsOnly.length === 11) {
          cpfOuCnpj = { cpf: digitsOnly };
        } else if (digitsOnly.length === 14) {
          cpfOuCnpj = { juridical_person: { corporate_name: nomeCliente.slice(0, 80), cnpj: digitsOnly } };
        }
      }
    } catch (err: unknown) {
      this.logger.warn(`Não foi possível buscar documento do cliente ${idclienteAthos}: ${String(err)}`);
    }
    const customer: Record<string, unknown> =
      "juridical_person" in cpfOuCnpj ? cpfOuCnpj : { name: nomeCliente.slice(0, 80), ...cpfOuCnpj };

    const baseUrl =
      this.config.get<string>("EFI_COBRANCA_BASE_URL") ?? "https://cobrancas-h.api.efipay.com.br";
    const clientId = this.getRequiredConfig("EFI_CLIENT_ID");
    const clientSecret = this.getRequiredConfig("EFI_CLIENT_SECRET");
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const cli = axios.create({ baseURL: baseUrl, timeout: 15_000 });

    let token: string;
    try {
      const authResp = await cli.post(
        "/v1/authorize",
        { grant_type: "client_credentials" },
        { headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/json" } },
      );
      token = authResp.data?.access_token;
      if (!token) throw new Error("Token não retornado pela EFI");
    } catch (e: unknown) {
      const detail =
        (e as { response?: { data?: unknown }; message?: string })?.response?.data ??
        (e as { message?: string })?.message;
      this.logger.error(`Falha ao autenticar na API Cobranças EFI: ${JSON.stringify(detail)}`);
      throw new InternalServerErrorException("Não foi possível autenticar na API Cobranças EFI.");
    }

    // Mesma regra de URL publica de criarBoleto (APP_BASE_URL e o que o container recebe em producao).
    const webhookBase =
      this.config.get<string>("APP_BASE_URL") ??
      process.env["WEBHOOK_BASE_URL"] ??
      process.env["APP_URL"] ??
      "";
    const isPublicUrl = webhookBase.length > 0 && !/localhost|127\.0\.0\.1/.test(webhookBase);
    const notificationUrl = isPublicUrl
      ? `${webhookBase.replace(/\/$/, "")}/api/cobranca/boleto/notificacao`
      : undefined;

    return { cli, token, customer, nomeCliente, notificationUrl };
  }

  private getRequiredConfig(key: string): string {
    const value = this.config.get<string>(key)?.trim();
    if (!value) {
      throw new InternalServerErrorException(`Variável de ambiente ${key} não configurada.`);
    }
    return value;
  }
}
