---
phase: 57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi
plan: 06
subsystem: frontend
tags: [propostas, assinatura-digital, icp-brasil, ui]
requires:
  - phase: 57-04
    provides: "PropostaDetalhe.pdfAssinado, assinatura {assinado, motivo, avisoCertificado}, PropostaResumo.pdfAssinado"
provides:
  - "estadoVisualAssinatura (pure display decision, tolerant of missing fields)"
  - "SeloAssinatura and BannerAssinatura components"
  - "Seal on the proposal list and the proposal screen header"
affects: [57-07]
tech-stack:
  added: []
  patterns: ["pure decision helper checked by checar-propostas-formatadores.mjs; components only render"]
key-files:
  created:
    - apps/frontend/src/app/propostas/_componentes/selo-assinatura.tsx
  modified:
    - apps/frontend/src/app/propostas/_shared/tipos.ts
    - apps/frontend/src/app/propostas/_shared/formatadores.ts
    - apps/frontend/scripts/checar-propostas-formatadores.mjs
    - apps/frontend/src/app/propostas/page.tsx
    - apps/frontend/src/app/propostas/[id]/page.tsx
key-decisions:
  - "Seal renders only when the server reports pdfAssinado === true (fallback to assinatura.assinado only when pdfAssinado is undefined)"
  - "A signed document never shows the unsigned reason; the certificate warning shows in both cases"
requirements-completed: [P57-S6]
status: complete
commits: 2
plan_head_before: 130261ae2cf38848a31480d33e58bbb10350e504
plan_head_after: 7bcd9ff
actuals:
  tokens: 4500
  tasks: 2
  commits: 2
duration: 12 min
completed: 2026-11-28
---

# Phase 57 Plan 06: Selo de assinatura na lista e no detalhe da proposta Summary

Selo "Assinado digitalmente" (pa-pill-success, bi-patch-check-fill) na lista e no cabecalho da proposta a partir de `pdfAssinado` do servidor, com aviso de vencimento do certificado (alert-warning) e motivo discreto quando o PDF nao esta assinado, decididos por uma funcao pura `estadoVisualAssinatura`.

## Tasks

| Task | Name | Commit |
|------|------|--------|
| 1 | Tipos e funcao pura estadoVisualAssinatura com casos executaveis | f76145f |
| 2 | SeloAssinatura/BannerAssinatura ligados na lista e no detalhe | 7bcd9ff |

## Accomplishments

- Types mirror the plan 04 contract (`pdfAssinado` and `assinatura` on the detail, `pdfAssinado` on the list item).
- `estadoVisualAssinatura` returns `{ assinada, aviso, informacao }`, never throws on null, strings or mistyped fields (older backend).
- 8 new `OK estadoVisualAssinatura` cases in the check script; all previous cases still pass.
- Pages extended only by additions (5 and 2 added lines, 0 removed); no route, proxy or fetch added.

## Verification

- `node apps/frontend/scripts/checar-propostas-formatadores.mjs`: exit 0 on Node 22.22.1, 8 `OK estadoVisualAssinatura` lines, no SKIP.
- `npm exec -w @orcamento/frontend -- tsc --noEmit -p tsconfig.json`: clean, run after each task.
- `next build` not run (not required by the plan). Visual confirmation is deferred to the end-of-phase UAT in plan 07.

## Deviations from Plan

None - plan executed exactly as written.

## Known Stubs

None.

## Threat Flags

None. No new network surface; T-57-20 and T-57-22 mitigated as planned (seal only on exact `true`, helper tolerant).

## Self-Check: PASSED

- selo-assinatura.tsx exists; commits f76145f and 7bcd9ff are ancestors of HEAD.
