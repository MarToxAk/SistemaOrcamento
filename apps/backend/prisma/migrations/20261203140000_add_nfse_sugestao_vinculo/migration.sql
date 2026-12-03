-- Fase 60: sugestoes e auditoria de vinculo NFS-e importada -> titulo do Contas a Receber.
-- Migracao ADITIVA e IDEMPOTENTE: adiciona uma coluna anulavel em "NfseEmitida" e cria a tabela
-- "NfseSugestaoVinculo" com seus indices. Sem chave estrangeira (a trilha sobrevive a remocao de
-- notas), sem DROP, nenhum dado existente e atualizado, e nada toca o Athos.

-- AlterTable
ALTER TABLE "NfseEmitida" ADD COLUMN IF NOT EXISTS "vinculoVerificadoEm" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "NfseSugestaoVinculo" (
    "id" SERIAL NOT NULL,
    "nfseEmitidaId" INTEGER NOT NULL,
    "idcontareceber" INTEGER NOT NULL,
    "idclienteAthos" INTEGER NOT NULL,
    "valorTitulo" DECIMAL(12,2) NOT NULL,
    "vencimentoTitulo" TEXT,
    "motivo" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pendente',
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvidoEm" TIMESTAMP(3),

    CONSTRAINT "NfseSugestaoVinculo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "NfseSugestaoVinculo_nfseEmitidaId_idcontareceber_key" ON "NfseSugestaoVinculo"("nfseEmitidaId", "idcontareceber");
CREATE INDEX IF NOT EXISTS "NfseSugestaoVinculo_status_idx" ON "NfseSugestaoVinculo"("status");
CREATE INDEX IF NOT EXISTS "NfseSugestaoVinculo_idcontareceber_idx" ON "NfseSugestaoVinculo"("idcontareceber");
