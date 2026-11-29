---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
plan: 06
subsystem: ui
tags: [chatwoot, gate, hook, postmessage, refactor, frontend]

requires:
  - phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
    provides: checar-sem-mudanca-comportamento baselines (plan 58-01)
provides:
  - chatwoot-gate-logica.ts (pure gate rules, no imports)
  - useChatwootGate hook with exigirOrigemPai option (D-22)
  - ChatwootGateEstado presentational component (D-29)
  - checar-chatwoot-gate.mjs (27 executable cases)
affects: [58-09 propostas gate, 58-13 orcamento visual migration]

actuals:
  tokens: 14500
  tasks: 3
  commits: 3

plan_head_before: 61b575a061fb5dfb5c4bb2202c070a631954668d
plan_head_after: e31d5e9a35fa1cccfb788c6390c4b3553a94d9e0

tech-stack:
  added: []
  patterns:
    - "Pure strip-friendly .ts logic module + thin hook + presentational component, covered by a node .mjs check"

key-files:
  created:
    - apps/frontend/src/components/chatwoot-gate/chatwoot-gate-logica.ts
    - apps/frontend/src/components/chatwoot-gate/use-chatwoot-gate.ts
    - apps/frontend/src/components/chatwoot-gate/chatwoot-gate-estado.tsx
    - apps/frontend/scripts/checar-chatwoot-gate.mjs
  modified:
    - apps/frontend/src/app/orcamento/page.tsx
    - .planning/phases/58-padronizacao-visual-de-todas-as-paginas-do-frontend/58-baseline-comportamento/app__orcamento__page.tsx.json

key-decisions:
  - "The legacy URL-id evaluation of /orcamento is preserved exactly, including its latent shadowing quirk (see Deviations and Deferred Issues)"
  - "extrairContextoDaMensagem returns null only when payload is invalid or no id is positive; a positive contact id without a positive conversation id is still delivered, as in the old handler"

requirements-completed: [D-16, D-21, D-22, D-29]

duration: 20min
completed: 2026-11-29
status: complete
---

# Phase 58 Plan 06: Shared Chatwoot gate Summary

The /orcamento Chatwoot handshake, its four state variables and its two gate markup blocks now live in a shared, tested module (`useChatwootGate` + `ChatwootGateEstado` + pure logic), with a strict-origin option for /propostas (58-09) and unchanged runtime behavior on /orcamento.

## Accomplishments

