---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
plan: 12
subsystem: frontend
tags: [admin-shell, pa-table, pa-pill, home, visual-harness]
requires: [58-05, 58-08]
provides: ["Home list page '/' on AdminShell", "visual/home.json harness fixture"]
affects: [apps/frontend/src/app/page.tsx]
tech-stack:
  added: []
  patterns: ["STATUS_PILL constant map -> pa-pill modifier"]
key-files:
  created:
    - apps/frontend/scripts/visual/home.json
  modified:
    - apps/frontend/src/app/page.tsx
    - .planning/phases/58-padronizacao-visual-de-todas-as-paginas-do-frontend/58-baseline-comportamento/app__page.tsx.json
decisions:
  - "Empty-state second line rendered as small text-muted inside a single block, since .pa-empty is a flex row with space-between"
metrics:
  tasks: 2
  completed: 2026-11-29
status: complete
actuals:
  tasks: 2
  commits: 2
plan_head_before: 3d67a8bdc074818a7368381c9cd3f1f0d238afec
plan_head_after: 7d925ab
---

# Phase 58 Plan 12: Home list on AdminShell Summary

The home page `/` now renders inside AdminShell (activeHref `/orcamento`) with RecursosBootstrap, a `pa-card` > `pa-table-scroll` > `pa-table`, and status shown as `pa-pill` via a module-level `STATUS_PILL` map. Data flow is unchanged (same `/api/quotes` fetch, parser, link templates, chatid/account_id reads).

## Tasks

| Task | Commit | Result |
|------|--------|--------|
| 1. Markup migration | 84a2c47 | No `orcamento-*`, `btn-accent`, `btn-ghost` or inline style left; `useEmpresa` removed |
| 2. Fixture, baseline, build, 400 px | 7d925ab | Fingerprint diff limited to `hooks: useEmpresa -1`, accepted with D-02 reason |

## Verification

- `checar-shell-rotas --rota=/`: OK
- `checar-recursos-bootstrap`: OK (no legacy class, no raw loader)
- `tsc --noEmit`: no errors
- `checar-sem-mudanca-comportamento --arquivo=app/page.tsx`: OK after accepting the reviewed diff
- Visual harness (port 3212, dev): 1280 and 400 both "sem scroll horizontal", no pageerror; 400 px screenshot shows table scrolling inside the card and long client name truncated
- `next build`: green
- Other regression checks (filtros, notas, ordenacao, propostas-*): all pass

## Deviations from Plan

- Harness was run on port 3212 instead of 3201 (project rule for parallel executors). No code impact.
- Empty state uses a nested block (title + `small text-muted` line) instead of two sibling spans because `.pa-empty` is `display:flex; justify-content:space-between`. Copy is exactly as specified.

## Known Stubs

None.

## Threat Flags

None. API text stays React text; pill class comes from a fixed map (T-58-30).

## Self-Check: PASSED

- apps/frontend/src/app/page.tsx, apps/frontend/scripts/visual/home.json present
- Commits 84a2c47 and 7d925ab in history
