---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
plan: 13
subsystem: frontend-orcamento-lista
tags: [admin-shell, pa-components, chatwoot-gate, d-02, d-06, d-08, d-12]
requires: ["58-06", "58-08"]
provides:
  - "/orcamento (Chatwoot quote list) inside AdminShell in the valid state, pa-* components, no legacy classes or style block"
  - "scripts/visual/orcamento.json harness fixture"
affects:
  - apps/frontend/src/app/orcamento/page.tsx
  - apps/frontend/scripts/checar-recursos-bootstrap.mjs
key-files:
  created:
    - apps/frontend/scripts/visual/orcamento.json
  modified:
    - apps/frontend/src/app/orcamento/page.tsx
    - apps/frontend/scripts/checar-recursos-bootstrap.mjs
    - .planning/phases/58-padronizacao-visual-de-todas-as-paginas-do-frontend/58-baseline-comportamento/app__orcamento__page.tsx.json
decisions:
  - "Behavior baseline for /orcamento accepted a second time (--aceitar --motivo) because the only fingerprint difference is the removed useEmpresa hook call"
  - "At 1280 the table (1110 px) is wider than the card (948 px) and scrolls inside pa-table-scroll; accepted per the plan (no page-level scroll), not widened with page-local CSS"
status: complete
metrics:
  duration: "about 40 min (interrupted once by an API rate limit)"
  completed: 2026-11-29
actuals:
  tokens: 9000
  tasks: 3
  commits: 3
plan_head_before: 3d67a8bdc074818a7368381c9cd3f1f0d238afec
plan_head_after: 219f5627920d66495fc0a9992411a845502f6267
---

# Phase 58 Plan 13: /orcamento on AdminShell Summary

The Chatwoot quote list now renders in the AdminShell (only in the valid gate state) with pa-seg filter, pa-table, status pills and standard empty/loading/error states, while the gate, every fetch, the EventSource and every handler stay as they were.

## Tasks

| Task | Name | Commit |
| ---- | ---- | ------ |
| 1 | Frame: RecursosBootstrap, shell in valid state only, topbar action, toast container kept | 84a0eb7 |
| 2 | Content: pa-seg, pa-table, pills, actions, states, style block removed (plus check-script fix and baseline acceptance) | 8832aa2 |
| 3 | Harness fixture, 1280/400 verification, build | 219f562 |

`commits: 3` is measured from `3d67a8b..HEAD` before this SUMMARY commit.

## What changed

- `RecursosBootstrap` (SRI) replaces `next/script` and the four raw tags, rendered first in every state; `ChatwootGateEstado` unchanged; `AdminShell activeHref="/orcamento" title="Lista de Orçamentos"` only when `validationState === "valid"`.
- "Adicionar Orçamento" (same label, same `createQuoteHref`) moved to the topbar as `pa-btn-accent` with the plus icon; the old bottom button is gone. `EmpresaResumo` keeps CNPJ, address, phones and e-mail visible.
- `div#toast-container` kept (same id, classes, z-index) as the last child of the fragment, outside the valid condition.
- Filter is `nav.pa-seg` with `pa-seg-btn` / `pa-seg-btn-active`, same options and `onClick`; table is `pa-table` in `pa-table-scroll` with `scope="col"` on the eight headers; `STATUS_CLASS` renamed `STATUS_PILL` with the UI-SPEC mapping and `pa-pill-secondary` fallback; order/payment/approval badges are `pa-pill`; paid rows use `pa-row-pago`; client cell is `pa-td-cliente` with `text-truncate`; eye link is `pa-icon-btn` with `aria-label`; load error is `pa-empty pa-empty-erro` with `role="alert"`; loading uses `pa-spinner`; empty state shows the two-line `pa-empty` copy for both the unfiltered and filtered cases. The whole `<style>` block and `acoes-lista` are removed.

## Verification

- `checar-shell-rotas --rota=/orcamento`: OK. `checar-propostas-rotas`: exit 0. `checar-chatwoot-gate`: all OK. `tsc --noEmit`: clean. `next build`: passes.
- `checar-recursos-bootstrap --arquivo=... --legado=...` on the page: OK (no raw loader, no legacy class, no style block). Its `--autoteste` passes with the new cases.
- `checar-sem-mudanca-comportamento`: OK after acceptance (see Deviations 2).
- Harness (dev server on port 3213): `OK /orcamento` for 1280 and 400: sidebar visible/collapsed, no horizontal page scroll, no pageerror, `window.bootstrap.Toast` present; `RESULTADO OK`.
- Screenshots reviewed: at 400 px the topbar button wraps below the title and the table scrolls inside the card; at 1280 the table scrolls inside the card (Ações column needs a horizontal scroll, table 1110 px vs card 948 px).
- Grep criteria: `id="toast-container"` x1, `next/script` x0, `Adicionar Orçamento` x1, `<style>` x0, `pa-pill` x14, handler references x4.

## Deviations from Plan

**1. [Rule 1 - Bug] checar-recursos-bootstrap flagged `pa-btn-accent` as the legacy `btn-accent`.** The legacy-text scan used substring matching, so the plan's own required class failed the plan's own verification. The match is now token-bounded (`(?<![\w-])text(?![\w-])`) and the `--autoteste` gained cases (`pa-btn-accent` passes, `btn btn-accent` and `container my-5` still fail). Other pages' results are unchanged. Commit 8832aa2.

**2. [Expected fingerprint change] `useEmpresa` hook call removed.** The plan removes the page's own header (and so its `useEmpresa` call, now done by `EmpresaResumo` and `AdminShell`), which is the only fingerprint difference (`- hooks: useEmpresa x1`). Accepted with `--aceitar --motivo` in the baseline JSON (audit trail in git), as plan 58-06 did. No fetch, handler, effect or state differs.

**3. Port.** The plan's verify command names port 3202; the dispatch rules allow only port 3213, which was used. The server exited with the harness.

## Known Stubs

None.

## Threat Flags

None. T-58-32 mitigated (gate files untouched, `checar-chatwoot-gate` green, toast container id kept, harness checks `window.bootstrap.Toast`). T-58-33 accepted as planned: `showToast` innerHTML construction untouched. No package installed (T-58-SC).

## Environment notes

Temporary `node_modules` symlinks (root and apps/frontend) were used and removed; `apps/frontend/next-env.d.ts` restored; no server left running; STATE.md and ROADMAP.md untouched. The full `checar-recursos-bootstrap` scan (no `--arquivo`) still reports other pages (templates-manager, orcamento/[id], novo, status, approve) that later plans migrate; `/orcamento` is not among them.

## Self-Check: PASSED

- FOUND: apps/frontend/scripts/visual/orcamento.json, apps/frontend/src/app/orcamento/page.tsx
- FOUND commits: 84a0eb7, 8832aa2, 219f562
