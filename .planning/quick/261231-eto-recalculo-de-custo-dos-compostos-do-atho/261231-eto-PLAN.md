---
phase: quick-261231-eto
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/backend/src/modules/integrations/athos/athos-produto-custo.util.ts
  - apps/backend/src/modules/integrations/athos/athos-composto-custo.util.ts
  - apps/backend/src/modules/integrations/athos/athos-composto-custo.util.test.ts
  - apps/backend/src/modules/integrations/athos/athos-composto-custo.db.ts
  - apps/backend/src/modules/integrations/athos/athos-composto-custo.clone.it.test.ts
  - apps/backend/src/modules/integrations/athos/__fixtures__/composto.fixtures.ts
  - apps/backend/src/modules/integrations/athos/athos-produto.service.ts
  - apps/backend/src/modules/integrations/athos/athos-produto.service.test.ts
  - apps/backend/src/modules/integrations/athos/athos-produto.controller.ts
  - apps/backend/src/modules/integrations/athos/athos-produto-composto.service.ts
  - apps/backend/src/modules/integrations/athos/athos-produto-composto.service.test.ts
  - apps/backend/src/modules/integrations/athos/athos-produto-composto.controller.ts
  - apps/backend/src/modules/integrations/athos/dto/recalculo-compostos.dto.ts
autonomous: true
requirements: [ATHOS-7.5-1, ATHOS-7.5-2, ATHOS-7.5-3, ATHOS-7.5-4, ATHOS-7.5-5, ATHOS-7.5-6]

estimate:
  tokens: 110000
  raw_tokens: 110000
  tasks: 3
  confidence: low

must_haves:
  truths:
    - "D-09: editing item 90001 from 3.00 to 4.00 rewrites composite 90002 from 6.000 to 8.000 and composite 90003 from 6.457 to 8.457 in the same transaction as the edit"
    - "D-03: valorcustocaixa follows the base of the sum (unidade: sum times quantidadecaixa; caixa: the sum itself), margins follow it, and no valorvenda column is ever written by a recalculation"
    - "D-04, D-05: a composite whose stored cost differed from the sum before the change is shown with the difference and is not written until confirmed"
    - "D-05: a composite that reaches itself is reported as ciclo, is never written, and the run terminates"
    - "D-02: a composite with an item that has no usable cost or quantity is reported as incompleto and never written"
    - "D-06: removing the last component keeps the master cost and recalculates nothing above it"
    - "D-10: the preview lists current cost, new cost, price, current and new margin and items while issuing only SELECTs"
    - "D-10: confirming with a stale custoNovo returns HTTP 409 and writes nothing"
    - "D-09: if any recalculation write fails, the edit or composition change that triggered it is rolled back"
    - "D-12: the SQL runs against a real PostgreSQL (local clone only) and the IT leaves no rows behind"
  artifacts:
    - path: "apps/backend/src/modules/integrations/athos/athos-composto-custo.util.ts"
      provides: "Pure recalculation planning (graph, cycles, statuses, columns to write)"
      exports: ["planejarRecalculo", "idsAvaliados", "custoUnitarioItem"]
    - path: "apps/backend/src/modules/integrations/athos/athos-composto-custo.db.ts"
      provides: "Load composition and products, write the planned entries, over a caller-owned PoolClient"
      exports: ["carregarComposicao", "planejarNoBanco", "gravarRecalculo"]
    - path: "apps/backend/src/modules/integrations/athos/athos-composto-custo.util.test.ts"
      provides: "Two levels, cycle, quantidadecaixa above 1, divergent cost and the other rule cases"
    - path: "apps/backend/src/modules/integrations/athos/dto/recalculo-compostos.dto.ts"
      provides: "Request bodies for preview and confirmation"
    - path: "apps/backend/src/modules/integrations/athos/athos-composto-custo.clone.it.test.ts"
      provides: "Clone-only integration test, skipped unless ATHOS_IT_CLONE=1"
  key_links:
    - from: "apps/backend/src/modules/integrations/athos/athos-produto.service.ts"
      to: "apps/backend/src/modules/integrations/athos/athos-composto-custo.db.ts"
      via: "editarProduto calls planejarNoBanco and gravarRecalculo when the unit real cost changes"
      pattern: "gravarRecalculo"
    - from: "apps/backend/src/modules/integrations/athos/athos-produto-composto.service.ts"
      to: "apps/backend/src/modules/integrations/athos/athos-composto-custo.db.ts"
      via: "the three composition writes plus preview and apply"
      pattern: "planejarNoBanco"
    - from: "apps/backend/src/modules/integrations/athos/athos-composto-custo.util.ts"
      to: "apps/backend/src/modules/integrations/athos/athos-produto-custo.util.ts"
      via: "derivarCustosEdicao builds cost and margin columns from the new box cost"
      pattern: "derivarCustosEdicao"
    - from: "apps/backend/src/modules/integrations/athos/athos-produto-composto.controller.ts"
      to: "apps/backend/src/modules/integrations/athos/athos-produto-composto.service.ts"
      via: "POST :idproduto/recalculo-compostos/previa and POST :idproduto/recalculo-compostos"
      pattern: "recalculo-compostos"
