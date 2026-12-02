---
phase: 59-contas-a-receber-notas-fiscais-vinculadas-nf-e-athos-nfs-e
plan: 04
subsystem: frontend / contas-receber notas fiscais
tags: [nfe, notas, frontend, numero-filter, xml-proxy, truncation]
requires: [59-01, 59-02]
provides:
  - lerNumeroNota, normalizarRespostaNotas, textosTruncado, situacaoVisualNfe (pure helpers in notas-util.ts)
  - Next proxy GET /api/cobranca/nfe/[idnota]/xml (admin-protected)
  - numero whitelisted in /api/cobranca/notas proxy
  - final NF-e table in NotasFiscais (seals, titles, Boleto from origem, XML pill, PDF/XML/ZIP by idnota)
  - Nº da Nota filter on the notes page and number search in the client tab
affects: [59-05]
tech-stack:
  added: []
  patterns: [pure helpers importable by Node, debounced URL filter, per-kind truncation banners]
key-files:
  created:
    - apps/frontend/src/app/api/cobranca/nfe/[idnota]/xml/route.ts
  modified:
    - apps/frontend/src/app/contas-receber/_shared/notas-util.ts
    - apps/frontend/src/app/api/cobranca/notas/route.ts
    - apps/frontend/scripts/checar-notas.mjs
    - apps/frontend/src/app/contas-receber/_componentes/notas-fiscais.tsx
    - apps/frontend/src/app/contas-receber/notas/page.tsx
    - apps/frontend/src/app/contas-receber/[idcliente]/_abas/aba-notas.tsx
    - apps/frontend/src/app/contas-receber/[idcliente]/_abas/compartilhado.tsx
decisions:
  - "NF-e ZIP button stays always enabled (backend lists missing files in LEIA-ME); PDF and XML are disabled when the note has no XML (Athos flag or a 404 in the session)."
  - "Client tab number search applies on Buscar/Enter (local state), not on URL; the notes page keeps the number in the URL param numero with a 300 ms debounce, and text that is not 1-15 digits never reaches the URL."
  - "Proxy api/athos/clientes/[idcliente]/notas-fiscais and its backend endpoint are kept; only the UI stopped using them."
status: complete
commits: 3
plan_head_before: 4c2526d8959334619409b64fdcd7d853d58e4f21
plan_head_after: 91188567
actuals:
  tokens: 14000
  tasks: 3
  commits: 3
---

# Phase 59 Plan 04: Notes screens on the note-first backend Summary

Final NF-e table with Cancelada, Vinculada por Título and XML Indisponível pills, titles, Boleto derived from `origem`, PDF/XML/ZIP by idnota, an exact "Nº da Nota" server-side filter on the notes page and client tab, per-kind truncation banners, and the dead "Notas Fiscais Athos" section removed from the client Notas tab.

## Tasks

| Task | Name | Commit |
| ---- | ---- | ------ |
| 1 | Pure helpers with checks, numero in list proxy, NF-e XML proxy | e3c1c4fb |
| 2 | Final NF-e table and filters in NotasFiscais | f08e3c13 |
| 3 | Nº da Nota filter on notes page and unified list in the client tab | 91188567 |

## Verification

- `node apps/frontend/scripts/checar-notas.mjs`: exit 0, 20 OK cases (RED confirmed before the helpers existed; only a Node MODULE_TYPELESS warning, pre-existing).
- `npx tsc --noEmit -p apps/frontend/tsconfig.json`: exit 0 after each task.
- `npm --workspace @orcamento/frontend run build`: exit 0 (no "Failed to compile" / "Type error"); `next-env.d.ts` change reverted, not committed.
- Grep gates: TEXTO_TRUNCADO=0, "NF-e dos Boletos"=0, "Vinculada por Título"=1, normalizarRespostaNotas=2, `origem === "boleto"`=1, rotuloModeloNota=2, pdf:nfse=2, "Notas Fiscais Athos"=0, `api/athos/clientes` in aba-notas=0, NotaFiscalAthos refs=0, filtro-notas-numero=2, `numero={`=1; Athos per-client notes proxy file still present; notas-util.ts has no imports.
- Not run: manual smoke against a live stack (the Athos production must not be accessed); the visual behavior of the new columns is unverified in a browser.

## Deviations from Plan

None - plan executed as written. Minor: the ESLint check was not available (the frontend has no eslint.config), so only tsc and the production build were used as static gates.

## Known Stubs

None.

## Threat Flags

None. The new XML proxy follows the DANFE proxy: admin session check (401), idnota validated as 1-10 digits (400), 404 body repassed unchanged, 502 on network failure; `numero` is forwarded only when it matches 1-15 digits (T-59-17, T-59-18 mitigated).

## Self-Check: PASSED

- Files created/modified exist (xml/route.ts, notas-util.ts, notas-fiscais.tsx, page.tsx, aba-notas.tsx) and commits e3c1c4fb, f08e3c13, 91188567 are ancestors of HEAD.
