import { ValidationPipe } from "@nestjs/common";
import type { ArgumentMetadata } from "@nestjs/common";

import { AdminAuthGuard } from "../security/admin-auth.guard";
import { CobrancaVencimentoAthosController } from "./cobranca-vencimento-athos.controller";
import { CobrancaService } from "./cobranca.service";
import { CriarBoletoDto } from "./dto/criar-boleto.dto";

// Sem rede, sem banco, sem Athos: axios mockado e todos os colaboradores falsos.
jest.mock("axios");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const axios = require("axios");

function pipeGlobal() {
  return new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
}
const META: ArgumentMetadata = { type: "body", metatype: CriarBoletoDto, data: "" };

function dataFutura(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 20);
  return d.toISOString().slice(0, 10);
}

const BASE = { idclienteAthos: 2641, idcontasReceber: [11, 12], expireAt: "2099-12-10" };

describe("CriarBoletoDto.trocarVencimentoAthos (W1)", () => {
  it("aceita true, false e ausente", async () => {
    const pipe = pipeGlobal();
    await expect(pipe.transform({ ...BASE, trocarVencimentoAthos: true }, META)).resolves.toMatchObject({
      trocarVencimentoAthos: true,
    });
    await expect(pipe.transform({ ...BASE, trocarVencimentoAthos: false }, META)).resolves.toMatchObject({
      trocarVencimentoAthos: false,
    });
    await expect(pipe.transform({ ...BASE }, META)).resolves.toBeInstanceOf(CriarBoletoDto);
  });

  it("rejeita valor nao booleano", async () => {
    await expect(pipeGlobal().transform({ ...BASE, trocarVencimentoAthos: "sim" }, META)).rejects.toBeDefined();
  });
});

function montarCriar(vencimentoAthos?: { aplicar: jest.Mock }) {
  const expireAt = dataFutura();
  const post = jest.fn(async (url: string) => {
    if (url === "/v1/authorize") return { data: { access_token: "tok" } };
    return {
      data: { data: [{ charge_id: 555, pdf: { charge: "https://pdf.exemplo/x.pdf" }, barcode: "123.456" }] },
    };
  });
  axios.create = jest.fn(() => ({ post }));

  const athosService = {
    buscarTitulosClienteContasReceber: jest.fn().mockResolvedValue([
      { idcontareceber: 11, valor: "100.00" },
      { idcontareceber: 12, valor: "50.00" },
    ]),
    verificarNFTitulos: jest.fn().mockResolvedValue([
      { idcontareceber: 11, tipoNf: "NF-e" },
      { idcontareceber: 12, tipoNf: "NF-e" },
    ]),
    buscarDadosClienteContasReceber: jest.fn().mockResolvedValue({ nome_cliente: "ACME LTDA" }),
    buscarClientePorId: jest.fn().mockResolvedValue({ documento: null }),
  };
  const prisma = {
    cobrancaBoletoTitulo: { findMany: jest.fn().mockResolvedValue([]) },
    nfseEmitidaTitulo: { findMany: jest.fn().mockResolvedValue([]) },
    cobrancaBoleto: { create: jest.fn().mockResolvedValue({ id: 9 }) },
  };
  const valores: Record<string, string> = { EFI_CLIENT_ID: "id-ficticio", EFI_CLIENT_SECRET: "seg-ficticio" };
  const config = { get: jest.fn((k: string) => valores[k]) };

  const service = Object.create(CobrancaService.prototype) as CobrancaService;
  (service as any).logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
  (service as any).athosService = athosService;
  (service as any).prisma = prisma;
  (service as any).config = config;
  (service as any).vencimentoAthos = vencimentoAthos;
  jest
    .spyOn(service, "montarItensEfiPorVendaItem")
    .mockResolvedValue(new Map([["k", { name: "Item", valueCentavos: 15000, amount: 1 }]]) as any);
  return { service, prisma, expireAt };
}

const OK_ALTERADO = {
  status: "alterado" as const,
  alterados: [11, 12],
  jaNaData: [],
  ignoradosRecebidos: [],
  novoVencimento: "2099-12-10",
};

