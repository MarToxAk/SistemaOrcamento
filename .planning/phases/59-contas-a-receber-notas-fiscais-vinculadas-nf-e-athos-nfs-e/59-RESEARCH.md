# Phase 59: Contas a Receber: notas fiscais vinculadas (NF-e Athos + NFS-e) - Research

**Researched:** 2026-12-02
**Domain:** NestJS read-only SQL against the legacy Athos ERP (PostgreSQL 9.0.5) + Next.js admin screens
**Confidence:** HIGH for data shape and current-code behavior (verified against the athos-teste clone and source read this session); MEDIUM for PostgreSQL 9.0.5 compatibility of new SQL (clone runs PG 14.24); LOW for production data equality with the clone

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
Ampliar o que a Fase 47 entregou em /contas-receber/notas: hoje so aparecem NF-e ligadas a boletos emitidos pelo sistema (CobrancaBoleto) e NFS-e da tabela NfseEmitida. Esta fase faz o Contas a Receber exibir TODAS as NF-e emitidas no Athos (tabela `nota`, modelo 55, ~676 notas desde 09/2025 no clone) e todas as NFS-e, mostrando a nota em cada titulo/boleto, na aba do cliente e na lista geral, e sinalizando titulos sem nota. SOMENTE LEITURA no Athos.

- Mostrar todas as NF-e emitidas no Athos (nfechaveacesso nao nula), com ou sem boleto, inclusive canceladas com selo "Cancelada" (resposta 1a).
- NFS-e: todas as linhas de NfseEmitida (inclui as que a Fase 60 importar do ADN).
- Lista geral /contas-receber/notas + aba Notas do cliente + linha expandida de cada titulo/boleto (resposta 2a).
- Selo "Sem nota" no titulo/boleto e filtro "titulos sem nota fiscal" (resposta 3a).
- [Dados] Nova consulta SELECT no Athos sobre `nota` com LEFT JOIN venda_nota -> conta_receber para os titulos vinculados, compativel com PG 9.0.5 (validar no clone athos-teste) — consulta interna, troca local
- [API] Estender GET /cobranca/notas de forma aditiva (campos novos: cancelada, chave, serie, origem 'athos'|'boleto'); manter tipos existentes — aditivo, nao quebra consumidores
- [API] Filtro por periodo/cliente/numero e limite com truncado, como ja feito para NFS-e — padrao existente
- [Download] Reusar DanfePdfService e o XML de nota.xml do Athos, mesmo caminho do ZIP da Fase 47 — reuso
- [Sem nota] Titulo tem nota se houver NF-e via venda_nota ou NfseEmitidaTitulo — regra interna

### Claude's Discretion
- Layout dos selos e filtros segue o padrao visual da Fase 58 (bom-custo-design).

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope.
</user_constraints>

## Summary

Phase 59 turns the Phase 47 notes screen from a boleto-driven view into a note-driven view. Today NF-e only reach the screen through boleto titles: `CobrancaNotasService.listarNfeDosBoletos` loads non-cancelled boletos, collects their `idcontareceber`, and calls `AthosService.buscarNfeResumoPorTitulos`, which filters `n.xml IS NOT NULL`, requires a key, and excludes cancelled notes. The new behavior needs a note-first read of Athos `nota` (modelo 55, key not null, cancelled included), joined to titles through `venda_nota` and `conta_receber` for display and for the "Sem nota" rule.

Verified on the read-only clone, 2026-12-02:
- 676 `nota` rows with `modelo = 55`; 674 have `nfechaveacesso`; 19 keyed rows are cancelled; 4 keyed rows have no `venda_nota` link (reachable only through `nota.idcliente`).
- 240 notes are linked to more than one venda, so the global list must dedupe by `idnota`.
- 34 keyed notes have `nota.idcliente` different from the venda's `idcliente`. Client attribution needs a decision (see Open Questions).
- The 500-row cap is real: the unified NF-e query returns 501 rows at the limit, so `truncado` must cover NF-e too.

There is also a live bug in the client tab. `AthosService.buscarNotasFiscaisCliente` selects `n.valornota`, which does not exist (confirmed on the clone). Its `catch` returns `[]`, so the client's legacy Athos note list is always empty. Phase 59 should replace it, not patch around it.

