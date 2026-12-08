---
phase: 61-cotacao-de-precos-com-fornecedores-e-concorrentes
plan: 12
subsystem: backend/cotacoes
status: complete
tags: [cotacao, ultimo-preco, alertas, casamento-nfe, gtin, sugestao-fornecedores, athos-read-only]
requires: ["61-01", "61-02", "61-06", "61-09", "61-17"]
provides:
  - "Pure rules: diaBrasilia, escolherUltimo, compararComUltimo, decidirCasamento, itemCasaComLinha, palavrasCandidatas, mesclarFornecedores"
  - "CotacaoPrecosService.ultimosPrecos (last price paid + strict alerts + coverage)"
  - "CotacaoCasamentoService (casarPendentes, candidatos, vincular, sincronizarTudo)"
  - "CotacaoSugestaoService.sugerir"
  - "CotacaoPrecosController (5 admin-only routes) and filled CotacaoPrecosModule"
affects: [61-13, 61-18, frontend plans that read ultimos-precos and sugestoes-fornecedores]
tech-stack:
  added: []
  patterns: ["BigInt decimal compare at aligned scale, no float math on prices", "ladder without name matching, ambiguity short-circuit", "degrade by source with athosIndisponivel / somenteAthos flags", "NF-e notes read through select (no XML) with in-code production/cancelled/full-XML filter"]
key-files:
  created:
    - apps/backend/src/modules/cotacoes/cotacao-ultimo-preco.util.ts
    - apps/backend/src/modules/cotacoes/cotacao-ultimo-preco.util.test.ts
    - apps/backend/src/modules/cotacoes/cotacao-casamento.util.ts
    - apps/backend/src/modules/cotacoes/cotacao-casamento.util.test.ts
    - apps/backend/src/modules/cotacoes/cotacao-sugestao.util.ts
    - apps/backend/src/modules/cotacoes/cotacao-sugestao.util.test.ts
    - apps/backend/src/modules/cotacoes/cotacao-casamento.service.ts
    - apps/backend/src/modules/cotacoes/cotacao-precos.service.ts
    - apps/backend/src/modules/cotacoes/cotacao-sugestao.service.ts
    - apps/backend/src/modules/cotacoes/cotacao-precos.services.test.ts
    - apps/backend/src/modules/cotacoes/dto/cotacao-precos.dto.ts
    - apps/backend/src/modules/cotacoes/cotacao-precos.controller.ts
    - apps/backend/src/modules/cotacoes/cotacao-precos.http.test.ts
  modified:
    - apps/backend/src/modules/cotacoes/cotacao-precos.module.ts
    - apps/backend/src/modules/cotacoes/cotacao-modulos.test.ts
key-decisions:
  - "NotaEntradaItem.id is a uuid in the schema (plan 61-01), so notaEntradaItemId is a UUID, not the integer 1..2147483647 the plan text says"
  - "Matching values are ean | memoria | referencia | ambiguo | nenhum (plan wording); reprocessar also retries ambiguo lines"
  - "When Athos is down or a supplier is beyond the 40-per-run cap, an undecided line stays pending (casamento null) instead of being marked nenhum"
  - "Athos last-purchase records already carry supplier name and document (61-02), so obterFornecedores is not called"
requirements-completed: [COT-06, COT-07, COT-02]
metrics:
  tasks: 3
  completed: 2026-12-08
actuals:
  tokens: 60000
  tasks: 3
  commits: 3
plan_head_before: ca4e35609f879076931d76a73e52d2ec39dae84f
plan_head_after: 7a1c8a97c049d39256ae0269c9051f21ef03faa6
---

# Phase 61 Plan 12: Last price, alerts, NF-e matching and supplier suggestions Summary

Last price paid from the most recent of Athos and NF-e (tie goes to the NF-e), strict-greater price alerts with unit check, a GTIN / supplier-code matching ladder that never matches by name and needs operator confirmation, and ranked supplier suggestions, all read-only against Athos.

## Tasks

| Task | Commit | Result |
|------|--------|--------|
| 1 Pure rules | 857e3e9c | 3 util modules; 34 + 24 + 11 tests |
| 2 Services | 4604e0c5 | casamento, precos and sugestao services; 46 tests |
| 3 Controller, module, HTTP | 7a1c8a97 | 5 admin-only routes, module filled; 15 HTTP tests |

## What was built

