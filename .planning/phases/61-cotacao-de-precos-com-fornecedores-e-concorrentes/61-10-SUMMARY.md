---
phase: 61-cotacao-de-precos-com-fornecedores-e-concorrentes
plan: 10
subsystem: backend/cotacoes
status: complete
tags: [nestjs, bigint-money, comparison, purchase-order, admin-only, sequence-numbering, row-lock]
requires: ["61-01", "61-03", "61-06", "61-17"]
provides:
  - "Exact BigInt money utils (totalLinhaCentavos half-up per line, BRL formatting)"
  - "compararCotacao: coverage, comparability, tie-breaks, optimized buy (ACEITA only)"
  - "GET /cotacoes/:id/comparacao, GET and POST /cotacoes/:id/pedidos, POST /cotacoes/pedidos/:pedidoId/cancelar (admin-only)"
  - "PedidoCompraService (gerar, listar, obter, cancelar, obterParaEnvio) with PC-NNNN numbering and a stored snapshot"
affects: [61-13, 61-19]
tech-stack:
  added: []
  patterns: ["scaled BigInt money (price 1e4 x quantity 1e3, divide by 1e5 half-up)", "UPDATE on the Cotacao row as the transaction lock, validation before nextval", "carregarBaseCotacao shared between comparison and order services"]
key-files:
  created:
    - apps/backend/src/modules/cotacoes/cotacao-dinheiro.util.ts
    - apps/backend/src/modules/cotacoes/cotacao-dinheiro.util.test.ts
    - apps/backend/src/modules/cotacoes/cotacao-comparacao.util.ts
    - apps/backend/src/modules/cotacoes/cotacao-comparacao.util.test.ts
    - apps/backend/src/modules/cotacoes/cotacao-comparacao.service.ts
    - apps/backend/src/modules/cotacoes/pedido-compra.service.ts
    - apps/backend/src/modules/cotacoes/dto/cotacao-pedido.dto.ts
    - apps/backend/src/modules/cotacoes/cotacao-pedido.controller.ts
    - apps/backend/src/modules/cotacoes/cotacao-pedido.http.test.ts
  modified:
    - apps/backend/src/modules/cotacoes/cotacao-pedido.module.ts
    - apps/backend/src/modules/cotacoes/cotacao-modulos.test.ts
decisions:
  - "maisBarato is a single supplier: lowest total among comparable ones, tie broken by lower supplier code"
  - "Order lines store price as canonical text (2 to 4 decimals), quantity with 3 decimals and the line total as integer centavos in text"
  - "Re-generating otimizada with everything already ordered answers 201 with pedidos [] and jaEmPedido, not an error"
  - "Order summary (list and cancel result) reads supplier code and name from the stored snapshot"
metrics:
  tasks: 2
  completed: 2026-12-08
actuals:
  tokens: 21800
  tasks: 2
  commits: 2
plan_head_before: ca4e35609f879076931d76a73e52d2ec39dae84f
plan_head_after: 394896f0
---

# Phase 61 Plan 10: Comparison and purchase orders Summary

Exact integer money math, an item x supplier comparison with coverage and an optimized buy, and one PC-NNNN purchase order per winning supplier with a stored snapshot that carries only store data, supplier identification, items, quantities, prices and totals.

## What was built

