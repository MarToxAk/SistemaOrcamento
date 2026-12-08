import { createHash, randomUUID } from "crypto";

import { Injectable, Logger } from "@nestjs/common";
import { Prisma } from "@prisma/client";

import { PrismaService } from "../database/prisma.service";
import { comBom, interpretarCsvRespostas, montarModeloRespostas } from "./cotacao-csv.util";
import { codigoFornecedor, formatarNumeroCotacao, parseCodigoFornecedor } from "./cotacao-numero.util";
import { gravarRespostas } from "./cotacao-respostas.writer";
import { validarLinhas } from "./cotacao-respostas.util";
import type { ContextoValidacao, ErroLinha } from "./cotacao-respostas.util";
import { CotacaoError } from "./cotacoes.errors";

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
   * Tabela de despacho por `tipo:formato`. O plano 61-07 registra aqui o xlsx de fornecedor e o CSV de
   * concorrentes; qualquer outra combinacao e FORMATO_NAO_SUPORTADO.
   */
  private readonly manipuladores: Record<string, Manipulador> = {
    "fornecedor:csv": (cotacao, dto) => this.importarFornecedorCsv(cotacao, dto),
  };

  constructor(private readonly prisma: PrismaService) {}

  /** CSV modelo de uma cotacao: de um fornecedor (`C-0007-F02.csv`) ou de todos (`C-0007-todos.csv`). */
  async gerarModeloCsv(cotacaoId: string, fornecedorCodigo?: string): Promise<ModeloCsv> {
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

    let fornecedores = cotacao.fornecedores;
    let sufixo = "todos";
    if (fornecedorCodigo !== undefined && fornecedorCodigo !== "") {
      const n = parseCodigoFornecedor(fornecedorCodigo);
      if (n === null) {
        throw new CotacaoError("VALOR_INVALIDO", "Código de fornecedor inválido. Use o formato F01.", 400);
      }
      const canonico = codigoFornecedor(n);
      fornecedores = cotacao.fornecedores.filter((f) => f.codigo === canonico);
      if (fornecedores.length === 0) {
        throw new CotacaoError("FORNECEDOR_NAO_ENCONTRADO", "Fornecedor não encontrado nesta cotação.", 404);
      }
      sufixo = canonico;
    }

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

  /** Contexto de validacao montado SOMENTE com os itens e fornecedores desta cotacao (D-04, T-61-18). */
  montarContexto(cotacao: CotacaoParaImportar): ContextoValidacao {
    return {
      numeroCotacao: cotacao.numeroCotacao,
      itens: new Map(cotacao.itens.map((i) => [i.codigo, { id: i.id }])),
      fornecedores: new Map(cotacao.fornecedores.map((f) => [f.codigo, { id: f.id }])),
    };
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

    const validacao = validarLinhas(lido.linhas, this.montarContexto(cotacao));
    const importacaoId = randomUUID();
    const sha256 = createHash("sha256").update(dto.texto, "utf8").digest("hex");

    const gravacao = await this.prisma.$transaction(async (tx) => {
      const r = await gravarRespostas(tx, { linhas: validacao.validas, origem: "CSV", importacaoId });
      const avisos = [...lido.avisos];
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
          linhasLidas: lido.linhas.length,
          linhasGravadas: r.criadas + r.atualizadas,
          erros: validacao.erros as unknown as Prisma.InputJsonValue,
          avisos,
        },
      });
      return { ...r, avisos };
    });

    const errosTotal = validacao.erros.length + validacao.errosOmitidos;
    this.logger.log(
      `Importacao CSV id=${importacaoId} cotacao=${cotacao.id} lidas=${lido.linhas.length} criadas=${gravacao.criadas} atualizadas=${gravacao.atualizadas} mantidas=${gravacao.mantidas} semPreco=${validacao.semPreco} erros=${errosTotal}`,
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
