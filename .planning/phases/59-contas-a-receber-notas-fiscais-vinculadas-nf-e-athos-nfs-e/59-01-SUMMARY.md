---
phase: 59-contas-a-receber-notas-fiscais-vinculadas-nf-e-athos-nfs-e
plan: 01
subsystem: cobranca / notas fiscais
tags: [nfe, athos, nota, danfe, zip, tracer, read-only]
requires: []
provides:
  - AthosService.listarNfesEmitidas / buscarNfesParaDownload / NfeEmitidaAthos
  - GET /cobranca/notas with NF-e read note-first from Athos (additive contract)
  - GET /cobranca/nfe/:idnota/danfe and /xml, ZIP by idnota
  - Next proxy GET /api/cobranca/nfe/[idnota]/danfe, ZIP proxy with idnota items
affects: [59-02, 59-03, 59-04, 59-05]
tech-stack:
  added: []
  patterns: [note-first read from Athos nota table, parameterized SELECT only, additive response contract]
key-files:
  created:
    - apps/backend/src/modules/integrations/athos/athos.service.nfe-emitidas.test.ts
    - apps/backend/src/modules/cobranca/cobranca-notas.nfe-download.test.ts
    - apps/backend/src/modules/cobranca/cobranca-notas.nfe-athos.clone.it.test.ts
    - apps/frontend/src/app/api/cobranca/nfe/[idnota]/danfe/route.ts
  modified:
    - apps/backend/src/modules/integrations/athos/athos.service.ts
    - apps/backend/src/modules/cobranca/cobranca-notas.service.ts
    - apps/backend/src/modules/cobranca/cobranca-notas.controller.ts
    - apps/backend/src/modules/cobranca/dto/baixar-notas-zip.dto.ts
    - apps/backend/src/modules/cobranca/cobranca-notas.lista.test.ts
    - apps/frontend/src/app/contas-receber/_shared/notas-util.ts
    - apps/frontend/src/app/contas-receber/_componentes/notas-fiscais.tsx
    - apps/frontend/src/app/api/cobranca/notas/zip/route.ts
    - apps/frontend/scripts/checar-notas.mjs
decisions:
  - "D-18 honored literally: no predicate on nota.modelo anywhere; modelo is only selected and passed through, the table shows a label (55 NF-e, 65 NFC-e, other Modelo N)."
  - "NF-e rows without XML get the PDF and ZIP buttons disabled in the table (tooltip XML indisponivel), since DANFE needs the stored XML."
  - "Client id 0 (nota.idcliente null) is never looked up and shows Sem cliente."
status: complete
commits: 3
plan_head_before: 4138a8dbe2ec6eef16aa1dad6f7295bf864cbbe1
plan_head_after: 3a4c2676df55fe142af3805be3410930fb8d99fa
actuals:
  tokens: 22500
  tasks: 3
  commits: 3
---

# Phase 59 Plan 01: Tracer - NF-e note-first list, downloads by idnota Summary

NF-e issued in Athos (with or without boleto, cancelled included) now flow from the `nota` table through `AthosService` -> `CobrancaNotasService.listarNotas` -> controller -> Next proxy -> `NotasFiscais`, with DANFE PDF, stored XML and ZIP downloads by `idnota`, proven against the clone with real data.

## Tasks

| Task | Name | Commit |
|------|------|--------|
| 1 | Tracer: NF-e from the nota table into GET cobranca/notas | 00e35c8c |
| 2 | Downloads by idnota (DANFE, XML, ZIP) | a6f9a777 |
| 3 | Browser leg: component, DANFE proxy, ZIP proxy | 3a4c2676 |

## Clone proof (athos-teste, PostgreSQL 14.24, read only)

