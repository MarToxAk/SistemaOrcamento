import { Injectable, Logger } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { AthosComprasService } from "../integrations/athos/athos-compras.service";
import type { FornecedorAthos } from "../integrations/athos/athos-compras.service";
import { normalizarTelefone } from "../pesquisa/pesquisa-regras";
import { LIMITE_FORNECEDORES_COTACAO, codigoFornecedor } from "./cotacao-numero.util";
import { CotacaoError } from "./cotacoes.errors";
import type { AdicionarFornecedorDto, AtualizarFornecedorDto } from "./dto/cotacao-fornecedores.dto";
import {
  FornecedorRegistroService,
  normalizarDocumento,
  validarEmail,
  validarObservacao,
  validarWhatsapp,
} from "./fornecedor-registro.service";
import type { CampoContato, RegistroFornecedor } from "./fornecedor-registro.service";

/**
 * Fornecedores da cotacao (Fase 61, D-04, D-11 e D-12 lado dados).
 *
 * - Busca em tres fontes: cadastro proprio, Athos (somente leitura) e emitentes de NF-e recebidas da SEFAZ,
 *   fundidas pelo documento normalizado com prioridade cadastro, Athos, SEFAZ.
 * - Adicionar completa o cadastro proprio (WhatsApp, e-mail, observacao). NUNCA escreve no Athos (COT-12): so
 *   metodos de leitura de AthosComprasService sao usados.
 * - O fornecedor na cotacao guarda uma COPIA (snapshot) do nome e dos contatos; codigos F01, F02... vem do contador
 *   atomico Cotacao.contadorFornecedor e nunca sao reaproveitados (D-04).
 * - linkToken nunca sai deste servico: so linkAtivo e linkExpiraEm (T-61-24).
 *
 * Privacidade: nomes, documentos, e-mails e telefones nunca vao para o log; so contagens.
 */

const BUSCA_MIN = 2;
const BUSCA_LIMITE = 20;
const NOME_MAX = 200;
const STATUS_EDITAVEIS = new Set<string>(["RASCUNHO", "ABERTA"]);

export type OrigemBusca = "registro" | "athos" | "sefaz";

export interface FornecedorBuscaHit {
  origem: OrigemBusca;
  registroId?: string;
  idfornecedorAthos?: number;
  documento: string | null;
  nome: string;
  whatsapp: string | null;
  email: string | null;
  jaNoRegistro: boolean;
}

export interface FornecedorBuscaResultado {
  resultados: FornecedorBuscaHit[];
  /** true quando o Athos nao respondeu: o resultado traz so cadastro proprio e SEFAZ. */
  athosIndisponivel: boolean;
}

export interface CotacaoFornecedorDetalhe {
  id: string;
  codigo: string;
  registroId: string | null;
  idfornecedorAthos: number | null;
  documento: string | null;
  nome: string;
  whatsapp: string | null;
  email: string | null;
  observacao: string | null;
  linkAtivo: boolean;
  linkExpiraEm: string | null;
}

function valorInvalido(mensagem: string): CotacaoError {
  return new CotacaoError("VALOR_INVALIDO", mensagem, 422);
}

function nomeValido(valor: unknown): string {
  const nome = typeof valor === "string" ? valor.trim() : "";
  if (nome === "" || nome.length > NOME_MAX) throw valorInvalido(`Informe o nome do fornecedor (1 a ${NOME_MAX} caracteres).`);
  return nome;
}

function textoOuNull(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  const t = String(valor).trim();
  return t === "" ? null : t;
}

/** E-mail vindo do Athos como padrao: so entra se for um unico endereco valido; senao e descartado em silencio. */
function emailPadrao(valor: unknown): string | null {
  try {
    return (validarEmail(textoOuNull(valor)) as string | null | undefined) ?? null;
  } catch {
    return null;
  }
}

