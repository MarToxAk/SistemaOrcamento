---
phase: quick-261231-eto
plan: 01
subsystem: athos-integration
tags: [athos, composite-products, cost, nestjs, postgresql]
status: complete

requires:
  - phase: quick-261231-e27
    provides: athos-produto-custo.util.ts (real cost and margin derivation)
provides:
  - Recalculation of composite costs on item cost and composition changes, all levels
  - Preview and confirmation endpoints with the component sum base (unidade or caixa)
affects: [athos-produto, athos-produto-composto]

tech-stack:
  added: []
  patterns:
    - Pure planning util plus DB functions over a caller-owned PoolClient

key-files:
  created:
    - apps/backend/src/modules/integrations/athos/athos-composto-custo.util.ts
    - apps/backend/src/modules/integrations/athos/athos-composto-custo.db.ts
    - apps/backend/src/modules/integrations/athos/dto/recalculo-compostos.dto.ts
    - apps/backend/src/modules/integrations/athos/__fixtures__/composto.fixtures.ts
    - apps/backend/src/modules/integrations/athos/athos-composto-custo.util.test.ts
    - apps/backend/src/modules/integrations/athos/athos-composto-base.util.test.ts
    - apps/backend/src/modules/integrations/athos/athos-composto-custo.clone.it.test.ts
  modified:
    - apps/backend/src/modules/integrations/athos/athos-produto.service.ts
    - apps/backend/src/modules/integrations/athos/athos-produto-composto.service.ts
    - apps/backend/src/modules/integrations/athos/athos-produto-composto.controller.ts
    - apps/backend/src/modules/integrations/athos/athos-produto.controller.ts
    - apps/backend/src/modules/integrations/athos/athos-produto-custo.util.ts

key-decisions:
  - "Component sum base: unidade (box = sum x quantidadecaixa) or caixa (box = sum), deduced from the stored cost; unknown base is never written without the operator choosing it"
  - "User decision: a consistent composite whose quantidadecaixa goes from 1 to N is base unidade (box rescaled, unit unchanged); a sheet yielding N pieces must send valorcustocaixa with quantidadecaixa"
  - "A base sent for an unconfirmed composite never replaces a deduced base"

requirements-completed: [ATHOS-7.5-1, ATHOS-7.5-2, ATHOS-7.5-3, ATHOS-7.5-4, ATHOS-7.5-5, ATHOS-7.5-6]

duration: 15min
completed: 2026-12-31
actuals:
  tokens: 37027
  tasks: 3
  commits: 10
commits: 10
plan_head_before: 12dc1f144ccedd81d1d9abf047e12f1244efaa28
plan_head_after: dd6033f99797cf48bf81b71aa4a30935372e78b6
---

# Quick task 261231-eto: Athos composite cost recalculation Summary

**Item cost and composition changes now recalculate every consistent composite above, in the same
transaction and without touching sale prices, with the component sum read as either a unit cost or
a box cost, plus a write-free preview and an explicit confirmation.**

## What changed

- `editarProduto` recalculates the composites above when the unit real cost changes.
- Add, quantity change and remove of a component recalculate the master and everything above.
- Statuses: `atualizar`, `sem_mudanca`, `divergente`, `incompleto`, `ciclo`. Only `atualizar` is written.
- Correction applied during execution (`patch-produtos-compostos.md`, corrected sections 7.3 and 7.5):
  the plan's rule "sum is the cost of one unit" was wrong. It overrides plan rules 8, 9, 12 and
  D-03, D-04, D-10, D-15 where they conflict. PLAN.md was left untouched.

## How to call preview and confirmation

Preview (writes nothing):

`POST /api/athos/produtos/:idproduto/recalculo-compostos/previa`

```json
{ "valorcustocaixa": 4 }
{ "composicao": [{ "idprodutodetail": 90001, "quantidade": 3 }] }
{ "confirmar": [{ "idproduto": 90013, "base": "unidade" }] }
{}
```

Cost fields and `composicao` cannot be sent together. Each entry carries `base`,
`custoNovoPorBase` (`{ unidade, caixa }`) and `custoNovo` (box cost; `null` when `base` is `null`).

Confirmation (writes the confirmed composites and the consistent ones above them):

`POST /api/athos/produtos/:idproduto/recalculo-compostos`

```json
{ "confirmacoes": [{ "idproduto": 90013, "custoNovo": 170, "base": "unidade" }] }
```

- `base` is required when the preview shows `base: null` (422 without it, nothing written).
- `custoNovo` must match the calculated value for the chosen base (409, nothing written).
- To confirm several levels at once, pass the same ids and bases in the preview's `confirmar`.
- The confirmation has no simulation: make the real cost or composition change first.

## Quantity-only edit (`quantidadecaixa`)

- Consistent composite on base `unidade` (includes every consistent composite that had quantity 1):
  the box cost becomes sum x new quantity, the unit cost does not change. **User decision** for the
  1 to N case, locked by ETO-Q5 (sum 1.48, 1 to 4: box 5.920, unit 1.480, nothing above).
