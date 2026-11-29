/**
 * Fase 57 (plano 57-01): smoke tracer da assinatura digital com Chromium REAL.
 * Prova que o PDF oficial renderizado pelo Chromium aceita o placeholder/xref classico, e que o
 * `gerarOficial` entrega ao storage o buffer ja ASSINADO. Habilitado so com RUN_PUPPETEER_SMOKE=1
 * (precisa do Chromium do Puppeteer). Usa certificado gerado no teste, nunca o real.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QuotesPdfStorageService } from "../quotes/quotes-pdf-storage.service";
import { gerarCertificadoTeste, verificarAssinaturaPdf } from "./__fixtures__/certificado-teste";
import { PropostasPdfService } from "./propostas-pdf.service";
import { PdfSnapshotProposta, PropostaParaPdf } from "./propostas-pdf.util";

const TEMPLATE = readFileSync(path.resolve(__dirname, "../../../templates/proposta-institucional.hbs"), "utf-8");

const OID_SIGNING_CERT_V2 = "1.2.840.113549.1.9.16.2.47";
const OID_SIGNING_TIME = "1.2.840.113549.1.9.5";

/** Proposta numerada (Fase 56): P-0007, com um item avulso. */
function propostaNumerada(): PropostaParaPdf {
  return {
    numeroProposta: 7,
    enviadaEm: "2026-11-28T13:40:00Z",
    idorcamentoAthos: null,
    athosData: null,
    athosHora: null,
    clienteSnapshot: {
      razaoSocial: "MUNICIPIO DE TESTE",
      documento: "46639345000130",
      endereco: { logradouro: "Avenida Teste", numero: "1", bairro: "Centro", cidade: "Cidade Teste", uf: "SP", cep: "11630000" },
    },
    validadeDias: 1,
    prazoEntregaDias: 15,
    itens: [
      { sequencia: 1, idproduto: 1001, nome: "Produto do catalogo de teste", unidade: "UN", quantidade: "2", precoUnitario: "12.34" },
      { sequencia: 2, idproduto: null, nome: "Item avulso de teste", unidade: null, quantidade: "1", precoUnitario: "50.00" },
    ],
  };
}

const SNAPSHOT: PdfSnapshotProposta = {
  versao: 1,
  banco: {
    bancoNome: "Banco de Teste",
    agencia: "1234",
    conta: "56789-0",
    titular: "Empresa Teste Papelaria Ltda",
    documentoTitular: "00000000000191",
  },
  empresa: { nome: "Empresa Teste Papelaria Ltda", cnpj: "00.000.000/0001-91", endereco: "Rua de Teste, 10 - Cidade Teste/SP" },
  template: { origem: "EMPACOTADO", source: TEMPLATE },
};

const smoke = process.env.RUN_PUPPETEER_SMOKE === "1" ? describe : describe.skip;

smoke("assinatura digital do PDF oficial da proposta (smoke real com Chromium)", () => {
  jest.setTimeout(90000);

  function montar(valores: Record<string, string>): { service: PropostasPdfService; armazenados: Array<{ nome: string; buffer: Buffer }> } {
    const storage = new QuotesPdfStorageService({ get: () => undefined } as never, {} as never);
    const armazenados: Array<{ nome: string; buffer: Buffer }> = [];
    // Substitui SO o armazenamento: o render e o Chromium sao reais.
    storage.armazenarPdf = jest.fn(async (nome: string, buffer: Buffer) => {
      armazenados.push({ nome, buffer });
    }) as never;
    const config = { get: (k: string) => valores[k] };
    const service = new PropostasPdfService({} as never, config as never, storage, {} as never);
    return { service, armazenados };
  }

  it("flag ligada: o buffer guardado do PDF oficial numerado esta assinado em PAdES e verifica", async () => {
    const cert = gerarCertificadoTeste({ intermediarias: 1 });
    const { service, armazenados } = montar({
      PROPOSTA_ASSINATURA_ATIVA: "true",
      NFSE_NACIONAL_CERT_PEM: cert.certPem + cert.cadeiaPem,
      NFSE_NACIONAL_KEY_PEM: cert.keyPem,
    });

    const resultado = await service.gerarOficial(propostaNumerada(), SNAPSHOT);

    expect(resultado.assinado).toBe(true);
    expect(resultado.objectName).toBe("propostas/P-0007/Proposta-P-0007.pdf");
    expect(armazenados).toHaveLength(1);
    expect(armazenados[0].nome).toBe("propostas/P-0007/Proposta-P-0007.pdf");

    const pdf = armazenados[0].buffer;
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    const r = verificarAssinaturaPdf(pdf);
    expect(r.digestOk).toBe(true);
    expect(r.assinaturaOk).toBe(true);
    expect(r.cobreTudo).toBe(true);
    expect(r.numCerts).toBeGreaterThanOrEqual(2);
    expect(r.oids).toContain(OID_SIGNING_CERT_V2);
    expect(r.oids).not.toContain(OID_SIGNING_TIME);

    const texto = pdf.toString("latin1");
    expect(texto).toContain("/ETSI.CAdES.detached");
    expect(texto).toContain("/DocMDP");
    expect(texto).toContain("/Perms");
  });

  it("flag ausente: o buffer entregue ao storage nao e assinado e assinado=false", async () => {
    const cert = gerarCertificadoTeste({ intermediarias: 1 });
    const { service, armazenados } = montar({
      // par PEM presente, mas a flag nao esta ligada
      NFSE_NACIONAL_CERT_PEM: cert.certPem + cert.cadeiaPem,
      NFSE_NACIONAL_KEY_PEM: cert.keyPem,
    });

    const resultado = await service.gerarOficial(propostaNumerada(), SNAPSHOT);

    expect(resultado.assinado).toBe(false);
    expect(armazenados).toHaveLength(1);
    const pdf = armazenados[0].buffer;
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pdf.toString("latin1")).not.toContain("/ByteRange");
  });
});
