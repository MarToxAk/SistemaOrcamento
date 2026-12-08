import { createHash, randomUUID } from "crypto";

import { Injectable, Logger, Optional } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";

import { PrismaService } from "../database/prisma.service";
import {
  interpretarCsvConcorrentes,
  montarModeloConcorrentes,
  urlHttpOuNula,
  validarLinhasConcorrentes,
} from "./cotacao-concorrente.util";
import { chavePreco } from "./cotacao-dinheiro.util";
import { comBom, interpretarCsvRespostas, montarModeloRespostas } from "./cotacao-csv.util";
import { lerPlanilhaRespostas, montarPlanilhaModelo } from "./cotacao-planilha.util";
import { ehPrecoVazio, interpretarPreco } from "./cotacao-preco.util";
import { codigoFornecedor, formatarNumeroCotacao, parseCodigoFornecedor } from "./cotacao-numero.util";
import { gravarRespostas } from "./cotacao-respostas.writer";
import { montarContextoValidacao, validarLinhas } from "./cotacao-respostas.util";
import type { ContextoValidacao, ErroLinha, LinhaBruta } from "./cotacao-respostas.util";
import { CotacaoError } from "./cotacoes.errors";
import type { AceitarConcorrentesDto, AtualizarConcorrenteDto } from "./dto/cotacao-importacao.dto";

/** Quantos erros por linha voltam na resposta HTTP (o registro de auditoria guarda ate o limite do validador). */
export const MAX_ERROS_NA_RESPOSTA = 100;

export type TipoImportacao = "fornecedor" | "concorrente";
export type FormatoImportacao = "csv" | "xlsx";

/** Entrada do servico; o DTO com class-validator fica no controller (dto/cotacao-importacao.dto.ts). */
export interface ImportarArquivoEntrada {
  tipo: TipoImportacao;
  formato: FormatoImportacao;
  arquivoNome: string;
  texto?: string;
  conteudoBase64?: string;
}

export interface ResultadoImportacao {
  importacaoId: string;
  linhasLidas: number;
  linhasGravadas: number;
  linhasMantidas: number;
  semPreco: number;
  erros: ErroLinha[];
  errosTotal: number;
  avisos: string[];
}

export interface ModeloCsv {
  nomeArquivo: string;
  conteudo: Buffer;
}

/** Preco de referencia de concorrente como volta na revisao (D-05, D-06). */
export interface ConcorrenteRevisao {
  id: string;
  itemCodigo: string;
  fonte: string;
  /** Texto decimal com 4 casas ("23.9000"). */
  preco: string;
  /** Somente http ou https; senao null (T-61-29). */
  url: string | null;
  /** AAAA-MM-DD ou null. */
  dataConsulta: string | null;
  observacao: string | null;
  situacao: "PENDENTE" | "ACEITA" | "DESCARTADA";
}

const SITUACOES_CONCORRENTE = ["PENDENTE", "ACEITA", "DESCARTADA"];

/** Cotacao carregada com os filhos usados pelos importadores (so dados desta cotacao: T-61-18). */
export interface CotacaoParaImportar {
  id: string;
  numeroCotacao: number;
  status: string;
  itens: Array<{ id: string; codigo: string; nome: string; quantidade: unknown; unidade: string | null }>;
  fornecedores: Array<{ id: string; codigo: string; nome: string }>;
}

type Manipulador = (cotacao: CotacaoParaImportar, dto: ImportarArquivoEntrada) => Promise<ResultadoImportacao>;

const STATUS_EDITAVEIS = ["RASCUNHO", "ABERTA"];

@Injectable()
export class CotacaoImportacaoService {
  private readonly logger = new Logger(CotacaoImportacaoService.name);

