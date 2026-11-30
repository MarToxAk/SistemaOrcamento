---
phase: 261130-fur-botao-excluir-na-lista-de-propostas-so-r
plan: 01
subsystem: propostas
tags: [propostas, delete, nestjs, nextjs-proxy]
requires: []
provides:
  - "DELETE /api/propostas/:id (only RASCUNHO or CANCELADA, unsigned, no Athos launch)"
  - "Excluir button on /propostas"
affects: [propostas list page, propostas Next proxy allowlist]
key-files:
  created:
    - apps/backend/src/modules/propostas/propostas.excluir.test.ts
    - apps/backend/src/modules/propostas/propostas.excluir.http.test.ts
  modified:
    - apps/backend/src/modules/propostas/propostas.errors.ts
    - apps/backend/src/modules/propostas/propostas.service.ts
    - apps/backend/src/modules/propostas/propostas.controller.ts
    - apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts
    - apps/frontend/src/lib/propostas-rotas.ts
    - apps/frontend/scripts/checar-propostas-rotas.mjs
    - apps/frontend/src/app/propostas/page.tsx
    - apps/frontend/src/app/propostas/lista.module.css
decisions:
  - "Deletion enforced in the backend with a conditional deleteMany (where repeats the state read); UI only hides the button."
  - "DELETE on a lone uuid is open with the internal key only (exigeAdmin false), like PATCH :id/status."
status: complete
commits: 3
plan_head_before: 62bbb01389ab4018bd364bb8126534b2f4fabbaa
plan_head_after: 7f8f54985700ca54faabc9c5c231c40643a271a0
actuals:
  tokens: 14000
  tasks: 3
  commits: 3
---

# Phase 261130-fur Plan 01: Excluir button on proposals list Summary

Backend-enforced deletion of RASCUNHO or CANCELADA unsigned proposals (conditional `deleteMany`, 409 EXCLUSAO_NAO_PERMITIDA / LANCAMENTO_EM_ANDAMENTO / TRANSICAO_INVALIDA), a DELETE route plus Next proxy allowlist for a lone uuid, and a red Excluir button on /propostas that also works in the narrow card layout.

## Tasks

| Task | Name | Commit |
| ---- | ---- | ------ |
| 1 | PropostasService.excluir + EXCLUSAO_NAO_PERMITIDA + fake deleteMany + service tests (RED then GREEN) | e5e8b5c5 |
| 2 | @Delete(":id") route, HTTP tests, proxy allowlist and executable route checker | c8f80d9d |
| 3 | Excluir button (confirm, error banner, reload / step back a page) and CSS | 7f8f5498 |

## Verification

- `npm --prefix apps/backend run test -- src/modules/propostas`: 22 suites passed, 4 skipped, 764 tests passed (baseline 20 / 4 / 745; +2 suites, +19 tests, zero failures).
- `node apps/frontend/scripts/checar-propostas-rotas.mjs`: finishes with "Checagem das rotas de propostas concluida."; DELETE on a lone uuid accepted and non-admin; DELETE on uuid/status, uuid/itens, config, produtos still refused.
- Frontend `tsc --noEmit`: exit 0.
- Backend `tsc --noEmit`: no errors in any touched file (see deferred item).

## Deviations from Plan

None in the implementation: executed as the reference design R1-R7.

### Deferred Issues

- Backend `tsc --noEmit` exits 2 in this worktree because of 3 pre-existing TS2550 errors (`Array.prototype.at` with the lib target) in files this plan did not touch: `apps/backend/src/modules/integrations/athos/athos-orcamento-proposta-leitura.test.ts` (lines 113, 116) and `apps/backend/src/modules/integrations/nfse/nfse.service.liberacao.test.ts` (line 221). Out of scope; not fixed. All other output of tsc is clean.

## Known Stubs

None.

## Threat Flags

None. The new DELETE route is covered by T-261130-fur-01..03 of the plan (backend rules, conditional delete, guard/pipe/throttle, proxy allowlist).

## Self-Check: PASSED

- Created and modified files exist; commits e5e8b5c5, c8f80d9d, 7f8f5498 are ancestors of HEAD.
- Nothing was pushed; unrelated local modifications were not staged.
