---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
plan: 17
subsystem: frontend-settings
tags: [admin-shell, pa-components, templates-manager, sri, password-gate, d-02, d-06, d-07, d-08, d-12]
requires: ["58-08"]
provides:
  - "/configuracoes/templates rendered inside AdminShell with RecursosBootstrap (SRI) in all three render branches"
  - "scripts/visual/configuracoes-templates.json harness fixture (three templates, one active, one with a very long name)"
affects:
  - apps/frontend/src/app/configuracoes/templates/templates-manager.tsx
  - apps/frontend/scripts/visual/configuracoes-templates.json
tech-stack:
  added: []
  patterns: ["inline gate kept verbatim, loader swap only", "pa-seg tablist with aria-selected", "overflow-wrap anywhere on card titles"]
key-files:
  created:
    - apps/frontend/scripts/visual/configuracoes-templates.json
  modified:
    - apps/frontend/src/app/configuracoes/templates/templates-manager.tsx
decisions:
  - "Card title gets inline style minWidth:0 + overflowWrap:anywhere so a long unbroken template name wraps without widening the card at 400 px"
  - "Empty-state secondary line rendered as a d-block small span inside pa-empty (no new class)"
status: complete
metrics:
  duration: "about 15 min"
  completed: 2026-11-29
actuals:
  tokens: 9000
  tasks: 3
  commits: 2
plan_head_before: 3d67a8bdc074818a7368381c9cd3f1f0d238afec
plan_head_after: 46724b9ce874c939c9377684d74937e603fdd577
---

# Phase 58 Plan 17: Templates manager on AdminShell Summary

The PDF template manager (/configuracoes/templates) now sits in the AdminShell with pa-* components and SRI-pinned Bootstrap, while its inline password gate logic, fetches, handlers and state are untouched.

## What changed

- `next/script` import and the `bootstrapAssets` constant (two raw CDN scripts without integrity, one the 404 icons JS) removed; `<RecursosBootstrap />` renders in the verifying, password-prompt and unlocked returns. `gateStyles`, gate markup, copy and handlers are byte-identical.
- Unlocked state: `AdminShell activeHref="/configuracoes/templates" title="Gerenciar Templates de PDF"`; "Sair" (only when a password is required) moved to the topbar `actions` with the same handler; description paragraph kept at the top of the body.
- Family tabs: `div.pa-seg` with `role="tablist"`, `role="tab"`, `aria-selected`, same onClick (clears templates, sets family).
- Gallery and upload sections: `pa-card` + `pa-card-header` + `pa-card-body`; template cards `pa-card h-100` (+ `border-success` when active); active and kind labels as `pa-pill pa-pill-success` / `pa-pill-secondary`.
- States: spinner "Carregando templates...", `pa-empty` "Nenhum template cadastrado." plus "Cadastre um template para usar nos PDFs de orçamento.", errors as `pa-empty pa-empty-erro` with `role="alert"` and the existing text.
- Upload form keeps Bootstrap `form-control` / `form-label` with the same ids; buttons keep handlers.

## Verification

- `checar-shell-rotas.mjs --rota=/configuracoes/templates`: OK
- `checar-recursos-bootstrap.mjs ... --permitir-style`: OK (no legacy class, no raw loader)
- `checar-sem-mudanca-comportamento.mjs --arquivo=app/configuracoes/templates/templates-manager.tsx`: OK (no fingerprint difference)
- `tsc --noEmit`: clean
- Visual harness at 1280 and 400 px (port 3217): all OK lines, no horizontal scroll, no pageerror; screenshots inspected (long name wraps inside its card, gallery stacks to one column at 400 px)
- `npm --workspace @orcamento/frontend run build`: green

## Deviations from Plan

Tasks 1 and 2 were applied in a single edit of the same file and committed together as one commit (the checks for both tasks were run and pass). Harness run used port 3217 instead of the plan's 3206 per the parallel-execution rule. Otherwise none - plan executed as written.

## Known Stubs

None.

## Threat Flags

None. T-58-40 (gate untouched, fingerprint clean, gate copy guards 'Verificando acesso...' = 1, handleLogout >= 2) and T-58-41 (SRI loader) mitigated.

## Self-Check: PASSED

- apps/frontend/src/app/configuracoes/templates/templates-manager.tsx: FOUND
- apps/frontend/scripts/visual/configuracoes-templates.json: FOUND
- commits a9352c1 and 46724b9: FOUND in HEAD ancestry