describe("CobrancaService.criarBoleto - troca de vencimento no Athos", () => {
  it("W2. flag true: aplicar 1x, DEPOIS do create, e o resultado vai na resposta", async () => {
    const vencimentoAthos = { aplicar: jest.fn().mockResolvedValue(OK_ALTERADO) };
    const { service, prisma, expireAt } = montarCriar(vencimentoAthos);
    const r = await service.criarBoleto({ ...BASE, expireAt, trocarVencimentoAthos: true } as CriarBoletoDto);
    expect(vencimentoAthos.aplicar).toHaveBeenCalledTimes(1);
    expect(vencimentoAthos.aplicar).toHaveBeenCalledWith({
      idclienteAthos: 2641,
      idcontasReceber: [11, 12],
      expireAt,
    });
    expect(prisma.cobrancaBoleto.create.mock.invocationCallOrder[0]).toBeLessThan(
      vencimentoAthos.aplicar.mock.invocationCallOrder[0],
    );
    expect(r.vencimentoAthos).toEqual(OK_ALTERADO);
  });

  it("W3. flag ausente ou false: nunca chama aplicar e responde nao_solicitado", async () => {
    const vencimentoAthos = { aplicar: jest.fn() };
    const a = montarCriar(vencimentoAthos);
    const r1 = await a.service.criarBoleto({ ...BASE, expireAt: a.expireAt } as CriarBoletoDto);
    const b = montarCriar(vencimentoAthos);
    const r2 = await b.service.criarBoleto({ ...BASE, expireAt: b.expireAt, trocarVencimentoAthos: false } as CriarBoletoDto);
    expect(vencimentoAthos.aplicar).not.toHaveBeenCalled();
    for (const r of [r1, r2]) {
      expect(r.vencimentoAthos).toMatchObject({
        status: "nao_solicitado",
        alterados: [],
        jaNaData: [],
        ignoradosRecebidos: [],
        novoVencimento: null,
      });
    }
  });

  it("W4. aplicar com status falhou nao derruba a emissao: dados do boleto + falhou", async () => {
    const falhou = {
      status: "falhou" as const,
      alterados: [],
      jaNaData: [],
      ignoradosRecebidos: [],
      novoVencimento: "2099-12-10",
      mensagem: "Não foi possível alterar o vencimento no Athos.",
      codigo: "ERRO_BANCO",
    };
    const vencimentoAthos = { aplicar: jest.fn().mockResolvedValue(falhou) };
    const { service, expireAt } = montarCriar(vencimentoAthos);
    const r = await service.criarBoleto({ ...BASE, expireAt, trocarVencimentoAthos: true } as CriarBoletoDto);
    expect(r).toMatchObject({
      cobrancaId: 9,
      chargeId: 555,
      linkBoleto: "https://pdf.exemplo/x.pdf",
      barcodeLinhaDigitavel: "123.456",
      expireAt,
    });
    expect(r.nomeArquivo).toContain("ACME LTDA");
    expect(r.vencimentoAthos).toEqual(falhou);
  });

  it("W4b. flag true sem o servico injetado: falhou com mensagem, boleto mantido", async () => {
    const { service, expireAt } = montarCriar(undefined);
    const r = await service.criarBoleto({ ...BASE, expireAt, trocarVencimentoAthos: true } as CriarBoletoDto);
    expect(r.cobrancaId).toBe(9);
    expect(r.vencimentoAthos.status).toBe("falhou");
    expect(r.vencimentoAthos.mensagem).toBe("Serviço de troca de vencimento indisponível.");
  });
});

describe("CobrancaVencimentoAthosController (W5)", () => {
  it("delega a retentar(id) e devolve o resultado", async () => {
    const resultado = { ...OK_ALTERADO };
    const retentar = jest.fn().mockResolvedValue(resultado);
    const controller = new CobrancaVencimentoAthosController({ retentar } as any);
    await expect(controller.trocarVencimentoAthos(9)).resolves.toBe(resultado);
    expect(retentar).toHaveBeenCalledWith(9);
  });

  it("nao e AdminOnly nem Public", () => {
    const handler = CobrancaVencimentoAthosController.prototype.trocarVencimentoAthos;
    const guards: unknown[] = Reflect.getMetadata("__guards__", handler) ?? [];
    expect(guards).not.toContain(AdminAuthGuard);
    const valores = Reflect.getMetadataKeys(handler).map((k) => Reflect.getMetadata(k, handler));
    expect(valores).not.toContain(true);
  });
});
