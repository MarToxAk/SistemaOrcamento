-- Fase 61 (cotacao de precos com fornecedores e concorrentes): modelo de dados da fase inteira.
-- Migracao ADITIVA, IDEMPOTENTE e DDL PURO: cria os enums CotacaoStatus e CotacaoRespostaSituacao, as tabelas
-- Cotacao, CotacaoItem, CotacaoFornecedor, CotacaoResposta, CotacaoImportacao, PrecoReferenciaConcorrente,
-- FornecedorRegistro, ProdutoFornecedorReferencia, NotaEntradaItem, PedidoCompra e CotacaoEnvio, as sequences
-- Cotacao_numeroCotacao_seq (C-NNNN) e PedidoCompra_numeroPedido_seq (PC-NNNN), indices e chaves estrangeiras.
-- So o banco do Sistema: nenhuma tabela existente e alterada ou apagada, sem comando de dados e nada toca o Athos
-- (nenhuma chave estrangeira aponta para tabela do Athos).

-- CreateEnum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'CotacaoStatus') THEN
    CREATE TYPE "CotacaoStatus" AS ENUM ('RASCUNHO', 'ABERTA', 'FECHADA', 'CANCELADA');
  END IF;
END
$$;

-- CreateEnum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'CotacaoRespostaSituacao') THEN
    CREATE TYPE "CotacaoRespostaSituacao" AS ENUM ('PENDENTE', 'ACEITA', 'DESCARTADA');
  END IF;
