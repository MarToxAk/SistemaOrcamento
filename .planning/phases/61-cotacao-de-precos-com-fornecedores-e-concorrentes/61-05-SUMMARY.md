---
phase: 61-cotacao-de-precos-com-fornecedores-e-concorrentes
plan: 05
subsystem: backend/cotacoes
status: complete
tags: [csv, price-grammar, review-table, admin-controller, nestjs]
requires: ["61-01", "61-17"]
provides:
  - "interpretarPreco / interpretarPrazo / ehPrecoVazio / formatarPrecoParaCsv (single price grammar)"
  - "CSV engine: tokenizarCsv, serializarCsv, escaparCelula, comBom, montarModeloRespostas, interpretarCsvRespostas, INSTRUCOES_IA_RESPOSTAS, ALIAS_CABECALHO_RESPOSTAS, localizarColunasRespostas"
  - "validarLinhas, decidirUpsert, montarContextoValidacao and the LinhaBruta / LinhaValida / ErroLinha / ContextoValidacao types"
  - "gravarRespostas(tx, { linhas, origem, importacaoId }) shared by CSV, xlsx, link and manual entry"
  - "CotacaoImportacaoService (gerarModeloCsv, importar with a tipo:formato dispatch table) and CotacaoRevisaoService (listar, atualizar, aceitar, lancarManual), both exported from CotacoesModule"
  - "Admin routes: GET :id/modelo-csv, POST :id/importar, GET/POST :id/respostas, POST :id/respostas/aceitar, PATCH :id/respostas/:respostaId"
affects: [61-07, 61-08, 61-13]
tech-stack:
  added: []
  patterns: ["validate then write: one validator and one writer for every ingestion channel", "dispatch record keyed tipo:formato", "stable ids (C-NNNN, F01, I01) as the only join key"]
key-files:
  created:
    - apps/backend/src/modules/cotacoes/cotacao-preco.util.ts
    - apps/backend/src/modules/cotacoes/cotacao-preco.util.test.ts
    - apps/backend/src/modules/cotacoes/cotacao-csv.util.ts
    - apps/backend/src/modules/cotacoes/cotacao-csv.util.test.ts
    - apps/backend/src/modules/cotacoes/cotacao-respostas.util.ts
    - apps/backend/src/modules/cotacoes/cotacao-respostas.util.test.ts
    - apps/backend/src/modules/cotacoes/cotacao-respostas.writer.ts
    - apps/backend/src/modules/cotacoes/cotacao-importacao.service.ts
    - apps/backend/src/modules/cotacoes/cotacao-importacao.service.test.ts
    - apps/backend/src/modules/cotacoes/cotacao-revisao.service.ts
    - apps/backend/src/modules/cotacoes/cotacao-importacao.controller.ts
    - apps/backend/src/modules/cotacoes/cotacao-importacao.http.test.ts
    - apps/backend/src/modules/cotacoes/dto/cotacao-importacao.dto.ts
  modified:
    - apps/backend/src/modules/cotacoes/cotacoes.module.ts
decisions:
  - "Stored price text is dot decimal with 2 to 4 decimals; API responses return precoUnitario with exactly 4 decimals (Prisma Decimal toFixed(4))"
  - "ContextoValidacao.numeroCotacao is the integer Cotacao.numeroCotacao; the cotacao column of a file is compared after parseNumeroCotacao"
  - "Row errors are { linha, mensagem } where mensagem has no 'linha N:' prefix; consumers format the prefix"
  - "Existing error code FORNECEDOR_NAO_ENCONTRADO (not _ENCONTRADA) is used, because cotacoes.errors.ts is frozen by plan 61-01"
  - "Comment records (# ...) are skipped by the parser and ignored by the separator detection, so instruction lines with commas never flip the dialect"
  - "The 40000-character limit counts the header plus data records (fields joined by ';' and records by LF), comments and blank lines excluded"
metrics:
  tasks: 3
  completed: 2026-12-08
actuals:
  tokens: 31750
  tasks: 3
  commits: 3
plan_head_before: ecb392e409a9519d9ca69426e2680e4c1f8cd2a5
plan_head_after: f91dc82d17ef5147bfcb73db9c83b001649f8b68
---

# Phase 61 Plan 05: CSV model, import and review Summary

Supplier replies in via a CSV model with AI instructions and stable ids, parsed with one price grammar, validated and written through one shared validator and writer into PENDENTE rows, then reviewed (edit, accept, discard, accept all, manual entry) through admin-only routes.

## What was built

