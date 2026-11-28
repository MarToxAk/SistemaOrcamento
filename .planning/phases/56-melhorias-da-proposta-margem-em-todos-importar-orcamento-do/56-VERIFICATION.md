---
phase: 56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do
verified: 2026-11-28T21:32:07Z
status: human_needed
score: 14/14 must-haves verified (0 present-but-behavior-unverified; 4 manual checks routed to human)
covered_files: [".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-01-PLAN.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-01-SUMMARY.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-02-PLAN.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-02-SUMMARY.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-03-PLAN.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-03-SUMMARY.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-04-PLAN.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-04-SUMMARY.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-05-PLAN.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-05-SUMMARY.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-06-PLAN.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-06-SUMMARY.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-07-PLAN.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-07-SUMMARY.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-08-PLAN.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-08-SUMMARY.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-09-PLAN.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-09-SUMMARY.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-10-PLAN.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-10-SUMMARY.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-11-PLAN.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-11-SUMMARY.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-12-PLAN.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-12-SUMMARY.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-13-PLAN.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-13-SUMMARY.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-14-PLAN.md", ".planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-14-SUMMARY.md", "apps/backend/prisma/migrations/20261128140000_add_proposta_numero_lote/migration.sql", "apps/backend/prisma/schema.prisma", "apps/backend/scripts/validar-numeracao-descartavel.sh", "apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts", "apps/backend/src/modules/propostas/dto/propostas.dto.ts", "apps/backend/src/modules/propostas/propostas-acesso.interceptor.ts", "apps/backend/src/modules/propostas/propostas-acesso.util.ts", "apps/backend/src/modules/propostas/propostas-calc.util.ts", "apps/backend/src/modules/propostas/propostas-lista.util.ts", "apps/backend/src/modules/propostas/propostas-numero.util.ts", "apps/backend/src/modules/propostas/propostas-pdf.service.ts", "apps/backend/src/modules/propostas/propostas-pdf.util.ts", "apps/backend/src/modules/propostas/propostas.controller.ts", "apps/backend/src/modules/propostas/propostas.errors.ts", "apps/backend/src/modules/propostas/propostas.service.ts", "apps/frontend/scripts/checar-propostas-chatwoot.mjs", "apps/frontend/scripts/checar-propostas-formatadores.mjs", "apps/frontend/scripts/checar-propostas-rotas.mjs", "apps/frontend/src/app/api/propostas/[[...path]]/route.ts", "apps/frontend/src/app/propostas/[id]/page.tsx", "apps/frontend/src/app/propostas/_componentes/acoes-proposta.tsx", "apps/frontend/src/app/propostas/_componentes/cliente-digitado.tsx", "apps/frontend/src/app/propostas/_componentes/cliente-painel.tsx", "apps/frontend/src/app/propostas/_componentes/colar-lista-modal.tsx", "apps/frontend/src/app/propostas/_componentes/confirmar-lancamento.tsx", "apps/frontend/src/app/propostas/_componentes/confirmar-lancar-athos.tsx", "apps/frontend/src/app/propostas/_componentes/item-avulso-form.tsx", "apps/frontend/src/app/propostas/_componentes/sugestao-cliente-chatwoot.tsx", "apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx", "apps/frontend/src/app/propostas/_shared/chatwoot-contato.ts", "apps/frontend/src/app/propostas/_shared/formatadores.ts", "apps/frontend/src/app/propostas/_shared/tipos.ts", "apps/frontend/src/app/propostas/page.tsx", "apps/frontend/src/lib/propostas-rotas.ts"]
covered_digest: "v4:sha256:d9f2a7ed85182f24f325100603802746f130a449e146eb3eacc32039efb43969"
behavior_unverified: 0
overrides_applied: 0
human_verification:
  - test: "Open a proposal inside the Chatwoot dashboard app for a contact whose CPF/CNPJ or name matches an Athos client. Click 'Usar este cliente' only if the suggestion is right."
    expected: "The suggestion appears only inside Chatwoot (iframe). Nothing is attached without the click. A contact with only a phone number gets no suggestion and falls back to the normal search. Outside Chatwoot no suggestion appears and the page is not blocked."
    why_human: "Real postMessage exchange with the Chatwoot parent window and the visual result cannot be exercised by grep or fakes."
  - test: "Paste the real Secretaria de Educacao list (ITEM / MATERIAL / UNIDADE / QUANTIDADE, tab-separated) into 'Colar lista', review the preview, confirm, fill costs, click 'Gerar proposta', and open the PDF. Do NOT click 'Lancar no Athos'. Also open an older Fase 55 proposal and confirm its PDF still shows the Athos number."
    expected: "Preview lists each line with its quantity and unit; the header line is shown as ignored; the item 'Tatame 1m x 1m 20cm' has quantity 48 and unit UN. The new PDF shows P-NNNN with emission date/time in Brasilia time and a blank code for the avulso items. The legacy PDF keeps its Athos number and path."
    why_human: "Visual PDF layout and real paste from a spreadsheet/PDF source. Production Athos must not be touched, so the launch button is intentionally excluded."
  - test: "In a private/anonymous browser window, open /propostas and /propostas/<id>, then open /configuracoes/propostas."
    expected: "The two proposal pages open without a password prompt and the admin menu is visible. Configuracoes > Propostas still asks for the settings password. Cost and margin are visible (accepted decision in 56-CONTEXT)."
    why_human: "Depends on the browser session, the password UI and the rendered menu."
  - test: "Concurrency on the real app database: from two tabs, edit an item of the same RASCUNHO proposal while clicking 'Gerar proposta' (or double-click Gerar)."
    expected: "Exactly one generate succeeds with a P-NNNN number. The losing request gets 409 (TRANSICAO_INVALIDA or PROPOSTA_NAO_EDITAVEL). After ENVIADA no item, total or header changes, and the stored PDF matches the stored items."
    why_human: "The disposable-Postgres IT covers generate-vs-generate only. Edit-vs-generate (review WR-04) is covered only by fake-Prisma tests, so row locks on a real database are unproven."
