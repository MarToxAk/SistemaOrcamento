import { BadRequestException, NotFoundException } from "@nestjs/common";

import { BaixaAthosError } from "../integrations/athos/athos-conta-receber-baixa.service";
import { CobrancaVencimentoAthosService } from "./cobranca-vencimento-athos.service";

// Nenhum acesso a banco: prisma, athosBaixa e config sao falsos.

function montar(opts: { env?: Record<string, string>; trocar?: jest.Mock; boleto?: any } = {}) {
  const trocar = opts.trocar ?? jest.fn();
  const athosBaixa = { trocarVencimentoTitulos: trocar } as any;
  const prisma = {
    cobrancaBoleto: { findUnique: jest.fn().mockResolvedValue(opts.boleto ?? null) },
  } as any;
  const config = { get: jest.fn((k: string) => opts.env?.[k]) } as any;
  const service = new CobrancaVencimentoAthosService(prisma, athosBaixa, config);
  (service as any).logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
  return { service, trocar, prisma };
}

const ENTRADA = { idclienteAthos: 2641, idcontasReceber: [11, 12], expireAt: "2026-12-10" };

describe("CobrancaVencimentoAthosService.aplicar", () => {
  it("A1. sucesso: status alterado, ids, data normalizada e idFuncionario da config", async () => {
    const trocar = jest.fn().mockResolvedValue({
      novoVencimento: "2026-12-10",
      alterados: [
        { idcontareceber: 11, vencimentoAnterior: "2026-11-28" },
        { idcontareceber: 12, vencimentoAnterior: "2026-11-25" },
      ],
      jaNaData: [],
      ignoradosRecebidos: [],
    });
    const { service } = montar({ trocar, env: { ATHOS_BAIXA_ID_FUNCIONARIO: "7" } });
    const r = await service.aplicar({ ...ENTRADA, expireAt: "2026-12-10T00:00:00.000Z" });
    expect(r).toMatchObject({
      status: "alterado",
      alterados: [11, 12],
      jaNaData: [],
      ignoradosRecebidos: [],
      novoVencimento: "2026-12-10",
    });
    expect(trocar).toHaveBeenCalledWith({
      idclienteAthos: 2641,
      idcontasReceber: [11, 12],
      novoVencimento: "2026-12-10",
      idFuncionario: 7,
    });
  });

  it("A2. nada a alterar; REC gera mensagem com os ids", async () => {
    const trocar = jest.fn().mockResolvedValue({
      novoVencimento: "2026-12-10",
      alterados: [],
      jaNaData: [11],
      ignoradosRecebidos: [12],
    });
    const { service } = montar({ trocar });
    const r = await service.aplicar(ENTRADA);
    expect(r.status).toBe("nada_a_alterar");
    expect(r.jaNaData).toEqual([11]);
    expect(r.ignoradosRecebidos).toEqual([12]);
    expect(r.mensagem).toContain("12");
  });

  it("A3. nunca lanca: BaixaAthosError, PERMISSAO_NEGADA, erro generico e config invalida viram 'falhou'", async () => {
    const t1 = jest.fn().mockRejectedValue(new BaixaAthosError("CLIENTE_DIVERGENTE", "Titulo 11 pertence a outro cliente no Athos."));
    const r1 = await montar({ trocar: t1 }).service.aplicar(ENTRADA);
    expect(r1.status).toBe("falhou");
    expect(r1.codigo).toBe("CLIENTE_DIVERGENTE");
    expect(r1.mensagem).toContain("outro cliente");

    const t2 = jest
      .fn()
      .mockRejectedValue(new BaixaAthosError("PERMISSAO_NEGADA", "Solicite ao DBA o GRANT: GRANT INSERT, UPDATE ON TABLE x"));
    const r2 = await montar({ trocar: t2 }).service.aplicar(ENTRADA);
    expect(r2.status).toBe("falhou");
    expect(r2.codigo).toBe("PERMISSAO_NEGADA");
    expect(r2.mensagem).not.toContain("GRANT");
    expect(r2.mensagem).toContain("conta_receber");

    const t3 = jest.fn().mockRejectedValue(new Error("boom interno com detalhes"));
    const r3 = await montar({ trocar: t3 }).service.aplicar(ENTRADA);
    expect(r3).toMatchObject({ status: "falhou", codigo: "ERRO_INESPERADO", mensagem: "Não foi possível alterar o vencimento no Athos." });

    const t4 = jest.fn();
    const r4 = await montar({ trocar: t4, env: { ATHOS_BAIXA_ID_FUNCIONARIO: "abc" } }).service.aplicar(ENTRADA);
    expect(r4.status).toBe("falhou");
    expect(r4.codigo).toBe("CONFIG_INVALIDA");
    expect(t4).not.toHaveBeenCalled();
  });

  it("A3b. mensagem de BaixaAthosError e truncada em 300 caracteres", async () => {
    const t = jest.fn().mockRejectedValue(new BaixaAthosError("ERRO_BANCO", "x".repeat(500)));
    const r = await montar({ trocar: t }).service.aplicar(ENTRADA);
    expect(r.mensagem).toHaveLength(300);
  });
});

