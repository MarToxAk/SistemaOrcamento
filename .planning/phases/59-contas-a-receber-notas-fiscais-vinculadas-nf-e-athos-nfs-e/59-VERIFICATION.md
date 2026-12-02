---
phase: 59-contas-a-receber-notas-fiscais-vinculadas-nf-e-athos-nfs-e
verified: 2026-12-02T20:50:00Z
status: human_needed
score: 28/30 must-haves verified
covered_files: [".planning/phases/59-contas-a-receber-notas-fiscais-vinculadas-nf-e-athos-nfs-e/59-01-PLAN.md",".planning/phases/59-contas-a-receber-notas-fiscais-vinculadas-nf-e-athos-nfs-e/59-01-SUMMARY.md",".planning/phases/59-contas-a-receber-notas-fiscais-vinculadas-nf-e-athos-nfs-e/59-02-PLAN.md",".planning/phases/59-contas-a-receber-notas-fiscais-vinculadas-nf-e-athos-nfs-e/59-02-SUMMARY.md",".planning/phases/59-contas-a-receber-notas-fiscais-vinculadas-nf-e-athos-nfs-e/59-03-PLAN.md",".planning/phases/59-contas-a-receber-notas-fiscais-vinculadas-nf-e-athos-nfs-e/59-03-SUMMARY.md",".planning/phases/59-contas-a-receber-notas-fiscais-vinculadas-nf-e-athos-nfs-e/59-04-PLAN.md",".planning/phases/59-contas-a-receber-notas-fiscais-vinculadas-nf-e-athos-nfs-e/59-04-SUMMARY.md",".planning/phases/59-contas-a-receber-notas-fiscais-vinculadas-nf-e-athos-nfs-e/59-05-PLAN.md",".planning/phases/59-contas-a-receber-notas-fiscais-vinculadas-nf-e-athos-nfs-e/59-05-SUMMARY.md","apps/backend/src/modules/cobranca/cobranca-notas-situacao.util.test.ts","apps/backend/src/modules/cobranca/cobranca-notas-situacao.util.ts","apps/backend/src/modules/cobranca/cobranca-notas-titulos.clone.it.test.ts","apps/backend/src/modules/cobranca/cobranca-notas-titulos.controller.ts","apps/backend/src/modules/cobranca/cobranca-notas-titulos.service.ts","apps/backend/src/modules/cobranca/cobranca-notas-titulos.test.ts","apps/backend/src/modules/cobranca/cobranca-notas.controller.ts","apps/backend/src/modules/cobranca/cobranca-notas.lista.test.ts","apps/backend/src/modules/cobranca/cobranca-notas.nfe-athos.clone.it.test.ts","apps/backend/src/modules/cobranca/cobranca-notas.nfe-download.test.ts","apps/backend/src/modules/cobranca/cobranca-notas.service.ts","apps/backend/src/modules/cobranca/cobranca.module.ts","apps/backend/src/modules/cobranca/dto/baixar-notas-zip.dto.ts","apps/backend/src/modules/cobranca/dto/listar-notas.query.dto.ts","apps/backend/src/modules/cobranca/dto/notas-por-titulos.dto.ts","apps/backend/src/modules/integrations/athos/athos-nfe-chave.util.test.ts","apps/backend/src/modules/integrations/athos/athos-nfe-chave.util.ts","apps/backend/src/modules/integrations/athos/athos-notas-fiscais.test.ts","apps/backend/src/modules/integrations/athos/athos.service.nfe-emitidas.test.ts","apps/backend/src/modules/integrations/athos/athos.service.nfe-titulos.test.ts","apps/backend/src/modules/integrations/athos/athos.service.ts","apps/frontend/scripts/checar-notas-titulo.mjs","apps/frontend/scripts/checar-notas.mjs","apps/frontend/src/app/api/cobranca/nfe/[idnota]/danfe/route.ts","apps/frontend/src/app/api/cobranca/nfe/[idnota]/xml/route.ts","apps/frontend/src/app/api/cobranca/notas/por-titulos/route.ts","apps/frontend/src/app/api/cobranca/notas/route.ts","apps/frontend/src/app/api/cobranca/notas/sem-nota/resumo/route.ts","apps/frontend/src/app/api/cobranca/notas/zip/route.ts","apps/frontend/src/app/contas-receber/[idcliente]/_abas/aba-boletos.tsx","apps/frontend/src/app/contas-receber/[idcliente]/_abas/aba-contas-em-aberto.tsx","apps/frontend/src/app/contas-receber/[idcliente]/_abas/aba-notas.tsx","apps/frontend/src/app/contas-receber/[idcliente]/_abas/compartilhado.tsx","apps/frontend/src/app/contas-receber/[idcliente]/_abas/use-dados-cliente.ts","apps/frontend/src/app/contas-receber/_componentes/boleto-detalhe.tsx","apps/frontend/src/app/contas-receber/_componentes/boletos-consolidados.tsx","apps/frontend/src/app/contas-receber/_componentes/notas-do-titulo.tsx","apps/frontend/src/app/contas-receber/_componentes/notas-fiscais.tsx","apps/frontend/src/app/contas-receber/_shared/notas-titulo-util.ts","apps/frontend/src/app/contas-receber/_shared/notas-util.ts","apps/frontend/src/app/contas-receber/notas/page.tsx","apps/frontend/src/app/contas-receber/page.tsx"]
covered_digest: "v4:sha256:d77fe9987c44bf1e4d710364f15b6b51d484fb4b8a192bc84cdccd4ce0eb2e2d"
behavior_unverified: 1
overrides_applied: 0
behavior_unverified_items:
  - truth: "Boleto-row notes are fetched once per list load (dashboard: one batched pass over all loaded titles; Boletos tab: zero extra requests; BoletoDetalhe: POST only for title ids the list did not supply), and a superseded list load does not overwrite newer results"
    test: "Open /contas-receber with DevTools Network open, expand boleto rows on the dashboard and in a client's Boletos tab, then change the list filter or reload quickly (local stack pointed at the clone only)"
    expected: "One POST /api/cobranca/notas/por-titulos per 200 title ids per list load and none on row expansion; a late batch response from a replaced load does not replace newer notes"
    why_human: "Request-count and stale-result behavior live in React effects (notasConhecidas cache merge, ignorar cancellation flag). No test exercises them; presence and wiring cannot prove them"
