---
phase: 61-cotacao-de-precos-com-fornecedores-e-concorrentes
plan: 07
subsystem: backend/cotacoes
status: complete
tags: [xlsx, exceljs, zip-inspection, competitor-prices, csv, review]
requires: ["61-05"]
provides:
  - "exceljs 4.4.0 (exact pin) in apps/backend"
  - "cotacao-planilha.util: inspecionarZip, montarPlanilhaModelo, lerPlanilhaRespostas, xlsx limits, comTimeout"
  - "cotacao-concorrente.util: montarModeloConcorrentes, interpretarCsvConcorrentes, validarLinhasConcorrentes, normalizarFonte, urlHttpOuNula, interpretarDataConsulta"
  - "CotacaoImportacaoService: gerarModeloXlsx, gerarModeloConcorrentes, listarConcorrentes, atualizarConcorrente, aceitarConcorrentes; importar handles fornecedor:xlsx and concorrente:csv"
  - "Admin routes: GET :id/modelo-xlsx, GET :id/modelo-concorrentes, GET :id/concorrentes, POST :id/concorrentes/aceitar, PATCH :id/concorrentes/:concorrenteId"
affects: [61-13, 61-14]
tech-stack:
  added: ["exceljs@4.4.0"]
  patterns: ["inspect the zip central directory before the parser sees the bytes", "cached formula result only, never evaluate", "one validator and one writer for every supplier ingestion channel"]
key-files:
  created:
    - apps/backend/src/modules/cotacoes/cotacao-planilha.util.ts
    - apps/backend/src/modules/cotacoes/cotacao-planilha.util.test.ts
    - apps/backend/src/modules/cotacoes/cotacao-concorrente.util.ts
    - apps/backend/src/modules/cotacoes/cotacao-concorrente.util.test.ts
    - apps/backend/src/modules/cotacoes/cotacao-planilha.http.test.ts
  modified:
    - apps/backend/package.json
    - package-lock.json
    - apps/backend/src/modules/cotacoes/cotacao-csv.util.ts
    - apps/backend/src/modules/cotacoes/cotacao-importacao.service.ts
    - apps/backend/src/modules/cotacoes/cotacao-importacao.controller.ts
    - apps/backend/src/modules/cotacoes/dto/cotacao-importacao.dto.ts
    - apps/backend/src/modules/cotacoes/cotacao-importacao.service.test.ts
    - apps/backend/src/modules/cotacoes/cotacao-importacao.http.test.ts
decisions:
  - "Task 1 checkpoint (T-61-30) was approved by the user ('sim', 2026-12-08): exceljs@4.4.0, MIT, published 2023-10-19, verified with npm view by the orchestrator; installed with --save-exact and --ignore-scripts, lockfile committed with package.json"
  - "Rows rejected by the xlsx reader (bad cell type, more than 4 decimals, formula without cached result) come back as errosLinha, are merged with validator errors and never reach the writer; they do not take part in duplicate detection"
  - "Competitor edits through PATCH reject a non-http(s) url with 400 (import stores null plus a warning)"
  - "ConfigService is injected as @Optional() so the 61-05 service tests that construct the service with only Prisma keep working; EMPRESA_NOME falls back to an empty creator"
metrics:
  tasks: 3
  completed: 2026-12-08
actuals:
  tokens: 52000
  tasks: 3
  commits: 4
plan_head_before: 8d9ca2c47a2243384dd659766ddaec9bed757560
plan_head_after: 5bb9b4878cafaab5d823580903f535ec2dace12d
---

# Phase 61 Plan 07: xlsx for suppliers and competitor price references Summary

Suppliers can be sent a one-supplier .xlsx and its filled copy is imported through the same validator and writer as the CSV (origem XLSX), and competitor or site prices flow through a CSV model, a PENDENTE review and stay fully separate from supplier responses.

## What was built

