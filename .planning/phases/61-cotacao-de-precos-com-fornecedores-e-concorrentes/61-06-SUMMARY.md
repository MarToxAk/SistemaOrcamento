---
phase: 61-cotacao-de-precos-com-fornecedores-e-concorrentes
plan: 06
subsystem: backend/cotacoes
status: complete
tags: [cotacao, items, suppliers, registry, athos-read-only, whatsapp]
requires: ["61-01", "61-02"]
provides:
  - "CotacaoItensService + interpretarQuantidade (Athos shortcut, avulso items, stable I01 codes)"
  - "FornecedorRegistroService + normalizarDocumento (own supplier registry, document as merge key)"
  - "CotacaoFornecedoresService (three-source search, per-cotacao supplier snapshot, stable F01 codes)"
  - "AdminOnly controllers and DTOs for items and suppliers (not yet registered in a module)"
affects: [61-07, 61-13, 61-18]
tech-stack:
  added: []
  patterns: ["atomic per-cotacao counters (UPDATE increment takes the row lock) for stable codes", "validators exported from the registry service and reused by the suppliers service", "read-only Athos stubs that expose only read methods"]
key-files:
  created:
    - apps/backend/src/modules/cotacoes/dto/cotacao-itens.dto.ts
    - apps/backend/src/modules/cotacoes/cotacao-itens.service.ts
    - apps/backend/src/modules/cotacoes/cotacao-itens.controller.ts
    - apps/backend/src/modules/cotacoes/cotacao-itens.service.test.ts
    - apps/backend/src/modules/cotacoes/dto/cotacao-fornecedores.dto.ts
    - apps/backend/src/modules/cotacoes/fornecedor-registro.service.ts
    - apps/backend/src/modules/cotacoes/cotacao-fornecedores.service.ts
    - apps/backend/src/modules/cotacoes/cotacao-fornecedores.controller.ts
    - apps/backend/src/modules/cotacoes/cotacao-fornecedores.service.test.ts
  modified: []
key-decisions:
  - "The normalized document (CPF 11 digits or CNPJ 14 chars, alphanumeric allowed) is the cross-source merge key; idfornecedorAthos is a detail attribute and Athos suppliers without a document stay addressable by their Athos id"
  - "An Athos or SEFAZ hit whose document or Athos id already exists in the registry is returned as the registry hit (registry has priority and carries the completed contacts), even when the search text did not match the registry name"
  - "Existing registry rows only receive operator-typed contact fields on add; Athos defaults never overwrite what the registry already remembers; new rows are seeded with the defaults"
  - "Final contact value order on the cotacao snapshot: operator input, then registry value, then source default"
  - "WhatsApp typed with a leading + or 00 and a non-55 country code is refused (normalizarTelefone alone would prefix 55 to any 11-digit number)"
requirements-completed: [COT-01, COT-03, COT-12]
metrics:
  tasks: 2
  completed: 2026-12-08
actuals:
  tokens: 29800
  tasks: 2
  commits: 2
plan_head_before: 8459e9451e5cf762a8e61e15abdc0cd1f9f52adb
plan_head_after: 92cec38b54b0268d5be8c956f044e56317c4eb09
---

# Phase 61 Plan 06: Items and Suppliers Summary

Item management (Athos search shortcut or free-text avulso, stable I01 codes, 3-decimal quantity rules, product association) and supplier management (registry, Athos and SEFAZ search merged by document, F01 codes, WhatsApp and e-mail validation), all read-only against Athos and proven with stubs that cannot write.

## Tasks

| Task | Commit | Result |
|------|--------|--------|
| 1 Items | 08ceb02f | `CotacaoItensService`, `interpretarQuantidade`, DTOs, AdminOnly controller; 54 tests |
| 2 Suppliers | 92cec38b | `FornecedorRegistroService`, `normalizarDocumento`, `CotacaoFornecedoresService`, DTOs, AdminOnly controller; 60 tests |

## What was built

