---
phase: 61-cotacao-de-precos-com-fornecedores-e-concorrentes
plan: 17
subsystem: backend/cotacoes
status: complete
tags: [nestjs, tracer, admin-only, sequence-numbering, module-wiring]
requires: ["61-01"]
provides:
  - "POST/GET /cotacoes and GET /cotacoes/:id, admin-only (class-level @AdminOnly)"
  - "CotacoesService (criar, listar, obter) with C-NNNN numbering from Cotacao_numeroCotacao_seq"
  - "Four reserved empty modules registered in AppModule (link 61-08, pedido 61-10/61-19, precos 61-12, envio 61-13)"
affects: [61-08, 61-10, 61-12, 61-13, 61-19]
tech-stack:
  added: []
  patterns: ["class-level @AdminOnly so later routes inherit it", "supplier serializer exposes linkAtivo/linkExpiraEm only", "reserved modules to avoid same-wave edits of one module file"]
key-files:
  created:
    - apps/backend/src/modules/cotacoes/dto/cotacoes.dto.ts
    - apps/backend/src/modules/cotacoes/cotacoes.service.ts
    - apps/backend/src/modules/cotacoes/cotacoes.controller.ts
    - apps/backend/src/modules/cotacoes/cotacoes.module.ts
    - apps/backend/src/modules/cotacoes/cotacao.tracer.test.ts
    - apps/backend/src/modules/cotacoes/cotacao-link.module.ts
    - apps/backend/src/modules/cotacoes/cotacao-pedido.module.ts
    - apps/backend/src/modules/cotacoes/cotacao-precos.module.ts
    - apps/backend/src/modules/cotacoes/cotacao-envio.module.ts
    - apps/backend/src/modules/cotacoes/cotacao-modulos.test.ts
  modified:
    - apps/backend/src/modules/app.module.ts
decisions:
  - "Sequence value is read with SELECT nextval(...)::integer AS nextval inside the create transaction, matching the fixture's [{ nextval }] shape"
  - "List ordering is atualizadoEm desc then numeroCotacao desc, so rows created in the same millisecond keep a deterministic newest-first order"
  - "q with only digits matches the number OR the title; q in C-NNNN form matches the number only"
  - "Reserved modules use @Module({ imports: [], controllers: [], providers: [] }) (explicit empty arrays) so the decorator is observable through Reflect metadata"
metrics:
  tasks: 2
  completed: 2026-12-08
actuals:
  tokens: 6500
  tasks: 2
  commits: 2
plan_head_before: e303c666
plan_head_after: 6e2d077a
---

# Phase 61 Plan 17: Tracer and reserved modules Summary

Admin-only /cotacoes tracer (create, list, read) through the real guard chain, controller, service, Prisma fake and the emulated Postgres sequence, plus four empty reserved feature modules registered in AppModule.

## What was built

- **Task 1** (`53579406`): `CriarCotacaoDto` / `ListarCotacoesQueryDto`, `CotacoesService` (`criar` numbers via `nextval('"Cotacao_numeroCotacao_seq"')` inside `$transaction`; `listar` with status and `q` filters and pagination; `obter` with `itens` and `fornecedores`, 404 `COTACAO_NAO_ENCONTRADA`), `CotacoesController` with `@AdminOnly()` at class level, `CotacoesModule` (exports `CotacoesService`) registered in `AppModule`. The supplier serializer never carries `linkToken`, only `linkAtivo` and `linkExpiraEm`. Quantities leave as strings with scale 3. Tracer HTTP test: 6 cases (401 with only the internal key, C-0001/C-0002, list/filter/order, detail without token leak, 400/404, 121-char title 400).
- **Task 2** (`6e2d077a`): `CotacaoLinkModule`, `CotacaoPedidoModule`, `CotacaoPrecosModule`, `CotacaoEnvioModule` (empty, comment names the owning plan), registered in `AppModule`; `CotacoesModule` imports none. `cotacao-modulos.test.ts`: 6 cases (4 modules empty, AppModule contains five modules, CotacoesModule contains none of the four).

## Verification

- `npm --prefix apps/backend run test -- cotacao.tracer --no-coverage`: 6 passed.
- `npm --prefix apps/backend run test -- cotacao-modulos --no-coverage`: 6 passed.
- `npm --prefix apps/backend run test -- cotacao --no-coverage`: 4 suites, 41 tests passed (numbering, fixture, tracer, modules).
- `npx tsc --noEmit -p apps/backend/tsconfig.json`: exit 0.
- Acceptance greps: `CotacoesModule` in app.module.ts = 3 (>= 2); `AdminOnly` in the controller = 3 (>= 2); reserved module names in app.module.ts = 8 (>= 8); in cotacoes.module.ts = 0.
- `package-lock.json` unchanged.

## Deviations from Plan

**1. [Rule 3 - Blocking] cotacao-modulos.test.ts mocks env validation.** Importing `AppModule` runs `ConfigModule.forRoot({ validate: validateEnv })` at decorator time, which crashed the Jest worker for lack of production env vars. The test now does `jest.mock("../common/env-validation", ...)` with a pass-through `validateEnv`; no production file was touched. Commit `6e2d077a`.

**2. [Rule 1 - Bug] Reserved modules declared with explicit empty arrays.** `@Module({})` leaves no metadata keys, so the "is a Nest module" check was vacuous; `@Module({ imports: [], controllers: [], providers: [] })` makes the decorator observable. Also reworded a comment in `cotacoes.module.ts` so it no longer names the reserved modules (the plan's grep acceptance requires 0 matches). Commit `6e2d077a`.

Notes: `npm ci --ignore-scripts` and `prisma:generate` were run in the worktree (node_modules was missing; lockfile unchanged). When the whole `cotacao` pattern runs in parallel Jest prints "A worker process has failed to exit gracefully" (exit code 0, all tests pass); `--detectOpenHandles` on `cotacao-modulos` alone reports nothing, so it is attributed to the heavy `AppModule` import graph and is cosmetic. The plan commit ledger file (protocol 0c) was not created; `plan_head_before` is the known parent `e303c666` and `commits` was measured with `git rev-list --count e303c666..HEAD` (2).

## Known Stubs

None. The reserved modules are intentionally empty by plan; they are filled by plans 61-08, 61-10 (and 61-19), 61-12 and 61-13.

## Threat Flags

None beyond the plan's threat model. T-61-02 (admin-only, test 1), T-61-03 (no token in list/detail, test 4), T-61-04 (sequence in transaction + unique number) and T-61-87 (no import cycle, module test) are mitigated. No Athos access, no new dependency.

## Self-Check: PASSED

All 11 files exist; commits `53579406` and `6e2d077a` are ancestors of HEAD.
