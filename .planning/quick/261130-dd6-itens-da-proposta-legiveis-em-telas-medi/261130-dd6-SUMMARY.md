---
phase: 261130-dd6-itens-da-proposta-legiveis-em-telas-medi
plan: 01
subsystem: frontend/propostas
tags: [css, container-query, responsive, chatwoot]
requirements: [QUICK-261130-DD6]
key-files:
  modified:
    - apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx
decisions:
  - "Adjustment select/value input made shrinkable (min-width 0) instead of adding another container tier"
  - "Margin cell no longer nowrap so its label wraps in the 1-column area"
metrics:
  completed: 2026-11-30
  tasks: 2
  commits: 1
plan_head_before: a5e9dbc7
plan_head_after: 262ed42cc7d50789843d2dac1c7157e7cf915e6a
status: complete
actuals:
  tokens: 6000
  tasks: 2
  commits: 1
---

# Quick 261130-dd6: legible proposal items at medium widths Summary

Container-query card layout for the proposal items box (6-column card up to 1200px, 2-column up to 576px, original table above), reviewed with real layout measurements; two CSS defects found by measurement were fixed before committing.

## What was done

- Task 1: wrote a throwaway Playwright measurement script (`/tmp/gsd-dd6-medir/medir-itens.mjs`, outside the repo, fixtures only) that renders the proposal detail page with the item set to MARGEM 20 (select + value input + OK button, the worst case) at viewports 400/700/1045/1366/1920 and forced `.ti-caixa` widths 340/576/577/620/660/700/1200/1201, asserting mode, hidden header, no box/page horizontal scroll, no descendant outside its grid cell, minimum control widths, one-line total, 44px remove button and `::before` labels.
- Task 2: tsc, all 16 `checar-*.mjs`, production build and visual harness (1280/400) all pass; one commit with only `tabela-itens.tsx`.

## Deviations from Plan

The first measurement run (uncommitted edit as handed over) failed 22 assertions, confirming the suspected defect and revealing a second one. CSS-only fixes inside the existing container blocks:

**1. [Rule 1 - Bug] Adjustment controls overflowing their grid cell**
- Found during: Task 1 (container 577-650px in the 6-column card, and 340-400px in the 2-column card)
- Issue: `.ti-ajuste select` had `min-width: 9rem` and the value input a fixed `7rem` (an `input` as flex item also cannot shrink below its intrinsic width), so select + value + OK (~300px) spilled out of the 3-column area (260px at 577px) and, in the 2-column card at 340-400px, out of the box (box scrollWidth 398 vs 366).
- Fix: `select { flex: 1 1 6rem; min-width: 0 }` and `.ti-ajuste-valor { flex: 0 1 5.5rem; width: 5.5rem; min-width: 0 }`. No extra container tier was needed; select stays >= 96px (measured 142px min).

**2. [Rule 1 - Bug] "Margem s/ custo" label overflowing the 1-column cell**
- Found during: Task 1 (container 577-660px: box scrollWidth 593/577, 629/620, 662/660, 654/650)
- Issue: `white-space: nowrap` on `.ti-margem` made the label (112px) overflow its ~83px cell on the last column.
- Fix: removed `.ti-margem` from the nowrap rule (base and final keep nowrap); the label wraps to two lines.

My first "total on one line" assertion measured the whole cell (label + value, 47-53px) and was a harness error, not a CSS defect; it was changed to measure the value text range only.

Final measurement run: `TUDO OK` across all 13 cases. Screenshots eyeballed at 400 and 620 (labels visible, nothing overlapping). Fixed rules are in `.ti-ajuste select`, `.ti-ajuste-valor` and the nowrap line inside `@container (max-width: 1200px)`; the 576px block still overrides `.ti-ajuste-valor` to `flex: 1 1 6rem; width: auto`.

## Verification

- `npx tsc --noEmit -p .` OK
- 16/16 `scripts/checar-*.mjs` OK
- `npm --workspace @orcamento/frontend run build` OK
- `visual-verificar.mjs --rota=/propostas/[id] --iniciar --modo=start --porta=3196`: RESULTADO OK (1280 and 400); nothing listens on 3196 afterwards
- Commit gate: exactly 1 commit over `a5e9dbc7`, 1 file, trailer present, target file clean; the five local-only files remain modified and uncommitted; not pushed.

## Commit

- `262ed42c` feat(propostas): itens da proposta legiveis em telas medias (cartao por container query)

## Known Stubs

None.

## Self-Check: PASSED
