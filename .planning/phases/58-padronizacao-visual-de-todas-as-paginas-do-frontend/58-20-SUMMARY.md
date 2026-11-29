---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
plan: 20
subsystem: frontend-global-css-and-phase-gate
tags: [globals-css, d-08, d-14, d-15, d-30, uat]
requires: ["58-11", "58-12", "58-13", "58-14", "58-15", "58-16", "58-17", "58-18", "58-19"]
provides:
  - "apps/frontend/scripts/checar-globals-css.mjs executable gate for removed and kept selectors, body rule and non-use proof"
  - "Cleaned globals.css with the standard body rule (--font-ui, cream --bg #f9f7ed)"
  - "Corrected memory/frontend-architecture.md"
  - "Whole-phase gate results and the D-15 UAT checklist (this file)"
affects: []
tech-stack:
  added: []
  patterns: ["Selector-removal guarded by a script that scans every .ts/.tsx/.mjs under src for class-context usage"]
key-files:
  created:
    - apps/frontend/scripts/checar-globals-css.mjs
  modified:
    - apps/frontend/src/app/globals.css
    - apps/frontend/src/app/contas-receber/[idcliente]/_abas/aba-gerar-boleto.tsx
    - memory/frontend-architecture.md
decisions:
  - "Non-use proof matches class tokens only in className/classList/class=/clsx/cn lines or as a dotted selector in style text, with [\\w-] boundaries, so pa-btn-accent / pesquisa-btn-accent never count as btn-accent and the i18n key orcamento-nao-encontrado is ignored"
  - "btn-sm kept in place (not moved) to keep the diff minimal; the 900px media query keeps only the .grid rule"
metrics:
  tasks: 2
  completed: 2026-11-29
status: complete
actuals:
  tokens: 9000
  tasks: 2
  commits: 2
plan_head_before: 40c79e9dda12d6c7b2192d9fd5853d9722cf0e87
plan_head_after: 1283a5ee20283f792a8dc45b1088f64a9acf99d0
---

# Phase 58 Plan 20: globals.css cleanup, architecture note and whole-phase gate Summary

The legacy global CSS (every orcamento-* block, theme-light/dark, .shell, .hero, .btn-accent) is gone behind an executable non-use proof, the body now uses the standard --font-ui stack on the cream --bg, the last emoji is replaced, the stale /status note is corrected and the whole-phase gate is green.

## What changed

- `checar-globals-css.mjs` (new): asserts (a) no `.orcamento-*`, `.theme-light`, `.theme-dark`, `.shell`, `.hero`, `.btn-accent` selector remains (media queries included); (b) `.btn-sm .btn .btn-primary .btn-secondary .card .label .value .list .actions .grid .page` are still defined; (c) no Trebuchet / radial-gradient, body uses `font-family: var(--font-ui)` and `background: var(--bg)`, `:root` declares `--font-ui: Inter, "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif` and `--bg: #f9f7ed`; (d) none of the 157 `.ts/.tsx/.mjs` files under `apps/frontend/src` (other than globals.css) references a removed class.
- `globals.css`: 360 lines down to 97 (4 insertions, 267 deletions). Kept groups untouched; `:root` gained `--font-ui` and `--bg` changed from #f3ede1 to #f9f7ed; body lost the Trebuchet font and the two radial gradients (AdminShell still overrides the background with `--pa-bg` while mounted).
- `aba-gerar-boleto.tsx`: the "Copiado! (heavy check glyph)" label is now `<i className="bi bi-check2 me-1" />Copiado!`; handler, state and condition untouched.
- `memory/frontend-architecture.md`: `/status` is now the admin production kanban inside AdminShell (no Chatwoot gate); added `/propostas` and `/propostas/[id]`; customer routes `/orcamento/[id]/status`, `/orcamento/[id]/approve`, `/pesquisa/[token]` on PublicShell; shared component locations (admin-shell, recursos-bootstrap with re-exports at the old contas-receber paths, public-shell, chatwoot-gate) and the Chatwoot send / CSV import notes. Only that section was edited; MEMORY.md index line is still accurate and was not changed.

## Commits

| Task | Commit | Description |
|------|--------|-------------|
| 1 | 319bdb6 | globals.css gate script, cleanup, body rule, emoji |
| 2 | 1283a5e | frontend-architecture.md correction |

## TDD record (Task 1)

RED: before the CSS edit `node apps/frontend/scripts/checar-globals-css.mjs` exited 1 with 47 FALHA lines (legacy selectors present, Trebuchet, radial-gradient, no --font-ui, wrong --bg); the usage proof already printed OK (no source file used the removed classes). GREEN: after the edit it exits 0, 10 OK lines.

Acceptance greps after the edit: `orcamento-` in globals.css = 0, `Trebuchet` = 0, `font-ui` = 2, the heavy check glyph in aba-gerar-boleto.tsx = 0, `PublicShell` in the memory note = 2.

## Whole-phase gate (D-14), all run without flags in this worktree

