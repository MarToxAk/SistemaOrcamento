---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
plan: 02
subsystem: frontend-tooling
tags: [playwright, visual-verification, overflow, contrast, fixtures]
requires: []
provides:
  - "apps/frontend/scripts/visual-verificar.mjs: Playwright harness (overflow at 400 px, sidebar, bootstrap.Toast, pageerror, public button contrast, screenshots)"
  - "apps/frontend/scripts/visual/_lib.mjs: playwright resolver, server start/stop, fixture loader, contrast math, local Bootstrap cache"
  - "apps/frontend/scripts/visual/_base.json and cupons.json: /api fixtures (one file per page; page plans add their own)"
affects: [58-08, 58-12, 58-13]
tech-stack:
  added: []
  patterns: ["host tooling (no package.json change)", "route interception of every request, /api answered from JSON fixtures"]
key-files:
  created:
    - apps/frontend/scripts/visual-verificar.mjs
    - apps/frontend/scripts/visual/_lib.mjs
    - apps/frontend/scripts/visual/_base.json
    - apps/frontend/scripts/visual/cupons.json
  modified: []
key-decisions:
  - "Started server is addressed as http://localhost:<port>, not 127.0.0.1: Next 16 dev blocks hydration/HMR from origins outside allowedDevOrigins, so on 127.0.0.1 the page never hydrates (no /api call fires). localhost still triggers the Chatwoot dev bypass."
  - "Bootstrap comes from the jsDelivr CDN (recursos-bootstrap.tsx). The browser never leaves the machine: the Node side downloads the 3 pinned files once (sha384 verified, cached under the OS temp dir) and Playwright fulfills them; any other non-local host is aborted. Offline without cache gives SKIP."
  - "Fixture field falhasConhecidas downgrades a named pre-existing page defect to a CONHECIDO line (exit 0) until the owning plan fixes it."
requirements-completed: [D-12, D-14, D-04, D-09]
duration: ~45 min
completed: 2026-11-29
status: complete
commits: 2
plan_head_before: bac1ee743f154f0ad534c998e343e947eb293bd3
plan_head_after: 520a8b0996e8ce52858468a2b485590dae9479f3
actuals:
  tokens: 5900
  tasks: 2
  commits: 2
---

# Phase 58 Plan 02: Visual verification harness Summary

One command (`node apps/frontend/scripts/visual-verificar.mjs --rota=/cupons --iniciar`) opens a route at 1280 and 400 px in the cached Chromium with every `/api/**` call answered from JSON fixtures, prints OK/FALHA lines (overflow, AdminShell sidebar collapsed, pageerror, `bootstrap.Toast`, optional public-button contrast), saves screenshots under the OS temp dir, and SKIPs cleanly without Playwright/Chromium.

## Tasks

| Task | Name | Commit |
|------|------|--------|
| 1 (tracer) | Harness core on /cupons | 9a2ad73 |
| 2 | Contrast check, --todas/--listar/--autoteste, usage header | 520a8b0 |

Tracer gate: `--rota=/cupons --iniciar --porta=3191` re-run end to end, exit 0, port 3191 free afterwards (server is stopped in `finally`, process group killed).

## Verification evidence

- `--autoteste`: 6 OK lines (contrast #0d6efd >= 4.5, #fae32a < 4.5, #0e6d73 >= 4.5, fixture merge), exit 0.
- `--listar`: prints `/cupons`, exit 0.
- Contrast path exercised with a throwaway fixture (removed, not committed): `.pa-btn-accent` text white passes for `--cor-primaria=#0d6efd` and is reported as FALHA for `#fae32a` (expects ink rgb(27, 36, 49)), so both outcomes work.

## Deviations from Plan

**1. [Rule 3 - Blocking] Hostname localhost instead of 127.0.0.1 for the started server**
- Found during: Task 1. On 127.0.0.1 Next 16 dev refuses the HMR WebSocket and the page never hydrates, so the page made no `/api` call.
- Fix: `iniciarServidor` returns `base` as `http://localhost:<port>`. Both hostnames are treated as local by the route filter.

**2. [Rule 3 - Blocking] Bootstrap CDN requests served from a local cache**
- Found during: Task 1. The plan says abort every non-local host, but `window.bootstrap.Toast` is only available from the jsDelivr CDN script, so a strict abort would fail every page.
- Fix: the 3 pinned CDN files (plus the bootstrap-icons font files) are fetched by Node once, hash-checked and fulfilled by `page.route`; the browser itself never contacts the network. Offline without cache yields `SKIP`.

**3. [Rule 2 - Missing critical] `falhasConhecidas` fixture field**
- Found during: Task 1. The harness found a real pre-existing defect on /cupons, which the plan treated as an already-standard page: at 400 px `scrollWidth` is 490 > 400 (the filter pill row Todos/Disponiveis/Usados/Vencidos/Cancelados forces `.pa-main` to 490 px; confirmed after hydration). Fixing the page is out of scope for this plan (its files are `apps/frontend/scripts/**` only).
- Fix: an optional `falhasConhecidas: [{ check, largura?, motivo }]` per fixture prints `CONHECIDO ...` instead of `FALHA` and keeps exit 0. `cupons.json` records the overflow entry. The line is printed on every run so it stays visible.
- Action for later plans: 58-08 (claims /cupons shows no horizontal scroll at 400 px) and whichever plan owns the shell CSS or /cupons must fix the pill row and then delete this entry from `cupons.json`.

## Known Stubs

None.

## Threat Flags

None. T-58-03 mitigated (all `/api/**` fulfilled from fixtures, non-local hosts aborted except the SRI-pinned Bootstrap cache; no `.env` read). T-58-04 mitigated (server stopped in `finally`, port verified free).

## Self-Check: PASSED

- Files exist: visual-verificar.mjs, visual/_lib.mjs, visual/_base.json, visual/cupons.json.
- Commits 9a2ad73 and 520a8b0 are ancestors of HEAD.
- `apps/frontend/next-env.d.ts` and `.claude/settings.local.json` not staged; STATE.md and ROADMAP.md untouched.