  /**
   * Tabela de despacho por `tipo:formato`: CSV e xlsx de fornecedor e CSV de concorrentes; qualquer outra
   * combinacao e FORMATO_NAO_SUPORTADO.
   */
  private readonly manipuladores: Record<string, Manipulador> = {
    "fornecedor:csv": (cotacao, dto) => this.importarFornecedorCsv(cotacao, dto),
    "fornecedor:xlsx": (cotacao, dto) => this.importarFornecedorXlsx(cotacao, dto),
    "concorrente:csv": (cotacao, dto) => this.importarConcorrenteCsv(cotacao, dto),
  };

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  /** CSV modelo de uma cotacao: de um fornecedor (`C-0007-F02.csv`) ou de todos (`C-0007-todos.csv`). */
  async gerarModeloCsv(cotacaoId: string, fornecedorCodigo?: string): Promise<ModeloCsv> {
    const cotacao = await this.carregarParaModelo(cotacaoId);
    const { fornecedores, sufixo } = this.escolherFornecedores(cotacao, fornecedorCodigo);

    const numero = formatarNumeroCotacao(cotacao.numeroCotacao);
    const texto = montarModeloRespostas({
      numero,
      itens: cotacao.itens.map((i) => ({
        codigo: i.codigo,
        nome: i.nome,
        quantidade: new Prisma.Decimal(i.quantidade as Prisma.Decimal.Value).toFixed(3),
        unidade: i.unidade,
      })),
      fornecedores: fornecedores.map((f) => ({ codigo: f.codigo, nome: f.nome })),
    });
    this.logger.log(`Modelo CSV gerado cotacao=${cotacao.id} fornecedores=${fornecedores.length}`);
    return { nomeArquivo: `${numero}-${sufixo}.csv`, conteudo: Buffer.from(comBom(texto), "utf8") };
  }

  /** .xlsx modelo de UM fornecedor (`C-0007-F02.xlsx`): o fornecedor e obrigatorio e nenhum outro entra no arquivo. */
  async gerarModeloXlsx(cotacaoId: string, fornecedorCodigo: string): Promise<ModeloCsv> {
    if (typeof fornecedorCodigo !== "string" || fornecedorCodigo.trim() === "") {
      throw new CotacaoError("VALOR_INVALIDO", "Informe o fornecedor (exemplo: F01).", 400);
    }
    const cotacao = await this.carregarParaModelo(cotacaoId);
    const { fornecedores, sufixo } = this.escolherFornecedores(cotacao, fornecedorCodigo);
    const numero = formatarNumeroCotacao(cotacao.numeroCotacao);
    const conteudo = await montarPlanilhaModelo({
      numero,
      empresaNome: (this.config?.get<string>("EMPRESA_NOME") ?? "").trim(),
      fornecedor: { codigo: fornecedores[0].codigo, nome: fornecedores[0].nome },
      itens: cotacao.itens.map((i) => ({
        codigo: i.codigo,
        nome: i.nome,
        quantidade: new Prisma.Decimal(i.quantidade as Prisma.Decimal.Value).toFixed(3),
        unidade: i.unidade,
      })),
    });
    this.logger.log(`Modelo xlsx gerado cotacao=${cotacao.id} fornecedor=${sufixo}`);
    return { nomeArquivo: `${numero}-${sufixo}.xlsx`, conteudo };
  }

  /** CSV modelo dos concorrentes e sites (`C-0007-concorrentes.csv`), com BOM. */
  async gerarModeloConcorrentes(cotacaoId: string): Promise<ModeloCsv> {
    const cotacao = await this.carregar(cotacaoId);
    if (cotacao.itens.length === 0) {
      throw new CotacaoError("COTACAO_SEM_ITENS", "A cotação não tem itens. Adicione itens antes de exportar.", 422);
    }
    const numero = formatarNumeroCotacao(cotacao.numeroCotacao);
    const texto = montarModeloConcorrentes({
      numero,
      itens: cotacao.itens.map((i) => ({ codigo: i.codigo, nome: i.nome })),
    });
    this.logger.log(`Modelo de concorrentes gerado cotacao=${cotacao.id}`);
    return { nomeArquivo: `${numero}-concorrentes.csv`, conteudo: Buffer.from(comBom(texto), "utf8") };
  }

  /** Importa um arquivo de respostas: valida tudo, grava as linhas validas em UMA transacao como PENDENTE. */
  async importar(cotacaoId: string, dto: ImportarArquivoEntrada): Promise<ResultadoImportacao> {
    const cotacao = await this.carregar(cotacaoId);
    if (!STATUS_EDITAVEIS.includes(cotacao.status)) {
      throw new CotacaoError(
        "COTACAO_NAO_EDITAVEL",
        "A cotação não aceita importação: só rascunho ou aberta.",
        409,
      );
    }
    const manipulador = this.manipuladores[`${dto.tipo}:${dto.formato}`];
    if (!manipulador) {
      throw new CotacaoError(
        "FORMATO_NAO_SUPORTADO",
        "Esta combinação de tipo e formato de arquivo ainda não é suportada.",
        422,
      );
    }
    return manipulador(cotacao, dto);
  }

