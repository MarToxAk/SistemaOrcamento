import { readFileSync } from "fs";
import { join } from "path";

import { AthosComprasService } from "./athos-compras.service";
import { AthosOrcamentoService } from "./athos-orcamento.service";

/**
 * Guarda COT-12 / T-61-05: o servico de compras so le o Athos pela porta somente-leitura.
 * Estes testes leem o CODIGO-FONTE e falham se alguem trouxer pg, pool, escrita ou DDL.
 */
const dir = __dirname;
const ler = (arq: string): string => readFileSync(join(dir, arq), "utf8");

/** Remove comentarios para nao dar falso positivo em texto explicativo. */
function semComentarios(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

const servico = semComentarios(ler("athos-compras.service.ts"));
const sql = semComentarios(ler("athos-compras.sql.ts"));

const PALAVRAS_ESCRITA = /\b(INSERT|UPDATE|DELETE|TRUNCATE|DROP|ALTER|CREATE|GRANT|COPY|nextval|setval)\b/i;

describe("COT-12: guarda do AthosComprasService", () => {
  it("o servico nao importa o driver pg, nao cria pool nem conecta", () => {
    expect(servico).not.toMatch(/from\s+["']pg["']/);
    expect(servico).not.toMatch(/require\(\s*["']pg["']/);
    expect(servico).not.toMatch(/\bPool\b/);
    expect(servico).not.toMatch(/\.connect\(/);
    expect(servico).not.toMatch(/new\s+Client\b/);
  });

  it("o servico usa lerSomenteLeituraAthos", () => {
    expect(servico).toContain("lerSomenteLeituraAthos");
  });

  it("nenhuma palavra de escrita ou DDL no servico nem nas constantes SQL", () => {
    expect(servico).not.toMatch(PALAVRAS_ESCRITA);
    expect(sql).not.toMatch(PALAVRAS_ESCRITA);
  });

  it("o servico nao monta SQL por concatenacao: so passa constantes importadas ao client.query", () => {
    const chamadas = servico.match(/client\.query\(\s*([^,)]+)/g) ?? [];
    expect(chamadas.length).toBeGreaterThan(0);
    for (const c of chamadas) {
      const arg = c.replace(/client\.query\(\s*/, "").trim();
      expect(arg).toMatch(/^(SQL_[A-Z_]+|sql)$/);
    }
  });

  it("AthosOrcamentoService continua com transacao somente leitura e trava de host", () => {
    const orc = ler("athos-orcamento.service.ts");
    expect(orc).toContain("SET TRANSACTION READ ONLY");
    expect(orc).toContain("assertHostPermitido");
    expect(orc).toMatch(/async lerSomenteLeituraAthos<T>/);
  });

  it("lerSomenteLeituraAthos apenas delega ao wrapper privado", async () => {
    const svc = new AthosOrcamentoService();
    const alvo = jest.spyOn(svc as unknown as { lerSomenteLeitura: () => Promise<string> }, "lerSomenteLeitura").mockResolvedValue("ok");
    await expect(svc.lerSomenteLeituraAthos(async () => "x")).resolves.toBe("ok");
    expect(alvo).toHaveBeenCalledTimes(1);
  });

  describe("sem caminho direto: wrapper que falha faz todo metodo publico rejeitar", () => {
    const falha = new Error("wrapper fora");
    const novo = () => new AthosComprasService({ lerSomenteLeituraAthos: jest.fn().mockRejectedValue(falha) } as unknown as AthosOrcamentoService);

    it.each([
      ["ultimasCompras", (s: AthosComprasService) => s.ultimasCompras([1])],
      ["fornecedoresQueVenderam", (s: AthosComprasService) => s.fornecedoresQueVenderam([1])],
      ["buscarFornecedores", (s: AthosComprasService) => s.buscarFornecedores("abc")],
      ["obterFornecedores", (s: AthosComprasService) => s.obterFornecedores([1])],
      ["produtosPorGtin", (s: AthosComprasService) => s.produtosPorGtin(["7891234567895"])],
      ["referenciasDoFornecedor", (s: AthosComprasService) => s.referenciasDoFornecedor("11222333000181", ["A1"])],
      ["precosVenda", (s: AthosComprasService) => s.precosVenda([1])],
    ])("%s rejeita", async (_nome, chamar) => {
      await expect(chamar(novo())).rejects.toBe(falha);
    });
  });
});
