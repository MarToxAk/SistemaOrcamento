---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
plan: 14
subsystem: frontend-pages
tags: [orcamento-novo, admin-shell, chatwoot-gate, pa-card, pa-table, d-02, d-08, d-10]
requires: ["58-06", "58-08"]
provides:
  - "/orcamento/novo on AdminShell (activeHref /orcamento) with pa-* components, behavior unchanged"
  - "page.module.css with the few rules that had no Bootstrap utility equivalent (--pa-* tokens only)"
  - "scripts/visual/orcamento-novo.json harness fixture"
affects:
  - apps/frontend/src/app/orcamento/novo/page.tsx
key-files:
  created:
    - apps/frontend/src/app/orcamento/novo/page.module.css
    - apps/frontend/scripts/visual/orcamento-novo.json
  modified:
    - apps/frontend/src/app/orcamento/novo/page.tsx
    - .planning/phases/58-padronizacao-visual-de-todas-as-paginas-do-frontend/58-baseline-comportamento/app__orcamento__novo__page.tsx.json
decisions:
  - "The old header band is gone: title 'Orçamento Nº <numero>' and the date go to the AdminShell title/subtitle, company data to EmpresaResumo; the unused useEmpresa() call was removed (recorded with --aceitar)"
  - "Submit button icon animations keep the pop/shake keyframes in page.module.css but inherit the button color (the old green/red icon colors were unreadable on the accent button)"
  - "The Carregar button is outlined (btn-outline-secondary) so the only pa-btn-accent is the submit action"
status: complete
metrics:
  duration: "about 30 min"
  completed: 2026-11-29
actuals:
  tokens: 12000
  tasks: 3
  commits: 3
plan_head_before: 3d67a8bdc074818a7368381c9cd3f1f0d238afec
plan_head_after: 67733a362fd0a201542281c6d4c84e577a8f8fb5
---

# Phase 58 Plan 14: /orcamento/novo on AdminShell Summary

/orcamento/novo now renders its valid state inside AdminShell with pa-card sections and a pa-table items table, its checking and invalid gate states go through the shared ChatwootGateEstado with the page's own fallback sentence, and no state, effect, fetch, handler or navigation call was touched.

## Accomplishments

- **Frame (Task 1, `ce433b3`):** `next/script` and the four raw Bootstrap tags replaced by `RecursosBootstrap` (SRI). The two inline gate blocks are now `ChatwootGateEstado` with `mensagemPadrao="Por favor, volte ao Chatwoot e clique na opção de orçamento novamente."` and `mostrarLinkStatus={false}`, so the copy is unchanged and there is still no /status link. The valid body sits in `AdminShell activeHref="/orcamento"` with `EmpresaResumo` on top.
- **Body (Task 2, `6ef591e`):** five `pa-card` blocks (Carregar orçamento existente, Dados do cliente, Condições da proposta, Itens do Orçamento, Configuração do Carimbo Personalizado). Form markup (`row g-3`, `form-control`, `form-label`, `form-select`, `invalid-feedback`, every id/value/onChange/disabled) kept. Items table is `div.pa-table-scroll > table.pa-table` with `scope="col"` and `text-break` on the description cell. Submit is `pa-btn-accent`. The two check-mark glyphs are `bi bi-check2` icons with the same text. The whole `<style>` block was deleted; the leftovers (number field width, carimbo block tints, button icon animations, the "no green valid state" rule) live in `page.module.css` with `var(--pa-*)` tokens. The `condPagamento` id stays on the select.
- **Fixture and checks (Task 3, `67733a3`):** `visual/orcamento-novo.json` (`caminhoReal` with the `nome` prefill and the `#condPagamento` anchor). The page makes no API call on mount, so `api` is empty.

## Verification

- `checar-shell-rotas.mjs --rota=/orcamento/novo`: OK. `tsc --noEmit`: clean.
- `checar-sem-mudanca-comportamento.mjs --arquivo=app/orcamento/novo/page.tsx`: OK after accepting the baseline (see Deviations). The only difference was `hooks: useEmpresa x1` removed; fetch, handlers, functions, state, navigation unchanged.
- Harness (`--iniciar --modo=dev --porta=3214`): 8 OK lines, `RESULTADO OK /orcamento/novo` (no horizontal scroll and no pageerror at 1280 and 400 px; sidebar visible at 1280, hamburger at 400). Screenshots inspected.
- `npm --workspace @orcamento/frontend run build`: green. Other check scripts exit 0 except the two repo-wide runs (`checar-recursos-bootstrap.mjs`, `checar-shell-rotas.mjs`) which still list other, not yet migrated pages; none mention /orcamento/novo.
- Grep criteria: `next/script` 0, `mostrarLinkStatus={false}` 1, fallback sentence 1, `<style>` 0, `condPagamento` 5, `pa-card"` 5.

## Deviations from Plan

**1. [Rule 3 - Blocking] Behavior fingerprint accepted for the removed `useEmpresa()` call**
- **Found during:** Task 2
- **Issue:** the header band was the only user of `useEmpresa()` in this file; once it was removed the call was dead, and the fingerprint reported `- hooks: useEmpresa x1`.
- **Fix:** removed the unused destructuring and import (AdminShell and EmpresaResumo call `useEmpresa` themselves) and recorded the pure markup move with `--aceitar --motivo=...` as the plan allows.
- **Files modified:** page.tsx, `58-baseline-comportamento/app__orcamento__novo__page.tsx.json`
- **Commit:** `6ef591e`

**2. [Rule 1 - Tooling bug, NOT fixed] `checar-recursos-bootstrap.mjs --legado` flags `pa-btn-accent`**
- **Found during:** Task 2 verify
- **Issue:** `TEXTOS_LEGADOS` contains the plain substring `btn-accent`, which also matches the required `pa-btn-accent`; the check prints `FALHA ... texto legado "btn-accent"` for any migrated page (it fails the same way on the already migrated `app/propostas/page.tsx`). No other legacy reason is reported for /orcamento/novo.
- **Not fixed here** because the script is shared tooling edited by parallel plans. Suggested fix: match `(?<!pa-)btn-accent` (or `\bbtn-accent\b` preceded by a non-`pa-` boundary).

**3. Copy added.** Card headings "Carregar orçamento existente", "Dados do cliente" and "Condições da proposta" are new (the old page had headings only for "Itens do Orçamento" and the carimbo block).

## Known Stubs

None.

## Threat Flags

None. No endpoint, auth path or trust-boundary change; the Chatwoot handshake and URL prefill effect are untouched (D-21).

## Self-Check: PASSED

- Files found: page.tsx, page.module.css, visual/orcamento-novo.json, baseline json.
- Commits found: ce433b3, 6ef591e, 67733a3 are ancestors of HEAD.
- Temporary `node_modules` symlinks removed; `next-env.d.ts` restored; port 3214 free.