human_verification:
  - test: "Notes page /contas-receber/notas (local stack on the clone): NF-e rows show number, series, key, date, value, Cancelada and XML Indisponivel pills, model label (NF-e / NFC-e / Modelo N), linked titles and the Boleto column from origem"
    expected: "Cancelled and XML-less notes are visible, not hidden; Boleto column reads Sem boleto for Athos-only notes"
    why_human: "Rendered layout and pill appearance cannot be checked by grep; the SUMMARY states the screens were not browser-tested"
  - test: "On /contas-receber/notas, click PDF, XML and PDF e XML (ZIP) on an NF-e row, and select several NF-e rows and download the ZIP"
    expected: "Downloads go to /api/cobranca/nfe/<idnota>/danfe, /xml and the ZIP proxy with nfe items by idnota; a note without stored XML has PDF and XML disabled; a 404 marks the row and creates no file"
    why_human: "Requires a running browser session and a real download; the request shape is verified statically only"
  - test: "Client titles tab (/contas-receber/<id>, Titulos em aberto): seals Sem Nota, NF-e Cancelada, Nao Exige Nota; button 'Somente Sem Nota Fiscal (N)' sets semnota=1 and shows 'X de Y'; button is disabled while notes are still loading"
    expected: "Seals follow the boleto-gate rule; the filter never shows a false Sem Nota when notes are unavailable"
    why_human: "Visual state and disabled-while-loading timing need a browser"
  - test: "Dashboard /contas-receber: client rows with open titles lacking a note show an 'N sem nota' pill linking to /contas-receber/<id>?semnota=1"
    expected: "Pill count matches the resumo endpoint; link opens the client with the filter on"
    why_human: "Visual placement and the link navigation need a browser"
  - test: "Client Notas tab (aba Notas): unified list includes NF-e linked through a title with the 'Vinculada por Titulo' pill; the old 'Notas Fiscais Athos' section is gone; 'Buscar por numero da nota' filters by exact number"
    expected: "No 'Notas Fiscais Athos' section; search applies on Buscar or Enter"
    why_human: "Rendered result and the search interaction need a browser"
  - test: "Fail-safe check: with the Athos notes readers unavailable (clone stopped or the por-titulos proxy blocked in DevTools), the titles tab, expanded boleto row and dashboard fall back to the previous rendering"
    expected: "No 'Sem Nota' seal appears for titles whose situation is unknown; the NFS-e part still renders"
    why_human: "UI fallback behavior needs a live failure injected in the browser; backend degradation is covered by unit tests"