---

# Phase 56: Proposta dinamica sem Athos Verification Report

**Phase Goal:** The commercial proposal (Phase 55) is built entirely in our system, without depending on Athos: (1) avulso items (name, unit, quantity, cost; price by margin or typed) plus Athos search as an editable shortcut; (2) "Colar lista" creates several items at once; (3) "Gerar proposta" issues the PDF with its own numbering (P-0001) without touching Athos, and "Lancar no Athos" becomes an optional later button; the client may come from Athos or be typed; (4) "Ajuste %" is replaced by "Aplicar margem em todos os itens"; (5) proposals open without a password (like /orcamento and /status) and from Chatwoot with a client suggestion; Configuracoes keeps its password. Out of scope: importing an Athos orcamento.
**Verified:** 2026-11-28T21:32:07Z
**Status:** human_needed
**Re-verification:** No (initial verification; no prior VERIFICATION.md)
**Branch:** quick/template-base-para-ia

## Verdict

No BLOCKER. Every must-have truth is VERIFIED against the codebase, and the build, type and test gates were re-run on the current code (after the six review fixes). The status is `human_needed` only because four checks need a person: the real Chatwoot iframe, the real paste plus PDF, the anonymous browser, and real-database edit-vs-generate concurrency. The phase must not be declared done until those four are signed off.

## Goal Achievement

### Observable Truths

