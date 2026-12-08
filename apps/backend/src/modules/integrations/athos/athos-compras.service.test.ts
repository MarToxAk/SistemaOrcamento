import { Logger } from "@nestjs/common";

import {
  SQL_FORNECEDORES_BUSCA,
  SQL_FORNECEDORES_POR_IDS,
  SQL_FORNECEDORES_QUE_VENDERAM,
  SQL_PRECOS_VENDA,
  SQL_PRODUTOS_POR_GTIN,
  SQL_REFERENCIAS_ENTRADA,
  SQL_REFERENCIAS_FORNECEDOR,
  SQL_ULTIMAS_COMPRAS,
} from "./athos-compras.sql";
import { AthosComprasService } from "./athos-compras.service";
import { AthosOrcamentoService, OrcamentoAthosError } from "./athos-orcamento.service";

type Linha = Record<string, unknown>;
type Respondedor = (params: unknown[]) => Linha[];

/** Cliente falso: devolve linhas canonicas por constante SQL e registra cada chamada. */
function montar(respostas: Partial<Record<string, Respondedor>>) {
  const chamadas: Array<{ sql: string; params: unknown[] }> = [];
  const client = {
    query: jest.fn(async (sql: string, params: unknown[] = []) => {
      chamadas.push({ sql, params });
      const f = respostas[sql];
      return { rows: f ? f(params) : [] };
    }),
  };
  const lerSomenteLeituraAthos = jest.fn(async (fn: (c: unknown) => Promise<unknown>) => fn(client));
  const athos = { lerSomenteLeituraAthos } as unknown as AthosOrcamentoService;
  const service = new AthosComprasService(athos);
  return { service, chamadas, client, lerSomenteLeituraAthos };
}

const FORNECEDOR_LINHA = {
  idfornecedor: 9,
  emailfornecedor: "vendas@forn.test",
  dddtelefoneempresa: "12",
  telefoneempresa: "34567890",
  idfornecedorjuridico: 5,
  razaosocial: "FORNECEDOR LTDA",
  nomefantasia: "FORN",
  cnpj: "11.222.333/0001-81",
  idfornecedofisico: null,
  nomefisico: null,
  cpf: null,
};

