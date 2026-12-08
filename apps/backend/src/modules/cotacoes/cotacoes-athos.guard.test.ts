/**
 * COT-12 (plano 61-18): o modulo de cotacoes NUNCA escreve no Athos de producao (que nao e read-only de fato:
 * o usuario de leitura tem INSERT em `orcamento`). Este teste varre TODOS os arquivos nao-teste do modulo, inclusive
 * os que planos posteriores acrescentarem, e falha ao achar import de servico de escrita do Athos, a flag de escrita,
 * import de "pg" ou SQL de escrita passado a uma chamada de query. As unicas dependencias permitidas do Athos sao
 * a leitura de AthosOrcamentoService, AthosComprasService e o que o proprio wiring exige (PERMITIDOS_ATHOS).
 */
import "reflect-metadata";

import * as fs from "fs";
import * as path from "path";

import { CotacaoFornecedoresController } from "./cotacao-fornecedores.controller";
import { CotacaoFornecedoresService } from "./cotacao-fornecedores.service";
import { CotacaoItensController } from "./cotacao-itens.controller";
import { CotacaoItensService } from "./cotacao-itens.service";
import { CotacaoLinkModule } from "./cotacao-link.module";
import { CotacaoEnvioModule } from "./cotacao-envio.module";
import { CotacaoPedidoModule } from "./cotacao-pedido.module";
import { CotacaoPrecosModule } from "./cotacao-precos.module";
import { CotacoesController } from "./cotacoes.controller";
import { CotacoesModule } from "./cotacoes.module";
import { CotacoesService } from "./cotacoes.service";
import { FornecedorRegistroService } from "./fornecedor-registro.service";
import { AthosModule } from "../integrations/athos/athos.module";

/**
 * Caminhos (depois de `integrations/athos/`, sem extensao) que um arquivo do modulo pode importar.
 * - athos-orcamento.service: so os metodos de LEITURA de produto (a escrita e barrada pelos tokens abaixo);
 * - athos-compras.service: leitura de compras e fornecedores (plano 61-02);
 * - athos.module: o wiring do CotacoesModule (a classe do modulo nao escreve nada; o que ela exporta e filtrado
 *   pelos tokens proibidos);
 * - dto/buscar-produtos-orcamento.dto: classe de validacao da query da busca de produtos (sem logica nem acesso).
 * athos-orcamento-calc.util NAO esta aqui de proposito: calculo de proposta nao e assunto da cotacao.
 */
export const PERMITIDOS_ATHOS: readonly string[] = [
  "athos-orcamento.service",
  "athos-compras.service",
  "athos.module",
  "dto/buscar-produtos-orcamento.dto",
];

/** Servicos, metodos e flags de escrita do Athos; qualquer mencao num arquivo nao-teste do modulo e violacao. */
export const TOKENS_PROIBIDOS: readonly string[] = [
  "criarOrcamento",
  "criarOrcamentoProposta",
  "exigirEscritaPropostaAtiva",
  "ATHOS_ORCAMENTO_ESCRITA",
  "PROPOSTA_ESCRITA_ATIVA",
  "AthosVendaService",
  "AthosContaReceberBaixaService",
  "AthosProdutoService",
  "AthosProdutoCompostoService",
  "AthosDefaultsService",
  "AthosListenerService",
  "AthosService",
];

const RAIZ_MODULO = __dirname;

/** Todos os .ts nao-teste do modulo, recursivamente (ignora *.test.ts e __fixtures__). */
function listarArquivosDoModulo(dir: string): string[] {
  const saida: string[] = [];
  for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entrada.name === "__fixtures__" || entrada.name === "node_modules") continue;
    const caminho = path.join(dir, entrada.name);
    if (entrada.isDirectory()) saida.push(...listarArquivosDoModulo(caminho));
    else if (entrada.name.endsWith(".ts") && !entrada.name.endsWith(".test.ts") && !entrada.name.endsWith(".d.ts")) saida.push(caminho);
  }
  return saida.sort();
}

/** Especificadores de import/require/import() do texto. */
function especificadores(texto: string): string[] {
  const achados: string[] = [];
  const padroes = [/\bfrom\s+["']([^"']+)["']/g, /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g, /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g, /^\s*import\s+["']([^"']+)["']/gm];
  for (const re of padroes) for (const m of texto.matchAll(re)) achados.push(m[1]);
  return achados;
}

