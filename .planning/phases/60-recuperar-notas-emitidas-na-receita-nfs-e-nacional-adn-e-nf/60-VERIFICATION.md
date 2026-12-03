---
phase: 60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf
verified: 2026-12-03T13:59:48Z
status: gaps_found
score: 57/59 must-haves verified (1 FAILED, 1 routed to human gate)
behavior_unverified: 0
overrides_applied: 0
covered_files: [".planning/phases/60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf/60-01-PLAN.md",".planning/phases/60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf/60-01-SUMMARY.md",".planning/phases/60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf/60-02-PLAN.md",".planning/phases/60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf/60-02-SUMMARY.md",".planning/phases/60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf/60-03-PLAN.md",".planning/phases/60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf/60-03-SUMMARY.md",".planning/phases/60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf/60-04-PLAN.md",".planning/phases/60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf/60-04-SUMMARY.md",".planning/phases/60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf/60-05-PLAN.md",".planning/phases/60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf/60-05-SUMMARY.md",".planning/phases/60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf/60-06-PLAN.md",".planning/phases/60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf/60-06-SUMMARY.md",".planning/phases/60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf/60-07-PLAN.md",".planning/phases/60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf/60-07-SUMMARY.md",".planning/phases/60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf/60-08-PLAN.md",".planning/phases/60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf/60-08-SUMMARY.md",".planning/phases/60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf/60-09-PLAN.md",".planning/phases/60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf/60-09-SUMMARY.md",".planning/phases/60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf/60-10-PLAN.md",".planning/phases/60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf/60-10-SUMMARY.md","apps/backend/prisma/migrations/20261203120000_add_notas_receita_adn/migration.sql","apps/backend/prisma/migrations/20261203130000_add_nfse_evento_adn/migration.sql","apps/backend/prisma/migrations/20261203140000_add_nfse_sugestao_vinculo/migration.sql","apps/backend/prisma/migrations/20261203150000_add_nota_entrada/migration.sql","apps/backend/prisma/schema.prisma","apps/backend/scripts/validar-cadeia-descartavel.sh","apps/backend/src/modules/cobranca/cobranca-notas-entrada.controller.ts","apps/backend/src/modules/cobranca/cobranca-notas-entrada.service.ts","apps/backend/src/modules/cobranca/cobranca-notas-entrada.test.ts","apps/backend/src/modules/cobranca/cobranca-notas.lista.test.ts","apps/backend/src/modules/cobranca/cobranca-notas.service.ts","apps/backend/src/modules/cobranca/cobranca-receita.controller.test.ts","apps/backend/src/modules/cobranca/cobranca-receita.controller.ts","apps/backend/src/modules/cobranca/cobranca-sugestoes-vinculo.controller.test.ts","apps/backend/src/modules/cobranca/cobranca-sugestoes-vinculo.controller.ts","apps/backend/src/modules/cobranca/cobranca.module.ts","apps/backend/src/modules/cobranca/dto/listar-notas-entrada.query.dto.ts","apps/backend/src/modules/integrations/athos/athos-clientes-por-documento.test.ts","apps/backend/src/modules/integrations/athos/athos.service.ts","apps/backend/src/modules/integrations/nfse/danfse-nacional-pdf.service.test.ts","apps/backend/src/modules/integrations/nfse/danfse-nacional-pdf.service.ts","apps/backend/src/modules/integrations/nfse/dfe-receita.job.ts","apps/backend/src/modules/integrations/nfse/dfe-receita.service.ts","apps/backend/src/modules/integrations/nfse/dfe-receita.test.ts","apps/backend/src/modules/integrations/nfse/nfe-distribuicao.service.ts","apps/backend/src/modules/integrations/nfse/nfe-distribuicao.test.ts","apps/backend/src/modules/integrations/nfse/nfe-distribuicao.util.ts","apps/backend/src/modules/integrations/nfse/nfe-manifestacao.service.ts","apps/backend/src/modules/integrations/nfse/nfe-manifestacao.test.ts","apps/backend/src/modules/integrations/nfse/nfe-manifestacao.util.ts","apps/backend/src/modules/integrations/nfse/nfse-adn-importacao.service.test.ts","apps/backend/src/modules/integrations/nfse/nfse-adn-importacao.service.ts","apps/backend/src/modules/integrations/nfse/nfse-receita-deploy.env.test.ts","apps/backend/src/modules/integrations/nfse/nfse-vinculo.service.test.ts","apps/backend/src/modules/integrations/nfse/nfse-vinculo.service.ts","apps/backend/src/modules/integrations/nfse/nfse-vinculo.util.test.ts","apps/backend/src/modules/integrations/nfse/nfse-vinculo.util.ts","apps/backend/src/modules/integrations/nfse/nfse-xml-parser.util.test.ts","apps/backend/src/modules/integrations/nfse/nfse-xml-parser.util.ts","apps/backend/src/modules/integrations/nfse/nfse.module.ts","apps/backend/src/types/nfse-node.d.ts","apps/frontend/scripts/checar-notas-entrada.mjs","apps/frontend/scripts/checar-notas.mjs","apps/frontend/scripts/checar-receita.mjs","apps/frontend/scripts/checar-shell-rotas.mjs","apps/frontend/src/app/api/cobranca/notas-entrada/[id]/[arquivo]/route.ts","apps/frontend/src/app/api/cobranca/notas-entrada/route.ts","apps/frontend/src/app/api/cobranca/notas/buscar-receita/route.ts","apps/frontend/src/app/api/cobranca/notas/buscar-receita/status/route.ts","apps/frontend/src/app/api/cobranca/notas/sugestoes-vinculo/[id]/[acao]/route.ts","apps/frontend/src/app/api/cobranca/notas/sugestoes-vinculo/route.ts","apps/frontend/src/app/contas-receber/_componentes/notas-fiscais.tsx","apps/frontend/src/app/contas-receber/_componentes/status-busca-receita.tsx","apps/frontend/src/app/contas-receber/_componentes/sugestoes-vinculo.tsx","apps/frontend/src/app/contas-receber/_shared/notas-util.ts","apps/frontend/src/app/contas-receber/_shared/receita-util.ts","apps/frontend/src/app/contas-receber/notas/page.tsx","apps/frontend/src/app/notas-entrada/notas-entrada-lista.tsx","apps/frontend/src/app/notas-entrada/notas-entrada-util.ts","apps/frontend/src/app/notas-entrada/page.tsx","apps/frontend/src/components/admin-shell/admin-shell.tsx","deploy/docker-compose.box.vps.yml","deploy/docker-compose.vps.yml","deploy/stack.env.example"]
covered_digest: "v4:sha256:5808c8e5ff199b44755ad82d2bde39ef4058769317b30f3e716a76285bc221f4"
gaps:
  - truth: "60-09 must-have 5 and Pitfall 8: only NF-e in which the company is the destinatario (and not the emitente) become NotaEntrada; third-party documents are ignored; the Ciencia da Operacao (210210) is sent only for purchases"
    status: failed
    reason: "classificarDocumentoNfe() classifies a resNFe as an entry with `entrada: emitente !== alvo` and never checks the destinatario. resNFe carries no destinatario, so a document where the company is neither emitente nor destinatario (third-party interest, which Pitfall 8 itself names) becomes a NotaEntrada with cienciaStatus 'pendente', and registrarCienciasPendentes() selects it and sends the irreversible 210210 once NFE_DISTRIBUICAO_ATIVA=true. The unit tests do not cover this case: the resNFe fixture has no destinatario and the Pitfall 8 test only uses emitente=ALVO, a procNFe with another destinatario, an invalid key and an unknown schema. Current production effect is nil because the flag defaults to false."
    artifacts:
      - path: "apps/backend/src/modules/integrations/nfse/nfe-distribuicao.util.ts"
        issue: "resumo branch of classificarDocumentoNfe sets entrada = emitente !== alvo (line 252); no destinatario criterion"
      - path: "apps/backend/src/modules/integrations/nfse/nfe-distribuicao.service.ts"
        issue: "gravarDocumento (lines 295-325) creates NotaEntrada (origem sefaz or sefaz-hom, cienciaStatus 'pendente') for any such resumo"
      - path: "apps/backend/src/modules/integrations/nfse/nfe-manifestacao.service.ts"
        issue: "candidate query (lines 119-129) selects every pendente NF-e of the origin with no destinatario condition before enviarCiencia"
    missing:
      - "Decide, before any 210210 can be sent, how the destinatario is established for documents that come only as resNFe (the resNFe does not carry it; the procNFe does)"
      - "Keep third-party-interest documents out of NotaEntrada and out of the ciencia candidate set (Pitfall 8)"
      - "Add tests: a resNFe with emitente != alvo and destinatario != alvo creates no NotaEntrada and sends no evento; the candidate query excludes it"
