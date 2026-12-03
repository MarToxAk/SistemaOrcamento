-- Fase 60: notas de ENTRADA (NFS-e tomadas via ADN; NF-e de compra via SEFAZ nos planos seguintes).
-- Migracao ADITIVA, IDEMPOTENTE e DDL PURO: apenas cria a tabela "NotaEntrada" e seus indices.
-- Sem chave estrangeira, sem comando de dados, sem remocoes; nada toca o Athos.

-- CreateTable
CREATE TABLE IF NOT EXISTS "NotaEntrada" (
    "id" SERIAL NOT NULL,
    "tipo" TEXT NOT NULL,
    "origem" TEXT NOT NULL,
    "chaveAcesso" TEXT NOT NULL,
    "numero" TEXT,
    "serie" TEXT,
    "emitenteDocumento" TEXT,
    "emitenteNome" TEXT,
    "valorTotal" DECIMAL(12,2),
    "dataEmissao" TIMESTAMP(3),
    "xml" TEXT,
    "xmlCompleto" BOOLEAN NOT NULL DEFAULT false,
    "nsu" BIGINT,
    "canceladaEm" TIMESTAMP(3),
    "cienciaStatus" TEXT,
    "cienciaEm" TIMESTAMP(3),
    "cienciaTentativas" INTEGER NOT NULL DEFAULT 0,
    "cienciaUltimoErro" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotaEntrada_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "NotaEntrada_chaveAcesso_key" ON "NotaEntrada"("chaveAcesso");
CREATE INDEX IF NOT EXISTS "NotaEntrada_dataEmissao_idx" ON "NotaEntrada"("dataEmissao");
CREATE INDEX IF NOT EXISTS "NotaEntrada_tipo_idx" ON "NotaEntrada"("tipo");
CREATE INDEX IF NOT EXISTS "NotaEntrada_emitenteDocumento_idx" ON "NotaEntrada"("emitenteDocumento");
CREATE INDEX IF NOT EXISTS "NotaEntrada_cienciaStatus_idx" ON "NotaEntrada"("cienciaStatus");
