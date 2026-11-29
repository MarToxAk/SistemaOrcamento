---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
plan: 09
subsystem: ui
tags: [chatwoot, gate, propostas, playwright, e2e, frontend]

requires:
  - phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
    provides: useChatwootGate with exigirOrigemPai, ChatwootGateEstado (plan 58-06)
provides:
  - /propostas and /propostas/[id] behind the Chatwoot-only gate with the strict message-source rule
  - optional conversationId prop on AcoesProposta (consumed by plan 58-11)
  - visual-gate-chatwoot.mjs (5 browser scenarios against next start)
affects: [58-11 send action]

actuals:
  tokens: 16000
  tasks: 2
  commits: 2

plan_head_before: 51fa3052d766e48ef3c31f2d1c6546f01c01fcc5
plan_head_after: 4591abc95a4bae0a54f993f6666cfc34a80e5d13

key-files:
  created:
    - apps/frontend/scripts/visual-gate-chatwoot.mjs
  modified:
    - apps/frontend/src/app/propostas/page.tsx
    - apps/frontend/src/app/propostas/[id]/page.tsx
    - apps/frontend/src/app/propostas/_componentes/acoes-proposta.tsx
    - apps/frontend/scripts/checar-chatwoot-gate.mjs

key-decisions:
  - "The conversation id for the send button comes only from the gate (Chatwoot postMessage); the URL fallback params are not used (they never worked in /orcamento, see 58-06)"
  - "Gate block returns RecursosBootstrap + ChatwootGateEstado before the AdminShell tree, so no list fetch or 'Nova proposta' button is mounted until valid"

requirements-completed: [D-16, D-22, D-29]

duration: 25min
completed: 2026-11-29
status: complete
---

# Phase 58 Plan 09: Gate /propostas behind Chatwoot Summary

/propostas and /propostas/[id] now render only the shared Chatwoot gate block until the handshake validates, using `useChatwootGate({ exigirOrigemPai: true })` (messages accepted only from `window.parent`), and a Playwright script proves it on the production build with a fake parent and fake payload.

## Accomplishments

- `propostas/page.tsx` and `propostas/[id]/page.tsx`: hook called next to existing hooks; until `validationState === "valid"` they return `<RecursosBootstrap />` + `<ChatwootGateEstado />` (same Bootstrap markup as /orcamento, D-29); the AdminShell subtree, list fetch, detail fetch and "Nova proposta" are unchanged and mounted only afterwards.
- `DetalheProposta` receives `conversationId={gate.conversationId}` and forwards it to `AcoesProposta`, whose props got an optional, still unused `conversationId?: number` (plan 58-11 will use it).
- `sugestao-cliente-chatwoot.tsx`, `cliente-painel.tsx`, `propostas-rotas.ts` untouched (byte-identical to base, asserted by the check script through `git show 788cf9a:`).
- `checar-chatwoot-gate.mjs`: 12 new static cases (strict hook call and `<ChatwootGateEstado` on both pages, no inline `postMessage(`/message listener, RecursosBootstrap before the gate block, conversationId threading, suggestion file identical to base). Total 39 OK.
- `visual-gate-chatwoot.mjs`: host-only tool (Playwright from the npx cache, SKIP when missing), Chromium `--host-resolver-rules` maps `app.test`, `parent.test`, `outro.test` to 127.0.0.1 so the hostname is not localhost; fake parent page answers both fetch-info forms with `{ event: "appContext", data: { conversation: { id: 999999001 }, contact: { id: 1 } } }`; every `/api/**` is answered from fixtures; non-local hosts are aborted except the cached Bootstrap files; server stopped in `finally`.

## Task Commits

1. Task 1: `783ed33` - gate both pages, conversationId prop, static checks.
2. Task 2: `4591abc` - browser e2e script.

## Verification

- `node apps/frontend/scripts/checar-chatwoot-gate.mjs`: all OK, exit 0.
- `checar-shell-rotas.mjs --rota=/propostas` and `--rota='/propostas/[id]'`: OK.
- `checar-propostas-chatwoot.mjs`: exit 0. `checar-sem-mudanca-comportamento.mjs`: all OK (propostas pages are not in the baseline set).
- `tsc --noEmit`: exit 0. `next build`: exit 0 (apps/frontend).
- `visual-gate-chatwoot.mjs --iniciar --porta=3195`: exit 0, five OK lines (topo, iframe-silencioso, iframe-responde, origem-estranha-rejeitada, orcamento-leniente); port 3195 closed afterwards. The lenient /orcamento scenario also shows the foreign-window mechanism works, so the rejection in scenario 4 is not vacuous. /orcamento logs 3 console errors in scenario 5 (aborted EventSource stub and similar), not failures.

## Deviations from Plan

**1. [Rule 3 - Blocking] No node_modules in the worktree.** Symlinked the main checkout's `node_modules` (root and apps/frontend) temporarily for tsc/build/e2e and removed them before finishing; no package installed. `next build` was run as `npx next build` inside apps/frontend (same script as the workspace build). `next-env.d.ts` restored.

**2. Import path.** Used the `@/components/chatwoot-gate/...` alias, matching `/orcamento/page.tsx`.

Otherwise the plan was executed as written.

## Known Stubs

None. `conversationId` on `AcoesProposta` is intentionally unused until plan 58-11.

## Threat Flags

None. T-58-23 mitigated (`exigirOrigemPai: true`, proven by `origem-estranha-rejeitada`); T-58-24 accepted as planned (client-side block only).

## Self-Check: PASSED

- visual-gate-chatwoot.mjs, both gated pages: FOUND. Commits 783ed33, 4591abc: FOUND.
- STATE.md / ROADMAP.md untouched; sugestao-cliente-chatwoot.tsx, cliente-painel.tsx, propostas-rotas.ts unchanged; next-env.d.ts not staged.