  /** Contexto de validacao desta cotacao (para os manipuladores do plano 61-07). */
  montarContexto(cotacao: CotacaoParaImportar): ContextoValidacao {
    return montarContextoValidacao(cotacao);
  }

  private async importarFornecedorCsv(
    cotacao: CotacaoParaImportar,
    dto: ImportarArquivoEntrada,
  ): Promise<ResultadoImportacao> {
    if (typeof dto.texto !== "string") {
      throw new CotacaoError("ARQUIVO_INVALIDO", "O conteúdo do CSV não foi enviado.", 422);
    }
    const lido = interpretarCsvRespostas(dto.texto);
    if (!lido.ok) {
      throw new CotacaoError("ARQUIVO_INVALIDO", lido.erro, 422);
    }
    const sha256 = createHash("sha256").update(dto.texto, "utf8").digest("hex");
    return this.gravarImportacaoFornecedor(cotacao, dto, "CSV", lido.linhas, [], lido.avisos, sha256);
  }

  private async importarFornecedorXlsx(
    cotacao: CotacaoParaImportar,
    dto: ImportarArquivoEntrada,
  ): Promise<ResultadoImportacao> {
    if (typeof dto.conteudoBase64 !== "string" || dto.conteudoBase64 === "") {
      throw new CotacaoError("ARQUIVO_INVALIDO", "O conteúdo da planilha não foi enviado.", 422);
    }
    const bytes = Buffer.from(dto.conteudoBase64, "base64");
    const lido = await lerPlanilhaRespostas(bytes);
    if (!lido.ok) {
      throw new CotacaoError("ARQUIVO_INVALIDO", lido.erro, 422);
    }
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    return this.gravarImportacaoFornecedor(cotacao, dto, "XLSX", lido.linhas, lido.errosLinha, lido.avisos, sha256);
  }

  /** Validador e gravador unicos do plano 61-05: CSV e xlsx de fornecedor so diferem na leitura e na origem. */
  private async gravarImportacaoFornecedor(
    cotacao: CotacaoParaImportar,
    dto: ImportarArquivoEntrada,
    origem: "CSV" | "XLSX",
    linhas: LinhaBruta[],
    errosLeitura: ErroLinha[],
    avisosLeitura: string[],
    sha256: string,
  ): Promise<ResultadoImportacao> {
    const validacao = validarLinhas(linhas, this.montarContexto(cotacao));
    const erros = [...errosLeitura, ...validacao.erros].sort((a, b) => a.linha - b.linha);
    const importacaoId = randomUUID();
    const linhasLidas = linhas.length + errosLeitura.length;

    const gravacao = await this.prisma.$transaction(async (tx) => {
      const r = await gravarRespostas(tx, { linhas: validacao.validas, origem, importacaoId });
      const avisos = [...avisosLeitura];
      if (validacao.semPreco > 0) avisos.push(`${validacao.semPreco} linha(s) sem preço foram ignoradas.`);
      if (r.mantidas > 0) avisos.push(`${r.mantidas} linha(s) já estavam iguais e foram mantidas.`);
      await tx.cotacaoImportacao.create({
        data: {
          id: importacaoId,
          cotacaoId: cotacao.id,
          tipo: dto.tipo,
          formato: dto.formato,
          arquivoNome: dto.arquivoNome,
          sha256,
          linhasLidas,
          linhasGravadas: r.criadas + r.atualizadas,
          erros: erros as unknown as Prisma.InputJsonValue,
          avisos,
        },
      });
      return { ...r, avisos };
    });

    const errosTotal = erros.length + validacao.errosOmitidos;
    this.logger.log(
      `Importacao ${origem} id=${importacaoId} cotacao=${cotacao.id} lidas=${linhasLidas} criadas=${gravacao.criadas} atualizadas=${gravacao.atualizadas} mantidas=${gravacao.mantidas} semPreco=${validacao.semPreco} erros=${errosTotal}`,
    );
    return {
      importacaoId,
      linhasLidas,
      linhasGravadas: gravacao.criadas + gravacao.atualizadas,
      linhasMantidas: gravacao.mantidas,
      semPreco: validacao.semPreco,
      erros: erros.slice(0, MAX_ERROS_NA_RESPOSTA),
      errosTotal,
      avisos: gravacao.avisos,
    };
  }