| #   | Truth | Status | Evidence |
| --- | ----- | ------ | -------- |
| 1 | Avulso item (name, unit default UN, quantity, optional cost) with no Athos record; Athos search fills an editable item | ✓ VERIFIED | `AddItemPropostaDto`: `idproduto`, `nome`, `unidade`, `custoUnitario` are optional beyond `quantidade`. No DTO has a price field (grep over `propostas.dto.ts`). Migration `20261128140000` drops NOT NULL on `PropostaItem.idproduto` and `nomeAthos`. Frontend: `item-avulso-form.tsx` mounted in `[id]/page.tsx`; `busca-produto.tsx` retained. Cost input in `tabela-itens.tsx` sends `custoUnitario`. |
| 2 | Zero-price items block Gerar and list the lines | ✓ VERIFIED | `propostas.service.ts` `gerar`: `PRECO_SEM_VALOR` 422 with `Linhas sem preco: <sequencias>`. Tested in `propostas.gerar.test.ts`. |
| 3 | "Colar lista" parses one item per line in the backend and creates them in one transaction, limits 200 lines and 200 items | ✓ VERIFIED | Pure parser `propostas-lista.util.ts` (`analisarListaProposta`); `analisarLista` persists nothing (`POST lista/analisar`). `adicionarItensEmLote` runs inside `gravarEmRascunho` (one `$transaction`), returns 422 `LIMITE_ITENS` before any write. Frontend has no parser (no `split(";")` in propostas code). CR-01 fixed: `linhasDaAnalise` accepts the server's string quantity (`formatadores.ts:460+`, `tipos.ts`). Tests: `propostas-lista.util.test.ts` (includes the real Secretaria row `3<TAB>Tatame 1m x 1m 20cm<TAB>UN<TAB>48`), `propostas.lote.test.ts`. |
| 4 | Gerar emits the PDF with its own number, does not call Athos, and a lost race burns no number | ✓ VERIFIED | `gerar` (service ~L1092): validations, then `SELECT ... WHERE status='RASCUNHO' FOR UPDATE`, then `UPDATE ... nextval('"Proposta_numeroProposta_seq"') ... WHERE status='RASCUNHO' RETURNING`. No Athos call in `gerar`. PDF is generated after the transaction. Disposable Postgres 16 IT re-run this session: 5/5 passed, including two concurrent generates on one proposal (one 409 `TRANSICAO_INVALIDA`), and "sequence consumed exactly 3 times". WR-02 fixed: PDF action offered for any issued proposal (`acoes-proposta.tsx:400`, `formatadores.ts:309`). |
| 5 | Official PDF uses P-NNNN, emission time from `enviadaEm` in Brasilia, and keeps the Athos number for legacy proposals | ✓ VERIFIED | `propostas-pdf.service.ts:183`: `propostas/${numero}/Proposta-${numero}.pdf` where `numero` is `P-NNNN` (new) or `String(idorcamentoAthos)` (legacy). `emissaoEmBrasilia` (`propostas-pdf.util.ts:275`): `2026-11-28T02:30Z` gives `2026-11-27 23:30` (test `propostas-pdf.test.ts:364`). `formatarNumeroProposta` gives `P-0001`. Avulso codigo is `""` and unit defaults to `UN` (util L370, L373). |
| 6 | Client from Athos OR typed; Gerar needs only the name | ✓ VERIFIED | `gerar` throws `CLIENTE_OBRIGATORIO` only when there is neither `idclienteAthos` nor `clienteOverride.razaoSocial`. `cliente-digitado.tsx` is imported by `cliente-painel.tsx`. WR-01 fixed: `selecionar` sends `clienteOverride: null` with the Athos client (`cliente-painel.tsx:73`). |
| 7 | "Lancar no Athos" is optional, once, and guarded (ENVIADA only, Athos client, all items from Athos, PROPOSTA_ESCRITA_ATIVA, reservation in `lancandoAthosEm`, PDF unchanged) | ✓ VERIFIED | `lancarNoAthos` (~L1218): status ENVIADA, `JA_LANCADA_NO_ATHOS`, `motivosRequisitosLancamento`, `exigirEscritaPropostaAtiva`, reservation via `updateMany` on `lancandoAthosEm: null`. `gerarOficial` is not called anywhere in that method (awk check). Recovery requires 120 s (`RECUPERACAO_APOS_MS`). WR-03 fixed: `atualizarStatus` returns 409 `LANCAMENTO_EM_ANDAMENTO` while reserved (`propostas.service.ts` ~L1613). Named tests: `propostas.lancar-athos.test.ts` (38 cases; ambiguous-error branches, 120 s guard, `liberada`), `propostas.ciclo.test.ts:528` (WR-03). Real Athos not exercised, by design. |
| 8 | Margin for all replaces percentual; PERCENTUAL refused on input; skipped items reported; 15,60 at 350% = 70,20 | ✓ VERIFIED | `AjusteItemDto` `@IsIn(["VALOR","MARGEM","NENHUM"])` (PERCENTUAL gives 400). `aplicarMargemEmTodos` returns `pulados` (service ~L1012-1048). Route `POST :id/aplicar-margem` (controller L222); old route removed (`propostas.http.test.ts:240` expects 404). Math: `propostas-calc.util.test.ts:193` asserts `margem(15600n, 350) = 7020n`. UI: `tiposDeAjuste` = NENHUM, VALOR, plus MARGEM only with cost; PERCENTUAL is a read-only legacy label. IN-01 fixed (`tabela-itens.tsx:203`, `mudarTipo` clears the value). |
| 9 | Proposals open without a password; Configuracoes keeps it; access rules hold | ✓ VERIFIED | `decidirAcessoProxy` (`propostas-rotas.ts`): 404 outside the allowlist, 401 for `config` and `templates/preview` without a session. Proxy `route.ts` uses `backendFetch` unless admin. `app.module.ts:69-70`: `InternalAuthGuard` is a global `APP_GUARD`. Controller: no class-level `@AdminOnly`; `@AdminOnly` only on `GET/PATCH config` and `POST templates/preview`. `/propostas/page.tsx` and `/propostas/[id]/page.tsx` do not import PasswordGate. `configuracoes/propostas/page.tsx` keeps it. No `middleware.ts`. |
| 10 | `senhaBalcao` never leaves the API without a valid admin key; cost and margin visible (user-accepted) | ✓ VERIFIED | `OcultarSenhaBalcaoInterceptor` on the controller class (controller L70). `ocultarSenhaBalcao` nulls the field at any depth and keeps Date/Buffer/primitives. Cost and margin visibility is a decision recorded in 56-CONTEXT ("[Pos-pesquisa] Custo e margem visiveis sem senha"); it is not a finding. |
| 11 | Chatwoot suggests the client, operator confirms with one click, nothing auto-attaches, and there is no block outside Chatwoot | ✓ VERIFIED | `contatoDaMensagem` (`chatwoot-contato.ts:147`) accepts a message only when `source === window.parent`. `sugestao-cliente-chatwoot.tsx`: `onSelecionar` only from the button (`L145`), comment says "nunca automaticamente". Mounted in `cliente-painel.tsx:119`. Suggestion is shown only when `window.parent !== window`. `checar-propostas-chatwoot.mjs` exits 0. Live iframe check is human item 1. |
| 12 | List and search show and accept P-NNNN and the Athos number; digits match either number; name matches typed or Athos client | ✓ VERIFIED | `listar` (service ~L1663): `parseNumeroProposta` gives `where.numeroProposta`; bare digits give `OR [numeroProposta, idorcamentoAthos]`; text uses ILIKE on `clienteOverride.razaoSocial` and `clienteSnapshot`. List page shows `p.numeroExibicao ?? "Rascunho"` (`propostas/page.tsx:154`). `numeroExibicaoProposta` falls back to the Athos number for legacy rows. |
| 13 | Migration is additive and idempotent; no existing data changes | ✓ VERIFIED | `migration.sql`: `ADD COLUMN IF NOT EXISTS`, `CREATE SEQUENCE IF NOT EXISTS`, `CREATE UNIQUE INDEX IF NOT EXISTS`, `DROP NOT NULL` on two columns. Only the app schema is touched; nothing touches Athos. The disposable-Postgres script applied both migrations (`validar-numeracao-descartavel.sh`, exit 0). Re-applying the migration twice was not run; idempotency rests on the `IF NOT EXISTS` clauses. |
| 14 | Builds and tests pass after the review fixes (P56-A4) | ✓ VERIFIED | Re-run this session on the current code: backend `tsc -p tsconfig.build.json` exit 0; backend `tsc -p tsconfig.json` (incl. tests) exit 0 (the 3 TS2550 baseline errors noted in plan 03 are gone); frontend `tsc --noEmit` exit 0; frontend `next build` exit 0 (`/propostas`, `/propostas/[id]`, `/api/propostas/[[...path]]` present); `npx jest src/modules/propostas`: 15 suites passed, 3 skipped (PG, Athos-clone and puppeteer gated), 554 tests passed, 11 skipped, exit 0; `checar-propostas-{rotas,formatadores,chatwoot}.mjs` exit 0; disposable numbering IT 5/5. Full workspace jest was not re-run here (orchestrator reports 141 suites / 2710 tests before the review fixes). |