---

# Phase 59: Contas a Receber: notas fiscais vinculadas (NF-e Athos + NFS-e) Verification Report

**Phase Goal:** No Contas a Receber, cada titulo e cada cliente mostram todas as notas fiscais vinculadas: NF-e/NFC-e emitidas no Athos (numero, serie, chave, data, valor, status, DANFE/XML quando houver) e NFS-e de servico emitidas pelo sistema (NFS-e Nacional e historico iiBrasil), com filtro/coluna de nota, indicacao de titulo sem nota e acesso ao PDF/XML.
**Verified:** 2026-12-02T20:50:00Z
**Status:** human_needed
**Re-verification:** No (initial verification; no prior 59-VERIFICATION.md)
**Branch / HEAD:** feat/notas-fiscais-contas-receber @ 82ee6e68 (phase range 4138a8db^..HEAD contains only phase 59 commits)

## Goal Achievement

The goal is achieved in code. Every must-have truth from the five plans was checked against the source, the Athos clone (127.0.0.1:5440, PostgreSQL 14.24, read-only except for the clone-only write tests of other phases), and the executable checks. No truth FAILED. The remaining items need a browser (visual and interaction checks), plus one request-count/staleness invariant that no test exercises.

Roadmap success criteria: the ROADMAP Phase 59 section defines a goal and plans but no separate Success Criteria list, so the plan must_haves are the verification contract (Step 2b).

### Observable Truths

