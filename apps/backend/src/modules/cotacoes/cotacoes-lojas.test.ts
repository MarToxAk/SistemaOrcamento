/**
 * D-01 / D-20 (plano 61-16): a MESMA imagem roda na papelaria e na loja Box. Este teste roda o mesmo fluxo (criar,
 * importar, aceitar, comparar, ultimos precos, canais, modelo CSV) com dois perfis e prova que a unica diferenca esta
 * no ambiente e nos dados, nunca no codigo:
 *   - papelaria: itens de NF-e presentes, canais configurados;
 *   - Box: sem itens de NF-e (loja sem certificado) e sem nenhuma variavel COTACAO_*.
 * Os dois perfis ficam em constantes no topo, para a diferenca ser visivel num lugar so. Tudo em memoria: nenhum
 * Athos, Chatwoot, SMTP ou banco real; o Athos e um stub que expoe SOMENTE leitura.
 */
import { Logger } from "@nestjs/common";

import { OrcamentoAthosError } from "../integrations/athos/athos-orcamento.service";
import type { UltimaCompraAthos } from "../integrations/athos/athos-compras.service";
import { NfeItensService } from "../integrations/nfse/nfe-itens.service";
import { criarPrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import type { PrismaCotacaoFake } from "./__fixtures__/prisma-cotacao.fake";
import { resolverCanais } from "./cotacao-canais.util";
import { CotacaoComparacaoService } from "./cotacao-comparacao.service";
import { CotacaoEnvioService } from "./cotacao-envio.service";
import { CotacaoImportacaoService } from "./cotacao-importacao.service";
import { CotacaoPrecosService } from "./cotacao-precos.service";
import { CotacaoRevisaoService } from "./cotacao-revisao.service";
import { CotacoesService } from "./cotacoes.service";

beforeAll(() => {
  Logger.overrideLogger(false);
});

// ---------------------------------------------------------------------------------------------------------------------
// Perfis: ambiente e dados. E o UNICO lugar onde papelaria e Box diferem.
// ---------------------------------------------------------------------------------------------------------------------

const SEGREDO_CHATWOOT = "TOKEN-CHATWOOT-SECRETO-61";
const SEGREDO_SMTP = "SENHA-SMTP-SECRETA-61";

/** Variaveis que as duas lojas sempre tem (o Chatwoot do cliente ja existe nas duas). */
const ENV_BASE: Record<string, string | undefined> = {
  CHATWOOT_BASE_URL: "https://chatwoot.exemplo.test",
  CHATWOOT_ACCOUNT_ID: "1",
  CHATWOOT_API_TOKEN: SEGREDO_CHATWOOT,
  CHATWOOT_AUTOMATION_INBOX_IDS: "1,21",
};

const ENV_PAPELARIA: Record<string, string | undefined> = {
  ...ENV_BASE,
  COTACAO_CHATWOOT_INBOX_ID: "9",
  COTACAO_SMTP_HOST: "smtp.exemplo.test",
  COTACAO_SMTP_PORT: "465",
  COTACAO_SMTP_USER: "comercial@exemplo.test",
  COTACAO_SMTP_PASS: SEGREDO_SMTP,
  COTACAO_SMTP_FROM: "comercial@exemplo.test",
};

const ENV_BOX: Record<string, string | undefined> = { ...ENV_BASE };

/** Linhas de NF-e que existem so na papelaria: a Box ainda nao tem certificado, logo nenhuma nota. */
const NFE_PAPELARIA = {
  nota: {
    tipo: "nfe",
    origem: "sefaz",
    xmlCompleto: true,
    chaveAcesso: "CH000000000000000000000000000000000000000061",
    numero: "4321",
    emitenteDocumento: "11222333000181",
    emitenteNome: "DISTRIBUIDORA ALFA LTDA",
    dataEmissao: new Date("2026-11-20T15:00:00Z"),
  },
  linha: { nItem: 1, cProd: "ABC-1", xProd: "PAPEL SULFITE A4 75G", qCom: "10.0000", vUnCom: "11.2000000000", vProd: "112.00", uCom: "RESMA", idprodutoAthos: 10 },
};

interface Perfil {
  nome: string;
  env: Record<string, string | undefined>;
  nfe: typeof NFE_PAPELARIA | null;
}

const PAPELARIA: Perfil = { nome: "papelaria", env: ENV_PAPELARIA, nfe: NFE_PAPELARIA };
const BOX: Perfil = { nome: "box", env: ENV_BOX, nfe: null };

/** Mesmo historico de compras do Athos nas duas lojas: o Athos e a fonte comum. */
const COMPRA_ATHOS: UltimaCompraAthos = {
  idproduto: 10,
  valorUnitario: "12.0000",
  unidade: "RESMA",
  idfornecedor: 5,
  fornecedorNome: "DISTRIBUIDORA ALFA LTDA",
  fornecedorDocumento: "11.222.333/0001-81",
  dataEmissao: "2026-11-10",
  identrada: 900,
  chaveAcesso: null,
  custoCadastrado: "8.5000",
};

// ---------------------------------------------------------------------------------------------------------------------
// Fluxo unico executado nos dois perfis
// ---------------------------------------------------------------------------------------------------------------------

function criarAthosSomenteLeitura(indisponivel = false) {
  const falha = () => Promise.reject(new OrcamentoAthosError("ATHOS_INDISPONIVEL" as never, "fora", 503));
  return {
    // Somente leitura: qualquer outro metodo nao existe e lancaria TypeError.
    ultimasCompras: jest.fn(async (_ids: number[]) => (indisponivel ? falha() : new Map([[10, COMPRA_ATHOS]]))),
    precosVenda: jest.fn(async (_ids: number[]) => (indisponivel ? falha() : new Map([[10, { preco: "19.9000", emPromocao: false }]]))),
  };
}

const CSV_CABECALHO = "cotacao;fornecedor;item;descricao;quantidade;unidade;preco_unitario;prazo_dias;observacao";

async function semearNfe(prisma: PrismaCotacaoFake, perfil: Perfil): Promise<void> {
  if (!perfil.nfe) return;
  const nota = await prisma.notaEntrada.create({ data: perfil.nfe.nota });
  await prisma.notaEntradaItem.create({ data: { notaEntradaId: nota.id, ...perfil.nfe.linha } });
}

async function executarLoja(perfil: Perfil, opcoes: { athosIndisponivel?: boolean } = {}) {
  const prisma = criarPrismaCotacaoFake();
  await semearNfe(prisma, perfil);
  const p = prisma as never;

  // 1) criar (numero pela sequence) e montar
  const cotacoes = new CotacoesService(p);
  const criada = await cotacoes.criar({ titulo: "Reposicao do mes" });
  const cotacaoId = criada.id;
  await prisma.cotacaoItem.create({
    data: { cotacaoId, codigo: "I01", sequencia: 1, nome: "Papel sulfite A4", quantidade: "10.000", unidade: "RESMA", idprodutoAthos: 10 },
  });
  await prisma.cotacaoItem.create({
    data: { cotacaoId, codigo: "I02", sequencia: 2, nome: "Item avulso sem Athos", quantidade: "5.000", unidade: "UN" },
  });
  await prisma.cotacaoFornecedor.create({ data: { cotacaoId, codigo: "F01", nome: "Alfa Papeis", whatsapp: "12998765432", email: "vendas@alfa.test" } });
  await prisma.cotacaoFornecedor.create({ data: { cotacaoId, codigo: "F02", nome: "Beta Distribuidora" } });
  const aberta = await cotacoes.abrir(cotacaoId);

  // 2) importar respostas por CSV (o importador e a revisao nao conhecem a loja)
  const importacao = new CotacaoImportacaoService(p);
  const numero = criada.numero;
  const texto = [
    CSV_CABECALHO,
    `${numero};F01;I01;x;10;RESMA;12,50;7;`,
    `${numero};F01;I02;x;5;UN;3,10;7;`,
    `${numero};F02;I01;x;10;RESMA;11,90;10;`,
    `${numero};F02;I02;x;5;UN;3,40;10;`,
  ].join("\n");
  const importado = await importacao.importar(cotacaoId, { tipo: "fornecedor", formato: "csv", arquivoNome: "respostas.csv", texto });

  // 3) aceitar e comparar
  const aceitas = await new CotacaoRevisaoService(p).aceitar(cotacaoId, { todasPendentes: true });
  const comparacao = await new CotacaoComparacaoService(p).obter(cotacaoId);

  // 4) ultimos precos: Athos (leitura) + NF-e (base local da loja)
  const athos = criarAthosSomenteLeitura(opcoes.athosIndisponivel === true);
  const nfeItens = new NfeItensService(p);
  const precos = await new CotacaoPrecosService(p, athos as never, nfeItens).ultimosPrecos(cotacaoId);

  // 5) canais de envio lidos do ambiente do perfil
  const colaborador = {} as never;
  const envio = new CotacaoEnvioService(
    p,
    { get: (k: string) => perfil.env[k] } as never,
    colaborador,
    colaborador,
    colaborador,
    colaborador,
    colaborador,
    colaborador,
    colaborador,
  );
  const canais = await envio.canais(cotacaoId);

  // 6) modelo CSV exportado
  const modelo = await importacao.gerarModeloCsv(cotacaoId);

  return { prisma, athos, aberta, importado, aceitas, comparacao, precos, canais, modelo, numero };
}

/** Comparacao sem o id da cotacao (uuid aleatorio por execucao). */
function comparacaoSemId(c: Awaited<ReturnType<typeof executarLoja>>["comparacao"]): unknown {
  return JSON.parse(JSON.stringify({ ...c, cotacao: { ...c.cotacao, id: "ID" } }));
}

// ---------------------------------------------------------------------------------------------------------------------

describe("D-01/D-20: papelaria versus Box, mesmo codigo (plano 61-16)", () => {
  describe("canais pelo ambiente", () => {
    it("papelaria: caixa dedicada fora da automacao e todo COTACAO_SMTP_* ativam os dois canais", () => {
      const canais = resolverCanais(ENV_PAPELARIA);
      expect(canais.chatwoot).toEqual({ ativo: true, inboxId: 9 });
      expect(canais.email).toMatchObject({ ativo: true, host: "smtp.exemplo.test", porta: 465 });
    });

    it("Box: com as variaveis do Chatwoot mas sem COTACAO_*, os dois canais ficam desligados com o nome da variavel", () => {
      const canais = resolverCanais(ENV_BOX);
      expect(canais.chatwoot).toMatchObject({ ativo: false });
      expect(canais.email).toMatchObject({ ativo: false });
      const wa = (canais.chatwoot as { motivo: string }).motivo;
      const em = (canais.email as { motivo: string }).motivo;
      expect(wa).toContain("COTACAO_CHATWOOT_INBOX_ID");
      for (const nome of ["COTACAO_SMTP_HOST", "COTACAO_SMTP_PORT", "COTACAO_SMTP_USER", "COTACAO_SMTP_PASS", "COTACAO_SMTP_FROM"]) {
        expect(em).toContain(nome);
      }
      // o motivo cita nomes, nunca valores
      for (const motivo of [wa, em]) {
        expect(motivo).not.toContain(SEGREDO_CHATWOOT);
        expect(motivo).not.toContain(SEGREDO_SMTP);
        expect(motivo).not.toContain("chatwoot.exemplo.test");
      }
    });

    it("a validade do link vale 7 dias quando a variavel nao existe, nas duas lojas", () => {
      expect(resolverCanais(ENV_PAPELARIA).validadeLinkDias).toBe(7);
      expect(resolverCanais(ENV_BOX).validadeLinkDias).toBe(7);
    });
  });

  describe("fluxo completo nos dois perfis", () => {
    it("papelaria: cria, importa, aceita e compara; canais ativos; ultimo preco vem da NF-e mais recente", async () => {
      const r = await executarLoja(PAPELARIA);
      expect(r.numero).toBe("C-0001");
      expect(r.aberta.status).toBe("ABERTA");
      expect(r.importado).toMatchObject({ linhasLidas: 4, linhasGravadas: 4, errosTotal: 0 });
      expect(r.aceitas).toEqual({ aceitas: 4 });
      expect(r.comparacao.pendentes).toBe(0);

      expect(r.canais.chatwoot.ativo).toBe(true);
      expect(r.canais.email.ativo).toBe(true);
      // nenhum segredo sai na resposta dos canais
      const bruto = JSON.stringify(r.canais);
      expect(bruto).not.toContain(SEGREDO_CHATWOOT);
      expect(bruto).not.toContain(SEGREDO_SMTP);

      const i01 = r.precos.itens.find((i) => i.itemCodigo === "I01");
      expect(i01?.ultimo).toMatchObject({ fonte: "nfe", dia: "2026-11-20", numeroNota: "4321" });
      expect(i01?.athos).toMatchObject({ preco: "12.0000" });
      expect(r.precos.cobertura.somenteAthos).toBe(false);
      expect(r.precos.cobertura.nfe.totalNfe).toBe(1);
      // o item avulso nao tem referencia em nenhuma fonte
      expect(r.precos.itens.find((i) => i.itemCodigo === "I02")?.semReferencia).toBe(true);
    });

    it("Box: cria, importa, aceita e compara igual; ultimo preco so do Athos com somenteAthos; os dois canais desligados com motivo", async () => {
      const r = await executarLoja(BOX);
      expect(r.numero).toBe("C-0001");
      expect(r.importado).toMatchObject({ linhasLidas: 4, linhasGravadas: 4, errosTotal: 0 });
      expect(r.aceitas).toEqual({ aceitas: 4 });

      const i01 = r.precos.itens.find((i) => i.itemCodigo === "I01");
      expect(i01?.ultimo).toMatchObject({ fonte: "athos", preco: "12.0000", dia: "2026-11-10" });
      expect(i01?.nfe).toBeNull();
      expect(r.precos.cobertura.somenteAthos).toBe(true);
      expect(r.precos.cobertura.nfe).toEqual({ totalNfe: 0, completas: 0, comItens: 0, semItens: 0 });
      expect(r.precos.cobertura.athosIndisponivel).toBe(false);

      expect(r.canais.chatwoot).toMatchObject({ ativo: false });
      expect(r.canais.email).toMatchObject({ ativo: false });
      expect((r.canais.chatwoot as { motivo: string }).motivo).toContain("COTACAO_CHATWOOT_INBOX_ID");
      expect((r.canais.email as { motivo: string }).motivo).toContain("COTACAO_SMTP_HOST");
    });

    it("Box com o Athos fora do ar: nao quebra, marca athosIndisponivel e fica sem referencia", async () => {
      const r = await executarLoja(BOX, { athosIndisponivel: true });
      expect(r.precos.cobertura.athosIndisponivel).toBe(true);
      expect(r.precos.itens.every((i) => i.semReferencia)).toBe(true);
      expect(r.comparacao.pendentes).toBe(0);
    });

    it("comparacao e modelo CSV sao identicos nos dois perfis para as mesmas respostas aceitas", async () => {
      const papelaria = await executarLoja(PAPELARIA);
      const box = await executarLoja(BOX);
      expect(comparacaoSemId(box.comparacao)).toEqual(comparacaoSemId(papelaria.comparacao));
      expect(box.modelo.nomeArquivo).toBe(papelaria.modelo.nomeArquivo);
      expect(box.modelo.conteudo.toString("utf8")).toBe(papelaria.modelo.conteudo.toString("utf8"));
      // a compra otimizada escolheu o menor preco aceito de cada item (11,90 e 3,10)
      const bruto = JSON.stringify(papelaria.comparacao.comparacao);
      expect(bruto).toContain("11.9");
      expect(bruto).toContain("3.1");
    });

    it("o fluxo inteiro nao escreve no Athos: o stub so teve chamadas de leitura", async () => {
      for (const perfil of [PAPELARIA, BOX]) {
        const r = await executarLoja(perfil);
        expect(Object.keys(r.athos).sort()).toEqual(["precosVenda", "ultimasCompras"]);
        expect(r.athos.ultimasCompras).toHaveBeenCalledTimes(1);
        expect(r.athos.precosVenda).toHaveBeenCalledTimes(1);
      }
    });

    it("a unica diferenca entre os perfis esta no ambiente e na NF-e: as chaves do resultado sao as mesmas", async () => {
      const papelaria = await executarLoja(PAPELARIA);
      const box = await executarLoja(BOX);
      expect(Object.keys(box.precos).sort()).toEqual(Object.keys(papelaria.precos).sort());
      expect(Object.keys(box.precos.cobertura).sort()).toEqual(Object.keys(papelaria.precos.cobertura).sort());
      expect(Object.keys(box.canais).sort()).toEqual(Object.keys(papelaria.canais).sort());
      expect(box.precos.itens.map((i) => i.itemCodigo)).toEqual(papelaria.precos.itens.map((i) => i.itemCodigo));
    });
  });
});
