import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { PrismaService } from "../../database/prisma.service";
import { carregarCertNfseNacional } from "./nfse-nacional-cert.util";
import { parseNfseXml } from "./nfse-xml-parser.util";

// ---------------------------------------------------------------------------
// Importacao das NFS-e do ADN (Fase 60): le a Distribuicao de DF-e do ambiente
// nacional desde o NSU 0 num cursor PROPRIO (DfeSincronizacao, fonte "adn-nfse"),
// separado do NfseDfeSync id=1 do servico legado, e grava como NfseEmitida
// (origem "adn") as notas em que somos PRESTADOR, inclusive as emitidas fora do
// sistema. O cursor so avanca depois que todos os documentos do lote foram
// gravados. `nfse-node` e ESM puro: import SEMPRE dinamico.
// ---------------------------------------------------------------------------
export const FONTE_ADN = "adn-nfse";
export const TAMANHO_MAXIMO_XML_BYTES = 5 * 1024 * 1024;

export interface ResumoImportacaoAdn {
  lotes: number;
  documentos: number;
  prestadorCriadas: number;
  prestadorAtualizadas: number;
  prestadorJaExistentes: number;
  invalidos: number;
  outrosDocumentos: number;
  ultimoNsu: number;
  parouPor: "E2220" | "SEM_DOCUMENTOS" | "LIMITE_LOTES" | "SEM_PROGRESSO";
}

@Injectable()
export class NfseAdnImportacaoService {
  private readonly logger = new Logger(NfseAdnImportacaoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private async criarCliente() {
    const { criarClienteSefin } = await import("nfse-node/cliente");
    const { certPem, keyPem, ambiente } = carregarCertNfseNacional(this.config);
    return criarClienteSefin({
      ambiente,
      certificado: { chavePrivadaPem: keyPem, certificadoPem: certPem },
      timeoutMs: 30_000,
    });
  }

  /** Tracer: processa UM lote do ADN a partir do cursor proprio. */
  async importar(): Promise<ResumoImportacaoAdn> {
    const { cnpjPrestador } = carregarCertNfseNacional(this.config);
    const alvo = cnpjPrestador.replace(/\D/g, "");
    const cliente = await this.criarCliente();

    const cursor = await this.prisma.dfeSincronizacao.findUnique({ where: { fonte: FONTE_ADN } });
    const cursorAtual = cursor ? Number(cursor.ultimoNsu) : 0;
    const proximoNsu = cursorAtual > 0 ? cursorAtual + 1 : 0;

    const resumo: ResumoImportacaoAdn = {
      lotes: 0,
      documentos: 0,
      prestadorCriadas: 0,
      prestadorAtualizadas: 0,
      prestadorJaExistentes: 0,
      invalidos: 0,
      outrosDocumentos: 0,
      ultimoNsu: cursorAtual,
      parouPor: "SEM_DOCUMENTOS",
    };

    const lote = await cliente.baixarDfe(proximoNsu, { cnpjConsulta: alvo });
    resumo.lotes++;
    const docs = lote?.documentos ?? [];

    for (const doc of docs) {
      resumo.documentos++;
      if (doc.tipoDocumento !== "NFSE" || !doc.xml) {
        resumo.outrosDocumentos++;
        continue;
      }
      const parsed = parseNfseXml(doc.xml);
      if (parsed.emitenteDocumento !== alvo) {
        resumo.outrosDocumentos++;
        continue;
      }
      if (!parsed.numeroNfse || parsed.valorServico == null) {
        resumo.invalidos++;
        continue;
      }
      await this.prisma.nfseEmitida.create({
        data: {
          origem: "adn",
          idclienteAthos: 0,
          numeroNfse: parsed.numeroNfse,
          chaveAcesso: parsed.chaveAcesso ?? doc.chaveAcesso ?? null,
          valorServico: parsed.valorServico,
          dataEmissao: parsed.dataEmissao ?? new Date(),
          xmlNacional: doc.xml,
          tomadorDocumento: parsed.tomadorDocumento,
          tomadorNome: parsed.tomadorNome,
        },
      });
      resumo.prestadorCriadas++;
    }

    // Cursor so depois de TODOS os documentos do lote gravados.
    const maiorNsu = docs.reduce((max, d) => Math.max(max, d.nsu ?? 0), 0);
    const novoCursor = lote?.ultimoNsu != null && lote.ultimoNsu > maiorNsu ? lote.ultimoNsu : maiorNsu;
    if (novoCursor > 0) {
      await this.prisma.dfeSincronizacao.upsert({
        where: { fonte: FONTE_ADN },
        create: { fonte: FONTE_ADN, ultimoNsu: BigInt(novoCursor) },
        update: { ultimoNsu: BigInt(novoCursor) },
      });
      resumo.ultimoNsu = novoCursor;
    }

    this.logger.log(
      `Importacao ADN: ${resumo.lotes} lote(s), ${resumo.documentos} documento(s), ${resumo.prestadorCriadas} criada(s)`,
    );
    return resumo;
  }
}