**Score:** 14/14 truths verified. 0 present-but-behavior-unverified. 4 manual checks routed to human verification.

### Review findings (56-REVIEW.md) confirmed in code

| ID | Finding | Status in code | Notes |
| -- | ------- | -------------- | ----- |
| CR-01 | Paste list dropped quantities (string vs number) | Fixed | `formatadores.ts` accepts string; `tipos.ts` `quantidade?: string \| number` |
| WR-01 | Stale typed client overrode the Athos client | Fixed | `cliente-painel.tsx:73` clears `clienteOverride` |
| WR-02 | No PDF action for issued proposals when the PDF step failed | Fixed | `opcoes.emitida` in `formatadores.ts:295-309`; `acoes-proposta.tsx:400` |
| WR-03 | Cancel during an in-flight Athos launch | Fixed | `atualizarStatus` 409 + `lancandoAthosEm: null` condition; named test `propostas.ciclo.test.ts:528` |
| WR-04 | Item edits not serialized with gerar | Fixed (fake-level test); real-lock behavior is human item 4 | `gravarEmRascunho` (`FOR UPDATE` on RASCUNHO) used by all 6 item-write paths; test `propostas.gerar.test.ts:285` |
| IN-01 | Switching adjustment type kept the old value | Fixed | `tabela-itens.tsx:203-211` |

