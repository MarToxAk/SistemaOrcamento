---
phase: 61-cotacao-de-precos-com-fornecedores-e-concorrentes
plan: 09
subsystem: backend/integrations/nfse
status: complete
tags: [nfe, parser, gtin, notaentradaitem, distribuicao]
requires: ["61-01"]
provides:
  - "extrairItensNfe / normalizarGtin / decodificarEntidadesXml / ItemNfeExtraido (nfe-item-parser.util)"
  - "NfeItensService (sincronizarNota, sincronizarPorChave, sincronizarPendentes, cobertura), exported by NfseModule"
  - "Optional hook in NfeDistribuicaoService that fills NotaEntradaItem for new production notes"
  - "Synthetic NF-e fixture nfe-compra-sintetica.xml (4 items)"
affects: [61-12]
tech-stack:
  added: []
  patterns: ["linear indexOf-style det/prod scan instead of whole-document lazy regex", "optional Nest collaborator guarded by try/catch"]
key-files:
  created:
    - apps/backend/src/modules/integrations/nfse/__fixtures__/nfe-compra-sintetica.xml
    - apps/backend/src/modules/integrations/nfse/nfe-item-parser.util.ts
    - apps/backend/src/modules/integrations/nfse/nfe-item-parser.util.test.ts
    - apps/backend/src/modules/integrations/nfse/nfe-itens.service.ts
    - apps/backend/src/modules/integrations/nfse/nfe-itens.service.test.ts
    - apps/backend/src/modules/integrations/nfse/nfe-distribuicao.itens.test.ts
  modified:
    - apps/backend/src/modules/integrations/nfse/nfe-distribuicao.service.ts
    - apps/backend/src/modules/integrations/nfse/nfse.module.ts
decisions:
  - "ResultadoItensNfe carries an extra totalDescartados (the listed descartados is capped at 100 entries)"
  - "Items whose vUnCom or qCom is zero are discarded (bonus lines are not price evidence); vProd may be zero; malformed vDesc becomes null instead of discarding the item"
  - "A repeated nItem inside one XML is discarded (first wins) so a batch never trips the unique key"
  - "sincronizarNota returns motivo sem_itens (extra to the plan list) for a valid XML without any valid item; the backfill counts those in notasSemItens"
  - "Backfill ordering is newest dataEmissao first; notes whose XML yields no item stay pending by design (bounded by limite)"
metrics:
  tasks: 3
  completed: 2026-12-08
actuals:
  tokens: 21500
  tasks: 3
  commits: 3
plan_head_before: e303c66607c1d19afd2a6d64f0490a0cb7b57350
plan_head_after: 85607e97d52a9b9a07dfc7e7c2ab61979ad5b6c4
---

# Phase 61 Plan 09: NF-e item extraction Summary

Per-item purchase data (cProd, cEAN/cEANTrib, normalized gtin, unit price with 10 decimals) from the full NF-e XML already stored by Phase 60, written idempotently to `NotaEntradaItem`, with an optional guarded hook in the distribution flow and a history backfill.

## What was built

- **Task 1** (`f188db8f`): synthetic fixture (fake CNPJ/key, 4 items: valid GTIN, SEM GTIN with `&amp;`, two lines sharing cProd `ABC-100` at 12.5 and 13.2, `imposto` repeating `vProd`/`cEAN` to prove block scoping) and `nfe-item-parser.util.ts`. The scan is linear: `<det>` and `<prod>` are located by open/close search from a cursor, a DOCTYPE/ENTITY declaration returns `dtd`, more than 5 MiB returns `grande`, at most 990 items. Only the five predefined entities and numeric references are decoded, in a single pass.
- **Task 2** (`e270780d`): `NfeItensService` over `PrismaService`. `createMany` with `skipDuplicates` in chunks of 500, explicit `sefaz-hom` refusal, `sincronizarPendentes` (limit clamped 1..500, default 200, newest first, per-note failure isolation, `restantes`), `cobertura` (totalNfe, completas, comItens, semItens). Logs carry counts and error names only.
- **Task 3** (`85607e97`): `@Optional() itens?: NfeItensService` as the third constructor parameter and `sincronizarItensSemFalhar`, called after a new complete note and after a summary is completed (production origin only). `NfseModule` provides and exports `NfeItensService`.

## Verification

- `nfe-item-parser`: 53 tests pass. `nfe-itens.service`: 20 tests pass. `nfe-distribuicao` (Phase 60 suite plus new `nfe-distribuicao.itens`): 61 tests pass (8 new, 53 existing untouched). `nfse` (25 suites): 465 tests pass.
- `npx tsc --noEmit -p apps/backend/tsconfig.json` exits 0.
- Acceptance greps: `<det ` lines in fixture = 4; `SEM GTIN` lines = 3; `nfe-573` in new tests = 0; `nfe-distribuicao.test.ts` unmodified; `NfeItensService` in module = 3; `sincronizarItensSemFalhar` in service = 3; `package-lock.json` unchanged.
- The hostile-input test (20000 unclosed `<det><prod>` openings) finishes well under 2 s.

## Deviations from Plan

None - plan executed as written. Notes: `npm ci --ignore-scripts` plus `prisma:generate` were run because `node_modules` was missing (no lockfile change). The fixture is multi-line (one `<det>` per line) so the plan's line-counting greps are meaningful. The plan-commit ledger was created after the first-task code was written but before its commit, with base `e303c666`; `commits` was measured from it.

## Known Stubs

None.

## Threat Flags

None beyond the plan's threat model: no new endpoint, auth path, file access or schema change; no SEFAZ call or ciencia trigger was added; T-61-39 to T-61-43 are mitigated and covered by tests.

## Self-Check: PASSED

All created files exist; commits `f188db8f`, `e270780d`, `85607e97` are ancestors of HEAD.
