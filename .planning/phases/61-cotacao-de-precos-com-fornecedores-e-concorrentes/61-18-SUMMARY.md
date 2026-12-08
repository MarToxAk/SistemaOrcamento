---
phase: 61-cotacao-de-precos-com-fornecedores-e-concorrentes
plan: 18
subsystem: backend/cotacoes
status: complete
tags: [lifecycle, status-machine, compare-and-set, module-wiring, athos-read-only-guard]
requires: ["61-01", "61-05", "61-06", "61-17"]
provides:
  - "CotacoesService.abrir/fechar/reabrir/cancelar/atualizarCabecalho, each an atomic updateMany compare-and-set"
  - "POST /cotacoes/:id/abrir|fechar|reabrir|cancelar (200) and PATCH /cotacoes/:id, admin-only"
  - "CotacoesModule importing AthosModule and registering/exporting the item and supplier controllers and services"
  - "COT-12 guard test over every non-test file of the module (PERMITIDOS_ATHOS, TOKENS_PROIBIDOS, acharViolacoes)"
affects: [61-08, 61-10, 61-12, 61-13, 61-19]
tech-stack:
  added: []
  patterns: ["child-dependent preconditions (items, suppliers, active purchase order) placed in the same updateMany where as the expected status, so there is no check-then-write window", "diagnosis read only after a count-0 update, to pick 404 / 422 / COTACAO_COM_PEDIDO / TRANSICAO_INVALIDA", "source-scanning guard test with a self-tested scanner"]
key-files:
  created:
    - apps/backend/src/modules/cotacoes/cotacao-ciclo.http.test.ts
    - apps/backend/src/modules/cotacoes/cotacoes-athos.guard.test.ts
  modified:
    - apps/backend/src/modules/cotacoes/cotacoes.service.ts
    - apps/backend/src/modules/cotacoes/cotacoes.controller.ts
    - apps/backend/src/modules/cotacoes/dto/cotacoes.dto.ts
    - apps/backend/src/modules/cotacoes/cotacoes.module.ts
decisions:
  - "Preconditions live in the compare-and-set where: abrir uses itens/fornecedores some, reabrir and cancelar use pedidos none canceladoEm null; a count of 0 triggers a follow-up read that only chooses the error"
  - "Error precedence on abrir: wrong status is TRANSICAO_INVALIDA first; only from RASCUNHO are COTACAO_SEM_ITENS then COTACAO_SEM_FORNECEDORES reported (422)"
  - "cancelar accepts RASCUNHO, ABERTA and FECHADA; a CANCELADA cotacao is terminal (every transition 409)"
  - "cancelar revokes links with updateMany where linkToken is not null and linkRevogadoEm is null, so an earlier revocation timestamp is preserved"
  - "PATCH with neither titulo nor observacao is 400 VALOR_INVALIDO; empty string or null clears a field"
metrics:
  tasks: 2
  completed: 2026-12-08
actuals:
  tokens: 11300
  tasks: 2
  commits: 2
plan_head_before: 8d9ca2c47a2243384dd659766ddaec9bed757560
plan_head_after: 7b36fbd76498c738210bb7f04d782b5498b963b7
---

# Phase 61 Plan 18: Lifecycle and module wiring Summary

Status machine for the cotacao (open, close, reopen, cancel, header edit) as single-statement compare-and-set updates, the item and supplier routes of plan 61-06 now live in `CotacoesModule`, and a permanent test that fails the build if any file of the module ever gains an Athos write path.

## What was built

- **Task 1** (`3feb9f59`): `abrir`, `fechar`, `reabrir`, `cancelar`, `atualizarCabecalho` on `CotacoesService`; routes `POST :id/abrir|fechar|reabrir|cancelar` (HTTP 200) and `PATCH :id` on the admin-only controller; `AtualizarCotacaoDto` (titulo up to 120, observacao up to 2000). Each transition is one `updateMany` with the expected status in the where. `cancelar` runs the status change and the link revocation in one `$transaction`. Every response is the refreshed `obter(id)`; suppliers still carry only `linkAtivo` and `linkExpiraEm`. Log lines carry ids and counts only. `cotacao-ciclo.http.test.ts`: 23 cases over real guards, the main.ts ValidationPipe and the in-memory Prisma, with read-only Athos stubs (full assembly flow, every refusal, 401 on all nine lifecycle/assembly routes without the admin key, three `Promise.all` races).
- **Task 2** (`7b36fbd7`): `CotacoesModule` now imports `AthosModule`, registers `CotacaoItensController`, `CotacaoFornecedoresController` and the services `CotacaoItensService`, `CotacaoFornecedoresService`, `FornecedorRegistroService`, and exports them beside `CotacoesService` and the 61-05 import/review services. It still imports none of the four reserved feature modules. `cotacoes-athos.guard.test.ts`: 6 tests (clean scan of the module, scanner self-test with 14 offending and 7 clean samples, pg import in five forms, whitelist contents, module metadata, file-walk coverage).

