---
phase: 61-cotacao-de-precos-com-fornecedores-e-concorrentes
plan: 11
subsystem: frontend/cotacoes
status: complete
tags: [nextjs, app-router-layout, admin-shell, items-panel, athos-search]
requires: ["61-04", "61-18"]
provides:
  - "cotacoes/[id]/layout.tsx: shared frame (PasswordGate, RecursosBootstrap, AdminShell), header with number, status pill, lifecycle buttons, inline title and five-stage tab bar"
  - "cotacoes/_componentes/cotacao-contexto.tsx: CotacaoProvider and useCotacao ({ cotacao, carregando, erro, recarregar, aplicarDetalhe })"
  - "cotacoes/_shared/regras.ts: pure rules (acoesDoStatus, motivoNaoAbrir, lerQuantidadeTexto, dataCurta, rotuloLink, mensagemDoErro, rotuloOrigemResposta, formatarDocumentoTexto)"
  - "cotacoes/_shared/api.ts chamarApi and the detail types in tipos.ts"
  - "stage 1 page with ItensPainel (Athos search, avulso item, inline edits, associate/unlink)"
  - "checar-cotacoes-ui.mjs and five /cotacoes/[id]... rows in checar-shell-rotas.mjs"
affects: [61-14, 61-15, 61-20, 61-21]
key-files:
  created:
    - apps/frontend/src/app/cotacoes/_shared/regras.ts
    - apps/frontend/src/app/cotacoes/_shared/api.ts
    - apps/frontend/src/app/cotacoes/_componentes/cotacao-contexto.tsx
    - apps/frontend/src/app/cotacoes/_componentes/busca-produto-cotacao.tsx
    - apps/frontend/src/app/cotacoes/_componentes/itens-painel.tsx
    - apps/frontend/src/app/cotacoes/[id]/layout.tsx
    - apps/frontend/src/app/cotacoes/[id]/page.tsx
    - apps/frontend/scripts/checar-cotacoes-ui.mjs
  modified:
    - apps/frontend/src/app/cotacoes/_shared/tipos.ts
    - apps/frontend/scripts/checar-shell-rotas.mjs
decisions:
  - "Tab bar uses pa-seg / pa-seg-btn (main-area segmented control) instead of pa-subnav, which is styled for the dark sidebar"
  - "ItemCotacao.avulso is optional: the detail serializer omits it, the UI derives it from idprodutoAthos === null"
  - "Product search results render as a static Bootstrap list-group under the input (no absolute popup, no new CSS)"
metrics:
  tasks: 2
  completed: 2026-12-08
actuals:
  tokens: 21000
  tasks: 2
  commits: 2
plan_head_before: f2a1d517bf63606fde4d951481fbe83512a92974
plan_head_after: 1ce89736ab167b189bfd3d8e3a69a93426e524a7
---

# Phase 61 Plan 11: Cotacao detail frame and items panel Summary

Detail frame for `/cotacoes/[id]` shared by all five stages (lifecycle, status, title, tabs) plus the stage-1 items panel: Athos search shortcut, free-text avulso items, inline edits inside the cotacao only, remove, associate and unlink.

## What was built

- **Task 1** (`1789c387`): `regras.ts` is a pure no-import module covering every behavior line of the plan; `lerQuantidadeTexto` mirrors the server parser (thousands dots, 3 decimals, 9 integer digits) and keeps the text unchanged. `tipos.ts` gained the detail, item, supplier, search, suggestion and link types matching the backend serializers. `api.ts` only builds relative `/api/cotacoes` paths. The layout loads the detail, shows spinner, retry card and not-found, applies the lifecycle POST response directly, re-reads on 409, confirms Cancelar and Reabrir with `window.confirm`, disables Abrir with the reason, and edits the title with PATCH. `checar-shell-rotas.mjs` has the five `/cotacoes/[id]...` rows (layout plus each stage page).
- **Task 2** (`1ce89736`): `busca-produto-cotacao.tsx` (350 ms debounce, 2+ characters, stale responses aborted, sale price only, add and associate modes, fraction check from `permiteFracionar`), `itens-painel.tsx` (Item sem cadastro form, table with I01.. codes, Athos/Avulso pill, Athos description as support text, inline name/unit/quantity, row-level `role="alert"` errors, read-only note when status is not RASCUNHO/ABERTA) and `[id]/page.tsx` rendering only `ItensPainel`.

## Verification

- `node apps/frontend/scripts/checar-cotacoes-ui.mjs`: exit 0, 39 `OK` lines, no `FALHA`.
- `node apps/frontend/scripts/checar-shell-rotas.mjs --rota=/cotacoes` and `--rota=/cotacoes/[id]`: both `OK`.
- `checar-recursos-bootstrap.mjs` for `app/cotacoes/[id]/page.tsx` and `layout.tsx`: no `FALHA`.
- `checar-cotacoes-rotas.mjs`: no `FALHA`; `checar-pa-tokens.mjs`: no `FALHA`.
- `npx tsc --noEmit -p apps/frontend/tsconfig.json`: exit 0.
- Acceptance greps: `cotacoes/[id]` rows in the shell check >= 5; imports in `regras.ts` = 0; raw-HTML prop in layout = 0; `busca/produtos` in the search component = 1; URL literals and raw HTML in the panel = 0; cost words in the search component = 0.
- Full `checar-shell-rotas.mjs` run is expected red for the four later stage rows (respostas, concorrentes, comparacao, envio) until plans 61-14, 61-15 and 61-21.
- Human check (live search, edits persisting after reload) not executed: no running backend with Athos data in this worktree.

## Deviations from Plan

**1. [Rule 1 - Bug avoidance] Tab bar uses `pa-seg` instead of `pa-subnav`.** The `pa-subnav*` classes carry sidebar colors (light text on the dark sidebar) and would be unreadable in the main area. `pa-seg` / `pa-seg-btn` are existing Phase 58 classes designed for the content area. No new CSS.

**2. Static list instead of a floating listbox for search results.** The proposta component ships an inline `<style>` block for an absolute popup; to honor "no new CSS" the results render as a Bootstrap list-group under the input.

Notes: `node_modules` was missing; `npm ci --ignore-scripts` and `prisma:generate` were run (lockfile unchanged). The first attempt was interrupted by an API usage limit and resumed from a clean tree with only `regras.ts` written. `plan_head_before` is the worktree HEAD at the start (`f2a1d517`).

## Known Stubs

None. The suppliers panel is intentionally absent from the stage-1 page; plan 61-20 adds it. The four later stage tabs link to pages delivered by plans 61-14, 61-15 and 61-21 (404 until then).

## Threat Flags

None beyond the plan's threat model. T-61-63 (React text only, no raw HTML prop, no URL from API text, executable greps), T-61-65 (confirm for remove, cancel, reopen; buttons gated by `acoesDoStatus`, server 409 re-read), T-61-67 (PasswordGate plus admin proxy) mitigated. T-61-66 accepted (sale price only). T-61-SC: no dependency added.

## Self-Check: PASSED