**Primary recommendation:** Add a note-first read method (`AthosService.listarNfesEmitidas`) over `nota` (modelo 55, key not null, cancelled included, no XML column in the list), a batched title mapping over `venda_nota`/`conta_receber`, and a batched "Sem nota" check that reproduces the boleto gate exactly (`verificarNFTitulos` + local `NfseEmitidaTitulo`). Download by `idnota` through new read-only routes. Extend `GET /cobranca/notas` additively.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Read NF-e from Athos `nota` (list, filters, truncation) | API / Backend (AthosService) | — | Athos is read-only legacy PG; only the backend holds the pool and credentials |
| NF-e to title mapping (`venda_nota`/`conta_receber`) | API / Backend | Database (Athos) | Batch SQL; one round trip per list request, not per row |
| NFS-e list (`NfseEmitida`, `NfseEmitidaTitulo`) | API / Backend (Prisma) | — | Already in `CobrancaNotasService.listarNotas` |
| "Sem nota" computation (title level) | API / Backend | Browser (filter UI) | Must match the boleto gate server-side; browser only filters the returned flag |
| DANFE PDF and XML download by `idnota` | API / Backend (`DanfePdfService`, Athos XML) | Next.js proxy (`requireAdminSession`) | XML and DANFE generation stay server-side; proxy only forwards |
| Notes list, client Notas tab, row badges, filters | Browser / Client (Next.js 14) | — | Existing `NotasFiscais` component and `_shared/notas-util.ts` |
| Boleto row expansion with notes | API / Backend (batch in boleto list) | Browser | Avoids N+1 calls from the expanded row |

## Standard Stack

### Core (all existing; no new packages)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| NestJS | repo version | Controllers and services in `apps/backend` | Existing module `cobranca` |
| `pg` (raw Pool via `AthosService.getPool()`) | repo version | Parametrized SQL against Athos | Existing pattern for all Athos reads (`buscarNfeResumoPorTitulos`, `verificarNFTitulos`) |
| Prisma | repo version | `NfseEmitida`, `NfseEmitidaTitulo`, `CobrancaBoleto` | Existing local DB access |
| `DanfePdfService` | repo | DANFE PDF from NF-e XML | Already used by `previewDanfePdf` and the ZIP |
| Next.js 14 App Router + proxies | repo version | `/api/cobranca/*` proxies with `requireAdminSession` | Existing pattern (47-01, 47-03) |
| Bootstrap + `pa-*` design system | repo | Badges (`badge bg-*`) and `pa-pill pa-pill-*` | Existing `getNfseBadge` and `paPillVariant` |

**Installation:** none. No package is added in this phase.

### Package Legitimacy Audit
Not applicable: this phase installs no external packages. No WebSearch-derived package names are recommended.

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Athos `nota` read via raw SQL | Prisma mirror of Athos tables | Rejected: Athos is a separate legacy DB, read-only, PG 9.0.5; the existing pattern is raw SQL on the pool |
| Batch title check in SQL | One `verificarNFTitulos` call per title | Rejected: N+1; `verificarNFTitulos` already accepts an array |
| Keep `buscarNfeResumoPorTitulos` and add a second method | Change its filters | Keep it untouched for the boleto flow only if still used; the NF-e list needs cancelled notes and notes without XML, which its filters exclude |

## Architecture Patterns

### System Architecture Diagram

```
GET /cobranca/notas?idclienteAthos&de&ate&limite
        |
        v
CobrancaNotasService.listarNotas
        |-- (A) Prisma: NfseEmitida (take 501, select sem xmlNacional)  -> nfse[] + truncado
        |-- (B) Athos pool: nota (modelo 55, nfechaveacesso NOT NULL,
        |        filtros cliente/periodo, LIMIT 501, sem coluna xml)  -> nfe[] (uma linha por idnota)
        |          |
        |          v
        |-- (C) Athos pool: venda_nota JOIN conta_receber WHERE idnota = ANY($1)
        |        -> titulos[] por idnota (dedupe, 240 notas com >1 venda)
        |-- (D) Nomes: athosService.buscarNomesClientes (uma consulta)
        v
ListaNotasFiscais { nfse[], nfe[], truncado, avisoNfe }
        |
        v
NotasFiscais (browser): filtros de tipo/busca; badges "Cancelada", "XML indisponivel", "Sem nota"

Title side:
GET contas-receber/cliente/:id/titulos  (or boleto list)
        |-- batch "temNota" = verificarNFTitulos(ids) + NfseEmitidaTitulo (numeroNfse not null)
        v
aba-contas-em-aberto: pill "Sem nota" + filtro "titulos sem nota fiscal"
```

### Recommended Project Structure (touched files only)
```
apps/backend/src/modules/integrations/athos/athos.service.ts      # new listarNfesEmitidas + titulos por nota; fix buscarNotasFiscaisCliente
apps/backend/src/modules/cobranca/cobranca-notas.service.ts       # listarNotas: NF-e from Athos nota; ZIP key by idnota
apps/backend/src/modules/cobranca/cobranca-notas.controller.ts    # new routes nfe/:idnota/danfe and nfe/:idnota/xml (read-only)
apps/backend/src/modules/cobranca/dto/listar-notas.query.dto.ts   # semNota / tipo filters if needed
apps/backend/src/modules/cobranca/dto/baixar-notas-zip.dto.ts     # NotaNfeZipDto accepts idnota
apps/frontend/src/app/api/cobranca/nfe/[idnota]/...               # proxies
apps/frontend/src/app/contas-receber/_componentes/notas-fiscais.tsx
apps/frontend/src/app/contas-receber/_shared/notas-util.ts        # chaveNfe by idnota; types
apps/frontend/src/app/contas-receber/[idcliente]/_abas/aba-notas.tsx          # remove dead legacy section
apps/frontend/src/app/contas-receber/[idcliente]/_abas/aba-contas-em-aberto.tsx # Sem nota pill + filter
apps/frontend/src/app/contas-receber/_componentes/boletos-consolidados.tsx     # notes in expanded row
```

