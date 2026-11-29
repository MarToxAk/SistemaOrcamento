---
phase: 57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi
plan: 04
subsystem: propostas
tags: [pades, icp-brasil, pdfAssinado, detalhe, listagem, fail-closed, retry-on-download]

requires:
  - phase: 57-02
    provides: PropostasPdfService.estadoAssinatura() / EstadoAssinaturaServidor, gerarOficial returning assinado, fail-closed 503
  - phase: 57-03
    provides: Proposta.pdfAssinado column (Prisma client field) and fake default
provides:
  - pdfAssinado persisted at the three PDF-storing points (gerar, obterPdf regeneration, finalizarLancamento legacy recovery)
  - gerar aviso carrying the fixed PDF_INDISPONIVEL message when signing fails (proposta stays ENVIADA, PDF not stored)
  - calcularAssinaturaDetalhe (closed reason table computed on read) and PropostaDetalhe.pdfAssinado / assinatura {assinado, motivo, avisoCertificado}
  - PropostaResumo.pdfAssinado
affects: [57-06, 57-07]

actuals:
  tokens: 14000
  tasks: 2
  commits: 2
plan_head_before: 7e0a713bba8bd63bedaf892afba8f583832a4ab4
plan_head_after: 6e8f5ba6faa2aad565a53a96dd78f4f625e63ff9
commits: 2

tech-stack:
  added: []
  patterns:
    - "Reason text computed on every read from the live server state, never stored (D-14)"
    - "Detail read wrapped in a total try/catch around estadoAssinatura(): signature config can never fail a read"
    - "Only the fixed getResponse().mensagem of a PropostaError is appended to user-facing avisos"

key-files:
  created: []
  modified:
    - apps/backend/src/modules/propostas/propostas.service.ts
    - apps/backend/src/modules/propostas/propostas.gerar.test.ts
    - apps/backend/src/modules/propostas/propostas.ciclo.test.ts
    - apps/backend/src/modules/propostas/propostas.lancamento.test.ts
    - apps/backend/src/modules/propostas/propostas.service.test.ts

key-decisions:
  - "pdfAssinado = (gerarOficial result .assinado === true); a result without the field (older mocks) stores false"
  - "obterPdf and gerar never fall back to an unsigned PDF: the 503 propagates (obterPdf) or is reported in the aviso (gerar), nothing is stored, the next download regenerates and signs"
  - "'Emitted' in calcularAssinaturaDetalhe uses the same predicate as obterPdf (status in STATUS_COM_PDF and numeroProposta or idorcamentoAthos present), so legacy Fase 55 propostas are explained too"
  - "avisoCertificado is exposed only when the server state is ativa"

patterns-established:
  - "Frontend (plan 06) reads assinatura.motivo / avisoCertificado as ready-to-display pt-BR text"

requirements-completed: [P57-S2, P57-S4, P57-S5, P57-S6]

coverage:
  - id: D1
    description: "pdfAssinado persisted from gerarOficial's result at gerar, obterPdf regeneration and finalizarLancamento (true, absent -> false)"
    requirement: "P57-S4"
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.gerar.test.ts#(h2); propostas.ciclo.test.ts#regeneracao grava pdfAssinado true; propostas.lancamento.test.ts#recuperar grava pdfAssinado true"
        status: pass
    human_judgment: false
  - id: D2
    description: "D-08: signing failure leaves proposta ENVIADA with number consumed, PDF not stored, aviso with fixed message, no Athos call; download retries and records pdfAssinado true"
    requirement: "P57-S5"
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.gerar.test.ts#(h3), (h4); propostas.ciclo.test.ts#falha de assinatura no download"
        status: pass
    human_judgment: false
  - id: D3
    description: "D-07: stored legacy unsigned file is served as is, without re-signing"
    requirement: "P57-S2"
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.ciclo.test.ts#arquivo guardado existente e servido como esta"
        status: pass
    human_judgment: false
  - id: D4
    description: "Detail exposes pdfAssinado and assinatura {assinado, motivo, avisoCertificado} with the closed reason table; list exposes pdfAssinado; reading never fails or leaks (no PEM, no pdfSnapshot)"
    requirement: "P57-S6"
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.service.test.ts#calcularAssinaturaDetalhe; #PropostasService.obter e listar - assinatura digital"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-11-28
status: complete
---

# Phase 57 Plan 04: Cycle wiring of pdfAssinado, D-08 failure rule and signature state in detail/list Summary

