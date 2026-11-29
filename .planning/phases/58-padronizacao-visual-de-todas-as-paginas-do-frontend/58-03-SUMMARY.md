---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
plan: 03
subsystem: backend-database
tags: [prisma, migration, propostas, chatwoot]
requires: []
provides:
  - "Proposta.chatwootConversationId (Int?) and Proposta.enviadaChatwootEm (DateTime?) in schema, migration and generated client"
  - "null defaults for both fields in the propostas Prisma fake"
affects: [58-07]
tech-stack:
  added: []
  patterns: ["additive idempotent migration (ADD COLUMN IF NOT EXISTS) validated on a disposable Postgres 16"]
key-files:
  created:
    - apps/backend/prisma/migrations/20261129150000_add_proposta_enviada_chatwoot/migration.sql
  modified:
    - apps/backend/prisma/schema.prisma
    - apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts
key-decisions:
  - "Both columns nullable with no default; existing proposals stay NULL; last send wins on resend"
requirements-completed: [D-26, D-17]
duration: ~15min
completed: 2026-11-29
status: complete
actuals:
  tokens: 2500
  tasks: 2
  commits: 1
commits: 1
plan_head_before: bac1ee743f154f0ad534c998e343e947eb293bd3
plan_head_after: cf64cd2eac2d6919b4505ec9e3b8c042d133b739
---

# Phase 58 Plan 03: Proposta Chatwoot send-tracking columns Summary

Two nullable columns (`chatwootConversationId INTEGER`, `enviadaChatwootEm TIMESTAMP(3)`) on `Proposta`, added through an additive, idempotent migration and proven on a real disposable Postgres 16.

## Tasks

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Migration, Prisma schema, fake defaults, regenerated client | cf64cd2 | schema.prisma, migration.sql, prisma-proposta.fake.ts |
| 2 | [BLOCKING] Validate migration on disposable Postgres 16 | (no code change) | - |

## Verification

- `prisma validate` (dummy DATABASE_URL): schema valid.
- `prisma generate`: client regenerated with the new fields.
- `npm --prefix apps/backend run test -- src/modules/propostas`: 16 suites passed (4 skipped), 692 tests passed, 13 skipped, 0 failed. (The "entity.too.large" stack trace in the output is the expected 413 test case.)
- `validar-migration-descartavel.sh` with the three prerequisite migrations: applied the target twice (second run printed the two "already exists, skipping" notices) and printed `OK: Proposta com 35 colunas; migration aplicada duas vezes sem erro`.
- `docker ps -a` lists no `pg54-validacao` container after the run (cleanup trap worked). The script only published 127.0.0.1:55454; ports 5435/5440 and the Athos host were never touched.
- `git diff --name-only --diff-filter=MD 788cf9a -- apps/backend/prisma/migrations` is empty: no existing migration modified or deleted.

## Deviations from Plan

None - plan executed exactly as written.

Note: the worktree has no `node_modules`; Prisma resolved to the parent checkout's `/root/SistemaOrcamento/node_modules`, so `prisma generate` refreshed the (git-ignored) generated client there. The change is purely additive (two optional fields).

## Known Stubs

None.

## Threat Flags

None. Mitigations T-58-05 (additive nullable columns only, applied twice, no existing migration edited) and T-58-06 (disposable container only) were applied as planned.

## Self-Check: PASSED

- FOUND: migration.sql, schema.prisma fields, fake defaults
- FOUND: commit cf64cd2
