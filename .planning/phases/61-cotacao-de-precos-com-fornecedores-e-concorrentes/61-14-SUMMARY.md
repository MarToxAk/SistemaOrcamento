---
phase: 61-cotacao-de-precos-com-fornecedores-e-concorrentes
plan: 14
subsystem: frontend/cotacoes
status: complete
tags: [csv, xlsx, base64, price-format, review-matrix, competitor-prices, nextjs]
requires: ["61-07", "61-11", "61-12"]
provides:
  - "cotacoes/_shared/arquivo.ts: LIMITE_BYTES_CSV 120000, LIMITE_BYTES_XLSX 60000, formatoDoArquivo, validarArquivo, lerArquivoImportacao, bytesParaBase64"
  - "cotacoes/_shared/precos.ts: formatarPrecoTexto (2 to 4 decimals, BigInt), compararDecimais, selecionarMenorEMaior, formatarDiferenca"
  - "cotacoes/_shared/matriz.ts: montarMatriz, acaoDaResposta (alias acoesDaResposta), textoAlerta"
  - "cotacoes/_shared/download.ts: baixarArquivo"
  - "cotacoes/_shared/tipos-respostas.ts: payload types for respostas, ultimos-precos, candidatos NF-e and concorrentes"
  - "cotacoes/_componentes/concorrentes-painel.tsx and [id]/concorrentes/page.tsx (stage 3, route /cotacoes/[id]/concorrentes)"
  - "scripts/checar-cotacao-csv.mjs (54 OK lines)"
affects: [61-21]
requirements-completed: [COT-04, COT-11]
key-files:
  created:
    - apps/frontend/src/app/cotacoes/_shared/tipos-respostas.ts
    - apps/frontend/src/app/cotacoes/_shared/arquivo.ts
    - apps/frontend/src/app/cotacoes/_shared/precos.ts
    - apps/frontend/src/app/cotacoes/_shared/matriz.ts
    - apps/frontend/src/app/cotacoes/_shared/download.ts
    - apps/frontend/scripts/checar-cotacao-csv.mjs
    - apps/frontend/src/app/cotacoes/_componentes/concorrentes-painel.tsx
    - apps/frontend/src/app/cotacoes/[id]/concorrentes/page.tsx
  modified: []
decisions:
  - "The matrix cell alert carries the server AlertaPreco (the real 61-12 payload) instead of the bare ResultadoAlerta, because the cell needs the last price, source and date for textoAlerta"
  - "The executable check registers a small resolve hook so the extensionless relative imports used by the app (bundler resolution) load under Node type stripping; no source file was changed to satisfy Node"
  - "Competitor actions follow acaoDaResposta (RASCUNHO and ABERTA only); a DESCARTADA row shows the accept action as Restaurar"
metrics:
  tasks: 2
  completed: 2026-12-08
actuals:
  tokens: 36000
  tasks: 2
  commits: 2
plan_head_before: 35827ab8a352c1b4755ab8918dc39ab726877f5c
plan_head_after: 44cd20180b272eeecf085059ebfcdef727bcf298
---

# Phase 61 Plan 14: Shared price helpers and the Concorrentes stage Summary

Pure helpers for reading import files (UTF-8 with Windows-1252 fallback for csv, base64 for xlsx, byte limits checked before reading), formatting and selecting prices without float math, building the item x supplier review matrix with action rules, plus the Concorrentes stage page where AI-collected competitor prices are imported, reviewed and shown beside the Athos sale price.

## What was built