  /** CSV de concorrentes: tudo entra PENDENTE; linha identica mantem a situacao, linha alterada volta para PENDENTE. */
  private async importarConcorrenteCsv(
    cotacao: CotacaoParaImportar,
    dto: ImportarArquivoEntrada,
  ): Promise<ResultadoImportacao> {
    if (typeof dto.texto !== "string") {
      throw new CotacaoError("ARQUIVO_INVALIDO", "O conteúdo do CSV não foi enviado.", 422);
    }
    const lido = interpretarCsvConcorrentes(dto.texto);
    if (!lido.ok) {
      throw new CotacaoError("ARQUIVO_INVALIDO", lido.erro, 422);
    }
    const validacao = validarLinhasConcorrentes(lido.linhas, {
      numeroCotacao: cotacao.numeroCotacao,
      itens: new Map(cotacao.itens.map((i) => [i.codigo, { id: i.id }])),
    });
    const importacaoId = randomUUID();
    const sha256 = createHash("sha256").update(dto.texto, "utf8").digest("hex");

    const gravacao = await this.prisma.$transaction(async (tx) => {
      const itemIds = [...new Set(validacao.validas.map((l) => l.cotacaoItemId))];
      const existentes =
        itemIds.length === 0
          ? []
          : await tx.precoReferenciaConcorrente.findMany({ where: { cotacaoItemId: { in: itemIds } } });
      const porChave = new Map(existentes.map((e) => [`${e.cotacaoItemId}|${e.fonte}`, e]));
      let criadas = 0;
      let atualizadas = 0;
      let mantidas = 0;
      for (const l of validacao.validas) {
        const atual = porChave.get(`${l.cotacaoItemId}|${l.fonte}`);
        const dataConsulta = l.dataConsulta ? new Date(`${l.dataConsulta}T00:00:00.000Z`) : null;
        const dados = { preco: l.preco, url: l.url, dataConsulta, observacao: l.observacao, importacaoId };
        if (!atual) {
          await tx.precoReferenciaConcorrente.upsert({
            where: { cotacaoItemId_fonte: { cotacaoItemId: l.cotacaoItemId, fonte: l.fonte } },
            create: { cotacaoItemId: l.cotacaoItemId, fonte: l.fonte, situacao: "PENDENTE", ...dados },
            update: { ...dados, situacao: "PENDENTE" },
          });
          criadas += 1;
          continue;
        }
        const igual =
          chavePreco(atual.preco) === chavePreco(l.preco) &&
          (atual.url ?? null) === l.url &&
          ((atual.dataConsulta as Date | null)?.toISOString().slice(0, 10) ?? null) === l.dataConsulta &&
          (atual.observacao ?? null) === l.observacao;
        if (igual) {
          mantidas += 1;
        } else {
          await tx.precoReferenciaConcorrente.update({
            where: { id: atual.id },
            data: { ...dados, situacao: "PENDENTE" },
          });
          atualizadas += 1;
        }
      }

      const avisos: string[] = [...lido.avisos];
      for (const a of validacao.avisos) avisos.push(`Linha ${a.linha}: ${a.mensagem}`);
      if (validacao.semPreco > 0) avisos.push(`${validacao.semPreco} linha(s) sem preço foram ignoradas.`);
      if (mantidas > 0) avisos.push(`${mantidas} linha(s) já estavam iguais e foram mantidas.`);
      await tx.cotacaoImportacao.create({
        data: {
          id: importacaoId,
          cotacaoId: cotacao.id,
          tipo: dto.tipo,
          formato: dto.formato,
          arquivoNome: dto.arquivoNome,
          sha256,
          linhasLidas: lido.linhas.length,
          linhasGravadas: criadas + atualizadas,
          erros: validacao.erros as unknown as Prisma.InputJsonValue,
          avisos,
        },
      });
      return { criadas, atualizadas, mantidas, avisos };
    });

    const errosTotal = validacao.erros.length + validacao.errosOmitidos;
    this.logger.log(
      `Importacao concorrentes id=${importacaoId} cotacao=${cotacao.id} lidas=${lido.linhas.length} criadas=${gravacao.criadas} atualizadas=${gravacao.atualizadas} mantidas=${gravacao.mantidas} erros=${errosTotal}`,
    );
    return {
      importacaoId,
      linhasLidas: lido.linhas.length,
      linhasGravadas: gravacao.criadas + gravacao.atualizadas,
      linhasMantidas: gravacao.mantidas,
      semPreco: validacao.semPreco,
      erros: validacao.erros.slice(0, MAX_ERROS_NA_RESPOSTA),
      errosTotal,
      avisos: gravacao.avisos,
    };
  }

