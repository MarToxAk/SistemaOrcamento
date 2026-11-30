---
phase: 261130-gzw-associar-item-avulso-da-proposta-a-produ
plan: 01
subsystem: propostas
tags: [propostas, athos, itens-avulsos, nestjs, nextjs]
status: complete
requirements: [QUICK-261130-GZW]
completed: 2026-11-30
commits: 3
plan_head_before: 8c3bc2e4979a2fe35863935044ddaeedc80fdaa1
plan_head_after: 056f7fd17d97e46dbff88bc66d4f1bf6d2f6025c
actuals:
  tokens: 40000
  tasks: 3
  commits: 3
key-files:
  created:
    - apps/backend/src/modules/propostas/propostas.vincular-produto.test.ts
  modified:
    - apps/backend/src/modules/propostas/propostas.service.ts
    - apps/backend/src/modules/propostas/dto/propostas.dto.ts
    - apps/backend/src/modules/propostas/propostas.controller.ts
    - apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts
    - apps/frontend/src/lib/propostas-rotas.ts
    - apps/frontend/scripts/checar-propostas-rotas.mjs
    - apps/frontend/src/app/propostas/_shared/tipos.ts
    - apps/frontend/src/app/propostas/_componentes/busca-produto.tsx
    - apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx
    - apps/frontend/src/app/propostas/[id]/page.tsx
decisions:
  - "Swap/undo allowed on any item with idproduto while the proposal is not launched in Athos and no launch is in progress; no flag column, no migration."
  - "Link writes only idproduto, nomeAthos and permiteFracionar (undo resets to null, null, true); no Proposta column is written."
  - "lancarNoAthos re-reads the proposal after its reservation and builds the Athos entry from the fresh items (releases the reservation with 422 LANCAR_INDISPONIVEL if an undo landed in the window)."
---

# Phase 261130-gzw Plan 01: Associar item avulso a produto do Athos Summary

Associate (or swap, or undo) an Athos product on proposal items in RASCUNHO and not-yet-launched ENVIADA proposals through `PATCH /propostas/:id/itens/:itemId/produto`, writing only the Athos link and leaving prices, totals and the emitted PDF untouched, so proposals with "por fora" items can then be launched in Athos.

## Commits

| Task | Commit | Description |
| ---- | ------ | ----------- |
| 1 | 5f923ad0 | Backend: service method, lock, DTO, route, podeAssociarProduto, launch re-read, tests |
| 2 | b16723d4 | Frontend contract: proxy allowlist, checker, type, associar mode of the product search |
| 3 | 056f7fd1 | Item table controls and page wiring |

## What was built

- Backend: `PropostasService.associarProdutoAoItem`, pure `calcularPodeAssociarProduto`, private `gravarSemLancamento` (transaction with `SELECT ... FOR UPDATE` on RASCUNHO/ENVIADA, no Athos order, no launch reservation), `AssociarProdutoItemDto` (mandatory `idproduto`: int or null), controller route, `podeAssociarProduto` in the detail. State errors (TRANSICAO_INVALIDA, JA_LANCADA_NO_ATHOS, LANCAMENTO_EM_ANDAMENTO) come before the Athos lookup; PRODUTO_INEXISTENTE and QUANTIDADE_FRACIONADA (422) after. No new error codes.
- Race hardening: `lancarNoAthos` re-reads the proposal right after its reservation, recomputes the requirements and builds the Athos entry from the fresh items.
- In-memory Prisma fake emulates the new lock query.
- Frontend: proxy accepts only PATCH on `[uuid, itens, uuid, produto]` (checker covers look-alikes); `BuscaProduto` has an `associar` mode (no quantity, products without Athos price selectable); `TabelaItens` shows Associar ao Athos / Trocar produto / Desfazer associacao driven by `podeAssociarProduto`, working in ENVIADA.

## Tests

- New suite `propostas.vincular-produto.test.ts`: 29 tests (service, refusals, race at the lock, launch re-read, PDF invariant, podeAssociarProduto, HTTP).
- Full `src/modules/propostas`: 23 suites passed, 4 skipped; 793 tests passed, 13 skipped, 0 failed. Baseline before the change (run while editing began): 22 suites passed, 764 tests passed, 13 skipped.
- `node apps/frontend/scripts/checar-propostas-rotas.mjs` passes ("Checagem das rotas de propostas concluida."); `checar-propostas-formatadores.mjs` exits 0.
- Backend `tsc --noEmit`: only the 3 pre-existing TS2550 errors (`.at` in `athos-orcamento-proposta-leitura.test.ts` x2 and `nfse.service.liberacao.test.ts`), none in touched files. Frontend `tsc --noEmit`: clean.

## PDF effect (accepted, pinned by test 9)

The stored PDF (`pdfObjectName`) is never rewritten; `obterPdf` keeps serving it, and `pdfSnapshot` holds no items. Only when the stored file is missing (fallback regeneration) does the live item list matter, and then the sole visible difference is the Codigo cell of a linked item (blank becomes the product code). Name, quantity, prices and total are identical.

## Deviations from Plan

- [Rule 3 - minor] Removed the optional `onCancelar` prop from the `associar` mode of `BuscaProduto`: the table panel has its own Cancelar button, so the prop would have been unused code.
- In the table, a failed link shows the message both inside the search block (role="alert", per the plan) and in the row error line (per the plan); this duplicates the text on screen for that case.

Otherwise the plan was executed as written.

## Known Stubs

None.

## Threat Flags

None beyond the plan's threat model (new PATCH route is covered by T-261130-gzw-01..05).

## Self-Check: PASSED

- Created/modified files exist; commits 5f923ad0, b16723d4, 056f7fd1 are ancestors of HEAD.
