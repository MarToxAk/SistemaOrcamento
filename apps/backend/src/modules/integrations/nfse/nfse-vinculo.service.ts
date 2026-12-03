import { ConflictException, Injectable, Logger, NotFoundException } from "@nestjs/common";

import { PrismaService } from "../../database/prisma.service";
import { AthosService } from "../athos/athos.service";
import { TituloCandidato, classificarVinculo } from "./nfse-vinculo.util";

// ---------------------------------------------------------------------------
// Vinculo das NFS-e importadas do ADN (origem "adn") com titulos do Contas a Receber (Fase 60).
// O Athos e SOMENTE LEITURA aqui: so buscarClientesPorDocumentos, buscarTitulosClienteContasReceber
// e buscarNomesClientes sao chamados. A regra de decisao e pura (nfse-vinculo.util.ts). Todo vinculo
// automatico deixa uma linha de auditoria (status "automatica") e pode ser desfeito. Logs so com
// contagens: nunca nomes, documentos ou valores.
// ---------------------------------------------------------------------------

const LIMITE_PADRAO_NOTAS = 200;
const LIMITE_LISTA = 200;
const DIAS_NOTAS_RECENTES = 60;
const DIAS_AUTOMATICAS_LISTA = 30;
const MS_DIA = 24 * 60 * 60 * 1000;

export type StatusListaVinculo = "pendente" | "automatica";

export interface ResumoVinculo {
  avaliadas: number;
  vinculadas: number;
  sugestoes: number;
  clientesIdentificados: number;
  semCliente: number;
  erros: number;
}

export interface ItemSugestaoVinculo {
  id: number;
  status: string;
  motivo: string;
  criadoEm: string;
  idclienteAthos: number;
  nomeCliente: string;
  nota: {
    id: number;
    numero: string | null;
    valor: number;
    dataEmissao: string | null;
    tomadorNome: string | null;
    tomadorDocumento: string | null;
  };
  titulo: { idcontareceber: number; valor: number; vencimento: string | null };
}

function soDigitos(valor: string | null | undefined): string {
  return String(valor ?? "").replace(/\D/g, "");
}

function mensagem(err: unknown): string {
  return (err instanceof Error ? err.message : String(err)).slice(0, 200);
}

@Injectable()
export class NfseVinculoService {
  private readonly logger = new Logger(NfseVinculoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly athos: AthosService,
  ) {}

