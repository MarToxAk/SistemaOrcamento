-- Fase 58 (D-26): duas colunas que registram o envio da proposta ao cliente pelo Chatwoot:
-- "chatwootConversationId" (conversa que recebeu o PDF) e "enviadaChatwootEm" (momento do envio).
-- Migracao ADITIVA e IDEMPOTENTE: so adiciona duas colunas anulaveis em "Proposta", sem default.
-- As propostas ja existentes ficam NULL (nunca enviadas pelo Chatwoot); nada e reescrito. Nada toca o Athos.

-- AlterTable
ALTER TABLE "Proposta" ADD COLUMN IF NOT EXISTS "chatwootConversationId" INTEGER,
ADD COLUMN IF NOT EXISTS "enviadaChatwootEm" TIMESTAMP(3);