- `chatwoot-gate-logica.ts`: pure module (0 imports, no enums) with the timer constants (1200/3500), the exact pt-BR messages, the four payload helpers moved verbatim, `ehAmbienteDeDesenvolvimento`, `contextoDaUrl`, `extrairContextoDaMensagem`, `decidirEstadoNoTimeout`, `aceitaMensagem`.
- `use-chatwoot-gate.ts`: the effect moved verbatim (dev bypass, URL ids, message handler, two `fetch-info` postMessage calls with target `"*"`, retry and validation timers, same cleanup) plus `exigirOrigemPai` (default false = today's lenient behavior; true = only `event.source === window.parent`).
- `chatwoot-gate-estado.tsx`: the same two Bootstrap blocks (spinner and "Acesso Restrito"), with `mensagemPadrao` and `mostrarLinkStatus` props so novo and [id] can reuse it later with their own copy.
- `/orcamento/page.tsx`: -173/+4 lines; effect order unchanged (EventSource, `useChatwootGate()`, fetch). Only this file changed under `apps/frontend/src/app/orcamento` (novo and [id] untouched).
- `checar-chatwoot-gate.mjs`: 27 OK cases (22 pure-logic, 5 static equivalence checks on page, hook and logic file).
- Baseline `app__orcamento__page.tsx.json` updated through `--aceitar --motivo="D-21: ..."`; re-comparison prints OK.

## Task Commits

1. Task 1 (RED then GREEN): `df0aa91` - pure logic and executable cases. RED observed: the script failed with `ERR_MODULE_NOT_FOUND` for `chatwoot-gate-logica.ts` before the module existed.
2. Task 2: `7b0ad71` - hook and component (`tsc --noEmit` clean).
3. Task 3: `e31d5e9` - /orcamento switched, static cases, baseline accepted.

## Verification

- `node apps/frontend/scripts/checar-chatwoot-gate.mjs`: 27 OK, exit 0.
- `node apps/frontend/scripts/checar-sem-mudanca-comportamento.mjs --arquivo=app/orcamento/page.tsx`: OK after `--aceitar`.
- `tsc --noEmit` in apps/frontend: exit 0. `next build` in apps/frontend: exit 0 (all routes compiled; `/orcamento` static).
- Reviewed baseline diff before accepting: `useEffect x3->x2`, `useState x10->x6`, `useChatwootGate +1`, removed functions (`parseMaybeNumber`, `parseObjectMaybe`, `parseIncomingMessagePayload`, `normalizeChatwootPayload`, plus `handleMessage` and `requestChatwootInfo`, which were declared inside the moved effect), removed state names (`validationState`, `validationMessage`, `conversationId`, `chatwootContactId`). No difference in `fetch`, `handlers`, `eventSource` or `navegacao`.

## Deviations from Plan

**1. [Rule 1 - Bug, deliberately NOT fixed] Plan examples for URL ids contradict the verbatim logic**
- **Found during:** Task 1
- **Issue:** the plan's behavior bullet expects `contextoDaUrl("?chatid=12&contact_id=7")` to return `{ conversationId: 12, chatwootContactId: 7 }` and the fallbacks `conversationId`/`conversation_id`/`chatwoot_contact_id`/`contact_id` to be honored. The original effect does `parseMaybeNumber(params.get("chatid")) ?? parseMaybeNumber(params.get("conversationId")) ?? ...`; `Number(null)` is `0` (finite), so a missing `chatid` yields `0`, never `undefined`, and the `??` chain never reaches the fallbacks. In production only `chatid` and `chatwootContactId` have ever had an effect.
- **Decision:** D-21 and the must-have "behavior of /orcamento is equivalent" win over the example. `contextoDaUrl` keeps the original expression verbatim, and the check script documents the preserved quirk (`URL: legado preservado ...`). Making the fallbacks work would silently change which contact filters the /orcamento list in production, which is outside a refactor.
- **Files:** chatwoot-gate-logica.ts, checar-chatwoot-gate.mjs
- **Commit:** df0aa91

**2. [Rule 1 - Clarification] `extrairContextoDaMensagem` null rule**
- The old handler set a positive contact id even when the conversation id was not positive. The function therefore returns `null` only when the payload is invalid or neither id is positive, and otherwise returns each id as positive-or-undefined. Added a check case for it.

**3. [Rule 3 - Blocking] Worktree has no node_modules**
- Temporarily symlinked the main checkout's `node_modules` (root and apps/frontend) to run `tsc` and `next build`; both symlinks removed before finishing. No package installed. `next-env.d.ts` restored with `git checkout -- apps/frontend/next-env.d.ts`. The plan's `npm --workspace @orcamento/frontend run build` was run as `next build` inside `apps/frontend` (same script).

The plan's static-equivalence wording (`numbers 1200 and 3500 as timer delays` absent from the page) was implemented as: no `window.setTimeout` and no `1200` in the page; `3500` legitimately remains in the page for the Bootstrap toast delay (`showToast`), unrelated to the gate.

## Deferred Issues

- **/orcamento URL fallbacks never apply (pre-existing).** `contextoDaUrl` and the original effect ignore `conversationId`, `conversation_id`, `chatwoot_contact_id` and `contact_id` because `Number(null) === 0` shadows them. Fix when a plan wants it: treat a missing param as `undefined` (`params.get(x) === null ? undefined : parseMaybeNumber(...)`) and update the "legado preservado" case in `checar-chatwoot-gate.mjs`. Not done here to keep D-21 byte-for-byte behavior. Plan 58-09 (/propostas) should not rely on those fallbacks.

## Known Stubs

None.

## Threat Flags

None. No new network surface; the hook only listens for window messages and posts the same non-secret `fetch-info` request as before. T-58-12 mitigation (`aceitaMensagem` + `exigirOrigemPai`) is implemented and covered by the check; /orcamento keeps the lenient rule as D-21 requires.

## Self-Check: PASSED

- chatwoot-gate-logica.ts, use-chatwoot-gate.ts, chatwoot-gate-estado.tsx, checar-chatwoot-gate.mjs: FOUND
- Commits df0aa91, 7b0ad71, e31d5e9: FOUND
- `grep -c "^import"` on the logic module: 0; baseline JSON mentions D-21; novo and [id] untouched; STATE.md and ROADMAP.md untouched; no node_modules symlinks left.
