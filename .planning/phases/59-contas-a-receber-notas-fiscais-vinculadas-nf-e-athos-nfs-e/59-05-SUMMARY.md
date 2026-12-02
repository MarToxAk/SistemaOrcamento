---
phase: 59-contas-a-receber-notas-fiscais-vinculadas-nf-e-athos-nfs-e
plan: 05
subsystem: frontend / contas-receber notas por titulo
tags: [nfe, nfse, sem-nota, frontend, boleto-detalhe, dashboard]
requires: [59-03, 59-04]
provides:
  - notas-titulo-util.ts (pure helpers/types for per-title notes, executable checks in checar-notas-titulo.mjs)
  - Next proxies POST /api/cobranca/notas/por-titulos and GET /api/cobranca/notas/sem-nota/resumo (admin-protected)
  - TituloReceber.notasTitulo (optional) merged by useDadosCliente in batches of 200
  - ListaNotasDoTitulo component (NF-e/NFS-e PDF and XML downloads with error status)
  - Titles tab with Sem Nota / NF-e Cancelada / Nao Exige Nota seals and the semnota=1 URL filter
  - Notas Fiscais block in the expanded boleto row
  - "N sem nota" pill per client on the dashboard
affects: []
tech-stack:
  added: []
  patterns: [pure helpers importable by Node, one batched notes fetch per list load, fail-safe fallback to previous rendering]
key-files:
  created:
    - apps/frontend/src/app/contas-receber/_shared/notas-titulo-util.ts
    - apps/frontend/src/app/api/cobranca/notas/por-titulos/route.ts
    - apps/frontend/src/app/api/cobranca/notas/sem-nota/resumo/route.ts
    - apps/frontend/scripts/checar-notas-titulo.mjs
    - apps/frontend/src/app/contas-receber/_componentes/notas-do-titulo.tsx
  modified:
    - "apps/frontend/src/app/contas-receber/[idcliente]/_abas/compartilhado.tsx"
    - "apps/frontend/src/app/contas-receber/[idcliente]/_abas/use-dados-cliente.ts"
    - "apps/frontend/src/app/contas-receber/[idcliente]/_abas/aba-contas-em-aberto.tsx"
    - "apps/frontend/src/app/contas-receber/[idcliente]/_abas/aba-boletos.tsx"
    - apps/frontend/src/app/contas-receber/_componentes/boleto-detalhe.tsx
    - apps/frontend/src/app/contas-receber/_componentes/boletos-consolidados.tsx
    - apps/frontend/src/app/contas-receber/page.tsx
decisions:
  - "Boleto-row notes are fetched browser-side in ONE batched pass per list load (not per row expansion): the dashboard boleto list POSTs the unique title ids of all loaded boletos (batches of 200, cap 1000 ids, ids already known are skipped on silent reloads); the client Boletos tab reuses titulos[].notasTitulo with zero extra requests; BoletoDetalhe POSTs only for title ids the list did not supply."
  - "The semnota filter only applies once at least one title has loaded notes; until then the full list stays visible (never an empty or false 'Sem Nota' list from a URL param)."
  - "titulosSemNota in agruparNotasDoBoleto lists every title with semNota true (sem_nota and nfe_cancelada), in order of appearance; 'indisponivel' titles are reported separately and never flagged."
  - "Title seal rule: sem_nota/nfe_cancelada/isento always show their pill; com_nota keeps the existing tipoNf badge and NFS-e PDF icon (Com Nota pill only when tipoNf is empty); missing/null/indisponivel keeps the previous markup including the grey 'Sem NF' badge."
status: complete
commits: 3
plan_head_before: 8d86f0e8189751d1036cf90b329c2fd50f3bd1b4
plan_head_after: 40b51409239f1763959aceb08fe07cc337940739
actuals:
  tokens: 28000
  tasks: 3
  commits: 3
---

# Phase 59 Plan 05: Notes inside the receivables screens Summary

Per-title notes (NF-e and local NFS-e) are now shown in the client titles tab, the expanded boleto row and the dashboard, with Sem Nota / NF-e Cancelada / Nao Exige Nota seals, a URL-bound filter and a per-client "N sem nota" pill, all degrading to the previous rendering when the notes endpoints fail.

## Tasks

| Task | Name | Commit |
| ---- | ---- | ------ |
| 1 | Util, two protected proxies, notasTitulo field, executable checks (TDD: checks written first, failed on missing module) | 77aa8d37 |
| 2 | Titles tab: notes per title, seals, semnota filter, ListaNotasDoTitulo | 35fb7929 |
| 3 | Notas Fiscais block in the boleto row (one batched fetch per list load) and dashboard pill | 40b51409 |

## Verification (real results)

- `node apps/frontend/scripts/checar-notas-titulo.mjs`: 10 OK cases, exit 0 (first run failed with ERR_MODULE_NOT_FOUND before the util existed).
- `node apps/frontend/scripts/checar-notas.mjs`: exit 0, no FALHA/AssertionError.
- `npx tsc --noEmit -p apps/frontend/tsconfig.json`: exit 0 after each task.
- `npm --workspace @orcamento/frontend run build`: exit 0, no "Failed to compile" / "Type error". `apps/frontend/next-env.d.ts` was rewritten by the build and restored (not committed).
- Acceptance greps: requireAdminSession in both proxies >= 1; `export function filtrarSemNota` = 1; imports in util = 0; `setTitulos(` in the hook = 0; `semnota` in titles tab = 3; `por-titulos` in aba-boletos = 0, `notasPorTitulo` there = 2+; boleto-detalhe: `nfseStatus` = 0, `por-titulos` = 1, `Notas Fiscais` = 1, `notasPorTitulo` = 4; boletos-consolidados `por-titulos` = 1 and `coletarIdsUnicos` = 2; page.tsx `sem-nota/resumo` = 1, `urlClienteSemNota` = 2.
- No file under `apps/backend` changed (`git diff 8d86f0e8 HEAD -- apps/backend` empty); aba-gerar-boleto.tsx and the client page.tsx untouched.
- Not run: manual browser smoke (network tab check of warning 6, clone-data smoke); no Athos production access was used.

## Deviations from Plan

None - plan executed as written. Small judgement calls recorded under decisions (filter applies only when notes are loaded; titulosSemNota covers sem_nota and nfe_cancelada).

## Known Stubs

None.

## Threat Flags

None. The two new proxies are covered by the plan's threat model (T-59-21/22): requireAdminSession before any backend call, 1..200 integer id validation, only `idcontasReceber` forwarded.

## Self-Check: PASSED

- Files exist: notas-titulo-util.ts, both proxy routes, checar-notas-titulo.mjs, notas-do-titulo.tsx.
- Commits 77aa8d37, 35fb7929, 40b51409 are ancestors of HEAD.
