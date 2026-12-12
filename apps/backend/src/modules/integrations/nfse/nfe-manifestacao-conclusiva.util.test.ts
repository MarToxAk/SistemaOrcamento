/**
 * Quick 261212-cmy: funcoes puras da Manifestacao conclusiva do destinatario (210200, 210220, 210240).
 * Sem rede e sem certificado real: certificado descartavel gerado em memoria.
 */
import "reflect-metadata";

import { SignedXml } from "xml-crypto";

import { gerarCertificadoTeste } from "../../propostas/__fixtures__/certificado-teste";
import { assinarEvento } from "./nfe-manifestacao.util";
import {
  EVENTOS_CONCLUSIVOS,
  JUSTIFICATIVA_MAX,
  JUSTIFICATIVA_MIN,
  TIPOS_MANIFESTACAO,
  avaliarElegibilidade,
  extrairProtocoloEvento,
  idEventoManifestacao,
  montarEventoManifestacao,
  normalizarJustificativa,
  sanearTextoSefaz,
  textoErroSefaz,
  validarJustificativa,
  type ContextoManifestacao,
  type NotaParaManifestar,
  type TipoManifestacao,
} from "./nfe-manifestacao-conclusiva.util";

const ALVO = "62391927000157";
const CHAVE = "35260856096886000173550010000005731763559432";
const DH = "2026-12-03T10:05:09-03:00";
const JUST = "Mercadoria não recebida";

const cert = gerarCertificadoTeste({ autoassinado: true });

function evento(tipo: TipoManifestacao, extra: Record<string, unknown> = {}) {
  return montarEventoManifestacao({
    tipo,
    chave: CHAVE,
    cnpj: ALVO,
    tpAmb: 2,
    dhEvento: DH,
    idLote: "1234567890",
    ...(tipo === "nao_realizada" ? { justificativa: JUST } : {}),
    ...extra,
  });
}

function verificar(xmlAssinado: string, certPem: string): boolean {
  const m = /<Signature[\s\S]*<\/Signature>/.exec(xmlAssinado);
  if (!m) return false;
  const v = new SignedXml({ publicCert: certPem });
  v.loadSignature(m[0]);
  try {
    return v.checkSignature(xmlAssinado);
  } catch {
    return false;
  }
}

describe("EVENTOS_CONCLUSIVOS", () => {
  it("tem exatamente tres eventos, sem a ciencia 210210", () => {
    expect(Object.keys(EVENTOS_CONCLUSIVOS).sort()).toEqual(["confirmacao", "desconhecimento", "nao_realizada"]);
    expect([...TIPOS_MANIFESTACAO]).toEqual(["confirmacao", "desconhecimento", "nao_realizada"]);
    expect(EVENTOS_CONCLUSIVOS.confirmacao).toEqual({ tpEvento: "210200", descEvento: "Confirmacao da Operacao", exigeJustificativa: false });
    expect(EVENTOS_CONCLUSIVOS.desconhecimento).toEqual({
      tpEvento: "210220",
      descEvento: "Desconhecimento da Operacao",
      exigeJustificativa: false,
    });
    expect(EVENTOS_CONCLUSIVOS.nao_realizada).toEqual({ tpEvento: "210240", descEvento: "Operacao nao Realizada", exigeJustificativa: true });
    expect(Object.values(EVENTOS_CONCLUSIVOS).some((e) => e.tpEvento === "210210")).toBe(false);
  });

  it("limites da justificativa: 15 a 255", () => {
    expect(JUSTIFICATIVA_MIN).toBe(15);
    expect(JUSTIFICATIVA_MAX).toBe(255);
  });
});

