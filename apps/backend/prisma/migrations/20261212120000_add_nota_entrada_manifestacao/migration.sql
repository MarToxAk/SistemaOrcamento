-- Quick 261212-cmy: manifestacao conclusiva do destinatario da NF-e de entrada (210200, 210220, 210240).
-- Migracao ADITIVA, IDEMPOTENTE e DDL PURO: apenas acrescenta colunas anulaveis a "NotaEntrada".
-- Sem comando de dados, sem remocoes, sem NOT NULL; nada fora de "NotaEntrada" e tocado e nada toca o Athos.

ALTER TABLE "NotaEntrada" ADD COLUMN IF NOT EXISTS "manifestacaoTipo" TEXT;
ALTER TABLE "NotaEntrada" ADD COLUMN IF NOT EXISTS "manifestacaoStatus" TEXT;
ALTER TABLE "NotaEntrada" ADD COLUMN IF NOT EXISTS "manifestacaoEm" TIMESTAMP(3);
ALTER TABLE "NotaEntrada" ADD COLUMN IF NOT EXISTS "manifestacaoJustificativa" TEXT;
ALTER TABLE "NotaEntrada" ADD COLUMN IF NOT EXISTS "manifestacaoUltimoErro" TEXT;
ALTER TABLE "NotaEntrada" ADD COLUMN IF NOT EXISTS "manifestacaoProtocolo" TEXT;