---

<objective>
Recalculate the cost of Athos composite products (kits) when an item cost or a composition changes, at every level, with a preview that writes nothing and explicit confirmation for composites whose stored cost already diverged.

Purpose: SistemaOrcamento writes straight into the Athos database, so the Athos desktop routine never runs and composites keep stale costs.
Output: a pure planning util, a small DB module, hooks on the four existing write paths, two endpoints, unit tests and a clone-only integration test.

Decision IDs map 1:1 to the locked decisions of this quick task: D-01 pure util plus DB functions, D-02 item unit cost, D-03 new values, D-04 divergence, D-05 statuses, D-06 emptied composition, D-07 origin handling, D-08 inactive composites, D-09 automatic hooks, D-10 endpoints, D-11 unit tests, D-12 clone IT, D-13 out of scope, D-14 existing tests, D-15 quantity-only edit of a composite.

SAFETY: this is production ERP data. Never run any test, script or query that writes against any Athos host other than the local clone 127.0.0.1:5440.
</objective>

<execution_context>
@~/.claude/gsd-core/workflows/execute-plan.md
@~/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@CLAUDE.md
@apps/backend/src/modules/integrations/athos/athos-produto-custo.util.ts
@apps/backend/src/modules/integrations/athos/athos-produto.service.ts
@apps/backend/src/modules/integrations/athos/athos-produto-composto.service.ts
@apps/backend/src/modules/integrations/athos/athos-produto-composto.controller.ts

<domain>
Copied from the Athos reference doc (its section 7 is uncommitted, do not look for it).

    custorealcaixa      = valorcustocaixa * (1 + (imposto + ipi + frete + outroimposto) / 100) + valorst * quantidadecaixa
    custorealunitario   = custorealcaixa / quantidadecaixa
    margemvendaN        = (valorvendaN / custorealunitario - 1) * 100
    margemliquidavendaN = (valorvendaN - custorealunitario) / valorvendaN      (fraction)

- CORRECTED 2026-12-31: with quantidadecaixa above 1, the sum of the components is either the cost of one unit (base unidade, e.g. 29213) or of the whole box (base caixa, e.g. 29420). The base is deduced from the stored cost before the change; when it cannot be deduced, nothing is written until the operator sends it.
- When cost changes, price stays and margin is recalculated.
- Athos server is PostgreSQL 9.0.5: plain SELECT, ANY($1::int[]), ORDER BY with FOR UPDATE and UPDATE are fine. No FILTER, ON CONFLICT, jsonb or LATERAL.
- produto_composto(idprodutocomposto PK, idprodutomaster, idprodutodetail, quantidade numeric(9,3)), about 200 rows; all but the PK nullable; no FK on detail; no UNIQUE on the pair. Max depth today 2, no cycles today. Many composites are divergent on purpose (invented example: stored 1.25, components 0.45 + 0.21).
- The only trigger on produto is tg_alterarproduto; nothing in the database recalculates composites. No frontend uses these endpoints.
- InternalAuthGuard is a global APP_GUARD, so new routes are guarded without extra code.
</domain>