  async processarPendentes(opcoes: { limite?: number } = {}): Promise<ResumoVinculo> {
    const limite = Math.max(1, Math.min(opcoes.limite ?? LIMITE_PADRAO_NOTAS, LIMITE_PADRAO_NOTAS));
    const resumo: ResumoVinculo = {
      avaliadas: 0,
      vinculadas: 0,
      sugestoes: 0,
      clientesIdentificados: 0,
      semCliente: 0,
      erros: 0,
    };
    const agora = new Date();
    const recentes = new Date(agora.getTime() - DIAS_NOTAS_RECENTES * MS_DIA);

    const notas = await this.prisma.nfseEmitida.findMany({
      where: {
        origem: "adn",
        canceladaEm: null,
        titulos: { none: {} },
        OR: [{ vinculoVerificadoEm: null }, { dataEmissao: { gte: recentes } }],
      },
      orderBy: { dataEmissao: "desc" },
      take: limite,
    });
    if (notas.length === 0) return resumo;

    // Clientes por documento: UMA chamada em lote para todas as notas sem cliente.
    const documentos = notas
      .filter((n) => !(n.idclienteAthos > 0))
      .map((n) => soDigitos(n.tomadorDocumento))
      .filter((d) => d.length === 11 || d.length === 14);
    const clientesPorDocumento = new Map<string, Set<number>>();
    if (documentos.length > 0) {
      try {
        const linhas = await this.athos.buscarClientesPorDocumentos(documentos);
        for (const { documento, idcliente } of linhas) {
          const conjunto = clientesPorDocumento.get(documento) ?? new Set<number>();
          conjunto.add(idcliente);
          clientesPorDocumento.set(documento, conjunto);
        }
      } catch (err) {
        resumo.erros++;
        this.logger.warn(`Vinculo NFS-e: falha ao consultar clientes no Athos (${mensagem(err)})`);
        return resumo;
      }
    }

    const cacheTitulos = new Map<number, TituloCandidato[]>();

    for (const nota of notas) {
      const jaTinhaCliente = nota.idclienteAthos > 0;
      const clientes: number[] = jaTinhaCliente
        ? [nota.idclienteAthos]
        : [...(clientesPorDocumento.get(soDigitos(nota.tomadorDocumento)) ?? [])];
      const clienteUnicoNovo = !jaTinhaCliente && clientes.length === 1 ? clientes[0] : null;

      try {
        if (clientes.length === 0) {
          resumo.semCliente++;
          await this.prisma.nfseEmitida.update({ where: { id: nota.id }, data: { vinculoVerificadoEm: agora } });
          resumo.avaliadas++;
          continue;
        }

        const candidatos: TituloCandidato[] = [];
        for (const idcliente of clientes) {
          let titulos = cacheTitulos.get(idcliente);
          if (!titulos) {
            const brutos = await this.athos.buscarTitulosClienteContasReceber(idcliente);
            titulos = brutos.map((t) => ({
              idcontareceber: t.idcontareceber,
              idcliente,
              valor: t.valor,
              datavencimento: t.datavencimento,
              dataemissao: t.dataemissao,
            }));
            cacheTitulos.set(idcliente, titulos);
          }
          candidatos.push(...titulos);
        }

        // Tira titulos que ja tem nota e pares (nota, titulo) ja registrados em qualquer status.
        const vinculados = candidatos.length
          ? await this.prisma.nfseEmitidaTitulo.findMany({
              where: { idcontareceber: { in: candidatos.map((c) => c.idcontareceber) } },
            })
          : [];
        const idsVinculados = new Set(vinculados.map((v) => v.idcontareceber));
        const registrados = await this.prisma.nfseSugestaoVinculo.findMany({ where: { nfseEmitidaId: nota.id } });
        const idsRegistrados = new Set(registrados.map((r) => r.idcontareceber));
        const livres = candidatos.filter(
          (c) => !idsVinculados.has(c.idcontareceber) && !idsRegistrados.has(c.idcontareceber),
        );

        const decisao = classificarVinculo(
          { valor: Number(nota.valorServico), dataEmissao: nota.dataEmissao },
          clientes,
          livres,
        );

        const dadosNota: { vinculoVerificadoEm: Date; idclienteAthos?: number } = { vinculoVerificadoEm: agora };
        if (clienteUnicoNovo !== null) dadosNota.idclienteAthos = clienteUnicoNovo;

        if (decisao.tipo === "automatico") {
          const t = decisao.titulo;
          const vinculou = await this.prisma.$transaction(async (tx) => {
            const ocupado = await tx.nfseEmitidaTitulo.findFirst({ where: { idcontareceber: t.idcontareceber } });
            if (ocupado) {
              await tx.nfseEmitida.update({ where: { id: nota.id }, data: dadosNota });
              return false;
            }
            await tx.nfseEmitidaTitulo.create({
              data: { nfseEmitidaId: nota.id, idcontareceber: t.idcontareceber, valor: t.valor },
            });
            await tx.nfseSugestaoVinculo.create({
              data: {
                nfseEmitidaId: nota.id,
                idcontareceber: t.idcontareceber,
                idclienteAthos: t.idcliente,
                valorTitulo: t.valor,
                vencimentoTitulo: t.datavencimento || null,
                motivo: "unico",
                status: "automatica",
                resolvidoEm: agora,
              },
            });
            await tx.nfseEmitida.update({
              where: { id: nota.id },
              data: { ...dadosNota, idclienteAthos: nota.idclienteAthos > 0 ? undefined : t.idcliente },
            });
            return true;
          });
          if (vinculou) resumo.vinculadas++;
          if (clienteUnicoNovo !== null) resumo.clientesIdentificados++;
        } else {
          if (decisao.tipo === "sugestoes") {
            const criadas = await this.prisma.nfseSugestaoVinculo.createMany({
              data: decisao.titulos.map((t) => ({
                nfseEmitidaId: nota.id,
                idcontareceber: t.idcontareceber,
                idclienteAthos: t.idcliente,
                valorTitulo: t.valor,
                vencimentoTitulo: t.datavencimento || null,
                motivo: decisao.motivo,
                status: "pendente",
              })),
              skipDuplicates: true,
            });
            resumo.sugestoes += typeof criadas?.count === "number" ? criadas.count : decisao.titulos.length;
          }
          await this.prisma.nfseEmitida.update({ where: { id: nota.id }, data: dadosNota });
          if (clienteUnicoNovo !== null) resumo.clientesIdentificados++;
        }
        resumo.avaliadas++;
      } catch (err) {
        // Falha do Athos (ou do banco): para o laco; as notas restantes NAO sao marcadas como verificadas.
        resumo.erros++;
        this.logger.warn(`Vinculo NFS-e: avaliacao interrompida (${mensagem(err)})`);
        break;
      }
    }

    this.logger.log(
      `Vinculo NFS-e: avaliadas=${resumo.avaliadas} vinculadas=${resumo.vinculadas} sugestoes=${resumo.sugestoes} semCliente=${resumo.semCliente} erros=${resumo.erros}`,
    );
    return resumo;
  }

