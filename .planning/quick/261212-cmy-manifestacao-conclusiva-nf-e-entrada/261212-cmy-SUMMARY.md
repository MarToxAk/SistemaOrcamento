---
phase: quick-261212-cmy
plan: 01
subsystem: nfe-entrada
tags: [nfe, sefaz, manifestacao-destinatario, zip, prisma-migration]
status: complete
requires:
  - nfe-manifestacao.util (transport helpers, reused unchanged)
  - nfse-nacional-cert.util (A1 certificate)
provides:
  - NfeManifestacaoConclusivaService (210200, 210220, 210240)
  - POST /cobranca/notas-entrada/:id/manifestacao
  - POST /cobranca/notas-entrada/zip
  - /notas-entrada buttons, dialog, pills, checkboxes and ZIP button
affects:
  - apps/backend/prisma/schema.prisma (6 nullable NotaEntrada columns)
key-files:
  created:
    - apps/backend/prisma/migrations/20261212120000_add_nota_entrada_manifestacao/migration.sql
    - apps/backend/src/modules/integrations/nfse/nfe-manifestacao-conclusiva.util.ts
    - apps/backend/src/modules/integrations/nfse/nfe-manifestacao-conclusiva.service.ts
    - apps/backend/src/modules/cobranca/dto/manifestar-nota-entrada.dto.ts
    - apps/backend/src/modules/cobranca/dto/baixar-notas-entrada-zip.dto.ts
    - apps/frontend/src/app/notas-entrada/manifestacao-dialogo.tsx
    - apps/frontend/src/app/api/cobranca/notas-entrada/[id]/manifestacao/route.ts
    - apps/frontend/src/app/api/cobranca/notas-entrada/zip/route.ts
  modified:
    - apps/backend/src/modules/cobranca/cobranca-notas-entrada.service.ts
    - apps/backend/src/modules/cobranca/cobranca-notas-entrada.controller.ts
    - apps/backend/src/modules/integrations/nfse/nfse.module.ts
    - apps/frontend/src/app/notas-entrada/notas-entrada-lista.tsx
    - apps/frontend/src/app/notas-entrada/notas-entrada-util.ts
    - apps/frontend/scripts/checar-notas-entrada.mjs
decisions:
  - Ciencia (210210) files untouched; the HTTP block is duplicated in the new service (D-02)
  - In homologacao (lerAmbienteNfe) the list, xml/pdf and ZIP also include origem sefaz-hom, with a Homologação pill (orchestrator addendum 3a)
  - Claim writes justificativa null; the normalized text is stored only on the accepted (registrada) write
metrics:
  tasks: 4
  completed: 2026-12-12
commits: 4
plan_head_before: 8329b88df55111ab0459a477faa067f6c355447a
plan_head_after: 396cd2a58739b6709413ce2216f111d40d5393d1
actuals:
  tokens: 105000
  tasks: 4
  commits: 4
---

# Phase quick-261212-cmy Plan 01: Manifestação conclusiva NF-e de entrada + ZIP em lote Summary

Operator can answer a supplier NF-e to SEFAZ from /notas-entrada (Confirmar 210200, Desconheço 210220, Não realizada 210240 with xJust 15 to 255) behind a "cannot be undone" dialog, and download selected entry notes as one ZIP (XML + PDF, max 50, LEIA-ME.txt for skipped ones).

## Commits

| Task | Commit | Message |
| ---- | ------ | ------- |
| 1 | b2812339 | feat(nfe-entrada): migration, util e servico da manifestacao conclusiva do destinatario |
| 2 | 68a7244a | feat(nfe-entrada): rota de manifestacao e disponibilidade na lista |
| 3 | 5145e5a5 | feat(nfe-entrada): ZIP em lote das notas de entrada |
| 4 | 396cd2a5 | feat(nfe-entrada): botoes de manifestacao e ZIP em lote na tela |

## What was built