deferred: []
human_verification:
  - test: "Visual/browser review of /contas-receber/notas (Buscar notas na Receita button, Receita/Cancelada seals, suggestions panel, status line) and /notas-entrada (filters, URL state, XML/PDF downloads, disabled buttons with explanation)"
    expected: "Matches the plans; no broken layout; messages in Portuguese"
    why_human: "Screens were not browser-tested (accepted caveat); the 60-06, 60-08 and 60-10 SUMMARYs list this as pending"
  - test: "After the gap above is closed and deployed, run the live ADN import once (button) and read GET /cobranca/notas/buscar-receita/status; compare the imported counts with the Receita"
    expected: "Counts plausible; no duplicate notes; cancelled notes marked, not deleted; DANFSe shows the emission time in Brasilia (16:49, not 19:49)"
    why_human: "The real ADN import has not been run through the new code (accepted caveat) and it writes to the production database"
  - test: "PG 9.0.5 live behaviour of buscarClientesPorDocumentos, buscarTitulosClienteContasReceber and buscarNomesClientes"
    expected: "Queries execute on the Athos server (192.168.33.198) without error; no write"
    why_human: "Accepted caveat; not executed by this verifier (no access to production Athos)"
  - test: "SEFAZ homologation gate (60-09 / 60-10): NFE_DISTRIBUICAO_ATIVA=true with NFE_DISTRIBUICAO_AMBIENTE empty or homologacao, then at least one Ciencia (210210) accepted (cStat 135/136 or 573) recorded in the 60-10 SUMMARY before any NFE_DISTRIBUICAO_AMBIENTE=producao"
    expected: "cienciasHomologacao >= 1 in the status; no producao request before that"
    why_human: "Accepted caveat: the SEFAZ homologation gate is a pending human step. The code does not enforce it (see Human-gate note below)"
  - test: "Confirm the VPS stack.env intends NFSE_ADN_SYNC_ATIVA=true (compose default is true) and NFE_DISTRIBUICAO_ATIVA=false (compose default)"
    expected: "Daily job at 04:10 America/Sao_Paulo only when the flag is exactly 'true'"
    why_human: "Deployment configuration is outside the repository"
