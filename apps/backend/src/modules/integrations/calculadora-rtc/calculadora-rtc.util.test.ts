/** Quick 270101-epu: every calculator outcome. All values are invented. */
import { getMetadataStorage } from "class-validator";

import { CreateProdutoDto } from "../athos/dto/create-produto.dto";
import {
  CAMPOS_FISCAIS_PRODUTO,
  type Interpretacao,
  type RespostaHttp,
  interpretarResposta,
} from "./calculadora-rtc.util";

const VERSAO: RespostaHttp = {
  status: 200,
  data: { versaoApp: "9.9.9", versaoDb: "V9999", dataVersaoDb: "2030-01-01" },
};
const VERSAO_LIDA = { versaoApp: "9.9.9", versaoBaseDados: "V9999", dataBaseDados: "2030-01-01" };

const TRIB = {
  tpRBSN: 1,
  vBC: "10.00",
  pIBSSN: "0.11",
  vIBSSN: "0.01",
  pCBSSN: "0.22",
  vCBSSN: "0.02",
  totalItem: "0.03",
};

const ERRO = {
  type: "http://calculadora.invalid/erros?codigo=XXX-001",
  code: "XXX-001",
  title: "Titulo inventado",
  detail: "Detalhe inventado",
  pointer: "#/itens/0/cClassTrib",
};
const ERRO_LIDO = { codigo: "XXX-001", mensagem: "Detalhe inventado", campo: "#/itens/0/cClassTrib" };

const resposta = (data: unknown, status = 200): RespostaHttp => ({ status, data });
const item = (extra: Record<string, unknown>) => resposta({ objetos: [{ nObj: 1, ...extra }] });
const calculado = () => item({ estadoItem: "CALCULADO", tribCalc: TRIB });

const ler = (calculo: RespostaHttp, versao: RespostaHttp = VERSAO) => interpretarResposta(versao, calculo);

function esperarNaoAprovado(
  lido: Interpretacao,
  httpStatus: 422 | 503,
  resultado: "reprovado" | "nao_conferido",
) {
  expect(lido.httpStatus).toBe(httpStatus);
  expect(lido.corpo.resultado).toBe(resultado);
  expect(lido.corpo.camposConferidos).toEqual([]);
  expect(lido.corpo.camposNaoConferidos).toEqual([...CAMPOS_FISCAIS_PRODUTO]);
  expect(lido.corpo.ncmConferido).toBe(false);
  expect(lido.corpo.calculo).toBeNull();
}