## Verification

- `npm --prefix apps/backend run test -- cotacao-ciclo.http --no-coverage`: 23 passed (plan asked for at least 18).
- `npm --prefix apps/backend run test -- cotacoes-athos.guard --no-coverage`: 6 passed (plan asked for at least 5).
- `npm --prefix apps/backend run test -- cotacao --no-coverage`: 18 suites, 545 tests passed (every cotacao suite in the checkout, including 61-05, 61-06, 61-10 and 61-17).
- `npx tsc --noEmit -p apps/backend/tsconfig.json`: exit 0.
- Acceptance greps: `updateMany` in the service = 8 (>= 1); `AtualizarCotacaoDto` in the DTO = 1 (>= 1); `AthosModule` in the module = 3 (>= 2); `CotacaoFornecedoresController` in the module = 2 (>= 2); reserved module names in the module = 0.
- Mutation checks (both reverted): removing the `pedidos: none` precondition from `reabrir` made 2 HTTP tests fail; dropping a file importing `AthosVendaService` into the module made the guard fail with both the path and the token reported.
- `package-lock.json` unchanged; `cotacao-modulos.test.ts` not touched (the 61-10 relaxed form is intact).

## Deviations from Plan

**1. [Rule 3 - Blocking] The guard whitelist needed two entries beyond the plan's two.** The plan whitelists only `athos-orcamento.service` and `athos-compras.service`, but two existing, legitimate imports in the module point elsewhere under `integrations/athos`: `cotacoes.module.ts` must import `athos.module` (the plan itself requires it) and `cotacao-itens.controller.ts` (plan 61-06) imports the pure validation DTO `dto/buscar-produtos-orcamento.dto`. With the plan's list the clean-scan test could not pass. `PERMITIDOS_ATHOS` therefore also lists `athos.module` and `dto/buscar-produtos-orcamento.dto`; neither carries write logic, and the forbidden-token list still blocks every write service, method and flag, so a write path cannot arrive through them. `athos-orcamento-calc.util` stays out, as the plan requires. The whitelist test asserts no write service is in the list. Commit `7b36fbd7`.

**2. [Rule 2 - Missing critical] Empty PATCH body is refused (400 VALOR_INVALIDO).** The plan did not say what an empty `PATCH /cotacoes/:id` does; a silent no-op that bumps `atualizadoEm` would hide client bugs. Commit `3feb9f59`.

Otherwise the plan was executed as written. Note: `npm ci --ignore-scripts` and `prisma:generate` were run in the worktree (node_modules was missing; lockfile unchanged). The plan commit ledger file was not written (the harness rejected the compound shell form); `plan_head_before` is the parent `8d9ca2c4` recorded from `git rev-parse HEAD` before the first commit, and `commits` was measured with `git rev-list --count 8d9ca2c4..HEAD` (2).

## Known Stubs

None.

## Threat Flags

None beyond the plan's register. T-61-88 (races end in 409 with preconditions inside the compare-and-set; three `Promise.all` tests), T-61-89 (module-wide guard with a self-tested scanner) and T-61-90 (link revocation on cancel in the same transaction, token never in a response) are mitigated. No new endpoint outside the admin-only controller, no Athos write, no dependency added.

## Notes for later plans

- Plan 61-08 (public link) must also require status ABERTA, as the T-61-90 mitigation assumes; `cancelar` only sets `linkRevogadoEm` where a token already exists.
- Plans 61-10/61-19 create `PedidoCompra`; "active" means `canceladoEm` is null, the same filter `reabrir` and `cancelar` use. Cancelling a purchase order is what unblocks reopening or cancelling the cotacao.
- Any new non-test file under `apps/backend/src/modules/cotacoes` is scanned by `cotacoes-athos.guard.test.ts`; a later plan that needs another Athos read import must add it to `PERMITIDOS_ATHOS` deliberately.

## Self-Check: PASSED

All 6 files exist (`cotacao-ciclo.http.test.ts`, `cotacoes-athos.guard.test.ts`, `cotacoes.service.ts`, `cotacoes.controller.ts`, `dto/cotacoes.dto.ts`, `cotacoes.module.ts`); commits `3feb9f59` and `7b36fbd7` are ancestors of HEAD.
