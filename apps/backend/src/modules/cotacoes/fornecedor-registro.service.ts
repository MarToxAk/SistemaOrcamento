import { Injectable } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { normalizarTelefone } from "../pesquisa/pesquisa-regras";
import { CotacaoError } from "./cotacoes.errors";

/**
 * Cadastro proprio de fornecedores da cotacao (Fase 61, D-11): complementa o Athos e a SEFAZ com WhatsApp, e-mail
 * e observacoes, e lembra esses dados de uma cotacao para outra. NUNCA escreve no Athos e nem depende dele.
 *
 * REGRA DE IDENTIDADE (custosa de mudar, usada por sugestoes, envio e link publico): o DOCUMENTO normalizado
 * (CPF de 11 digitos ou CNPJ de 14 posicoes, inclusive o CNPJ alfanumerico de 07/2026) e a chave de fusao entre
 * Athos, SEFAZ e cadastro manual. `idfornecedorAthos` e apenas um atributo de detalhe; fornecedor do Athos SEM
 * documento continua enderecavel pelo id do Athos. Nunca ha duas linhas com o mesmo documento (unico no banco).
 *
 * Privacidade: documento, telefone e e-mail nunca vao para o log.
 */

const NOME_MAX = 200;
const EMAIL_MAX = 200;
const OBSERVACAO_MAX = 500;
const EMAIL_UNICO = /^[^\s@,;<>()"'[\]\\]+@[^\s@,;<>()"'[\]\\.]+(\.[^\s@,;<>()"'[\]\\.]+)+$/;

/**
 * Documento normalizado: so letras e digitos em maiusculas. Aceita CPF (11 digitos) ou CNPJ (14 posicoes, as 12
 * primeiras letras ou digitos e os 2 DV numericos); qualquer outra coisa e null.
 */
export function normalizarDocumento(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const t = valor.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
  if (/^\d{11}$/.test(t)) return t;
  if (/^[A-Z0-9]{12}\d{2}$/.test(t)) return t;
  return null;
}

function invalido(codigo: "WHATSAPP_INVALIDO" | "EMAIL_INVALIDO" | "VALOR_INVALIDO", mensagem: string): CotacaoError {
  return new CotacaoError(codigo, mensagem, 422);
}

/** Resultado de um campo de contato: undefined = nao informado (nao mexe); null = limpar; texto = valor valido. */
export type CampoContato = string | null | undefined;

/** WhatsApp digitado pelo operador: 55 + DDD + numero, ou 422 WHATSAPP_INVALIDO. Vazio limpa. */
export function validarWhatsapp(valor: CampoContato): CampoContato {
  if (valor === undefined) return undefined;
  if (valor === null || valor.trim() === "") return null;
  // Numero com "+" ou "00" de outro pais: normalizarTelefone so olha os digitos e poderia prefixar 55 por engano.
  const estrangeiro = /^\s*(\+|00)/.test(valor) && !/^\s*(\+|00)\s*55/.test(valor);
  const normalizado = estrangeiro ? null : normalizarTelefone(valor);
  if (normalizado === null) {
    throw invalido("WHATSAPP_INVALIDO", "WhatsApp invalido: informe DDD e numero (ex.: 12 99999-8888).");
  }
  return normalizado;
}

/** E-mail unico de ate 200 caracteres, ou 422 EMAIL_INVALIDO. Vazio limpa. */
export function validarEmail(valor: CampoContato): CampoContato {
  if (valor === undefined) return undefined;
  if (valor === null || valor.trim() === "") return null;
  const email = valor.trim();
  if (email.length > EMAIL_MAX || !EMAIL_UNICO.test(email)) {
    throw invalido("EMAIL_INVALIDO", "E-mail invalido: informe um unico endereco.");
  }
  return email;
}

/** Observacao de ate 500 caracteres; vazio limpa. */
export function validarObservacao(valor: CampoContato): CampoContato {
  if (valor === undefined) return undefined;
  if (valor === null || valor.trim() === "") return null;
  const t = valor.trim();
  if (t.length > OBSERVACAO_MAX) throw invalido("VALOR_INVALIDO", `A observacao aceita no maximo ${OBSERVACAO_MAX} caracteres.`);
  return t;
}

export interface DadosRegistro {
  documento?: string | null;
  idfornecedorAthos?: number | null;
  nome?: string | null;
  whatsapp?: CampoContato;
  email?: CampoContato;
  observacao?: CampoContato;
  /** Somente na criacao: "athos" | "sefaz" | "manual". */
  origem?: string;
}

export interface RegistroFornecedor {
  id: string;
  documento: string | null;
  idfornecedorAthos: number | null;
  nome: string;
  whatsapp: string | null;
  email: string | null;
  observacao: string | null;
  origem: string;
}

function ehUnicaViolada(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";
}

@Injectable()
export class FornecedorRegistroService {
  constructor(private readonly prisma: PrismaService) {}

  /** Linha do cadastro por documento e, na falta, por id do Athos. Nao consulta o Athos. */
  async localizar(chaves: { documento?: string | null; idfornecedorAthos?: number | null }): Promise<RegistroFornecedor | null> {
    if (chaves.documento) {
      const porDocumento = await this.prisma.fornecedorRegistro.findUnique({ where: { documento: chaves.documento } });
      if (porDocumento) return porDocumento;
    }
    if (chaves.idfornecedorAthos !== undefined && chaves.idfornecedorAthos !== null) {
      return this.prisma.fornecedorRegistro.findUnique({ where: { idfornecedorAthos: chaves.idfornecedorAthos } });
    }
    return null;
  }

