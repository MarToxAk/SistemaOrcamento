---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
plan: 07
subsystem: backend-propostas
tags: [chatwoot, propostas, rate-limit, nestjs]
requires: ["58-03"]
provides:
  - "POST /api/propostas/:id/enviar-chatwoot"
  - "PropostaDetalhe.chatwootConversationId and enviadaChatwootEm"
affects: [apps/backend/src/modules/propostas]
tech-stack:
  added: []
  patterns: ["own controller and service to keep PropostasController constructor intact", "in-memory sliding-window limiter"]
key-files:
  created:
    - apps/backend/src/modules/propostas/propostas-chatwoot.service.ts
    - apps/backend/src/modules/propostas/propostas-chatwoot.controller.ts
    - apps/backend/src/modules/propostas/propostas-envio-limite.util.ts
    - apps/backend/src/modules/propostas/propostas-envio-limite.util.test.ts
    - apps/backend/src/modules/propostas/propostas.enviar-chatwoot.test.ts
    - apps/backend/src/modules/propostas/propostas.enviar-chatwoot.http.test.ts
  modified:
    - apps/backend/src/modules/propostas/dto/propostas.dto.ts
    - apps/backend/src/modules/propostas/propostas.errors.ts
    - apps/backend/src/modules/propostas/propostas.module.ts
    - apps/backend/src/modules/propostas/propostas.service.ts
key-decisions:
  - "Status guard is a deny-list (RASCUNHO, CANCELADA) so LANCANDO/ENVIADA/FECHADA pass (D-24)"
  - "Limiter runs before the proposal lookup, so refused attempts by other guards also count"
  - "ChatwootModule imported plainly (no forwardRef): it has no imports, no cycle"
requirements-completed: [D-17, D-24, D-25, D-26]
status: complete
commits: 3
plan_head_before: 61b575a061fb5dfb5c4bb2202c070a631954668d
plan_head_after: 4098c64e3dbb91ae2948c0b552c0c9f911a8a096
actuals:
  tokens: 14000
  tasks: 3
  commits: 3
---

# Phase 58 Plan 07: Send proposal PDF to Chatwoot Summary

New open route POST /propostas/:id/enviar-chatwoot sends the already stored official PDF into an existing Chatwoot conversation, guarded by status/PDF checks, conversation verification, a sliding-window limiter and the route Throttle, and stores the audit trail.

## Tasks

| Task | Name | Commit |
| ---- | ---- | ------ |
| 1 | Tracer: DTO, error codes, service, controller, module wiring, HTTP test | ae671d3 |
| 2 | Guards, conversation check, failure mapping, limiter, persistence (TDD) | ee573c6 |
| 3 | Expose chatwootConversationId and enviadaChatwootEm in the detail | 4098c64 |

## What was built

- `EnviarPropostaChatwootDto` (`@IsInt @Min(1) @Max(INT4_MAX)`), five new `PropostaCodigo` values.
- `PropostasChatwootService.enviar`: limiter first (3 per proposal, 20 global, 60 s) -> 429 ENVIO_LIMITE; lookup (404); no pdfObjectName -> 409 PDF_INDISPONIVEL "Gere o PDF antes de enviar."; RASCUNHO/CANCELADA -> 409 ENVIO_NAO_PERMITIDO; `existeOficial` false -> 409 (no regeneration); `getConversation` null -> 503, HTTP 404 -> 404 CONVERSA_NAO_ENCONTRADA, other -> 502; `sendAttachment` `{enabled:false}` -> 503, rejection -> 502; success persists `chatwootConversationId` and `enviadaChatwootEm` (update failure only logs a warning and still answers success). Logs carry ids only.
- `PropostasChatwootController` (no AdminOnly, `@Throttle(THROTTLE_SENSITIVE)`), registered in `PropostasModule` together with `ChatwootModule`.
- `montarDetalhe` returns the two audit fields (null before the first send).

## TDD record

RED: before the implementation, `propostas-envio-limite.util.test.ts` and `propostas.enviar-chatwoot.test.ts` failed to compile (missing limiter module, missing `enviadaChatwootEm` in the result): 0 tests run, 2 suites failed. GREEN: 3 suites, 36 tests passing after implementation.

## Verification

- `npm --prefix apps/backend run test -- propostas.enviar-chatwoot propostas-envio-limite`: 3 suites, 36 passed (later 38 with two detail tests).
- `npm --prefix apps/backend run test -- src/modules/propostas`: 19 suites passed (4 skipped, pre-existing), 730 passed.
- `npm --prefix apps/backend run build`: clean.
- axios is mocked (`jest.mock("axios")`) in the service tests and every test asserts no axios call; ChatwootService is mocked; conversation id 999999001; no real Chatwoot reached, CHATWOOT_* env never set.
- `propostas.controller.ts` untouched.

## Deviations from Plan

None - plan executed as written. The HTTP test additionally provides a `ConfigService` stub (required by the real InternalAuthGuard, same as propostas.http.test.ts), and two extra `montarDetalhe` tests were added for task 3.

## Known Stubs

None.

## Threat Flags

None beyond the plan's threat model. Residual risk recorded in T-58-15: anyone holding the internal key can choose an existing conversation id (accepted per D-25; to be reviewed in UAT). The limiter is per process (in-memory), so it resets on restart and is not shared across replicas.

## Self-Check: PASSED

Created files exist and commits ae671d3, ee573c6, 4098c64 are in HEAD history.