| #  | Plan | Truth (short)                                                                                   | Status                | Evidence |
|----|------|-------------------------------------------------------------------------------------------------|-----------------------|----------|
| 1  | 01   | GET /cobranca/notas lists NF-e note-first from `nota` (key not null, one row per idnota, cancelled included, newest first, cap 500, truncadoNfe) | ✓ VERIFIED | `listarNfesEmitidas` (athos.service.ts:2917) selects no XML text (only `n.xml IS NOT NULL`), `LIMIT` = limite+1; `listarNfeEmitidas` in cobranca-notas.service.ts:209 cuts at LIMITE_LISTA_NFE=500; clone I1 passed (500 rows, 17 cancelled, same ids as direct SQL) |
| 2  | 01   | D-18: no predicate on nota.modelo; list returns modelo, table labels it                        | ✓ VERIFIED           | grep of phase readers: `modelo` only selected/passed through (athos.service.ts:2958, 3362; cobranca-notas.service.ts:232); `rotuloModeloNota` in notas-fiscais.tsx:572; clone G7 modelo set = [55] |
| 3  | 01   | D-05 additive contract (nfse unchanged; nfe gains idnota, modelo, serie, chave, cancelada, temXml, origem, vinculadaPorTitulo; top level gains truncadoNfse/truncadoNfe) | ✓ VERIFIED | `ListaNotasFiscais` interface (cobranca-notas.service.ts:51-77) and `NotaNfeLista` shape; listar() return at line 200 |
| 4  | 01   | NFC-02: DANFE and XML by idnota; ZIP accepts nfe items by idnota (legacy pair still accepted)  | ✓ VERIFIED           | Routes `nfe/:idnota/danfe`, `nfe/:idnota/xml` (cobranca-notas.controller.ts:37,46); `baixarNfeDanfe/baixarNfeXml` (service:374,389); `NotaNfeZipDto` (dto/baixar-notas-zip.dto.ts) with idnota branch; clone I3-I6 (PDF starts %PDF from real nota.xml, XML byte-equal, ZIP starts PK) |
| 5  | 01   | End-to-end proof on the clone with real data (500 newest keyed notes, same counts, real DANFE) | ✓ VERIFIED        | `cobranca-notas.nfe-athos.clone.it.test.ts` ran unskipped in the clone run (8 suites / 129 tests passed, 0 skipped); see Verification Runs |
| 6  | 01   | In the browser: notes page lists NF-e (with and without boleto), PDF button calls /api/cobranca/nfe/<idnota>/danfe, ZIP selection sends nfe by idnota | ? UNCERTAIN (human) | Wiring verified statically (notas-fiscais.tsx:267-294; proxy `api/cobranca/nfe/[idnota]/danfe/route.ts`); the browser run is listed under human_verification |
| 7  | 01   | Athos read-only; parameterized SELECT with PG 9.0-compatible constructs; failing Athos becomes avisoNfe without breaking NFS-e | ✓ VERIFIED (caveat: live 9.0.5 unverified) | Static grep: no write verb and no FILTER/LATERAL/jsonb/DISTINCT ON/json_ in phase readers (only in comments); failure path: `listarNfeEmitidas` catch returns nfeBase [] + avisoNfe (service:253); test L8 and L14 pass |
| 8  | 02   | Client union (nota.idcliente plus notes linked via venda_nota to a client title); vinculadaPorTitulo; global list shows each note once | ✓ VERIFIED | SQL `(n.idcliente = $k OR EXISTS (venda_nota JOIN conta_receber ...))` and `n.idcliente IS DISTINCT FROM $k AS vinculada_por_titulo` (athos.service.ts:2930-2958); one SELECT over `nota` so no duplicates; clone I7 and I11 pass |
| 9  | 02   | Each NF-e carries titulos and origem ('boleto' with cobrancaBoletoId/boletoStatus of newest non-cancelled boleto, else 'athos') | ✓ VERIFIED | `titulosEBoletosDasNotas` (service:263-312), `buscarTitulosDasNotas` (athos.service.ts:3014); tests L10/L11 and clone I9/I11 |
| 10 | 02   | Exact numero filter (digits up to 15) on NF-e (nota.numero) and NFS-e (numeroNfse); each kind capped at 500 with its own truncado | ✓ VERIFIED | `ListarNotasQueryDto.numero`; `n.numero = $n` (athos.service.ts:2936); `where.numeroNfse` (service:145); separate `truncadoNfse`/`truncadoNfe`; clone I8 and test L12 |
| 11 | 02   | Null numero derived from key positions 26-34; blank or malformed key gives null                  | ✓ VERIFIED | `numeroDaChave` (athos-nfe-chave.util.ts): `slice(25, 34)`, 44-digit check, leading zeros stripped; clone I10 (5 notes) |
| 12 | 02   | SQL SELECT-only, parameterized, PG 9.0-compatible; D-18 no modelo predicate in the union or title reader | ✓ VERIFIED (caveat: live 9.0.5 unverified) | Static grep as in truth 7; `DISTINCT` in buscarTitulosDasNotas is a SELECT DISTINCT (allowed in 9.0) |
| 13 | 03   | Sem nota rule: com_nota (lote NFS-e, active keyed NF-e, or NFS-e local with numero); nfe_cancelada; isento for CAN and negative value; sem_nota | ✓ VERIFIED | `classificarSituacaoNotaTitulo` (cobranca-notas-situacao.util.ts:24-36) with rule order isento > com_nota > nfe_cancelada > sem_nota; tests P1 and util test |
| 14 | 03   | Parity with the boleto gate verificarNFTitulos (semNota equals tipoNf null for every non-isento title) | ✓ VERIFIED | Gate predicates (athos.service.ts:2714-2760) match `buscarSituacaoNotasTitulos` (not cancelled, key not null, no modelo predicate); clone G1: 197 titles compared, all equal |
| 15 | 03   | POST /cobranca/notas/por-titulos: up to 200 ids, one entry per id, notes and local NFS-e; Athos failure gives 'indisponivel' + avisoNfe, never a false Sem nota | ✓ VERIFIED | `notasPorTitulos` (service:61-107) returns `indisponivel` on reader failure; DTO `ArrayMaxSize(200)`; tests P5, P6 (both readers fail) and clone G2, G3, G5 |
| 16 | 03   | GET /cobranca/notas/sem-nota/resumo: total and porCliente equal to an independent count through verificarNFTitulos | ✓ VERIFIED | `resumoSemNota` (service:110-142), candidate query `buscarTitulosAbertosSemNfeAtiva` (AVC/VEN, valor >= 0, no active NF-e); clone G4 total 40 in 27 clients equals the gate count; test R1, R4 |
| 17 | 03   | NFC-06: buscarNotasFiscaisCliente reads an existing column and returns notes for a client with notes | ✓ VERIFIED | Fix `n.totalvalornota AS valornota` (athos.service.ts:3497); the only deleted line in athos.service.ts across the phase is this one; clone G6 returns a non-empty list |
| 18 | 03   | Both new routes are not @Public (InternalAuthGuard); new readers SELECT-only; buscarDashboardContasReceber untouched | ✓ VERIFIED | Controller has no @Public (cobranca-notas-titulos.controller.ts); global `APP_GUARD` InternalAuthGuard (app.module.ts:69-70); diff of athos.service.ts contains 0 lines touching buscarDashboardContasReceber; cobranca.service.ts not in phase changes |
| 19 | 04   | Client Notas tab shows the unified list (NFS-e plus all NF-e, linked ones tagged); old 'Notas Fiscais Athos' section removed | ✓ VERIFIED | aba-notas.tsx: 0 occurrences of 'Notas Fiscais Athos' and of `api/athos/clientes`; uses `NotasFiscais` with idclienteAthos; the old proxy and backend endpoint are kept (prohibition respected) |
| 20 | 04   | Final NF-e table: Cancelada and XML Indisponivel pills, series, model label, linked titles, Boleto column from origem; cancelled and XML-less notes never hidden | ✓ VERIFIED (static) | notas-fiscais.tsx:557-656 (pills at 562, 568, 613; `rotuloModeloNota` at 572; 'Sem boleto' at 608); no client-side filter removes cancelled or XML-less rows; visual part in human_verification |
| 21 | 04   | D-16: PDF, XML and PDF e XML by idnota; PDF and XML disabled without stored XML; a 404 marks the row and creates no fake file | ✓ VERIFIED (static) | Buttons use `semXml` disable (notas-fiscais.tsx:623,637); `xmlNfeSemArquivo` set on 404 (line 284); proxy `api/cobranca/nfe/[idnota]/xml/route.ts` |
| 22 | 04   | D-06/D-15: exact number filter on the server ('Nº da Nota', URL param numero); per-kind truncation banners | ✓ VERIFIED (static) | notas/page.tsx reads `numero` via `lerNumeroNota` (line 29); notas proxy forwards numero only when `/^\d{1,15}$/` (api/cobranca/notas/route.ts:20); `textosTruncado` helper; checar-notas.mjs passes |
| 23 | 04   | Next proxies whitelisted and admin-protected (numero 1-15 digits; xml route admin session and numeric idnota) | ✓ VERIFIED | `requireAdminSession` before `backendFetch` in all six new/changed proxies (401 first); idnota `^\d{1,10}$` → 400 (xml route line 15); por-titulos validates 1..200 integer ids |
| 24 | 04   | Pure helpers covered by checar-notas.mjs; frontend builds                                       | ✓ VERIFIED (helpers) | `node apps/frontend/scripts/checar-notas.mjs` exit 0, 20 OK. `tsc -p apps/frontend` exit 0. `next build` was not re-run (prohibited for this verification); the SUMMARY reports build exit 0 |
| 25 | 05   | Titles tab seals: Sem Nota (red), NF-e Cancelada (amber), Nao Exige Nota (CAN and negative), existing NF badge kept when there is a note | ✓ VERIFIED (static) | `rotuloSituacaoNota` (notas-titulo-util.ts:112-121) used in aba-contas-em-aberto.tsx:101; list rendered by `ListaNotasDoTitulo` (line 143); checar-notas-titulo.mjs 'rotuloSituacaoNota' OK |
| 26 | 05   | 'Somente Sem Nota Fiscal (N)' filter bound to semnota=1; shows how many remain; disabled while notes are not loaded | ✓ VERIFIED (static) | aba-contas-em-aberto.tsx:35 (`obter("semnota") === "1" && notasCarregadas`), button `disabled={!notasCarregadas}` (line 53-58), footer 'X de Y' (line 132); helper `filtrarSemNota` tested (checar titulo OK) |
| 27 | 05   | Titles: each title lists NF-e (number, Cancelada, DANFE and XML) and NFS-e downloads with errors reported; a note without XML disables PDF and XML | ✓ VERIFIED (static) | notas-do-titulo.tsx: `status` error state, `XML indisponível` titles; downloads go to the idnota routes |
| 28 | 05   | Boleto row 'Notas Fiscais' block; notes fetched once per list load (dashboard batch, zero extra in Boletos tab, BoletoDetalhe POST only for missing ids) | ⚠️ PRESENT_BEHAVIOR_UNVERIFIED | Code present and wired: boletos-consolidados.tsx:266-305 (batches of 200, cap 1000 via `coletarIdsUnicos`); aba-boletos.tsx has no notes request (only email/cancel/verify fetches); boleto-detalhe.tsx:237 POSTs only for missing ids. The behavior (request count, stale-result guard `ignorar`, cache merge) is a state/cancellation invariant with no test, so it is not VERIFIED on presence. Routed to human_verification and behavior_unverified_items |
| 29 | 05   | Dashboard shows 'N sem nota' per client linking to /contas-receber/<id>?semnota=1; buscarDashboardContasReceber untouched | ✓ VERIFIED (static) | page.tsx:178 fetches `/api/cobranca/notas/sem-nota/resumo`; line 462-468 renders the pill with `urlClienteSemNota`; checar titulo 'urlClienteSemNota' OK; dashboard function has 0 diff lines |
| 30 | 05   | Fail-safe: when the notes endpoint or Athos fails, screens fall back to the previous rendering and never show a false Sem Nota | ✓ VERIFIED (logic) | Backend: `indisponivel` never sets semNota (service:61-107), tests P6 and R4; frontend pure helper `agruparNotasDoBoleto` keeps indisponivel titles separate and unflagged (checar titulo OK); filter inactive until notes load (aba-contas-em-aberto.tsx:35). The screen-level fallback is in human_verification |