describe("montarEventoManifestacao", () => {
  for (const [tipo, cod, desc] of [
    ["confirmacao", "210200", "Confirmacao da Operacao"],
    ["desconhecimento", "210220", "Desconhecimento da Operacao"],
  ] as const) {
    it(`${tipo}: envEvento com ${cod} e detEvento so com descEvento`, () => {
      const xml = evento(tipo);
      expect(xml).toContain('<envEvento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00">');
      expect(xml).toContain("<idLote>1234567890</idLote>");
      expect(xml).toContain('<evento versao="1.00">');
      expect(xml).toContain(`<infEvento Id="ID${cod}${CHAVE}01">`);
      expect(xml).toContain("<cOrgao>91</cOrgao>");
      expect(xml).toContain("<tpAmb>2</tpAmb>");
      expect(xml).toContain(`<CNPJ>${ALVO}</CNPJ>`);
      expect(xml).toContain(`<chNFe>${CHAVE}</chNFe>`);
      expect(xml).toContain(`<dhEvento>${DH}</dhEvento>`);
      expect(xml).toContain(`<tpEvento>${cod}</tpEvento>`);
      expect(xml).toContain("<nSeqEvento>1</nSeqEvento>");
      expect(xml).toContain("<verEvento>1.00</verEvento>");
      expect(xml).toContain(`<detEvento versao="1.00"><descEvento>${desc}</descEvento></detEvento>`);
      expect(xml).not.toContain("xJust");
      expect(xml.match(/<tpEvento>(\d+)<\/tpEvento>/g)).toEqual([`<tpEvento>${cod}</tpEvento>`]);
    });
  }

  it("nao_realizada: xJust normalizado e escapado depois do descEvento", () => {
    const xml = evento("nao_realizada", { justificativa: "Mercadoria não recebida & devolvida" });
    expect(xml).toContain("<tpEvento>210240</tpEvento>");
    expect(xml).toContain(
      '<detEvento versao="1.00"><descEvento>Operacao nao Realizada</descEvento><xJust>Mercadoria nao recebida &amp; devolvida</xJust></detEvento>',
    );
  });

  it("nao_realizada: escapa menor, maior e aspas", () => {
    const xml = evento("nao_realizada", { justificativa: `Entrega <errada> "recusada" d'ontem ok` });
    expect(xml).toContain("<xJust>Entrega &lt;errada&gt; &quot;recusada&quot; d&apos;ontem ok</xJust>");
    expect(xml).not.toMatch(/<xJust>[^<]*<errada/);
  });

  it("tpAmb 1 e 2 sao gravados como informados", () => {
    expect(evento("confirmacao", { tpAmb: 1 })).toContain("<tpAmb>1</tpAmb>");
    expect(evento("confirmacao", { tpAmb: 1 })).not.toContain("<tpAmb>2</tpAmb>");
  });

  it("lanca para justificativa ausente, curta, longa ou fora de lugar", () => {
    expect(() => evento("nao_realizada", { justificativa: undefined })).toThrow();
    expect(() => evento("nao_realizada", { justificativa: "a".repeat(14) })).toThrow();
    expect(() => evento("nao_realizada", { justificativa: "a".repeat(256) })).toThrow();
    expect(() => evento("confirmacao", { justificativa: "Mercadoria não recebida" })).toThrow();
    expect(() => evento("desconhecimento", { justificativa: "Mercadoria não recebida" })).toThrow();
  });

  it("lanca para tipo, chave, cnpj, tpAmb, idLote e dhEvento invalidos", () => {
    const base = { tipo: "confirmacao" as const, chave: CHAVE, cnpj: ALVO, tpAmb: 2 as const, dhEvento: DH, idLote: "1" };
    for (const tipo of ["ciencia", "__proto__", "", "toString"]) {
      expect(() => montarEventoManifestacao({ ...base, tipo: tipo as never })).toThrow();
    }
    expect(() => montarEventoManifestacao({ ...base, chave: CHAVE.slice(1) })).toThrow();
    expect(() => montarEventoManifestacao({ ...base, chave: CHAVE + "1" })).toThrow();
    expect(() => montarEventoManifestacao({ ...base, chave: "A".repeat(44) })).toThrow();
    expect(() => montarEventoManifestacao({ ...base, cnpj: "62.391.927/0001-57" })).toThrow();
    expect(() => montarEventoManifestacao({ ...base, cnpj: "123" })).toThrow();
    expect(() => montarEventoManifestacao({ ...base, tpAmb: 3 as never })).toThrow();
    expect(() => montarEventoManifestacao({ ...base, idLote: "<x/>" })).toThrow();
    expect(() => montarEventoManifestacao({ ...base, dhEvento: "ontem</dhEvento>" })).toThrow();
  });

  it("idEventoManifestacao segue ID + tpEvento + chave + 01", () => {
    expect(idEventoManifestacao("nao_realizada", CHAVE)).toBe(`ID210240${CHAVE}01`);
  });
});

describe("normalizarJustificativa / validarJustificativa", () => {
  it("tira acentos, troca nao imprimiveis por espaco, colapsa e apara", () => {
    expect(normalizarJustificativa("Mercadoria não recebida")).toBe("Mercadoria nao recebida");
    expect(normalizarJustificativa("  a\tb\nc  😀  d  ")).toBe("a b c d");
    expect(normalizarJustificativa("ação\u0007x")).toBe("acao x");
    expect(normalizarJustificativa(123 as never)).toBe("");
    expect(normalizarJustificativa(undefined)).toBe("");
    expect(normalizarJustificativa(null)).toBe("");
  });

  it("valida de 15 a 255 caracteres DEPOIS de normalizar", () => {
    const ok = validarJustificativa("Mercadoria não recebida");
    expect(ok).toEqual({ ok: true, texto: "Mercadoria nao recebida" });
    expect(validarJustificativa("a".repeat(15)).ok).toBe(true);
    expect(validarJustificativa("a".repeat(255)).ok).toBe(true);
    for (const t of ["a".repeat(14), "a".repeat(256), "", "   abc   ", `${" ".repeat(10)}${"a".repeat(10)}${"😀".repeat(10)}`]) {
      const r = validarJustificativa(t);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.mensagem).toMatch(/15 a 255 caracteres/);
    }
    expect(validarJustificativa(42).ok).toBe(false);
  });
});

