---
phase: 56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do
plan: 02
subsystem: frontend-proxy
tags: [nextjs, proxy, allowlist, access-control, propostas]
requires: []
provides:
  - "exigeAdmin(metodo, segmentos) and per-route decidirAcessoProxy in apps/frontend/src/lib/propostas-rotas.ts"
  - "Proxy /api/propostas/* choosing backendFetch (open routes) or adminBackendFetch (admin routes or active admin session)"
  - "Allowlist with aplicar-margem, lancar-no-athos, itens/lote, lista/analisar (POST only)"
affects:
  - apps/frontend/src/app/propostas/[id]/page.tsx (still calls the removed aplicar-percentual route; to be migrated by the UI plan)
tech-stack:
  added: []
  patterns: ["pure access-decision function tested by Node type stripping (.mjs)"]
key-files:
  created: []
  modified:
    - apps/frontend/src/lib/propostas-rotas.ts
    - apps/frontend/src/app/api/propostas/[[...path]]/route.ts
    - apps/frontend/scripts/checar-propostas-rotas.mjs
key-decisions:
  - "Out-of-allowlist combinations always return 404 (with or without session); 401 only for admin routes (config, templates/preview) without session"
  - "An active admin session keeps using adminBackendFetch even on open routes so the backend can expose senhaBalcao"
requirements-completed: [P56-A2, P56-M4]
status: complete
duration: 15min
completed: 2026-11-28
commits: 2
plan_head_before: bad9e60a619ea001c31060ad7e3155de00fffe6c
plan_head_after: 3bebeb2
actuals:
  tokens: 9000
  tasks: 2
  commits: 2
---

# Phase 56 Plan 02: Per-route proposta proxy Summary

Proposta proxy now decides access per route: open routes pass with only the internal key, while `config` and `templates/preview` require an admin session; the allowlist exposes the new phase routes and drops the old percentage route.

## What was done

- **Task 1 (tracer, commit 069e669):** Added `exigeAdmin`, changed `DecisaoProxy` to carry `exigeAdmin`, and rewrote `decidirAcessoProxy` with the new order (404 outside allowlist, 401 for admin routes without session, otherwise ok). `route.ts` computes `temSessao` once and uses `adminBackendFetch` when `decisao.exigeAdmin || temSessao`, else `backendFetch`. Browser headers are still never forwarded. The `.mjs` check was rewritten for open/admin/404 behavior and `exigeAdmin` cases.
- **Task 2 (commit 3bebeb2):** Allowlist now accepts `POST :id/aplicar-margem`, `POST :id/lancar-no-athos`, `POST :id/itens/lote` (evaluated before the item-uuid rule) and `POST lista/analisar`. `aplicar-percentual` no longer exists in the allowlist. Accepted and refused lists in the `.mjs` were extended with all cases from the plan.

## Verification

- `node apps/frontend/scripts/checar-propostas-rotas.mjs`: exit 0, prints "Checagem das rotas de propostas concluida."
- `tsc --noEmit -p tsconfig.json` in `apps/frontend`: no errors (run through the main repo's `node_modules`, since the worktree has none).
- `grep -c aplicar-margem apps/frontend/src/lib/propostas-rotas.ts` = 2.

## Deviations from Plan

None - plan executed as written. Tooling note: `npm exec -w @orcamento/frontend -- tsc` was replaced by invoking the main checkout's `tsc` binary from `apps/frontend`, because the worktree has no `node_modules`; same compiler and tsconfig.

## Known follow-ups (out of scope)

- `apps/frontend/src/app/propostas/[id]/page.tsx` still calls `/aplicar-percentual` and will get 404 from the proxy until the UI plan migrates it to `aplicar-margem`. The backend controller and `propostas.http.test.ts` also still reference the old route (backend plan).

## Known Stubs

None.

## Threat Flags

None. Mitigations T-56-05, T-56-06, T-56-07 are implemented (exigeAdmin plus 401, explicit allowlist with strict uuid/integer checks, no header forwarding).

## Self-Check: PASSED

- Files modified exist; commits 069e669 and 3bebeb2 are in HEAD history.