**Score:** 28/30 truths verified. 1 PRESENT_BEHAVIOR_UNVERIFIED (truth 28), 1 UNCERTAIN browser check (truth 6). 0 FAILED.

### Deferred Items

None. No gap was found, and no later Phase 60 item matches an open gap.

### Required Artifacts

Mechanical check via `query verify.artifacts` for each plan (exit 0 for all five):

| Plan | Artifacts | Result |
| ---- | --------- | ------ |
| 01 | 6 | all passed |
| 02 | 4 | all passed |
| 03 | 6 | all passed |
| 04 | 5 | all passed |
| 05 | 9 | all passed |

Each artifact exists, has substantive content (checked by reading: the Athos readers, classifier, controller, DTOs, proxies, and screens), and is wired (see Key Links).

### Key Link Verification

Mechanical check via `query verify.key-links` for each plan: 3/3, 2/2, 3/3, 3/3 and 5/5 links verified (all exit 0). Manual confirmation of the substantive links:

| From | To | Via | Status | Details |
| ---- | -- | --- | ------ | ------- |
| cobranca-notas.service.ts | athos.service.ts | listarNfesEmitidas / buscarTitulosDasNotas / buscarNfesParaDownload | ✓ WIRED | called at service:215, 273, 363, 510 |
| cobranca-notas-titulos.service.ts | cobranca-notas-situacao.util.ts | classificarSituacaoNotaTitulo | ✓ WIRED | service:83 |
| cobranca.module.ts | cobranca-notas-titulos.controller.ts | controllers and providers | ✓ WIRED | Nest registration confirmed by the controller test run (clone IT and unit suites load it) |
| Next proxy nfe/[idnota]/danfe | backend GET /cobranca/nfe/<id>/danfe | backendFetch | ✓ WIRED | route line 19 |
| notas-fiscais.tsx | Next proxies (danfe, xml, zip, notas) | fetch by idnota | ✓ WIRED | lines 267-294 |
| use-dados-cliente.ts | Next proxy por-titulos | POST batches of 200 | ✓ WIRED | line 175 |
| boletos-consolidados.tsx | por-titulos proxy | one pass per list load, batches of 200 | ✓ WIRED | line 284; behavior in truth 28 |
| aba-boletos.tsx | boleto-detalhe.tsx | notasPorTitulo prop from titulos[].notasTitulo | ✓ WIRED | no own request in aba-boletos |
| page.tsx | sem-nota/resumo proxy | fetch and link | ✓ WIRED | line 178, 462-468 |

