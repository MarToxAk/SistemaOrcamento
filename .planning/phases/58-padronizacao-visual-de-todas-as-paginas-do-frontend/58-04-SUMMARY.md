---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
plan: 04
subsystem: frontend-propostas
tags: [csv, importer, colar-lista, d-18, d-19, d-27, d-28]
requires: []
provides:
  - "importar-csv.ts: decodificarBytes, interpretarCsvItens, INSTRUCAO_IA_CSV"
  - "Importar CSV / Baixar modelo CSV / Copiar instrucao para IA in ColarListaModal"
affects:
  - apps/frontend/src/app/propostas/_componentes/colar-lista-modal.tsx
tech-stack:
  added: []
  patterns: ["self-contained pure TS module runnable by Node type stripping", "hand-written RFC 4180 tokenizer"]
key-files:
  created:
    - apps/frontend/src/app/propostas/_shared/importar-csv.ts
    - apps/frontend/scripts/checar-csv-itens.mjs
    - apps/frontend/public/modelo-itens-proposta.csv
  modified:
    - apps/frontend/src/app/propostas/_componentes/colar-lista-modal.tsx
decisions:
  - "20000-character limit is checked on the emitted analyser text (what is actually sent), 200-row limit on non-blank data rows; both messages identical to validarTextoColado"
  - "Rows whose fields are all empty count as blank lines (skipped but counted); rows with only an empty item or quantidade are emitted so the server preview flags them"
status: complete
metrics:
  duration: "about 15 min"
  completed: 2026-11-29
actuals:
  tokens: 14000
  tasks: 2
  commits: 3
plan_head_before: bac1ee743f154f0ad534c998e343e947eb293bd3
plan_head_after: b77a9c83e462eeb17e73de6603e7a106acfff66c
---

# Phase 58 Plan 04: CSV import for "Colar lista" Summary

CSV import (header item;quantidade[;unidade][;custo]) in the Colar lista modal, converted in the browser to the analyser text and sent through the unchanged onAnalisar preview/confirm flow, with a downloadable example file and a copyable AI instruction.

## What was built

- `importar-csv.ts`: self-contained (no imports) pure module. `decodificarBytes` (UTF-8 fatal, windows-1252 fallback, BOM stripped), `interpretarCsvItens` (single-pass RFC 4180 tokenizer, `;`/`,` detected from header with tie going to `;`, accent/case-insensitive header, `1.234,56` -> `1234,56`, UN default, `;`/TAB/CR/LF in names replaced by a space, custo ignored with the exact notice, original CSV line per item), `INSTRUCAO_IA_CSV`.
- `checar-csv-itens.mjs`: 22 executable cases (D-18, D-19, D-27, D-28, T-58-09, duplicated limits pinned to formatadores.ts, example file BOM and 4 items).
- `public/modelo-itens-proposta.csv`: UTF-8 BOM, CRLF, `item;quantidade;unidade` plus 4 rows.
- `colar-lista-modal.tsx`: toolbar with Importar CSV (hidden file input, 200 KB cap, input reset), Baixar modelo CSV link, Copiar instrucao para IA (clipboard with readonly textarea fallback and "Selecione e copie o texto."), Ver instrucao toggle; `analisar` takes the text as a parameter; Linha column uses `mapaLinhas`; editing the textarea clears the map and the avisos; avisos shown as `alert alert-info small`. Props unchanged.

## TDD record

- RED: `node apps/frontend/scripts/checar-csv-itens.mjs` failed with `ERR_MODULE_NOT_FOUND` for importar-csv.ts (commit 19cc934).
- GREEN: all 22 cases print OK (commit a411fa1).

## Verification

- `node apps/frontend/scripts/checar-csv-itens.mjs`: exit 0, 22 OK.
- `node apps/frontend/scripts/checar-propostas-formatadores.mjs`: exit 0.
- `npx tsc --noEmit -p apps/frontend/tsconfig.json`: no errors (the plan's `npm --prefix apps/frontend exec -- tsc` form prints tsc help because tsc is not a local bin in this worktree; `npx tsc` resolved it).
- Greps: no `innerHTML`, no import statements in importar-csv.ts, custo notice present.

## Deviations from Plan

**1. [Rule 3 - Blocking] Example CSV committed with Task 1 instead of Task 2.** The check script (written in Task 1) already asserts the example file, so the file was added in the GREEN commit to keep the script green at every commit. Task 2 only touched the modal.

**2. [Rule 3 - Blocking] tsc invocation.** `npm --prefix apps/frontend exec -- tsc --noEmit` only prints help here; used `npx tsc --noEmit -p tsconfig.json` from apps/frontend instead.

**3. Plan-head ledger not written.** The tooling refused the compound git-dir command; the base (bac1ee7) was recorded directly from the verified worktree HEAD and `commits: 3` measured with `git rev-list --count bac1ee7..HEAD` (before the summary commit).

## Known Stubs

None.

## Threat Flags

None (T-58-07/08/09 mitigations implemented as planned: React text rendering only, 200 KB / 200 rows / 20000 chars caps, delimiter characters replaced).

## Self-Check: PASSED

- FOUND: importar-csv.ts, checar-csv-itens.mjs, modelo-itens-proposta.csv, colar-lista-modal.tsx
- FOUND commits: 19cc934, a411fa1, b77a9c8
