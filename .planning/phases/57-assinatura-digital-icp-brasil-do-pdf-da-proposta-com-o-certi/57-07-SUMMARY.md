---
phase: 57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi
plan: 07
subsystem: propostas-assinatura
tags: [uat, activation-guide, gate, node20, icp-brasil]
requires: ["57-05", "57-06"]
provides:
  - "57-ROTEIRO-ATIVACAO.md: pt-BR activation and UAT guide (flag on in Portainer, validar.iti.gov.br, profile fallback order, rollback)"
  - "Recorded full automatic gate of Phase 57 (host Node 22 and Node 20 container)"
affects: []
tech-stack:
  added: []
  patterns: ["end-of-phase human-check blocks recorded, not awaited"]
key-files:
  created:
    - .planning/phases/57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi/57-ROTEIRO-ATIVACAO.md
  modified: []
key-decisions:
  - "No code, test, migration or compose file touched; declared file set was only the roteiro"
requirements-completed: [P57-S1, P57-S3, P57-S7]
status: complete
commits: 2
plan_head_before: 7eaf28b748e08abb895e7a4d489c1ec84561bf09
plan_head_after: a36002b01a0cb6dd2e0075c6ad8c35a7b9e0adf6
actuals:
  tokens: 5000
  tasks: 2
  commits: 2
---

# Phase 57 Plan 07: Activation roteiro and full automatic gate Summary

Portuguese activation/UAT guide for turning on the ICP-Brasil PDF signature in Portainer and validating it at validar.iti.gov.br (with the `padrao`, `sem-politica`, `pbad` profile fallback order), plus a fully green automatic gate including a Node 20 container run.

## Tasks

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Roteiro de ativacao e UAT (pt-BR, 9 sections + checklist) | a42d7a8 | 57-ROTEIRO-ATIVACAO.md |
| 2 | Full automatic gate + end-of-phase human-checks | a36002b | 57-ROTEIRO-ATIVACAO.md |

## Automatic gate results (2026-11-28)

Host Node v22.22.1; container `node:20-bookworm-slim` = Node v20.20.2. Worktree had no node_modules: symlinks to the main checkout were created (untracked, never committed, removed afterwards).

| Gate | Result |
|------|--------|
| `npm --prefix apps/backend run test` (host) | PASS: 142 suites passed, 9 skipped; 2852 tests passed, 53 skipped, 0 failed |
| Jest in `node:20-bookworm-slim` (`propostas-assinatura.util.test.ts`, `propostas-pdf.service.test.ts`) | PASS: 2 suites, 98 tests. Main checkout's node_modules mounted read-only at the same absolute path so symlinks resolve (note from plan 57-02) |
| `tsc -p tsconfig.json --noEmit` (backend, with tests) | PASS, exit 0 |
| Backend build (`tsc -p tsconfig.build.json`) | PASS |
| Frontend `next build` | PASS (no "Failed to compile"/"Type error"); `apps/frontend/next-env.d.ts` rewritten by next was reverted |
| Three frontend `.mjs` checks (host Node 22 only) | PASS, no SKIP line, `OK estadoVisualAssinatura ...` lines present |
| `propostas-pdf.smoke.test.ts` (RUN_PUPPETEER_SMOKE=1, real Chromium) | PASS: 3 passed, 0 skipped |
| `propostas-assinatura.smoke.test.ts` (RUN_PUPPETEER_SMOKE=1, real Chromium) | PASS: 2 passed, 0 skipped (generated certificates only) |
| `prisma validate` | PASS (schema valid) |
| `npm ci --dry-run --ignore-scripts` | PASS (lockfile in sync, 700 packages) |

No command touched `orcamento-postgres` (5435), `athos-teste` (5440) or the Athos at 192.168.33.198. No container was left running. The real certificate was never read.

## Open item (not a gate in the verify block): PEM private-key guard

Task 1 acceptance criterion `git grep --untracked -q -e "-----BEGIN [A-Z ]*PRIVATE KEY-----" -- apps .planning` is expected to exit 1 but exits 0. Matches are only two fake leak-canary strings in plan 57-04 tests, header only with no key body:

- `apps/backend/src/modules/propostas/propostas.service.test.ts:1141`
- `apps/backend/src/modules/propostas/propostas.gerar.test.ts:290`

No real key material exists in `apps` or `.planning`. Per the plan I did not edit files outside the declared set. Owning plan: 04. Orchestrator decision needed: reword the canary in those tests, or tighten the guard to require a base64 body.

## Human-checks for end-of-phase UAT (not executed; recorded)

1. **ITI validation (P57-S1, D-16):** In Portainer set `PROPOSTA_ASSINATURA_ATIVA=true` with production `NFSE_NACIONAL_*`, generate a TEST proposal (fictitious client), download the PDF and upload it to validar.iti.gov.br. If not approved, switch `PROPOSTA_ASSINATURA_PERFIL` in order `padrao`, `sem-politica`, `pbad` (new proposal each time). Expected: valid signature for the Bom Custo e-CNPJ; record the winning profile. Needs the real A1 and the external site.
2. **Reader check (P57-S3):** Open the signed PDF in Adobe Reader or a browser; last page footer "Assinado digitalmente por ... CNPJ ... em DD/MM/AAAA HH:MM (horário de Brasília)" legible and not overlapping the Chromium footer; signature panel shows the company signature; document rejects edits.
3. **Screen check (P57-S6):** In `/propostas`, with signing on, list and header show the "Assinado digitalmente" badge only for the signed proposal; with the flag off, a proposal issued before signing shows the discreet reason and no badge; certificate expiring in under 30 days shows the warning.

## Deviations from Plan

None to code. One acceptance criterion (PEM guard above) does not literally hold because of plan 04 test canaries; reported, not altered.

## Known Stubs

None.

## Threat Flags

None. No new network endpoint, auth path or schema change; only a planning document was added. The flag remains off in all versioned files (`.env.example` has `PROPOSTA_ASSINATURA_ATIVA=false`).

## Self-Check: PASSED

- 57-ROTEIRO-ATIVACAO.md exists; commits a42d7a8 and a36002b are in HEAD ancestry.
- Roteiro greps: `validar.iti.gov.br` 3 (>=2), `PROPOSTA_ASSINATURA_PERFIL` 2, `sem-politica`/`pbad` present, `^## ` headings 10 (>=9).
