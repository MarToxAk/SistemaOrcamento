---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
plan: 05
subsystem: frontend-shell
tags: [admin-shell, recursos-bootstrap, sri, password-gate, d-05, d-07, d-30]
requires: ["58-01"]
provides:
  - "src/components/admin-shell/admin-shell.tsx: shared AdminShell, PA_NAV_ITEMS, navItemAtivo, PaNavItem"
  - "src/components/recursos-bootstrap.tsx: shared Bootstrap/icons loader with pinned SRI"
affects:
  - apps/frontend/src/app/contas-receber/admin-shell.tsx
  - apps/frontend/src/app/contas-receber/_shared/recursos-bootstrap.tsx
  - apps/frontend/src/app/cupons/page.tsx
  - apps/frontend/src/components/password-gate.tsx
tech-stack:
  added: []
  patterns: ["move with re-exports at the old paths", "tracer page proves the new location"]
key-files:
  created:
    - apps/frontend/src/components/admin-shell/admin-shell.tsx
    - apps/frontend/src/components/recursos-bootstrap.tsx
  modified:
    - apps/frontend/src/app/contas-receber/admin-shell.tsx
    - apps/frontend/src/app/contas-receber/_shared/recursos-bootstrap.tsx
    - apps/frontend/src/app/cupons/page.tsx
    - apps/frontend/src/components/password-gate.tsx
decisions:
  - "Moved files are byte-identical copies of the base-commit originals; no token or class changed (amendments belong to 58-08)"
  - "Old paths keep default and named exports through re-exports, so the other 9 importers are untouched"
status: complete
metrics:
  duration: "about 10 min"
  completed: 2026-11-29
actuals:
  tokens: 9000
  tasks: 2
  commits: 2
plan_head_before: 61b575a061fb5dfb5c4bb2202c070a631954668d
plan_head_after: 986f59747f78adf0c03ff07463a731e6f8dba823
---

# Phase 58 Plan 05: Shared AdminShell and RecursosBootstrap Summary

AdminShell and the SRI Bootstrap loader now live in `src/components` as verbatim copies, the old paths re-export them, /cupons builds from the new paths (tracer), and PasswordGate loads Bootstrap through the SRI loader instead of four raw tags.

## Tasks

| Task | Name | Commit |
| ---- | ---- | ------ |
| 1 (tracer) | Move AdminShell and RecursosBootstrap with re-exports; /cupons on new paths | 2c9dea8 |
| 2 | PasswordGate uses RecursosBootstrap (SRI) | 986f597 |

(`commits: 2` counts the two code commits measured before this SUMMARY commit.)

## Verification

- `diff` against `git show 788cf9a:<old path>` prints nothing for both moved files (shell and loader byte-identical; the three pinned sha384 values unchanged).
- `checar-shell-rotas.mjs --rota=/cupons` and `checar-recursos-bootstrap.mjs --arquivo=app/cupons/page.tsx`: OK.
- `npm --workspace @orcamento/frontend run build`: passes (all routes including /cupons and /contas-receber).
- `checar-recursos-bootstrap.mjs --arquivo=components/password-gate.tsx`: OK; global run reports 7 FALHA lines (8 raw loaders minus password-gate), as expected.
- `checar-sem-mudanca-comportamento.mjs --arquivo=components/password-gate.tsx`: OK, no baseline update.
- `tsc --noEmit` in apps/frontend: clean.
- grep checks: password-gate has 0 `cdn.jsdelivr.net`, 3 `RecursosBootstrap` lines, 0 `next/script`; cupons/page imports `components/admin-shell/admin-shell`.
- Tracer gate: `<verify>` re-run end to end passed before Task 2 (auto-mode behaviour), so expansion continued.

## Deviations from Plan

None - plan executed exactly as written. Environment note: the plan's acceptance command that lists `git diff --name-only 788cf9a -- apps/frontend/src/app ...` shows two files, `propostas/_componentes/colar-lista-modal.tsx` and `propostas/_shared/importar-csv.ts`; these come from wave-1 plan 58-04 already in the base commit, not from this plan. No other importer was touched.

## Known Stubs

None.

## Threat Flags

None. T-58-10 mitigated (integrity-less CDN tags removed from PasswordGate); T-58-11 mitigated (byte-identical diff check).

## Self-Check: PASSED

- FOUND: apps/frontend/src/components/admin-shell/admin-shell.tsx
- FOUND: apps/frontend/src/components/recursos-bootstrap.tsx
- FOUND commits 2c9dea8 and 986f597 in HEAD ancestry
