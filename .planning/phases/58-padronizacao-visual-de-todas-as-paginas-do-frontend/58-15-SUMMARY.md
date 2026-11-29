---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
plan: 15
subsystem: frontend-visual
tags: [admin-shell, pa-modal, pa-pill, chatwoot-gate, markup-only, d-02, d-10]
requires: ["58-06", "58-08"]
provides:
  - "/orcamento/[id] on AdminShell with pa-* components, behavior fingerprint unchanged except the removed useEmpresa() call"
  - "scripts/visual/orcamento-detalhe.json harness fixture"
affects:
  - apps/frontend/src/app/orcamento/[id]/page.tsx
  - apps/frontend/scripts/checar-recursos-bootstrap.mjs
key-files:
  created:
    - apps/frontend/scripts/visual/orcamento-detalhe.json
  modified:
    - apps/frontend/src/app/orcamento/[id]/page.tsx
    - apps/frontend/scripts/checar-recursos-bootstrap.mjs
    - .planning/phases/58-padronizacao-visual-de-todas-as-paginas-do-frontend/58-baseline-comportamento/app__orcamento___id___page.tsx.json
decisions:
  - "Primary action of the actions card is 'Enviar ao Cliente' (pa-btn-accent); 'Visualizar PDF' and the NFS-e attach/emit buttons become Bootstrap outline buttons; 'Emitir' inside the NFS-e card is that card's own pa-btn-accent"
  - "PIX Confirmado pill uses pa-pill-success (payment confirmed), 'Aprovado pelo Cliente' uses pa-pill-info"
  - "Quote status pill maps statusKey through a module-level STATUS_PILL record (UI-SPEC mapping); unknown keys fall back to pa-pill-secondary"
status: complete
actuals:
  tokens: 12000
  tasks: 3
  commits: 4
plan_head_before: 3d67a8bdc074818a7368381c9cd3f1f0d238afec
plan_head_after: fbed2176feeab072bd36e6347599f35023686dca
duration: "about 40 min"
completed: 2026-11-29
---

# Phase 58 Plan 15: /orcamento/[id] visual migration Summary

The 1338-line quote detail page now renders inside AdminShell (activeHref `/orcamento`, title `Orçamento Nº <numero>`) with pa-card, pa-table, pa-pill and the shared pa-modal PDF viewer. Only markup and classes changed; the behavior fingerprint differs from the base only by the removed `useEmpresa()` call (recorded with `--aceitar`).

## Tasks

| Task | Commit | Result |
| ---- | ------ | ------ |
| 1 Frame: loader, gate, shell, badges, PDF modal | 9e64cc5 | `RecursosBootstrap` replaces the 4 raw tags; `ChatwootGateEstado` with `mensagemPadrao="Abra esta página pelo Chatwoot."` and no /status link; gradient header band removed, `EmpresaResumo` at the top; integration badges are `pa-pill`; PDF viewer is `pa-modal-backdrop` > `pa-modal` with `role="dialog"`, `aria-modal`, `aria-label="Visualizador de PDF"`, title "Visualização de PDF", "Nova Aba" (target blank, rel kept) and `iframe#iframe_show_document_modal` in `pa-modal-body-iframe` |
| 2 Body: cards, table, pills, buttons | a20c167 | summary / Itens / Carimbos / actions / NFS-e emission as `pa-card` (16 `pa-card*` occurrences); items table is `pa-table` in `pa-table-scroll` with `scope="col"` and `text-break` cells; status, payment and integration badges are `pa-pill`; page-level messages use `pa-empty` variants; `PagamentoIdentificado` only got class changes |
| 2b Script fix | 4a438f3 | see Deviations |
| 3 Style block, fixture, checks | fbed217 | `<style>` block deleted (no page.module.css needed); fixture added; harness and build green |

## Verification