### Requirements Coverage

Requirement IDs come only from the plan frontmatter (`requirements:`), since REQUIREMENTS.md has no NFC-* entries and the ROADMAP lists "Requirements: TBD" for phase 59.

| Requirement | Source Plan | Description (from plan must-haves) | Status | Evidence |
| ----------- | ----------- | ---------------------------------- | ------ | -------- |
| NFC-01 | 01, 02 | NF-e read note-first from Athos `nota`, with union, titles, origem and exact number filter | ✓ SATISFIED | Truths 1-12; clone I1-I12 |
| NFC-02 | 01 | DANFE, XML and ZIP by idnota | ✓ SATISFIED | Truth 4; clone I3-I6 |
| NFC-03 | 03 | Sem nota rule with parity to the boleto gate; per-title notes | ✓ SATISFIED | Truths 13-15; clone G1, G2, G3, G5 |
| NFC-04 | 04 | Final NF-e table, number filter, unified client list | ✓ SATISFIED | Truths 19-23 (static) |
| NFC-05 | 05 | Seals, filter, notes in the boleto row, dashboard count | ✓ SATISFIED (visual parts in human_verification) | Truths 25-30 |
| NFC-06 | 03 | buscarNotasFiscaisCliente fixed | ✓ SATISFIED | Truth 17; clone G6 |

