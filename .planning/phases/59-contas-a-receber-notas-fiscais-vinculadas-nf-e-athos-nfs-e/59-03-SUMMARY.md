---
phase: 59-contas-a-receber-notas-fiscais-vinculadas-nf-e-athos-nfs-e
plan: 03
subsystem: cobranca / notas fiscais
tags: [nfe, nfse, athos, sem-nota, titulos, read-only]
requires: [59-02]
provides:
  - classificarSituacaoNotaTitulo (pure Sem nota rule)
  - AthosService.buscarSituacaoNotasTitulos / buscarNfesDosTitulos / buscarTitulosAbertosSemNfeAtiva
  - fixed AthosService.buscarNotasFiscaisCliente (reads totalvalornota)
  - CobrancaNotasTitulosService.notasPorTitulos / resumoSemNota
  - POST /cobranca/notas/por-titulos and GET /cobranca/notas/sem-nota/resumo
affects: [59-04, 59-05]
tech-stack:
  added: []
  patterns: [one pure rule shared by title rows, boleto rows and the count, correlated COUNT subqueries, SELECT only parameterized SQL, indisponivel degradation]
key-files:
  created:
    - apps/backend/src/modules/cobranca/cobranca-notas-situacao.util.ts
    - apps/backend/src/modules/cobranca/cobranca-notas-situacao.util.test.ts
    - apps/backend/src/modules/cobranca/cobranca-notas-titulos.service.ts
    - apps/backend/src/modules/cobranca/cobranca-notas-titulos.controller.ts
    - apps/backend/src/modules/cobranca/dto/notas-por-titulos.dto.ts
    - apps/backend/src/modules/cobranca/cobranca-notas-titulos.test.ts
    - apps/backend/src/modules/cobranca/cobranca-notas-titulos.clone.it.test.ts
    - apps/backend/src/modules/integrations/athos/athos.service.nfe-titulos.test.ts
  modified:
    - apps/backend/src/modules/integrations/athos/athos.service.ts
    - apps/backend/src/modules/integrations/athos/athos-notas-fiscais.test.ts
    - apps/backend/src/modules/cobranca/cobranca.module.ts
decisions:
  - "Rule order: isento (valor < 0 or CAN) wins, then com_nota (lotenfse, active keyed NF-e, or local NFS-e with numeroNfse), then nfe_cancelada, else sem_nota; semNota is true only for nfe_cancelada and sem_nota. Null valor counts as 0."
  - "Per-title reader deduplicates (titulo, idnota) in JavaScript instead of SQL DISTINCT, which would conflict with ORDER BY on the raw date column."
  - "Candidate query keeps COALESCE(valor, 0) >= 0 so the candidate set equals the pure rule (null valor counts as 0) and requires idcliente IS NOT NULL (needed to group by client)."
  - "Athos failure never yields Sem nota: por-titulos returns situacao indisponivel with avisoNfe (local NFS-e still returned); resumo returns zeros with avisoNfe. The local database is read first and its failure is a real server error (not caught)."
status: complete
commits: 3
plan_head_before: 4c2526d8959334619409b64fdcd7d853d58e4f21
plan_head_after: 80f9b945
actuals:
  tokens: 30000
  tasks: 3
  commits: 3
---

# Phase 59 Plan 03: Sem nota rule, notes per title and the dead client list Summary

One tested rule now answers "does this title have a note" in agreement with the boleto gate, two read-only endpoints serve the notes of up to 200 titles and the per-client count of open titles without note, and the client note list stops querying a column that does not exist in Athos.

## Tasks

| Task | Name | Commit |
|------|------|--------|
| 1 | Sem nota rule util, Athos batch readers, fix of buscarNotasFiscaisCliente | 3b738d4e |
| 2 | Endpoints por-titulos and sem-nota/resumo (service, controller, DTO, module) | 672d89eb |
| 3 | Clone integration test (gate parity, count, client list) | 80f9b945 |

## Clone proof (athos-teste, PostgreSQL 14.24, read only, ATHOS_IT_CLONE=1)

7/7 passed, not skipped:

