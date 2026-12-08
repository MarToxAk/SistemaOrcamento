/**
 * COT-12 (plano 61-16): varreduras estaticas entre planos sobre TODOS os arquivos nao-teste do modulo de cotacoes,
 * inclusive os que planos posteriores acrescentarem. Provam quatro propriedades que nenhum teste unitario enxerga:
 *   1. todo controller e admin-only, exceto o do link publico do fornecedor, que e a unica porta publica (2 rotas);
 *   2. nenhuma chamada de log recebe nome, documento, telefone, e-mail, link ou token de fornecedor;
 *   3. nenhum ponto flutuante toca dinheiro (parse de float e casas fixas fora de Decimal);
 *   4. o guard de escrita no Athos (61-18) e o lint de SQL (61-02) continuam existindo.
 *
 * Reexecucao nominal dos guards irmaos (cada um tem seu proprio arquivo de teste):
 *   npm --prefix apps/backend run test -- cotacoes-athos.guard --no-coverage      (plano 61-18)
 *   npm --prefix apps/backend run test -- athos-compras.sql --no-coverage         (plano 61-02)
 */
import * as fs from "fs";
import * as path from "path";

const RAIZ_MODULO = __dirname;
const RAIZ_ATHOS = path.resolve(__dirname, "../integrations/athos");

/** Unico controller que pode ser publico, e o prefixo exato das duas rotas dele. */
export const CONTROLLER_PUBLICO = "cotacao-link.public.controller.ts";
export const PREFIXO_PUBLICO = "cotacao/publica";

/** Palavras que nao podem aparecer como codigo (identificador ou propriedade) dentro de uma chamada de log. */
export const IDENTIFICADORES_PROIBIDOS_NO_LOG: readonly string[] = [
  "nome",
  "documento",
  "whatsapp",
  "telefone",
  "email",
  "token",
  "linkToken",
  "url",
  "link",
];

/**
 * Usos de `.toFixed(` fora de Decimal que o plano revisou e aceitou. Cada entrada precisa continuar existindo no
 * arquivo (o teste acusa entrada velha) e nenhuma delas formata dinheiro para gravar ou exibir.
 */
export const TOFIXED_REVISADOS: ReadonlyArray<{ arquivo: string; trecho: string; motivo: string }> = [
  {
    arquivo: "cotacao-casamento.service.ts",
    trecho: "(valor as { toFixed(n: number): string }).toFixed(casas)",
    motivo: "o proprio Decimal do Prisma, detectado por duck typing (so chega aqui se o objeto tem toFixed)",
  },
  {
    arquivo: "cotacao-planilha.util.ts",
    trecho: "Number(p.numero.toFixed(4)) !== p.numero",
    motivo: "so detecta mais de 4 casas numa celula numerica do xlsx (recusa a linha); o valor gravado e o texto original",
  },
  {
    arquivo: "cotacao-mensagem.util.ts",
    trecho: "valor.toFixed(3).replace",
    motivo: "quantidade (nao dinheiro) em notacao cientifica na mensagem ao fornecedor",
  },
];

// ---------------------------------------------------------------------------------------------------------------------
// Ajudantes
// ---------------------------------------------------------------------------------------------------------------------

/** Todos os .ts nao-teste do modulo, recursivamente (ignora *.test.ts, *.d.ts, __fixtures__ e node_modules). */
function listarArquivosDoModulo(dir: string): string[] {
  const saida: string[] = [];
  for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entrada.name === "__fixtures__" || entrada.name === "node_modules") continue;
    const caminho = path.join(dir, entrada.name);
    if (entrada.isDirectory()) saida.push(...listarArquivosDoModulo(caminho));
    else if (entrada.name.endsWith(".ts") && !entrada.name.endsWith(".test.ts") && !entrada.name.endsWith(".d.ts")) {
      saida.push(caminho);
    }
  }
  return saida.sort();
}

function nomeRelativo(arquivo: string): string {
  return path.relative(RAIZ_MODULO, arquivo).split(path.sep).join("/");
}