  // -------------------------------------------------------------------------------------------------------------
  // Revisao dos precos de concorrentes (separados das respostas de fornecedores e de qualquer total)
  // -------------------------------------------------------------------------------------------------------------

  async listarConcorrentes(cotacaoId: string): Promise<{ itens: ConcorrenteRevisao[] }> {
    const cotacao = await this.carregar(cotacaoId);
    const codigoPorItem = new Map(cotacao.itens.map((i) => [i.id, i.codigo]));
    const linhas = await this.prisma.precoReferenciaConcorrente.findMany({
      where: { item: { cotacaoId } },
      orderBy: [{ criadoEm: "asc" }],
    });
    const itens = linhas
      .filter((r) => codigoPorItem.has(r.cotacaoItemId))
      .map((r) => this.serializarConcorrente(r, codigoPorItem.get(r.cotacaoItemId) as string))
      .sort((a, b) => a.itemCodigo.localeCompare(b.itemCodigo) || a.fonte.localeCompare(b.fonte));
    return { itens };
  }

  async atualizarConcorrente(
    cotacaoId: string,
    concorrenteId: string,
    dto: AtualizarConcorrenteDto,
  ): Promise<ConcorrenteRevisao> {
    const cotacao = await this.carregar(cotacaoId);
    this.exigirEditavel(cotacao.status);
    const atual = await this.prisma.precoReferenciaConcorrente.findFirst({
      where: { id: concorrenteId, item: { cotacaoId } },
    });
    if (!atual) {
      throw new CotacaoError("RESPOSTA_NAO_ENCONTRADA", "Preço de concorrente não encontrado nesta cotação.", 404);
    }

    const data: Record<string, unknown> = {};
    if (dto.preco !== undefined) {
      if (ehPrecoVazio(dto.preco)) throw new CotacaoError("VALOR_INVALIDO", "Informe o preço.", 400);
      const preco = interpretarPreco(dto.preco);
      if (!preco.ok) throw new CotacaoError("VALOR_INVALIDO", preco.erro, 400);
      data.preco = preco.valor;
    }
    if (dto.url !== undefined) {
      const texto = (dto.url ?? "").trim();
      if (texto === "") {
        data.url = null;
      } else {
        const url = urlHttpOuNula(texto);
        if (url === null) {
          throw new CotacaoError("VALOR_INVALIDO", "A url deve começar com http:// ou https://.", 400);
        }
        data.url = url;
      }
    }
    if (dto.dataConsulta !== undefined) {
      const texto = (dto.dataConsulta ?? "").trim();
      if (texto === "") {
        data.dataConsulta = null;
      } else {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
        const d = m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
        if (!m || !d || d.toISOString().slice(0, 10) !== texto) {
          throw new CotacaoError("VALOR_INVALIDO", "A data deve ser AAAA-MM-DD e existir.", 400);
        }
        data.dataConsulta = d;
      }
    }
    if (dto.observacao !== undefined) {
      const t = (dto.observacao ?? "").replace(/\0/g, "").trim();
      data.observacao = t === "" ? null : t;
    }
    if (dto.situacao !== undefined) {
      if (!SITUACOES_CONCORRENTE.includes(dto.situacao)) {
        throw new CotacaoError("VALOR_INVALIDO", "Situação inválida.", 400);
      }
      data.situacao = dto.situacao;
    }
    if (Object.keys(data).length === 0) {
      throw new CotacaoError("VALOR_INVALIDO", "Nenhuma alteração informada.", 400);
    }
    const atualizada = await this.prisma.precoReferenciaConcorrente.update({ where: { id: concorrenteId }, data });
    this.logger.log(`Concorrente atualizado id=${concorrenteId} cotacao=${cotacaoId} situacao=${atualizada.situacao}`);
    return this.serializarConcorrente(atualizada, cotacao.itens.find((i) => i.id === atualizada.cotacaoItemId)?.codigo ?? "");
  }