- **Task 1** (`6cc04a96`): `arquivo.ts` reuses `decodificarBytes` from the proposta CSV reader; a csv above 120000 bytes, an xlsx above 60000 bytes, an empty file or a wrong extension returns `{ ok: false, erro }` without reading the file, and the real byte length is re-checked after reading. `precos.ts` is import-free: BigInt half-up rounding to 4 decimals, trailing zeros trimmed down to 2, string comparison aligned by decimal places, lowest and highest picked by comparison only. `matriz.ts` builds one row per item with one cell per supplier (missing cell = `SEM_RESPOSTA`, alert taken from the server alert list by response id, unknown codes ignored), the action table (RASCUNHO and ABERTA only) and the alert sentence from server values. `download.ts` is the only browser-API module. `checar-cotacao-csv.mjs` has 54 `OK` cases, including a static scan that no `_shared` source uses float parsing or fixed-decimal formatting.
- **Task 2** (`44cd2018`): `concorrentes-painel.tsx` (model download, CSV import with summary and the first 100 line errors, accept all pending, per-item block with Athos sale price and promotion pill, lowest and highest ACCEPTED competitor price, per-row accept, discard or restore, inline edit of price, link, date and note; links only through `safeHttpUrl` with `target="_blank"` and `rel="noopener noreferrer"`, otherwise plain text). The page loads `concorrentes` and `ultimos-precos` in parallel with spinner, retry, and a notice when the Athos prices are unavailable.

## Verification

- `node apps/frontend/scripts/checar-cotacao-csv.mjs`: exit 0, 54 `OK`, no `FALHA`.
- `npx tsc --noEmit -p apps/frontend/tsconfig.json`: exit 0.
- `node apps/frontend/scripts/checar-csv-itens.mjs`: exit 0 (29 `OK`; the reused proposta reader stays green).
- `node apps/frontend/scripts/checar-shell-rotas.mjs --rota=/cotacoes/[id]/concorrentes`: `OK /cotacoes/[id]/concorrentes`.
- `checar-recursos-bootstrap.mjs` for the page: no `FALHA`; `checar-cotacoes-ui.mjs`, `checar-cotacoes-rotas.mjs`, `checar-pa-tokens.mjs`: exit 0.
- Acceptance greps: `parseFloat|toFixed` in `precos.ts` = 0; `decodificarBytes` in `arquivo.ts` = 2; `^import` in `precos.ts` = 0; `safeHttpUrl` in the panel = 2; `selecionarMenorEMaior` in the panel = 2; `parseFloat|toFixed|reduce(` in the panel = 0.
- Human check (javascript: URL as plain text, https link opens in a new tab, lowest and highest prices beside the sale price) not executed: no running backend with Athos data in this worktree. The javascript: case is covered structurally by `safeHttpUrl` and by the server returning only http and https URLs.

## Deviations from Plan

**1. [Interpretation] Matrix alert type.** The plan names `alerta: ResultadoAlerta | null`, but the server alert list items are `AlertaPreco` (they carry the last price, unit, source and date that `textoAlerta` needs). The cell therefore holds the `AlertaPreco` of the matching response id.

**2. [Rule 3 - Blocking] Extensionless imports under Node.** `arquivo.ts` and `matriz.ts` import siblings without an extension (the tsconfig uses bundler resolution and has no `allowImportingTsExtensions`). The check script registers a resolve hook that retries with `.ts`; sources were not altered.

**3. Both action-rule names exported.** The plan text uses `acoesDaResposta` and the artifact list uses `acaoDaResposta`; both names are exported (same function).

Notes: `node_modules` was missing; `npm ci --ignore-scripts` was run (lockfile unchanged). The plan-commit ledger was created before the first commit; `commits: 2` is measured with `git rev-list --count` from `plan_head_before` (this docs commit is not counted).

## Known Stubs

None. The Respostas stage (matrix rendering, import screen, NF-e confirmation) is intentionally left to plan 61-21, which consumes `matriz.ts`, `arquivo.ts`, `download.ts` and `tipos-respostas.ts`.

## Threat Flags

None beyond the plan's threat model. T-61-68 (links only when `safeHttpUrl` accepts, `rel` set, plain text otherwise), T-61-69 (extension and size checked before reading, then re-checked on the real bytes), T-61-71 (no arithmetic on prices, BigInt formatting, min and max by string comparison, executable scan) are mitigated; T-61-72 and T-61-SC accepted (no dependency added, lockfile unchanged).

## Self-Check: PASSED

All eight files exist; commits `6cc04a96` and `44cd2018` are ancestors of HEAD.