---

# Phase 60: Recuperar notas emitidas na Receita (NFS-e Nacional ADN e NF-e) Verification Report

**Phase Goal:** Recover, from the Receita, the notes issued by CNPJ 62.391.927/0001-57: NFS-e via the ADN distribution API (NSU, A1 certificate) and, if feasible, NF-e via NFeDistribuicaoDFe/SEFAZ; import XML/PDF, avoid duplicates by access key, and link (automatically or as a suggestion) to the Contas a Receber title.
**Verified:** 2026-12-03T13:59:48Z
**Status:** gaps_found
**Re-verification:** No, initial verification
**Branch / HEAD:** feat/fase-60-notas-receita at ed40ef18. Commit c1505a31 (60-10 SUMMARY) is an ancestor of HEAD. The merge commit ed40ef18 changes no file under the phase-60 paths (diff against c1505a31 is empty), so the verified code is the code at c1505a31.

## Verdict

- **NFS-e side (ADN, plans 01-08): achieved in code.** The cursor, dedupe, cancellation, title-linking, migration, job and UI invariants requested for review all hold, and the backend and frontend test and type checks pass.
- **NF-e side (SEFAZ, plans 09-10): one must-have FAILED.** Documents are classified as purchases on `emitente != company` only. The company's destinatario role is never checked for resNFe documents, and the irreversible 210210 event targets every such document. The gap is scoped to the NF-e path, which is behind `NFE_DISTRIBUICAO_ATIVA` (default false). It has no production effect today, but it must be closed before the flag is enabled anywhere.
- **Gating defaults hold:** `NFE_DISTRIBUICAO_ATIVA` defaults to off and `NFE_DISTRIBUICAO_AMBIENTE` to homologacao, and both gate every SEFAZ request, including 210210.

## Focus invariants (requested for review)