describe("calculadora-rtc.util", () => {
  it("every field of the report exists in the product DTO", () => {
    const doDto = new Set(
      getMetadataStorage()
        .getTargetValidationMetadatas(CreateProdutoDto, "", false, false)
        .map((m) => m.propertyName),
    );
    expect(CAMPOS_FISCAIS_PRODUTO.filter((campo) => !doDto.has(campo))).toEqual([]);
  });

  describe("pass", () => {
    it("200 conferido with the two fixed warnings", () => {
      const lido = ler(calculado());
      expect(lido.httpStatus).toBe(200);
      expect(lido.corpo.resultado).toBe("conferido");
      expect(lido.corpo.calculadora).toEqual(VERSAO_LIDA);
      expect(lido.corpo.avisos).toHaveLength(2);
      expect(lido.corpo.avisos.join(" ")).toMatch(/NCM/);
      expect(lido.corpo.avisos.join(" ")).toMatch(/ibsaliquota\/cbsaliquota/);
    });

    it("accepts an empty erros array", () => {
      expect(ler(item({ estadoItem: "CALCULADO", tribCalc: TRIB, erros: [] })).httpStatus).toBe(200);
    });

    it("passes the calculator warnings through as text", () => {
      const lido = ler(
        resposta({
          objetos: [{ nObj: 1, estadoItem: "CALCULADO", tribCalc: TRIB }],
          resolucaoAliquotas: {
            avisos: ["aviso geral inventado"],
            itens: [{ avisos: [{ code: "XXX-9", detail: "aviso do item inventado" }] }],
          },
        }),
      );
      expect(lido.corpo.avisos).toEqual(
        expect.arrayContaining(["aviso geral inventado", "XXX-9: aviso do item inventado"]),
      );
    });

    it("has no field proposing a classification or values to write", () => {
      expect(Object.keys(ler(calculado()).corpo).sort()).toEqual(
        [
          "avisos",
          "calculadora",
          "calculo",
          "camposConferidos",
          "camposNaoConferidos",
          "erros",
          "estadoItem",
          "ncmConferido",
          "resultado",
        ].sort(),
      );
    });
  });

  describe("refused (422 reprovado)", () => {
    it("INCONSISTENCIA_ENTRADA brings codigo, mensagem and campo", () => {
      const lido = ler(item({ estadoItem: "INCONSISTENCIA_ENTRADA", erros: [ERRO] }));
      esperarNaoAprovado(lido, 422, "reprovado");
      expect(lido.corpo.estadoItem).toBe("INCONSISTENCIA_ENTRADA");
      expect(lido.corpo.erros).toEqual([ERRO_LIDO]);
      expect(lido.corpo.calculadora).toEqual(VERSAO_LIDA);
    });

    it("NAO_CALCULADO reads motivoEstado and ignores the partial tribCalc", () => {
      const lido = ler(
        item({
          estadoItem: "NAO_CALCULADO",
          motivoEstado: { codigo: "MOTIVO_X", descricao: "Motivo inventado" },
          tribCalc: TRIB,
        }),
      );
      esperarNaoAprovado(lido, 422, "reprovado");
      expect(lido.corpo.erros).toEqual([{ codigo: "MOTIVO_X", mensagem: "Motivo inventado", campo: null }]);
    });

    it("CALCULADO with errors", () => {
      const lido = ler(item({ estadoItem: "CALCULADO", tribCalc: TRIB, erros: [ERRO] }));
      esperarNaoAprovado(lido, 422, "reprovado");
      expect(lido.corpo.erros).toEqual([ERRO_LIDO]);
    });

    it.each(["errors", "erros"])("HTTP 200 with top-level %s, even with a CALCULADO item", (chave) => {
      const lido = ler(
        resposta({ [chave]: [ERRO], objetos: [{ nObj: 1, estadoItem: "CALCULADO", tribCalc: TRIB }] }),
      );
      esperarNaoAprovado(lido, 422, "reprovado");
      expect(lido.corpo.erros).toEqual([ERRO_LIDO]);
    });

    it("calculator 422", () => {
      const lido = ler(resposta({ title: "Erros", errors: [ERRO] }, 422));
      esperarNaoAprovado(lido, 422, "reprovado");
      expect(lido.corpo.erros).toEqual([ERRO_LIDO]);
    });
  });

  it("NAO_IMPLEMENTADO is 422 nao_conferido", () => {
    const lido = ler(item({ estadoItem: "NAO_IMPLEMENTADO" }));
    esperarNaoAprovado(lido, 422, "nao_conferido");
    expect(lido.corpo.estadoItem).toBe("NAO_IMPLEMENTADO");
  });

  describe("no usable answer (503 nao_conferido)", () => {
    it.each<[string, RespostaHttp]>([
      ["FALHA_TECNICA", item({ estadoItem: "FALHA_TECNICA" })],
      ["unknown state", item({ estadoItem: "OUTRO_ESTADO", tribCalc: TRIB })],
      ["no state", item({ tribCalc: TRIB })],
      ["no objects", resposta({ objetos: [] })],
      ["several objects", resposta({ objetos: [{ nObj: 1 }, { nObj: 2 }] })],
      ["another nObj", resposta({ objetos: [{ nObj: 2, estadoItem: "CALCULADO", tribCalc: TRIB }] })],
      ["text body", resposta("<html></html>")],
      ["null body", resposta(null)],
      ["erros that is not a list", item({ estadoItem: "CALCULADO", tribCalc: TRIB, erros: "x" })],
      ["top-level errors that is not a list", resposta({ errors: "x", objetos: [] })],
      ["no tribCalc", item({ estadoItem: "CALCULADO" })],
      ["no vIBSSN", item({ estadoItem: "CALCULADO", tribCalc: { ...TRIB, vIBSSN: undefined } })],
      ["empty vCBSSN", item({ estadoItem: "CALCULADO", tribCalc: { ...TRIB, vCBSSN: "" } })],
      ["422 without errors list", resposta({ title: "x" }, 422)],
      ["status 201", resposta({ objetos: [{ nObj: 1, estadoItem: "CALCULADO", tribCalc: TRIB }] }, 201)],
      ["status 302", resposta("", 302)],
      ["status 400", resposta({ errors: [ERRO] }, 400)],
      ["status 404", resposta("", 404)],
      ["status 500", resposta("", 500)],
      ["no answer", null],
    ])("%s", (_nome, calculo) => {
      esperarNaoAprovado(ler(calculo), 503, "nao_conferido");
    });

    it.each<[string, RespostaHttp]>([
      ["failed", null],
      ["500", resposta({}, 500)],
      ["without versaoDb", resposta({ versaoApp: "9.9.9", dataVersaoDb: "2030-01-01" })],
      ["unreadable", resposta("ok")],
    ])("/versao %s, even with a clean calculation", (_nome, versao) => {
      const lido = ler(calculado(), versao);
      esperarNaoAprovado(lido, 503, "nao_conferido");
      expect(lido.corpo.calculadora).toBeNull();
    });
  });
});