Orphaned requirements: none in REQUIREMENTS.md (no phase 59 mapping exists there). See Warnings for the traceability gap.

### Anti-Patterns Found

Scan over the 42 implementation files changed in the phase (see covered_files):

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| (all phase files) | - | TBD / FIXME / XXX markers | none found | Debt-marker gate passes (no unreferenced markers) |
| (all phase files) | - | TODO / HACK / PLACEHOLDER | none found in code | The matches for "todos" and HTML placeholder attributes are false positives |
| (all phase files) | - | console.log in non-test code | none found | - |
| apps/backend/src/modules/integrations/athos/athos.service.ts | 3484-3530 | `buscarNotasFiscaisCliente` still returns [] on any error (catch and log) | ℹ️ Info | This is the original design; it is what hid the D-14 column bug. The column is fixed and covered by clone G6, but a future schema error would again be silent |
| apps/frontend/src/app/contas-receber/_componentes/boletos-consolidados.tsx | 266-305 | Notes state kept in refs plus state | ℹ️ Info | Behavior is part of the human-verification item (truth 28) |

No stub, hollow prop or empty handler was found on the rendering path. The `return []` / `return null` matches are guard clauses (empty input, missing data) that the callers handle.

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Backend types compile | `npx tsc --noEmit -p apps/backend/tsconfig.json` | exit 0 | ✓ PASS |
| Frontend types compile | `npx tsc --noEmit -p apps/frontend/tsconfig.json` | exit 0 | ✓ PASS |
| Frontend pure notes helpers | `node apps/frontend/scripts/checar-notas.mjs` | exit 0, 20 OK | ✓ PASS |
| Frontend per-title helpers | `node apps/frontend/scripts/checar-notas-titulo.mjs` | exit 0, 10 OK | ✓ PASS |
| Backend targeted suites | `npm --prefix apps/backend run test -- cobranca athos-notas athos.service.nfe --no-coverage` | 37 suites passed, 2 skipped (clone-gated); 498 tests passed, 19 skipped, 0 failed | ✓ PASS |
| Clone integration for phase 59 | `ATHOS_IT_CLONE=1 ATHOS_PG_HOST=127.0.0.1 ATHOS_PG_PORT=5440 ATHOS_PG_DB=athos ATHOS_PG_USER=postgres ATHOS_PG_PASS=... npm --prefix apps/backend run test -- cobranca-notas --no-coverage --verbose` | 8 suites / 129 tests passed, 0 skipped (includes cobranca-notas-titulos.clone.it G1-G7 and cobranca-notas.nfe-athos.clone.it I1-I12) | ✓ PASS |
| Artifact and key-link mechanical checks | `query verify.artifacts` / `query verify.key-links` for plans 01-05 | all exit 0 and all passed | ✓ PASS |

