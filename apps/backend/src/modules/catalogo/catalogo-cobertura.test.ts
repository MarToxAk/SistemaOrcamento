/**
 * Quick 270101-f19: toda rota do backend precisa estar no catalogo do MCP, com classe de risco.
 * Rota nova sem entrada faz este teste falhar: acrescente em apps/mcp/catalogo/operacoes.json, lendo o que ela faz
 * de verdade (GET pode gravar). Nao sobe o sistema, nao usa ambiente, rede nem banco.
 */
import "reflect-metadata";

import { readdirSync, readFileSync } from "fs";
import { join } from "path";

import { Controller as ControllerDoNest, Delete, Get, Post } from "@nestjs/common";
import { ROUTE_ARGS_METADATA } from "@nestjs/common/constants";
import { getMetadataStorage } from "class-validator";

import { Public } from "../security/public.decorator";
import {
  conferirCatalogo,
  type Controller,
  type EntradaCatalogo,
  GET_COM_EFEITO,
  type Rota,
  rotasDoController,
  rotasEncobertas,
} from "./rotas.util";

const MODULOS = join(__dirname, "..");
const CATALOGO = join(__dirname, "../../../../mcp/catalogo/operacoes.json");

function controllersDoDisco(): Controller[] {
  return readdirSync(MODULOS, { recursive: true, encoding: "utf8" })
    .filter((arquivo) => arquivo.endsWith(".controller.ts"))
    .sort()
    .flatMap((arquivo) => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const classes = Object.values(require(join(MODULOS, arquivo)) as Record<string, unknown>).filter(
        (x): x is Controller => typeof x === "function" && Reflect.hasMetadata("path", x),
      );
      if (!classes.length) throw new Error(`${arquivo}: nenhum controller exportado`);
      return classes;
    });
}

const controllers = controllersDoDisco();
const rotas = controllers.flatMap(rotasDoController);
const catalogo = JSON.parse(readFileSync(CATALOGO, "utf8")) as {
  areas: Array<{ codigo: string; titulo: string; instrucoes: string }>;
  operacoes: EntradaCatalogo[];
};
const areas = catalogo.areas.map((a) => a.codigo);
const conferir = (r: Rota[], e: EntradaCatalogo[]) => conferirCatalogo(r, e, areas);

describe("catalogo de operacoes do MCP", () => {
  it("cobre todas as rotas, sem sobra, repeticao ou classe errada", () => {
    expect(conferir(rotas, catalogo.operacoes)).toEqual([]);
  });

  it("le todas as rotas do disco, inclusive caminho em lista", () => {
    const operacoes = rotas.map((r) => r.operacao);
    expect(new Set(operacoes).size).toBe(operacoes.length);
    expect(operacoes).toEqual(expect.arrayContaining([
      "POST integrations/efi/webhook/payment/pix",
      "POST integrations/efi/webhook/payment/pix/pix",
      "GET events/pagamentos",
    ]));
    expect(operacoes.length).toBeGreaterThanOrEqual(214);
  });

  it("marca token_athos so nas rotas que exigem o token do Athos", () => {
    const exigem = controllers.flatMap((c) =>
      rotasDoController(c).filter((r) => String(c.prototype[r.handler]).includes("validateAthosToken(")),
    );
    expect(exigem.length).toBeGreaterThan(0);
    expect(catalogo.operacoes.filter((e) => e.token_athos).map((e) => e.operacao).sort()).toEqual(
      exigem.map((r) => r.operacao).sort(),
    );
  });

  it("nenhuma leitura esta encoberta por outra rota", () => {
    const encobertas = rotasEncobertas(rotas);
    expect(encobertas).toContain("GET quotes/duplicates");
    const leituras = catalogo.operacoes.filter((e) => e.classe === "leitura").map((e) => e.operacao);
    expect(encobertas.filter((o) => leituras.includes(o))).toEqual([]);
  });

  it("cada leitura declara exatamente os parametros que a rota recebe", () => {
    const diferentes: string[] = [];
    for (const c of controllers) {
      for (const r of rotasDoController(c)) {
        const e = catalogo.operacoes.find((x) => x.operacao === r.operacao);
        if (e?.classe !== "leitura") continue;
        const declarados = (e.parametros ?? []).filter((p) => p.em !== "caminho").map((p) => `${p.em} ${p.nome}`).sort();
        const daRota = parametrosDaRota(c, r.handler);
        if (daRota && daRota.sort().join() !== declarados.join()) diferentes.push(`${r.operacao}: rota ${daRota} catalogo ${declarados}`);
      }
    }
    expect(diferentes).toEqual([]);
  });
});

