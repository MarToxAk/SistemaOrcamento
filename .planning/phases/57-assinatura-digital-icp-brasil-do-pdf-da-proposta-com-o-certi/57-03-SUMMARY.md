---
phase: 57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi
plan: 03
subsystem: database
tags: [prisma, postgres, migration, proposta, pdf-assinado]

requires:
  - phase: 56
    provides: tabela Proposta com 32 colunas e migrations 20261128130000 / 20261128140000
provides:
  - Coluna Proposta.pdfAssinado BOOLEAN NOT NULL DEFAULT false (migration aditiva e idempotente)
  - Campo pdfAssinado Boolean @default(false) em model Proposta e cliente Prisma regenerado
  - Default pdfAssinado false no fake de Prisma dos testes de propostas
affects: [57-04, 57-06, 57-07]

actuals:
  tokens: 3000
  tasks: 2
  commits: 1
plan_head_before: 490142dee871c2fa9d90c0f9be0df245c404306b
plan_head_after: 6d1bc2d19a7caf1d7728f82d98ba492ae411d7ca
commits: 1

tech-stack:
  added: []
  patterns:
    - "Migration aditiva com ADD COLUMN IF NOT EXISTS, validada duas vezes em Postgres 16 descartavel"

key-files:
  created:
    - apps/backend/prisma/migrations/20261128150000_add_proposta_pdf_assinado/migration.sql
  modified:
    - apps/backend/prisma/schema.prisma
    - apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts

key-decisions:
  - "D-14: so a coluna booleana pdfAssinado e persistida; o motivo de nao estar assinado e calculado na leitura"
  - "D-07: propostas ja emitidas ficam false pelo DEFAULT; nenhum dado existente e reescrito"

requirements-completed: [P57-S4, P57-S6]

duration: 10min
completed: 2026-11-28
status: complete
---

# Phase 57 Plan 03: Coluna pdfAssinado Summary

**Coluna `Proposta.pdfAssinado BOOLEAN NOT NULL DEFAULT false` com migration aditiva e idempotente, campo no schema Prisma e default no fake de testes, provada em Postgres 16 descartavel (33 colunas apos duas aplicacoes).**

## Performance

- **Duration:** ~10 min
- **Tasks:** 2 (Task 2 e validacao sem alteracao de arquivos, por isso 1 commit de codigo)
- **Files modified:** 3

## Accomplishments

- Migration `20261128150000_add_proposta_pdf_assinado` com um unico statement `ADD COLUMN IF NOT EXISTS`, sem alterar nenhuma migration existente (`git diff --diff-filter=MD` vazio).
- `model Proposta` ganhou `pdfAssinado Boolean @default(false)` logo apos `pdfGeradoEm`, com comentario `///`.
- `prisma validate` e `prisma generate` verdes (Prisma Client v5.22.0); o tipo gerado contem `pdfAssinado`.
- Pasta `src/modules/propostas` verde: 573 passed, 13 skipped (skips pre-existentes), 0 failed.
- Validacao BLOCKING: `validar-migration-descartavel.sh` saiu 0 com "OK: Proposta com 33 colunas; migration aplicada duas vezes sem erro" (o NOTICE de "already exists, skipping" na segunda aplicacao confirma a idempotencia). `docker ps -a` lista 0 containers `pg54-validacao` depois da execucao.

## Task Commits

1. **Task 1: coluna pdfAssinado (migration, schema, fake, cliente gerado)** - `6d1bc2d` (feat)
2. **Task 2: validar migration em Postgres 16 descartavel** - sem commit (so validacao; container removido pelo trap do script)

## Deviations from Plan

None - plan executed exactly as written.

Nota de ambiente (nao e desvio): o worktree nao tinha `node_modules`. Foi criado um `node_modules` local e nao versionado (symlinks para o `node_modules` compartilhado, exceto `@prisma` e `.prisma`, copiados de verdade) para que `prisma generate` escrevesse apenas dentro do worktree. Conferido: o `.prisma` compartilhado em `/root/SistemaOrcamento/node_modules` ficou com o mesmo hash de arquivos/mtimes antes e depois e continua sem `pdfAssinado`.

## Issues Encountered

None.

## Known Stubs

None.

## Threat Flags

None - sem novo endpoint, caminho de auth ou acesso a arquivo; apenas uma coluna booleana com default.

## Next Phase Readiness

O plano 04 pode gravar `pdfAssinado: true` no momento em que guarda o arquivo assinado e os planos de leitura (selo e aviso do detalhe) podem ler a coluna. Em producao a coluna entra no proximo `prisma migrate deploy` do bootstrap. Nenhuma conexao foi aberta com 5435, 5440 ou Athos.

## Self-Check: PASSED

- FOUND: apps/backend/prisma/migrations/20261128150000_add_proposta_pdf_assinado/migration.sql
- FOUND: commit 6d1bc2d (ancestral de HEAD)
- grep pdfAssinado: schema 1, migration 1, fake 1