END
$$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "Cotacao" (
    "id" TEXT NOT NULL,
    "numeroCotacao" INTEGER NOT NULL,
    "status" "CotacaoStatus" NOT NULL DEFAULT 'RASCUNHO',
    "titulo" TEXT,
    "observacao" TEXT,
    "contadorItem" INTEGER NOT NULL DEFAULT 0,
    "contadorFornecedor" INTEGER NOT NULL DEFAULT 0,
    "abertaEm" TIMESTAMP(3),
    "fechadaEm" TIMESTAMP(3),
    "canceladaEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Cotacao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "CotacaoItem" (
    "id" TEXT NOT NULL,
    "cotacaoId" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "sequencia" INTEGER NOT NULL,
    "idprodutoAthos" INTEGER,
    "nomeAthos" TEXT,
    "nome" TEXT NOT NULL,
    "unidade" TEXT,
    "quantidade" DECIMAL(12,3) NOT NULL,
    "permiteFracionar" BOOLEAN NOT NULL DEFAULT true,
    "codigoBarra" TEXT,
    "observacao" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CotacaoItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "CotacaoFornecedor" (
    "id" TEXT NOT NULL,
    "cotacaoId" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "registroId" TEXT,
    "idfornecedorAthos" INTEGER,
    "documento" TEXT,
    "nome" TEXT NOT NULL,
    "whatsapp" TEXT,
    "email" TEXT,
    "observacao" TEXT,
    "linkToken" TEXT,
    "linkExpiraEm" TIMESTAMP(3),
    "linkRevogadoEm" TIMESTAMP(3),
    "linkUltimoAcessoEm" TIMESTAMP(3),
    "chatwootConversationId" INTEGER,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CotacaoFornecedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "CotacaoResposta" (
    "id" TEXT NOT NULL,
    "cotacaoItemId" TEXT NOT NULL,
    "cotacaoFornecedorId" TEXT NOT NULL,
    "precoUnitario" DECIMAL(12,4) NOT NULL,
    "prazoDias" INTEGER,
    "observacao" VARCHAR(500),
    "situacao" "CotacaoRespostaSituacao" NOT NULL DEFAULT 'PENDENTE',
    "origem" TEXT NOT NULL,
    "importacaoId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CotacaoResposta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "CotacaoImportacao" (
    "id" TEXT NOT NULL,
    "cotacaoId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "formato" TEXT NOT NULL,
    "arquivoNome" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "linhasLidas" INTEGER NOT NULL,
    "linhasGravadas" INTEGER NOT NULL,
    "erros" JSONB NOT NULL DEFAULT '[]',
    "avisos" JSONB NOT NULL DEFAULT '[]',
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CotacaoImportacao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PrecoReferenciaConcorrente" (
    "id" TEXT NOT NULL,
    "cotacaoItemId" TEXT NOT NULL,
    "importacaoId" TEXT,
    "fonte" TEXT NOT NULL,
    "preco" DECIMAL(12,4) NOT NULL,
    "url" TEXT,
    "dataConsulta" TIMESTAMP(3),
    "observacao" TEXT,
    "situacao" "CotacaoRespostaSituacao" NOT NULL DEFAULT 'PENDENTE',
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PrecoReferenciaConcorrente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "FornecedorRegistro" (
    "id" TEXT NOT NULL,
    "documento" TEXT,
    "idfornecedorAthos" INTEGER,
    "nome" TEXT NOT NULL,
    "whatsapp" TEXT,
    "email" TEXT,
    "observacao" TEXT,
    "origem" TEXT NOT NULL DEFAULT 'manual',
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FornecedorRegistro_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ProdutoFornecedorReferencia" (
    "id" TEXT NOT NULL,
    "documento" TEXT NOT NULL,
    "codigoFornecedor" TEXT NOT NULL,
    "idprodutoAthos" INTEGER NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProdutoFornecedorReferencia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "NotaEntradaItem" (
    "id" TEXT NOT NULL,
    "notaEntradaId" INTEGER NOT NULL,
    "nItem" INTEGER NOT NULL,
    "cProd" TEXT NOT NULL,
    "cEAN" TEXT,
    "cEANTrib" TEXT,
    "gtin" TEXT,
    "xProd" TEXT NOT NULL,
    "ncm" TEXT,
    "cfop" TEXT,
    "uCom" TEXT,
    "qCom" DECIMAL(16,4) NOT NULL,
    "vUnCom" DECIMAL(20,10) NOT NULL,
    "vProd" DECIMAL(14,2) NOT NULL,
    "vDesc" DECIMAL(14,2),
    "idprodutoAthos" INTEGER,
    "casamento" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotaEntradaItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PedidoCompra" (
    "id" TEXT NOT NULL,
    "cotacaoId" TEXT NOT NULL,
    "cotacaoFornecedorId" TEXT NOT NULL,
    "numeroPedido" INTEGER NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "itens" JSONB NOT NULL,
    "snapshot" JSONB NOT NULL,
    "pdfObjectName" TEXT,
    "canceladoEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PedidoCompra_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "CotacaoEnvio" (
    "id" TEXT NOT NULL,
    "cotacaoId" TEXT NOT NULL,
    "cotacaoFornecedorId" TEXT,
    "pedidoCompraId" TEXT,
    "tipo" TEXT NOT NULL,
    "canal" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "erroCodigo" TEXT,
    "chatwootConversationId" INTEGER,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CotacaoEnvio_pkey" PRIMARY KEY ("id")
);

-- CreateSequence: numero proprio da cotacao (C-NNNN) e do pedido de compra (PC-NNNN); consumidos so na criacao.
CREATE SEQUENCE IF NOT EXISTS "Cotacao_numeroCotacao_seq" START WITH 1 MINVALUE 1;
CREATE SEQUENCE IF NOT EXISTS "PedidoCompra_numeroPedido_seq" START WITH 1 MINVALUE 1;

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Cotacao_numeroCotacao_key" ON "Cotacao"("numeroCotacao");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Cotacao_status_atualizadoEm_idx" ON "Cotacao"("status", "atualizadoEm");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CotacaoItem_idprodutoAthos_idx" ON "CotacaoItem"("idprodutoAthos");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "CotacaoItem_cotacaoId_codigo_key" ON "CotacaoItem"("cotacaoId", "codigo");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "CotacaoFornecedor_linkToken_key" ON "CotacaoFornecedor"("linkToken");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CotacaoFornecedor_documento_idx" ON "CotacaoFornecedor"("documento");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "CotacaoFornecedor_cotacaoId_codigo_key" ON "CotacaoFornecedor"("cotacaoId", "codigo");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CotacaoResposta_cotacaoFornecedorId_idx" ON "CotacaoResposta"("cotacaoFornecedorId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "CotacaoResposta_cotacaoItemId_cotacaoFornecedorId_key" ON "CotacaoResposta"("cotacaoItemId", "cotacaoFornecedorId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CotacaoImportacao_cotacaoId_criadoEm_idx" ON "CotacaoImportacao"("cotacaoId", "criadoEm");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PrecoReferenciaConcorrente_cotacaoItemId_fonte_key" ON "PrecoReferenciaConcorrente"("cotacaoItemId", "fonte");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "FornecedorRegistro_documento_key" ON "FornecedorRegistro"("documento");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "FornecedorRegistro_idfornecedorAthos_key" ON "FornecedorRegistro"("idfornecedorAthos");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ProdutoFornecedorReferencia_idprodutoAthos_idx" ON "ProdutoFornecedorReferencia"("idprodutoAthos");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ProdutoFornecedorReferencia_documento_codigoFornecedor_key" ON "ProdutoFornecedorReferencia"("documento", "codigoFornecedor");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "NotaEntradaItem_gtin_idx" ON "NotaEntradaItem"("gtin");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "NotaEntradaItem_cProd_idx" ON "NotaEntradaItem"("cProd");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "NotaEntradaItem_idprodutoAthos_idx" ON "NotaEntradaItem"("idprodutoAthos");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "NotaEntradaItem_notaEntradaId_nItem_key" ON "NotaEntradaItem"("notaEntradaId", "nItem");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PedidoCompra_numeroPedido_key" ON "PedidoCompra"("numeroPedido");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PedidoCompra_cotacaoId_idx" ON "PedidoCompra"("cotacaoId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PedidoCompra_cotacaoFornecedorId_idx" ON "PedidoCompra"("cotacaoFornecedorId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CotacaoEnvio_cotacaoId_idx" ON "CotacaoEnvio"("cotacaoId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CotacaoEnvio_cotacaoFornecedorId_tipo_canal_idx" ON "CotacaoEnvio"("cotacaoFornecedorId", "tipo", "canal");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CotacaoItem_cotacaoId_fkey') THEN
    ALTER TABLE "CotacaoItem" ADD CONSTRAINT "CotacaoItem_cotacaoId_fkey" FOREIGN KEY ("cotacaoId") REFERENCES "Cotacao"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CotacaoFornecedor_cotacaoId_fkey') THEN
    ALTER TABLE "CotacaoFornecedor" ADD CONSTRAINT "CotacaoFornecedor_cotacaoId_fkey" FOREIGN KEY ("cotacaoId") REFERENCES "Cotacao"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CotacaoResposta_cotacaoItemId_fkey') THEN
    ALTER TABLE "CotacaoResposta" ADD CONSTRAINT "CotacaoResposta_cotacaoItemId_fkey" FOREIGN KEY ("cotacaoItemId") REFERENCES "CotacaoItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CotacaoResposta_cotacaoFornecedorId_fkey') THEN
    ALTER TABLE "CotacaoResposta" ADD CONSTRAINT "CotacaoResposta_cotacaoFornecedorId_fkey" FOREIGN KEY ("cotacaoFornecedorId") REFERENCES "CotacaoFornecedor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CotacaoImportacao_cotacaoId_fkey') THEN
    ALTER TABLE "CotacaoImportacao" ADD CONSTRAINT "CotacaoImportacao_cotacaoId_fkey" FOREIGN KEY ("cotacaoId") REFERENCES "Cotacao"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PrecoReferenciaConcorrente_cotacaoItemId_fkey') THEN
    ALTER TABLE "PrecoReferenciaConcorrente" ADD CONSTRAINT "PrecoReferenciaConcorrente_cotacaoItemId_fkey" FOREIGN KEY ("cotacaoItemId") REFERENCES "CotacaoItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'NotaEntradaItem_notaEntradaId_fkey') THEN
    ALTER TABLE "NotaEntradaItem" ADD CONSTRAINT "NotaEntradaItem_notaEntradaId_fkey" FOREIGN KEY ("notaEntradaId") REFERENCES "NotaEntrada"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PedidoCompra_cotacaoId_fkey') THEN
    ALTER TABLE "PedidoCompra" ADD CONSTRAINT "PedidoCompra_cotacaoId_fkey" FOREIGN KEY ("cotacaoId") REFERENCES "Cotacao"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PedidoCompra_cotacaoFornecedorId_fkey') THEN
    ALTER TABLE "PedidoCompra" ADD CONSTRAINT "PedidoCompra_cotacaoFornecedorId_fkey" FOREIGN KEY ("cotacaoFornecedorId") REFERENCES "CotacaoFornecedor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CotacaoEnvio_cotacaoId_fkey') THEN
    ALTER TABLE "CotacaoEnvio" ADD CONSTRAINT "CotacaoEnvio_cotacaoId_fkey" FOREIGN KEY ("cotacaoId") REFERENCES "Cotacao"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CotacaoEnvio_cotacaoFornecedorId_fkey') THEN
    ALTER TABLE "CotacaoEnvio" ADD CONSTRAINT "CotacaoEnvio_cotacaoFornecedorId_fkey" FOREIGN KEY ("cotacaoFornecedorId") REFERENCES "CotacaoFornecedor"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$$;