describe("CobrancaVencimentoAthosService.retentar", () => {
  const boletoOk = {
    id: 9,
    status: "pendente",
    idclienteAthos: 2641,
    expireAt: "2026-12-10",
    boletoOrigemId: null,
    titulos: [{ idcontareceber: 11 }, { idcontareceber: 12 }],
  };

  it("A4a. boleto inexistente -> NotFoundException", async () => {
    const { service } = montar({ boleto: null });
    await expect(service.retentar(9)).rejects.toBeInstanceOf(NotFoundException);
  });

  it("A4b. status diferente de pendente -> BadRequestException", async () => {
    const { service, trocar } = montar({ boleto: { ...boletoOk, status: "pago" } });
    await expect(service.retentar(9)).rejects.toBeInstanceOf(BadRequestException);
    expect(trocar).not.toHaveBeenCalled();
  });

  it("A4c. boleto atualizado (boletoOrigemId) -> BadRequestException sem chamar o Athos", async () => {
    const { service, trocar } = montar({ boleto: { ...boletoOk, boletoOrigemId: 5 } });
    await expect(service.retentar(9)).rejects.toBeInstanceOf(BadRequestException);
    expect(trocar).not.toHaveBeenCalled();
  });

  it("A4d. sem expireAt ou sem titulos -> BadRequestException", async () => {
    const a = montar({ boleto: { ...boletoOk, expireAt: null } });
    await expect(a.service.retentar(9)).rejects.toBeInstanceOf(BadRequestException);
    const b = montar({ boleto: { ...boletoOk, titulos: [] } });
    await expect(b.service.retentar(9)).rejects.toBeInstanceOf(BadRequestException);
    expect(a.trocar).not.toHaveBeenCalled();
    expect(b.trocar).not.toHaveBeenCalled();
  });

  it("A4e. boleto pendente valido -> chama o Athos com cliente, titulos e expireAt do boleto", async () => {
    const trocar = jest.fn().mockResolvedValue({
      novoVencimento: "2026-12-10",
      alterados: [{ idcontareceber: 11, vencimentoAnterior: "2026-11-28" }],
      jaNaData: [12],
      ignoradosRecebidos: [],
    });
    const { service, prisma } = montar({ trocar, boleto: boletoOk });
    const r = await service.retentar(9);
    expect(prisma.cobrancaBoleto.findUnique).toHaveBeenCalledWith({ where: { id: 9 }, include: { titulos: true } });
    expect(trocar).toHaveBeenCalledWith(
      expect.objectContaining({ idclienteAthos: 2641, idcontasReceber: [11, 12], novoVencimento: "2026-12-10" }),
    );
    expect(r.status).toBe("alterado");
    expect(r.jaNaData).toEqual([12]);
  });
});