/** Nomes vindos de @Query("x"), e dos DTOs de @Query()/@Body(); null quando o corpo nao tem tipo em execucao. */
function parametrosDaRota(c: Controller, handler: string): string[] | null {
  const args = (Reflect.getMetadata(ROUTE_ARGS_METADATA, c, handler) ?? {}) as Record<string, { index: number; data?: string }>;
  const tipos = (Reflect.getMetadata("design:paramtypes", c.prototype, handler) ?? []) as Array<new () => object>;
  const nomes: string[] = [];
  for (const [chave, { index, data }] of Object.entries(args)) {
    const em = { "3": "corpo", "4": "consulta" }[chave.split(":")[0]];
    if (!em) continue;
    if (data) {
      nomes.push(`${em} ${data}`);
      continue;
    }
    if (!tipos[index] || tipos[index] === Object) return null;
    const campos = getMetadataStorage().getTargetValidationMetadatas(tipos[index], "", false, false).map((m) => m.propertyName);
    nomes.push(...[...new Set(campos)].map((n) => `${em} ${n}`));
  }
  return nomes;
}

describe("o conferidor acusa", () => {
  @ControllerDoNest("exemplo")
  class ExemploController {
    @Get(":id") ver() {}
    @Get("lista") listar() {}
    @Post(["a", "b"]) gravar() {}
    @Delete(":id") apagar() {}
    @Public() @Get("aberta/:token") aberta() {}
  }
  const exemplo = rotasDoController(ExemploController);
  const entrada = (operacao: string, classe: string, extra: Partial<EntradaCatalogo> = {}): EntradaCatalogo => ({
    operacao, classe, area: areas[0], admin: false, token_athos: false, chave_calculadora: false,
    resumo: "x", efeitos: "x", motivo: "x", instrucoes: "x",
    parametros: [...operacao.matchAll(/:(\w+)/g)].map((m) => ({ nome: m[1], em: "caminho", tipo: "texto", obrigatorio: true, descricao: "x" })),
    ...extra,
  });
  const certo = [
    entrada("GET exemplo/:id", "leitura"), entrada("GET exemplo/lista", "leitura"), entrada("POST exemplo/a", "escrita"),
    entrada("POST exemplo/b", "escrita"), entrada("DELETE exemplo/:id", "sensivel"), entrada("GET exemplo/aberta/:token", "bloqueada"),
  ];
  const trocar = (operacao: string, extra: Partial<EntradaCatalogo>) =>
    conferir(exemplo, certo.map((e) => (e.operacao === operacao ? { ...e, ...extra } : e)));

  it("nada quando o catalogo esta certo", () => expect(conferir(exemplo, certo)).toEqual([]));

  it("rota sem entrada", () => {
    expect(conferir(exemplo, certo.slice(1))).toEqual([expect.stringContaining("GET exemplo/:id: rota sem entrada")]);
  });

  it("entrada sem rota e entrada repetida", () => {
    expect(conferir(exemplo, [...certo, entrada("GET exemplo/nao-existe", "leitura")])).toEqual(["GET exemplo/nao-existe: entrada sem rota"]);
    expect(conferir(exemplo, [...certo, certo[1]])).toEqual(["GET exemplo/lista: entrada repetida"]);
  });

  it.each([
    ["classe desconhecida", "GET exemplo/lista", { classe: "livre" }, "classe ausente"],
    ["classe ausente", "GET exemplo/lista", { classe: undefined as unknown as string }, "classe ausente"],
    ["rota publica liberada", "GET exemplo/aberta/:token", { classe: "leitura" }, "publica"],
    ["leitura que nao e GET", "POST exemplo/a", { classe: "leitura" }, "nao e GET"],
    ["DELETE como escrita", "DELETE exemplo/:id", { classe: "escrita" }, "DELETE"],
    ["sensivel sem motivo", "DELETE exemplo/:id", { motivo: "" }, "motivo"],
    ["marca admin errada", "GET exemplo/lista", { admin: true }, "admin"],
    ["marca da calculadora errada", "GET exemplo/lista", { chave_calculadora: true }, "chave_calculadora"],
    ["parametro do caminho faltando", "GET exemplo/:id", { parametros: [] }, "caminho"],
  ])("%s", (_nome, operacao, extra, esperado) => {
    expect(trocar(operacao, extra)).toEqual([expect.stringContaining(esperado)]);
  });

  it.each(GET_COM_EFEITO)("%s fora da classe sensivel", (operacao) => {
    for (const classe of ["leitura", "escrita", "bloqueada"]) {
      const mudado = catalogo.operacoes.map((e) => (e.operacao === operacao ? { ...e, classe } : e));
      expect(conferir(rotas, mudado)).toEqual(expect.arrayContaining([expect.stringContaining("GET com efeito")]));
    }
  });

  it("rota encoberta", () => expect(rotasEncobertas(exemplo)).toEqual(["GET exemplo/lista"]));
});
