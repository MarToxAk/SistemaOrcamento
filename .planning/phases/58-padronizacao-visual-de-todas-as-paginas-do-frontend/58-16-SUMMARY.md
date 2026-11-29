---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
plan: 16
subsystem: frontend-status
tags: [admin-shell, kanban, pa-kanban, pa-seg, d-02, d-06, d-08, d-30]
requires: ["58-08"]
provides:
  - "/status production kanban inside AdminShell (activeHref /status, title Producao) using the shared pa-kanban family"
  - "scripts/visual/status.json harness fixture (six quotes incl. long name and phone, EFI status)"
affects:
  - apps/frontend/src/app/status/page.tsx
  - apps/frontend/scripts/visual/status.json
  - .planning/phases/58-padronizacao-visual-de-todas-as-paginas-do-frontend/58-baseline-comportamento/app__status__page.tsx.json
tech-stack:
  added: []
  patterns: ["shared pa-* classes only, no style block", "RecursosBootstrap (SRI) loader"]
key-files:
  created:
    - apps/frontend/scripts/visual/status.json
  modified:
    - apps/frontend/src/app/status/page.tsx
    - .planning/phases/58-padronizacao-visual-de-todas-as-paginas-do-frontend/58-baseline-comportamento/app__status__page.tsx.json
decisions:
  - "/status stays open, no Chatwoot gate (D-16, confirmed by the user); recorded as an internal admin page (D-30)"
  - "Card action buttons use btn btn-sm btn-outline-* (all outlined, Chatwoot no longer filled green) so no filled button competes with the board"
  - "Behavior fingerprint accepted once for the removed useEmpresa call (company data now rendered by EmpresaResumo and the shell)"
status: complete
metrics:
  duration: "about 25 min"
  completed: 2026-11-29
actuals:
  tokens: 9000
  tasks: 3
  commits: 3
plan_head_before: 3d67a8bdc074818a7368381c9cd3f1f0d238afec
plan_head_after: da2b911d88212a5b9e89d4028bcf9c463f678af9
---

# Phase 58 Plan 16: /status production kanban on AdminShell Summary

The production kanban now renders inside AdminShell with the shared pa-kanban, pa-seg and pa-pill classes, the SRI Bootstrap loader and no style block, while every fetch, the payment EventSource, the localStorage banner, the PDF/Chatwoot/details links and the toast container are unchanged.

## Tasks

| Task | Name | Commit |
| ---- | ---- | ------ |
| 1 | Frame: loader, shell, topbar actions, banner, toast container | cddc007 |
| 2 | Board: filters, columns, cards, mobile tabs, pills, style block removed | dcf959c |
| 3 | Harness fixture, 400 px check, build | da2b911 |

`commits: 3` is measured from the ledger (`3d67a8b..da2b911`), before this SUMMARY commit.

## What changed

- Removed `next/script` and the four raw CDN tags; `RecursosBootstrap` renders first. Page wrapped in `AdminShell activeHref="/status" title="Producao" subtitle="Producao de Orcamentos"`.
- Topbar actions keep the three controls in the same order and with the same handlers and hrefs: "Atualizar lista" (visible text, outlined), "Contas a Receber" (now outlined secondary) and "Novo Orcamento" (now outlined secondary, no filled button).
- Gradient header band, logo and company block deleted; `EmpresaResumo` renders the company line. The "Tempo real" pill, description, `X/Y orcamento(s)` counter and EFI indicator sit in a row above the board; the EFI indicator uses `bi-check-circle` / `bi-x-circle` instead of the check and cross glyphs, and the payment toast text lost its leading emoji.
- Payment banner is `pa-empty pa-empty-sucesso` with the same text, `btn-close` and `dismissBanner`.
- Filters are a `pa-seg` group (`pa-seg-btn`, `pa-seg-btn-active`, `aria-pressed` kept). The mobile tabs are a `pa-seg` with `role="tablist"` / `role="tab"` / `aria-selected` driven by the same `activeMobileTab`.
- Board: `pa-kanban` with `pa-kanban-col pa-kanban-col-<status>`, `pa-kanban-col-title`, `-count`, `-body`, `-vazia`; cards use `pa-kanban-card` with `-header`, `-numero`, `-cliente`, `-meta`, `-total`, `-acoes` and `pa-kanban-card-destaque` for the highlight. Payment badge is a `pa-pill` (success, info, warning, secondary fallback). `d-md-none` / `d-none d-md-flex` switch kept. Long names and phones use `text-break`.
- Empty flow: `pa-empty` with the two-line copy; empty column keeps "Sem orcamentos"; error is `pa-empty pa-empty-erro`.
- `<style>` block deleted completely.

## Verification

- `checar-shell-rotas.mjs --rota=/status`: OK.
- `checar-recursos-bootstrap.mjs --arquivo=... --legado=...`: OK (no raw loader, no legacy class, no style block).
- `checar-sem-mudanca-comportamento.mjs --arquivo=app/status/page.tsx`: the only difference was `- hooks: useEmpresa x1` (the page no longer calls `useEmpresa` because the header band and logo were removed and `EmpresaResumo` renders the company data). Accepted once with `--aceitar --motivo`, recorded in the baseline `aceitos`; re-comparison prints OK. No fetch, EventSource, navigation, handler, function or state difference.
- `tsc --noEmit`: clean.
- Harness `visual-verificar.mjs --rota=/status --iniciar --modo=dev --porta=3216`: all OK at 1280 and 400 (sidebar, no horizontal scroll, no pageerror, `window.bootstrap.Toast` present).
- `npm --workspace @orcamento/frontend run build`: compiled successfully, /status prerendered.

## Planner assumption resolved (400 px screenshot)

At 400 px the page shows one column at a time. The `pa-seg` tab control wraps onto two rows (APROVADO / EM PRODUCAO on the first, PRONTO on the second) and the filter `pa-seg` wraps onto two rows. In the card, the very long customer name and the long phone text wrap inside the card without widening the board (no horizontal scroll), and the action buttons stay on their own row below the body. At 1280 px the three columns sit side by side with the same wrapping. The assumption holds.

## Deviations from Plan

None in behavior. One adjustment: the fingerprint baseline was accepted (`--aceitar`) for the removed `useEmpresa` call, since the plan expected "no difference" but replacing the header with `EmpresaResumo` necessarily drops that direct hook call.

## Known Stubs

None.

## Threat Flags

None. T-58-38 mitigated (showToast, the effects and the container id are untouched; harness asserts `window.bootstrap.Toast`). T-58-39 accepted (the emoji removal only deletes characters from the message).

## Self-Check: PASSED

- apps/frontend/src/app/status/page.tsx and apps/frontend/scripts/visual/status.json exist; commits cddc007, dcf959c, da2b911 are in the branch history.
- Temporary node_modules symlinks removed; next-env.d.ts restored; STATE.md and ROADMAP.md untouched.