- **Task 1** (`2a68a98c`): `cotacao-dinheiro.util.ts` (`paraEscala`, `totalLinhaCentavos`, `somarCentavos`, `centavosParaDecimal`, `formatarCentavosBRL`, `formatarPrecoBRL`, plus `precoCanonico`) with no `Number(` and all math in BigInt. `cotacao-comparacao.util.ts` (`compararCotacao`): ACEITA responses with a price only, last response per (item, supplier) wins, per-supplier total/coverage/`comparavel`, `maisBarato` only among comparable suppliers, per-item winner (lowest price, then shorter `prazoDias` with null losing, then lower supplier code by numeric part), `empate`, optimized total and `porFornecedor` grouping, `itensSemOferta`. Money leaves as strings.
- **Task 2** (`394896f0`): `carregarBaseCotacao` + `CotacaoComparacaoService.obter` (`{ cotacao, comparacao, pendentes }`), `PedidoCompraService`, `GerarPedidosDto`/`EscolhaPedidoDto`, `CotacaoPedidoController` (class-level `@AdminOnly()`, `THROTTLE_SENSITIVE` on POST), and the filled `CotacaoPedidoModule` (imports `CotacoesModule`, exports both services). `gerar` runs in one transaction: `UPDATE Cotacao` as the row lock, status guard (ABERTA/FECHADA), re-read of ACEITA responses and active orders, all validation before the first `nextval` (a rejected request burns no number), then one `nextval` and one `PedidoCompra` per supplier. No PDF is rendered here (plan 61-19) and nothing touches Athos.

## Verification

- `npm --prefix apps/backend run test -- cotacao-dinheiro --no-coverage`: 56 passed (>= 24).
- `npm --prefix apps/backend run test -- cotacao-comparacao.util --no-coverage`: 22 passed (>= 18).
- `npm --prefix apps/backend run test -- cotacao-pedido.http --no-coverage`: 25 passed (>= 18).
- `npm --prefix apps/backend run test -- cotacao --no-coverage`: 12 suites, 333 tests passed.
- `npx tsc --noEmit -p apps/backend/tsconfig.json`: exit 0.
- Acceptance greps: `Number(` in the money util = 0; BigInt/`n` literals = 14 (>= 3); `PedidoCompra_numeroPedido_seq` in the order service = 1; `AdminOnly` in the controller = 2; no diff on `cotacoes.module.ts` or `app.module.ts`; `package-lock.json` unchanged.
- Concurrency test mutation-checked: with the serialization removed from the harness the `Promise.all` test fails (duplicate orders); with it, it passes.

## Deviations from Plan

**1. [Rule 3 - Blocking] `cotacao-modulos.test.ts` (plan 61-17) asserted the reserved modules stay empty.** Filling `CotacaoPedidoModule` made that case fail. The "is a Nest module" check now only requires the module metadata keys; the AppModule registration and the no-cycle assertions are unchanged. This file is outside this plan's `files_modified`; plans 61-08, 61-12 and 61-13 hit the same assertion when they fill their modules, so a merge conflict on these few lines is possible and the resolution is to keep the relaxed version. Commit `394896f0`.

**2. [Rule 3 - Blocking] The in-memory Prisma fake does not lock rows.** The HTTP test harness serializes `$transaction` through a single queue (the effect of the `UPDATE` row lock in real Postgres) and makes the active-orders read yield 30 ms so the unserialized case actually races. The fixture file was not edited. Commit `394896f0`.

Notes: `cotacao-preco.util.ts` (owned by 61-05, running in parallel) is not in this worktree, so the canonical price text is produced by `precoCanonico` in the money util (2 to 4 decimals, trailing zeros beyond the second removed). `eslint` has no flat config in this repo, so lint was not run (tsc and tests were). The commit ledger file for protocol 0c was not created (git-dir lookups are refused in this sandbox); `plan_head_before` is the worktree base `ca4e35609f879076931d76a73e52d2ec39dae84f` and `commits` was measured with `git rev-list --count` before this SUMMARY commit.

## Known Stubs

None.

## Threat Flags

None beyond the plan's threat model. T-61-44 (BigInt only, half-up per line, independent-computation test), T-61-45 (orders built only from ACEITA rows, manual choices validated), T-61-46 (row lock, re-read after lock, ITEM_JA_NO_PEDIDO, concurrency test) and T-61-48 (no payment, delivery or lead-time field; stored JSON scanned in a test) are mitigated. No Athos access, no new dependency.

## Self-Check: PASSED

All 11 files exist; commits `2a68a98c` and `394896f0` are ancestors of HEAD.