### Requirements Coverage (REQUIREMENTS.md cross-reference)

All 21 Phase 56 requirement IDs in REQUIREMENTS.md appear in at least one PLAN `requirements:` field. None is ORPHANED.

| Requirement | Source Plans | Truth(s) | Status | Evidence |
| ----------- | ------------ | -------- | ------ | -------- |
| P56-D1 | 01, 04, 06, 09 | 1 | ✓ SATISFIED | Avulso DTO, migration, item form |
| P56-D2 | 06, 09 | 1 | ✓ SATISFIED | Athos search fills name, unit, cost, price (editable) |
| P56-D3 | 06, 09 | 1, 8 | ✓ SATISFIED | Cost editable; MARGEM recalculates price |
| P56-D4 | 06, 09 | 1, 8 | ✓ SATISFIED | Margin on cost or typed price; Athos item without adjustment keeps list price |
| P56-D5 | 01, 04, 06, 09, 11 | 2 | ✓ SATISFIED | `PRECO_SEM_VALOR` with line list |
| P56-L1 | 03, 07, 10, 13 | 3 | ✓ SATISFIED | Pure parser + preview modal; real paste is human item 2 |
| P56-L2 | 07, 10 | 3 | ✓ SATISFIED | One-transaction batch; 200 lines / 200 items limits |
| P56-G1 | 01, 11, 13, 14 | 4 | ✓ SATISFIED | Gerar without Athos; PDF official; ENVIADA |
| P56-G2 | 01, 04, 14 | 4, 5, 13 | ✓ SATISFIED | `nextval` sequence; P-NNNN; legacy numbering kept |
| P56-G3 | 01, 05, 11, 12 | 6 | ✓ SATISFIED | Athos or typed client; name required |
| P56-G4 | 08, 11 | 7 | ✓ SATISFIED | Optional, once, guarded launch; PDF unchanged |
| P56-G5 | 05, 13 | 12 | ✓ SATISFIED | List and search with P-NNNN and Athos number |
| P56-M1 | 06 | 8 | ✓ SATISFIED | BigInt ceil; 15,60 at 350% = 70,20 |
| P56-M2 | 06 | 8 | ✓ SATISFIED | PERCENTUAL refused (400); legacy keeps stored price |
| P56-M3 | 06, 09 | 8 | ✓ SATISFIED | `aplicar-margem` returns `pulados` |
| P56-M4 | 02, 06 | 8 | ✓ SATISFIED | `POST :id/aplicar-margem`; old route 404 |
| P56-M5 | 09 | 8 | ✓ SATISFIED | Selector without PERCENTUAL; legacy label read-only |
| P56-A1 | 05, 13 | 9, 10 | ✓ SATISFIED | Internal key on all routes (global guard); admin only on config and templates/preview |
| P56-A2 | 02, 13 | 9 | ✓ SATISFIED | Proxy open without session; config 401; pages without PasswordGate |
| P56-A3 | 12, 13 | 11 | ✓ SATISFIED | Chatwoot suggestion with one-click confirmation; live check is human item 1 |
| P56-A4 | 13 | 14 | ✓ SATISFIED | Builds and tests re-run this session |

