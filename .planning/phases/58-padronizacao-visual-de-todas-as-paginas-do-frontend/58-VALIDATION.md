---
phase: "58"
slug: "padronizacao-visual-de-todas-as-paginas-do-frontend"
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-11-29"
---

# Phase 58 — Validation Strategy

> Per-phase validation contract. Source: 58-RESEARCH.md "Validation Architecture". Anchors are CONTEXT decisions D-01..D-30 (no REQ IDs assigned).

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Frontend: Node `assert` + type-stripping `.mjs` scripts (Node >= 22.18, host 22.22.1). Backend: Jest 30. Browser: cached Playwright 1.47.2 + Chromium 129 (not a project dependency; scratch scripts only) |
| **Config file** | `apps/backend/jest.config.js`; frontend scripts have none |
| **Quick run command** | `for f in apps/frontend/scripts/*.mjs; do node "$f" \|\| exit 1; done` |
| **Full suite command** | quick run + `npm --workspace @orcamento/backend run test -- propostas` + `npm --workspace @orcamento/frontend run build` |
| **Estimated runtime** | quick ~10 s; full ~4-6 min |

---

## Sampling Rate

- **After every task commit:** quick run
- **After every plan wave:** full suite
- **Before `/gsd-verify-work`:** full suite green + screenshots reviewed at 1280 and 400 px
- **Max feedback latency:** 360 seconds

---

## Per-Task Verification Map

| Decision | Behavior | Test Type | Automated Command | File Exists | Status |
|----------|----------|-----------|-------------------|-------------|--------|
| D-01..D-04 | internal routes in AdminShell; public routes never import it | static check | `node apps/frontend/scripts/checar-shell-rotas.mjs` | ❌ W0 | ⬜ pending |
| D-05 | old import paths still resolve via re-exports | build | `npm --workspace @orcamento/frontend run build` | ✅ | ⬜ pending |
| D-07/D-08/D-23/D-30 | no raw Bootstrap CDN tag without SRI; no `orcamento-*` / `container my-5` in migrated files | static check | `node apps/frontend/scripts/checar-recursos-bootstrap.mjs` | ❌ W0 | ⬜ pending |
| D-10 | fetch URLs and handler names unchanged vs. base commit | diff script | `node apps/frontend/scripts/checar-sem-mudanca-comportamento.mjs <base>` (or scratch) | ❌ W0 | ⬜ pending |
| D-12/D-14 | no horizontal scroll at 400 px; before/after screenshots | Playwright scratch | `node <scratchpad>/pw-overflow.cjs` | ❌ W0 | ⬜ pending |
| D-16/D-21/D-22/D-29 | gate messages, iframe detection, source rule; orcamento unchanged | pure logic + e2e | `node apps/frontend/scripts/checar-chatwoot-gate.mjs` | ❌ W0 | ⬜ pending |
| D-17/D-24/D-25/D-26 | send endpoint: 409 without PDF / bad status; conversation verified; throttle; 503 when Chatwoot disabled; persists conversation id and sent-at; never calls real HTTP | Jest (mocked ChatwootService, axios mocked) | `npm --workspace @orcamento/backend run test -- propostas.enviar-chatwoot` | ❌ W0 | ⬜ pending |
| D-17 | proxy allows POST `enviar-chatwoot` only | pure logic | `node apps/frontend/scripts/checar-propostas-rotas.mjs` | ✅ (extend) | ⬜ pending |
| D-18/D-27/D-28 | CSV parse (`;`/`,`, BOM, BR decimals, header rule, custo ignored with notice, original line numbers, row limit) | pure logic | `node apps/frontend/scripts/checar-csv-itens.mjs` | ❌ W0 | ⬜ pending |
| D-19 | template file exists in `public/`, AI instruction text present | static check | included in `checar-csv-itens.mjs` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] Baseline: frontend build + 7 existing check scripts green on the base commit
- [ ] `apps/frontend/scripts/checar-shell-rotas.mjs`
- [ ] `apps/frontend/scripts/checar-recursos-bootstrap.mjs`
- [ ] `apps/frontend/scripts/checar-chatwoot-gate.mjs`
- [ ] `apps/frontend/scripts/checar-csv-itens.mjs`
- [ ] extend `apps/frontend/scripts/checar-propostas-rotas.mjs`
- [ ] `apps/backend/src/modules/propostas/propostas.enviar-chatwoot.test.ts`

---

## Manual-Only Verifications

| Behavior | Decision | Why Manual | Test Instructions |
|----------|----------|------------|-------------------|
| Pages look right in production and inside the Chatwoot iframe | D-15 | real Chatwoot dashboard app | open each migrated page in Chatwoot and directly in the browser |
| Proposal PDF reaches the customer channel (WhatsApp/e-mail) | D-17 | real Chatwoot + real channel; never automated | send a test proposal to an internal test conversation only |
| Clipboard copy inside the Chatwoot iframe | D-19 | iframe permission policy | click "Copiar instrução para IA" inside Chatwoot; textarea fallback must work |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 360s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