- **Last price (D-08, D-21, D-22).** `diaBrasilia` converts instants to the America/Sao_Paulo calendar day (Intl with a fixed UTC-3 fallback). `escolherUltimo` picks the later day and the NF-e on a tie, keeping both sources for display. `compararComUltimo` aligns decimals in BigInt and alerts only on strictly greater, same non-empty unit; unit mismatch or missing gives `unidade_diferente` with no alert; the percentage is computed in BigInt tenths, half-up. No `Number(` in the file.
- **Matching (D-10, COT-07).** `decidirCasamento` has no name field (compile-time key check in the test). A valid GTIN with exactly one product matches; two products give `ambiguo` and skip the memory; zero falls through to the local memory (ProdutoFornecedorReferencia), then to a unique Athos reference. `itemCasaComLinha` lets a line confirmed for a different product win over a shared barcode. `palavrasCandidatas` only feeds the suggestion list.
- **Services.** `ultimosPrecos` returns per item `ultimo/athos/nfe`, `custoCadastrado` (separate label, never the last price), `precoVenda`, `semReferencia`, plus `alertas` for PENDENTE and ACEITA responses and `cobertura { nfe, somenteAthos, athosIndisponivel }`. `casarPendentes` batches one GTIN query and one reference query per supplier (max 40 per run, 300 lines default, 500 max). `candidatos` (max 20, suggestion only) and `vincular` (upsert memory, apply to every unmatched line with the same supplier document and cProd) need an item with an Athos product. `sugerir` merges Athos history and NF-e lines by normalized document and adds the registry contact and the origin (`registro | athos | sefaz`) to use with the 61-06 supplier route.
- **HTTP.** `GET :id/ultimos-precos`, `GET :id/sugestoes-fornecedores`, `GET :id/itens/:itemId/candidatos-nfe`, `POST :id/itens/:itemId/vincular-nfe`, `POST nfe-itens/sincronizar` (THROTTLE_SENSITIVE; runs `sincronizarPendentes({limite: 200})`, the ladder, then `cobertura`). `CotacaoPrecosModule` imports `CotacoesModule`, `AthosModule`, `NfseModule`.

## Verification

- `npm --prefix apps/backend run test -- cotacao --no-coverage`: 14 suites, 360 tests passed (includes the 61-01/06/09/17 suites present in this checkout).
- Per-task suites: `cotacao-ultimo-preco` 34, `cotacao-casamento.util` 24, `cotacao-sugestao.util` 11, `cotacao-precos.services` 46, `cotacao-precos.http` 15.
- `(cd apps/backend && npx tsc --noEmit -p tsconfig.json)`: no errors.
- Acceptance greps: `Number(` in the last-price util = 0; `export function decidirCasamento` = 1; `valorcustounitario` in the precos service = 0; Athos write symbols in the precos service = 0; `produtoFornecedorReferencia` in the casamento service >= 2; `NfseModule` in the module = 3; `AdminOnly` in the controller = 3; no diff on `cotacoes.module.ts` / `app.module.ts`; `package-lock.json` unchanged.

## Deviations from Plan

**1. [Rule 1 - Bug in plan] `notaEntradaItemId` is a UUID.** The plan says an integer from 1 to 2147483647, but `NotaEntradaItem.id` is `String @default(uuid())` (plan 61-01 schema and the Prisma fixture). `VincularNfeDto` uses `@IsUUID()`; ids like 0, 2147483648, text or extra fields are 400. The "highest line id" tie rule becomes the greatest id string, a stable order. Commit 7a1c8a97.

**2. [Rule 2 - Correctness] Undecided lines stay pending.** With Athos down, or for a supplier beyond the 40-per-run cap, a "nenhum" result is not a conclusion; the line keeps `casamento` null so the next run retries it. In an Athos outage only the local memory can match. `reprocessar` also retries `ambiguo` lines (not only `nenhum`). Commit 4604e0c5.

**3. [Rule 2 - Performance/Privacy] NF-e notes are read with `select`, not `include: { nota: true }`,** so the full XML of up to 3000 notes is never loaded; the production, not-cancelled and full-XML filters still run in code as planned. Commit 4604e0c5.

**4. [Interpretation] `obterFornecedores` is not called:** `UltimaCompraAthos` and `FornecedorVendeuAthos` from plan 61-02 already carry supplier name and document.

**5. [Coordinator instruction] `cotacao-modulos.test.ts` relaxed.** Plan 61-10 relaxed the reserved-module case to check only module metadata keys; the same minimal change was applied here (the controllers/providers-empty assertions removed; AppModule-registration and no-cycle assertions unchanged) so the merge resolves cleanly. Commit 7a1c8a97.

The plan-commit ledger was created with the known parent `ca4e3560` before the first commit; `commits` was measured from it (3 code commits).

## Known Stubs

None.

## Threat Flags

None beyond the plan threat model. T-61-50 (no name matching, ambiguity never auto-matches, human confirmation writes the memory), T-61-51 (BigInt strict compare, unit rule, cadastro cost separate), T-61-52 (read methods only; stubs expose no write method), T-61-53 (admin-only, log scan test, access keys never returned), T-61-54 (200 notes, 300 lines, 40 suppliers, 20 candidates, 3000 lines, THROTTLE_SENSITIVE) and T-61-55 (item looked up with the cotacao id, line must be a production note) are covered by tests.

## Self-Check: PASSED

All 15 files exist; commits 857e3e9c, 4604e0c5 and 7a1c8a97 are ancestors of HEAD.