describe("AthosComprasService", () => {
  afterEach(() => jest.restoreAllMocks());

  describe("ultimasCompras", () => {
    it("lista vazia nao toca o banco", async () => {
      const { service, lerSomenteLeituraAthos } = montar({});
      const r = await service.ultimasCompras([]);
      expect(r.size).toBe(0);
      expect(lerSomenteLeituraAthos).not.toHaveBeenCalled();
    });

    it.each([[0], [-1], [1.5], [2147483648], [Number.NaN]])("rejeita id invalido %p", async (id) => {
      const { service, lerSomenteLeituraAthos } = montar({});
      await expect(service.ultimasCompras([id])).rejects.toMatchObject({ codigo: "VALOR_INVALIDO" });
      expect(lerSomenteLeituraAthos).not.toHaveBeenCalled();
    });

    it("deduplica ids e mapeia a linha para UltimaCompraAthos com fornecedor resolvido", async () => {
      const { service, chamadas } = montar({
        [SQL_ULTIMAS_COMPRAS]: () => [
          {
            idproduto: 7,
            valorunitario: "12.340",
            unidade: "UN",
            idfornecedor: 9,
            dataemissao: new Date(2026, 10, 5),
            identrada: 100,
            nfechaveacesso: "3526 1111 2222 3333 4444 5555 6666 7777 8888 9999 0000".replace(/ /g, "").slice(0, 44),
            custocadastrado: "10.500",
          },
        ],
        [SQL_FORNECEDORES_POR_IDS]: () => [FORNECEDOR_LINHA],
      });
      const r = await service.ultimasCompras([7, 7]);
      expect(chamadas[0].params).toEqual([[7]]);
      expect(r.get(7)).toEqual({
        idproduto: 7,
        valorUnitario: "12.340",
        unidade: "UN",
        idfornecedor: 9,
        fornecedorNome: "FORNECEDOR LTDA",
        fornecedorDocumento: "11.222.333/0001-81",
        dataEmissao: "2026-11-05",
        identrada: 100,
        chaveAcesso: "35261111222233334444555566667777888899990000".slice(0, 44),
        custoCadastrado: "10.500",
      });
    });

    it("chave de acesso vazia vira null e custo ausente vira null", async () => {
      const { service } = montar({
        [SQL_ULTIMAS_COMPRAS]: () => [
          { idproduto: 7, valorunitario: "1.000", unidade: null, idfornecedor: null, dataemissao: "2026-01-02", identrada: 1, nfechaveacesso: "  ", custocadastrado: null },
        ],
      });
      const r = await service.ultimasCompras([7]);
      expect(r.get(7)).toMatchObject({ chaveAcesso: null, custoCadastrado: null, fornecedorNome: null, idfornecedor: null, dataEmissao: "2026-01-02" });
    });

    it("consulta em lotes de 200 ids", async () => {
      const ids = Array.from({ length: 450 }, (_, i) => i + 1);
      const { service, chamadas } = montar({});
      await service.ultimasCompras(ids);
      const lotes = chamadas.filter((c) => c.sql === SQL_ULTIMAS_COMPRAS).map((c) => (c.params[0] as number[]).length);
      expect(lotes).toEqual([200, 200, 50]);
    });
  });

  describe("obterFornecedores", () => {
    it("colapsa varias linhas juridicas: vence o menor idfornecedorjuridico", async () => {
      const { service } = montar({
        [SQL_FORNECEDORES_POR_IDS]: () => [
          { ...FORNECEDOR_LINHA, idfornecedorjuridico: 8, razaosocial: "SEGUNDA", cnpj: "99" },
          { ...FORNECEDOR_LINHA, idfornecedorjuridico: 3, razaosocial: "PRIMEIRA", cnpj: "11" },
        ],
      });
      const m = await service.obterFornecedores([9]);
      expect(m.size).toBe(1);
      expect(m.get(9)).toMatchObject({ nome: "PRIMEIRA", documento: "11", email: "vendas@forn.test", telefone: "12 34567890" });
    });

    it("prefere razao social, depois fantasia, depois nome fisico", async () => {
      const base = { ...FORNECEDOR_LINHA };
      const { service } = montar({
        [SQL_FORNECEDORES_POR_IDS]: (p) => {
          const id = (p[0] as number[])[0];
          if (id === 1) return [{ ...base, idfornecedor: 1, razaosocial: null, nomefantasia: "FANTASIA" }];
          if (id === 2)
            return [
              { ...base, idfornecedor: 2, idfornecedorjuridico: null, razaosocial: null, nomefantasia: null, cnpj: null, idfornecedofisico: 4, nomefisico: "JOAO", cpf: "123.456.789-09" },
            ];
          return [];
        },
      });
      expect((await service.obterFornecedores([1])).get(1)?.nome).toBe("FANTASIA");
      const fisico = (await service.obterFornecedores([2])).get(2);
      expect(fisico).toMatchObject({ nome: "JOAO", documento: "123.456.789-09" });
    });

    it("lista vazia nao toca o banco", async () => {
      const { service, lerSomenteLeituraAthos } = montar({});
      expect((await service.obterFornecedores([])).size).toBe(0);
      expect(lerSomenteLeituraAthos).not.toHaveBeenCalled();
    });
  });

  describe("fornecedoresQueVenderam", () => {
    it("agrega por fornecedor com compras, ultimaCompra e idsProduto", async () => {
      const { service } = montar({
        [SQL_FORNECEDORES_QUE_VENDERAM]: () => [
          { idproduto: 1, idfornecedor: 9, compras: "2", ultima: "2026-03-01" },
          { idproduto: 2, idfornecedor: 9, compras: "3", ultima: "2026-05-10" },
          { idproduto: 1, idfornecedor: 4, compras: "1", ultima: "2026-06-01" },
        ],
        [SQL_FORNECEDORES_POR_IDS]: () => [FORNECEDOR_LINHA, { ...FORNECEDOR_LINHA, idfornecedor: 4, razaosocial: "OUTRO" }],
      });
      const r = await service.fornecedoresQueVenderam([1, 2]);
      expect(r).toHaveLength(2);
      expect(r[0]).toMatchObject({ idfornecedor: 9, compras: 5, ultimaCompra: "2026-05-10", idsProduto: [1, 2], nome: "FORNECEDOR LTDA" });
      expect(r[1]).toMatchObject({ idfornecedor: 4, compras: 1, idsProduto: [1] });
    });

    it("sem historico devolve lista vazia", async () => {
      const { service } = montar({});
      expect(await service.fornecedoresQueVenderam([1])).toEqual([]);
    });
  });

  describe("buscarFornecedores", () => {
    it.each([[""], [" a "], ["x"]])("texto curto %p lanca VALOR_INVALIDO", async (txt) => {
      const { service, lerSomenteLeituraAthos } = montar({});
      const erro = await service.buscarFornecedores(txt).catch((e) => e);
      expect(erro).toBeInstanceOf(OrcamentoAthosError);
      expect(erro.codigo).toBe("VALOR_INVALIDO");
      expect(lerSomenteLeituraAthos).not.toHaveBeenCalled();
    });

    it("escapa o padrao LIKE, normaliza o documento e limita a 50", async () => {
      const { service, chamadas } = montar({ [SQL_FORNECEDORES_BUSCA]: () => [FORNECEDOR_LINHA] });
      const r = await service.buscarFornecedores("50%_off 11.222", 999);
      expect(r).toHaveLength(1);
      expect(chamadas[0].params).toEqual(["%50\\%\\_off 11.222%", "50OFF11222", 50]);
    });

    it("documento curto (menos de 3 caracteres) nao e enviado e limite padrao e 20", async () => {
      const { service, chamadas } = montar({});
      await service.buscarFornecedores("ab");
      expect(chamadas[0].params).toEqual(["%ab%", "", 20]);
    });
  });

  describe("produtosPorGtin", () => {
    it("filtra GTIN fora de 8 a 14 digitos sem tocar o banco", async () => {
      const { service, lerSomenteLeituraAthos } = montar({});
      const r = await service.produtosPorGtin(["123", "abc", "123456789012345", ""]);
      expect(r.size).toBe(0);
      expect(lerSomenteLeituraAthos).not.toHaveBeenCalled();
    });

    it("GTIN compartilhado devolve os dois produtos; codigobarra2 tambem casa", async () => {
      const { service, chamadas } = montar({
        [SQL_PRODUTOS_POR_GTIN]: () => [
          { idproduto: 20, codigobarra1: "7891234567895", codigobarra2: null },
          { idproduto: 10, codigobarra1: "7891234567895", codigobarra2: "12345678" },
          { idproduto: 30, codigobarra1: "999", codigobarra2: "12345678" },
        ],
      });
      const r = await service.produtosPorGtin(["7891234567895", "12345678", "7891234567895"]);
      expect(chamadas[0].params).toEqual([["7891234567895", "12345678"]]);
      expect(r.get("7891234567895")).toEqual([10, 20]);
      expect(r.get("12345678")).toEqual([10, 30]);
    });
  });

  describe("referenciasDoFornecedor", () => {
    it("une referencias do Athos e compras anteriores sem repetir", async () => {
      const { service, chamadas } = montar({
        [SQL_REFERENCIAS_FORNECEDOR]: () => [{ referencia: "A1", idproduto: 5 }],
        [SQL_REFERENCIAS_ENTRADA]: () => [
          { referencia: "A1", idproduto: 5 },
          { referencia: "A1", idproduto: 6 },
          { referencia: "B2", idproduto: 7 },
        ],
      });
      const r = await service.referenciasDoFornecedor("11.222.333/0001-81", ["A1", "B2", "A1"]);
      expect(chamadas.map((c) => c.params)).toEqual([
        ["11222333000181", ["A1", "B2"]],
        ["11222333000181", ["A1", "B2"]],
      ]);
      expect(r.get("A1")).toEqual([5, 6]);
      expect(r.get("B2")).toEqual([7]);
    });

    it("documento ou codigos vazios nao tocam o banco", async () => {
      const { service, lerSomenteLeituraAthos } = montar({});
      expect((await service.referenciasDoFornecedor("", ["A"])).size).toBe(0);
      expect((await service.referenciasDoFornecedor("123", [" "])).size).toBe(0);
      expect(lerSomenteLeituraAthos).not.toHaveBeenCalled();
    });
  });

  describe("precosVenda", () => {
    it("mapeia preco e promocao e consulta em lotes de 200", async () => {
      const ids = Array.from({ length: 201 }, (_, i) => i + 1);
      const { service, chamadas } = montar({
        [SQL_PRECOS_VENDA]: (p) => (p[0] as number[]).includes(1) ? [{ idproduto: 1, preco: "9.900", empromocao: true }, { idproduto: 2, preco: null, empromocao: false }] : [],
      });
      const r = await service.precosVenda(ids);
      expect(chamadas.map((c) => (c.params[0] as number[]).length)).toEqual([200, 1]);
      expect(r.get(1)).toEqual({ preco: "9.900", emPromocao: true });
      expect(r.get(2)).toEqual({ preco: null, emPromocao: false });
    });

    it("lista vazia nao toca o banco e id invalido e recusado", async () => {
      const { service, lerSomenteLeituraAthos } = montar({});
      expect((await service.precosVenda([])).size).toBe(0);
      expect(lerSomenteLeituraAthos).not.toHaveBeenCalled();
      await expect(service.precosVenda([0])).rejects.toMatchObject({ codigo: "VALOR_INVALIDO" });
    });
  });

  describe("erros do banco e privacidade", () => {
    it("propaga OrcamentoAthosError do wrapper sem alterar", async () => {
      const erro = new OrcamentoAthosError("ATHOS_INDISPONIVEL", "fora", 503);
      const service = new AthosComprasService({ lerSomenteLeituraAthos: jest.fn().mockRejectedValue(erro) } as unknown as AthosOrcamentoService);
      await expect(service.ultimasCompras([1])).rejects.toBe(erro);
    });

    it("nao registra nome, documento, e-mail ou telefone no log", async () => {
      const espioes = (["log", "debug", "warn", "error", "verbose"] as const).map((n) => jest.spyOn(Logger.prototype, n).mockImplementation(() => undefined));
      const { service } = montar({
        [SQL_FORNECEDORES_QUE_VENDERAM]: () => [{ idproduto: 1, idfornecedor: 9, compras: "1", ultima: "2026-03-01" }],
        [SQL_FORNECEDORES_POR_IDS]: () => [FORNECEDOR_LINHA],
        [SQL_FORNECEDORES_BUSCA]: () => [FORNECEDOR_LINHA],
      });
      await service.fornecedoresQueVenderam([1]);
      await service.buscarFornecedores("FORNECEDOR");
      await service.obterFornecedores([9]);
      const saida = espioes.flatMap((s) => s.mock.calls).map((c) => String(c[0])).join("\n");
      for (const proibido of ["FORNECEDOR LTDA", "11.222.333", "vendas@forn.test", "34567890"]) {
        expect(saida).not.toContain(proibido);
      }
    });
  });
});