/** Remove comentarios de bloco e de linha (sem tocar em "//" dentro de texto entre aspas ou crases). */
export function semComentarios(texto: string): string {
  let saida = "";
  let i = 0;
  let aspa: string | null = null;
  while (i < texto.length) {
    const c = texto[i];
    const d = texto[i + 1];
    if (aspa) {
      saida += c;
      if (c === "\\") {
        saida += d ?? "";
        i += 2;
        continue;
      }
      if (c === aspa) aspa = null;
      i += 1;
      continue;
    }
    if (c === "/" && d === "*") {
      const fim = texto.indexOf("*/", i + 2);
      i = fim < 0 ? texto.length : fim + 2;
      continue;
    }
    if (c === "/" && d === "/") {
      const fim = texto.indexOf("\n", i);
      i = fim < 0 ? texto.length : fim;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") aspa = c;
    saida += c;
    i += 1;
  }
  return saida;
}

/**
 * Parte "codigo" de um trecho de chamada: descarta o texto literal de strings e de crases (que e mensagem fixa)
 * e mantem tudo que e expressao: o que esta fora de aspas e o conteudo de `${...}`.
 */
export function somenteCodigo(trecho: string): string {
  let saida = "";
  const pilha: Array<"codigo" | "crase" | "chave"> = ["codigo"];
  let aspa: string | null = null;
  let i = 0;
  while (i < trecho.length) {
    const c = trecho[i];
    const topo = pilha[pilha.length - 1];
    if (aspa) {
      if (c === "\\") i += 2;
      else {
        if (c === aspa) aspa = null;
        i += 1;
      }
      continue;
    }
    if (topo === "crase") {
      if (c === "\\") i += 2;
      else if (c === "`") {
        pilha.pop();
        i += 1;
      } else if (c === "$" && trecho[i + 1] === "{") {
        pilha.push("chave");
        saida += " ";
        i += 2;
      } else i += 1;
      continue;
    }
    // codigo ou chave de ${...}
    if (c === "`") {
      pilha.push("crase");
      i += 1;
    } else if (c === '"' || c === "'") {
      aspa = c;
      i += 1;
    } else if (c === "{" && topo === "chave") {
      pilha.push("chave");
      saida += c;
      i += 1;
    } else if (c === "}" && topo === "chave") {
      pilha.pop();
      saida += " ";
      i += 1;
    } else {
      saida += c;
      i += 1;
    }
  }
  return saida;
}

/** Texto de cada chamada `logger.log|warn|error|debug|verbose( ... )`, do parentese de abertura ao de fechamento. */
export function chamadasDeLog(texto: string): string[] {
  const achados: string[] = [];
  const inicio = /\blogger\s*\.\s*(?:log|warn|error|debug|verbose)\s*\(/gi;
  for (const m of texto.matchAll(inicio)) {
    const abre = (m.index ?? 0) + m[0].length;
    let profundidade = 1;
    let aspa: string | null = null;
    const pilha: Array<"crase" | "chave"> = [];
    let i = abre;
    while (i < texto.length && profundidade > 0) {
      const c = texto[i];
      const topo = pilha[pilha.length - 1];
      if (aspa) {
        if (c === "\\") i += 1;
        else if (c === aspa) aspa = null;
      } else if (topo === "crase") {
        if (c === "\\") i += 1;
        else if (c === "`") pilha.pop();
        else if (c === "$" && texto[i + 1] === "{") {
          pilha.push("chave");
          i += 1;
        }
      } else if (c === "`") pilha.push("crase");
      else if (c === '"' || c === "'") aspa = c;
      else if (topo === "chave" && c === "{") pilha.push("chave");
      else if (topo === "chave" && c === "}") pilha.pop();
      else if (!topo && c === "(") profundidade += 1;
      else if (!topo && c === ")") profundidade -= 1;
      i += 1;
    }
    achados.push(texto.slice(abre, i - 1));
  }
  return achados;
}

/** Identificadores proibidos presentes como CODIGO (nao como texto de mensagem) nas chamadas de log do texto. */
export function violacoesDeLog(texto: string): string[] {
  const v: string[] = [];
  for (const chamada of chamadasDeLog(semComentarios(texto))) {
    const codigo = somenteCodigo(chamada);
    for (const palavra of IDENTIFICADORES_PROIBIDOS_NO_LOG) {
      if (new RegExp(`\\b${palavra}\\b`, "i").test(codigo)) v.push(`log recebe "${palavra}"`);
    }
  }
  return v;
}

/** Dinheiro em ponto flutuante: parse de float e casas fixas fora de Decimal (fora as excecoes revisadas). */
export function violacoesDeDinheiro(texto: string, arquivo = ""): string[] {
  const v: string[] = [];
  const limpo = semComentarios(texto);
  if (/\bparseFloat\s*\(/.test(limpo) || /\bNumber\s*\.\s*parseFloat\b/.test(limpo)) v.push("parseFloat");
  if (/\bNumber\s*\((?:[^()]|\([^()]*\))*\)\s*\.toFixed\s*\(/.test(limpo)) v.push("Number(...).toFixed");
  for (const linha of limpo.split("\n")) {
    if (!/\.toFixed\s*\(/.test(linha)) continue;
    if (/Decimal/.test(linha)) continue;
    const revisado = TOFIXED_REVISADOS.some((r) => r.arquivo === arquivo && linha.includes(r.trecho));
    if (!revisado && !/\bNumber\s*\((?:[^()]|\([^()]*\))*\)\s*\.toFixed\s*\(/.test(linha)) {
      v.push(`toFixed fora de Decimal: ${linha.trim().slice(0, 80)}`);
    }
  }
  return v;
}

/** Decoradores de rota HTTP (Get, Post, Patch, Put, Delete, All) de um controller. */
export function decoradoresDeRota(texto: string): Array<{ metodo: string; caminho: string }> {
  const rotas: Array<{ metodo: string; caminho: string }> = [];
  for (const m of semComentarios(texto).matchAll(/^\s*@(Get|Post|Patch|Put|Delete|All|Head|Options)\(\s*(?:["'`]([^"'`]*)["'`])?\s*\)/gm)) {
    rotas.push({ metodo: m[1], caminho: m[2] ?? "" });
  }
  return rotas;
}

/** Texto dos decoradores de classe: tudo entre o ultimo `}` anterior e `export class`. */
function decoradoresDeClasse(texto: string): string {
  const limpo = semComentarios(texto);
  const i = limpo.search(/^export\s+class\s/m);
  if (i < 0) return "";
  const antes = limpo.slice(0, i);
  const corte = Math.max(antes.lastIndexOf(";\n"), antes.lastIndexOf("}\n"));
  return antes.slice(corte < 0 ? 0 : corte);
}

// ---------------------------------------------------------------------------------------------------------------------
// Suites
// ---------------------------------------------------------------------------------------------------------------------

describe("COT-12: controllers do modulo de cotacoes (plano 61-16)", () => {
  const arquivos = listarArquivosDoModulo(RAIZ_MODULO);
  const controllers = arquivos.filter((a) => a.endsWith(".controller.ts"));

  it("varre os nove controllers esperados", () => {
    expect(controllers.map(nomeRelativo)).toEqual([
      "cotacao-envio.controller.ts",
      "cotacao-fornecedores.controller.ts",
      "cotacao-importacao.controller.ts",
      "cotacao-itens.controller.ts",
      "cotacao-link.admin.controller.ts",
      "cotacao-link.public.controller.ts",
      "cotacao-pedido.controller.ts",
      "cotacao-precos.controller.ts",
      "cotacoes.controller.ts",
    ]);
  });

  it("todo controller, exceto o do link publico, tem @AdminOnly() de classe e nenhum @Public()", () => {
    const fora = controllers
      .filter((a) => path.basename(a) !== CONTROLLER_PUBLICO)
      .filter((a) => {
        const decoradores = decoradoresDeClasse(fs.readFileSync(a, "utf8"));
        return !decoradores.includes("@AdminOnly()") || /@Public\s*\(/.test(decoradores);
      })
      .map(nomeRelativo);
    expect(fora).toEqual([]);
  });

  it("o controller do link publico tem @Public(), nao tem @AdminOnly() e usa o prefixo cotacao/publica", () => {
    const texto = semComentarios(fs.readFileSync(path.join(RAIZ_MODULO, CONTROLLER_PUBLICO), "utf8"));
    expect(texto).toContain("@Public()");
    expect(texto).not.toContain("@AdminOnly()");
    expect(texto).toContain(`@Controller("${PREFIXO_PUBLICO}")`);
  });

  it("@Public() aparece em exatamente um arquivo nao-teste do modulo", () => {
    const comPublico = arquivos
      .filter((a) => /@Public\s*\(/.test(semComentarios(fs.readFileSync(a, "utf8"))))
      .map(nomeRelativo);
    expect(comPublico).toEqual([CONTROLLER_PUBLICO]);
  });

  it("o controller publico declara exatamente duas rotas: um Get e um Post", () => {
    const rotas = decoradoresDeRota(fs.readFileSync(path.join(RAIZ_MODULO, CONTROLLER_PUBLICO), "utf8"));
    expect(rotas.map((r) => r.metodo).sort()).toEqual(["Get", "Post"]);
  });

  it("nenhum outro controller usa o prefixo publico e todos os admin ficam sob cotacoes", () => {
    for (const arquivo of controllers) {
      if (path.basename(arquivo) === CONTROLLER_PUBLICO) continue;
      const texto = semComentarios(fs.readFileSync(arquivo, "utf8"));
      expect([nomeRelativo(arquivo), texto.includes(PREFIXO_PUBLICO)]).toEqual([nomeRelativo(arquivo), false]);
      expect([nomeRelativo(arquivo), texto.includes('@Controller("cotacoes")')]).toEqual([nomeRelativo(arquivo), true]);
    }
  });

  it("o scanner de decoradores acusa um controller sem @AdminOnly() e uma segunda rota publica", () => {
    const aberto = 'import { Controller } from "@nestjs/common";\n@Controller("cotacoes")\nexport class X {\n  @Get()\n  a() {}\n}\n';
    expect(decoradoresDeClasse(aberto)).not.toContain("@AdminOnly()");
    const fechado = '@ApiTags("Cotacoes")\n@AdminOnly()\n@Controller("cotacoes")\nexport class Y {}\n';
    expect(decoradoresDeClasse(fechado)).toContain("@AdminOnly()");
    const tresRotas = '@Public()\n@Controller("cotacao/publica")\nexport class Z {\n  @Get(":t")\n  a() {}\n  @Post(":t/r")\n  b() {}\n  @Delete(":t")\n  c() {}\n}\n';
    expect(decoradoresDeRota(tresRotas).map((r) => r.metodo)).toEqual(["Get", "Post", "Delete"]);
  });
});

describe("COT-12 / T-61-81: higiene de log (plano 61-16)", () => {
  const arquivos = listarArquivosDoModulo(RAIZ_MODULO);

  it("a varredura enxerga as chamadas de log do modulo (nao e vazia)", () => {
    const total = arquivos.reduce((n, a) => n + chamadasDeLog(semComentarios(fs.readFileSync(a, "utf8"))).length, 0);
    expect(total).toBeGreaterThan(20);
  });

  it("nenhuma chamada de log recebe nome, documento, telefone, e-mail, link ou token", () => {
    const relatorio = arquivos
      .map((a) => ({ arquivo: nomeRelativo(a), violacoes: violacoesDeLog(fs.readFileSync(a, "utf8")) }))
      .filter((r) => r.violacoes.length > 0);
    expect(relatorio).toEqual([]);
  });

  it("nenhum arquivo do modulo usa console.* (so o Logger do Nest)", () => {
    const comConsole = arquivos
      .filter((a) => /\bconsole\s*\./.test(semComentarios(fs.readFileSync(a, "utf8"))))
      .map(nomeRelativo);
    expect(comConsole).toEqual([]);
  });

  it("o scanner acusa chamadas ofensoras sinteticas e deixa passar chamadas limpas", () => {
    const ofensoras = [
      "this.logger.warn(`Envio para ${fornecedor.nome}`);",
      "this.logger.log(`Cobrando ${forn.documento}`);",
      "this.logger.error(`Falha ${pacote.fornecedor.whatsapp}`);",
      "this.logger.debug(`Contato ${telefone}`);",
      "this.logger.log(`Para ${f.email}`);",
      "this.logger.warn(`Token ${token}`);",
      "this.logger.log(`Link ${linkToken}`);",
      "this.logger.verbose(`Acesso ${req.url}`);",
      'this.logger.log("Resposta " + forn.link);',
      "this.logger.log(`Total ${lista.map((x) => `${x.nome}`).join(',')}`);",
    ];
    for (const texto of ofensoras) {
      expect([texto, violacoesDeLog(texto).length > 0]).toEqual([texto, true]);
    }
    const limpas = [
      "this.logger.log(`Link gerado cotacao=${cotacaoId} fornecedor=${forn.id} validadeDias=${dias}`);",
      "this.logger.warn(`Envio ${pacote.tipo} canal=email status=erro codigo=${codigo} fornecedor=${pacote.fornecedor.id}`);",
      'this.logger.warn(`Falha ao enviar e-mail de cotacao (${typeof codigo === "string" ? codigo : nomeErro})`);',
      "this.logger.warn(`PDF do pedido ${pedidoId} nao armazenado (${nomeDoErro(erro)})`);",
      '// this.logger.log(`${fornecedor.nome}`) comentado\nthis.logger.log("ok");',
    ];
    for (const texto of limpas) {
      expect([texto, violacoesDeLog(texto)]).toEqual([texto, []]);
    }
  });
});

describe("COT-12 / D-14: nenhum ponto flutuante toca dinheiro (plano 61-16)", () => {
  const arquivos = listarArquivosDoModulo(RAIZ_MODULO);

  it("nenhum arquivo do modulo faz parseFloat nem casas fixas fora de Decimal", () => {
    const relatorio = arquivos
      .map((a) => ({ arquivo: nomeRelativo(a), violacoes: violacoesDeDinheiro(fs.readFileSync(a, "utf8"), path.basename(a)) }))
      .filter((r) => r.violacoes.length > 0);
    expect(relatorio).toEqual([]);
  });

  it("cada excecao revisada de toFixed ainda existe no arquivo (sem entrada velha)", () => {
    for (const r of TOFIXED_REVISADOS) {
      const texto = fs.readFileSync(path.join(RAIZ_MODULO, r.arquivo), "utf8");
      expect([r.arquivo, texto.includes(r.trecho)]).toEqual([r.arquivo, true]);
      expect(r.motivo.length).toBeGreaterThan(10);
    }
  });

  it("o scanner acusa float sintetico e deixa passar Decimal e comentarios", () => {
    const ofensores = [
      "const p = parseFloat(texto);",
      "const p = Number.parseFloat(texto);",
      "const t = Number(String(valor)).toFixed(4);",
      "const t = Number(l.preco).toFixed(2);",
      "const t = total.toFixed(2);",
    ];
    for (const texto of ofensores) {
      expect([texto, violacoesDeDinheiro(texto, "x.ts").length > 0]).toEqual([texto, true]);
    }
    const limpos = [
      "const t = new Prisma.Decimal(valor as Prisma.Decimal.Value).toFixed(4);",
      "// nao usar parseFloat nem Number(x).toFixed(2)\nconst n = Number(id);",
      "/* parseFloat(x) */ const porta = Number(bruto);",
      "const t = precoCanonico(texto);",
    ];
    for (const texto of limpos) {
      expect([texto, violacoesDeDinheiro(texto, "x.ts")]).toEqual([texto, []]);
    }
  });
});

describe("COT-12: guards irmaos continuam presentes (plano 61-16)", () => {
  it("o guard de escrita no Athos (61-18) e o lint de SQL (61-02) existem como arquivos de teste", () => {
    expect(fs.existsSync(path.join(RAIZ_MODULO, "cotacoes-athos.guard.test.ts"))).toBe(true);
    expect(fs.existsSync(path.join(RAIZ_ATHOS, "athos-compras.sql.test.ts"))).toBe(true);
    expect(fs.existsSync(path.join(RAIZ_ATHOS, "athos-compras.guard.test.ts"))).toBe(true);
  });
});
