---
phase: 57-assinatura-digital-icp-brasil-do-pdf-da-proposta-com-o-certi
plan: 05
subsystem: deploy
tags: [deploy, compose, env, feature-flag, icp-brasil, contract-test]
requires:
  - phase: 57-01
    provides: PAdES signing branch gated by PROPOSTA_ASSINATURA_ATIVA
provides:
  - PROPOSTA_ASSINATURA_ATIVA/PERFIL/CADEIA_PEM forwarded to the backend container (both compose files)
  - Documented signature block in both example env files (flag off, no secret)
  - Contract test locking the three variables
affects: [57-ROTEIRO-ATIVACAO, production deploy]
tech-stack:
  added: []
  patterns: [deploy-contract test reading versioned files (same shape as Phase 55-16)]
key-files:
  created: []
  modified:
    - deploy/docker-compose.vps.yml
    - deploy/docker-compose.box.vps.yml
    - .env.example
    - deploy/stack.env.example
    - apps/backend/src/modules/propostas/propostas-deploy.env.test.ts
key-decisions:
  - "Flag ships OFF everywhere (default false in compose, =false in examples); enabling is a human decision after the UAT roteiro (D-02)"
  - "No new secret: certificate comes from the existing NFSE_NACIONAL_* variables (D-01)"
patterns-established:
  - "Private-key marker built by string concatenation inside the test so the repo-wide literal gate stays clean"
requirements-completed: [P57-S2]
status: complete
commits: 2
plan_head_before: 490142dee871c2fa9d90c0f9be0df245c404306b
plan_head_after: 5b9af202d373abf552b07d42d0255194d0248b75
actuals:
  tokens: 6000
  tasks: 2
  commits: 2
duration: ~10min
completed: 2026-11-28
---

# Phase 57 Plan 05: Deploy contract for the signature variables Summary

**The three PROPOSTA_ASSINATURA_* variables now reach the production container through both compose files with the flag defaulting to false, are documented in both example files with no secret, and are locked by a 32-test contract suite.**

## Accomplishments
- Both compose files forward `PROPOSTA_ASSINATURA_ATIVA` (default `false`), `PROPOSTA_ASSINATURA_PERFIL` (default `padrao`) and `PROPOSTA_ASSINATURA_CADEIA_PEM` (default empty) right after `PROPOSTA_ESCRITA_ATIVA`, with a Portuguese comment line.
- `.env.example` and `deploy/stack.env.example` carry a "Assinatura digital ICP-Brasil do PDF da proposta (Fase 57)" block: reuse of the NFS-e A1 certificate (no new secret), only `true` enables, profiles `padrao`/`sem-politica`/`pbad`, chain with public intermediates only, pointer to `57-ROTEIRO-ATIVACAO.md`. A commented `# PROPOSTA_ASSINATURA_CADEIA_PATH=` hint exists in `.env.example` only.
- `propostas-deploy.env.test.ts` gained a Phase 57 `describe` (7 case groups over the 2 compose and 2 example files): single repass/assignment, flag never on in 3 shapes, default profile and listed profiles, empty chain value, NFSE cert + roteiro mentions, no PEM private-key marker (assembled by concatenation).

## Task Commits
1. Task 1: compose + examples - `cffd126` (feat)
2. Task 2: contract test - `5b9af20` (test)

## Verification
- `npm --prefix apps/backend run test -- src/modules/propostas/propostas-deploy.env.test.ts`: 32 passed, 0 failed (existing PROPOSTA_ESCRITA_ATIVA cases unchanged).
- Negative check: temporarily setting `PROPOSTA_ASSINATURA_ATIVA=true` in `deploy/stack.env.example` made 2 tests fail; the edit was reverted (git status clean for that file).
- `grep -c 'PROPOSTA_ASSINATURA_ATIVA:-false'` prints 1 on both compose files; `grep -c '^PROPOSTA_ASSINATURA_ATIVA=false'` prints 1 on both examples.
- `git diff --numstat` against the plan base: 0 removed lines in all four config files (no existing line changed).

## Deviations from Plan
None - plan executed exactly as written.

## Auth Gates
None.

## Known Stubs
None.

## Threat Flags
None. Mitigations T-57-17/18/19 are enforced by the contract test; no secret or certificate text was added anywhere.

## Notes
- `commits: 2` counts the two task commits (measured from the ledger before this SUMMARY commit).
- `node_modules` symlinks were created in the worktree to run Jest; they are untracked and were not committed.

## Self-Check: PASSED
- Files exist: the 5 modified files and this SUMMARY.
- Commits `cffd126` and `5b9af20` are ancestors of HEAD.