- **Task 1** (`a7deb938`): `cotacao-preco.util` (accepts `12,50`, `1.234,50`, `12.50`, `R$ 12,50`, `1.234.567,89`; rejects `1.250` with a message that suggests `1250,00` or `1250.00`, mixed separators, more than 4 decimals, zero, negative, exponent, values above 99999999,9999) and `cotacao-csv.util` (RFC 4180 tokenizer and separator detection ported from the Fase 58 reader, formula-safe `escaparCelula`, `serializarCsv` with CRLF, `montarModeloRespostas` with 7 `#` instruction lines plus a supplier legend, `interpretarCsvRespostas` with header aliases, 200-row and 40000-character limits and the unbalanced-quote line number).
- **Task 2** (`34f7ce74`): `validarLinhas` (cotacao column, canonical supplier and item codes, blank price counted as `semPreco`, price, prazo, 500-char note, duplicates flag both lines, at most 200 errors plus `errosOmitidos`), `decidirUpsert`, `gravarRespostas` (PENDENTE, ACEITA for MANUAL; changed row returns to the initial situacao; identical row untouched), `CotacaoImportacaoService` (`gerarModeloCsv` per supplier or all, `importar` in one transaction with a `CotacaoImportacao` audit row holding the sha256, counts and errors).
- **Task 3** (`f91dc82d`): DTOs, `CotacaoRevisaoService`, `CotacaoImportacaoController` (class-level `@AdminOnly()`, sensitive throttle on import and manual entry), registration and export of both services in `CotacoesModule`, and an HTTP test with the real guards.

## Verification

- `cotacao-preco`: 74 tests pass. `cotacao-csv`: 41. `cotacao-respostas`: 23. `cotacao-importacao.service`: 25. `cotacao-importacao.http`: 26 (acceptance floors were 25, 20, 14, 14, 16).
- `npm --prefix apps/backend run test -- cotacao --no-coverage`: 12 suites, 305 tests passed (includes the 61-01, 61-03, 61-09 and 61-17 suites and `cotacao-modulos`).
- `npx tsc --noEmit -p apps/backend/tsconfig.json`: exit 0.
- Acceptance greps: `export function` in the csv util = 8 (>= 6); `gravarRespostas` in the import service = 2; `CotacaoImportacaoController` in the module = 2; `AdminOnly` in the controller = 2. `package-lock.json` unchanged.
- End-to-end through HTTP: download the model for F01, fill two prices as a text edit, import (2 PENDENTE, 1 sem preco), accept all (2 ACEITA).

## Deviations from Plan

**1. [Rule 3 - Blocking] Error code spelling.** The plan text says `FORNECEDOR_NAO_ENCONTRADA`; `cotacoes.errors.ts` (frozen by plan 61-01, "no later plan edits this file") declares `FORNECEDOR_NAO_ENCONTRADO`. The existing code is used and tested.

**2. [Rule 2 - Missing critical functionality] Manual entry over an identical PENDENTE or DESCARTADA row.** The writer rule "identical rows are not written" would leave a hand-typed price unaccepted when the value equals the imported one. For origem MANUAL an identical row whose situacao is not ACEITA is updated to ACEITA (counted as `atualizadas`); every other origem keeps the identical-row rule.

**3. [Rule 2 - Missing critical functionality] NUL characters.** `observacao` has NUL removed before storage (Postgres text rejects `\0`), in both `validarLinhas` and the manual path; `escaparCelula` also removes NUL as specified.

**4. [Rule 3 - Blocking] Separator detection skips comment lines.** The ported Fase 58 detector counts separators on the first non-blank line; with `#` instruction lines first (which contain commas) it would pick `,`. The detector now starts at the first non-blank line that is not a comment (`#` or `"#`).

Notes: `npm ci --ignore-scripts` and `prisma:generate` were run in the worktree (node_modules was missing; lockfile unchanged). The ledger file for protocol 0c was created before the first commit, so `commits: 3` is measured with `git rev-list --count` from `plan_head_before`. The CSV import has no resumable state: a failed transaction creates no audit row (the in-memory fake does not roll back writes, so the HTTP and service tests assert the error surfaces and no audit row exists, not row rollback).

## Notes for dependent plans

- **61-07 (xlsx, competitors):** add handlers to the `manipuladores` record in `CotacaoImportacaoService` (key `tipo:formato`); use `montarContexto(cotacao)` / `montarContextoValidacao`, `validarLinhas` and `gravarRespostas(tx, { origem: "XLSX", importacaoId })`. `ALIAS_CABECALHO_RESPOSTAS`, `localizarColunasRespostas`, `normalizarCabecalho`, `escaparCelula` and `LinhaBruta` are exported from `cotacao-csv.util`.
- **61-08 (link):** `LinhaBruta.cotacao` may be `""` (no cotacao check); `fornecedor` and `item` are the canonical codes; `ContextoValidacao.numeroCotacao` is the integer number.
- **Body size:** Nest's default JSON body limit (100 kb) applies. `texto` is capped at 100000 characters and `conteudoBase64` at 120000 by the DTO, but a base64 body above about 100 kb is rejected by the body parser (413) before validation; the xlsx limit of 60000 bytes (about 80000 base64 characters) fits.

## Known Stubs

None.

## Threat Flags

None beyond the plan's threat model. T-61-17 (formula-safe export), T-61-18 (context built from the target cotacao, response lookups filtered by cotacao id, tested with two cotacoes), T-61-19 (per-supplier export contains only that supplier, no price values), T-61-20 (limits), T-61-21 (grammar and PENDENTE gate) and T-61-22 (audit row with sha256) are mitigated and covered by tests. No dependency added, no Athos access.

## Self-Check: PASSED

All 14 files exist; commits `a7deb938`, `34f7ce74` and `f91dc82d` are ancestors of HEAD.
