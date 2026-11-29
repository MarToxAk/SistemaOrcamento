---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
plan: 01
subsystem: testing
tags: [static-checks, node, sri, bootstrap, behavior-baseline, frontend]

requires:
  - phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
    provides: CONTEXT/RESEARCH decisions D-01..D-30 (route inventory, loader contract)
provides:
  - checar-recursos-bootstrap.mjs (SRI/raw-loader scan + legacy-class gate)
  - checar-shell-rotas.mjs (route-to-shell contract)
  - checar-sem-mudanca-comportamento.mjs (behavior fingerprint recorder/comparer)
  - 11 base-commit behavior baselines (58-baseline-comportamento/*.json)
affects: [58-02..58-20 page plans, phase 58 final gate]

actuals:
  tokens: 6700
  tasks: 3
  commits: 3

plan_head_before: bac1ee743f154f0ad534c998e343e947eb293bd3
plan_head_after: c4370b39cb02fc35b3d592d29d108e2b42415ef5

tech-stack:
  added: []
  patterns:
    - "Static .mjs check scripts with --autoteste positive/negative controls and per-file/per-route modes"
    - "Behavior fingerprint JSON per source file with auditable aceitos[] for intentional changes"

key-files:
  created:
    - apps/frontend/scripts/checar-recursos-bootstrap.mjs
    - apps/frontend/scripts/checar-shell-rotas.mjs
    - apps/frontend/scripts/checar-sem-mudanca-comportamento.mjs
    - .planning/phases/58-padronizacao-visual-de-todas-as-paginas-do-frontend/58-baseline-comportamento/ (11 JSON files)
  modified: []

key-decisions:
  - "integrity={CONST} in a tag is accepted when CONST is declared in the same file as one of the three pinned sha384 values (pesquisa/[token]/page.tsx uses this form)"
  - "Baselines record base = HEAD at record time (3 script commits after bac1ee7); apps/frontend/src is byte-identical to bac1ee7 at that point"

requirements-completed: [D-01, D-02, D-03, D-04, D-06, D-07, D-08, D-10, D-14, D-23, D-30]

duration: 25min
completed: 2026-11-29
status: complete
---

# Phase 58 Plan 01: Verification tooling and behavior baseline Summary

Three read-only static check scripts plus 11 behavior fingerprints captured before any visual edit, so every page plan can prove "no behavior change" and the final gate can prove the loader and shell contracts.

## Accomplishments

- `checar-recursos-bootstrap.mjs`: scans `apps/frontend/src` for Bootstrap CDN tags without pinned SRI/crossOrigin, `next/script` imports and `bootstrap-icons.js`; `--arquivo`, `--legado`, `--permitir-style`, `--autoteste`. At the base it reports exactly 8 FALHA files (7 pages + `components/password-gate.tsx`); `app/cupons/page.tsx` passes.
- `checar-shell-rotas.mjs`: route table with 6 internal (AdminShell + activeHref), 3 public (PublicShell), 2 redirect, 10 already-standard pages; `--rota=`. At the base it reports exactly 9 FALHA; `/cupons`, `/configuracoes`, `/orcamento/andamento` pass; unknown route exits 2.
- `checar-sem-mudanca-comportamento.mjs`: fingerprint buckets (fetch, eventSource, navegacao, handlers, funcoes, hooks, estado); `--gravar` (refuses to overwrite), `--arquivo`, `--aceitar --motivo`, `--autoteste` (URL change, new onClick, renamed function, new useEffect detected; className change ignored).
- 11 baseline JSON files recorded; comparison of the unmodified tree is clean (11 x OK).
- Green baseline: `next build` exit 0 and the 7 existing check scripts exit 0.

## Task Commits

1. Task 1 (tracer): `1143c2d` - checar-recursos-bootstrap (verified end-to-end on the base tree: 8 FALHA)
2. Task 2: `9117662` - checar-shell-rotas (9 FALHA at base)
3. Task 3: `c4370b3` - checar-sem-mudanca-comportamento + 11 baselines

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] integrity given as a JSX constant was reported as missing**
- **Found during:** Task 1 (first base-tree run reported 9 FALHA instead of 8)
- **Issue:** `pesquisa/[token]/page.tsx` uses `integrity={SRI_BOOTSTRAP_ICONS}`; the plan states this page already passes.
- **Fix:** resolve `integrity={IDENT}` to a `const IDENT = "sha384-..."` in the same file and check it against the pinned values; added a self-test case.
- **Files modified:** apps/frontend/scripts/checar-recursos-bootstrap.mjs
- **Commit:** 1143c2d

**2. [Rule 3 - Blocking] Build run without installed dependencies in the worktree**
- **Issue:** the worktree has no `node_modules`; `npm --workspace ... run build` would resolve workspaces against the main checkout.
- **Fix:** temporarily symlinked the main checkout's `node_modules` (untracked, removed afterwards) and ran `npx next build` in `apps/frontend` (exit 0). No package was installed. `next-env.d.ts` restored before commit.

The first self-test fixture for `bootstrap-icons.js` lacked the CDN trigger string; fixed within Task 1 before the commit.

## Known Stubs

None.

## Threat Flags

None. Scripts only read files under `apps/frontend/src` (plus `git rev-parse HEAD`); no network, no source changes.

## Self-Check: PASSED

- apps/frontend/scripts/checar-recursos-bootstrap.mjs, checar-shell-rotas.mjs, checar-sem-mudanca-comportamento.mjs: FOUND
- 11 baseline JSON files: FOUND
- Commits 1143c2d, 9117662, c4370b3: FOUND
- `git status --short apps/frontend/src`: clean; STATE.md and ROADMAP.md untouched