| Command | Result |
|---------|--------|
| `checar-*.mjs` loop (16 scripts: chatwoot-gate 35 OK, csv-itens 22, envio-chatwoot 31, filtros-boletos 9, filtros-url 7, globals-css 10, notas 14, ordenacao 21, pa-tokens 33, propostas-chatwoot 27, propostas-formatadores 187, propostas-rotas 148, public-shell 26, recursos-bootstrap 2, sem-mudanca-comportamento 11, shell-rotas 21) | all PASS, no FALHA, no SKIP |
| `npm run build` in apps/frontend (next build, Next 16.2.5) | PASS, all routes listed |
| `npm run test -- src/modules/propostas` in apps/backend | PASS: 19 suites passed, 4 skipped; 730 tests passed, 13 skipped, 0 failed (the logged `entity.too.large` is an expected negative case) |
| `npm run build` in apps/backend (tsc) | PASS, exit 0 |
| `visual-verificar.mjs --todas --iniciar --modo=dev --porta=3220` | exit 0, 13 RESULTADO OK, 98 OK lines, 0 FALHA, 0 SKIP |
| `visual-gate-chatwoot.mjs --iniciar --porta=3221` (production build) | exit 0, 5 scenarios OK (topo, iframe-silencioso, iframe-responde, origem-estranha-rejeitada, orcamento-leniente), 0 FALHA; `orcamento-leniente` logged 1 console error (the lenient scenario, script treats it as pass) |
| `git diff --name-only 788cf9a -- apps/backend/src/modules/quotes apps/backend/src/modules/integrations/athos` | empty (D-03: quote flow and Athos integration untouched) |

Note: the plan's `npm --workspace @orcamento/frontend run build` was run as `npm run build` inside `apps/frontend` because the worktree uses symlinked node_modules and the workspace link would resolve to the main checkout instead of this worktree. Same script (`next build`). Same for the backend (`npm --prefix` equivalent run in apps/backend). Servers on 3220/3221 were stopped by the harnesses; the node_modules symlinks were removed and `next-env.d.ts` restored.

## Deviations from Plan

None - plan executed as written (the build invocation note above is an environment adaptation, not a behavior change).

## Deferred Issues

1. `/orcamento` URL fallback params (`conversationId`, `conversation_id`, `chatwoot_contact_id`, `contact_id`) never worked (pre-existing, `Number(null) === 0` shadowing); kept byte-for-byte per D-21 (58-06). Fix: treat a missing param as `undefined` and update the "legado preservado" case in `checar-chatwoot-gate.mjs`.
2. `/orcamento` table is wider than its card at 1280 px (1110 px vs 948 px); it scrolls inside `pa-table-scroll`, no page-level scroll (58-13).
3. The proposal send rate limit is in-memory per process: it resets on restart and is not shared across replicas (58-07, T-58-15).

## Known Stubs

None.

## Threat Flags

None. T-58-47 mitigated (script proves non-use across src, kept groups asserted, full harness run green). T-58-48 mitigated (no send performed; harnesses answer every `/api/**` call from fixtures). No package was installed.

## UAT checklist (D-15) - para o usuario executar (pt-BR)

Antes de comecar: nunca enviar nada a um cliente real. Qualquer envio de proposta deve ir somente para uma conversa interna de teste no Chatwoot.

1. Abrir cada pagina migrada diretamente no navegador (producao) e depois dentro do app do dashboard do Chatwoot: `/`, `/orcamento`, `/orcamento/novo`, `/orcamento/[id]`, `/status`, `/configuracoes/templates`, `/contas-receber`, `/cupons`. Conferir menu lateral (Producao = /status), cabecalho, tabelas sem rolagem horizontal da pagina e a fonte do corpo trocada (agora Inter, fundo creme).
2. Em celular/janela estreita (400 px): menu recolhido com hamburger, nada estourando a largura.
3. `/propostas` e `/propostas/[id]` devem ficar bloqueadas fora do Chatwoot (mensagem de acesso somente pelo Chatwoot) e abrir normalmente dentro dele.
4. Dentro de uma conversa REAL do Chatwoot, mas de teste interna: o botao "Enviar ao cliente pelo Chatwoot" fica habilitado; enviar o PDF da proposta somente para essa conversa interna de teste e conferir que chegou, uma unica vez. Nunca usar conversa de cliente real.
5. Importacao CSV de itens da proposta: baixar o modelo CSV, importar um arquivo de teste e conferir os itens; clicar em "Copiar instrucao para IA" dentro do iframe do Chatwoot e colar em um campo de texto para confirmar a copia (se o clipboard direto for bloqueado no iframe, deve funcionar o plano alternativo).
6. `/status` continua abrindo fora do Chatwoot (sem trava).
7. Paginas do cliente com a cor da empresa e sem menu administrativo: `/orcamento/[id]/approve`, `/orcamento/[id]/status`, `/pesquisa/[token]` (testar com um orcamento/pesquisa de teste; conferir contraste do botao primario com cor clara e escura).
8. Contas a receber: aba "Gerar boleto", copiar linha digitavel e ver o rotulo "Copiado!" com o icone de check (sem emoji).
9. Conferir que os links antigos de `contas-receber` e as duas rotas que apenas redirecionam continuam funcionando.
10. Revisar o risco residual T-58-15 (quem tem a chave interna pode escolher uma conversa existente) e decidir se aceita.

## Self-Check: PASSED

- FOUND: apps/frontend/scripts/checar-globals-css.mjs
- FOUND: apps/frontend/src/app/globals.css (cleaned)
- FOUND: memory/frontend-architecture.md (PublicShell mentioned)
- FOUND commits 319bdb6 and 1283a5e (ancestors of HEAD)
