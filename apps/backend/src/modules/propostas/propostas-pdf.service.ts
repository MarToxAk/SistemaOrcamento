import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PdfTemplateFamilia } from "@prisma/client";

import { CalcOrcamentoError } from "../integrations/athos/athos-orcamento-calc.util";
import { PrismaService } from "../database/prisma.service";
import { PdfTemplatesRepository } from "../pdf-templates/pdf-templates.repository";
import { QuotesPdfStorageService } from "../quotes/quotes-pdf-storage.service";
import { PropostaError } from "./propostas.errors";
import {
  EstadoAssinaturaServidor,
  assinarPdf,
  descreverEstadoAssinatura,
  resolverConfigAssinatura,
} from "./propostas-assinatura.util";
import { CalcPropostaError } from "./propostas-calc.util";
import { formatarNumeroProposta } from "./propostas-numero.util";
import {
  ContextoPropostaPdf,
  EntradaContextoProposta,
  PROPOSTA_MOCK,
  PdfSnapshotProposta,
  PropostaParaPdf,
  montarContextoProposta,
} from "./propostas-pdf.util";

const NOME_ARQUIVO_TEMPLATE = "proposta-institucional.hbs";
const RODAPE_PREVIA = "PRÉVIA - sem valor oficial";

/** Prefixo FIXO dos PDFs de proposta no bucket (nao usa MINIO_PATH_PREFIX, que e dos orcamentos). */
const PREFIXO_OBJETO = "propostas";

function pdfIndisponivel(mensagem: string): PropostaError {
  return new PropostaError("PDF_INDISPONIVEL", mensagem, 503);
}

function textoNaoVazio(v: unknown): v is string {
  return typeof v === "string" && v.trim() !== "";
}