**Documentation gap (WARNING):** REQUIREMENTS.md still shows `Pending` for all 21 P56-* rows in the Traceability table, and its coverage header is stale (`v1 requirements: 8 total`). The orchestrator should update the table to `Complete` (or `Verified, pending human checks`) after sign-off. This verifier did not edit REQUIREMENTS.md.

### Required Artifacts

| Artifact | Expected | Status | Details |
| -------- | -------- | ------ | ------- |
| `apps/backend/prisma/migrations/20261128140000_add_proposta_numero_lote/migration.sql` | numero, lancandoAthosEm, sequence, unique index, DROP NOT NULL | ✓ VERIFIED | Matches schema.prisma (`numeroProposta @unique`, `lancandoAthosEm`) |
| `apps/backend/src/modules/propostas/propostas-numero.util.ts` | format, parse, exhibition number | ✓ VERIFIED | Pure; tested (`propostas-numero.util.test.ts`) |
| `apps/backend/src/modules/propostas/propostas-lista.util.ts` | `analisarListaProposta` | ✓ VERIFIED | Pure; no Nest/Prisma/IO |
| `apps/backend/src/modules/propostas/propostas-acesso.util.ts` and `.interceptor.ts` | `chaveAdminValida`, `ocultarSenhaBalcao`, interceptor | ✓ VERIFIED | Wired on controller class |
| `apps/backend/src/modules/propostas/propostas-pdf.util.ts` / `.service.ts` | numbering, Brasilia emission, legacy path | ✓ VERIFIED | Tests in `propostas-pdf.test.ts` |
| `apps/frontend/src/lib/propostas-rotas.ts` | allowlist, `exigeAdmin`, `decidirAcessoProxy` | ✓ VERIFIED | Used by proxy `route.ts`; checked by `checar-propostas-rotas.mjs` |
| `apps/frontend/src/app/propostas/_componentes/colar-lista-modal.tsx` | paste modal | ✓ VERIFIED | Imported by `[id]/page.tsx`; calls `lista/analisar` and `itens/lote` |
| `apps/frontend/src/app/propostas/_componentes/confirmar-lancar-athos.tsx` | acknowledgement modal | ✓ VERIFIED | Checkbox gates the confirm button (`podeLancar`); used in `acoes-proposta.tsx:429` |
| `apps/frontend/src/app/propostas/_componentes/sugestao-cliente-chatwoot.tsx` | suggestion, one-click | ✓ VERIFIED | Mounted in `cliente-painel.tsx` |

### Key Link Verification

