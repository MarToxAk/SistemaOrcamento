---
phase: quick-270101-epu
plan: 01
subsystem: api
tags: [nestjs, ibs-cbs, simples-nacional, calculadora-rtc, axios]
status: complete
requires: []
provides:
  - "POST /api/athos/produtos/conferencia-ibscbs (optional IBS/CBS check, off by default)"
  - "CalculadoraAppAuthGuard (header x-calculadora-api-key, env CALCULADORA_RTC_APP_KEY)"
  - "deploy/CALCULADORA_RTC_RUNBOOK.md"
affects: [athos-produtos-api, mcp, product-registration-app, deploy]
actuals:
  tokens: 17300
  tasks: 3
  commits: 5
plan_head_before: 079d45ebfac95d9302784a8c95731fc6e0fd0e5f
plan_head_after: 05710decddcc358490434f7c69cee2da3002aeaa
tech-stack:
  added: []
  patterns: ["fail-closed mapper for a third-party answer", "dedicated key on top of the global guard"]
key-files:
  created:
    - apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.util.ts
    - apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.service.ts
    - apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.controller.ts
    - apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.module.ts
    - apps/backend/src/modules/integrations/calculadora-rtc/dto/conferir-ibscbs.dto.ts
    - apps/backend/src/modules/security/calculadora-app-auth.guard.ts
    - deploy/CALCULADORA_RTC_RUNBOOK.md
  modified:
    - apps/backend/src/modules/app.module.ts
    - apps/backend/src/modules/security/security.module.ts
    - apps/backend/src/modules/security/security.constants.ts
    - .env.example
    - deploy/stack.env.example
    - deploy/docker-compose.vps.yml
    - deploy/docker-compose.box.vps.yml
key-decisions:
  - "Dedicated key plus shared key; the check is optional, POST/PATCH athos/produtos do not enforce it"
  - "200 only for one CALCULADO item without errors; 422 answered without approving; 503 no usable answer"
requirements-completed: [L1, L2, L3, L4, L5, L6, L7, L8]
duration: ~10min
completed: 2027-01-01
---

# Quick 270101-epu: IBS/CBS check with the Simples Nacional calculator

One optional endpoint in the products API checks a product's `cclasstribibscbs` (with `cAtivSN`, date and
document model) in the self-hosted Receita Federal calculator. It never chooses a classification, writes
nothing and is off while `CALCULADORA_RTC_URL` is empty, which is the declared default of both stores.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 (tracer) RED | 94353302 | HTTP test of the new endpoint |
| 1 (tracer) GREEN | c6741aed | module, DTO, mapper, service, controller, guard |
| 2 RED | 6212cede | refusal states, outbound calls, guard, Swagger, opt-in local test |
| 2 GREEN | 58b8817b | 422/503 states, error list, warnings, Swagger contract |
| 3 | 05710dec | env entries in both stacks, env test, runbook |
| review | ff9b354e | key may not repeat `ATHOS_API_TOKEN` (test failed first) |

## Verification

- Full backend suite, four shards, `ATHOS_IT_CLONE=0`: 233 suites passed and 18 skipped; 5198 tests passed, 118 skipped, 0 failed.
- After the review commit only the calculator and security suites were re-run: 105 passed, 2 skipped, 0 failed; both `tsc` clean.
- `tsc -p tsconfig.json --noEmit` and `tsc -p tsconfig.build.json --noEmit`: both clean.
- Opt-in local test against the test calculator at 127.0.0.1 (app 1.0.2, database V0074), invented data: 2 passed
  (class 000001 passes, 999999 is refused). It is skipped in the full suite.
- Tracer gate: automated verify re-run green after the Task 1 commit.
- RED evidence for Tasks 1 and 2 classified `RED_EVIDENCE_OK`.
- No file under `integrations/athos/` changed; no deletions; no push, merge or deploy.

## Deviations from Plan

1. Tasks 1 and 2 have separate RED and GREEN commits (5 commits). Jest output is not a format the RED
   classifier reads, so a temporary TAP reporter in the session scratchpad produced the evidence. The Task 1
   RED commit has the test only; on its own it does not compile.
2. A calculator 422 without a readable `errors` list answers 503 `nao_conferido`, not 422 `reprovado`.
3. A pass requires `versaoApp`, `versaoDb` and `dataVersaoDb`. `/versao` and the calculation run in parallel,
   so a failing `/versao` still calls the calculation and answers 503.
4. The HTTP test also covers a 422 answer and the Swagger contract (beyond the Task 2 file list).
5. To write the runbook, both public repositories were fetched at the pinned commits into the scratchpad and
   read. Nothing from them was built or run. The runbook adds `-XX:-UseBASE64Intrinsics`, published upstream
   in 1.0.1.

## Not verified

- The runbook commands (Maven image tag, Flyway migration, JAR build, Dockerfile, non-root run, Docker
  networks) were never executed.
- The pinned 1.0.3 / V0078 was not tested; only the 1.0.2 / V0074 test instance, which reports
  `dbAtualizada: false`.
- Compose files were checked by a text test, not by `docker compose config`.
- The whole application was not booted; the module is tested on its own with the real guards and
  ValidationPipe.

## Known limits

- Only `cclasstribibscbs` is confirmed. CST, CSOSN, CFOP, ICMS, PIS, COFINS, IPI, CEST and rates are not.
- NCM is not proven (`ncmConferido` is always false).
- Goods only (NF-e/NFC-e, annexes I and II).
- The dedicated key is rejected when empty or equal to `INTERNAL_API_KEY`, `ADMIN_API_KEY` or
  `ATHOS_API_TOKEN`.

## Open items for the user

- D3 effective rates per period, D4 activity per product, D5 whether `ibsaliquota`/`cbsaliquota` are these
  rates (accountant).
- D6 calculator network and update to a current database (deploy, needs approval).

## Known Stubs

None.

## Self-Check: PASSED

All five commits and the key created files were found.
