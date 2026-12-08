---
phase: "61"
slug: "cotacao-de-precos-com-fornecedores-e-concorrentes"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
status: draft
nyquist_compliant: true
wave_0_complete: false
created: "2026-12-08"
---

# Phase 61 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Source: 61-RESEARCH.md "Validation Architecture", plus decisions D-16..D-23 in 61-CONTEXT.md (supplier link, .xlsx, comercial@ SMTP, separate Chatwoot inbox). The per-task map below was filled by the planner from plans 61-01..61-21.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Jest (backend, `*.test.ts`); type-stripping checks `apps/frontend/scripts/checar-*.mjs` (frontend) |
| **Config file** | `apps/backend/jest.config.js` |
| **Quick run command** | `npm --prefix apps/backend run test -- cotacao --no-coverage` |
| **Full suite command** | `npm --prefix apps/backend run test -- --no-coverage` + the frontend check scripts listed in plan 61-16 Task 3 |
| **Typecheck / build** | `(cd apps/backend && npx tsc --noEmit -p tsconfig.json)`, `npx tsc --noEmit -p apps/frontend/tsconfig.json`, `npm --prefix apps/backend run build`, `npm --workspace @orcamento/frontend run build` |
| **Migration check** | `bash apps/backend/scripts/validar-cadeia-descartavel.sh ...` (disposable Postgres only; never the production DATABASE_URL) |
| **Estimated runtime** | ~30 s quick, ~5 min full |

---

## Sampling Rate

