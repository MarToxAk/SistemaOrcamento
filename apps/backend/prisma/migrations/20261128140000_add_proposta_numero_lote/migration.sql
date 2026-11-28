-- Fase 56 (usuario 1b, 2a): proposta emitida localmente, com numero proprio P-NNNN.
-- Migracao ADITIVA e IDEMPOTENTE: so adiciona as colunas "numeroProposta" e "lancandoAthosEm" em "Proposta",
-- cria a sequence "Proposta_numeroProposta_seq" e o indice unico "Proposta_numeroProposta_key", e relaxa o
-- NOT NULL de "PropostaItem"."idproduto" e "PropostaItem"."nomeAthos" (item avulso, sem cadastro no Athos).
-- Nenhum dado existente muda e nada toca o Athos. "precoBase" continua NOT NULL (item avulso grava 0.000).

-- AlterTable
ALTER TABLE "Proposta" ADD COLUMN IF NOT EXISTS "numeroProposta" INTEGER;
ALTER TABLE "Proposta" ADD COLUMN IF NOT EXISTS "lancandoAthosEm" TIMESTAMP(3);

-- CreateSequence: numero proprio da proposta; consumido somente no UPDATE condicional de gerar.
CREATE SEQUENCE IF NOT EXISTS "Proposta_numeroProposta_seq" START WITH 1 MINVALUE 1;

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Proposta_numeroProposta_key" ON "Proposta"("numeroProposta");

-- AlterTable: item avulso nao tem produto no Athos (DROP NOT NULL e idempotente).
ALTER TABLE "PropostaItem" ALTER COLUMN "idproduto" DROP NOT NULL;
ALTER TABLE "PropostaItem" ALTER COLUMN "nomeAthos" DROP NOT NULL;
