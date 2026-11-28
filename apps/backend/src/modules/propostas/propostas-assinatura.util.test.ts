import { createPrivateKey } from "node:crypto";

import { carregarParPemNfseNacional } from "../integrations/nfse/nfse-nacional-cert.util";
import { gerarCertificadoTeste, criarPdfSimples, verificarAssinaturaPdf } from "./__fixtures__/certificado-teste";
import { CadesPemSigner, PERFIS, assinarPdf, separarCertificadosPem } from "./propostas-assinatura.util";

const OID_SIGNING_CERT_V2 = "1.2.840.113549.1.9.16.2.47";
const OID_SIGNING_TIME = "1.2.840.113549.1.9.5";

jest.setTimeout(60000);

describe("tracer: assinatura ponta a ponta", () => {
  it("par PEM da NFS-e -> signer CAdES -> PDF assinado em PAdES verificavel (digest, RSA, cadeia, DocMDP)", async () => {
    const cert = gerarCertificadoTeste({ intermediarias: 1 });
    const valores: Record<string, string> = {
      // como o PEM da NFS-e: folha + cadeia no mesmo texto
      NFSE_NACIONAL_CERT_PEM: cert.certPem + cert.cadeiaPem,
      NFSE_NACIONAL_KEY_PEM: cert.keyPem,
    };
    const config = { get: (k: string) => valores[k] };

    const par = carregarParPemNfseNacional(config as never);
    expect(par).not.toBeNull();

    const chave = createPrivateKey(par!.keyPem);
    const certificados = separarCertificadosPem(par!.certPem);
    const signer = new CadesPemSigner(chave, certificados, PERFIS.padrao.politica ?? undefined);

    const pdf = await criarPdfSimples(2);
    const assinado = await assinarPdf(pdf, signer, PERFIS.padrao, {
      empresa: "EMPRESA TESTE LTDA",
      cnpj: "00.000.000/0001-91",
      motivo: "Proposta comercial P-0001",
      quando: new Date("2026-11-28T15:07:00Z"),
    });

    const r = verificarAssinaturaPdf(assinado);
    expect(r.digestOk).toBe(true);
    expect(r.assinaturaOk).toBe(true);
    expect(r.cobreTudo).toBe(true);
    expect(r.numCerts).toBe(2);
    expect(r.oids).toContain(OID_SIGNING_CERT_V2);
    expect(r.oids).not.toContain(OID_SIGNING_TIME);

    const texto = assinado.toString("latin1");
    expect(texto).toContain("/ETSI.CAdES.detached");
    expect(texto).toContain("/DocMDP");
    expect(texto).toContain("/Perms");
  });
});