describe("assinarEvento aplicado ao evento conclusivo", () => {
  const assinado = assinarEvento(evento("nao_realizada"), cert.certPem, cert.keyPem);

  it("assina e a Reference aponta para o novo Id", () => {
    expect(verificar(assinado, cert.certPem)).toBe(true);
    expect(assinado).toContain(`Reference URI="#ID210240${CHAVE}01"`);
  });

  it("um byte alterado no infEvento quebra a assinatura", () => {
    const adulterado = assinado.replace(`<CNPJ>${ALVO}</CNPJ>`, "<CNPJ>62391927000158</CNPJ>");
    expect(adulterado).not.toBe(assinado);
    expect(verificar(adulterado, cert.certPem)).toBe(false);
  });
});

function soapRet(eventos: Array<{ chave: string; nProt?: string }>, prefixo = "") {
  const p = prefixo ? `${prefixo}:` : "";
  const evs = eventos
    .map(
      (e) =>
        `<${p}retEvento versao="1.00"><${p}infEvento><${p}cStat>135</${p}cStat><${p}chNFe>${e.chave}</${p}chNFe>` +
        (e.nProt === undefined ? "" : `<${p}nProt>${e.nProt}</${p}nProt>`) +
        `</${p}infEvento></${p}retEvento>`,
    )
    .join("");
  return `<soap:Envelope><soap:Body><${p}retEnvEvento><${p}cStat>128</${p}cStat>${evs}</${p}retEnvEvento></soap:Body></soap:Envelope>`;
}

describe("extrairProtocoloEvento", () => {
  it("devolve o nProt do retEvento da chave, com ou sem prefixo", () => {
    expect(extrairProtocoloEvento(soapRet([{ chave: CHAVE, nProt: "891260000012345" }]), CHAVE)).toBe("891260000012345");
    expect(extrairProtocoloEvento(soapRet([{ chave: CHAVE, nProt: "891260000012345" }], "ns"), CHAVE)).toBe("891260000012345");
    const duas = soapRet([
      { chave: "1".repeat(44), nProt: "111111111111111" },
      { chave: CHAVE, nProt: "222222222222222" },
    ]);
    expect(extrairProtocoloEvento(duas, CHAVE)).toBe("222222222222222");
  });

  it("null para ausente, formato errado, vazio ou lixo, sem lancar", () => {
    expect(extrairProtocoloEvento(soapRet([{ chave: CHAVE }]), CHAVE)).toBeNull();
    expect(extrairProtocoloEvento(soapRet([{ chave: CHAVE, nProt: "123" }]), CHAVE)).toBeNull();
    expect(extrairProtocoloEvento(soapRet([{ chave: CHAVE, nProt: "89126000001234a" }]), CHAVE)).toBeNull();
    expect(extrairProtocoloEvento(soapRet([{ chave: "2".repeat(44), nProt: "891260000012345" }]), CHAVE)).toBeNull();
    expect(extrairProtocoloEvento("", CHAVE)).toBeNull();
    expect(extrairProtocoloEvento("lixo <<<", CHAVE)).toBeNull();
    expect(extrairProtocoloEvento(undefined, CHAVE)).toBeNull();
    expect(extrairProtocoloEvento(42, CHAVE)).toBeNull();
  });
});

describe("sanearTextoSefaz / textoErroSefaz", () => {
  it("corta a partir do cabecalho PEM e remove controles", () => {
    expect(sanearTextoSefaz("Rejeicao\n x -----BEGIN PRIVATE KEY----- AAAA")).toBe("Rejeicao  x");
    expect(sanearTextoSefaz("a\u0000b\u007fc")).toBe("a b c");
    expect(sanearTextoSefaz(null)).toBe("");
  });

  it("monta 'cStat N: motivo' com no maximo 200 caracteres", () => {
    expect(textoErroSefaz(489, "CNPJ invalido")).toBe("cStat 489: CNPJ invalido");
    const longo = textoErroSefaz(489, `${"x".repeat(400)}-----BEGIN PRIVATE KEY-----`);
    expect(longo.length).toBe(200);
    expect(longo).not.toContain("PRIVATE");
  });
});

