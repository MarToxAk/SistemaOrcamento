---
phase: 61-cotacao-de-precos-com-fornecedores-e-concorrentes
plan: 01
subsystem: backend/cotacoes
status: complete
tags: [prisma, migration, numbering, test-fixture]
requires: []
provides:
  - "Schema and idempotent migration for the whole of Phase 61 (11 tables, 2 enums, 2 sequences)"
  - "cotacao-numero.util (C-NNNN, PC-NNNN, I01, F01 helpers and limits)"
  - "CotacaoError and the CotacaoCodigo union"
  - "criarPrismaCotacaoFake (generic in-memory Prisma)"
affects: [61-02, 61-03, 61-17]
tech-stack:
  added: []
  patterns: ["table-driven in-memory Prisma fake", "DO-block guarded enums and foreign keys in migrations"]
key-files:
  created:
    - apps/backend/prisma/migrations/20261208120000_add_cotacoes/migration.sql
    - apps/backend/src/modules/cotacoes/cotacao-numero.util.ts
    - apps/backend/src/modules/cotacoes/cotacao-numero.util.test.ts
    - apps/backend/src/modules/cotacoes/cotacoes.errors.ts
    - apps/backend/src/modules/cotacoes/__fixtures__/prisma-cotacao.fake.ts
    - apps/backend/src/modules/cotacoes/__fixtures__/prisma-cotacao.fake.test.ts
  modified:
    - apps/backend/prisma/schema.prisma
decisions:
  - "Migration SQL was generated with prisma migrate diff (old schema to new) and rewritten mechanically to the idempotent style, so it matches the schema exactly (no drift)"
  - "PedidoCompra foreign keys are RESTRICT and CotacaoEnvio.cotacaoFornecedorId is SET NULL; all other Cotacao children cascade"
  - "Fixture $queryRaw nextval returns [{ nextval: BigInt }] like Postgres; later plans use Number(...)"
metrics:
  tasks: 2
  completed: 2026-12-08
actuals:
  tokens: 18700
  tasks: 2
  commits: 2
plan_head_before: db6f8c90
plan_head_after: cec651dd
---

# Phase 61 Plan 01: Foundation Summary

Whole-phase data model in one additive idempotent migration, C-NNNN / PC-NNNN numbering with stable I01 / F01 CSV codes, the shared `CotacaoError`, and a table-driven in-memory Prisma fixture.

## What was built

- **Task 1** (`40e322a2`): `schema.prisma` gained enums `CotacaoStatus` and `CotacaoRespostaSituacao`, models `Cotacao`, `CotacaoItem`, `CotacaoFornecedor`, `CotacaoResposta`, `CotacaoImportacao`, `PrecoReferenciaConcorrente`, `FornecedorRegistro`, `ProdutoFornecedorReferencia`, `NotaEntradaItem`, `PedidoCompra`, `CotacaoEnvio`, and the back-relation `NotaEntrada.itens` (no column added to `NotaEntrada`). Migration `20261208120000_add_cotacoes` creates them plus sequences `Cotacao_numeroCotacao_seq` and `PedidoCompra_numeroPedido_seq`, using guarded DO blocks and `IF NOT EXISTS` everywhere.
- **Task 2** (`cec651dd`): `cotacao-numero.util.ts` (8 exported functions plus `LIMITE_ITENS_COTACAO = 200`, `LIMITE_FORNECEDORES_COTACAO = 50`), `cotacoes.errors.ts` (29 codes), `criarPrismaCotacaoFake` with all 12 delegates, `$transaction`, `$queryRaw` (nextval), `_tabelas`, `_sequencias`.

## Verification

- Disposable-chain validator (own container on 127.0.0.1:55460, shell DATABASE_URL never used): "OK: conferencia devolveu '11'" and "OK: sem deriva nos objetos"; migration re-applied cleanly (idempotent, only "already exists, skipping" notices).
- `prisma:generate` succeeds; `npx tsc --noEmit -p apps/backend/tsconfig.json` exits 0.
- `cotacao-numero.util` suite: 13 tests pass; `prisma-cotacao.fake` suite: 16 tests pass.
- `grep -c "^model Cotacao"` = 6; `grep -c "COT-" .planning/REQUIREMENTS.md` = 28 (all 13 `| COT-NN | Phase 61 | Pending |` rows present; nothing edited); `package-lock.json` unchanged.

## Deviations from Plan

None - plan executed as written. Notes: `npm ci --ignore-scripts` was run in the worktree because `node_modules` was missing (no lockfile change). The plan-commit ledger file (protocol 0c) was not created before the first commit, so `plan_head_before` is the known parent commit `db6f8c90` and `commits` was measured with `git rev-list --count db6f8c90..cec651dd` (2). The migration was never applied to any database other than the disposable container.

## Known Stubs

None.

## Threat Flags

None. No network endpoints, auth paths or Athos access were added; no foreign key targets an Athos table.

## Self-Check: PASSED

All 7 files exist; commits `40e322a2` and `cec651dd` are ancestors of HEAD.