- **Task 1 (checkpoint, resolved):** exceljs@4.4.0 legitimacy approved by the user on 2026-12-08 (answer "sim"; the registry facts were verified by the orchestrator). Not re-asked.
- **Task 2** (`e496ddcd`, `50894868`): `npm install --save-exact exceljs@4.4.0 --workspace @orcamento/backend --ignore-scripts`; only `apps/backend/package.json` (`"exceljs": "4.4.0"`) and `package-lock.json` changed. `cotacao-planilha.util` has `inspecionarZip` (end-of-central-directory and central directory read with Buffer, no dependency: at most 40 entries, 3 MiB per entry and 5 MiB total declared, encrypted entries, `..`, leading `/` and `\` names), `montarPlanilhaModelo` (sheets "Cotacao" and "Instrucoes", frozen header, price format `#,##0.00##`, every user or Athos text through `escaparCelula`) and `lerPlanilhaRespostas` (60000 bytes, zip inspection, `Promise.race` timeout of 5000 ms, 200 rows, 12 columns, 500 chars per cell, formula read as cached result only, rich text and hyperlink text, `#` and blank rows skipped, CSV header aliases).
- **Task 3** (`f9cd6226`, `5bb9b487`): `cotacao-concorrente.util` (CSV model with AI instructions, reader with the supplier limits and quote error, validator: cotacao column, item, normalized fonte, shared price grammar, http/https-only URL, dates AAAA-MM-DD and DD/MM/AAAA, duplicated item and fonte flags both lines). Service and controller: `importar` dispatch for `fornecedor:xlsx` (refactored the CSV path into a shared `gravarImportacaoFornecedor`) and `concorrente:csv` (one transaction, new row PENDENTE, identical row keeps its situacao, changed row returns to PENDENTE, `CotacaoImportacao` audit row), the five new routes, `ModeloXlsxQueryDto` (fornecedor required), `AtualizarConcorrenteDto`, `AceitarConcorrentesDto`. The error message constants of the CSV util gained `export`.

## Verification

- `cotacao-planilha.util`: 31 tests (floor 22). `cotacao-concorrente`: 20 (floor 14). `cotacao-planilha.http`: 16 (floor 10).
- `npm --prefix apps/backend run test -- cotacao --no-coverage`: 20 suites, 589 tests passed (includes all 61-05 suites).
- `npx tsc --noEmit -p apps/backend/tsconfig.json`: exit 0.
- Acceptance greps: `"exceljs": "4.4.0"` present once with no caret; `"node_modules/exceljs"` once in the lockfile; `modelo-xlsx` in the controller: 1; `lerPlanilhaRespostas` in the service: 2.
- The install commit changes exactly `apps/backend/package.json` and `package-lock.json`.

## Deviations from Plan

**1. [Rule 1 - Bug caused by this plan] 61-05 tests asserted xlsx unsupported.** `cotacao-importacao.service.test.ts` and `cotacao-importacao.http.test.ts` expected `fornecedor + xlsx` to be 422 FORMATO_NAO_SUPORTADO. Now that the format exists, the two tests assert `concorrente + xlsx` is still FORMATO_NAO_SUPORTADO and (service test) that a garbage `fornecedor + xlsx` is ARQUIVO_INVALIDO. These two files are outside the plan's files_modified list but the change is a direct consequence of the plan.

**2. [Rule 2 - Missing critical functionality] Zip inspection also rejects names containing a backslash,** besides `..` and a leading `/`, since a backslash is a path separator on Windows extractors.

**3. [Rule 3 - Blocking] Reader returns `errosLinha`.** The plan's `{ ok, linhas, avisos }` shape cannot express line-specific cell errors (formula without a cached result, date or boolean in the price column, more than 4 decimals), so the success result also carries `errosLinha`; the service merges them with the validator errors.

**4. External link limitation.** exceljs cannot write an external-link part, so the planned test with an external-link workbook is replaced by a test that reads a formula pointing at an external workbook and proves only the cached result is used (limitation documented in the test).

Notes: node_modules was missing; `npm ci --ignore-scripts` and `prisma:generate` were run in the worktree. The competitor ledger of protocol 0c was created before the first commit; `commits: 4` is measured with `git rev-list --count` from `plan_head_before` (the docs commit of this SUMMARY is not counted).

## Known Stubs

None.

## Threat Flags

None beyond the plan's threat model. T-61-27 (byte cap first, zip central directory inspected before exceljs, row, column and cell caps, 5000 ms timeout; hand-built 10 MiB declaration is rejected without parsing), T-61-28 (`escaparCelula` on every exported text cell, formulas never evaluated), T-61-29 (server keeps only http/https URLs; import stores null plus a warning, PATCH returns 400, list returns null for anything else), T-61-30 and T-61-SC (user-approved exact pin, lockfile committed, no other dependency changed) and T-61-31 (numeric price cells above 4 decimals are line errors) are mitigated and covered by tests. No Athos access, no migration, no external calls.

## Self-Check: PASSED

All created files exist and commits `e496ddcd`, `50894868`, `f9cd6226` and `5bb9b487` are ancestors of HEAD.