| # | Invariant | Status | Evidence |
|---|-----------|--------|----------|
| 1 | ADN cursor advances only after a batch is saved | VERIFIED | `nfse-adn-importacao.service.ts:160-191`: documents processed in sequence; both cursors upserted only after the batch (lines 175-190). A throw inside a batch goes to the catch at 194-197, which rethrows without touching cursors. Tests "falha ao gravar no lote 2: cursor fica no lote 1" (`.test.ts:216`) and "falha no meio do lote nao move nenhum dos dois cursores" (`:790`) are in the jest run that passed. |
| 2 | Dedupe by chave | VERIFIED | Prestador NFS-e: `findFirst` by `chaveAcesso` (`:372-375`); numero fallback only when the existing row has no chave and `dataEmissao` is within 2 days (`:376-387`). Tomador NFS-e: `NotaEntrada.findUnique` by chave (`:314`), backed by a UNIQUE index in the schema and in migration `NotaEntrada_chaveAcesso_key`. Note: `NfseEmitida.chaveAcesso` has only a non-unique index, so dedupe there depends on the advisory lock, which the orchestrator provides. |
| 3 | Cancellation never deletes notes | VERIFIED | No `delete`/`deleteMany` on `NfseEmitida` or `NotaEntrada` in any phase-60 service (grep empty). `aplicarCancelamentosPendentes` (`nfse-adn-importacao.service.ts:264-297`) only sets `canceladaEm`; the only `deleteMany` is on `NfseEmitidaTitulo` links (`:288`), as specified. The SEFAZ path only sets `canceladaEm` (`nfe-distribuicao.service.ts:289-292`). `NfseEventoAdn` has no FK. |
| 4 | Auto-link only on one unambiguous match | VERIFIED | `nfse-vinculo.util.ts:95-100`: more than one client gives suggestions; automatic only when exactly one client and exactly one candidate lies within R$2,00 and 30 days. `nfse-vinculo.service.ts:169-197` writes the `NfseEmitidaTitulo` link and an audit row with status `automatica` in one transaction. Tests at `.test.ts:151, :187, :218`. |
| 5 | Additive-only migrations | VERIFIED | The four `migration.sql` files contain only `ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS` and `CREATE [UNIQUE] INDEX IF NOT EXISTS`. No DROP, ALTER TYPE, UPDATE or DELETE. `NotaEntrada` is DDL only. Chain check on a disposable `postgres:16-alpine` container at 127.0.0.1:55460 (removed afterwards): full `prisma migrate deploy` succeeded, the latest migration re-applied cleanly, the 9 expected objects are present, and there is no schema drift on the phase-60 models. The production database and Athos were not touched. |
| 6 | `NFE_DISTRIBUICAO_ATIVA` default false gates every SEFAZ request | VERIFIED | Three independent checks, each before any DB read or network call: `dfe-receita.service.ts:121` (orchestrator), `nfe-distribuicao.service.ts:128` (`consultar`, before `findUnique` and before any axios call), `nfe-manifestacao.service.ts:91` (`registrarCienciasPendentes`, before the DB read and cert load). Only two callers exist (`dfe-receita.service.ts:124, :131`). Only the exact string `"true"` enables. Defaults: `deploy/docker-compose.vps.yml:172`, `deploy/docker-compose.box.vps.yml:158`, `deploy/stack.env.example:223`. |
| 7 | `NFE_DISTRIBUICAO_AMBIENTE` default homologacao | VERIFIED | `lerAmbienteNfe` (`nfe-distribuicao.util.ts:43-45`) returns `producao` only for the exact string. It drives URL, tpAmb, origem and cursor in `consultar` (`nfe-distribuicao.service.ts:111, 132-133, 153, 159`) and the 210210 URL and tpAmb (`nfe-manifestacao.service.ts:95-98`, `nfe-manifestacao.util.ts:54-56`). Defaults: `docker-compose.vps.yml:173`, `stack.env.example:227`. Matrix tests at `nfe-manifestacao.test.ts:306-350` and `nfe-distribuicao.test.ts` pass. |
| 8 | 210210 (irreversible) gated by the same flag and ambiente | VERIFIED | Same gate as 6 and 7. Signing is RSA-SHA1 / C14N 1.0 / enveloped (`nfe-manifestacao.util.ts:111-131`). A test verifies the signature with the library's own `checkSignature` and checks that an altered byte fails (`nfe-manifestacao.test.ts:112-119`). The 30-per-cycle, 3-attempt and no-retry-on-network limits are covered by tests at `:377, :507, :516`. |
| 9 | Production 210210 only after an accepted homologation Ciencia | NOT ENFORCED IN CODE (human gate) | 60-10 must-have 2 says production is used only after at least one Ciencia is accepted in homologation. The code only reads the environment variable; `status()` reports `cienciasHomologacao` but nothing blocks producao. The request accepts this as a pending human step. Recorded here, not failed. |

