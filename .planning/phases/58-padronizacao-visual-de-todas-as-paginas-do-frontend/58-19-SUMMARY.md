---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
plan: 19
subsystem: frontend-public-pages
tags: [public-shell, pesquisa, d-04, d-23]
requires: ["58-08", "58-10"]
provides:
  - "/pesquisa/[token] rendered inside PublicShell (560 px, survey color as corPrimaria)"
  - "apps/frontend/scripts/visual/pesquisa.json harness fixture"
affects: []
tech-stack:
  added: []
  patterns: ["PublicShell wraps a page that keeps component-scoped pesquisa-* styles and icons-only CSS"]
key-files:
  created:
    - apps/frontend/scripts/visual/pesquisa.json
  modified:
    - apps/frontend/src/app/pesquisa/[token]/pesquisa-cliente.tsx
    - .planning/phases/58-padronizacao-visual-de-todas-as-paginas-do-frontend/58-baseline-comportamento/app__pesquisa___token___pesquisa-cliente.tsx.json
decisions:
  - "Inner card element changed from <main> to <section> to avoid nested <main> landmarks (PublicShell already renders <main>); fingerprint unaffected"
metrics:
  tasks: 2
  completed: 2026-11-29
status: complete
actuals:
  tokens: 4000
  tasks: 2
  commits: 2
plan_head_before: 3d67a8bdc074818a7368381c9cd3f1f0d238afec
plan_head_after: 7aeba57eb4f8c0c7d75a29e944e5a00f74a13330
---

# Phase 58 Plan 19: Survey page on PublicShell Summary

The public satisfaction survey (/pesquisa/[token]) now renders inside PublicShell (largura 560, survey accent resolved by corAtual as corPrimaria) while keeping its icons-only CSS (D-23), its pesquisa-* component styles, all states and the unchanged responder POST.

## What changed

- `pesquisa-cliente.tsx`: imports PublicShell; root is `<PublicShell nome logoUrl corPrimaria={cor} largura={560}>` wrapping `div.pesquisa-pagina` (keeps `--pesquisa-cor` and the style block). Removed the local `Cabecalho` function/element and the CSS rules `.pesquisa-pagina` (white bg, min-height, padding, flex centering, font/color), `.pesquisa-cabecalho`, `.pesquisa-logo-tile` (+img/i), `.pesquisa-nome`. `.pesquisa-card` is now `width:100%; max-width:100%`. Header comment updated.
- `page.tsx`: untouched (SRI icons link, noindex, no-referrer, state loading); fingerprint OK.
- Baseline fingerprint recorded with `--aceitar` (motivo "D-04: cabecalho local substituido pelo PublicShell"); the only diff was the removed `Cabecalho` function.
- `visual/pesquisa.json`: rota `/pesquisa/[token]`, caminhoReal `/pesquisa/teste-token`, `exigeBootstrap:false`, no API fixtures.

## Verification

- checar-shell-rotas `/pesquisa/[token]`: OK
- checar-recursos-bootstrap (permitir-style): OK (no false positive on pa-* classes)
- checar-sem-mudanca-comportamento: component OK after --aceitar; page.tsx OK (unchanged)
- Visual harness (port 3219, dev): RESULTADO OK; no horizontal scroll and no pageerror at 1280 and 400. Screenshots inspected: gradient header with logo tile and company name, card in the shell column on desktop, card fits 400 px.
- `next build` (worktree with temporarily symlinked node_modules, removed afterwards): compiled, `/pesquisa/[token]` listed as dynamic.
- Acceptance greps: Cabecalho count 0; PublicShell count >= 2; no bootstrap.min.css in page.tsx; baseline has D-04.

## Notes

- The server page resolves state with a server-side fetch that the browser harness cannot intercept, so the harness renders the load-error state (shell, header, card, 400 px fit proven). Open-form, thank-you, already-answered and unavailable states are covered by the unchanged component code and the human UAT (D-15).
- The shell main is 560 px including 24 px side padding at >= 576 px, so the card is 512 px wide on desktop (shell behavior, not edited here).

## Deviations from Plan

**1. [Rule 1 - Bug] Nested main landmark**
- Issue: PublicShell renders `<main>`; the existing `<main className="pesquisa-card">` would nest two mains (invalid HTML).
- Fix: inner element is now `<section className="pesquisa-card">`. Fingerprint shows no extra difference.
- Commit: afe01c0

Otherwise none. The plan's harness command used `--porta=3210`; port 3219 was used per orchestrator rules.

## Known Stubs

None.

## Threat Flags

None. Metadata (noindex, no-referrer) in page.tsx untouched; no Bootstrap CSS added.

## Commits

- afe01c0: feat(58-19): wrap satisfaction survey in PublicShell
- 7aeba57: test(58-19): harness fixture for /pesquisa/[token]

## Self-Check: PASSED