<existing_api>
In athos-produto-custo.util.ts: exported Numerico, LinhaAtual, NIVEIS_PRECO, arredondar(valor, casas), calcularCustoRealCaixa(linha) (unrounded box cost with taxes and ST, or null), derivarCustosEdicao(dto, atual). The latter never returns a key that the dto carries, so valorcustocaixa must be added by the caller. Private today: quantidadeEfetiva(q) (returns 1 unless q is above 0) and paraColuna(valor, casas) (rounded, or null when above 999999.999). Export these two; change nothing else there.
</existing_api>

<rules>
Recalculation rules implemented by the pure util.

Input: idprodutoOrigem; avaliarOrigem (boolean); composicaoAntes and composicaoDepois (all produto_composto rows); produtos (Map by idproduto of product rows); optional custoOrigemAnterior and custoOrigemNovo (given only when the origin's own cost is what changed); optional confirmados (Set of ids).
Output: entradas (ordered bottom-up) and escritas (list of idproduto plus colunas to write).

1. Rows with null idprodutomaster are ignored. Every other row counts, including repeated (master, detail) pairs; graph walks visit each node once.
2. Evaluated set (idsAvaliados): all ancestors of the origin in composicaoDepois, any depth, plus the origin when avaliarOrigem is true and it has rows in composicaoDepois (D-07). If the origin had rows in composicaoAntes and has none in composicaoDepois, the result is empty (D-06). Inactive composites are included (D-08).
3. A node is cyclic when walking down its components in composicaoDepois reaches itself, self-reference included.
4. Order: cyclic nodes first by ascending id; then the others in post-order, so every non-cyclic evaluated component is computed before its master, each exactly once.
5. Stored unit cost (custoUnitarioItem, D-02): custorealunitario when above 0; otherwise calcularCustoRealCaixa(row) / quantidadeEfetiva when above 0; otherwise null.
6. somaAnterior: sum over the node's rows in composicaoAntes of quantidade times stored unit cost (origin uses custoOrigemAnterior when given). Null when there are no rows, or any row lacks the detail product, a quantity above 0 or a cost.
7. somaNova: same over composicaoDepois with effective costs: the origin uses custoOrigemNovo when given; a component already computed as atualizar uses custoUnitarioItem of its row overlaid with its written columns (3-decimal values); every other component uses its stored unit cost.
8. q = quantidadeEfetiva(row.quantidadecaixa); custoNovo = arredondar(somaNova * q, 3) for base unidade, arredondar(somaNova, 3) for base caixa, null when the base is unknown; colunas = valorcustocaixa: custoNovo plus derivarCustosEdicao with only valorcustocaixa: custoNovo against the row (D-03). If custoNovo, valorcustounitario, custorealcaixa or custorealunitario does not fit numeric(9,3) (paraColuna null): incompleto with motivo "fora_do_limite".
9. divergente (boolean, D-04): no base explains the stored cost, i.e. detectarBase(row, somaAnterior) is null (tolerance 0.001 + 1e-9; also null when both bases fit or the row is incoherent). With quantity 1 the base is unidade.
10. Status, first match wins (D-05): ciclo; incompleto (somaNova null gives motivo "item_sem_custo", or rule 8 overflow); atualizar if confirmed; sem_mudanca if somaAnterior is not null and abs(somaNova - somaAnterior) is at most 1e-9; divergente if divergente is true; otherwise atualizar. Only atualizar goes into escritas.
11. aguardando: ids of evaluated components whose status is divergente, incompleto or ciclo, plus each evaluated component's own aguardando, unique and ascending. An origin with an explicit new cost is never listed. A master above a cycle is otherwise processed normally with the cycle's stored cost.
12. Quantity-only edit of a composite (D-15; only for base unidade, base caixa keeps the box cost and only the unit cost changes; 1 to N counts as unidade by user decision): when an edit sends quantidadecaixa and no cost field, the product has components and it is NOT divergente by rule 9 (before the edit), its new valorcustocaixa is arredondar(somaAnterior * quantidadeEfetiva(new quantity), 3), and the other cost and margin columns derive from it. A divergent or incomplete composite, or a product without components, keeps today's behaviour (box cost untouched). Expose this as a pure exported function, caixaParaNovaQuantidade, returning the new box cost or null.

Entry fields: idproduto, descricao, ativo, status, motivo (only for incompleto), divergente, quantidadecaixa, custoAtual (stored valorcustocaixa), custoNovo, diferenca (custoNovo - custoAtual, 3 decimals), custoUnitarioAtual (stored custorealunitario), custoUnitarioNovo, somaAnterior, precos (levels with valorvendaN above 0: nivel, preco, margemAtual from stored margemvendaN, margemNova), itens (one per row in composicaoDepois: idproduto, descricao, quantidade, custoUnitario, subtotal), itensSemCusto, aguardando.
For divergente and sem_mudanca, custoNovo and margemNova still show what confirming would write; status says whether it is written.
For ciclo and incompleto, custoNovo, custoUnitarioNovo, diferenca and margemNova are null. For ciclo, somaAnterior is null and divergente is false.
</rules>
</context>

<tasks>

<task type="tracer" tdd="true">
  <name>Task 1: Editing an item cost recalculates every composite above it (tracer)</name>
  <files>apps/backend/src/modules/integrations/athos/athos-composto-custo.util.ts, apps/backend/src/modules/integrations/athos/athos-composto-custo.db.ts, apps/backend/src/modules/integrations/athos/athos-produto-custo.util.ts, apps/backend/src/modules/integrations/athos/__fixtures__/composto.fixtures.ts, apps/backend/src/modules/integrations/athos/athos-produto.service.ts, apps/backend/src/modules/integrations/athos/athos-produto.service.test.ts</files>
  <read_first>apps/backend/src/modules/integrations/athos/athos-produto.service.test.ts (mock setup and the CUSTO-E1..E4 block with its editarECapturar helper)</read_first>
  <behavior>
    - Editing 90001 with valorcustocaixa 4: 90002 is written with valorcustocaixa 8, margemvenda1 275, margemliquidavenda1 0.73; then 90003 with 8.457 and margemvenda1 491.23; entries in that order, both atualizar
    - No recalculation UPDATE contains a valorvenda column
    - BEGIN precedes the first UPDATE, COMMIT is last, the lock query has ORDER BY idproduto and FOR UPDATE
    - A rejected composite UPDATE yields ROLLBACK, no COMMIT and InternalServerErrorException
    - An edit that changes no unit cost issues the same queries as today and returns only idproduto
  </behavior>
  <action>
Start with a failing service test for the doc case, then implement.

Fixtures file (D-11): builders for product rows (numeric values as strings, as pg returns them) and composition rows; the doc case: item 90001 (custo 3, quantidadecaixa 1, no price), 90002 = 90001 x 2 (stored 6.000, price 30), 90003 = 90002 x 1 plus filler item 99001 x 1 with unit cost 0.457 (stored 6.457, price 50). The composition of 90003 is synthetic, built with invented numbers. Add a fake pg client that answers by SQL text and records every call: composition rows for "FROM produto_composto"; the matching product rows for "idproduto = ANY" (filtered by the first parameter); the edited row for the initial descricaoproduto SELECT; empty result otherwise. Test files of tasks 2 and 3 reuse it.

Pure util (D-01): implement the whole of the rules block (all statuses, cycle detection, confirmation, aguardando), exporting planejarRecalculo, idsAvaliados, custoUnitarioItem and the types. No NestJS, pg or I/O imports. Export quantidadeEfetiva and paraColuna from the cost util.

DB module (D-01): plain functions receiving a PoolClient; no pool, no class. carregarComposicao selects idprodutocomposto, idprodutomaster, idprodutodetail, quantidade from produto_composto ordered by idprodutocomposto. planejarNoBanco takes the util input minus produtos, plus a travar flag: if idsAvaliados is empty return an empty plan without querying products; otherwise load idproduto, descricaoproduto, statusproduto, valorcustocaixa, quantidadecaixa, valorcustounitario, custorealcaixa, custorealunitario, imposto, ipi, frete, outroimposto, valorst, valorvenda1..6, margemvenda1..6 for the evaluated ids and all their component ids (before and after). With travar, first select the evaluated ids ordered by idproduto FOR UPDATE, then the remaining ids, if any, without lock; without travar, one unlocked SELECT. Then call planejarRecalculo. gravarRecalculo issues one UPDATE per escrita, with column names taken only from a hardcoded list (valorcustocaixa, valorcustounitario, custorealcaixa, custorealunitario, margemvenda1..6, margemliquidavenda1..6), values as $N parameters, plus idusuarioalteracao, filtered by idproduto. Resolve ATHOS_SISTEMA_USUARIO_ID inside gravarRecalculo only when there is something to write, throwing the same InternalServerErrorException message the product service uses.

editarProduto hook (D-07, D-09): after building the existing valores map, the cost changed only if the map has custorealunitario and its 3-decimal value differs (null-aware) from the current row's. If not changed, keep the current flow untouched, with no extra query. If changed: BEGIN, run the same UPDATE, carregarComposicao, planejarNoBanco with avaliarOrigem false, the same composition as before and after, custoOrigemAnterior = custoUnitarioItem(current row), custoOrigemNovo = custoUnitarioItem(current row overlaid with valores), travar true; gravarRecalculo; COMMIT. ROLLBACK on any error once the transaction is open, keeping the existing error mapping. Response gains recalculoCompostos (the entries, possibly empty) only when the recalculation ran (D-09). Log one line per written composite with idproduto, custoAtual and custoNovo, so an overwritten value can be restored from the logs.

Existing tests (D-14): only CUSTO-E2 and CUSTO-E3 change cost. Adapt their shared helper so it locates the write by the SQL starting with "UPDATE produto SET" and expects 5 calls there (SELECT, BEGIN, UPDATE, composition SELECT, COMMIT) and 2 elsewhere; keep the exact SQL and parameter assertions. Note that the lock query contains the word UPDATE, so new tests must match writes by prefix.

Out of scope (D-13): no refusal of cycles on add, no alterado flag, no margemperda, no frontend, no migration, no bulk recalculation.
  </action>
  <reversibility rating="costly">Recalculated costs overwrite ERP values that the ERP keeps no history of here; the per-write log is the only trail. Settled by D-09.</reversibility>
  <verify>
    <automated>(cd apps/backend && npx --no-install tsc -p tsconfig.json --noEmit --incremental false) & T=$!; ATHOS_IT_CLONE=0 npm --prefix apps/backend test -- athos-produto --no-coverage & J=$!; wait $T; a=$?; wait $J; b=$?; test $a -eq 0 -a $b -eq 0</automated>
    Baseline [HEAD: tsc exit 0; 4 suites, 121 tests passed. EXPECT exit 0 and more than 121 passed]
    <automated>! grep -qE "from \"(pg|@nestjs/[a-z]+)\"" apps/backend/src/modules/integrations/athos/athos-composto-custo.util.ts</automated>
    [HEAD: file absent. EXPECT file present and exit 0]
  </verify>
  <done>A cost edit on an item rewrites both composite levels in one transaction, sale prices untouched; edits without cost change behave exactly as before.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Rule coverage and recalculation on composition changes</name>
  <files>apps/backend/src/modules/integrations/athos/athos-composto-custo.util.test.ts, apps/backend/src/modules/integrations/athos/athos-composto-custo.util.ts, apps/backend/src/modules/integrations/athos/athos-composto-custo.db.ts, apps/backend/src/modules/integrations/athos/athos-produto.service.ts, apps/backend/src/modules/integrations/athos/athos-produto.service.test.ts, apps/backend/src/modules/integrations/athos/athos-produto-composto.service.ts, apps/backend/src/modules/integrations/athos/athos-produto-composto.service.test.ts</files>
  <read_first>apps/backend/src/modules/integrations/athos/athos-produto-composto.service.test.ts (positional mock sequences for add, update and remove)</read_first>
  <behavior>
    - Two levels, doc case: 8.000 and 8.457, atualizar, bottom-up
    - quantidadecaixa 10, component qty 2 whose cost goes 0.25 to 0.30: box 5.000 to 6.000, unit 0.600; with ipi 10 on the composite, the master above receives 0.660
    - Divergent (stored 1.25, components 0.45 + 0.21, first goes to 0.520): divergente, custoNovo 0.73, diferenca -0.52, absent from escritas; with its id confirmed: written
    - Divergent with unchanged sum: sem_mudanca with divergente true
    - Tolerance: stored unit off by 0.001 is consistent, off by 0.002 is divergent
    - Partial chain: divergent B under consistent A gives A sem_mudanca, aguardando [B]; confirming B makes both atualizar
    - Cycle: two-node cycle terminates and is never written even when confirmed; origin inside the cycle; a node above the cycle is processed with the stored cost and lists the cycle member in aguardando; self-reference is ciclo
    - Incomplete: component without cost, missing product, null quantity; a component with null custorealunitario but a box cost is derived
    - Diamond: the top composite appears once, after both paths, using both new costs
    - Repeated pair rows are both summed
    - First component added is divergente; emptied composition gives an empty result; inactive composite is included with ativo false
    - Value above numeric(9,3): incompleto, fora_do_limite
    - No escrita ever has a key starting with valorvenda
    - atualizarQuantidade on a consistent composite writes it and its master in the transaction; removing the last component writes no cost; a failing composite write rolls back the composition change
  </behavior>
  <action>
Write the pure util tests listed above (D-11) from the fixtures of task 1, fixing the util wherever a case fails against the rules block (D-02, D-04, D-05, D-06, D-08).

Composition hooks (D-09) in the composite service; constructor and pool unchanged. In adicionarComponente, atualizarQuantidade and removerComponente: keep the existing guards, then inside the transaction call carregarComposicao just before the write (before the INSERT, UPDATE or DELETE) and again after the write and any usaprodutocomposto flag update; call planejarNoBanco with the master as origin, avaliarOrigem true, travar true, no explicit origin cost; gravarRecalculo; COMMIT. atualizarQuantidade has no transaction today: add BEGIN, COMMIT and a guarded ROLLBACK like the other two, keeping mapPgWriteError. Responses keep their fields and add recalculoCompostos. Log each written composite as in task 1. The master is computed first because all other evaluated nodes are above it (D-07).

Quantity-only edit (D-15, rule 12) in editarProduto, only when quantidadecaixa is sent non-null, differs from the row's and no cost field is sent non-null: load the composition; if the product has components, load the component products (unlocked SELECT) and call caixaParaNovaQuantidade. When it returns a value, derive with valorcustocaixa set to it and also write valorcustocaixa. The normal hook of task 1 then runs only if the 3-decimal unit cost really changed. Non-composites get at most the one composition SELECT more; adapt CUSTO-E3 style mocks accordingly (D-14). Tests: consistent composite with sum 0.5 and quantity 10 to 20 writes box 10.000 with unit cost unchanged and no recalculation above; divergent composite keeps its box cost; the preview with only quantidadecaixa shows the same result as the edit.

Existing tests (D-14): change only the mock sequences (the two composition SELECT results, and BEGIN for atualizarQuantidade) and add recalculoCompostos to exact-equality expectations. No assertion is removed or loosened. Update the query-order comments to match.
  </action>
  <verify>
    <automated>(cd apps/backend && npx --no-install tsc -p tsconfig.json --noEmit --incremental false) & T=$!; ATHOS_IT_CLONE=0 npm --prefix apps/backend test -- athos-produto athos-composto --no-coverage & J=$!; wait $T; a=$?; wait $J; b=$?; test $a -eq 0 -a $b -eq 0</automated>
    Baseline [HEAD: tsc exit 0; 121 tests for athos-produto, no athos-composto file. EXPECT exit 0, all pass]
  </verify>
  <done>Every case above passes; the three composition endpoints recalculate atomically and report what was written and what is pending.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 3: Preview and confirmation endpoints, plus clone integration test</name>
  <files>apps/backend/src/modules/integrations/athos/dto/recalculo-compostos.dto.ts, apps/backend/src/modules/integrations/athos/athos-produto-composto.service.ts, apps/backend/src/modules/integrations/athos/athos-produto-composto.service.test.ts, apps/backend/src/modules/integrations/athos/athos-produto-composto.controller.ts, apps/backend/src/modules/integrations/athos/athos-produto.controller.ts, apps/backend/src/modules/integrations/athos/athos-composto-custo.clone.it.test.ts</files>
  <read_first>apps/backend/src/modules/integrations/athos/athos-proposta-leitura.clone.it.test.ts (skip switch and double lock); apps/backend/src/modules/integrations/athos/dto/create-produto-composto.dto.ts</read_first>
  <behavior>
    - Preview: every SQL starts with SELECT, none has FOR UPDATE, no BEGIN; empty body shows a divergent composite with divergente true and its custoNovo
    - Preview with cost fields evaluates only the masters above; with a simulated composicao evaluates the product and above; with both: 422
    - Apply with a matching custoNovo writes the confirmed composite even though its sum did not change, then propagates upward
    - Apply with custoNovo off by more than 0.0005: 409, ROLLBACK, zero UPDATEs
    - Apply on an id that is not the product or above it, a non-composite, a ciclo or incompleto entry, or a repeated id: 422 and zero UPDATEs; unknown product: 404
  </behavior>
  <action>
DTOs (D-10), validated under whitelist plus forbidNonWhitelisted. Preview: optional valorcustocaixa, quantidadecaixa, valorcustounitario, custorealcaixa, custorealunitario (numbers, Min 0, converted with Type); optional composicao, a nested validated array reusing CreateProdutoCompostoDto; optional confirmar, array of integers. Apply: confirmacoes, non-empty nested validated array of idproduto (integer) and custoNovo (number, Min 0), where custoNovo is the box value shown by the preview.

Service previaRecalculoCompostos(idproduto, dto): 422 when cost fields and composicao come together or a simulated item equals the product; 404 when the product does not exist; load the composition as "antes"; "depois" is the same, or with this master's rows replaced by the simulated ones (quantity rounded to 3, synthetic row ids). With cost fields: read the product row, overlay the fields and the result of derivarCustosEdicao for them, apply rule 12 when only quantidadecaixa was sent, take custoUnitarioItem before and after as the explicit origin costs and use avaliarOrigem false (D-07); otherwise avaliarOrigem true, so an empty body evaluates the product, if composite, and everything above. planejarNoBanco with travar false and confirmados from confirmar; a confirmar id with no entry is 422. Return idproduto and recalculoCompostos. No BEGIN, no write.

Service aplicarRecalculoCompostos(idproduto, dto) (D-10): 422 on repeated ids; BEGIN; 404 check; plan over the current composition with avaliarOrigem true, travar true and the confirmed ids; before writing, check every confirmation: no entry gives 422 (not the product nor above it, or not composite), status ciclo or incompleto gives 422, abs(entry custoNovo - sent custoNovo) above 0.0005 gives 409 stating the computed value; then gravarRecalculo and COMMIT. Any error rolls back and goes through mapPgWriteError. Return the same shape as the preview and log each write.

Controller: POST ":idproduto/recalculo-compostos/previa" and POST ":idproduto/recalculo-compostos" on ProdutoCompostoController, both HttpCode 200, ParseIntPipe, the class's global guard. Swagger text (Portuguese without accents, as the file does) explaining statuses, divergente, aguardando, the confirm flow (preview, send confirmacoes; pass confirmar to the preview when confirming several levels at once) and that the apply call has no simulation: make the real change first. Mention recalculoCompostos in the composition endpoints' descriptions and in the PATCH description of the product controller.

Clone IT (D-12): same skip switch and double lock (127.0.0.1, 5440, athos) checked before any pg client is created; no password in the file. Set ATHOS_SISTEMA_USUARIO_ID from the lowest idfuncionariousuario in funcionario_usuario and restore it afterwards. Create temporary products with AthosProdutoService.criarProduto and random-suffixed descriptions: item (box cost 3, quantity 1), filler (0.457), kitB (quantidadecaixa 10, price 30), kitA (price 50). Sequence: add item x 2 to kitB (divergente, row unchanged); confirm kitB at 60; add kitB x 1 and filler x 1 to kitA and confirm kitA at 6.457; preview item cost 4 and assert all four rows and the composition are identical before and after; edit item to 4 and assert kitB 80 and kitA 8.457 with prices unchanged; set kitA cost explicitly to 20, edit item to 5, assert kitB 100 and kitA still 20 and divergente; apply with a stale value (409, nothing written) and then with 10.457; remove the filler and assert kitA 10. In afterAll delete the composition rows and then the products by the recorded ids, assert none remain, and end the test client and the private pg pools of the three services so Jest exits.

Run it with ATHOS_IT_CLONE=1, ATHOS_PG_HOST=127.0.0.1, ATHOS_PG_PORT=5440, ATHOS_PG_DB=athos, ATHOS_PG_USER=postgres and the clone password from memory/athos_postgres_9_0_5.md passed on the command line. If the container is stopped, start it with docker start athos-teste. If the clone is unavailable, say in the SUMMARY that the IT did not run; never point it at another database. The clone is PostgreSQL 14, so also check by reading that no new SQL uses anything above 9.0.
  </action>
  <verify>
    <automated>(cd apps/backend && npx --no-install tsc -p tsconfig.json --noEmit --incremental false) & T=$!; ATHOS_IT_CLONE=0 npm --prefix apps/backend test -- modules/integrations/athos --no-coverage & J=$!; wait $T; a=$?; wait $J; b=$?; test $a -eq 0 -a $b -eq 0</automated>
    Baseline [HEAD: tsc exit 0; 40 suites passed, 6 skipped; 840 tests passed, 32 skipped. EXPECT exit 0, more than 840 passed, one more skipped suite]
    Then run the clone IT as described in the action: npm --prefix apps/backend test -- athos-composto-custo.clone --no-coverage with the clone environment; all tests pass, none skipped.
  </verify>
  <done>Preview writes nothing, confirmation writes only what was confirmed plus consistent masters, and the clone IT passes leaving no rows.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| API client to backend | ids, costs, quantities and confirmations are untrusted |
| backend to Athos database | writes land in the production ERP |
| developer machine to database | integration tests must only reach the local clone |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-eto-01 | Tampering | gravarRecalculo dynamic UPDATE | high | mitigate | column names from a hardcoded list, values parameterised, DTO whitelist |
| T-eto-02 | Tampering | overwrite of costs set on purpose | high | mitigate | divergence rule; only confirmed ids overwrite a divergent cost; custoNovo must match (409) |
| T-eto-03 | Tampering | partial or concurrent recalculation | high | mitigate | single transaction with the triggering change; FOR UPDATE ordered by idproduto; ROLLBACK on any error |
| T-eto-04 | Denial of service | cyclic composition | medium | mitigate | cycle detection before the post-order walk; cyclic nodes never recursed into |
| T-eto-05 | Repudiation | overwritten ERP cost | medium | mitigate | idusuarioalteracao on every write and one log line with old and new cost |
| T-eto-06 | Elevation of privilege | new POST routes | medium | mitigate | covered by the global InternalAuthGuard; no public decorator |
| T-eto-07 | Tampering | integration test reaching production | critical | mitigate | skip switch plus host, port and database lock before any client |
| T-eto-SC | Tampering | npm/pip/cargo installs | high | accept | this plan installs no package |
</threat_model>

<verification>
- The full Athos test folder and the type check pass (task 3 command).
- The clone IT passes with ATHOS_IT_CLONE=1, or the SUMMARY states why it did not run.
- git diff of existing test files shows only mock-sequence and additive-response changes (D-14).
</verification>

<success_criteria>
Changing an item cost or a composition updates every consistent composite above it, atomically, without touching sale prices; divergent, incomplete and cyclic composites are reported and left alone; a preview writes nothing; divergent ones are written only after confirmation with the previewed value.
</success_criteria>

<output>
Create .planning/quick/261231-eto-recalculo-de-custo-dos-compostos-do-atho/261231-eto-SUMMARY.md when done. Include: how to call preview and confirmation; whether the clone IT ran; that deployment needs both stacks redeployed; and that a quantity-only edit rescales the box cost of a consistent composite but leaves a divergent one untouched.
</output>