- I1: total keyed rows (`nfechaveacesso IS NOT NULL`) = **674**; list returned **500**, `truncadoNfe` true; **17 cancelled** among the 500, equal to the direct SQL count over the same 500 ids; ids and order equal to the direct SELECT, no duplicates, every `origem` "athos", every `modelo` equal to the direct SELECT.
- I2: a period taken dynamically (20th newest keyed note up to the newest) returned the same count as the direct SQL.
- I3: `buscarNfesParaDownload` returns the stored XML (starts with `<?xml` or `<nfeProc`).
- I4: `baixarNfeDanfe` rendered a real PDF (starts with `%PDF`) from a real `nota.xml` with the real `DanfePdfService`.
- I5: `baixarNfeXml` equals the stored xml byte for byte. I6: `gerarZipNotas({ nfe: [{ idnota }] })` returns a ZIP (starts with `PK`).

## Verification run (observed)

- `npm --prefix apps/backend run test -- athos.service.nfe-emitidas` : pass (N1-N5, 6 tests).
- `npm --prefix apps/backend run test -- cobranca-notas` plus `athos.service.nfe`: 6 suites passed, 68 tests passed (clone suite skipped without the env gate, as designed).
- Clone IT with `ATHOS_IT_CLONE=1` against 127.0.0.1:5440: 6/6 passed, not skipped.
- `npx tsc --noEmit -p apps/backend/tsconfig.json` and `-p apps/frontend/tsconfig.json`: exit 0.
- `node apps/frontend/scripts/checar-notas.mjs`: exit 0, 16 OK cases (chaveNota, montarPayloadZip by idnota, rotuloModeloNota, numero null filter).
- Acceptance greps as specified: `listarNfesEmitidas`=1, `buscarNfesParaDownload`=1, `LIMITE_LISTA_NFE`=5, `buscarNfeResumoPorTitulos` in cobranca-notas.service=0 and in athos.service=2 (Phase 47 reader kept), `n.modelo` mentions=1, modelo predicate matches=0, routes `nfe/:idnota/danfe` and `nfe/:idnota/xml` present, `requireAdminSession` in the new proxy=2.

## Caveats (must be read)

1. **PostgreSQL 9.0.5 behavior is NOT verified.** The clone is PostgreSQL 14.24. Compatibility with the production 9.0.5 is a static check only (test N1/N5 assert no write verb and no FILTER, LATERAL, jsonb, DISTINCT ON or `pg_sequence_last_value`; constructs used: `to_char`, `COALESCE`, `NULLS LAST`, `= ANY($n)`, `::date`, `LIMIT $n`).
2. **NFC-e (modelo 65) DANFE is unverified.** The clone has no modelo 65 note (all 674 keyed rows are 55). The code path is identical (no modelo predicate, D-18); a render failure is reported through the BadGateway response (single DANFE) and the LEIA-ME line (ZIP, XML still ships).
3. Production Athos was never contacted; no write was added to Athos or the local database.

## Deviations from Plan

None to the plan's behavior. Small additions inside the plan's scope:

- **[Rule 2 - robustness] Disabled PDF/ZIP buttons for NF-e without stored XML** (tooltip "XML indisponível"), because those downloads can only 404. Not in the plan text; trivial and reversible (59-04 polishes the table).
- **[Rule 3 - env] node_modules symlinks** (root, `apps/backend`, `apps/frontend`) pointing to the main checkout were created in the worktree only to run tests; they are untracked and were never staged.

## Deferred / out of scope

- `apps/backend/src/modules/integrations/athos/athos.service.test.ts` has 2 pre-existing failures in `anexarContaPagar` (expects host `192.168.3.203`, code produces `192.168.33.203`). Unrelated to this plan; not touched.
- The truncated banner in `notas-fiscais.tsx` still uses the NFS-e text and the `truncado` flag (separate NFS-e/NF-e texts are plan 59-04 by design).

## Known Stubs

None. `origem` is always "athos", `cobrancaBoletoId`/`boletoStatus` null, `titulos` [] and `vinculadaPorTitulo` false by contract in this plan; 59-02 fills them without changing the shape.

## Threat Flags

None beyond the plan's threat model: new routes are not `@Public` (C-1 test asserts it), proxies call `requireAdminSession`, SQL is parameterized SELECT only, file names go through `sanearNomeArquivo`, warnings log id and message only (D3 asserts no XML or chave).

## Self-Check: PASSED

- Created files exist (4 new files verified by test runs and grep); commits 00e35c8c, a6f9a777, 3a4c2676 are ancestors of HEAD.