  async obter(id: string): Promise<RegistroFornecedor | null> {
    return this.prisma.fornecedorRegistro.findUnique({ where: { id } });
  }

  /** Busca no cadastro por trecho do nome ou do documento (so letras e digitos, ao menos 3). */
  async buscar(q: string, limite = 20): Promise<RegistroFornecedor[]> {
    const texto = q.trim();
    const doc = texto.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
    const filtros: Array<Record<string, unknown>> = [{ nome: { contains: texto, mode: "insensitive" } }];
    if (doc.length >= 3) filtros.push({ documento: { contains: doc } });
    return this.prisma.fornecedorRegistro.findMany({ where: { OR: filtros }, orderBy: { nome: "asc" }, take: limite });
  }

  /** Linhas do cadastro que casam com qualquer um dos documentos ou ids do Athos informados. */
  async buscarPorChaves(documentos: string[], idsAthos: number[]): Promise<RegistroFornecedor[]> {
    const filtros: Array<Record<string, unknown>> = [];
    if (documentos.length > 0) filtros.push({ documento: { in: documentos } });
    if (idsAthos.length > 0) filtros.push({ idfornecedorAthos: { in: idsAthos } });
    if (filtros.length === 0) return [];
    return this.prisma.fornecedorRegistro.findMany({ where: { OR: filtros } });
  }

  /**
   * Cria ou completa o cadastro. Acha por documento, depois por id do Athos; cria se nenhum existir. Na
   * atualizacao so muda o que veio informado: texto vazio ou null LIMPA o campo, campo omitido nao e tocado.
   * Documento e id do Athos faltantes na linha achada sao preenchidos quando ninguem mais os usa.
   */
  async upsertCompletando(dados: DadosRegistro): Promise<RegistroFornecedor> {
    let documento: string | null = null;
    if (dados.documento !== undefined && dados.documento !== null && dados.documento.trim() !== "") {
      documento = normalizarDocumento(dados.documento);
      if (documento === null) throw invalido("VALOR_INVALIDO", "Documento invalido: informe CPF ou CNPJ.");
    }
    const idAthos = dados.idfornecedorAthos ?? null;
    const contatos: Record<string, string | null> = {};
    const whatsapp = validarWhatsapp(dados.whatsapp);
    const email = validarEmail(dados.email);
    const observacao = validarObservacao(dados.observacao);
    if (whatsapp !== undefined) contatos.whatsapp = whatsapp;
    if (email !== undefined) contatos.email = email;
    if (observacao !== undefined) contatos.observacao = observacao;

    const existente = await this.localizar({ documento, idfornecedorAthos: idAthos });
    if (!existente) {
      const nome = (dados.nome ?? "").trim();
      if (nome === "" || nome.length > NOME_MAX) {
        throw invalido("VALOR_INVALIDO", `Informe o nome do fornecedor (1 a ${NOME_MAX} caracteres).`);
      }
      try {
        return await this.prisma.fornecedorRegistro.create({
          data: {
            documento,
            idfornecedorAthos: idAthos,
            nome,
            origem: dados.origem ?? "manual",
            whatsapp: contatos.whatsapp ?? null,
            email: contatos.email ?? null,
            observacao: contatos.observacao ?? null,
          },
        });
      } catch (e) {
        // Corrida: outra requisicao criou a mesma linha entre o localizar e o create.
        if (!ehUnicaViolada(e)) throw e;
        const criada = await this.localizar({ documento, idfornecedorAthos: idAthos });
        if (!criada) throw e;
        return this.completar(criada, documento, idAthos, contatos, dados.nome);
      }
    }
    return this.completar(existente, documento, idAthos, contatos, dados.nome);
  }

  private async completar(
    existente: RegistroFornecedor,
    documento: string | null,
    idAthos: number | null,
    contatos: Record<string, string | null>,
    nome: string | null | undefined,
  ): Promise<RegistroFornecedor> {
    const data: Record<string, unknown> = { ...contatos };
    const nomeAparado = (nome ?? "").trim();
    if (nomeAparado !== "" && nomeAparado.length <= NOME_MAX) data.nome = nomeAparado;
    if (documento && !existente.documento) {
      const dono = await this.prisma.fornecedorRegistro.findUnique({ where: { documento } });
      if (!dono) data.documento = documento;
    }
    if (idAthos !== null && existente.idfornecedorAthos === null) {
      const dono = await this.prisma.fornecedorRegistro.findUnique({ where: { idfornecedorAthos: idAthos } });
      if (!dono) data.idfornecedorAthos = idAthos;
    }
    if (Object.keys(data).length === 0) return existente;
    return this.prisma.fornecedorRegistro.update({ where: { id: existente.id }, data });
  }

  /**
   * Atualiza so os contatos (WhatsApp, e-mail, observacao) de uma linha pelo id. Linha apagada nao e erro.
   * Valores ja validados pelo chamador; texto vazio ou null limpa, undefined nao toca.
   */
  async atualizarContatos(id: string, contatos: { whatsapp?: CampoContato; email?: CampoContato; observacao?: CampoContato }): Promise<void> {
    const data: Record<string, string | null> = {};
    if (contatos.whatsapp !== undefined) data.whatsapp = contatos.whatsapp;
    if (contatos.email !== undefined) data.email = contatos.email;
    if (contatos.observacao !== undefined) data.observacao = contatos.observacao;
    if (Object.keys(data).length === 0) return;
    await this.prisma.fornecedorRegistro.updateMany({ where: { id }, data });
  }
}