- **G1** parity with the real `verificarNFTitulos` on the 200 newest titles: **197 compared** (3 isento), `semNota` equals `tipoNf === null` for every one.
- **G2** title **1429** (venda note idnota **686**, 1 active): `com_nota`, nfe set equals the direct SELECT over venda_nota/nota.
- **G3** title **1231** with only cancelled keyed notes (2 notes): `nfe_cancelada`, `semNota` true, all items cancelada.
- **G4** open titles (AVC+VEN with client) **53**; resumo `total` **40** in **27 clients**, equal to the independent count through `verificarNFTitulos`; sum of porCliente equals total; order desc/asc verified; `truncado` false.
- **G5** every resumo candidate is `semNota` true in por-titulos.
- **G6** client **2070** (56 active keyed notes): `buscarNotasFiscaisCliente` returns a non-empty list (at most 50) with finite valor and non-empty numero (before the fix it returned []).
- **G7** 674 keyed notes; `listarNfesEmitidas({ limite: 5000 })` returns exactly 674; the notes of the G2 title are all in the client list. Modelo values seen: **[55]** only.

## Verification run (observed)

- `npm --prefix apps/backend run test -- cobranca-notas-situacao athos.service.nfe-titulos athos-notas-fiscais --no-coverage`: 3 suites, 40 tests passed.
- `npm --prefix apps/backend run test -- cobranca-notas-titulos --no-coverage`: 25 tests passed (P1-P6, R1-R4, V1, C1, M1).
- `npm --prefix apps/backend run test -- cobranca --no-coverage`: 33 suites passed, 463 tests passed (1 suite skipped: the clone IT without the gate), including the dashboard 4-query test.
- `npm --prefix apps/backend run test -- cobranca athos --no-coverage`: only the 2 known pre-existing failures in `athos.service.test.ts` (`anexarContaPagar` host), otherwise green.
- `npx tsc --noEmit -p apps/backend/tsconfig.json`: no errors.
- Acceptance greps: `n.valornota` in athos.service = 0; modelo predicate matches = 0; three new reader names = 3; `CobrancaNotasTitulos` in module = 4; `@Public` in the new controller = 0; `xmlNacional: true` in the new service = 0; `classificarSituacaoNotaTitulo` in the service = 2; `git diff d74bd8f8` over `cobranca.service.ts` is empty.

## Caveats (must be read)

1. **PostgreSQL 9.0.5 behavior is NOT verified.** The clone is PostgreSQL 14.24. Compatibility with the production 9.0.5 is a static check only (test S4: no write verb, no `FILTER (`, LATERAL, jsonb, DISTINCT ON or `pg_sequence_last_value` in the three new queries). Constructs used: correlated `COUNT(*)` subqueries, `NOT EXISTS`, `= ANY($1)`, `COALESCE`, `TRIM`, `to_char`, `ORDER BY ... NULLS LAST`, `LIMIT $1`. Production Athos was never contacted.
2. **NFC-e (modelo 65) is not on the clone** (all keyed rows are 55); no reader has a predicate on modelo (D-18), but a 65 note is not exercised with real data.
3. The resumo is capped at 5000 candidates (`truncado` true beyond that); por-titulos at 200 ids per request.

## Deviations from Plan

None to the plan's behavior. Small points:

- **[Rule 3 - env] node_modules symlinks** (root, `apps/backend`, `apps/frontend`) to the main checkout were created in the worktree to run tests; untracked, never staged.
- Added test P2b (second XML-availability query skipped when there is no local NFS-e) and parameterized limit cases in S3 beyond the plan list.
- Commit trailer uses the attribution given by the harness for this session (`Co-Authored-By: Claude Sonnet 5.5`), not the `Claude Opus 5.5` text of the dispatch message.

## Deferred / out of scope

- `apps/backend/src/modules/integrations/athos/athos.service.test.ts`: 2 pre-existing failures in `anexarContaPagar`; not touched.

## Known Stubs

None.

## Threat Flags

None beyond the plan's threat model: ids are sanitized to unique int4 integers and passed as one array parameter, the limit is clamped and parameterized, DTO uses `forbidNonWhitelisted`, routes are not public, no XML text is selected or returned.

## Self-Check: PASSED

- Created files exist (util, util test, service, controller, DTO, unit test, clone IT, nfe-titulos test); commits 3b738d4e, 672d89eb and 80f9b945 are ancestors of HEAD.
