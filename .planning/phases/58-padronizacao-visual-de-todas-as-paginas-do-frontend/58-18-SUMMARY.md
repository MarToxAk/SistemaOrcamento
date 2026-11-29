---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
plan: 18
subsystem: frontend
tags: [public-shell, bootstrap-sri, customer-facing, accessibility]
requires: [58-08, 58-10]
provides:
  - "Approve page on PublicShell (pa-public-btn CTA)"
  - "Public status page on PublicShell with Bootstrap Icons and accessible pill"
  - "Visual harness fixtures approve.json and status-publico.json"
affects: [apps/frontend]
tech-stack:
  added: []
  patterns: ["PublicShell + RecursosBootstrap on customer pages", "corDoTextoSobre for pill text"]
key-files:
  created:
    - apps/frontend/scripts/visual/approve.json
    - apps/frontend/scripts/visual/status-publico.json
  modified:
    - apps/frontend/src/app/orcamento/[id]/approve/page.tsx
    - apps/frontend/src/app/orcamento/[id]/status/page.tsx
decisions:
  - "STATUS_INFO stores the full Bootstrap Icons class (bi-clock, ...) and the pill renders className 'bi ' + icone, so the acceptance grep for bi- counts 8"
status: complete
commits: 3
plan_head_before: 3d67a8bdc074818a7368381c9cd3f1f0d238afec
plan_head_after: ba3fa3c58a0540ddb4780b0bfe43529cc1e8c367
actuals:
  tokens: 14000
  tasks: 3
  commits: 3
metrics:
  completed: 2026-11-29
---

# Phase 58 Plan 18: Approve and public status on PublicShell Summary

Both customer-facing quote pages (/orcamento/[id]/approve and /orcamento/[id]/status) now render inside PublicShell with SRI-pinned Bootstrap through RecursosBootstrap, with no admin navigation, no raw CDN tags, no next/script and no inline style block; every state, text, fetch and handler is unchanged.

## What changed

- **Approve page:** state blocks live in one `pa-public-card text-center`; the sage `btn-approve` became `pa-public-btn` (labels "Aprovar Orçamento" / "Aprovando..." kept); items table is `table table-sm table-borderless` at 14 px with `text-break` on the description cell; success circles use `bg-success-subtle` + `text-success`; the error state shows the headline, the next-step line and `PublicContato` ("Entre em contato:"); success / already-approved contact blocks use `PublicContato` with the default label. `EMPRESA_COR_PRIMARIA` added to the `useEmpresa()` destructuring.
- **Status page:** emoji replaced by `icone` (bi-clock, bi-send, bi-check-circle, bi-cash-coin, bi-palette, bi-box-seam, bi-check2-all, bi-x-circle); pill is `pa-public-pill` with `--pill-bg` and `--pill-texto = corDoTextoSobre(color, "#222222")`; info blocks use `bg-body-tertiary`; error state adds the next-step line and `PublicContato`; `largura={480}`.
- **Fixtures:** approve.json (idle quote with a long unbroken description, `botaoPrimario: ".pa-public-btn"`), status-publico.json (em_producao).

## Verification

- checar-shell-rotas (both routes), checar-recursos-bootstrap (both files), checar-sem-mudanca-comportamento (both files): all OK.
- Harness (dev server on port 3218): approve with `--cor-primaria=#0d6efd` and `#fae32a` printed "OK ... contraste do botao primario" at 1280 and 400 px; status OK at both widths; no horizontal scroll at 400 px, no pageerror. Screenshots reviewed: long description wraps, ink text on the yellow button, pill ink text on #e6a817.
- `npm --workspace @orcamento/frontend run build` succeeded (no useSearchParams prerender error; /orcamento/[id]/approve is dynamic, so no Suspense boundary was needed).
- Neither route appears in the checar-recursos-bootstrap raw-loader FALHA list.

## Deviations from Plan

**1. [Rule 2 - small hardening] text-break on the client name and the error alert** in both pages, so a long name or message cannot widen the page at 400 px. Markup only.

Otherwise the plan was executed as written. The orchestrator note about the 58-13 token-bounded matching did not matter: checar-recursos-bootstrap.mjs reported no false positives for pa-public-btn in either file.

## Known Stubs

None.

## Threat Flags

None. Mitigations T-58-42 (no AdminShell/PA_NAV_ITEMS), T-58-43 (SRI loader, 404 icons script gone) and T-58-44 (fingerprint check shows no fetch/handler/state change) are in place.

## Notes

- Temporary node_modules symlinks used for the harness and build were removed; apps/frontend/next-env.d.ts restored; no server left running.

## Self-Check: PASSED

- apps/frontend/scripts/visual/approve.json, status-publico.json, both page.tsx files: present.
- Commits f72fdb6, 3140765, ba3fa3c: present in HEAD history.