- **Migration (never applied):** six nullable `ADD COLUMN IF NOT EXISTS` columns on `NotaEntrada` (`manifestacaoTipo/Status/Em/Justificativa/UltimoErro/Protocolo`). Only `prisma validate` and `prisma generate` (throwaway DATABASE_URL) were run.
- **Util (pure):** `EVENTOS_CONCLUSIVOS`, justification normalization/validation (length measured after normalization), `montarEventoManifestacao`, `extrairProtocoloEvento`, `sanearTextoSefaz`, `textoErroSefaz`, `avaliarElegibilidade`.
- **Service:** `disponibilidade()` (exact `NFE_DISTRIBUICAO_ATIVA=true` + A1 + 14-digit CNPJ) and `manifestar()` with atomic `updateMany` claim to `enviando` (stale after 5 min), single post per note, 135/136/573 accepted, rejection stored as `erro` with sanitized `cStat N: motivo` cut to 200, generic 502 on network failure, generic 500 if the final write fails after acceptance. Reuses the 210210 transport helpers without editing them.
- **Routes:** `POST notas-entrada/:id/manifestacao` and `POST notas-entrada/zip`, same global guard as the other notas-entrada routes (no `@Public`, no extra guards, asserted in tests).
- **List:** top-level `manifestacao { disponivel, motivo, ambiente }` and per item `manifestacaoTipo/Status/UltimoErro`, `podeManifestar`, `motivoSemManifestar`; the chave de acesso and company CNPJ never leave the server.
- **Frontend:** three buttons per NF-e (disabled with reason as title when unavailable), confirmation dialog with justification counter, pills Confirmada/Desconhecida/Não realizada, Homologação pill, row checkboxes + select-all, "Baixar Selecionadas (ZIP)" action bar (limit 50), two proxies with closed allowlists.

## Orchestrator addendum (decision 3a)

When `NFE_DISTRIBUICAO_AMBIENTE` resolves to homologacao (via `lerAmbienteNfe`, read through `disponibilidade().ambiente`), the list, the single xml/pdf downloads and the ZIP drop the `origem not sefaz-hom` filter, so `sefaz-hom` notes appear with an extra "Homologação" pill (`pa-pill-warning`) and, because eligibility compares `origem` to `origemNfe(ambiente)`, those notes get enabled buttons in the UI. In producao behavior is unchanged (hidden). The existing assertion was kept for producao and a homologacao case was added. Consequence for the plan's "Facts" note: the direct-POST workaround is no longer required to exercise homologacao from the screen.

## Deviations from Plan

### Auto-fixed / adjusted

**1. [Rule 3 - Blocking] Worktree had no node_modules**
- **Issue:** the isolated worktree had no dependencies, so jest, tsc and prisma could not run.
- **Fix:** built an untracked `node_modules` in the worktree (symlinks to the main checkout's packages, with `@prisma` and `.prisma` copied so `prisma generate` wrote only into the worktree copy; the main checkout's generated client was not touched). `node_modules` is gitignored; nothing staged.

**2. [Rule 2 - Correctness] Frontend item gained an `origem` field**
- Needed for the Homologação pill (addendum). Defaults to null for old payloads; existing `situacaoEntrada` outputs unchanged for them.

**3. Minor interpretation choices (no behavior risk)**
- Logs carry the tpEvento code (e.g. `tipo=210200`) as "the tipo code".
- Justification is persisted only in the final `registrada` write (claim writes null, per the behavior list).
- Release to `erro` after a communication failure stores the generic "Falha de comunicação..." text.
- `acoesManifestacao` treats `enviando` with `podeManifestar=true` (stale, server-released) as enabled.

TDD note: for Task 4 the check-script cases were written after the util implementation instead of strictly red first; they exercise the same behaviors and all pass.

## Notes for the user

- Operator answers before the automatic ciência (210210) ran may make a later ciência attempt be rejected by SEFAZ and burn up to 3 attempts; harmless, and D-02 forbids touching that code.
- Layout of the new events (detEvento with descEvento and xJust, nSeqEvento 1, Id = ID + tpEvento + chave + 01) follows NT 2012.002 as in sped-nfe and is ASSUMED until proven in homologação (header comment in the util says so).
- Deploy: the migration runs when the new image starts on each store (additive, nullable). Both stores (papelaria and Box) need the redeploy of their stacks.
- Nothing was sent to SEFAZ, nothing was applied to any database, no secret was read.

## Verification

- `npm --prefix apps/backend run test -- --no-coverage`: 221 suites passed (14 skipped), 4734 tests passed, 85 skipped, 0 failed.
- Targeted: `nfe-manifestacao` + `cobranca-notas-entrada` + `cobranca-notas.zip`: all pass (146 and 55 tests in the two task-level runs).
- `tsc --noEmit` backend: clean. `tsc --noEmit` frontend: clean.
- `node apps/frontend/scripts/checar-notas-entrada.mjs`: 24 cases OK. `node apps/frontend/scripts/checar-shell-rotas.mjs`: all OK.
- Gates: schema manifestacao count 6, migration ADD COLUMN count 6, migration forbidden keywords 0, `git diff` of the three ciência files vs the plan base empty, `@Post` route counts 1 and 1, module references 3, `requireAdminSession(` 1 per new proxy, `dangerouslySetInnerHTML` 0.

## Known Stubs

None.

## Threat Flags

None beyond the plan's threat model.

## Self-Check: PASSED

- Created files verified present; commits b2812339, 68a7244a, 5145e5a5, 396cd2a5 are ancestors of HEAD.
