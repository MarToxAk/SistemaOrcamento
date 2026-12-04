-- Venda automatica do PIX no caixa do Athos (estado por orcamento)
ALTER TABLE "Quote" ADD COLUMN "athosVendaStatus" TEXT;
ALTER TABLE "Quote" ADD COLUMN "athosVendaErro" TEXT;
ALTER TABLE "Quote" ADD COLUMN "athosVendaEm" TIMESTAMP(3);

-- Pagamentos anteriores ao recurso podem ja ter sido passados a mao no caixa: nunca lancar sozinho.
UPDATE "Quote" SET "athosVendaStatus" = 'ignorada' WHERE "paymentConfirmedAt" IS NOT NULL;