function paraDataIso(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  const d = valor instanceof Date ? valor : new Date(String(valor));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Copia explicita campo a campo: linkToken nunca atravessa este serializador. */
function serializarFornecedor(f: Record<string, any>, agora = new Date()): CotacaoFornecedorDetalhe {
  const expira = f.linkExpiraEm ? new Date(f.linkExpiraEm) : null;
  const linkAtivo =
    typeof f.linkToken === "string" &&
    f.linkToken !== "" &&
    !f.linkRevogadoEm &&
    (expira === null || expira.getTime() > agora.getTime());
  return {
    id: f.id,
    codigo: f.codigo,
    registroId: f.registroId ?? null,
    idfornecedorAthos: f.idfornecedorAthos ?? null,
    documento: f.documento ?? null,
    nome: f.nome,
    whatsapp: f.whatsapp ?? null,
    email: f.email ?? null,
    observacao: f.observacao ?? null,
    linkAtivo,
    linkExpiraEm: paraDataIso(f.linkExpiraEm),
  };
}

function hitDoRegistro(r: RegistroFornecedor): FornecedorBuscaHit {
  const hit: FornecedorBuscaHit = {
    origem: "registro",
    registroId: r.id,
    documento: r.documento ?? null,
    nome: r.nome,
    whatsapp: r.whatsapp ?? null,
    email: r.email ?? null,
    jaNoRegistro: true,
  };
  if (r.idfornecedorAthos !== null && r.idfornecedorAthos !== undefined) hit.idfornecedorAthos = r.idfornecedorAthos;
  return hit;
}

interface BaseFornecedor {
  origem: string;
  registroId: string | null;
  idfornecedorAthos: number | null;
  documento: string | null;
  nome: string;
  whatsappPadrao: string | null;
  emailPadrao: string | null;
}

@Injectable()
export class CotacaoFornecedoresService {
  private readonly logger = new Logger(CotacaoFornecedoresService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly athosCompras: AthosComprasService,
    private readonly registro: FornecedorRegistroService,
  ) {}

  private async carregarEditavel(cotacaoId: string): Promise<{ id: string; status: string }> {
    const cotacao = await this.prisma.cotacao.findUnique({ where: { id: cotacaoId }, select: { id: true, status: true } });
    if (!cotacao) throw new CotacaoError("COTACAO_NAO_ENCONTRADA", "Cotacao nao encontrada.", 404);
    if (!STATUS_EDITAVEIS.has(String(cotacao.status))) {
      throw new CotacaoError("COTACAO_NAO_EDITAVEL", "Esta cotacao nao pode mais ser alterada.", 409);
    }
    return cotacao;
  }

  private async carregarFornecedor(cotacaoId: string, fornecedorId: string): Promise<Record<string, any>> {
    const f = await this.prisma.cotacaoFornecedor.findFirst({ where: { id: fornecedorId, cotacaoId } });
    if (!f) throw new CotacaoError("FORNECEDOR_NAO_ENCONTRADO", "Fornecedor nao encontrado nesta cotacao.", 404);
    return f;
  }

  // -------------------------------------------------------------------------
  // Busca em tres fontes
  // -------------------------------------------------------------------------

  async buscar(q: string): Promise<FornecedorBuscaResultado> {
    const texto = String(q ?? "").trim();
    if (texto.length < BUSCA_MIN) throw valorInvalido("Informe ao menos 2 caracteres para buscar fornecedor.");

    const doc = texto.replace(/[^0-9A-Za-z]/g, "").toUpperCase();

    const delRegistro = await this.registro.buscar(texto, BUSCA_LIMITE);

    let athosLista: FornecedorAthos[] = [];
    let athosIndisponivel = false;
    try {
      athosLista = await this.athosCompras.buscarFornecedores(texto, BUSCA_LIMITE);
    } catch (e) {
      athosIndisponivel = true;
      // So o tipo do erro: a mensagem do driver pode conter dados do filtro.
      this.logger.warn(`Busca de fornecedores no Athos indisponivel (${e instanceof Error ? e.name : "erro"}).`);
    }

    const filtrosSefaz: Array<Record<string, unknown>> = [{ emitenteNome: { contains: texto, mode: "insensitive" } }];
    if (doc.length >= 3) filtrosSefaz.push({ emitenteDocumento: { contains: doc } });
    const notas: Array<{ emitenteDocumento: string | null; emitenteNome: string | null }> = await this.prisma.notaEntrada.findMany({
      where: {
        tipo: "nfe",
        // Somente producao: notas de homologacao (origem "sefaz-hom") nunca viram sugestao.
        origem: "sefaz",
        canceladaEm: null,
        emitenteDocumento: { not: null },
        OR: filtrosSefaz,
      },
      distinct: ["emitenteDocumento"],
      orderBy: { dataEmissao: "desc" },
      select: { emitenteDocumento: true, emitenteNome: true },
      take: BUSCA_LIMITE,
    });

    // Candidatos de Athos e SEFAZ, ja com documento normalizado.
    const candidatosAthos = athosLista.map((a) => ({
      idfornecedorAthos: a.idfornecedor,
      documento: normalizarDocumento(a.documento),
      nome: textoOuNull(a.nome) ?? "(sem nome)",
      whatsapp: normalizarTelefone(a.telefone),
      email: emailPadrao(a.email),
    }));
    const candidatosSefaz = notas
      .map((n) => ({ documento: normalizarDocumento(n.emitenteDocumento), nome: textoOuNull(n.emitenteNome) }))
      .filter((n): n is { documento: string; nome: string | null } => n.documento !== null);

    // Linhas do cadastro que correspondem a candidatos que o texto nao achou no proprio cadastro.
    const chavesDocumento = [
      ...candidatosAthos.map((c) => c.documento),
      ...candidatosSefaz.map((c) => c.documento),
    ].filter((d): d is string => d !== null);
    const chavesAthos = candidatosAthos.map((c) => c.idfornecedorAthos);
    const extras = await this.registro.buscarPorChaves([...new Set(chavesDocumento)], [...new Set(chavesAthos)]);

    const linhas = new Map<string, RegistroFornecedor>();
    for (const r of [...delRegistro, ...extras]) if (!linhas.has(r.id)) linhas.set(r.id, r);

    const documentosVistos = new Set<string>();
    const idsAthosVistos = new Set<number>();
    const resultados: FornecedorBuscaHit[] = [];
    const marcar = (documento: string | null, idAthos: number | null) => {
      if (documento) documentosVistos.add(documento);
      if (idAthos !== null) idsAthosVistos.add(idAthos);
    };

    for (const r of linhas.values()) {
      marcar(r.documento ?? null, r.idfornecedorAthos ?? null);
      resultados.push(hitDoRegistro(r));
    }
    for (const c of candidatosAthos) {
      if ((c.documento && documentosVistos.has(c.documento)) || idsAthosVistos.has(c.idfornecedorAthos)) continue;
      marcar(c.documento, c.idfornecedorAthos);
      resultados.push({
        origem: "athos",
        idfornecedorAthos: c.idfornecedorAthos,
        documento: c.documento,
        nome: c.nome,
        whatsapp: c.whatsapp,
        email: c.email,
        jaNoRegistro: false,
      });
    }
    for (const c of candidatosSefaz) {
      if (documentosVistos.has(c.documento)) continue;
      marcar(c.documento, null);
      resultados.push({
        origem: "sefaz",
        documento: c.documento,
        nome: c.nome ?? "(sem nome)",
        whatsapp: null,
        email: null,
        jaNoRegistro: false,
      });
    }

    const recortado = resultados.slice(0, BUSCA_LIMITE);
    this.logger.debug(`buscar fornecedores: ${recortado.length} resultado(s); athosIndisponivel=${athosIndisponivel}.`);
    return { resultados: recortado, athosIndisponivel };
  }

  // -------------------------------------------------------------------------
  // Adicionar, atualizar e remover
  // -------------------------------------------------------------------------

  /** Dados-base do fornecedor conforme a origem escolhida pelo operador. */
  private async resolverBase(dto: AdicionarFornecedorDto): Promise<BaseFornecedor> {
    switch (dto.origem) {
      case "athos": {
        if (dto.idfornecedorAthos === undefined || dto.idfornecedorAthos === null) {
          throw valorInvalido("Informe o fornecedor do Athos (idfornecedorAthos).");
        }
        const mapa = await this.athosCompras.obterFornecedores([dto.idfornecedorAthos]);
        const a = mapa.get(dto.idfornecedorAthos);
        if (!a) throw new CotacaoError("FORNECEDOR_NAO_ENCONTRADO", "Fornecedor nao encontrado no Athos.", 404);
        const nome = textoOuNull(a.nome) ?? textoOuNull(dto.nome);
        if (!nome) throw valorInvalido("O fornecedor do Athos esta sem nome: informe o nome.");
        return {
          origem: "athos",
          registroId: null,
          idfornecedorAthos: a.idfornecedor,
          documento: normalizarDocumento(a.documento),
          nome: nomeValido(nome),
          // Padroes: telefone que nao normaliza e e-mail invalido do Athos sao descartados em silencio.
          whatsappPadrao: normalizarTelefone(a.telefone),
          emailPadrao: emailPadrao(a.email),
        };
      }
      case "registro": {
        if (!dto.registroId) throw valorInvalido("Informe o fornecedor do cadastro (registroId).");
        const r = await this.registro.obter(dto.registroId);
        if (!r) throw new CotacaoError("FORNECEDOR_NAO_ENCONTRADO", "Fornecedor nao encontrado no cadastro.", 404);
        return {
          origem: "registro",
          registroId: r.id,
          idfornecedorAthos: r.idfornecedorAthos ?? null,
          documento: r.documento ?? null,
          nome: r.nome,
          whatsappPadrao: r.whatsapp ?? null,
          emailPadrao: r.email ?? null,
        };
      }
      case "sefaz": {
        const documento = normalizarDocumento(dto.documento);
        if (documento === null) throw valorInvalido("Documento invalido: informe o CPF ou CNPJ do emitente.");
        return {
          origem: "sefaz",
          registroId: null,
          idfornecedorAthos: null,
          documento,
          nome: nomeValido(dto.nome),
          whatsappPadrao: null,
          emailPadrao: null,
        };
      }
      case "manual": {
        let documento: string | null = null;
        if (dto.documento !== undefined && dto.documento !== null && dto.documento.trim() !== "") {
          documento = normalizarDocumento(dto.documento);
          if (documento === null) throw valorInvalido("Documento invalido: informe CPF ou CNPJ.");
        }
        return {
          origem: "manual",
          registroId: null,
          idfornecedorAthos: null,
          documento,
          nome: nomeValido(dto.nome),
          whatsappPadrao: null,
          emailPadrao: null,
        };
      }
      default:
        throw valorInvalido("Origem de fornecedor invalida.");
    }
  }

  private async jaNaCotacao(
    cliente: Pick<PrismaService, "cotacaoFornecedor">,
    cotacaoId: string,
    chaves: { documento: string | null; registroId: string | null; idfornecedorAthos: number | null },
  ): Promise<boolean> {
    const filtros: Array<Record<string, unknown>> = [];
    if (chaves.documento) filtros.push({ documento: chaves.documento });
    if (chaves.registroId) filtros.push({ registroId: chaves.registroId });
    if (chaves.idfornecedorAthos !== null) filtros.push({ idfornecedorAthos: chaves.idfornecedorAthos });
    if (filtros.length === 0) return false;
    return (await cliente.cotacaoFornecedor.findFirst({ where: { cotacaoId, OR: filtros }, select: { id: true } })) !== null;
  }

  private repetido(): CotacaoError {
    return new CotacaoError("FORNECEDOR_JA_NA_COTACAO", "Este fornecedor ja esta na cotacao.", 409);
  }

  private limite(): CotacaoError {
    return new CotacaoError("LIMITE_FORNECEDORES", `A cotacao aceita no maximo ${LIMITE_FORNECEDORES_COTACAO} fornecedores.`, 422);
  }

  async adicionar(cotacaoId: string, dto: AdicionarFornecedorDto): Promise<CotacaoFornecedorDetalhe> {
    await this.carregarEditavel(cotacaoId);

    // Contatos digitados pelo operador, validados antes de qualquer leitura externa ou escrita.
    const whatsappOperador = validarWhatsapp(dto.whatsapp);
    const emailOperador = validarEmail(dto.email);
    const observacaoOperador = validarObservacao(dto.observacao);

    if ((await this.prisma.cotacaoFornecedor.count({ where: { cotacaoId } })) >= LIMITE_FORNECEDORES_COTACAO) throw this.limite();

    const base = await this.resolverBase(dto);
    const existente = base.registroId
      ? await this.registro.obter(base.registroId)
      : await this.registro.localizar({ documento: base.documento, idfornecedorAthos: base.idfornecedorAthos });

    const chaves = {
      documento: base.documento ?? existente?.documento ?? null,
      registroId: existente?.id ?? null,
      idfornecedorAthos: base.idfornecedorAthos ?? existente?.idfornecedorAthos ?? null,
    };
    if (await this.jaNaCotacao(this.prisma, cotacaoId, chaves)) throw this.repetido();

    // Valor final de cada contato: operador, depois o que o cadastro ja lembra, depois o padrao da fonte.
    const escolher = (operador: CampoContato, doRegistro: string | null | undefined, padrao: string | null): string | null =>
      operador !== undefined ? operador : (doRegistro ?? padrao ?? null);
    const whatsapp = escolher(whatsappOperador, existente?.whatsapp, base.whatsappPadrao);
    const email = escolher(emailOperador, existente?.email, base.emailPadrao);
    const observacao = escolher(observacaoOperador, existente?.observacao, null);

    // Cadastro proprio: linha nova nasce com todos os valores; linha existente so recebe o que o operador digitou.
    const registro = await this.registro.upsertCompletando({
      documento: base.documento,
      idfornecedorAthos: base.idfornecedorAthos,
      nome: existente ? undefined : base.nome,
      origem: base.origem === "registro" ? "manual" : base.origem,
      whatsapp: existente ? whatsappOperador : whatsapp,
      email: existente ? emailOperador : email,
      observacao: existente ? observacaoOperador : observacao,
    });

    const criado = await this.prisma.$transaction(async (tx) => {
      // O UPDATE do contador trava a linha da cotacao: adicoes simultaneas se enfileiram (T-61-26).
      const { contadorFornecedor } = await tx.cotacao.update({
        where: { id: cotacaoId },
        data: { contadorFornecedor: { increment: 1 } },
        select: { contadorFornecedor: true },
      });
      if ((await tx.cotacaoFornecedor.count({ where: { cotacaoId } })) >= LIMITE_FORNECEDORES_COTACAO) throw this.limite();
      if (
        await this.jaNaCotacao(tx, cotacaoId, {
          documento: registro.documento ?? chaves.documento,
          registroId: registro.id,
          idfornecedorAthos: registro.idfornecedorAthos ?? chaves.idfornecedorAthos,
        })
      ) {
        throw this.repetido();
      }
      return tx.cotacaoFornecedor.create({
        data: {
          cotacaoId,
          codigo: codigoFornecedor(contadorFornecedor),
          registroId: registro.id,
          idfornecedorAthos: registro.idfornecedorAthos ?? chaves.idfornecedorAthos,
          documento: registro.documento ?? chaves.documento,
          nome: base.nome,
          whatsapp,
          email,
          observacao,
        },
      });
    });
    return serializarFornecedor(criado);
  }

  /** Edita o fornecedor na cotacao; contatos tambem vao para o cadastro quando ha vinculo. Nunca toca o Athos. */
  async atualizar(cotacaoId: string, fornecedorId: string, dto: AtualizarFornecedorDto): Promise<CotacaoFornecedorDetalhe> {
    await this.carregarEditavel(cotacaoId);
    const f = await this.carregarFornecedor(cotacaoId, fornecedorId);

    const contatos = {
      whatsapp: validarWhatsapp(dto.whatsapp),
      email: validarEmail(dto.email),
      observacao: validarObservacao(dto.observacao),
    };
    const data: Record<string, unknown> = {};
    if (dto.nome !== undefined) data.nome = nomeValido(dto.nome);
    for (const [campo, valor] of Object.entries(contatos)) if (valor !== undefined) data[campo] = valor;
    if (Object.keys(data).length === 0) throw valorInvalido("Informe ao menos um campo para atualizar.");

    const atualizado = await this.prisma.cotacaoFornecedor.update({ where: { id: f.id }, data });
    if (f.registroId) await this.registro.atualizarContatos(f.registroId, contatos);
    return serializarFornecedor(atualizado);
  }

  /** Remove o fornecedor e as respostas dele (cascata). O codigo removido nunca volta a ser usado. */
  async remover(cotacaoId: string, fornecedorId: string): Promise<{ removido: true; codigo: string }> {
    await this.carregarEditavel(cotacaoId);
    const f = await this.carregarFornecedor(cotacaoId, fornecedorId);
    await this.prisma.cotacaoFornecedor.delete({ where: { id: f.id } });
    return { removido: true, codigo: f.codigo };
  }
}