/** Data de hoje (YYYY-MM-DD) no horario de Brasilia (UTC-3), para a emissao da previa. */
function hojeBrasilia(): string {
  return new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * Valida a FORMA de um snapshot recebido (ele vem de uma coluna Json e pode estar corrompido).
 * Devolve o snapshot tipado ou lanca PDF_INDISPONIVEL.
 */
function validarSnapshot(entrada: unknown): PdfSnapshotProposta {
  const invalido = (): never => {
    throw pdfIndisponivel(
      "O snapshot de emissao do PDF da proposta esta incompleto ou invalido; nao e possivel gerar o PDF.",
    );
  };
  const reg = (v: unknown): Record<string, unknown> => {
    if (v === null || typeof v !== "object" || Array.isArray(v)) invalido();
    return v as Record<string, unknown>;
  };

  const s = reg(entrada);
  if (s.versao !== 1) invalido();

  const banco = reg(s.banco);
  for (const campo of ["bancoNome", "agencia", "conta", "titular", "documentoTitular"]) {
    if (!textoNaoVazio(banco[campo])) invalido();
  }

  const empresa = reg(s.empresa);
  if (!textoNaoVazio(empresa.nome) || !textoNaoVazio(empresa.cnpj) || typeof empresa.endereco !== "string") invalido();
  for (const campo of ["telefones", "email", "logoUrl"]) {
    if (empresa[campo] !== undefined && typeof empresa[campo] !== "string") invalido();
  }

  const template = reg(s.template);
  if ((template.origem !== "BANCO" && template.origem !== "EMPACOTADO") || !textoNaoVazio(template.source)) invalido();

  return entrada as PdfSnapshotProposta;
}

/** Erros de calculo do util viram erro legivel (422), nunca 500. */
function converterErroCalculo(err: unknown): never {
  if (err instanceof CalcPropostaError || err instanceof CalcOrcamentoError) {
    throw new PropostaError("VALOR_INVALIDO", err.message, 422);
  }
  throw err;
}

/**
 * PDF institucional da proposta comercial (Fase 55, D-17..D-22).
 *
 * O PDF OFICIAL e renderizado SOMENTE a partir de um snapshot capturado no lancamento
 * (`capturarSnapshot`): template, dados bancarios e dados da empresa nao sao consultados de novo,
 * entao um PDF regenerado e identico ao emitido (D-09, D-18). A previa nunca e armazenada.
 */
@Injectable()
export class PropostasPdfService {
  private readonly logger = new Logger(PropostasPdfService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly storage: QuotesPdfStorageService,
    private readonly templatesRepository: PdfTemplatesRepository,
  ) {}

  /**
   * Captura o retrato do que o PDF oficial vai usar: template (PROPOSTA ativo do banco, ou o
   * `.hbs` empacotado), dados bancarios e dados da empresa. E o UNICO ponto deste servico que le a
   * configuracao bancaria, as variaveis EMPRESA_* e o template ativo. Chamado pelo lancamento ANTES
   * de reservar a proposta, para que falta de configuracao seja descoberta antes da escrita one-way
   * no Athos.
   */
  async capturarSnapshot(): Promise<PdfSnapshotProposta> {
    const template = await this.resolverTemplate();

    const linhaBanco = await this.prisma.propostaConfig.findUnique({ where: { id: "default" } });
    if (!linhaBanco) {
      throw pdfIndisponivel(
        "Dados bancarios da proposta nao configurados. Cadastre-os na configuracao de propostas antes de lancar.",
      );
    }

    const lerEnv = (nome: string): string => (this.configService.get<string>(nome) ?? "").trim();
    const empresa: PdfSnapshotProposta["empresa"] = {
      nome: lerEnv("EMPRESA_NOME"),
      cnpj: lerEnv("EMPRESA_CNPJ"),
      endereco: lerEnv("EMPRESA_ENDERECO"),
    };
    const telefones = lerEnv("EMPRESA_TELEFONES");
    const email = lerEnv("EMPRESA_EMAIL");
    // So o TEXTO da configuracao: o data URI e resolvido na hora do render (rede do Chromium bloqueada).
    const logoUrl = lerEnv("EMPRESA_LOGO_URL");
    if (telefones) empresa.telefones = telefones;
    if (email) empresa.email = email;
    if (logoUrl) empresa.logoUrl = logoUrl;

    const snapshot: PdfSnapshotProposta = {
      versao: 1,
      banco: {
        bancoNome: linhaBanco.bancoNome,
        agencia: linhaBanco.agencia,
        conta: linhaBanco.conta,
        titular: linhaBanco.titular,
        documentoTitular: linhaBanco.documentoTitular,
      },
      empresa,
      template,
    };
    // Falha cedo se faltar nome ou CNPJ da empresa (documento para orgao publico).
    return validarSnapshot(snapshot);
  }

  /**
   * Gera e armazena o PDF OFICIAL. Usa SOMENTE `snapshot`: nunca consulta configuracao bancaria,
   * EMPRESA_* nem o template ativo. Mesmo proposta + mesmo snapshot = mesmo documento.
   *
   * Numeracao (Fase 56, revisa D-17): com `numeroProposta` o numero de exibicao e "P-NNNN", a emissao vem
   * de `enviadaEm` e o objeto fica em `propostas/P-NNNN/Proposta-P-NNNN.pdf`. Sem ele vale a regra legada
   * da Fase 55 (numero e data do Athos) e o caminho numerico `propostas/<idorcamento>/` fica intacto.
   */
  async gerarOficial(
    proposta: PropostaParaPdf,
    snapshot: PdfSnapshotProposta,
  ): Promise<{ objectName: string; assinado?: boolean }> {
    const valido = validarSnapshot(snapshot);
    const numero = this.numeroDeExibicao(proposta);

    const logoDataUri = await this.storage.resolveLogoDataUri(valido.empresa.logoUrl);
    const contexto = this.montarContexto({
      proposta,
      empresa: {
        nome: valido.empresa.nome,
        cnpj: valido.empresa.cnpj,
        endereco: valido.empresa.endereco,
        telefones: valido.empresa.telefones,
        email: valido.empresa.email,
        logoDataUri,
      },
      banco: valido.banco,
      previa: false,
    });

    const html = this.storage.renderHtmlFromSource(valido.template.source, contexto as unknown as Record<string, unknown>);
    const pdf = await this.storage.renderPdfMultipagina(html, {
      rodape: `Proposta comercial nº ${numero} - ${valido.empresa.nome}`,
    });

    // Assina ANTES de guardar: o arquivo no bucket ja e o assinado (D-06).
    const final = await this.assinarSeAtivo(pdf, {
      empresa: valido.empresa.nome,
      cnpj: valido.empresa.cnpj,
      numero,
    });

    const objectName = `${PREFIXO_OBJETO}/${numero}/Proposta-${numero}.pdf`;
    await this.storage.armazenarPdf(objectName, final.buffer);
    this.logger.log(
      `PDF oficial da proposta ${numero} armazenado (${final.buffer.length} bytes, assinado=${final.assinado})`,
    );
    return { objectName, assinado: final.assinado };
  }

  /**
   * Estado da assinatura digital calculado SO da configuracao do servidor (sem I/O de rede, sem
   * banco), para o detalhe da proposta. Nunca lanca e nunca devolve PEM, caminho ou texto de biblioteca.
   */
  estadoAssinatura(): EstadoAssinaturaServidor {
    return descreverEstadoAssinatura(this.configService, new Date());
  }

  /**
   * Assinatura digital PAdES do PDF oficial (Fase 57). Falha segura (D-08):
   * - flag diferente do texto exato "true" (D-02): devolve o PDF intacto, `assinado` false;
   * - flag ligada SEM nenhuma variavel de certificado configurada: tambem intacto (D-02) e avisa no log;
   * - flag ligada COM certificado que nao serve (vencido, nao confere, fraco, ilegivel, metade do par ou
   *   _PATH inexistente) ou erro ao
   *   assinar: PDF_INDISPONIVEL 503 ANTES de armazenar, nunca um PDF sem assinatura no bucket;
   * - certificado perto do vencimento, perfil desconhecido e cadeia incompleta: assina e avisa no log (D-09, D-12, D-13).
   * Nenhuma mensagem nem log leva PEM, chave, caminho ou texto de biblioteca (T-57-01, T-57-05).
   */
  private async assinarSeAtivo(
    pdf: Buffer,
    dados: { empresa: string; cnpj: string; numero: string },
  ): Promise<{ buffer: Buffer; assinado: boolean }> {
    // Um unico "agora" para a validade do certificado, o texto visivel e o /M da assinatura.
    const agora = new Date();
    const config = resolverConfigAssinatura(this.configService, agora);

    switch (config.tipo) {
      case "DESLIGADA":
        return { buffer: pdf, assinado: false };
      case "SEM_CERTIFICADO":
        this.logger.warn(
          `PROPOSTA_ASSINATURA_ATIVA esta ligada, mas nao ha certificado A1 configurado: o PDF da proposta ${dados.numero} sai sem assinatura.`,
        );
        return { buffer: pdf, assinado: false };
      case "INVALIDA":
        this.logger.error(`Assinatura da proposta ${dados.numero} recusada: ${config.motivo}.`);
        throw pdfIndisponivel(`Nao foi possivel assinar o PDF da proposta: ${config.motivo}.`);
      case "PRONTA":
        break;
    }

    for (const aviso of config.avisos) this.logger.warn(aviso);
    if (config.avisoVencimento) this.logger.warn(config.avisoVencimento);

    try {
      const assinado = await assinarPdf(pdf, config.signer, config.perfil, {
        empresa: dados.empresa,
        cnpj: dados.cnpj,
        motivo: `Proposta comercial ${dados.numero}`,
        quando: agora,
      });
      return { buffer: assinado, assinado: true };
    } catch (err) {
      this.logger.error(`Falha ao assinar o PDF da proposta ${dados.numero}: ${err instanceof Error ? err.name : "erro"}`);
      throw pdfIndisponivel(
        "Nao foi possivel assinar digitalmente o PDF da proposta. Verifique o certificado A1 configurado no servidor.",
      );
    }
  }

  /**
   * Previa: mesmo caminho do oficial, com marca d'agua, sem numero e NUNCA armazenada. Como nao e
   * oficial, captura um snapshot corrente.
   */
  async gerarPrevia(proposta: PropostaParaPdf): Promise<Buffer> {
    const snapshot = await this.capturarSnapshot();
    const logoDataUri = await this.storage.resolveLogoDataUri(snapshot.empresa.logoUrl);
    const contexto = this.montarContexto({
      proposta,
      empresa: {
        nome: snapshot.empresa.nome,
        cnpj: snapshot.empresa.cnpj,
        endereco: snapshot.empresa.endereco,
        telefones: snapshot.empresa.telefones,
        email: snapshot.empresa.email,
        logoDataUri,
      },
      banco: snapshot.banco,
      previa: true,
      hoje: hojeBrasilia(),
    });
    const html = this.storage.renderHtmlFromSource(snapshot.template.source, contexto as unknown as Record<string, unknown>);
    return this.storage.renderPdfMultipagina(html, { rodape: RODAPE_PREVIA });
  }

  /** Previa de um template da galeria com dados de exemplo (PROPOSTA_MOCK). Nunca armazenada. */
  async gerarPreviaTemplate(source: string): Promise<Buffer> {
    const contexto = this.montarContexto(PROPOSTA_MOCK);
    const html = this.storage.renderHtmlFromSource(source, contexto as unknown as Record<string, unknown>);
    return this.storage.renderPdfMultipagina(html, { rodape: RODAPE_PREVIA });
  }

  baixarOficial(objectName: string): Promise<Buffer> {
    return this.storage.downloadObjectBuffer(objectName);
  }

  existeOficial(objectName: string): Promise<boolean> {
    return this.storage.objectExists(objectName);
  }

  /**
   * Numero de exibicao do PDF oficial, ou PDF_INDISPONIVEL. O nome do objeto no bucket deriva SOMENTE
   * deste valor (inteiro formatado), nunca de texto do usuario, e o prefixo "P-" nunca coincide com um
   * numero do Athos (T-56-12).
   */
  private numeroDeExibicao(proposta: PropostaParaPdf): string {
    if (proposta.numeroProposta !== null && proposta.numeroProposta !== undefined) {
      if (!Number.isSafeInteger(proposta.numeroProposta) || proposta.numeroProposta < 1) {
        throw pdfIndisponivel("O numero proprio da proposta e invalido; o PDF oficial nao pode ser gerado.");
      }
      const emissao = proposta.enviadaEm;
      if (emissao === null || emissao === undefined || Number.isNaN(new Date(emissao).getTime())) {
        throw pdfIndisponivel("A proposta numerada ainda nao tem data de emissao valida; o PDF oficial nao pode ser gerado.");
      }
      return formatarNumeroProposta(proposta.numeroProposta);
    }
    if (proposta.idorcamentoAthos == null || !textoNaoVazio(proposta.athosData)) {
      throw pdfIndisponivel(
        "A proposta nao tem numero proprio nem numero e data do Athos; o PDF oficial nao pode ser gerado.",
      );
    }
    return String(proposta.idorcamentoAthos);
  }

  private montarContexto(entrada: EntradaContextoProposta): ContextoPropostaPdf {
    try {
      return montarContextoProposta(entrada);
    } catch (err) {
      return converterErroCalculo(err);
    }
  }

  /** PROPOSTA ativo do banco (BANCO); sem ativo, o `.hbs` empacotado (EMPACOTADO); senao PDF_INDISPONIVEL. */
  private async resolverTemplate(): Promise<PdfSnapshotProposta["template"]> {
    const ativo = await this.templatesRepository.getActiveSource(PdfTemplateFamilia.PROPOSTA);
    if (ativo) return { origem: "BANCO", source: ativo };

    const candidatos = [
      path.resolve(process.cwd(), "apps/backend/templates", NOME_ARQUIVO_TEMPLATE),
      path.resolve(process.cwd(), "templates", NOME_ARQUIVO_TEMPLATE),
      path.resolve(__dirname, "../../../templates", NOME_ARQUIVO_TEMPLATE),
    ];
    for (const caminho of candidatos) {
      if (existsSync(caminho)) {
        return { origem: "EMPACOTADO", source: readFileSync(caminho, "utf-8") };
      }
    }
    throw pdfIndisponivel("Nenhum template de proposta disponivel (nenhum ativo e o modelo padrao nao foi encontrado).");
  }
}