  /** Aceita pelos ids (ate 200) ou todos os pendentes da cotacao. */
  async aceitarConcorrentes(cotacaoId: string, dto: AceitarConcorrentesDto): Promise<{ aceitas: number }> {
    const cotacao = await this.carregar(cotacaoId);
    this.exigirEditavel(cotacao.status);
    const temIds = Array.isArray(dto.ids) && dto.ids.length > 0;
    const todas = dto.todasPendentes === true;
    if (temIds === todas) {
      throw new CotacaoError("VALOR_INVALIDO", "Informe ids ou todasPendentes, mas não os dois.", 400);
    }
    if (todas) {
      const r = await this.prisma.precoReferenciaConcorrente.updateMany({
        where: { situacao: "PENDENTE", item: { cotacaoId } },
        data: { situacao: "ACEITA" },
      });
      return { aceitas: r.count };
    }
    const ids = [...new Set(dto.ids as string[])];
    const encontradas = await this.prisma.precoReferenciaConcorrente.findMany({
      where: { id: { in: ids }, item: { cotacaoId } },
    });
    if (encontradas.length !== ids.length) {
      throw new CotacaoError("RESPOSTA_NAO_ENCONTRADA", "Algum preço de concorrente não pertence a esta cotação.", 404);
    }
    const mudar = encontradas.filter((r) => r.situacao !== "ACEITA").map((r) => r.id);
    if (mudar.length === 0) return { aceitas: 0 };
    const r = await this.prisma.precoReferenciaConcorrente.updateMany({
      where: { id: { in: mudar } },
      data: { situacao: "ACEITA" },
    });
    return { aceitas: r.count };
  }

  private exigirEditavel(status: string): void {
    if (!STATUS_EDITAVEIS.includes(status)) {
      throw new CotacaoError(
        "COTACAO_NAO_EDITAVEL",
        "A cotação não aceita alterações de preços de concorrentes: só rascunho ou aberta.",
        409,
      );
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private serializarConcorrente(r: any, itemCodigo: string): ConcorrenteRevisao {
    return {
      id: r.id,
      itemCodigo,
      fonte: r.fonte,
      preco: new Prisma.Decimal(r.preco).toFixed(4),
      url: urlHttpOuNula(r.url),
      dataConsulta: r.dataConsulta ? new Date(r.dataConsulta).toISOString().slice(0, 10) : null,
      observacao: r.observacao ?? null,
      situacao: r.situacao,
    };
  }

  private async carregarParaModelo(cotacaoId: string): Promise<CotacaoParaImportar> {
    const cotacao = await this.carregar(cotacaoId);
    if (cotacao.itens.length === 0) {
      throw new CotacaoError("COTACAO_SEM_ITENS", "A cotação não tem itens. Adicione itens antes de exportar.", 422);
    }
    if (cotacao.fornecedores.length === 0) {
      throw new CotacaoError(
        "COTACAO_SEM_FORNECEDORES",
        "A cotação não tem fornecedores. Adicione fornecedores antes de exportar.",
        422,
      );
    }
    return cotacao;
  }

  private escolherFornecedores(
    cotacao: CotacaoParaImportar,
    fornecedorCodigo?: string,
  ): { fornecedores: CotacaoParaImportar["fornecedores"]; sufixo: string } {
    if (fornecedorCodigo === undefined || fornecedorCodigo === "") {
      return { fornecedores: cotacao.fornecedores, sufixo: "todos" };
    }
    const n = parseCodigoFornecedor(fornecedorCodigo);
    if (n === null) {
      throw new CotacaoError("VALOR_INVALIDO", "Código de fornecedor inválido. Use o formato F01.", 400);
    }
    const canonico = codigoFornecedor(n);
    const fornecedores = cotacao.fornecedores.filter((f) => f.codigo === canonico);
    if (fornecedores.length === 0) {
      throw new CotacaoError("FORNECEDOR_NAO_ENCONTRADO", "Fornecedor não encontrado nesta cotação.", 404);
    }
    return { fornecedores, sufixo: canonico };
  }

  private async carregar(cotacaoId: string): Promise<CotacaoParaImportar> {
    const cotacao = await this.prisma.cotacao.findUnique({
      where: { id: cotacaoId },
      include: {
        itens: { orderBy: { sequencia: "asc" } },
        fornecedores: { orderBy: { codigo: "asc" } },
      },
    });
    if (!cotacao) throw new CotacaoError("COTACAO_NAO_ENCONTRADA", "Cotação não encontrada.", 404);
    return cotacao;
  }
}
