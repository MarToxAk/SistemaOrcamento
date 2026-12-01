---
phase: quick-261130-v5j
plan: 01
subsystem: integrations/nfse
tags: [nfse-nacional, dps, timezone, bugfix]
status: complete
key-files:
  modified:
    - apps/backend/src/modules/integrations/nfse/nfse-nacional-dps.util.ts
  created:
    - apps/backend/src/modules/integrations/nfse/nfse-nacional-dps.util.test.ts
commits: 1
plan_head_before: 21476d7406ec99da98aad1b34bd97189545c470c
plan_head_after: cdeee47d
actuals:
  tasks: 1
  commits: 1
---

# Quick 261130-v5j: dCompet of the NFS-e Nacional DPS

`buildAndSignDps` now computes `dhEmi` once and takes its first 10 characters as `dCompet`. The competence date can no longer be later than the date of `dhEmi`.

## Root cause

`dhEmi` was Brasilia time (now - 3h - 5 min margin, `-03:00`). `dCompet` came from a second `new Date()` read as a UTC date. After 21:00 BRT, and in the 5 minutes after midnight BRT, the UTC date was already the next day. The Sistema Nacional then rejected the DPS because the competence date was later than the date of `dhEmi`.

## TDD evidence

- RED: Cases A (22:25 BRT) and B (00:02 BRT) failed with `Expected "2026-11-30", Received "2026-12-01"`. Cases C and D passed.
- GREEN: all 4 cases pass.
- Test file: `nfse-nacional-dps.util.test.ts`. It uses fake timers and a disposable self-signed certificate from `gerarCertificadoTeste`. Each case checks the exact `dhEmi` and `dCompet`, `dCompet === dhEmi.slice(0, 10)`, the `-03:00` suffix, the `idDps` and `<Signature`.

## Verification

- `jest nfse-nacional-dps.util`: 4/4 pass.
- `jest nfse` (whole folder): 115 tests pass in 13 suites. One suite, `nfse.service.liberacao.test.ts`, fails to compile with TS2550 (`.at` needs lib es2022). That failure was already there and is unrelated to this change.
- `tsc --noEmit -p apps/backend/tsconfig.json` exits 2. The only errors are the same TS2550 `Array.prototype.at` errors, in `athos-orcamento-proposta-leitura.test.ts` and `nfse.service.liberacao.test.ts`. They are already in HEAD and sit in files this task did not touch. There are no errors in the files this task changed.
- Grep checks: no UTC `toISOString().slice(0, 10)` left outside comments (0). `${dataHoraEmissao()}` is interpolated once, for `dhEvento` in the cancelamento (1).

## Deviations from Plan

None to the code. The plan's typecheck done-criterion (`tsc` exit 0) is not met because of the TS2550 errors that were already there. They are out of scope and were not fixed. The deferred item is: add `es2022` to `lib`, or replace `.at(-1)`, in those two test files.

## Known Stubs

None.

## Threat Flags

None.

## Self-Check: PASSED

- Commit cdeee47d exists on branch worktree-agent-adfe7fb61c5659c4b.
- The test file and the modified util exist.
