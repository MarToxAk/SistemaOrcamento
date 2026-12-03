-- Fase 60: recuperar notas emitidas na Receita (NFS-e Nacional ADN).
-- Migracao ADITIVA e IDEMPOTENTE: so adiciona colunas a NfseEmitida, cria a tabela de cursor
-- DfeSincronizacao e um indice por chaveAcesso. Nenhuma coluna ou tabela existente e alterada
-- ou apagada, nenhum dado e atualizado, e nada toca o Athos.

-- AlterTable
ALTER TABLE "NfseEmitida" ADD COLUMN IF NOT EXISTS "origem" TEXT NOT NULL DEFAULT 'sistema';
ALTER TABLE "NfseEmitida" ADD COLUMN IF NOT EXISTS "canceladaEm" TIMESTAMP(3);
ALTER TABLE "NfseEmitida" ADD COLUMN IF NOT EXISTS "tomadorDocumento" TEXT;
ALTER TABLE "NfseEmitida" ADD COLUMN IF NOT EXISTS "tomadorNome" TEXT;

-- CreateTable
CREATE TABLE IF NOT EXISTS "DfeSincronizacao" (
    "fonte" TEXT NOT NULL,
    "ultimoNsu" BIGINT NOT NULL DEFAULT 0,
    "esperaAte" TIMESTAMP(3),
    "ultimaExecucaoEm" TIMESTAMP(3),
    "ultimoErro" TEXT,
    "ultimoResumo" JSONB,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DfeSincronizacao_pkey" PRIMARY KEY ("fonte")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "NfseEmitida_chaveAcesso_idx" ON "NfseEmitida"("chaveAcesso");
