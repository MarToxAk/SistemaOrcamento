---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
plan: 08
subsystem: frontend-shell
tags: [admin-shell, pa-tokens, wcag, narrow-screen, d-01, d-12, kanban, modal]
requires: ["58-05"]
provides:
  - "admin-shell.tsx shared block: amended tokens, snapped spacing/type, 33 new pa-* classes, 576 px rules, focus ring, Bootstrap accent override"
  - "components/admin-shell/empresa-resumo.tsx: EmpresaResumo (default and named export)"
  - "scripts/checar-pa-tokens.mjs: executable gate (groups tokens, classes, sidebar)"
  - "scripts/visual/propostas.json and contas-receber.json harness fixtures"
affects:
  - apps/frontend/src/components/admin-shell/admin-shell.tsx
  - apps/frontend/scripts/visual/cupons.json
tech-stack:
  added: []
  patterns: ["one shared style block, additive classes", "CSS-only sidebar default", "Bootstrap CSS-variable override scoped to .pa-shell"]
key-files:
  created:
    - apps/frontend/scripts/checar-pa-tokens.mjs
    - apps/frontend/src/components/admin-shell/empresa-resumo.tsx
    - apps/frontend/scripts/visual/propostas.json
    - apps/frontend/scripts/visual/contas-receber.json
  modified:
    - apps/frontend/src/components/admin-shell/admin-shell.tsx
    - apps/frontend/scripts/visual/cupons.json
decisions:
  - "Accent override for Bootstrap primary buttons and text-primary done by CSS variables inside .pa-shell (one revertable block, no page edits)"
  - "Modal iframe body sizes the iframe with position:absolute inset:0 instead of height:100%, because a percent height needs a definite-height parent and the modal only has max-height"
  - "Modal backdrop padding is 8px (not 12px) because 12px is a retired spacing value; width stays calc(100vw - 24px)"
  - "Flush card bodies scroll horizontally at <=576px so tables not yet wrapped in pa-table-scroll stay inside the card"
status: complete
metrics:
  duration: "about 45 min"
  completed: 2026-11-29
actuals:
  tokens: 14000
  tasks: 3
  commits: 5
plan_head_before: 51fa3052d766e48ef3c31f2d1c6546f01c01fcc5
plan_head_after: a926a0f9b03cdcb82f75af981cef2b2454a43543
---

# Phase 58 Plan 08: Shared pa-* amendments Summary

The shared AdminShell style block now carries the WCAG token amendments, the declared spacing and type scale, every new class the wave-4 page plans need, the 400 px (Chatwoot) rules and a Bootstrap accent override, all guarded by an executable gate.

## Tasks

| Task | Name | Commits |
| ---- | ---- | ------- |
| 1 | Token gate (RED), token amendments and snaps | d8a9e17 (gate, RED), f3db0b8 (GREEN) |
| 2 | New classes, narrow rules, focus, accent override, EmpresaResumo | e31f3e3 |
| 3 | Fixtures and before/after verification | 134f996 (shell fix found by the harness), a926a0f (fixtures, strict cupons) |

`commits: 5` is measured from the ledger (`51fa305..a926a0f`), before this SUMMARY commit.

## TDD evidence (Task 1)

`node apps/frontend/scripts/checar-pa-tokens.mjs --grupo=tokens` was RED on the moved file (exit 1: three missing tokens, five text usages, retired spacing values, off-scale font sizes, weight 700, title/value not 20px/600) and is GREEN after the edit (exit 0). The full run (all three groups) exits 0 with 0 FALHA.

## Verification

- `checar-pa-tokens.mjs` (tokens, classes, sidebar): all OK; 72 pre-existing selectors kept, 33 new classes defined. Grep criteria: `pa-success-text` x3, `#5f6d82` x1, `visibility: hidden` x1, `pa-kanban-col-pronto_para_entrega` x1, `color-mix` x4, `overflow-x: hidden` x0.
- `tsc --noEmit`: clean. `npm --workspace @orcamento/frontend run build`: passes.
- Harness (dev server, ports 3192/3193/3194): /cupons, /propostas, /contas-receber all print OK for 1280 and 400 (sidebar visible at 1280, collapsed with hamburger at 400, no horizontal scroll, no pageerror, Bootstrap Toast present). RESULTADO OK for all three.
- The 7 existing check scripts and `visual-verificar --autoteste` print no FALHA.
- `git diff --name-only 51fa305 -- apps/frontend/src/app` prints nothing: no page file changed.
- Screenshots (not committed) reviewed at 1280 for /propostas (muted text, 12/14 px scale, accent button look right) and at 400 for /contas-receber.