### Pattern 1: Note-first Athos read with a batched title mapping (PG 9.0.5-safe)
**What:** One SELECT over `nota` for the list, one SELECT over `venda_nota JOIN conta_receber` for the titles of those notes. No XML column in either.
**When to use:** The unified NF-e list (`GET /cobranca/notas`) and the client Notas tab (same endpoint with `idclienteAthos`).
**Example (validated on the clone as PG 14.24, read-only; see Validation):**
```sql
-- (B) list: draft, validated on athos-teste with SET default_transaction_read_only=on
SELECT n.idnota, n.numero, n.serie, n.idcliente,
       to_char(n.dataemissao, 'YYYY-MM-DD') AS dataemissao,
       n.totalvalornota AS valor,
       COALESCE(n.cancelada, false) AS cancelada,
       (n.xml IS NOT NULL) AS tem_xml,
       n.nfechaveacesso AS chave
FROM nota n
WHERE n.modelo = 55
  AND n.nfechaveacesso IS NOT NULL
  -- + AND n.idcliente = $n  (filtro cliente)
  -- + AND n.dataemissao >= $n AND n.dataemissao <= $n  (periodo, sem timestamp)
ORDER BY n.dataemissao DESC, n.idnota DESC
LIMIT 501;   -- limite + 1 para truncado

-- (C) titles of those notes (batched; guard against empty array in TS)
SELECT DISTINCT vn.idnota, cr.idcontareceber
FROM venda_nota vn
JOIN conta_receber cr ON cr.idvenda = vn.idvenda
WHERE vn.idnota = ANY($1);
```
Verified in-session: the first query returned 501 rows (17 cancelled, 2 without `xml`); the title pairing returned 994 pairs covering 545 notes. [VERIFIED: athos-teste read-only query, this session]

**Column names are verified against the clone** (`nota.totalvalornota`, not `valornota`; `dataemissao` is `date`): see Code Examples.

### Pattern 2: Dedupe by `idnota`, aggregate titles
**What:** A note linked to several vendas appears once; its `titulos` array gathers all linked `idcontareceber`. The current code dedupes by `(boleto, numero)`, which breaks here.
**Why:** 240 notes are linked to more than one venda (`venda_nota` fan-out).

### Pattern 3: "Sem nota" computed in one batch, same rule as the boleto gate
**What:** For a list of titles, one query returns the `tipoNf` for each (`verificarNFTitulos`), then the local `NfseEmitidaTitulo` (with `numeroNfse` not null) fills the NFS-e case. Negative-value titles are excluded from the badge, as the gate does.
**Why:** The boleto gate already blocks positive titles without NF (see Common Pitfalls and the Code Examples). Reusing its rule means the badge and the gate cannot disagree.

### Anti-Patterns to Avoid
- **Driving the list from boletos or titles.** The phase's point is the opposite: every NF-e in `nota` appears, with or without a title.
- **Selecting `n.xml` in list queries.** XML is large text; use `(n.xml IS NOT NULL) AS tem_xml`.
- **Joining `nota.valornota`.** The column does not exist on Athos (see Pitfalls).
- **Keying downloads by `(cobrancaBoletoId, numero)` for notes without a boleto.** Use `idnota`. Keep the old key working for the boleto-based path only if other callers still use it.
- **Calling Athos once per row** for titles or NF-e in the expanded row. Batch.
- **Changing boleto rules.** Phase 47 D-03 and the boleto gate (`cobranca.service.ts:164-183`) stay untouched. Phase 59 is read-only for boletos.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| ZIP of PDF + XML | New zip code | `zip-store.util` (`criarZipStore`) already in `cobranca-notas.service.ts` | Phase 47-01 built it with no npm deps |
| DANFE PDF | Own renderer | `DanfePdfService.gerarDanfe({ xml, cancelada })` | Handles cancelled watermark via `cancelada` |
| Note XML | Generated XML | `nota.xml` as stored in Athos | Phase 47 rule: never invent XML (D-11) |
| Date to string from PG | JS `Date` parsing | `to_char(n.dataemissao, 'YYYY-MM-DD')` | `dataemissao` is `date`; avoids timezone shift (existing pitfall, `athos.service.ts:2850-2851`) |
| Badge variants | New CSS | `getNfseBadge` / `paPillVariant` pattern (`boletos-consolidados.tsx`) | Consistency with Phase 47/58 |
| Title list filtering | Client-side N+1 | One batch flag per title in the list response | Keeps the page to one round trip |