## Must-have results by plan

| Plan | Truths | Verified | Failed | Human gate | Notes |
|------|--------|----------|--------|------------|-------|
| 60-01 ADN tracer, cursor, POST buscar-receita | 6 | 6 | 0 | 0 | 409 on concurrency via `DfeReceitaService.executar` (`dfe-receita.service.ts:97-101`) and controller (`cobranca-receita.controller.ts:45-47`). Migration validated (see invariant 5). |
| 60-02 List with seals, tomador without client, button | 4 | 4 | 0 | 0 | `nomeCliente` falls back to `tomadorNome` when `idclienteAthos` is 0 (`cobranca-notas.service.ts:202`); the `#id` badge shows only when identified (`notas-fiscais.tsx:450`). Proxy requires admin session. |
| 60-03 Cancellation events and DANFSe in Brasilia | 5 | 5 | 0 | 0 | Pending events persisted in `NfseEventoAdn` and applied on later runs (`nfse-adn-importacao.service.ts:492, 520` tests). DANFSe: `danfse-nacional-pdf.service.ts` shifts `dataHoraEmissaoNfse` and `dataHoraEmissaoDps` by -3 h on a copy and leaves competência and XML untouched; `nfse-node` 0.3.2 `formatarDataHora` formats in UTC, so the shift is correct. See W1 for a latent limit. |
| 60-04 Title link, suggestions, audit, undo | 6 | 6 | 0 | 0 | Athos reads are read-only: `athos.service.ts:1234` (`buscarNomesClientes`, errors swallowed for display only), `:1271` (`buscarClientesPorDocumentos`, errors propagate), `:2486` (`buscarTitulosClienteContasReceber`). Confirm/reject/undo return 404/409 as specified (`nfse-vinculo.service.ts:292-352`). See W4 and W5. |
| 60-05 Single orchestrator, daily job, advisory lock | 5 | 5 | 0 | 0 | `@Cron("10 4 * * *", { timeZone: "America/Sao_Paulo" })` (`dfe-receita.job.ts:24`); kill switch is the exact string `"true"` (`:26`); compose default `NFSE_ADN_SYNC_ATIVA:-true` (`docker-compose.vps.yml:170`). Single-flight boolean plus `pg_try_advisory_xact_lock` (`pesquisa-trava.ts`, reused). See W2. |
| 60-06 Suggestion UI and status line | 5 | 5 | 0 | 0 | `sugestoes-vinculo.tsx` uses an in-flight set so each row accepts one click at a time. All new proxies require admin session and use allow-lists (`api/cobranca/notas/sugestoes-vinculo/[id]/[acao]/route.ts`). |
| 60-07 Notas de entrada (NotaEntrada, tomador, cancel, XML/PDF) | 8 | 8 | 0 | 0 | Tomador cursor `adn-nfse-tomador` (`nfse-adn-importacao.service.ts:17, 110-115`). List excludes `sefaz-hom` (`cobranca-notas-entrada.service.ts:12, 64, 128`) and does not select `xml`. Filename sanitized by `sanearNomeArquivo`. No Athos write. Migration is DDL only. |
| 60-08 Notas de Entrada page | 5 | 5 | 0 | 0 | Route `/notas-entrada` in the admin menu (`admin-shell.tsx:24`). Proxies allow-list parameters and pass binary downloads. Disabled buttons when `xmlCompleto` is false (`notas-entrada-util.ts:109-111`). Visual check pending (human). |
| 60-09 NF-e de compra via SEFAZ (flag, cursors, 137/656 wait) | 8 | 7 | 1 | 0 | Verified: flag and ambiente gates; per-ambient cursor and origin; ascending NSU; wait persisted before any POST (`nfe-distribuicao.service.ts:138-141`); mTLS with `rejectUnauthorized: true` and TLS 1.2 minimum (`nfe-distribuicao.util.ts:305-313`); 5 MiB limit on docZip (`:181-195`); 90-day window accepted. **FAILED: truth 5 (destinatario), see the gap above.** |
| 60-10 Ciencia da Operacao (210210) | 7 | 6 | 0 | 1 | Verified: flag, origin split, 30 per cycle, 3 attempts, network error does not count, duplicate 573 counts as sent, own-company keys skipped (`nfe-manifestacao.service.ts:134`). Human gate: production only after an accepted homologation Ciencia (invariant 9). The candidate set inherits the destinatario gap. |