- **Items (D-07, D-04).** `adicionar` takes either `idproduto` (reads `obterProdutoProposta`, copies `nomeAthos`, `nome`, unit, `permiteFracionar`, barcode; 404 `PRODUTO_INEXISTENTE` when null) or a free-text `nome` (1 to 200 chars, unit default `UN`); exactly one of the two. Code and `sequencia` come from an atomic `contadorItem` increment inside the same transaction as the create, so a removed code is never reused (remove I02, next is I04). 200-item limit, status guard (RASCUNHO or ABERTA only), item of another cotacao is 404. `atualizar` only touches nome, unidade, quantidade, observacao. `associarProduto` copies the Athos snapshot (keeps operator name, fills unit only when empty) and `null` unlinks. `buscarProdutos` returns sale price only (no cost).
- **Quantity.** `interpretarQuantidade` accepts `10`, `2,5`, `2.5`, `1.234,5`, `1.234.567`, returns canonical text with 3 decimals, rejects zero, negatives, more than 3 decimals, above 999999999.999, and text; non-integer for a non-fractional product is 422 `QUANTIDADE_FRACIONADA`.
- **Registry (D-11).** `upsertCompletando` finds by document, then Athos id, creates otherwise; on update only provided fields change (empty or null clears, omitted untouched); it never calls Athos. Missing document or Athos id on a found row is filled when nobody else uses it.
- **Suppliers.** `buscar` merges registry, Athos and SEFAZ issuers (`NotaEntrada` tipo nfe, origem `sefaz`, not cancelled, `distinct` on issuer document) de-duplicated by normalized document, max 20, `athosIndisponivel` when Athos is down. `adicionar` supports origins athos, registro, sefaz, manual; operator contacts are saved to the registry; codes F01.. from `contadorFornecedor`; 50-supplier limit; duplicate by document, registry row or Athos id is 409 `FORNECEDOR_JA_NA_COTACAO` (re-checked inside the transaction). `atualizar` edits the snapshot and the linked registry contacts. Serialization is an explicit field copy, so `linkToken` never leaves the service (only `linkAtivo`, `linkExpiraEm`).

## Verification

- `npm --prefix apps/backend run test -- cotacao-itens --no-coverage`: 54 passed.
- `npm --prefix apps/backend run test -- cotacao-fornecedores --no-coverage`: 60 passed.
- `npm --prefix apps/backend run test -- cotacao --no-coverage`: 4 suites, 143 passed (includes the 61-01 util and fixture suites).
- `(cd apps/backend && npx tsc --noEmit -p tsconfig.json)`: exit 0, no errors in this worktree (the known TS2550 `Array.prototype.at` artifact did not appear here).
- `grep -c obterProdutoProposta cotacao-itens.service.ts` = 2; `grep -c normalizarDocumento fornecedor-registro.service.ts` = 2.
- `package-lock.json` unchanged (`npm ci --ignore-scripts` only); no migration applied anywhere; no module or `cotacoes.module.ts` edit.

## Deviations from Plan

**1. [Rule 2 - Correctness] Foreign WhatsApp numbers refused.** `normalizarTelefone` looks only at digits and prefixes `55` to any 11-digit number, so `+1 202 555 0101` would have been stored as `5512025550101` and a message would reach a wrong recipient (T-61-25). `validarWhatsapp` now refuses a number that starts with `+` or `00` unless the country code is 55. `normalizarTelefone` itself (used by the pesquisa module) was not touched. Found by the plan's own invalid-WhatsApp test. Commit 92cec38b.

**2. [Interpretation] Registry hit replaces Athos or SEFAZ hit.** The plan says priority registry, athos, sefaz. A registry row that matches an Athos or SEFAZ candidate by document or Athos id is returned as the registry hit even if the typed text did not match the registry name (extra lookup by keys), so completed contacts are never hidden behind a raw Athos hit. Commit 92cec38b.

**3. [Interpretation] Athos product without unit.** When the Athos product has no unit and the operator gives none, the item unit defaults to `UN` (same default as avulso). An operator `unidade` is accepted with `idproduto` as an override.

Otherwise the plan was executed as written. `npm ci --ignore-scripts` and `prisma:generate` were run because `node_modules` was missing; the plan-commit ledger file was created with the known parent commit before the first commit.

## Known Stubs

None.

## Threat Flags

None. Both controllers are AdminOnly and not registered in any module (plan 61-18 wires them); no write path to Athos exists (services depend only on `obterProdutoProposta`, `buscarProdutosProposta`, `buscarFornecedores`, `obterFornecedores`); no dependency added.

## Self-Check: PASSED

All nine created files exist; commits 08ceb02f and 92cec38b are ancestors of HEAD.
