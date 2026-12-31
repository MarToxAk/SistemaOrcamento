import "reflect-metadata";
import { ArgumentMetadata, BadRequestException, ValidationPipe } from "@nestjs/common";

import { CreateProdutoDto } from "./create-produto.dto";
import { UpdateProdutoDto } from "./update-produto.dto";

/** As mesmas opcoes do ValidationPipe global de main.ts. */
const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });

/** campo, valores aceitos, valores recusados. */
type Caso = [string, unknown[], unknown[]];

const digitos = (campo: string, validos: string[], invalidos: string[]): Caso => [
  campo,
  validos,
  [...invalidos, 1, true],
];
const percentual = (campo: string): Caso => [campo, [0, 1.5, 100, "2.5"], [-1, 100.001, "abc"]];
const inteiroPercentual = (campo: string): Caso => [campo, [0, 50, 100], [-1, 101, 1.5, "abc"]];
const texto = (campo: string, maximo: number): Caso => [
  campo,
  ["", "A", "A".repeat(maximo)],
  ["A".repeat(maximo + 1), 1],
];

const CASOS: Caso[] = [
  digitos("cstibscbs", ["999"], ["99", "9999", "9A9", "999\n"]),
  digitos("cclasstribibscbs", ["999999"], ["99999", "9999999", "99999A"]),
  percentual("ibsaliquota"),
  percentual("cbsaliquota"),
  ["utilizareducaoibscbs", [true, false], ["true", 1]],
  inteiroPercentual("porcreducaoibs"),
  inteiroPercentual("porcreducaocbs"),
  digitos("cest", ["9999999"], ["999999", "99999999", "999999A"]),
  texto("ncmex", 10),
  ["ncmtipo", [0, 1, 7], [-1, 1.5, "abc"]],
  digitos("idcfopsaidaiterestadual", ["6999"], ["5999", "699", "69999", "6A99"]),
  digitos("cfoptroca", ["1999"], ["199", "19999", "199A"]),
  digitos("piscstnfe", ["99"], ["9", "999", "9A"]),
  digitos("cofinscstnfe", ["99"], ["9", "999", "9A"]),
  percentual("pisaliquota"),
  percentual("pisaliquotanfe"),
  percentual("cofinsaliquota"),
  percentual("cofinsaliquotanfe"),
  percentual("ipi"),
  digitos("ipicst", ["99"], ["9", "999", "9A"]),
  percentual("ipisaida"),
  digitos("codigoenquadramentoipi", ["999"], ["99", "9999", "99A"]),
  texto("codigobeneficiofiscal", 20),
  texto("codigobeneficiofiscalnfe", 20),
  digitos("tributacaonfesimples", ["99"], ["9", "999", "9A"]),
  digitos("tributacaonfelucro", ["99"], ["9", "999", "9A"]),
];

describe.each([
  ["CreateProdutoDto", CreateProdutoDto, { descricaoproduto: "Produto teste" }],
  ["UpdateProdutoDto", UpdateProdutoDto, {}],
] as const)("%s: campos fiscais", (_nome, metatype, base) => {
  const metadata: ArgumentMetadata = { type: "body", metatype };
  const validar = (corpo: Record<string, unknown>) => pipe.transform({ ...base, ...corpo }, metadata);

  it.each(CASOS)("%s aceita os validos e null, recusa os invalidos", async (campo, validos, invalidos) => {
    for (const valor of validos) {
      await expect(validar({ [campo]: valor })).resolves.toBeDefined();
    }
    await expect(validar({ [campo]: null })).resolves.toHaveProperty(campo, null);
    for (const valor of invalidos) {
      await expect(validar({ [campo]: valor })).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it.each(["nfsecodigoservico", "nfseiss"])("campo de servico %s continua recusado", async (campo) => {
    await expect(validar({ [campo]: "1" })).rejects.toBeInstanceOf(BadRequestException);
  });
});
