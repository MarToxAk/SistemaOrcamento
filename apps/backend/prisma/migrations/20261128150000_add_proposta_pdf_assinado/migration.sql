-- Fase 57 (D-14): coluna que registra se o PDF guardado no bucket foi assinado digitalmente (ICP-Brasil).
-- Migracao ADITIVA e IDEMPOTENTE: so adiciona a coluna "pdfAssinado" em "Proposta" (BOOLEAN NOT NULL DEFAULT false).
-- As propostas ja emitidas ficam false (D-07): o arquivo guardado nao e reescrito; so novas emissoes gravam true.
-- O motivo de nao estar assinado e calculado na leitura e nao e gravado. Nada toca o Athos.

-- AlterTable
ALTER TABLE "Proposta" ADD COLUMN IF NOT EXISTS "pdfAssinado" BOOLEAN NOT NULL DEFAULT false;
