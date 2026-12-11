---
phase: quick-261211-eo9
plan: 01
subsystem: propostas
tags: [propostas, athos, importacao, orcamento]
status: complete
requirements: [QUICK-261211-eo9]
plan_head_before: 6d530168eb117e37193a55f91169aecbe16aa40c
plan_head_after: 59859588e8b62066837962f4878d2a703cb1baa8
actuals:
  tasks: 3
  commits: 3
key-files:
  created:
    - apps/backend/src/modules/propostas/propostas-importar-orcamento.util.ts
    - apps/backend/src/modules/propostas/propostas-importar-orcamento.util.test.ts
    - apps/backend/src/modules/propostas/propostas.importar-orcamento.test.ts
    - apps/backend/src/modules/integrations/athos/athos-orcamento-importacao.clone.it.test.ts
    - apps/frontend/src/app/propostas/_componentes/importar-orcamento-modal.tsx
  modified:
    - apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts
    - apps/backend/src/modules/integrations/athos/athos-orcamento-proposta-leitura.test.ts
    - apps/backend/src/modules/propostas/dto/propostas.dto.ts
    - apps/backend/src/modules/propostas/propostas.service.ts
    - apps/backend/src/modules/propostas/propostas.controller.ts
    - apps/frontend/src/lib/propostas-rotas.ts
    - apps/frontend/scripts/checar-propostas-rotas.mjs
    - apps/frontend/scripts/checar-propostas-formatadores.mjs
    - apps/frontend/src/app/propostas/_shared/tipos.ts
    - apps/frontend/src/app/propostas/_shared/formatadores.ts
    - apps/frontend/src/app/propostas/[id]/page.tsx
---

# Quick 261211-eo9: Importar orcamento do Athos na proposta (Summary)

A draft proposta can now import an Athos orcamento by its `idorcamento`: items are appended with the product link, the quantity and the orcamento's net unit price (ceil at the milesimo), reading the Athos only.

## What was built

- **Util (Task 1)** `precosUnitariosDoOrcamentoAthos`: pure BigInt rule. With finals filled, unit = ceil(final / quantity) at the milesimo (header discount NOT reapplied: already inside each final). Legacy orcamentos (all finals zero) use quantity x valoritem with the header discount distributed proportionally. Mixed or over-discounted orcamentos are refused with the item index.
- **Batch product read (Task 1)** `AthosOrcamentoService.obterProdutosProposta(ids)`: one READ ONLY SELECT with `ANY($1::int[])`, same row mapping as the single read, no connection when no valid id.
- **Route (Task 2)** `POST /propostas/:id/importar-orcamento` (`THROTTLE_SENSITIVE`, HTTP 200): `PropostasService.importarOrcamentoAthos` does every read and validation before one `gravarEmRascunho` transaction. Linked items mirror `adicionarItem`; missing/inactive products or fractional quantity on an integer-only product become avulso items reported in `importacao.avulsos`. Athos client is set only when the proposta has no Athos client and no typed client. Canceled orcamentos import with `orcamentoCancelado: true`.
- **Proxy (Task 2)** `rotaPropostaPermitida` allows `POST [uuid, "importar-orcamento"]`; refusal cases added to `checar-propostas-rotas.mjs`.
- **UI (Task 3)** "Importar orçamento do Athos" button in the draft "Adicionar item" card, `ImportarOrcamentoModal` (local number validation, server error alert, success summary), pure formatters `lerNumeroOrcamento` and `resumoImportacaoOrcamento` with executable checks.

## Verification

- Backend full suite: 218 suites passed, 14 skipped (clone ITs, skip by default); 4648 tests passed, 85 skipped, 0 failed (4733 total).
- New tests: 10 util, 4 batch-read, 30 service/HTTP import cases; build typecheck (`tsconfig.build.json`) clean.
- Frontend: `checar-propostas-rotas.mjs` and `checar-propostas-formatadores.mjs` pass, `tsc --noEmit -p apps/frontend/tsconfig.json` clean, 0 `dangerouslySetInnerHTML` in the modal.
- The clone IT (`athos-orcamento-importacao.clone.it.test.ts`) was not run: skipped by default, clone container not used. It is written against `orcamento_item` columns (`orcamentovalorfinalitem`) and the double host guard (127.0.0.1:5440/athos).

## Deviations from Plan

- **[Rule 1 - Bug] HTTP status 200 instead of Nest default 201.** The plan's HTTP behavior says 200; a bare `@Post` returns 201, so `@HttpCode(200)` was added (the frontend only checks `res.ok`).
- Otherwise: plan executed as written. No migrations, no package installs, no Athos write path, cotacoes module untouched.

## Safety

Only `buscarOrcamento` and `obterProdutosProposta` are called on the Athos (both through `lerSomenteLeitura`: BEGIN, SET TRANSACTION READ ONLY, statement timeout, ROLLBACK). Tests mock the Athos with those two read methods only; nothing hits a real Athos.

## Known Stubs

None.

## Commits

- 0a7a6164 feat: price rule util + batch product read
- f69d1200 feat: import route, DTO, service, proxy allowlist
- 59859588 feat: button, modal and formatters

## Self-Check: PASSED

All created files exist and all three commits are ancestors of HEAD.