## Deviations from Plan

**1. [Orchestrator note] /cupons horizontal overflow at 400 px fixed in shared CSS.** `.pa-main { min-width: 0 }` plus the 576 px rules removed the 490 px overflow; the `falhasConhecidas` entry was removed from `visual/cupons.json`, so the check is strict again (OK at 400). Commit a926a0f.

**2. [Rule 1 - Bug] /contas-receber overflowed at 400 px (scrollWidth 1014).** Found by the harness: the clients table (8 columns, nowrap headers) and the inactive-clients table sit in `.pa-card-body-flush` with no scroll container, so the page widened. This predates the plan (the page markup is unchanged and owned by a later page plan), but the plan claims no horizontal scroll, so a shared-CSS fix was added: `.pa-card-body-flush { overflow-x: auto }` inside the 576 px block (commit 134f996). Limited to narrow screens so desktop sticky table headers are unaffected. The page plan should still wrap tables in `pa-table-scroll`.

**3. [Rule 3 - Blocking] Modal iframe body.** The plan said the iframe is 100% wide and high; with only `max-height` on `.pa-modal` the body has no definite height, so a percent height collapses (RESEARCH pitfall). `.pa-modal-body-iframe` is `position: relative; height: 80vh; flex: 1 1 auto` and the iframe is `position: absolute; inset: 0; width/height: 100%`, so it still fills the body and shrinks with the 90vh cap.

**4. [Scale rule] Modal backdrop padding 8px instead of 12px.** 12px is on the retired list and new classes may only use the declared scale; width `calc(100vw - 24px)` is kept as planned.

**5. [Rule 2] Sidebar focus ring.** Added `.pa-shell .pa-sidebar a|button:focus-visible { outline-color: var(--pa-sidebar-text-active) }` because the indigo accent ring has low contrast on the dark sidebar. Not in the plan; purely additive.

**6. Snap detail.** `0.75rem` and other off-list spacing values were left as the plan says; the literal `12px` in `.pa-actionbar` was snapped to `8px 16px` per the UI-SPEC retired list (the plan text lists 12px in the must-haves but not in the task action). The gate also asserts no `12px` in spacing declarations. `0.8rem` (pa-link-btn, pa-seg-btn) snaps to 12px (nearest of the scale) and the stat icon glyph `1.15rem` to 20px.

## Visible changes for UAT (D-15)

Muted text slightly darker; success/danger text in pills, empty-error and stat values darker (AA); topbar title and stat values 20px/600; table heads, pills, nav label 12px; table body, sub-nav 14px; paddings snapped to 8/16px; `pa-link-btn` and `pa-seg-btn` text 12px; Bootstrap primary buttons and `text-primary` inside the shell use the indigo accent (D-09 deviation, accepted in the UI-SPEC Open Decisions, T-58-22). Not captured: a true "before" screenshot set (plan forbids a second worktree or stash); human before/after review remains part of UAT.

## Known Stubs

None. (`EmpresaResumo` is not yet mounted by any page; the wave-4 page plans consume it.)

## Threat Flags

None. T-58-21 mitigated by the gate and the harness on three standard pages; no package installed (T-58-SC).

## Environment notes

Temporary `node_modules` symlinks (root and apps/frontend) were used for tsc, build and the harness and removed afterwards; `next-env.d.ts` restored; dev servers on ports 3192-3194 exited with the harness. STATE.md and ROADMAP.md untouched.

## Self-Check: PASSED

- FOUND: apps/frontend/scripts/checar-pa-tokens.mjs, empresa-resumo.tsx, visual/propostas.json, visual/contas-receber.json
- FOUND commits: d8a9e17, f3db0b8, e31f3e3, 134f996, a926a0f