| From | To | Via | Status | Details |
| ---- | -- | --- | ------ | ------- |
| `propostas.service.ts` `gerar` | migration sequence | `nextval('"Proposta_numeroProposta_seq"')` in conditional UPDATE | ✓ WIRED | Confirmed in code and by IT |
| `propostas.controller.ts` | `propostas-acesso.interceptor.ts` | `@UseInterceptors(OcultarSenhaBalcaoInterceptor)` (L70) | ✓ WIRED | |
| `propostas.controller.ts` | `propostas.service.ts` | `aplicarMargem`, `adicionarItensEmLote`, `analisarLista`, `lancarNoAthos` | ✓ WIRED | Each handler calls the service |
| `route.ts` proxy | `propostas-rotas.ts` | `decidirAcessoProxy` | ✓ WIRED | |
| `[id]/page.tsx` | `colar-lista-modal.tsx`, `item-avulso-form.tsx` | imports and `onAnalisar`/`onConfirmar` | ✓ WIRED | |
| `cliente-painel.tsx` | `sugestao-cliente-chatwoot.tsx` | `<SugestaoClienteChatwoot onSelecionar=...>` | ✓ WIRED | |
| `app.module.ts` | `InternalAuthGuard` | `APP_GUARD` | ✓ WIRED | Protects every propostas route |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
| -------- | ------------- | ------ | ------------------ | ------ |
| `propostas/page.tsx` list | `itens` / `numeroExibicao` | `listar` → `prisma.proposta.findMany` | Yes | ✓ FLOWING |
| `[id]/page.tsx` detail | proposal and `lancarNoAthos` | `obter` (Prisma) plus `calcularDisponibilidadeLancamento` | Yes | ✓ FLOWING |
| `colar-lista-modal.tsx` preview | `linhas` | `POST lista/analisar` → `analisarListaProposta` | Yes (server parser) | ✓ FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Numbering IT (lost race, no burned number, unique index) | `bash apps/backend/scripts/validar-numeracao-descartavel.sh` (disposable Postgres 16 on 127.0.0.1) | 5/5 passed; both migrations applied; exit 0 | ✓ PASS |
| Propostas module suite | `npx jest src/modules/propostas` (backend) | 554 passed, 11 skipped (gated ITs); exit 0 | ✓ PASS |
| Proxy allowlist and access decision | `node apps/frontend/scripts/checar-propostas-rotas.mjs` | exit 0 | ✓ PASS |
| Money and formatters | `node apps/frontend/scripts/checar-propostas-formatadores.mjs` | exit 0 | ✓ PASS |
| Chatwoot contact and origin | `node apps/frontend/scripts/checar-propostas-chatwoot.mjs` | exit 0 | ✓ PASS |
| Margin example 15,60 at 350% = 70,20 | asserted in `propostas-calc.util.test.ts:193` (run in suite above) | passed | ✓ PASS |

### Probe Execution

No probe scripts exist (`scripts/*/tests/probe-*.sh`: 0 found), and no PLAN or SUMMARY declares one. Step 7c does not apply.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| (all phase files) | - | TBD / FIXME / XXX | - | None found. Debt-marker gate clean. |
| `propostas/_componentes/cliente-digitado.tsx:51`, `orgao-painel.tsx:63` | comment | Portuguese word "TODO" in comments (not a debt marker) | ℹ️ Info | None |
| `propostas/_componentes/tabela-itens.tsx:463,556` | CSS class | `ti-percentual` class name kept (input for the margin/price value, not a PERCENTUAL option) | ℹ️ Info | Cosmetic only; rename optional |
| `apps/backend/src/modules/propostas/propostas.service.ts` | `gerar` | PDF failure after issuance returns 201 with `aviso` and `pdfDisponivel: false` | ℹ️ Info | Intentional (D-09 / D-18 design); the regenerate action now appears (WR-02) |
| Jest output | propostas suite | `PayloadTooLargeError` stack in log output | ℹ️ Info | Expected noise from the existing 200,000-char test (plan 08 summary); not a failure |
| `REQUIREMENTS.md` | Traceability | P56-* rows still `Pending` | ⚠️ Warning | Documentation only; see Requirements Coverage |

### Behavioral Gaps (present but not behaviorally proven)

None at the truth level. Two residual risks are routed to human items instead:
- Real-database lock behavior for edit-vs-generate (WR-04). Fake-level test passes; the disposable IT covers only generate-vs-generate. See human item 4.
- Real Athos launch: intentionally not exercised. No verification step may click "Lancar no Athos" against production (plan 13 prohibition).