- **After every task commit:** the quick run command (or the task's own `<automated>` command)
- **After every plan wave:** full backend suite + `tsc --noEmit` (backend and frontend) + the frontend checks of that wave
- **Before `/gsd-verify-work`:** plan 61-16 Task 3 gate fully green
- **Max feedback latency:** 60 seconds

---

## Per-Task Verification Map

| Requirement | Behavior | Plan / Task | Test Type | Automated Command | File Exists | Status |
|-------------|----------|-------------|-----------|-------------------|-------------|--------|
| COT-01 | Numbered cotacao; items from Athos or avulso; name edit never touches Athos; stable codes | 61-17 T1, 61-06 T1, 61-18 T1, 61-11 T2 | unit + HTTP + frontend check | `npm --prefix apps/backend run test -- cotacao.tracer --no-coverage`; `... cotacao-itens ...`; `node apps/frontend/scripts/checar-cotacoes-ui.mjs` | ❌ W0 (created by the tasks) | ⬜ pending |
| COT-02 | Supplier suggestions merge Athos and NF-e, ranked, operator confirms | 61-12 T1 to T3, 61-20 T1 | unit + HTTP | `npm --prefix apps/backend run test -- cotacao-sugestao --no-coverage`; `... cotacao-precos.http ...` | ❌ W0 | ⬜ pending |
| COT-03 | Supplier registry completion from Athos, SEFAZ and manual; Athos never written | 61-02 T2, 61-06 T2 | unit | `npm --prefix apps/backend run test -- cotacao-fornecedores --no-coverage` | ❌ W0 | ⬜ pending |
| COT-04 | CSV and .xlsx export and import: BOM, cp1252, limits, unknown ids, duplicates, price grammar, formula escape, zip inspection | 61-05 T1 to T3, 61-07 T2 and T3, 61-14 T1, 61-21 T1 | unit + HTTP + frontend check | `npm --prefix apps/backend run test -- cotacao-csv --no-coverage`; `... cotacao-planilha ...`; `node apps/frontend/scripts/checar-cotacao-csv.mjs` | ❌ W0 | ⬜ pending |
| COT-05 | Only accepted rows feed comparison, alerts and orders; review table operations | 61-05 T3, 61-10 T1 and T2, 61-21 T1 | unit + HTTP | `npm --prefix apps/backend run test -- cotacao-importacao.http --no-coverage`; `... cotacao-comparacao.util ...` | ❌ W0 | ⬜ pending |
| COT-06 | Last price: most recent by day, tie to NF-e (D-21); alert only when strictly greater and same unit (D-22); Box degrades to Athos only | 61-02 T1 and T2, 61-09 T1 to T3, 61-12 T1 and T2, 61-21 T1, 61-16 T1 | unit + clone IT + store profiles | `npm --prefix apps/backend run test -- cotacao-ultimo-preco --no-coverage`; `... cotacoes-lojas ...` | ❌ W0 | ⬜ pending |
| COT-07 | Matching ladder GTIN then supplier-code memory then manual; SEM GTIN ignored; never by name | 61-09 T1, 61-12 T1 and T2 | unit | `npm --prefix apps/backend run test -- cotacao-casamento --no-coverage`; `... nfe-item-parser ...` | ❌ W0 | ⬜ pending |
| COT-08 | Sending through the dedicated Chatwoot inbox (D-16) and comercial@ SMTP (D-19); disabled with clear reason; pacing and confirmation | 61-03 T1 to T3, 61-13 T1 to T3, 61-15 T3 | unit (mocks) + HTTP + manual | `npm --prefix apps/backend run test -- cotacao-envio --no-coverage`; `... cotacao-canais ...`; `... chatwoot-contatos ...` | ❌ W0 | ⬜ pending |
| COT-09 | Totals in integer cents; coverage; optimized per item | 61-10 T1 and T2, 61-15 T1 and T2 | unit + HTTP | `npm --prefix apps/backend run test -- cotacao-dinheiro --no-coverage`; `... cotacao-comparacao.util ...`; `node apps/frontend/scripts/checar-cotacao-comparacao.mjs` | ❌ W0 | ⬜ pending |
| COT-10 | PO PDF (items, qty, prices, store data only, D-18); PC-NNNN; send of the order | 61-10 T2, 61-19 T1, 61-13 T3, 61-15 T2 and T3 | smoke + unit + HTTP | `npm --prefix apps/backend run test -- cotacao-pedido --no-coverage` | ❌ W0 | ⬜ pending |
| COT-11 | Competitor CSV import kept separate from supplier rows; URL scheme check | 61-07 T3, 61-14 T2 | unit + HTTP + frontend check | `npm --prefix apps/backend run test -- cotacao-concorrente --no-coverage`; `node apps/frontend/scripts/checar-cotacao-csv.mjs` | ❌ W0 | ⬜ pending |
| COT-12 | No Athos write path; PG 9.0 lint; clone IT; hardening sweeps; both stores same code | 61-02 T1 to T3, 61-18 T2, 61-16 T1 | guard + lint + clone IT + static sweeps | `npm --prefix apps/backend run test -- athos-compras --no-coverage`; `... cotacoes-athos.guard ...`; `... cotacoes-hardening ...` | ❌ W0 | ⬜ pending |
| COT-13 | Public supplier link (D-17): long random token, generic error for invalid, expired and closed, rate limit, edits until close | 61-08 T1 to T3 | unit + HTTP + frontend check | `npm --prefix apps/backend run test -- cotacao-link --no-coverage`; `node apps/frontend/scripts/checar-cotacao-publica.mjs` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

Each plan creates the test files of its own tasks (TDD tasks start with the tests). Shared infrastructure and where it is created:

- [ ] `apps/backend/src/modules/cotacoes/__fixtures__/prisma-cotacao.fake.ts` (in-memory Prisma for every service suite) — plan 61-01 Task 2
- [ ] Synthetic purchase NF-e fixture (never the real outbound note) — plan 61-09 Task 1
- [ ] CSV and xlsx fixtures (BOM, Windows-1252, decimal comma, ambiguous `1.250`, formula-leading cell, oversize file, hand-built oversized zip declaration) — built inside the tests of plans 61-05 and 61-07
- [ ] `athos-compras.sql.test.ts` (PG 9.0 lint and no-write lint) and `athos-compras.clone.it.test.ts` run against the local clone — plan 61-02 Tasks 1 and 3
- [ ] `cotacoes-athos.guard.test.ts` (module-wide Athos write guard) — plan 61-18 Task 2; `cotacoes-hardening.test.ts` and `cotacoes-lojas.test.ts` — plan 61-16 Task 1
- [ ] Frontend checks: `checar-cotacoes-rotas.mjs` (61-04), `checar-cotacao-publica.mjs` (61-08), `checar-cotacoes-ui.mjs` (61-11), `checar-cotacao-csv.mjs` (61-14), `checar-cotacao-comparacao.mjs` (61-15), `checar-cotacoes-contrato.mjs` (61-16)
- [ ] `.xlsx` dependency `exceljs` 4.4.0 with size and row limits — plan 61-07 Task 2, after the blocking human legitimacy confirmation in Task 1

---

## Manual-Only Verifications

The WhatsApp, e-mail and public-link checks are a blocking-human checkpoint in plan 61-16 Task 2 whose result is recorded as the lines `UAT COT-08 whatsapp: PASS`, `UAT COT-08 email: PASS` and `UAT COT-13 link: PASS` in the 61-16 SUMMARY and enforced by an automated grep in plan 61-16 Task 3. The remaining checks are `<human-check>` blocks in plan 61-16 Task 3 (harvested into the UAT at end of phase) and in the UI tasks of plans 61-11, 61-14, 61-15, 61-20 and 61-21.

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| WhatsApp send through the supplier inbox, with link and .xlsx; research assumptions A1 and A9 | COT-08 | Real Chatwoot API inbox and external bridge | Set `COTACAO_CHATWOOT_INBOX_ID` to a test inbox (plan 61-16 Task 2), send a quote to an internal number, confirm message, link and .xlsx arrive and that resolving the conversation sends no customer message |
| E-mail from comercial@ | COT-08 | Real SMTP account | Configure `COTACAO_SMTP_*`, send to an internal address, check sender and attachment |
| Supplier fills prices by link on a phone | COT-13 | Real mobile browser | Open the link, fill 2 items, submit, reopen and edit, then close the quote and confirm the link refuses |
| PO PDF layout and delivery | COT-10 | Visual and real delivery | Generate a PO, check store data, items, totals and the absence of payment and delivery text; send it to the internal destinations |
| NF-e item coverage and last price on papelaria | COT-06 | Real NF-e data | Press Atualizar itens das notas and record the coverage line (research open question 8) |
| Box profile (same image, own variables) | COT-12, D-01, D-20 | Needs the real Box stack | Open a quote and the last-price screen: "somente Athos" without NF-e data; both channels disabled with clear reasons without `COTACAO_*` variables |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify (each with `<fails_when>`) or are human checkpoints
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references (created inside the tasks that need them)
- [x] No watch-mode flags
- [x] Feedback latency < 60s for per-task commands (full suite only at the phase gate)
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** pending (plans written; validate-phase sets `validated` after execution)
