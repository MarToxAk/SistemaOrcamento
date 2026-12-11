-- Preco unitario da proposta com ate 3 casas decimais (pedido do usuario 2026-12-11).
-- Aumenta so a escala: valores ja gravados (2 casas) continuam iguais.
ALTER TABLE "PropostaItem" ALTER COLUMN "precoUnitario" TYPE DECIMAL(12,3);