**Key insight:** Every needed piece already exists in the repo except the note-first SELECT and the batched "has note" flag. Writing new ZIP, PDF, or XML code would duplicate audited paths.

## Runtime State Inventory

Not a rename/refactor/migration phase. Omitted.

## Common Pitfalls

### Pitfall 1: `nota.valornota` does not exist (live bug in the client tab)
**What goes wrong:** `buscarNotasFiscaisCliente` selects `n.valornota`, so the query fails and the `catch` returns `[]`. The client's legacy Athos list and its number search are always empty.
**Evidence:** [VERIFIED: athos-teste, `SELECT n.valornota FROM nota n` -> `ERROR: column n.valornota does not exist`]. Source: `apps/backend/src/modules/integrations/athos/athos.service.ts:3087` (`SELECT n.numero, n.dataemissao, n.valornota, 'NF-e' AS tipo`), with the catch at `athos.service.ts:3114-3116`.
**How to avoid:** Use `n.totalvalornota AS valor` (the column the Phase 47-03 summary confirmed). Remove the dead client section in `aba-notas.tsx` in favor of the unified list.
**Warning signs:** Empty "NF-e" section for a client known to have notes. Backend log line `buscarNotasFiscaisCliente idcliente=...: column n.valornota does not exist`.

### Pitfall 2: Current NF-e filters hide the notes this phase must show
**What goes wrong:** `buscarNfeResumoPorTitulos` requires `n.xml IS NOT NULL` and `COALESCE(n.cancelada, false) = false`, so cancelled notes and the 2 keyed notes without XML are invisible.
**Evidence:** [VERIFIED: `apps/backend/src/modules/integrations/athos/athos.service.ts:2858-2861`, `AND n.xml IS NOT NULL / AND n.nfechaveacesso IS NOT NULL / AND COALESCE(n.cancelada, false) = false`]. Clone: 2 keyed rows with `xml IS NULL` (idnota 307, 671).
**How to avoid:** New list query filters only `modelo = 55` and `nfechaveacesso IS NOT NULL`. Notes without XML show "XML indisponível" and disable PDF.

### Pitfall 3: Cancelled flag is NULL on some rows
**What goes wrong:** `cancelada` is nullable; `cancelada = false` drops NULL rows silently.
**How to avoid:** `COALESCE(n.cancelada, false)` in every filter and select. The clone shows 19 keyed rows with `cancelada = true`; some null rows exist (e.g., idnota 66 shows an empty cancelada column).

### Pitfall 4: Fan-out of notes to titles and vendas
**What goes wrong:** One note maps to several titles (and vice versa); a naive join duplicates list rows and inflates counts.
**Evidence:** [VERIFIED: athos-teste] 240 notes linked to >1 venda; 994 note-title pairs cover 545 notes.
**How to avoid:** Query notes first (one row per `idnota`), then aggregate titles from the second query.

### Pitfall 5: Notes without a title, and client attribution differs
**What goes wrong:** 4 keyed notes have no `venda_nota` link, so a venda-based client join misses them. 34 keyed notes have `nota.idcliente` different from `venda.idcliente`.
**Evidence:** [VERIFIED: athos-teste] `nfe55_chave_sem_venda = 4`; `nota_cliente_diverge_venda = 34`; `cr_cliente_diverge_nota = 1`. Example: idnota 66 (numero 58, idcliente 3016) has no venda; a venda-based query for cliente 3016 returns 0 notes, while `nota.idcliente = 3016` returns 1 keyed note.
**How to avoid:** Decide the client attribution rule first (Open Questions Q1). Default recommendation in Architecture Patterns.

### Pitfall 6: PostgreSQL 9.0.5 feature limits
**What goes wrong:** Athos is PG 9.0.5. Clone is PG 14.24, so a passing clone test does not prove 9.0.5 compatibility.
**Evidence:** [VERIFIED: project memory `athos_postgres_9_0_5.md`: `pg_sequence_last_value()` does not exist on 9.0.5; `information_schema.triggers` lacks `action_timing`]. Clone version: [VERIFIED: `SELECT version()` -> PostgreSQL 14.24].
**How to avoid:** Use only `SELECT`, `JOIN`, `EXISTS`, `ANY($1)`, `COALESCE`, `to_char`, `IS DISTINCT FROM`, `LIMIT`. Do not use `FILTER (WHERE ...)`, `LATERAL`, `jsonb`, `DISTINCT ON` without need, `string_agg` ordering, or PG 10+ functions. [ASSUMED: those features are unavailable or unsafe on 9.0.5 — from PG release knowledge, not verified against 9.0 docs this session.]

