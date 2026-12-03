-- Fase 60: trilha dos eventos de cancelamento da Distribuicao de DF-e do ADN.
-- Migracao ADITIVA e IDEMPOTENTE: so cria a tabela NfseEventoAdn e seus indices. Sem chave
-- estrangeira (a trilha sobrevive a remocao de notas), nenhuma tabela ou coluna existente e
-- alterada ou apagada, nenhum dado e atualizado, e nada toca o Athos.

-- CreateTable
CREATE TABLE IF NOT EXISTS "NfseEventoAdn" (
    "nsu" BIGINT NOT NULL,
    "chaveNfse" TEXT NOT NULL,
    "tipoEvento" TEXT NOT NULL,
    "dataEvento" TIMESTAMP(3),
    "aplicadoEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NfseEventoAdn_pkey" PRIMARY KEY ("nsu")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "NfseEventoAdn_chaveNfse_idx" ON "NfseEventoAdn"("chaveNfse");
CREATE INDEX IF NOT EXISTS "NfseEventoAdn_aplicadoEm_idx" ON "NfseEventoAdn"("aplicadoEm");