- Base `caixa`: the box cost stays, the unit cost changes and propagates upward.
- Divergent, incomplete or cyclic composite: the box cost is left untouched.
- A sheet that starts yielding N pieces: send `valorcustocaixa` together with `quantidadecaixa`
  (stated in the product PATCH Swagger text).

## Verification (final tree, commit dd6033f9)

| Check | Result |
|-------|--------|
| Athos module, `ATHOS_IT_CLONE=0` | `Test Suites: 7 skipped, 42 passed, 42 of 49 total` / `Tests: 41 skipped, 942 passed, 983 total` |
| `tsc --noEmit` | exit 0 |
| Clone IT, `athos-composto-custo.clone` | `Test Suites: 1 passed, 1 total` / `Tests: 9 passed, 9 total` |

Baseline at start: 40 suites passed, 6 skipped; 840 tests passed, 32 skipped.

The clone IT **ran** against 127.0.0.1:5440/athos only. Row count and content hash of `produto`,
`produto_composto` and `conf_inicial` were identical before and after, with 0 temporary products left.

## Changes to tests written earlier in this task

- Tasks 1 and 2: **no expected result changed** because of the base rule; after the patch those
  files only gained tests.
- Task 3 (preview and DTO), because `confirmar` changed from `[id]` to `[{ idproduto, base? }]`
  (patch section 4 item 1): ETO-P5, the "confirmar fora do calculo" case of ETO-P7, the accepted
  DTO body, and the "confirmar nao inteiro" input.
- Pre-existing tests (D-14): composition mock sequences gained the two composition reads and
  `BEGIN`, exact-equality expectations gained `recalculoCompostos`, and the CUSTO helper takes the
  expected call count. No assertion was removed or loosened.

## Commits

| Commit | Type | Content |
|--------|------|---------|
| 1383c16d | test | Failing tracer (Task 1 RED) |
| 94e0b245 | feat | Util, DB module, edit hook (Task 1) |
| c5a09263 | test | Rule coverage and failing hook tests (Task 2 RED) |
| e0b09fde | feat | Composition hooks, quantity-only edit (Task 2) |
| 3d591212 | test | Failing preview and confirmation tests (Task 3 RED) |
| 804b9030 | fix | Correction patch alone (section 3) |
| 9733891e | feat | Preview and confirmation endpoints (Task 3) |
| 197c5d25 | test | Base choice and quantity tests |
| 9f0611d6 | fix | Base in preview and confirmation (section 4) |
| dd6033f9 | test | Clone integration test |

## Deviations from Plan

1. **[Requirement change from the user] Component sum base.** `git apply --check` passed and the
   patch was applied as written, committed alone, then section 4 items 1 to 5 were done on top.
2. **[Rule 2] Base cannot write an unconfirmed composite.** On top of the patch, a sent base
   replaces a deduced base only for a confirmed composite. The API only sends bases for confirmed
   ids, so this guards the pure util against other callers. Commit 9f0611d6.
3. **[Rule 2] Cyclic composite on quantity-only edit.** `caixaParaNovaQuantidade` also returns null
   for a composite in a cycle, so D-05 (never written) holds there too.
4. **[Rule 2] Repeated id in the preview's `confirmar`** returns 422, as in the confirmation, since
   two different bases for one product would be ambiguous.
5. **[Rule 1] `custoUnitarioItem` rounds `custorealunitario` to 3 decimals**, as the column stores
   it, so a simulated value matches the saved one.
6. **[Rule 3] Clone IT restores `conf_inicial.datahora`.** Rules on `produto` bump it on every
   insert and update, so restoring it was needed to leave the data as it was.
7. **TDD note:** the Task 3 RED commit failed at compile time (missing DTO and methods), not on
   assertions. ETO-Q5 to ETO-Q7 lock existing behaviour and passed on first run.

The pure util never lists a composite in its own `aguardando` when it is part of a cycle.

## Points to watch

- **Deployment:** both stacks (Bom Custo papelaria and Box) need a redeploy. Nothing was pushed,
  merged or published.
- **Athos screen:** changes made there do not go through this code. Per the patch document
  (section 6, deduced from captured SQL, not tested with N above 1), the Athos command seems to treat
  every composite as base `caixa`; saving a new loose-sheet cost there could divide a pack's cost
  and price by N.
- **Ambiguous composites:** the patch document counts 10 active composites whose base cannot be
  deduced; they need the base on their first confirmation.
- **Old values:** the log line per written composite (`base`, `custoAtual`, `custoNovo`) is the only
  trail of an overwritten ERP cost.
- **Concurrent composition changes** on the same master can leave it stale; it then shows as
  `divergente` instead of being overwritten.
- **Clone sequences** of `produto` and `produto_composto` advanced during the IT runs; table data
  did not change.

## Known Stubs

None.

## User Setup Required

None.

## Self-Check: PASSED

All created files and all 10 commits were verified.