**`pdfAssinado` is now recorded wherever the official PDF is stored, a signing failure leaves the proposta emitted with a clear aviso and no stored file (the next download retries), and the detail/list expose the signed seal plus a reason computed on every read from the live server state.**

## Accomplishments

- `gerar`, `obterPdf` (regeneration) and `finalizarLancamento` (legacy recovery) destructure `assinado` from `gerarOficial` and write `pdfAssinado: assinado === true` in the same update as `pdfObjectName`. `lancarNoAthos` still does not call `gerarOficial`.
- `obterPdf`: stored file (signed or not) is served without re-signing; when regeneration rejects (503), the `PropostaError` propagates and nothing is written, so the next call regenerates and signs again.
- `gerar` tail: for a `PropostaError` `PDF_INDISPONIVEL` the fixed `getResponse().mensagem` is appended to the aviso (still contains "P-NNNN" and the "pode ser baixado novamente mais tarde" sentence); any other error keeps the generic aviso and its text is never included.
- `calcularAssinaturaDetalhe(p, estado)` (exported, pure) implements the closed table; exported fixed sentences `MOTIVO_PDF_AINDA_NAO_GERADO` (D-08) and `MOTIVO_EMITIDA_ANTES_DA_ASSINATURA` (D-07). `montarDetalhe(p, estado = null)` adds `pdfAssinado` and `assinatura`; `obter` passes the state obtained through a private try/catch wrapper (`estadoAssinaturaSeguro`) that returns null on any failure. `criarRascunho`/`duplicar` call `montarDetalhe` without state; `listar` adds `pdfAssinado` and never calls `estadoAssinatura`.

## Verification

| Command | Result |
|---|---|
| `npm --prefix apps/backend run test -- src/modules/propostas/propostas.gerar.test.ts .../propostas.ciclo.test.ts .../propostas.lancamento.test.ts .../propostas.service.test.ts` | 164 passed (after task 1) |
| `npm --prefix apps/backend run test -- src/modules/propostas/propostas.service.test.ts` | 114 passed |
| `npm --prefix apps/backend run test -- src/modules/propostas` | 686 passed, 13 skipped (smokes without flag), 0 failed |
| `npm exec -w @orcamento/backend -- tsc -p tsconfig.json --noEmit` | exit 0, no errors |
| `npm exec -w @orcamento/backend -- tsc -p tsconfig.build.json --noEmit` | exit 0, no errors |
| `grep -c pdfAssinado propostas.service.ts` | 9 (>= 3); `grep -c calcularAssinaturaDetalhe` = 2 (>= 2) |

## Deviations from Plan

### Auto-fixed Issues

None - plan executed as written, with one interpretation noted:

- The plan text says a proposta is "not emitted" when status is not in `STATUS_COM_PDF` "or no numero". I used the same predicate as `obterPdf` (`numeroProposta` OR `idorcamentoAthos`), so legacy Fase 55 propostas (no own number, with an Athos orcamento) are classified as emitted. Covered by a table row.

### Environment notes (not deviations)

- The worktree had no `node_modules`; created untracked symlinks `node_modules` and `apps/backend/node_modules` to the shared checkout (never staged, `git add` always per file). No `prisma generate` was run (shared client already has `pdfAssinado`).
- The ledger file under `.git/worktrees/...` cannot be written by the tool in this environment; the base for `commits:` was measured against the dispatch SHA `7e0a713` (`git rev-list --count 7e0a713..HEAD` = 2).
- A SyntaxError-looking `entity.too.large` log in the propostas suite output is an expected assertion of an existing test (body-size limit), not a failure.

## Authentication Gates

None.

## Known Stubs

None.

## Threat Flags

None. No new endpoint, auth path or file access. T-57-13..T-57-15 mitigated and covered by tests: no unsigned fallback (gerar h3, ciclo 503 case), reason text only from the closed vocabulary or fixed sentences, serialized detail asserted free of `-----BEGIN` and `pdfSnapshot`, a non-PropostaError text (including a fake PEM marker) never reaches the aviso.

## Next Phase Readiness

Plan 06 (frontend) can consume `PropostaDetalhe.pdfAssinado`, `PropostaDetalhe.assinatura {assinado, motivo, avisoCertificado}` and `PropostaResumo.pdfAssinado`; the `gerar` response `aviso` already carries the fixed failure reason.

## Self-Check: PASSED

- FOUND: apps/backend/src/modules/propostas/propostas.service.ts (calcularAssinaturaDetalhe, pdfAssinado x9)
- FOUND: commits b8893be and 6e8f5ba (ancestors of HEAD)
- STATE.md and ROADMAP.md not modified (orchestrator owns them).