Totals: 59 truths, 57 verified, 1 FAILED, 1 routed to the human gate. Score 57/59. Phase 60 has no separate ROADMAP "Success Criteria" block, so the must-haves are the plan frontmatter truths.

## Behavioral and automated checks

| Check | Command | Result |
|-------|---------|--------|
| Backend types | `node node_modules/typescript/bin/tsc --noEmit -p apps/backend/tsconfig.json` | exit 0 |
| Frontend types | `node node_modules/typescript/bin/tsc --noEmit -p apps/frontend/tsconfig.json` | exit 0 |
| Backend tests | `npm --prefix apps/backend run test -- nfse nfe dfe cobranca --no-coverage` | 61 suites passed, 894 tests passed, 0 failed. 2 suites / 19 tests skipped by their own guards (clone-dependent suites). |
| Frontend static checks | `node apps/frontend/scripts/checar-*.mjs` (20 scripts) | all exit 0 |
| Migration chain | `bash apps/backend/scripts/validar-cadeia-descartavel.sh <sql> 9 <regex>` | OK: 9 expected objects, idempotent re-apply, no drift; container removed |

Not run, by design or by scope: `next build` (prohibited by the request), any call to ADN or SEFAZ, any access to production Athos or production containers, reading of secrets or certificates, and the Athos PG 9.0 compatibility test `athos-clientes-por-documento.test.ts` (it is outside the allowed jest pattern; see W4).

## Requirements coverage (REC60-01 to REC60-11)

| Requirement | Declared by | Status |
|-------------|-------------|--------|
| REC60-01, REC60-02 | 60-01 | Covered by invariants 1-2 and the tracer tests |
| REC60-03 | 60-02 | Covered (list seals, tomador name, button) |
| REC60-04, REC60-05 | 60-03 | Covered (cancellation events, DANFSe time) |
| REC60-06 | 60-04 | Covered (suggestions, auto-link rule, audit, undo) |
| REC60-07, REC60-08 | 60-06 (and 60-05 for REC60-08) | Covered (suggestion UI, status line, daily job, single orchestrator) |
| REC60-09 | 60-07, 60-08 | Covered (NotaEntrada, page, downloads) |
| REC60-10 | 60-09 | Partially: the destinatario criterion for NF-e is not met (gap) |
| REC60-11 | 60-10 | Partially: the ciencia inherits the same gap |

All 11 IDs are claimed by plan frontmatter. **REC60-01 to REC60-11 are not defined anywhere in the repository** (`.planning/REQUIREMENTS.md` has no REC60 entries). Coverage was therefore judged against the ROADMAP goal and the plan truths. See W3.

## Anti-patterns

- No debt markers (TBD, FIXME, XXX) in the changed code. No TODO, HACK or PLACEHOLDER markers in phase-60 files. The one hit (`athos.service.ts:3140`, "TODOS") is Portuguese prose in pre-existing code.
- No `console.*` calls in changed backend code. No `rejectUnauthorized: false` anywhere in the changed files.
- No stub patterns found in the new services: each one reads or writes real data, and the tests exercise them.

## Warnings (non-blocking)