### Probe Execution

No probes are declared or implied by this phase (not a migration or tooling phase). Skipped.

### Human Verification Required

See the six items in the frontmatter `human_verification` list. Summary:

1. Notes page rendering (pills, model label, Boleto column).
2. NF-e download buttons and ZIP selection (idnota routes).
3. Client titles tab seals and the "Somente Sem Nota Fiscal" filter (including disabled-while-loading).
4. Dashboard "N sem nota" pill and link.
5. Client Notas tab unified list and exact-number search.
6. Fail-safe rendering when the notes endpoints fail.

Plus the behavior item (`behavior_unverified_items`): request count per list load and the stale-result guard.

All browser checks must run against the local stack pointed at the clone (127.0.0.1:5440 or the local backend on localhost:4000). Do not run them against production Athos (192.168.33.198 / 100.102.146.44).

### Accepted Caveats (recorded, not failures)

- **PostgreSQL 9.0.5 live behavior unverified.** The clone is PostgreSQL 14.24. Compatibility is a static check only (no FILTER, LATERAL, jsonb, DISTINCT ON, json_*, or PG10+ function in the phase readers).
- **NFC-e (modelo 65) DANFE unverified.** The clone has only modelo 55 keyed notes. No predicate on modelo exists, so the code path is the same, but no real 65 render was run.
- **Rendered screens not browser-tested.** Covered by the human items above.
- **Two pre-existing failures** in `athos.service.test.ts` (`anexarContaPagar`, host 192.168.3.203 vs 192.168.33.203). Not re-run in this verification (outside the requested pattern). Confirmed unrelated: the phase diff of athos.service.ts contains no `anexar` lines, and that test file is not in the phase changes.
- **Frontend `next build` not re-run** (prohibited for this verification because it rewrites next-env.d.ts). `tsc -p apps/frontend` exit 0 was used instead.

### Warnings (non-blocking)

- **Requirement traceability.** NFC-01 to NFC-06 are declared only in plan frontmatter. REQUIREMENTS.md has no NFC-* entries and the ROADMAP says "Requirements: TBD". Coverage here is judged against the plan must-haves, not a REQUIREMENTS.md definition. Recommend adding the six IDs to REQUIREMENTS.md with their descriptions.
- **Decision coverage gate** was skipped ("no trackable decisions" in 59-CONTEXT.md). Non-blocking; the decisions were checked manually against the plans instead.
- **Clone run outside phase 59.** The optional clone run also executed clone suites of other phases (athos-orcamento, athos-proposta, propostas, quotes-mensagem). Those 22 tests in 4 suites fail on missing configuration (`invalid input syntax for type integer: "NaN"`, `CONFIG_INVALIDA`). They are not part of phase 59 and were not investigated further.

### Gaps Summary

No BLOCKER gaps. No truth FAILED, no artifact missing or stub, no key link broken. The phase status is `human_needed` because the remaining items are browser-level visual and interaction checks plus one request-count/staleness invariant that no automated test exercises.

---

_Verified: 2026-12-02T20:50:00Z_
_Verifier: Claude (gsd-verifier)_