  async listar(status: StatusListaVinculo): Promise<{ itens: ItemSugestaoVinculo[] }> {
    const where =
      status === "automatica"
        ? { status, criadoEm: { gte: new Date(Date.now() - DIAS_AUTOMATICAS_LISTA * MS_DIA) } }
        : { status };
    const sugestoes = await this.prisma.nfseSugestaoVinculo.findMany({
      where,
      orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
      take: LIMITE_LISTA,
    });
    if (sugestoes.length === 0) return { itens: [] };

    const notas = await this.prisma.nfseEmitida.findMany({
      where: { id: { in: [...new Set(sugestoes.map((s) => s.nfseEmitidaId))] } },
    });
    const notaPorId = new Map(notas.map((n) => [n.id, n]));

    const nomes = new Map<number, string>();
    try {
      const idsClientes = [...new Set(sugestoes.map((s) => s.idclienteAthos).filter((i) => i > 0))];
      if (idsClientes.length > 0) {
        for (const { idcliente, nome_cliente } of await this.athos.buscarNomesClientes(idsClientes)) {
          nomes.set(idcliente, nome_cliente);
        }
      }
    } catch (err) {
      this.logger.warn(`Vinculo NFS-e: nomes de clientes indisponiveis (${mensagem(err)})`);
    }

    const itens: ItemSugestaoVinculo[] = [];
    for (const s of sugestoes) {
      const nota = notaPorId.get(s.nfseEmitidaId);
      if (!nota) continue;
      itens.push({
        id: s.id,
        status: s.status,
        motivo: s.motivo,
        criadoEm: s.criadoEm.toISOString(),
        idclienteAthos: s.idclienteAthos,
        nomeCliente: nomes.get(s.idclienteAthos) ?? "",
        nota: {
          id: nota.id,
          numero: nota.numeroNfse ?? null,
          valor: Number(nota.valorServico),
          dataEmissao: nota.dataEmissao ? nota.dataEmissao.toISOString() : null,
          tomadorNome: nota.tomadorNome ?? null,
          tomadorDocumento: nota.tomadorDocumento ?? null,
        },
        titulo: {
          idcontareceber: s.idcontareceber,
          valor: Number(s.valorTitulo),
          vencimento: s.vencimentoTitulo ?? null,
        },
      });
    }
    return { itens };
  }

  async confirmar(id: number): Promise<void> {
    const sugestao = await this.prisma.nfseSugestaoVinculo.findUnique({ where: { id } });
    if (!sugestao) throw new NotFoundException("Sugestão de vínculo não encontrada.");
    if (sugestao.status !== "pendente") throw new ConflictException("Esta sugestão já foi resolvida.");

    const nota = await this.prisma.nfseEmitida.findUnique({ where: { id: sugestao.nfseEmitidaId } });
    if (!nota) throw new ConflictException("A nota desta sugestão não existe mais.");
    if (nota.canceladaEm) throw new ConflictException("A nota foi cancelada e não pode ser vinculada.");

    const agora = new Date();
    await this.prisma.$transaction(async (tx) => {
      const ocupado = await tx.nfseEmitidaTitulo.findFirst({ where: { idcontareceber: sugestao.idcontareceber } });
      if (ocupado) throw new ConflictException("Este título já está vinculado a uma nota.");

      const marcada = await tx.nfseSugestaoVinculo.updateMany({
        where: { id, status: "pendente" },
        data: { status: "confirmada", resolvidoEm: agora },
      });
      if (marcada.count === 0) throw new ConflictException("Esta sugestão já foi resolvida.");

      await tx.nfseEmitidaTitulo.create({
        data: { nfseEmitidaId: nota.id, idcontareceber: sugestao.idcontareceber, valor: sugestao.valorTitulo },
      });
      if (!(nota.idclienteAthos > 0)) {
        await tx.nfseEmitida.update({ where: { id: nota.id }, data: { idclienteAthos: sugestao.idclienteAthos } });
      }
      await tx.nfseSugestaoVinculo.updateMany({
        where: { idcontareceber: sugestao.idcontareceber, status: "pendente", id: { not: id } },
        data: { status: "obsoleta", resolvidoEm: agora },
      });
    });
  }

  async rejeitar(id: number): Promise<void> {
    const r = await this.prisma.nfseSugestaoVinculo.updateMany({
      where: { id, status: "pendente" },
      data: { status: "rejeitada", resolvidoEm: new Date() },
    });
    if (r.count > 0) return;
    const existe = await this.prisma.nfseSugestaoVinculo.findUnique({ where: { id } });
    if (!existe) throw new NotFoundException("Sugestão de vínculo não encontrada.");
    throw new ConflictException("Esta sugestão já foi resolvida.");
  }

  async desfazer(id: number): Promise<void> {
    const sugestao = await this.prisma.nfseSugestaoVinculo.findUnique({ where: { id } });
    if (!sugestao) throw new NotFoundException("Sugestão de vínculo não encontrada.");
    if (sugestao.status !== "automatica" && sugestao.status !== "confirmada") {
      throw new ConflictException("Só é possível desfazer vínculos automáticos ou confirmados.");
    }
    await this.prisma.$transaction(async (tx) => {
      const marcada = await tx.nfseSugestaoVinculo.updateMany({
        where: { id, status: { in: ["automatica", "confirmada"] } },
        data: { status: "desfeita", resolvidoEm: new Date() },
      });
      if (marcada.count === 0) throw new ConflictException("Este vínculo já foi desfeito.");
      await tx.nfseEmitidaTitulo.deleteMany({
        where: { nfseEmitidaId: sugestao.nfseEmitidaId, idcontareceber: sugestao.idcontareceber },
      });
    });
  }
}