- `checar-shell-rotas --rota='/orcamento/[id]'`: OK.
- `checar-sem-mudanca-comportamento --arquivo='app/orcamento/[id]/page.tsx'`: OK after accepting the single recorded change (below). Before accepting, the only diff line was `- hooks: useEmpresa x1`; no fetch, handler, effect, state, function or navigation difference. The handshake effect of this page (D-21) is untouched.
- `checar-recursos-bootstrap --arquivo=... --legado=...` for this page: OK (no legacy class, raw loader, `container my-5`, `btn-accent` or style block).
- Grep gates: `next/script` 0, `id="iframe_show_document_modal"` 1, `Abra esta página pelo Chatwoot.` 1, `pa-modal-backdrop` 1, `pa-card` 16, `table-bordered` 0, `<style>` 0.
- `tsc --noEmit`: clean. `next build` in apps/frontend: exit 0 (all routes compile).
- Harness `visual-verificar --rota='/orcamento/[id]' --iniciar --modo=dev --porta=3215`: OK at 1280 and 400 (sidebar visible/collapsed, no horizontal scroll, no pageerror, `bootstrap.Toast` present). Screenshots reviewed: long client name, e-mail, vendor name, item description and observation wrap at 400 px; the items table scrolls inside its card; the PDF modal was reviewed by markup only (harness does not click): shared classes give `width: min(960px, calc(100vw - 24px))`, `max-height: 90vh`, iframe filling an 80vh body.
- Other check scripts (`checar-chatwoot-gate`, `checar-pa-tokens`, behavior comparison of all 11 files) print no FALHA; remaining `checar-recursos-bootstrap` / `checar-shell-rotas` FALHA lines belong to pages owned by other plans.

## Behavior baseline change (recorded)

`app__orcamento___id___page.tsx.json` accepted with reason: the `useEmpresa()` call was removed from the page because company data is now rendered by `EmpresaResumo` and the shell. This is the pure-markup extraction the plan allows ("with the change recorded"). Nothing else in the fingerprint moved.

## Deviations from Plan

**1. [Rule 1 - Bug] Legacy scan flagged the standard `pa-btn-accent` class**
- **Found during:** Task 3 (and visible on the already-migrated /propostas page)
- **Issue:** `checar-recursos-bootstrap.mjs --legado` used `fonte.includes("btn-accent")`, so every page using the standard `pa-btn-accent` failed the legacy check, contradicting the plan's own requirement to use `pa-btn-accent`.
- **Fix:** text rules now match only when not preceded by a word character or hyphen; two self-test cases added (`btn-accent` flagged, `pa-btn-accent` not). `--autoteste` passes; /propostas and this page now pass.
- **Files modified:** apps/frontend/scripts/checar-recursos-bootstrap.mjs
- **Commit:** 4a438f3
- **Merge note:** other wave-4 plans may apply the same fix; keep either copy.

**2. [Design choice] Dropped the duplicate date from the old header**
The old gradient header showed the quote date on the right; the body already shows "Data:", so the date is no longer repeated. No data removed from the page.

**3. [Design choice] Page-level feedback blocks**
`alert alert-*` blocks for load error, send result and NFS-e result became `pa-empty` / `pa-empty-erro` / `pa-empty-sucesso` (UI-SPEC mapping); same texts. Inline form hints inside the NFS-e card keep Bootstrap `alert` markup.

## Known Stubs

None.

## Threat Flags

None. T-58-36 mitigated by the fingerprint gate (only `useEmpresa` diff, recorded). Links and iframe src are built exactly as before (T-58-37); `target="_blank"` links keep `rel="noreferrer"`. No package installed.

## Environment notes

Temporary `node_modules` symlinks (root and apps/frontend) removed; `next-env.d.ts` restored; the dev server on port 3215 exited with the harness. STATE.md and ROADMAP.md untouched.

## Self-Check: PASSED

- FOUND: apps/frontend/scripts/visual/orcamento-detalhe.json, apps/frontend/src/app/orcamento/[id]/page.tsx
- FOUND commits: 9e64cc5, a20c167, 4a438f3, fbed217