### Pitfall 7: `statusconta` is `character` (fixed width)
**What goes wrong:** Comparisons on `char(n)` columns can mismatch when values are padded.
**Evidence:** [VERIFIED: athos-teste `information_schema`: `statusconta` type `character`]. Existing code consistently uses `TRIM(cr.statusconta)` (e.g., `athos.service.ts:2080`, `2087`).
**How to avoid:** Use `TRIM(cr.statusconta)` in any title filter (e.g., excluding `CAN`).

### Pitfall 8: Empty-array `ANY($1)` and large lists
**How to avoid:** Guard empty arrays before the query (existing `if (ids.length === 0) return [];`), dedupe ids, and cap at the list limit.

### Pitfall 9: Date filters on `date` columns
**How to avoid:** Filter `nota.dataemissao` with `AAAA-MM-DD` values (the column is `date`), not timestamp math. The existing `meiaNoiteSaoPaulo` helper (`cobranca-notas.service.ts:65-73`) is for NFS-e timestamps; the NF-e list can compare dates directly.

### Pitfall 10: Athos outage must not break the page
**How to avoid:** Keep the Phase 47 pattern: `avisoNfe` string on failure, NFS-e still returned. Note: `buscarNfeResumoPorTitulos` currently throws `ServiceUnavailableException("Athos indisponível para consultar as NF-e.")`; `listarNfeDosBoletos` converts it into `avisoNfe` (`cobranca-notas.service.ts:258-262`).

## Code Examples

### Verbatim source lines used by this plan (read this session)

`apps/backend/src/modules/integrations/athos/athos.service.ts:2852-2861` (quoted from Read):
```
        `SELECT DISTINCT cr.idcontareceber, n.numero,
                to_char(n.dataemissao, 'YYYY-MM-DD') AS dataemissao,
                n.totalvalornota AS valornota
         FROM conta_receber cr
         JOIN venda_nota vn ON vn.idvenda = cr.idvenda
         JOIN nota n ON n.idnota = vn.idnota
         WHERE cr.idcontareceber = ANY($1)
           AND n.xml IS NOT NULL
           AND n.nfechaveacesso IS NOT NULL
           AND COALESCE(n.cancelada, false) = false
```

`apps/backend/src/modules/integrations/athos/athos.service.ts:3087` (quoted from Read):
```
        `SELECT n.numero, n.dataemissao, n.valornota, 'NF-e' AS tipo
```

`apps/backend/src/modules/cobranca/cobranca.service.ts:164-183` (quoted from Read; the gate):
```
    const nfInfo = await this.athosService.verificarNFTitulos(dto.idcontasReceber);
    ...
    const titulosComNfseLocal = new Set(nfseEmitidasTitulos.map((t) => t.idcontareceber));
    for (const item of nfInfo) {
      if (item.tipoNf === null && titulosComNfseLocal.has(item.idcontareceber)) {
        item.tipoNf = "NFS-e";
      }
    }
    // Títulos de valor negativo (desconto/abatimento) reduzem o total do boleto
    // e não representam produto ou serviço próprio — não exigem NF.
    ...
    const semNf = nfInfo.filter((n) => n.tipoNf === null && !idsValorNegativo.has(n.idcontareceber));
    if (semNf.length > 0) {
      throw new BadRequestException(
        `Os títulos ${semNf.map((n) => n.idcontareceber).join(", ")} não possuem nota fiscal emitida. ` +
        "Apenas títulos com NF-e ou NFS-e podem gerar boleto.",
```

`apps/backend/src/modules/integrations/athos/athos.service.ts:2707-2730` (quoted from Read; `verificarNFTitulos`):
```
             WHEN cr.lotenfse = true THEN 'NFS-e'
             WHEN EXISTS (
               SELECT 1
               FROM venda_nota vn
               JOIN nota n ON n.idnota = vn.idnota
               WHERE vn.idvenda = cr.idvenda
                 AND COALESCE(n.cancelada, false) = false
                 AND n.nfechaveacesso IS NOT NULL
             ) THEN 'NF-e'
```

`apps/backend/prisma/schema.prisma:357-385` (quoted from Read; `NfseEmitida`, `NfseEmitidaTitulo`): `model NfseEmitida { ... numeroNfse String? ... linkNfse String? ... xmlNacional String? @db.Text ... dataEmissao DateTime @default(now()) ... idvenda Int? ... }` and `model NfseEmitidaTitulo { id Int ... nfseEmitidaId Int idcontareceber Int valor Decimal ... }`. Note: `NfseEmitida` has no `@@map`, so the physical table is `NfseEmitida` (Prisma default).