### Scope notes (not gaps)

- Importing an orcamento from Athos is out of scope by user decision 5b (56-CONTEXT). Not a gap.
- Ideas deferred in 56-CONTEXT (OCR of the pedido; Fase 44 `SQL_LER_PRODUTOS` cost debt) are not Phase 56 deliverables.
- Cost and margin visible without a password, and `lancar-no-athos` open without a password, are user-accepted risks recorded in 56-CONTEXT. They are not findings.

### Human Verification Required

These four items are the end-of-phase checkpoint. Each one must be signed off before the phase is closed.

### 1. Chatwoot suggestion (P56-A3)

**Test:** Open a proposal inside the Chatwoot dashboard app for a contact whose CPF/CNPJ or name matches an Athos client. Click "Usar este cliente" only when the suggestion is right. Also try a contact with only a phone number.
**Expected:** The suggestion appears only inside Chatwoot. Nothing is attached without the click. A phone-only contact gets no suggestion and uses the normal search. Outside Chatwoot no suggestion appears and the page is not blocked.
**Why human:** Real postMessage exchange with the Chatwoot parent and the visual result.

### 2. Real paste and numbered PDF (P56-L1, P56-G1, P56-G2)

**Test:** Paste the real Secretaria de Educacao list (ITEM / MATERIAL / UNIDADE / QUANTIDADE, tab-separated) into "Colar lista". Review the preview, confirm, fill costs, click "Gerar proposta", and open the PDF. Do NOT click "Lancar no Athos". Also open an older Fase 55 proposal and confirm its PDF still shows the Athos number.
**Expected:** The preview lists each line with its quantity and unit. The header line is shown as ignored. "Tatame 1m x 1m 20cm" has quantity 48 and unit UN. The new PDF shows P-NNNN, emission date and time in Brasilia time, and a blank code on avulso items. The legacy PDF keeps its Athos number and path.
**Why human:** Visual PDF layout and a real paste from a spreadsheet or PDF source. Production Athos must not be touched.

### 3. Anonymous access and Configuracoes password (P56-A2)

**Test:** In a private browser window, open `/propostas` and `/propostas/<id>`, then open `/configuracoes/propostas`.
**Expected:** The two proposal pages open with no password prompt and the menu is visible. Configuracoes > Propostas still asks for the settings password.
**Why human:** Depends on the browser session, the password UI and the rendered menu.

### 4. Edit-vs-generate concurrency on the real database (review WR-04)

**Test:** From two tabs, edit an item of the same RASCUNHO proposal while clicking "Gerar proposta" (or double-click Gerar).
**Expected:** Exactly one generate succeeds with a P-NNNN number. The losing request gets 409. After ENVIADA no item, total or header changes, and the stored PDF matches the stored items.
**Why human:** The disposable IT covers generate-vs-generate only. Edit-vs-generate is proven only with fakes, so row locks on a real database are unproven. Use the local app database, never production Athos.

## Gaps Summary

No gaps. No must-have truth is FAILED. No artifact is missing, stubbed or orphaned. No key link is broken. The status is `human_needed` because of the four manual checks above, not because of implementation gaps.

## Evidence limits (what this verifier did not do)

- SUMMARY.md files were used only for their flagged sections (Known Issues, Deviations, Known Stubs), not as evidence for any truth. All truths were checked against code, tests and re-runs.
- The full workspace jest suite was not re-run. The propostas module suite was run once (554 passed). The orchestrator's 141-suite / 2710-test figure predates the review fixes and was not re-verified here.
- No connection was made to the Athos at 192.168.33.198 or to any real Athos database. The disposable IT and scripts were confined to 127.0.0.1 and rejected ports 5435 and 5440.
- The Next.js app was not run in a browser. UI claims rest on code reading, the `.mjs` checks and the production build.

---

_Verified: 2026-11-28T21:32:07Z_
_Verifier: Claude (gsd-verifier)_
