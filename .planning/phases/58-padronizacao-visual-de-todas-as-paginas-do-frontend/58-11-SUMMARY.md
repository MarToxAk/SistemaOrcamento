---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
plan: 11
subsystem: ui
tags: [chatwoot, propostas, proxy, frontend]

requires:
  - phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
    provides: backend POST /propostas/:id/enviar-chatwoot (58-07), conversationId prop on AcoesProposta (58-09)
provides:
  - proxy allow-list entry for POST :uuid/enviar-chatwoot
  - pure estadoEnvioChatwoot and formatarEnviadaChatwoot with executable checks
  - send button, hint, confirmation and sent-at line on the proposal page
affects: [proposal detail page]

actuals:
  tokens: 14000
  tasks: 2
  commits: 2

plan_head_before: 3d67a8bdc074818a7368381c9cd3f1f0d238afec
plan_head_after: 422acc4ef795c0569247eb23a2b35ca1a9b82bde

key-files:
  created:
    - apps/frontend/src/app/propostas/_shared/enviar-chatwoot.ts
    - apps/frontend/scripts/checar-envio-chatwoot.mjs
    - apps/frontend/scripts/visual/propostas-detalhe.json
  modified:
    - apps/frontend/src/lib/propostas-rotas.ts
    - apps/frontend/scripts/checar-propostas-rotas.mjs
    - apps/frontend/src/app/propostas/_shared/tipos.ts
    - apps/frontend/src/app/propostas/_componentes/acoes-proposta.tsx

key-decisions:
  - "Send button is rendered outside acoesDisponiveis; formatadores.ts and its 187 assertions are untouched"
  - "Enabled for ENVIADA, FECHADA and LANCANDO with PDF and a positive integer conversation id (D-24); checks ordered PDF, status, conversation"

requirements-completed: [D-17, D-24, D-26]

duration: 30min
completed: 2026-11-29
status: complete
---

# Phase 58 Plan 11: Send proposal PDF via Chatwoot (frontend) Summary

Proposal page now has an "Enviar ao cliente pelo Chatwoot" action with a D-24 state rule proven by script, a confirmation dialog, the single-flight guard, a hint line, and an "Enviada pelo Chatwoot em dd/mm/aaaa hh:mm" line (America/Sao_Paulo), all through a proxy route that admits exactly POST `:uuid/enviar-chatwoot`.

## Task Commits

1. Task 1: `79af02d` - allow-list entry, pure helpers, checks.
2. Task 2: `422acc4` - types, button/hint/confirm/sent-at line, harness fixture.

## TDD record

RED observed before the code existed: `checar-propostas-rotas.mjs` failed with `false !== true` on the new accepted case; `checar-envio-chatwoot.mjs` failed with `ERR_MODULE_NOT_FOUND`. GREEN afterwards: rotas 148 OK (was 134), envio 31 OK.

## Verification

- `checar-propostas-rotas.mjs`: exit 0, 148 OK. `checar-envio-chatwoot.mjs`: exit 0, 31 OK (includes LANCANDO enabled case).
- `checar-propostas-formatadores.mjs`: exit 0 (acoesDisponiveis untouched).
- `tsc --noEmit`: exit 0. `next build` (via `npx next build` in apps/frontend): exit 0.
- `visual-verificar.mjs --rota='/propostas/[id]' --iniciar --modo=dev`: RESULTADO OK at 1280 and 400 px; run on port 3211 (the only port allowed for this wave) instead of the 3196 in the plan; server stopped by the harness.
- Greps: button text 1, `estadoEnvioChatwoot` 2, `enviadaChatwootEm` in tipos.ts 1, `dangerouslySetInnerHTML` 0, `^import` in enviar-chatwoot.ts 0.

## Deviations from Plan

**1. [Rule 3 - Blocking] No node_modules in worktree.** Temporarily symlinked the main checkout's `node_modules` (root and apps/frontend), removed before finishing; nothing installed. `next-env.d.ts` restored.

**2. Fixture cannot show the enabled button.** The plan assumed `?chatid=999999001` would give the dev-bypass page a conversation id. Per plan 58-09 the gate takes the conversation id only from the Chatwoot postMessage, so in the harness the button renders disabled with the hint "Abra a proposta pelo Chatwoot para escolher a conversa." (confirmed in the screenshot). The enabled state and the POST body are covered by the pure-function script, not the browser harness. The fixture still answers the POST, so a send can never leave the machine. No gate change was made (out of scope).

## Known Stubs

None.

## Threat Flags

None. T-58-27 (proxy shape) mitigated by 14 new rotas cases; T-58-28 by confirm plus the existing single-flight; T-58-29 by React-text-only rendering and the zero `dangerouslySetInnerHTML` guard.

## Self-Check: PASSED

Files exist, commits 79af02d and 422acc4 are ancestors of HEAD.