- **W1. Latent limit on pending cancellation events.** `aplicarCancelamentosPendentes` reads at most 1000 pending events per pass, ordered by NSU (`nfse-adn-importacao.service.ts:265-269`). Events whose notes never arrive stay pending and keep occupying that window. With more than 1000 such orphans, later cancellations would never be applied, which breaks 60-03 truth 2 at scale. The 60-03 SUMMARY records the limit as T-60-11. Realistic exposure is low.
- **W2. One advisory transaction spans the whole run.** `comTravaAdvisory` wraps `rodar()` (`dfe-receita.service.ts:100`), and the helper's timeout is 15 minutes (`pesquisa-trava.ts`). Worst-case timeouts (30 s per request across up to 100 ADN batches, 40 NF-e batches and 30 Ciencias) can exceed 15 minutes. Then the lock is released early, the button returns 502 while work continues, and a second replica could start. The writes are idempotent, so no data corruption is expected.
- **W3. Requirement definitions missing.** REC60-01 to REC60-11 have no definitions in the repository (see Requirements coverage).
- **W4. Athos PG 9.0 compatibility is verified by reading, not by execution.** The three new queries use only `REGEXP_REPLACE(..., 'g')`, `= ANY($1)`, `TRIM`, `COALESCE`, `LEFT JOIN` and `||`, all of which exist in PostgreSQL 9.0 by my reading. The static-check test `athos-clientes-por-documento.test.ts` was not run under the allowed jest pattern. Live 9.0.5 behaviour is an accepted caveat.
- **W5. Client ID set before confirmation.** `nfse-vinculo.service.ts:166-167` and `:216` set `idclienteAthos` from a unique CPF/CNPJ match even when the note only gets suggestions. 60-04 says `idclienteAthos` changes on auto-link. Effect: client-scoped note views may show the note before a title is confirmed. Informational.
- **W6. NF-e cancellation events for unknown notes are dropped.** `nfe-distribuicao.service.ts:284-288` ignores a 110111 event when the note is not stored, with no trail, unlike the ADN path (`NfseEventoAdn`). Informational.

## Human-gate note (code not enforcing a documented gate)

The 60-10 rule that production Ciencia requires a prior accepted homologation Ciencia is a documented human step. The code does not enforce it: `NFE_DISTRIBUICAO_AMBIENTE=producao` is accepted without any check. This is covered by the accepted caveat "SEFAZ homologation gate is a pending human step" and is listed under Human Verification, not as a gap. Once the destinatario gap is fixed, the enablement procedure should be followed exactly.

## Gaps Summary

One FAILED must-have, scoped to the NF-e / Ciencia path (plans 60-09 and 60-10):

- A document in which the company is neither the emitente nor the destinatario is turned into a purchase (NotaEntrada) and into an irreversible 210210 candidate, because the resNFe classification only compares the emitente. Pitfall 8 forbids this. The flag is off by default, so there is no present production effect. It must be closed before `NFE_DISTRIBUICAO_ATIVA=true` is used in any environment. The decision needed from the developer is how the destinatario is established for resNFe-only documents. Options include restricting the ciencia to documents whose destinatario is confirmed by a procNFe, or stating explicitly that the SEFAZ rejection is the only protection, and accepting that risk.

The ADN / NFS-e path (plans 01-08) and the migrations, flags and orchestrator are verified. They need no rework.

## Recommended next step

Run `/gsd-plan-phase 60 --gaps` for the destinatario gap, with the tests listed above. Do not enable `NFE_DISTRIBUICAO_ATIVA` until it is closed and the homologation gate is recorded. The human checks above can run in parallel.

---

_Verified: 2026-12-03T13:59:48Z_
_Verifier: Claude (gsd-verifier), Haiku 5.5_

## Gap resolution (2026-12-03, orchestrator, after the verifier run)

The frontmatter above is the verifier's original result and was not edited.

- **60-09 truth 5 (destinatario of resNFe): not a defect.** NT 2014.002 v1.40 (07/2026), distribution table, row "Resumo de NF-e": Emitente Nao, Destinatario Sim, Transportador Nao, Terceiros Nao. A resNFe is only distributed to the destinatario; transportador and autXML receive the full NF-e, where the destinatario is already checked. The "resNFe with another destinatario" case does not occur, so no test was added for it. The rule is now documented in `classificarDocumentoNfe`. The NT was read from a third-party copy, not from the Fazenda portal.
- **New defect found and fixed:** since 07/2026 the emitente CNPJ, and so the access key, may contain letters. The code required 44 digits and counted those notes as `invalido` while the cursor advanced, losing them. Fixed with `chaveNfeValida`, with tests.
- **Still open before enabling `NFE_DISTRIBUICAO_ATIVA`:** confirm no other consumer of the CNPJ's NSU, and one Ciencia accepted in homologacao.
