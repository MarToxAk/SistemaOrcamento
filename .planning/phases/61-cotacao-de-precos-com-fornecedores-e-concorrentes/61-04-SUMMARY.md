---
phase: 61-cotacao-de-precos-com-fornecedores-e-concorrentes
plan: 04
subsystem: frontend/cotacoes
status: complete
tags: [nextjs, admin-proxy, allowlist, list-page, admin-shell]
requires: ["61-17"]
provides:
  - "lib/cotacoes-rotas.ts: rotaCotacaoPermitida, montarCaminhoBackend, decidirAcessoProxy (pure, no imports) - single allowlist for the whole phase"
  - "/api/cotacoes/[[...path]] proxy: GET, POST, PATCH, DELETE through adminBackendFetch, binary pass-through for PDF, CSV and XLSX"
  - "/cotacoes list page (PasswordGate + AdminShell + RecursosBootstrap) with Nova cotacao"
  - "cotacoes/_shared/tipos.ts: CotacaoStatus, CotacaoResumo, ListaCotacoes, ErroApi, STATUS_ROTULO, STATUS_PILL"
  - "Sidebar entry Cotacoes and /cotacoes row in checar-shell-rotas.mjs"
affects: [61-05, 61-06, 61-07, 61-08, 61-10, 61-11, 61-12, 61-13, 61-18, 61-19]
tech-stack:
  added: []
  patterns: ["pure allowlist module checked by a type-stripping script", "every route admin-only (404 before 401)", "card-style table on small screens via CSS module"]
key-files:
  created:
    - apps/frontend/src/lib/cotacoes-rotas.ts
    - apps/frontend/src/app/api/cotacoes/[[...path]]/route.ts
    - apps/frontend/scripts/checar-cotacoes-rotas.mjs
    - apps/frontend/src/app/cotacoes/_shared/tipos.ts
    - apps/frontend/src/app/cotacoes/page.tsx
    - apps/frontend/src/app/cotacoes/lista.module.css
  modified:
    - apps/frontend/src/components/admin-shell/admin-shell.tsx
    - apps/frontend/scripts/checar-shell-rotas.mjs
decisions:
  - "Allowlist lists all routes of plans 61-05..61-13, 61-18 and 61-19 up front; later frontend plans never edit cotacoes-rotas.ts"
  - "Methods other than GET, POST, PATCH, DELETE are refused at the top of rotaCotacaoPermitida"
  - "decidirAcessoProxy.exigeAdmin is typed as the literal true (every cotacao route is admin-only, D-11)"
  - "List page has its own small lista.module.css (cards on small screens) because the proposta module has no grid areas for Itens and Fornecedores"
metrics:
  tasks: 2
  completed: 2026-12-08
actuals:
  tokens: 8500
  tasks: 2
  commits: 2
plan_head_before: ecb392e409a9519d9ca69426e2680e4c1f8cd2a5
plan_head_after: 56d9d4dd66d555eb2abe5d8e7968ecdb349eb94a
---

# Phase 61 Plan 04: Cotacoes proxy and list page Summary

Closed-allowlist admin proxy for `/api/cotacoes/*` (every route of the phase, admin session required, keys only on the server) plus the `/cotacoes` list page with a Nova cotacao button, the sidebar entry and executable checks for both.

## What was built

- **Task 1** (`01bc7972`): `cotacoes-rotas.ts` implements the method plus segment-shape table of the plan (lowercase-uuid regex, segments by count, a comment per route naming the plan that delivers it). `decidirAcessoProxy` returns 404 for any shape outside the list (with or without session), 401 for a listed shape without session, otherwise the backend path with `exigeAdmin: true`; unsafe query strings are dropped. The route handler uses a single `encaminhar` for the four methods, always `adminBackendFetch`, forwards only JSON bodies, never browser headers or cookies, passes PDF/CSV/XLSX bytes with content type and `content-disposition`, keeps JSON status codes, maps non-JSON to 502 and fetch failure to 500. `checar-cotacoes-rotas.mjs` covers 44 accepted shapes, 50 refused shapes and the decision/query cases.
- **Task 2** (`56d9d4dd`): `/cotacoes` page: `PasswordGate` > `RecursosBootstrap` + `AdminShell`, header action "Nova cotacao" (POST `{}`, "Criando..." while pending, API error shown, navigates to `/cotacoes/${id}`, the detail page of plan 61-11), segmented status filter, 350 ms debounced search, table (Numero, Titulo, Itens, Fornecedores, Status pill, Atualizada em, Abrir), loading, empty and retry states, pagination (page size 20). `tipos.ts` mirrors the backend list contract (`titulo` nullable). Nav item "Cotacoes" (`cart-check`) after Notas de Entrada and the `/cotacoes` row in `checar-shell-rotas.mjs`.

## Verification

- `node apps/frontend/scripts/checar-cotacoes-rotas.mjs`: exit 0, 101 lines starting with `OK` (>= 45).
- `node apps/frontend/scripts/checar-propostas-rotas.mjs`: exit 0 (proposta proxy untouched).
- `node apps/frontend/scripts/checar-shell-rotas.mjs --rota=/cotacoes`: `OK /cotacoes`; full run exit 0.
- `node apps/frontend/scripts/checar-recursos-bootstrap.mjs --arquivo=app/cotacoes/page.tsx --legado=app/cotacoes/page.tsx`: exit 0, no `FALHA`.
- `node apps/frontend/scripts/checar-pa-tokens.mjs`: exit 0, no `FALHA`.
- `node apps/frontend/scripts/checar-notas.mjs`: exit 0.
- `npx tsc --noEmit -p apps/frontend/tsconfig.json`: exit 0.
- Acceptance greps: `adminBackendFetch` in the proxy = 3 (>= 2); imports in `cotacoes-rotas.ts` = 0; `PasswordGate` in the page >= 2; `/cotacoes` in admin-shell and `cotacoes` in the shell check >= 1.
- `package-lock.json` unchanged.

## Deviations from Plan

**1. [Rule 3 - Blocking/UX] Added `apps/frontend/src/app/cotacoes/lista.module.css`.** The plan allows reusing the proposta CSS module by import, but its card layout has grid areas only for the proposta columns; Itens and Fornecedores would have fallen into implicit grid cells on small screens. A small dedicated module (same `--pa-*` variables with fallbacks, no new color or font) was created instead. Commit `56d9d4dd`.

Notes: `node_modules` was missing in the worktree; `npm ci --ignore-scripts` was run (lockfile unchanged). The plan commit ledger was recorded manually (`plan_head_before` is the worktree HEAD at start). `eslint` is not usable in `apps/frontend` (ESLint 9 without flat config), so lint was not run; `tsc` and the repo check scripts were.

## Known Stubs

None. The link to `/cotacoes/${id}` targets the detail page delivered by plan 61-11 (intentional per plan); until then opening or creating lands on a 404 page, but the cotacao is already created and listed.

## Threat Flags

None beyond the plan's threat model. T-61-14 (closed allowlist, uuid regex, `..`/empty refused, 404 regardless of session; 50 refused cases executed), T-61-15 (no key or header from the browser, keys only inside `adminBackendFetch`, responses re-serialized) and T-61-16 (401 without admin session for every listed route plus `PasswordGate`) are mitigated. T-61-SC: no dependency added.

## Self-Check: PASSED

- Files found: cotacoes-rotas.ts, proxy route.ts, checar-cotacoes-rotas.mjs, cotacoes/page.tsx, cotacoes/_shared/tipos.ts, cotacoes/lista.module.css.
- Commits `01bc7972` and `56d9d4dd` are ancestors of HEAD.