`apps/backend/src/modules/cobranca/cobranca-notas.service.ts:123-183` (listarNotas; quoted from Read in part): `take: LIMITE_LISTA_NFSE + 1`, `const truncado = linhas.length > LIMITE_LISTA_NFSE;`, and `return { nfse, nfe, truncado, avisoNfe };`. NFS-e limit: `export const LIMITE_LISTA_NFSE = 500;` (`cobranca-notas.service.ts:28`).

`apps/backend/src/modules/cobranca/cobranca-notas.service.ts:190-264`: NF-e from boletos; `status: { not: "cancelado" }`; error becomes `avisoNfe: "Não foi possível consultar as NF-e no Athos agora."` (quoted from Read).

### Proposed candidate: Athos read method (PG 9.0.5-safe; to be validated)
```typescript
// [ASSUMED] shape; SQL validated on athos-teste (PG 14.24) only.
async listarNfesEmitidas(opts: {
  idcliente?: number;
  de?: string;   // AAAA-MM-DD
  ate?: string;  // AAAA-MM-DD
  limite: number; // LIMITE + 1 for truncado
}): Promise<Array<{ idnota: number; numero: string; serie: number | null; idcliente: number | null;
  dataemissao: string | null; valor: number; cancelada: boolean; temXml: boolean; chave: string }>> {
  // parametrized, read-only; no xml column; COALESCE(cancelada,false)
}
```
Fields that need verifying against the clone's types before coding: `serie` is `integer` and `idcliente` `integer` (both verified in the `nota` column list, `information_schema` output this session); `totalvalornota` is `numeric` (verified).

### Download by idnota (new read-only routes, proposed)
- `GET cobranca/nfe/:idnota/danfe` -> `DanfePdfService.gerarDanfe({ xml: nota.xml, cancelada })`, 404 if no XML, guard `modelo = 55 AND nfechaveacesso IS NOT NULL`.
- `GET cobranca/nfe/:idnota/xml` -> `nota.xml` as bytes (no generation).
- ZIP: `NotaNfeZipDto` gains an `idnota` alternative (existing fields kept for the boleto path).

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| NF-e only via boleto titles (Phase 47) | Note-first read of Athos `nota` (Phase 59) | This phase | All notes appear, including cancelled and without boleto |
| Dedupe by `(boleto, numero)` | Dedupe by `idnota`, titles aggregated | This phase | Needed for 240 fan-out notes |
| Client legacy list (`buscarNotasFiscaisCliente`) | Unified list with `idclienteAthos` | This phase | Fixes the always-empty tab |

**Deprecated/outdated:**
- `buscarNotasFiscaisCliente` and `/athos/clientes/:id/notas-fiscais`: broken (`n.valornota`); the client tab's legacy section should be removed.

## Assumptions Log

> Claims tagged [ASSUMED]. Each needs user or planner confirmation before it becomes a locked decision.

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | New SQL is PG 9.0.5-compatible (uses only features listed in Pitfall 6) | Pattern 1, Pitfall 6 | Query fails on the real Athos; the clone (PG 14) cannot prove it. Mitigation: plan a read-only probe on production only if the user authorizes it. |
| A2 | Production Athos data matches the clone (dump from 2026-11-09) | Summary, all counts | Counts (676, 240, 34, 19, 479) may drift; re-run the counts before cutover |
| A3 | Only modelo 55 exists (no NFC-e modelo 65) | Summary, Scope | Roadmap goal mentions NFC-e; clone shows only modelo 55 (single group in `GROUP BY modelo`). If NFC-e exists in production, scope changes |
| A4 | Athos `nota.idcliente` is the fiscal recipient | Pitfall 5, Q1 | If wrong, the client tab attributes notes to the wrong client |
| A5 | Local `NfseEmitidaTitulo` counts were not measured. The 483 figure is 479 positive titles with no note plus 4 with only a cancelled note, from clone query `sinal/situacao` (1441 titles total). Titles covered by a local NFS-e are not subtracted | Sem nota counts (Open Questions 2-3) | "Sem nota" count on production will be lower than 483 once NFS-e links and CAN exclusions are applied |
| A6 | `lotenfse` is effectively unused (all `false` on the clone) | Sem nota rule | Included in the gate for parity; harmless if never true |

**If this table is empty:** not applicable; the table above is not empty.

## Open Questions (RESOLVED)

All resolved in 59-CONTEXT.md "Decided autonomously" (2026-12-02).

