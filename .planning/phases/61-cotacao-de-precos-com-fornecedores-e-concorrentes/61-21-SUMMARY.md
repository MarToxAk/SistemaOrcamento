---
phase: 61-cotacao-de-precos-com-fornecedores-e-concorrentes
plan: 21
subsystem: frontend/cotacoes
status: complete
tags: [respostas, import, review-matrix, last-paid-price, nfe, nextjs]
requires: ["61-05", "61-07", "61-11", "61-12", "61-14"]
provides:
  - "cotacoes/_componentes/modelos-painel.tsx: CSV (all suppliers or one) and xlsx (one supplier) downloads"
  - "cotacoes/_componentes/importar-painel.tsx: csv/xlsx import with summary and line-error table"
  - "cotacoes/_componentes/revisao-tabela.tsx: item x supplier review matrix with origin, status, last paid price and strict-greater alerts"
  - "cotacoes/_componentes/nfe-painel.tsx: NF-e coverage, sync button and candidate-line confirmation dialog"
  - "cotacoes/[id]/respostas/page.tsx: stage 2 page (route /cotacoes/[id]/respostas)"
affects: []
requirements-completed: [COT-04, COT-05, COT-06]
key-files:
  created:
    - apps/frontend/src/app/cotacoes/_componentes/modelos-painel.tsx
    - apps/frontend/src/app/cotacoes/_componentes/importar-painel.tsx
    - apps/frontend/src/app/cotacoes/_componentes/revisao-tabela.tsx
    - apps/frontend/src/app/cotacoes/_componentes/nfe-painel.tsx
    - apps/frontend/src/app/cotacoes/[id]/respostas/page.tsx
  modified: []
decisions:
  - "The candidate dialog lives in nfe-painel and is opened from the matrix through a page-level state (onConferirNotas), so the page owns one reload callback and the dialog reloads the prices after a confirmation"
  - "The alert pill is hidden for DESCARTADA cells even if the server lists an alert; the server remains the source of every number"
  - "NF-e coverage line uses cobertura.nfe.comItens of cobertura.nfe.totalNfe"
metrics:
  tasks: 1
  completed: 2026-12-08
actuals:
  tokens: 20000
  tasks: 1
  commits: 1
plan_head_before: 6588abff4b2aca1f9c082f7253411233b8434588
plan_head_after: 84b46add450aac7198aee76e0d9d4a2c8b6cb97c
---

# Phase 61 Plan 21: Respostas stage Summary

The Respostas stage of the cotacao workflow: export the CSV/xlsx models, import the filled file, review every item x supplier price with origin, status and last-paid alerts, and confirm NF-e product matches.

## What was built

- `modelos-painel.tsx`: "1. Exportar a lista" with the external-AI steps, a "Baixar CSV (todos os fornecedores)" button and, per supplier, CSV and Planilha (.xlsx) buttons through `baixarArquivo` (`modelo-csv?fornecedor=F02`, `modelo-xlsx?fornecedor=F02`). Disabled with a reason when there are no items or suppliers; errors in a `role="alert"` line.
- `importar-painel.tsx`: file input (`.csv,.xlsx`), name and size, `validarArquivo` feedback on choosing, `lerArquivoImportacao` then POST `/:id/importar` (`tipo: "fornecedor"`, text for csv, base64 for xlsx). Shows lidas/gravadas/mantidas/sem preco, warnings and the first 100 line errors with their line numbers and total count. Disabled unless the cotacao is RASCUNHO or ABERTA.
- `revisao-tabela.tsx`: counters, "Aceitar todas as pendentes" (POST `respostas/aceitar` with `{ todasPendentes: true }`), legend that only accepted prices count, and the `montarMatriz` table. Per item: code, name, quantity, last-paid block (price, unit, supplier, NF-e or Athos pill, date, "somente Athos" when NF-e has nothing, "Sem referencia de compra" plus "Conferir notas" for Athos items without reference; the cadastro cost is never read). Per cell: price via `formatarPrecoTexto`, prazo, origin pill (`rotuloOrigemResposta`), status pill, alert (`textoAlerta` with a warning pill) and the `acaoDaResposta` actions Aceitar/Restaurar, Descartar, Editar (price sent as typed text, prazo as integer, observation) and Digitar preco for empty cells. Server messages (e.g. the ambiguous "1.250") show beside the cell.
- `nfe-painel.tsx`: coverage line ("N notas com itens de M no total"), "Atualizar itens das notas" (POST `/nfe-itens/sincronizar` with `{}`, shows counts and `restantes`, repeatable) and the `pa-modal` candidate dialog (supplier, formatted document, code, NF-e description, unit, price, date; one "E este produto" button per line, POST `vincular-nfe`; text says the confirmation is saved only in this system).
- `[id]/respostas/page.tsx`: loads `respostas` and `ultimos-precos` in parallel (spinner, error card with retry, notice when the last-paid source is unavailable), renders the four panels with one reload callback; no shell or password gate (the shared layout owns them).

## Verification

- `npx tsc --noEmit -p apps/frontend/tsconfig.json`: exit 0.
- `node apps/frontend/scripts/checar-shell-rotas.mjs --rota=/cotacoes/[id]/respostas`: `OK /cotacoes/[id]/respostas`.
- `checar-recursos-bootstrap.mjs` for the page: no `FALHA`, exit 0.
- `checar-cotacao-csv.mjs`: exit 0, 0 `FALHA`. `checar-cotacoes-ui.mjs`: exit 0 (no raw HTML injection, no absolute URL, no link token).
- Acceptance greps: `lerArquivoImportacao` in importar-painel = 2; `aceitar` in revisao-tabela = 8; `vincular-nfe` in nfe-painel = 1; `PasswordGate|AdminShell` in the page = 0; `toFixed|parseFloat|reduce(` in the panels = 0.
- Human check (download, spreadsheet round trip, matrix readability) not executed: no running backend or browser in this worktree.

## Deviations from Plan

None - plan executed as written. The project has no eslint config, so no lint run was possible.

## Known Stubs

None.

## Threat Flags

None beyond the plan's threat model. T-61-70 (every import starts pendente, server price grammar errors shown with the line number, accept-all is an explicit button), T-61-73 (React text only; `checar-cotacoes-ui.mjs` passes), T-61-95 (candidate list is a suggestion, one explicit click per line with supplier, code, description and unit visible) mitigated; T-61-SC accepted (no dependency added).

## Self-Check: PASSED

All five files exist; commit `84b46add` is an ancestor of HEAD.
