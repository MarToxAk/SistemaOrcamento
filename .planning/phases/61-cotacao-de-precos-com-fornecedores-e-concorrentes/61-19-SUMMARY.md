---
phase: 61-cotacao-de-precos-com-fornecedores-e-concorrentes
plan: 19
subsystem: backend/cotacoes
status: complete
tags: [nestjs, handlebars, puppeteer, pdf, purchase-order, minio, admin-only]
requires: ["61-10"]
provides:
  - "PEDIDO_COMPRA_TEMPLATE: code-owned A4 Handlebars source (store, supplier, items, totals only)"
  - "montarContextoPedido, formatarDocumento, nomeObjetoPedido, nomeArquivoPedido (pure util)"
  - "CotacaoPedidoPdfService (renderizar, gerarEArmazenar, obterPdf) regenerating from the order snapshot"
  - "GET /cotacoes/pedidos/:pedidoId/pdf (admin-only, application/pdf attachment PC-NNNN.pdf)"
  - "PedidoCompraService.gerar queues the PDF of each created order after the transaction commits"
affects: [61-13, 61-16]
tech-stack:
  added: []
  patterns: ["hardened Handlebars via QuotesPdfStorageService.renderHtmlFromSource (instance per render, no helpers, escaping on)", "object name built from the integer order number only", "optional collaborator (@Optional) so the order service keeps working without the PDF service"]
key-files:
  created:
    - apps/backend/src/modules/cotacoes/cotacao-pedido-pdf.template.ts
    - apps/backend/src/modules/cotacoes/cotacao-pedido-pdf.util.ts
    - apps/backend/src/modules/cotacoes/cotacao-pedido-pdf.util.test.ts
    - apps/backend/src/modules/cotacoes/cotacao-pedido-pdf.service.ts
    - apps/backend/src/modules/cotacoes/cotacao-pedido-pdf.service.test.ts
    - apps/backend/src/modules/cotacoes/cotacao-pedido-pdf.smoke.test.ts
  modified:
    - apps/backend/src/modules/cotacoes/cotacao-pedido.controller.ts
    - apps/backend/src/modules/cotacoes/cotacao-pedido.module.ts
    - apps/backend/src/modules/cotacoes/pedido-compra.service.ts
    - apps/backend/src/modules/cotacoes/cotacao-pedido.http.test.ts
decisions:
  - "PDFs are generated in a background sequential queue after the commit (void gerarPdfs), not awaited in the request: one Chromium launch per order could take minutes for large splits; temPdf in the generate response may therefore be false, and the download route regenerates and stores when the object is missing"
  - "The download route loads the order through PedidoCompraService.obter (404 PEDIDO_NAO_ENCONTRADO before any render, file name from the PC-NNNN number) and then calls obterPdf, which returns a Buffer"
  - "montarContextoPedido reads only snapshot and lines (total comes from summing line centavos, the date from snapshot.geradoEm in UTC-3); the second argument is only a fallback instant for an unparseable date"
  - "A render failure on download is a 503 ServiceUnavailableException with a generic message (no new CotacaoCodigo; cotacoes.errors.ts is owned by an earlier plan)"
metrics:
  tasks: 1
  completed: 2026-12-08
actuals:
  tokens: 13200
  tasks: 1
  commits: 1
plan_head_before: 743ade17670b277a70f3d046c141dfc0d92de1f8
plan_head_after: 25232be5
---

# Phase 61 Plan 19: Purchase-order PDF Summary

Regenerable purchase-order PDF (COT-10) rendered from the stored snapshot through the same hardened Handlebars and Chromium path as the proposta, stored under `cotacoes/pedidos/PC-NNNN.pdf`, downloadable by an admin, and carrying no payment, delivery or lead-time text (D-18).

## What was built

- **Template** (`cotacao-pedido-pdf.template.ts`): self-contained A4 document with inline CSS, optional logo (data URI), store header, "Pedido de compra" title with number and date, supplier block with the quotation reference, items table and grand total. No helper, partial, script, link or external URL.
- **Util** (`cotacao-pedido-pdf.util.ts`): `montarContextoPedido` (pt-BR quantities, BRL prices from BigInt centavos, Brasilia date, exact grand total), `formatarDocumento` (CPF for 11 digits, CNPJ for 14, alphanumeric CNPJ untouched), `nomeObjetoPedido` (rejects anything that is not a positive safe integer).
- **Service** (`cotacao-pedido-pdf.service.ts`): `renderizar`, `gerarEArmazenar` (never throws; logs id and error name only), `obterPdf` (reuses the bucket object, otherwise re-renders from the snapshot, tries to store, ignores storage failures; cancelled orders still download).
- **Route**: `GET /cotacoes/pedidos/:pedidoId/pdf` with `Content-Type: application/pdf` and `Content-Disposition: attachment; filename="PC-0001.pdf"`; admin key required; unknown order 404, non-UUID 400.
- **Wiring**: `CotacaoPedidoModule` imports `QuotesModule` and provides/exports `CotacaoPedidoPdfService`; `PedidoCompraService` takes it as `@Optional()` and queues `gerarEArmazenar` per created order after the commit.

## Verification

- `npm --prefix apps/backend run test -- cotacao-pedido-pdf --no-coverage`: 27 passed, 2 skipped (Chromium smoke suite skipped without `RUN_PUPPETEER_SMOKE`).
- `npm --prefix apps/backend run test -- cotacao-pedido --no-coverage`: 58 passed, 2 skipped (util, service, HTTP and smoke suites together).
- `RUN_PUPPETEER_SMOKE=1 npm --prefix apps/backend run test -- cotacao-pedido-pdf.smoke --no-coverage`: 2 passed with the real Chromium (3-item and 80-item documents, `%PDF` header, page counts).
- `npm --prefix apps/backend run test -- cotacao-modulos cotacao --no-coverage`: 14 suites passed (366 tests), module graph test included (no cycle through `QuotesModule`).
- `(cd apps/backend && npx tsc --noEmit -p tsconfig.json)`: exit 0.
- Acceptance greps: forbidden words in the template 0, `http` in the template 0, `cotacoes/pedidos/` in the util 2.
- `package-lock.json` unchanged; no dependency added.

## Deviations from Plan

None - plan executed as written. One interpretation choice is recorded under decisions (PDF generation queued in the background instead of awaited, which the plan allows with "without awaiting a failure into the response").

## Known Stubs

None.

## Threat Flags

None. The new route is admin-only and inside the plan's threat model (T-61-47, T-61-49, T-61-91 mitigated: escaping and no helpers, object and file names from the integer, forbidden-words test on the rendered HTML).

## Notes

- Jest occasionally prints "A worker process has failed to exit gracefully" when the HTTP suite runs in the same worker pool as the others (tests still pass). It appears in runs that include the existing HTTP server suites; the suites run alone are clean. Not caused by this plan's code (the PDF service is stubbed in the HTTP test).
- The visual check of the PDF layout belongs to the UAT of plan 61-16.

## Self-Check: PASSED

- All created files present on disk; commit `25232be5` is an ancestor of HEAD.