1. **Client attribution for the Notas tab and "Notas por cliente".** RESOLVED: union - nota.idcliente primary plus 'vinculada por titulo' tag (CONTEXT [Cliente]).
   - What we know: 34 keyed notes have `nota.idcliente` different from the venda's client; 4 have no venda; 1 title has client divergence.
   - What's unclear: which field the business treats as the note's client.
   - Recommendation: `nota.idcliente` as the primary client (the fiscal document's recipient), plus title-linked notes shown in the title's row. Sample the 34 divergences before coding.
   - Options for the user (numbered for text reply): (1) `nota.idcliente` only; (2) title-linked only; (3) union with a "vinculada por titulo" tag.

2. **Cancelled-only titles and the "Sem nota" badge.** RESOLVED: show 'NF-e cancelada' and count as Sem nota (CONTEXT [Sem nota]).
   - What we know: 4 positive titles have only cancelled NF-e. The boleto gate (`cobranca.service.ts:164-183`) rejects them because `verificarNFTitulos` excludes cancelled notes.
   - What's unclear: whether the badge should say "Sem nota" or "NF-e cancelada".
   - Recommendation: show "NF-e cancelada" (distinct) and count it as sem nota for the filter, matching the gate.

3. **Scope of the "Sem nota" filter: CAN titles and negative values.** RESOLVED: exclude CAN and negative titles (CONTEXT [Sem nota] escopo).
   - What we know: 45 titles with `statusconta = 'CAN'` have no NF; 5 negative-value titles have no NF (the gate exempts negative values).
   - Recommendation: exclude `CAN` and negative values from the filter by default; keep them visible with a neutral badge.

4. **Where the filter lives.** RESOLVED: per-client titles tab + per-client count (CONTEXT [Sem nota] onde).
   - What we know: title lists exist per client (`GET contas-receber/cliente/:idcliente/titulos`, `athos.controller.ts:315`) and in the dashboard (`buscarDashboardContasReceber`, `athos.service.ts:2032`). Boleto rows are consolidated in `/contas-receber/boletos`.
   - Recommendation: filter in the per-client titles tab (`aba-contas-em-aberto`) and show a per-client count in the dashboard. The global `/contas-receber/notas` page filters notes, not titles.

5. **Boleto row badges.** RESOLVED: extra list in boleto expansion, nfseStatus unchanged (CONTEXT [Boleto]). Today the boleto row's NFS-e status ignores NF-e (`cobranca.service.ts:1146-1157` uses only `NfseEmitidaTitulo`). Should the expanded boleto row show NF-e in addition? Recommendation: yes, as an extra list in the expansion; do not change `nfseStatus` (boleto rule).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Athos clone `athos-teste` (Docker, read-only queries) | Column and count validation | ✓ | PostgreSQL 14.24 (`SELECT version()`) | — (9.0.5 compatibility not testable here; see Pitfall 6) |
| Docker | Clone access (`docker exec athos-teste psql`) | ✓ | — | — |
| App Postgres container `orcamento-postgres` | Local NfseEmitida counts | Partial | Database `bomcusto` has only Quote tables (`\dt`) | Local counts not measured; use Prisma schema (verified) |
| Node.js | Frontend `.mjs` checkers (`checar-notas.mjs`) | Not verified in this session | Phase 47-02 used v22.22.1 (in its summary) | Requires Node >= 22.18 per script |
| Production Athos (192.168.33.198) | Not used | — | — | NEVER write. Read-only probe only with user authorization |

**Missing dependencies with no fallback:** none for planning. Production PG 9.0.5 behavior cannot be verified from the clone.

**Missing dependencies with fallback:** local NFS-e counts (use the verified Prisma schema and the title-level rule).

## Validation Architecture

> `workflow.nyquist_validation` is not set in `.planning/config.json` (absent means enabled).

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Jest (backend, `apps/backend/jest.config.js`); Node script checkers (frontend `apps/frontend/scripts/checar-*.mjs`) |
| Config file | `apps/backend/jest.config.js` |
| Quick run command | `npm --prefix apps/backend run test -- cobranca-notas` |
| Full suite command | `npm --prefix apps/backend run test -- --no-coverage` (backend); `node apps/frontend/scripts/checar-notas.mjs` (frontend pure functions) |
| Typecheck | `npx tsc --noEmit -p apps/backend/tsconfig.json` and `npx tsc --noEmit -p apps/frontend/tsconfig.json` |
| Frontend build | `npm --prefix apps/frontend run build` (Phase 47-02 pattern) |

### Phase Requirements -> Test Map
Phase 59 has no requirement IDs. Behaviors to test:

| Behavior | Test Type | Automated Command | File Exists? |
|----------|-----------|-------------------|-------------|
| NF-e list reads `nota` with modelo 55, key not null, cancelled included, no XML selected | unit (mocked pool) | `npm --prefix apps/backend run test -- athos.service.nfe-emitidas` | ❌ Wave 0 |
| Dedupe by `idnota` when a note links to 2 vendas | unit | same | ❌ Wave 0 |
| Truncado when > 500 NF-e | unit | `npm --prefix apps/backend run test -- cobranca-notas.lista` | ✅ `cobranca-notas.lista.test.ts` (extend) |
| `buscarNotasFiscaisCliente` regression: no `valornota` in SQL | unit (string assert) | `npm --prefix apps/backend run test -- athos.service.nfe-resumo` | ✅ extend |
| "Sem nota" rule matches gate (negative and CAN excluded, cancelled-only flagged) | unit | `npm --prefix apps/backend run test -- sem-nota` | ❌ Wave 0 |
| DANFE by `idnota`: 404 without XML, 200 with XML; not @Public | unit + guard test | `npm --prefix apps/backend run test -- cobranca-notas.zip` | ✅ extend |
| Frontend: badge and filter pure functions | script | `node apps/frontend/scripts/checar-notas.mjs` | ✅ extend |
| Real SQL against Athos schema | manual, read-only clone | `docker exec -i athos-teste psql -U postgres athos -f <file>` with `SET default_transaction_read_only=on` | — |

### Sampling Rate
- **Per task commit:** the relevant backend Jest pattern.
- **Per wave merge:** `npm --prefix apps/backend run test -- --no-coverage` and both `tsc --noEmit` checks.
- **Phase gate:** full backend suite green, frontend build green, clone SQL re-run with the same counts reported in this document.

### Wave 0 Gaps
- [ ] `apps/backend/src/modules/integrations/athos/athos.service.nfe-emitidas.test.ts` — list query shape, dedupe, cancelled included.
- [ ] `apps/backend/src/modules/cobranca/sem-nota.test.ts` (or extend `cobranca.service`) — "Sem nota" parity with the gate.
- [ ] Regression assert for `valornota` removal in `athos.service.ts`.
- [ ] No new framework needed.

## Security Domain

> `security_enforcement` is not set (absent means enabled).

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes (existing) | Global `InternalAuthGuard` (`x-internal-api-key`); Next proxies `requireAdminSession` (Phase 47-01/03). New routes must NOT be `@Public` |
| V3 Session Management | yes (existing) | Existing admin session + `PasswordGate` on pages |
| V4 Access Control | yes | Same guard on `nfe/:idnota/*`; test that the new routes are not `@Public` (as Phase 47 did for `notas`) |
| V5 Input Validation | yes | DTO with `class-validator` (`ListarNotasQueryDto`); `ParseIntPipe` on `idnota`; `ids` filtered to positive integers before `ANY($1)` |
| V6 Cryptography | no new use | DANFE and XML generation existing; no secrets added |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| SQL injection in dynamic filters (`idcliente`, dates) | Tampering | Parametrized `$n` placeholders only; never interpolate filter values |
| Unauthorized read of financial notes via new route | Information disclosure | Keep `requireAdminSession` in proxies; guard test |
| Athos write by accident (new read path) | Tampering | Only `SELECT`; no `UPDATE`/`INSERT`; plan must state read-only; probe on clone only |
| Oversized list / DoS | Denial of service | `LIMIT 501` plus `truncado`; ZIP limit 50 kept |
| Enumeration via `idnota` | Information disclosure | Behind admin session; 404 for unknown ids without leaking data |

## Sources

### Primary (HIGH confidence)
- Source read this session (Read tool): `apps/backend/src/modules/integrations/athos/athos.service.ts` lines 2693-2743, 2790-2889, 3070-3120; `apps/backend/src/modules/cobranca/cobranca-notas.service.ts` lines 30-290 and 312-409; `apps/backend/src/modules/cobranca/cobranca.service.ts` lines 163-190; `apps/backend/prisma/schema.prisma` lines 357-385.
- Athos clone `athos-teste` (PostgreSQL 14.24, Docker, `SET default_transaction_read_only=on`): queries on `information_schema.columns` (`nota`, `conta_receber`), counts by `modelo`, `nfechaveacesso`, `cancelada`, `venda_nota`, `conta_receber`. [VERIFIED: athos-teste, this session]
- Phase 47 summaries (`47-01-SUMMARY.md` ... `47-03-SUMMARY.md`) for the ZIP, `listarNotas`, and the `totalvalornota` correction.

### Secondary (MEDIUM confidence)
- Project memory `athos_postgres_9_0_5.md` (PG 9.0.5 limits; clone and production notes).
- `CLAUDE.md` project rules: read-only Athos; clone for tests; never write to production.

### Tertiary (LOW confidence)
- PostgreSQL 9.0 feature availability for the SQL features listed in Pitfall 6 — [ASSUMED], from release knowledge, not checked against 9.0 docs this session.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — no new packages; all components read from source.
- Architecture: HIGH for current behavior; MEDIUM for the proposed split (decisions pending Open Questions).
- Pitfalls: HIGH — the `valornota` bug, NF-e filters, fan-out, and attribution divergence were measured.
- PG 9.0.5 compatibility of new SQL: MEDIUM — the clone runs 14.24; cannot prove 9.0.5.

**Research date:** 2026-12-02
**Valid until:** 2026-12-16 (14 days; the Athos clone data is a point-in-time dump from 2026-11-09 and the phase 60 import will change NFS-e counts)
