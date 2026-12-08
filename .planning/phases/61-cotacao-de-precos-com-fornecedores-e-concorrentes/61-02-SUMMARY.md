---
phase: 61-cotacao-de-precos-com-fornecedores-e-concorrentes
plan: 02
subsystem: integrations/athos
tags: [athos, postgres-9.0, read-only, suppliers, purchases, cotacao]
requires: []
provides:
  - "SQL_* read-only Athos constants (purchases, suppliers, GTIN, references, sale price)"
  - "AthosOrcamentoService.lerSomenteLeituraAthos (public read-only door, COT-12)"
  - "AthosComprasService (exported by AthosModule)"
affects: [61-03, later cotacao plans that read Athos]
tech-stack:
  added: []
  patterns: ["single read-only door to Athos", "generic SQL lint test over every exported constant", "opt-in hard-locked clone IT"]
key-files:
  created:
    - apps/backend/src/modules/integrations/athos/athos-compras.sql.ts
    - apps/backend/src/modules/integrations/athos/athos-compras.sql.test.ts
    - apps/backend/src/modules/integrations/athos/athos-compras.service.ts
    - apps/backend/src/modules/integrations/athos/athos-compras.service.test.ts
    - apps/backend/src/modules/integrations/athos/athos-compras.guard.test.ts
    - apps/backend/src/modules/integrations/athos/athos-compras.clone.it.test.ts
  modified:
    - apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts
    - apps/backend/src/modules/integrations/athos/athos.module.ts
key-decisions:
  - "AthosComprasService does not import pg at all; the client type is derived from lerSomenteLeituraAthos so the guard can forbid any pg import"
  - "COALESCE(e.dataemissao, e.dataentrada) is the purchase date and rows with no date are excluded from the last-purchase query"
  - "fornecedor_fisico PK column is idfornecedofisico (no 'r'), as in the DDL; confirmed on the clone"
requirements-completed: [COT-12, COT-02, COT-03, COT-06]
status: complete
duration: resumed after API limit
completed: 2026-12-08
plan_head_before: db6f8c901d92cda3a6527b0b360b999b78c9f1c2
plan_head_after: 120ab8be9ce85c187dc4e9635e64aaebcd585dd5
actuals:
  tokens: 28000
  tasks: 3
  commits: 3
---

# Phase 61 Plan 02: Athos purchases and suppliers read access Summary

Read-only, PostgreSQL 9.0-safe access to Athos purchases and suppliers through a single READ ONLY door, with lint, guard and clone tests.

## Tasks

| Task | Commit | Result |
|------|--------|--------|
| 1 SQL constants + lint | 0c1cdb32 | 8 SELECT-only constants, 52 lint tests |
| 2 wrapper, service, module, guard | 16765ff6 | `lerSomenteLeituraAthos`, `AthosComprasService`, 40 tests |
| 3 clone IT | 120ab8be | 9 tests, skipped by default, all pass against the clone |

## Test results

- `npm --prefix apps/backend run test -- athos-compras --no-coverage`: 3 suites passed, 92 tests passed (clone IT: 9 skipped without the flag).
- Clone run (`ATHOS_IT_CLONE=1`, 127.0.0.1:5440, password only on the command line): 9/9 passed, 0 skipped.
- Existing `athos-orcamento*` suites: 172 passed; one suite (`athos-orcamento-proposta-leitura.test.ts`) fails to compile with TS2550 (`Array.prototype.at`) - pre-existing, see Deferred Issues.

## Spike S1 findings (clone)

- `entrada` (status, cancelada, count): `(true, null, 393)` and `(null, true, 1)`. Assumption A5 holds: `cancelada = true` marks cancelled entries (status is null for it); active entries have `cancelada` NULL, so `COALESCE(cancelada, false) = false` is required (and used).
- `entrada.dataemissao` type: domain `dmdata`; `CAST(... AS date)` works.
- All tables and columns of the DDL dump exist on the clone; no SQL correction was needed. Final column list = the one in Task 1 plus `fornecedor_fisico.idfornecedofisico`.

## Deviations from Plan

**1. [Rule 2 - Correctness] Exclude purchase rows without any date** - `SQL_ULTIMAS_COMPRAS` adds `COALESCE(e.dataemissao, e.dataentrada) IS NOT NULL` so an undated row cannot be mapped to an invalid result. Commit 16765ff6.

**2. [Rule 2 - Privacy/guard] No pg import in the service** - the plan only forbade a pool; the service has no `pg` import at all (type derived from the wrapper), making the guard test stricter. Commit 16765ff6.

Otherwise the plan was executed as written. The run was interrupted once by an API usage limit and resumed; no work was lost.

## Deferred Issues

- Pre-existing: `tsc --noEmit` and the jest suite `athos-orcamento-proposta-leitura.test.ts` report TS2550 (`.at` needs lib es2022) in files untouched by this plan (also `nfse-adn-importacao.service.test.ts`, `nfse.service.liberacao.test.ts`). No error in any file of this plan. Not fixed (out of scope; tsconfig lib change).

## Known Stubs

None.

## Threat Flags

None. No new endpoints, no writes, no dependency added (package-lock.json unchanged).

## Self-Check: PASSED

All six created files and the two modified files exist; commits 0c1cdb32, 16765ff6, 120ab8be are in HEAD.
