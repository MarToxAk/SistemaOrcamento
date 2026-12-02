---
phase: 59-contas-a-receber-notas-fiscais-vinculadas-nf-e-athos-nfs-e
plan: 02
subsystem: cobranca / notas fiscais
tags: [nfe, athos, union, titulos, boleto, numero, read-only]
requires: [59-01]
provides:
  - numeroDaChave (pure util)
  - AthosService.listarNfesEmitidas with client union, numero filter, vinculada_por_titulo
  - AthosService.buscarTitulosDasNotas
  - CobrancaNotasService.listarNotas with titulos, origem/cobrancaBoletoId/boletoStatus, numero filter (NF-e and NFS-e)
  - ListarNotasQueryDto.numero
affects: [59-03, 59-04, 59-05]
tech-stack:
  added: []
  patterns: [batch title lookup per page, single EXISTS union reusing one placeholder, SELECT only parameterized SQL]
key-files:
  created:
    - apps/backend/src/modules/integrations/athos/athos-nfe-chave.util.ts
    - apps/backend/src/modules/integrations/athos/athos-nfe-chave.util.test.ts
  modified:
    - apps/backend/src/modules/integrations/athos/athos.service.ts
    - apps/backend/src/modules/integrations/athos/athos.service.nfe-emitidas.test.ts
    - apps/backend/src/modules/cobranca/cobranca-notas.service.ts
    - apps/backend/src/modules/cobranca/dto/listar-notas.query.dto.ts
    - apps/backend/src/modules/cobranca/cobranca-notas.lista.test.ts
    - apps/backend/src/modules/cobranca/cobranca-notas.nfe-athos.clone.it.test.ts
decisions:
  - "Union written as one SELECT over nota: (n.idcliente = $k OR EXISTS (venda_nota JOIN conta_receber ... cr.idcliente = $k)), so it yields one row per idnota with no DISTINCT or dedupe step; vinculada_por_titulo = (n.idcliente IS DISTINCT FROM $k)."
  - "Fallback client of a note without nota.idcliente is the client of its lowest-id title that has a client; otherwise 0 / Sem cliente."
  - "origem is boleto when any title of the note is in a non-cancelled CobrancaBoleto; the boleto with the highest id wins (D-13: nfseStatus and boleto code untouched)."
status: complete
commits: 2
plan_head_before: 5d35ee7f6ba86a0d5df4347c870da1aa36450fbb
plan_head_after: 1327bc4d
actuals:
  tokens: 21000
  tasks: 2
  commits: 2
---

# Phase 59 Plan 02: NF-e union, titles, boleto link and number filter Summary

The note-first NF-e list from 59-01 now returns real `titulos`, `origem`/`cobrancaBoletoId`/`boletoStatus` and `vinculadaPorTitulo`, filters a client by the union of own and title-linked notes, filters exactly by number for NF-e and NFS-e, and shows a readable number for notes Athos stores without one.

## Tasks

| Task | Name | Commit |
|------|------|--------|
| 1 | Athos readers: client union, numero filter, titles per note, number from key | 74c32e0f |
| 2 | listarNotas: titles, boleto link (origem), numero for NF-e and NFS-e | 1327bc4d |

## Clone proof (athos-teste, PostgreSQL 14.24, read only)

- Union example (I7/I11): **idnota 401**, `nota.idcliente` **2167**, title client **3184**. Client 3184 gets it once with `vinculadaPorTitulo` true; client 2167 gets it once with false; the global list has no duplicate idnota and every row false.
- I8: exact `numero` filter returns only that number and includes the note; `999999999999999` returns [].
- I9: 20 newest notes -> **42** nota/title pairs, equal as a set to the direct SELECT, all with non-null idcliente.
- I10: **5** keyed notes with null `numero` and a 44-digit key come back with the number at positions 26-34 of the key without leading zeros (compared with direct SQL).
- I11: `listarNotas({ idclienteAthos: 3184 })` returns note 401 with `vinculadaPorTitulo` true, titles that include the direct-SQL titles of its venda, `origem` athos without a boleto link and `origem` boleto (id 9001, pendente) when the Prisma stub returns a link.
- I12: `listarNotas({ numero })` returns the note and passes `numeroNfse` to the NFS-e where; a missing number gives `nfe []` with no aviso.

## Verification run (observed)

- `npm --prefix apps/backend run test -- cobranca-notas athos.service.nfe athos-nfe-chave --no-coverage`: 7 suites passed, 83 tests passed (clone suite skipped without the gate). Includes the Phase 47 suites `cobranca-notas.zip` and `cobranca-notas.service`.
- Clone IT with `ATHOS_IT_CLONE=1` on 127.0.0.1:5440: 12/12 passed, not skipped, no ECONNREFUSED.
- `npx tsc --noEmit -p apps/backend/tsconfig.json`: exit 0.
- Acceptance greps: `async buscarTitulosDasNotas`=1, `IS DISTINCT FROM`=1, `numeroDaChave` in athos.service=2, `export function numeroDaChave`=1, `cobrancaBoletoTitulo` in cobranca-notas.service=1, `buscarTitulosDasNotas` in cobranca-notas.service=1, `numero` in the DTO=3, modelo predicate matches in athos.service=0. `git diff 5d35ee7f` over `cobranca.service.ts` and `apps/backend/prisma` is empty.

## Caveats (must be read)

1. **PostgreSQL 9.0.5 behavior is NOT verified.** The clone is PostgreSQL 14.24. Compatibility with the production 9.0.5 is a static check only: tests assert no write verb and no FILTER, LATERAL, jsonb, DISTINCT ON or `pg_sequence_last_value` on the union query and on `buscarTitulosDasNotas`. Constructs used: `IS DISTINCT FROM`, `EXISTS`, `SELECT DISTINCT`, `JOIN`, `= ANY($n)`, `ORDER BY`, `::date`, `to_char`, `COALESCE`, `LIMIT`. Production Athos was never contacted.
2. **NFC-e (modelo 65) not present on the clone** (all keyed rows are 55); the union and the title reader carry no predicate on modelo (D-18), so a 65 note linked to a client is returned like any other, but this is not exercised with real data.
3. A client request is capped at 500 notes by the Athos limit; a client with more notes than that shows `truncadoNfe` true (same cap as the global list).

## Deviations from Plan

None to the plan's behavior. Small additions in scope:

- **[Rule 3 - env] node_modules symlinks** (root, `apps/backend`, `apps/frontend`) to the main checkout were created in the worktree to run tests; untracked, never staged.
- The `cobranca-notas.lista.test.ts` suite also got `L10b` (no titles -> no boleto query; no notes -> no title query), an extra case beyond L10-L15.

## Deferred / out of scope

- `apps/backend/src/modules/integrations/athos/athos.service.test.ts`: 2 pre-existing failures in `anexarContaPagar` (host `192.168.3.203` vs `192.168.33.203`); not touched.

## Known Stubs

None.

## Threat Flags

None beyond the plan's threat model: every value (idcliente, numero, dates, limit, id arrays) is a numbered placeholder; `numero` is limited to 15 digits by the DTO; no write verb, no schema change.

## Self-Check: PASSED

- Created files exist (`athos-nfe-chave.util.ts`, `athos-nfe-chave.util.test.ts`); commits 74c32e0f and 1327bc4d are ancestors of HEAD.