/** Violacoes de um texto de fonte; cada item descreve a regra quebrada (sem trecho de codigo longo). */
export function acharViolacoes(texto: string): string[] {
  const v: string[] = [];
  for (const spec of especificadores(texto)) {
    const i = spec.indexOf("integrations/athos/");
    if (i >= 0) {
      const alvo = spec.slice(i + "integrations/athos/".length).replace(/\.(ts|js)$/, "");
      if (!PERMITIDOS_ATHOS.includes(alvo)) v.push(`import do Athos fora da lista permitida: ${spec}`);
    } else if (/(^|\/)integrations\/athos$/.test(spec)) {
      v.push(`import do Athos fora da lista permitida: ${spec}`);
    }
    if (spec === "pg" || spec.startsWith("pg/")) v.push(`import de pg: ${spec}`);
  }
  for (const token of TOKENS_PROIBIDOS) {
    if (new RegExp(`\\b${token}\\b`).test(texto)) v.push(`token proibido: ${token}`);
  }
  // SQL de escrita dentro de uma chamada de query (janela logo depois da chamada).
  const chamadas = /(\$queryRaw(?:Unsafe)?|\$executeRaw(?:Unsafe)?|Prisma\.sql|\.query)\b/g;
  const sqlEscrita = /\b(INSERT\s+INTO|DELETE\s+FROM|UPDATE\s+["\w.]+\s+SET)\b/i;
  for (const m of texto.matchAll(chamadas)) {
    const janela = texto.slice(m.index ?? 0, (m.index ?? 0) + 800);
    if (sqlEscrita.test(janela)) {
      v.push("SQL de escrita em chamada de query");
      break;
    }
  }
  return v;
}

describe("COT-12: o modulo de cotacoes nao escreve no Athos (plano 61-18)", () => {
  const arquivos = listarArquivosDoModulo(RAIZ_MODULO);

  it("varre os arquivos nao-teste do modulo (inclui dto/ e exclui testes e fixtures)", () => {
    const nomes = arquivos.map((a) => path.relative(RAIZ_MODULO, a).split(path.sep).join("/"));
    expect(nomes).toEqual(expect.arrayContaining(["cotacoes.service.ts", "cotacoes.module.ts", "cotacao-itens.service.ts", "cotacao-fornecedores.service.ts", "dto/cotacoes.dto.ts"]));
    expect(nomes.some((n) => n.endsWith(".test.ts"))).toBe(false);
    expect(nomes.some((n) => n.includes("__fixtures__"))).toBe(false);
  });

  it("nenhum arquivo do modulo tem violacao (import do Athos, token de escrita, pg ou SQL de escrita)", () => {
    const relatorio = arquivos
      .map((a) => ({ arquivo: path.relative(RAIZ_MODULO, a), violacoes: acharViolacoes(fs.readFileSync(a, "utf8")) }))
      .filter((r) => r.violacoes.length > 0);
    expect(relatorio).toEqual([]);
  });

  it("o scanner acusa texto ofensor sintetico e deixa passar texto limpo", () => {
    const ofensores: Array<[string, string]> = [
      ['import { AthosOrcamentoCalc } from "../integrations/athos/athos-orcamento-calc.util";', "athos-orcamento-calc.util"],
      ['import { AthosVendaService } from "../integrations/athos/athos-venda.service";', "athos-venda.service"],
      ["await this.athos.criarOrcamento(dto);", "criarOrcamento"],
      ["await this.athos.criarOrcamentoProposta(dto);", "criarOrcamentoProposta"],
      ["this.athos.exigirEscritaPropostaAtiva();", "exigirEscritaPropostaAtiva"],
      ['if (config.get("ATHOS_ORCAMENTO_ESCRITA") === "true") {}', "ATHOS_ORCAMENTO_ESCRITA"],
      ['if (process.env.PROPOSTA_ESCRITA_ATIVA) {}', "PROPOSTA_ESCRITA_ATIVA"],
      ["constructor(private readonly athos: AthosService) {}", "AthosService"],
      ["constructor(private readonly athos: AthosProdutoService) {}", "AthosProdutoService"],
      ["constructor(private readonly athos: AthosDefaultsService) {}", "AthosDefaultsService"],
      ["constructor(private readonly athos: AthosContaReceberBaixaService) {}", "AthosContaReceberBaixaService"],
      ['await this.pool.query(`INSERT INTO orcamento (idorcamento) VALUES (1)`);', "SQL de escrita"],
      ['await prisma.$queryRaw`DELETE FROM "Cotacao" WHERE id = ${id}`;', "SQL de escrita"],
      ['await prisma.$executeRaw(Prisma.sql`UPDATE "Cotacao" SET "status" = \'ABERTA\'`);', "SQL de escrita"],
    ];
    for (const [texto, esperado] of ofensores) {
      const achados = acharViolacoes(texto);
      expect([texto, achados.length > 0]).toEqual([texto, true]);
      expect(achados.join(" | ")).toContain(esperado);
    }

    const limpo = [
      'import { AthosOrcamentoService } from "../integrations/athos/athos-orcamento.service";',
      'import { AthosComprasService } from "../integrations/athos/athos-compras.service";',
      'import { AthosModule } from "../integrations/athos/athos.module";',
      'import { BuscarProdutosOrcamentoQueryDto } from "../integrations/athos/dto/buscar-produtos-orcamento.dto";',
      'const linhas = await tx.$queryRaw`SELECT nextval(\'"Cotacao_numeroCotacao_seq"\')::integer AS nextval`;',
      "await this.prisma.cotacao.updateMany({ where: { id }, data: { status: 'ABERTA' } });",
      "const p = await this.athosOrcamento.obterProdutoProposta(10);",
    ].join("\n");
    expect(acharViolacoes(limpo)).toEqual([]);
  });

  it("a lista permitida contem so leitura e wiring, e nao inclui servicos de escrita nem o calculo de proposta", () => {
    expect(PERMITIDOS_ATHOS).toEqual(expect.arrayContaining(["athos-orcamento.service", "athos-compras.service"]));
    expect(PERMITIDOS_ATHOS).not.toContain("athos-orcamento-calc.util");
    for (const permitido of PERMITIDOS_ATHOS) {
      for (const token of TOKENS_PROIBIDOS) {
        expect(permitido.toLowerCase()).not.toContain(token.toLowerCase());
      }
    }
    for (const proibido of ["athos.service", "athos-venda.service", "athos-produto.service", "athos-defaults.service", "athos-conta-receber-baixa.service", "athos-listener.service", "athos-produto-composto.service"]) {
      expect(PERMITIDOS_ATHOS).not.toContain(proibido);
    }
  });

  it("import de pg e acusado, em qualquer forma", () => {
    for (const texto of ['import { Pool } from "pg";', 'import pg from "pg"', 'const { Client } = require("pg");', 'const pg = await import("pg");', 'import { x } from "pg/lib/client";']) {
      expect(acharViolacoes(texto).join(" | ")).toContain("import de pg");
    }
    // "pg" como parte de outro nome nao e pg.
    expect(acharViolacoes('import { x } from "../pg-utils";')).toEqual([]);
  });

  it("CotacoesModule importa AthosModule e registra e exporta o que os modulos de feature reservados usam", () => {
    const meta = (chave: string): unknown[] => (Reflect.getMetadata(chave, CotacoesModule) as unknown[] | undefined) ?? [];
    expect(meta("imports")).toContain(AthosModule);
    expect(meta("controllers")).toEqual(expect.arrayContaining([CotacoesController, CotacaoItensController, CotacaoFornecedoresController]));
    expect(meta("providers")).toEqual(expect.arrayContaining([CotacoesService, CotacaoItensService, CotacaoFornecedoresService, FornecedorRegistroService]));
    expect(meta("exports")).toEqual(expect.arrayContaining([CotacoesService, CotacaoItensService, CotacaoFornecedoresService, FornecedorRegistroService]));
    // Sem ciclo: o modulo base nao importa nenhum dos modulos reservados.
    for (const reservado of [CotacaoLinkModule, CotacaoPedidoModule, CotacaoPrecosModule, CotacaoEnvioModule]) {
      expect(meta("imports")).not.toContain(reservado);
    }
  });
});