describe("avaliarElegibilidade", () => {
  const AGORA = new Date("2026-12-12T15:00:00.000Z");
  const ctx: ContextoManifestacao = {
    disponivel: true,
    motivoIndisponivel: "",
    origemAmbiente: "sefaz",
    cnpjProprio: ALVO,
    agora: AGORA,
  };
  const nota = (extra: Partial<NotaParaManifestar> = {}): NotaParaManifestar => ({
    tipo: "nfe",
    origem: "sefaz",
    chaveAcesso: CHAVE,
    cancelada: false,
    manifestacaoStatus: null,
    atualizadoEm: new Date(AGORA.getTime() - 60 * 60 * 1000),
    ...extra,
  });

  it("uma NF-e normal em producao e permitida", () => {
    expect(avaliarElegibilidade(nota(), ctx)).toEqual({ permitida: true, codigo: "ok", motivo: "" });
  });

  it("NFS-e e cancelada sao bloqueadas", () => {
    expect(avaliarElegibilidade(nota({ tipo: "nfse" }), ctx)).toMatchObject({ permitida: false, codigo: "nao_nfe" });
    expect(avaliarElegibilidade(nota({ cancelada: true }), ctx)).toMatchObject({ permitida: false, codigo: "cancelada" });
  });

  it("registrada bloqueia mesmo com a loja indisponivel", () => {
    const r = avaliarElegibilidade(nota({ manifestacaoStatus: "registrada" }), { ...ctx, disponivel: false, motivoIndisponivel: "off" });
    expect(r).toMatchObject({ permitida: false, codigo: "registrada" });
  });

  it("enviando bloqueia so se o envio e recente (5 minutos)", () => {
    const recente = nota({ manifestacaoStatus: "enviando", atualizadoEm: new Date(AGORA.getTime() - 4 * 60 * 1000) });
    const vencido = nota({ manifestacaoStatus: "enviando", atualizadoEm: new Date(AGORA.getTime() - 6 * 60 * 1000) });
    expect(avaliarElegibilidade(recente, ctx)).toMatchObject({ permitida: false, codigo: "enviando" });
    expect(avaliarElegibilidade(vencido, ctx)).toMatchObject({ permitida: true });
    expect(avaliarElegibilidade(nota({ manifestacaoStatus: "erro" }), ctx)).toMatchObject({ permitida: true });
  });

  it("loja indisponivel bloqueia com o motivo do contexto", () => {
    const r = avaliarElegibilidade(nota(), { ...ctx, disponivel: false, motivoIndisponivel: "Sem certificado." });
    expect(r).toEqual({ permitida: false, codigo: "indisponivel", motivo: "Sem certificado." });
  });

  it("origem de outro ambiente bloqueia nas duas direcoes", () => {
    expect(avaliarElegibilidade(nota({ origem: "sefaz-hom" }), ctx)).toMatchObject({ permitida: false, codigo: "outro_ambiente" });
    expect(avaliarElegibilidade(nota({ origem: "sefaz" }), { ...ctx, origemAmbiente: "sefaz-hom" })).toMatchObject({
      permitida: false,
      codigo: "outro_ambiente",
    });
    expect(avaliarElegibilidade(nota({ origem: "sefaz-hom" }), { ...ctx, origemAmbiente: "sefaz-hom" })).toMatchObject({ permitida: true });
  });

  it("chave invalida e chave da propria empresa bloqueiam", () => {
    expect(avaliarElegibilidade(nota({ chaveAcesso: "123" }), ctx)).toMatchObject({ permitida: false, codigo: "chave_invalida" });
    const propria = `352608${ALVO}55001${"0".repeat(9)}1${"0".repeat(8)}2`;
    expect(propria.length).toBe(44);
    expect(avaliarElegibilidade(nota({ chaveAcesso: propria }), ctx)).toMatchObject({ permitida: false, codigo: "propria_empresa" });
  });

  it("todo bloqueio traz codigo e motivo em portugues", () => {
    const casos = [
      avaliarElegibilidade(nota({ tipo: "nfse" }), ctx),
      avaliarElegibilidade(nota({ cancelada: true }), ctx),
      avaliarElegibilidade(nota({ manifestacaoStatus: "registrada" }), ctx),
      avaliarElegibilidade(nota({ origem: "sefaz-hom" }), ctx),
      avaliarElegibilidade(nota({ chaveAcesso: "x" }), ctx),
    ];
    for (const c of casos) {
      expect(c.permitida).toBe(false);
      expect(c.codigo).not.toBe("ok");
      expect(c.motivo.length).toBeGreaterThan(5);
    }
    expect(casos[0].motivo).toBe("A manifestação do destinatário só vale para NF-e.");
    expect(casos[1].motivo).toBe("Nota cancelada: não é possível manifestar.");
  });
});
