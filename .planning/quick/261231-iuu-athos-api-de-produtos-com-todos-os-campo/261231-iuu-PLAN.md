---
phase: quick-261231-iuu
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/backend/src/modules/integrations/athos/athos-produto-fiscal.util.ts
  - apps/backend/src/modules/integrations/athos/athos-produto-fiscal.util.test.ts
  - apps/backend/src/modules/integrations/athos/athos-produto-fiscal.db.ts
  - apps/backend/src/modules/integrations/athos/athos-produto-fiscal.clone.it.test.ts
  - apps/backend/src/modules/integrations/athos/athos-defaults.util.ts
  - apps/backend/src/modules/integrations/athos/athos-defaults.util.test.ts
  - apps/backend/src/modules/integrations/athos/athos-defaults.service.ts
  - apps/backend/src/modules/integrations/athos/athos-defaults.service.test.ts
  - apps/backend/src/modules/integrations/athos/athos-produto.service.ts
  - apps/backend/src/modules/integrations/athos/athos-produto.service.test.ts
  - apps/backend/src/modules/integrations/athos/athos-produto-custo.util.ts
  - apps/backend/src/modules/integrations/athos/athos-produto-custo.util.test.ts
  - apps/backend/src/modules/integrations/athos/dto/create-produto.dto.ts
  - apps/backend/src/modules/integrations/athos/dto/create-produto.dto.test.ts
  - apps/backend/src/modules/integrations/athos/athos-produto.controller.ts
  - apps/backend/src/modules/integrations/athos/athos-produto.controller.test.ts
  - apps/backend/src/modules/integrations/athos/athos.service.ts
  - .env.example
  - deploy/stack.env.example
  - deploy/docker-compose.vps.yml
  - deploy/docker-compose.box.vps.yml
autonomous: true
requirements: [F1, F2, F3, F4, F5, F6, F7, F8, F9, F10, F11, F12, F13, F14, A1, A2, A3, A4, A5, A6, A7, A8, A9]

estimate:
  tokens: 160000
  raw_tokens: 160000
  tasks: 3
  confidence: low

must_haves:
  truths:
    - "A1: creating and editing accept each of the 26 new fields and the stored value reads back on the clone"
    - "A2: unknown IBS/CBS code, classification of another CST, and CST without classification answer 422 and write nothing"
    - "A3: creating without fiscal data stores the coherent general set and returns avisos"
    - "A4: a sent NCM with a dominant set uses that set; a divided NCM uses the general set"
    - "A5: sending only CSOSN 500 never results in CFOP 5102 or tributacao 00"
    - "A6: editing one field changes no other fiscal column"
    - "A7: editing ipi updates cost, margin and the composite above, in the same transaction"
    - "A8: absent, partial, invalid and complete IBS/CBS configuration are tested, and configuration never makes a creation fail"
    - "F11: GET athos/produtos/:idproduto returns every new field and GET athos/produtos/lookup/ibscbs lists valid classifications and CSTs"
    - "A9: tsc and the whole backend suite pass"
  artifacts:
    - path: "apps/backend/src/modules/integrations/athos/athos-produto-fiscal.util.ts"
      provides: "Pure rules: fiscal set choice, spec 3.2 defaults, IBS/CBS config reading"
    - path: "apps/backend/src/modules/integrations/athos/athos-produto-fiscal.db.ts"
      provides: "IBS/CBS existence check and lookup queries over a PoolClient, PostgreSQL 9.0 SQL"
    - path: "apps/backend/src/modules/integrations/athos/athos-produto-fiscal.clone.it.test.ts"
      provides: "Gated write tests against the clone only"
  key_links:
    - from: "apps/backend/src/modules/integrations/athos/athos-defaults.service.ts"
      to: "apps/backend/src/modules/integrations/athos/athos-produto-fiscal.util.ts"
      via: "groups built by agruparConjuntos and cached with the mode defaults"
      pattern: "gruposFiscais"
    - from: "apps/backend/src/modules/integrations/athos/athos-produto.service.ts"
      to: "apps/backend/src/modules/integrations/athos/athos-produto-fiscal.util.ts"
      via: "criarProduto chooses the whole fiscal set with escolherConjunto"
      pattern: "escolherConjunto"
    - from: "apps/backend/src/modules/integrations/athos/athos-produto.service.ts"
      to: "apps/backend/src/modules/integrations/athos/athos-produto-fiscal.db.ts"
      via: "IBS/CBS validation on create and, under the lock, on edit"
      pattern: "problemaIbsCbs"
    - from: "apps/backend/src/modules/integrations/athos/athos-produto.service.ts"
      to: "apps/backend/src/modules/integrations/athos/athos-produto-custo.util.ts"
      via: "ipi in DadosCustoDto drives derived costs and takes the cost lock"
      pattern: "ipi: true"
---

<objective>
The Athos product API accepts every product fiscal field, including IBS/CBS, and fills coherent defaults on creation (spec sections 2 to 7, decisions F1 to F14).

Purpose: today IBS/CBS fields are rejected with 400 and each fiscal field is defaulted by its own mode, which stores incoherent combinations (tax substitution CSOSN and CFOP with normal taxation) in the production ERP.
Output: a pure fiscal rules util, coherent set defaults, 26 new fields with validation, IBS/CBS rules and optional configuration, a read-only IBS/CBS lookup, ipi inside the cost calculation, unit tests and a gated clone test.
</objective>

<execution_context>
@~/.claude/gsd-core/workflows/execute-plan.md
@~/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@CLAUDE.md
@apps/backend/src/modules/integrations/athos/dto/create-produto.dto.ts
@apps/backend/src/modules/integrations/athos/athos-defaults.util.ts
@apps/backend/src/modules/integrations/athos/athos-defaults.service.ts
@apps/backend/src/modules/integrations/athos/athos-produto.service.ts
@apps/backend/src/modules/integrations/athos/athos-produto-custo.util.ts

<hard_rules>
- Production Athos data is off limits. Every database run targets only the local clone 127.0.0.1:5440, database athos. Never load the repo .env.
- The clone password is in memory/athos_postgres_9_0_5.md. It goes only on the command line, never into a file.
- The container athos-teste is already running. Do not stop or remove it.
- Do not touch .planning/STATE.md, .planning/ROADMAP.md, the reference documents under .planning/phases, or any uncommitted file you did not create. Stage by explicit path only. No push, no PR.
- The repository is PUBLIC: tests and documents carry only invented round numbers. No real product costs, prices, ids, counts or other store data.
- F5: no IBS/CBS CST, classification or rate appears as a default, example or recommendation in code, Swagger decorators, .env.example, compose or docs. Tests use constants whose names say they are test values; the clone test picks valid codes by querying the clone tables.
- Production is PostgreSQL 9.0.5 and the clone is 14, so the clone will not catch newer SQL. Do not use FILTER, ON CONFLICT, LATERAL, or the functions added in 9.1 (left, right, concat, format). Use substr.
- F12: column names come only from fixed lists; values travel only as parameters.
- Run independent checks at the same time (tsc beside the test suite). Clone tests always run with --runInBand.
- If the checkout has no node_modules, symlink the ones of the main checkout and remove the links at the end. Install nothing.
</hard_rules>

<specification>
Restated in full because the source file is not committed and is absent from a worktree.

Section 2, new accepted fields (table produto; "monetario" stores up to 3 decimals). API validation:
| Field | Column | Validation |
| cstibscbs | varchar(4) | 3 digits; exists in cst_ibscbs.cst |
| cclasstribibscbs | varchar(7) | 6 digits; exists in ibscbs_cclasstrib.cclasstrib |
| ibsaliquota, cbsaliquota | monetario | 0 to 100 |
| utilizareducaoibscbs | boolean | boolean |
| porcreducaoibs, porcreducaocbs | integer | integer 0 to 100 |
| cest | varchar(7) | 7 digits |
| ncmex | varchar(10) | up to 10 characters |
| ncmtipo | integer | integer, minimum 0 |
| idcfopsaidaiterestadual (spelled like this, without the n) | varchar(4) | 4 digits starting with 6 |
| cfoptroca | varchar(4) | 4 digits |
| piscstnfe, cofinscstnfe | varchar(2) | 2 digits |
| pisaliquota, pisaliquotanfe, cofinsaliquota, cofinsaliquotanfe | monetario | 0 to 100 |
| ipi | numeric(6,2) | 0 to 100; enters cost (section 5) |
| ipicst | varchar(2) | 2 digits |
| ipisaida | monetario | 0 to 100 |
| codigoenquadramentoipi | varchar(3) | 3 digits |
| codigobeneficiofiscal, codigobeneficiofiscalnfe | varchar(20) | up to 20 characters |
| tributacaonfesimples, tributacaonfelucro | varchar(2) | 2 digits |
The nfse* fields are service fields and stay out.

IBS/CBS cross-field rules (422), on final values:
- CST and classification go together; one without the other is refused.
- The classification must belong to the CST: its first three characters are the CST.
- cst_ibscbs repeats a CST across many rows: use EXISTS, never assume one row.
- A classification whose nfe and nfce flags are both false is refused.
- porcreducaoibs or porcreducaocbs above 0 requires utilizareducaoibscbs = true.

Section 3: defaults apply ONLY on creation (an edit writes only what was sent). A sent value always wins; a default only fills an absent or null field.

3.1 The fiscal SET is chosen as a whole: icms, icmsnfe, tributacao, tributacaonfe, codigocsosn, codigocsosnnfe, idcfopsaida, cfopsat.
1. CSOSN or CFOP sent (F4 widens this to any of the 8): the most common set among active products having the same sent values. CSOSN sent for one side counts for both.
2. NCM sent and none of the set sent: the most common set among active products of that NCM, only if the NCM has at least 5 products and the set covers at least 80% of them.
3. Otherwise: the general set without tax substitution, on both sides: CSOSN 102, tributacao 00, ICMS FF, CFOP 5102.
Incomplete or incoherent sets (for example CSOSN 500 with tributacao 00, or CSOSN 102 with CFOP 5405) can never be a reference.

3.2 Other fields:
| piscst, cofinscst | as today (mode) |
| piscstnfe, cofinscstnfe | same final value as piscst and cofinscst |
| pisaliquota, pisaliquotanfe, cofinsaliquota, cofinsaliquotanfe | 0 |
| origem, origemnfe | as today (mode) |
| ipi | 0 |
| ncmtipo | 0 |
| idcfopsaidaiterestadual | 6102 when the final idcfopsaida is 5102; otherwise empty, with an aviso |
| tributacaonfesimples, tributacaonfelucro | same final value as tributacaonfe |
| utilizareducaoibscbs, porcreducaoibs, porcreducaocbs | false, 0, 0 |
| cstibscbs, cclasstribibscbs, ibsaliquota, cbsaliquota | only from configuration (3.3) |
| cest, ncmex, ipicst, ipisaida, codigoenquadramentoipi, codigobeneficiofiscal, codigobeneficiofiscalnfe, cfoptroca | no default, ever: a wrong value is worse than empty |

3.3 Four optional environment variables, no fiscal value fixed in code: ATHOS_PADRAO_IBSCBS_CST, ATHOS_PADRAO_IBSCBS_CCLASSTRIB, ATHOS_PADRAO_IBS_ALIQUOTA, ATHOS_PADRAO_CBS_ALIQUOTA.
- No configuration: fill nothing and say so in the response.
- Partial configuration or unknown code: ignore the whole default, warn in the response and in the log. The creation must not fail because of it.
- If the user sends CST or classification, mix in no CST, classification or rate from configuration.
The accountant supplies the values; Athos has IBS/CBS calculation on, so these fields can change issued invoices. Do not choose them.

3.4 NCM absent: keep today's behaviour (store mode) and add an aviso saying the NCM was presumed.

Section 4, creation response, added without removing anything: padroesAplicados (fields filled and their values), origemPadraoFiscal (enviado, ncm or geral), avisos (texts: IBS/CBS without configuration, NCM presumed, general set used, interstate CFOP empty). GET athos/produtos/:idproduto must return every section 2 field. A new read-only query lists the valid CSTs and classifications for the screen to use later.

Section 5: ipi is part of custorealcaixa. On create and edit a sent ipi goes through derivarCustosCriacao and derivarCustosEdicao with the NEW value, updating costs and margins. If the product is a composite item, the same composite recalculation runs in the same transaction under the same lock. No other rate of this task enters cost.

Section 6: PostgreSQL 9.0.5; values by parameter and column names from fixed lists; no change or bulk fix of existing products; no production writes; no costs, prices or store data in tests or documents.

Section 7, done when: (1) create and edit accept each section 2 field and a clone test confirms the stored value; (2) unknown IBS/CBS code, classification of another CST and CST without classification give 422; (3) creating without fiscal data gives the coherent general set with avisos; (4) an NCM with a dominant set uses it, a divided NCM uses the general set; (5) sending only CSOSN 500 does not result in CFOP 5102 or tributacao 00; (6) editing a field changes no other fiscal field; (7) editing ipi updates cost, margin and composites; (8) IBS/CBS configuration absent, partial, invalid and complete is tested; (9) tsc and all backend tests pass.
</specification>

<database_facts>
Read on the clone. All 26 columns exist with the types above. Column defaults already present: ibsaliquota 0, cbsaliquota 0, utilizareducaoibscbs false, porcreducaoibs 0, porcreducaocbs 0. produto.codigocsosn has an FK to csosn; no other fiscal FK. Empty strings exist in fiscal columns beside NULL. ibscbs_cclasstrib.cclasstrib is unique, 6 digits, with columns descricao, nfe, nfce; cst_ibscbs has columns cst and descricao, and the same CST can carry two spellings of the description. produto has rules that update conf_inicial on INSERT and UPDATE, and a BEFORE INSERT OR UPDATE trigger (tg_alterarproduto) that sets ultimaalteracao and sincronizado: whole-row comparisons must ignore ultimaalteracao, sincronizado and idusuarioalteracao.
</database_facts>

<interfaces>
AthosDefaultsService.getDefaults() returns ProductDefaults, cached 24h; today one SELECT over products with statusproduto = true AND vendeproduto = true; it throws when the query fails and criarProduto then answers 500 (F14: keep that, despite the code comment saying it never throws).
AthosProdutoService.editarProduto takes the lock through comTravaDeCustos when travar is true; gravarEdicao reads the row with a SELECT that starts with "SELECT descricaoproduto, valorcustocaixa" (test fixtures match that prefix) and ends with "valorvenda1 ... valorvenda6 FROM produto" (test CUSTO-E1 matches that).
CHAVES_DE_CUSTO is typed Record of keyof DadosCustoDto, so a new key in the type must be added there.
ProdutoController takes AthosService (lookups and GET) and AthosProdutoService. AthosService(prisma) uses only its own pg pool for product reads, so a test can build it with an empty prisma stub. AthosService.buscarProdutoPorId selects p.*.
</interfaces>
</context>

<tasks>

<task type="tracer" tdd="true">
  <name>Task 1: Creation without fiscal data stores a coherent set, end to end down to the clone</name>
  <files>apps/backend/src/modules/integrations/athos/athos-produto-fiscal.util.ts, apps/backend/src/modules/integrations/athos/athos-produto-fiscal.util.test.ts, apps/backend/src/modules/integrations/athos/athos-defaults.util.ts, apps/backend/src/modules/integrations/athos/athos-defaults.util.test.ts, apps/backend/src/modules/integrations/athos/athos-defaults.service.ts, apps/backend/src/modules/integrations/athos/athos-defaults.service.test.ts, apps/backend/src/modules/integrations/athos/athos-produto.service.ts, apps/backend/src/modules/integrations/athos/athos-produto.service.test.ts, apps/backend/src/modules/integrations/athos/athos-produto-fiscal.clone.it.test.ts</files>
  <precondition>The container athos-teste is running and publishes 127.0.0.1:5440.</precondition>
  <read_first>apps/backend/src/modules/integrations/athos/athos-composto-custo.clone.it.test.ts (skip switch, double lock, setup, cleanup); apps/backend/src/modules/integrations/athos/athos-produto.service.test.ts (criarProduto block, getInsertColValue)</read_first>
  <behavior>
    - A set is a reference only when its 8 values are non-empty, codigocsosn equals codigocsosnnfe, tributacao equals tributacaonfe, idcfopsaida equals cfopsat, CSOSN is not 900, and these three are all true or all false: CSOSN in 201/202/203/500, tributacao in 10/30/60/70, second digit of the CFOP is 4
    - Sent fields filter the reference sets; highest total wins; ties go to the smallest key
    - CSOSN sent for one side fills the other, with or without a matching reference
    - No matching reference: nothing else of the set is filled, origem is enviado, aviso present
    - NCM: 5 products with 4 covered qualifies; 4 products does not; 5 with 3 covered does not; incomplete or incoherent products count in the NCM total
    - Nothing sent and no qualifying NCM: general set, origem geral
  </behavior>
  <action>
Write the util tests first, then the code. Comments and user-facing texts in Portuguese without accents, like the module.

New pure util athos-produto-fiscal.util.ts (F2: no NestJS, pg or I/O). Export COLUNAS_CONJUNTO (the 8 columns, in the order listed in spec 3.1), CONJUNTO_GERAL (spec 3.1 case 3), NCM_MINIMO_PRODUTOS = 5 and NCM_COBERTURA_MINIMA = 0.8, the type GrupoFiscal (ncm or null, the 8 values each string or null, total), agruparConjuntos(rows) which counts active rows by ncm plus the 8 columns treating empty string and null as null, and escolherConjunto taking the sent set values, the sent NCM and the groups and returning the values, the origin (enviado, ncm, geral) and a flag for "no reference matched".
Reference rule per F3, as in behavior. Aggregate references across NCMs by the 8 values before comparing totals; the tie key is the 8 values in COLUNAS_CONJUNTO order joined by a separator, smallest first. For NCM qualification divide the set total by the NCM total (all its groups, references or not) and compare with the constant using greater or equal.
F4 lives in ONE clearly named function with a comment saying it is a provisional choice for a gap in the spec, awaiting the user's confirmation: any of the 8 sent selects case 1; before matching, a CSOSN sent for one side only is mirrored to the other; when nothing matches, return only that mirrored CSOSN.

Defaults (F2): FISCAL_FIELDS shrinks to origem, origemnfe, tipoitem, piscst, cofinscst, ncm; drop the 7 removed members from ProductDefaults and add an optional gruposFiscais. In the service add cfopsat to the existing SELECT (same single query) and cache the mode defaults together with agruparConjuntos(result.rows). The load still throws on query failure (F14).

criarProduto: after the mode defaults, call escolherConjunto with the set values the DTO carries (null counts as absent, F1), dto.ncm (the SENT one, never the mode NCM) and gruposFiscais or an empty list; apply each returned value only where merged is null or undefined, recording it in appliedDefaults; add cfopsat handling through the existing column list. F1 also: the INSERT omits every null or undefined merged value (derived cost and margin columns keep today's handling). Return idproduto, padroesAplicados (the appliedDefaults map: operational, cost placeholders and fiscal; derived costs and margins keep being logged only), origemPadraoFiscal and avisos (F10). Avisos in this task: NCM presumed (when the mode NCM was applied), general set used (origem geral), and no reference for the sent values (only when some set column is still empty afterwards). editarProduto does not change here.

Clone test athos-produto-fiscal.clone.it.test.ts: describe.skip unless ATHOS_IT_CLONE=1; refuse anything but host 127.0.0.1, port 5440, database athos before creating any client; no password in the file; temporary products described with a fixed ZZ TESTE FISCAL prefix and a random suffix; ATHOS_SISTEMA_USUARIO_ID from the lowest idfuncionariousuario and restored; capture and restore conf_inicial.datahora; afterAll deletes composition rows then products by the collected ids, asserts 0 leftovers and ends every pool. Cases: creation with no fiscal data stores the general set and returns the avisos (A3); two invented NCMs, checked to have zero products first: five temporary products with one identical tax substitution set make the NCM dominant, five split three and two make it divided, and the creation that follows uses a NEW AthosDefaultsService and AthosProdutoService so the cache is empty (A4); creation with only CSOSN 500 stores a tributacao other than 00 and a CFOP other than 5102 (A5).

Existing tests, only these changes, because the spec replaces per-field mode for the set:
(a) athos-defaults.util.test.ts: the DEFD-01 computeDefaults case asserts no icms and no tributacao, and asserts piscst and ncm; the two FISCAL_FIELDS count and content cases expect the 6 names.
(b) athos-defaults.service.test.ts: the first case asserts piscst and cofinscst from the sample instead of icms and tributacao, plus the single group with total 5.
(c) athos-produto.service.test.ts: the two assertions equal to an object holding only idproduto 42 expect the four response keys, with idproduto 42 and origem geral; DFIS-aplicado mocks mode fields (clearly fake piscst and tipoitem) and asserts them plus the general ICMS and tributacao; DFIS-omitido asserts the general ICMS value and no piscst, tipoitem or ncm column; OBSV-01b sends the 8 set fields too, assertion unchanged.
Any other failing assertion is a regression: fix the code. Commit: feat(261231-iuu).
  </action>
  <verify>
    <automated>(unset $(env | grep -o '^ATHOS_[A-Z0-9_]*') DATABASE_URL; npm --prefix apps/backend run test -- athos-produto athos-composto athos-defaults --no-coverage)</automated>
    <fails_when>non-zero exit, or fewer than 293 passed tests [HEAD: 9 suites passed, 2 skipped; 293 passed, 21 skipped, 314 total]</fails_when>
    <automated>ATHOS_IT_CLONE=1 ATHOS_PG_HOST=127.0.0.1 ATHOS_PG_PORT=5440 ATHOS_PG_DB=athos ATHOS_PG_USER=postgres ATHOS_PG_PASS="$(sed -n 's/.*user `postgres`\/`\([^`]*\)`.*/\1/p' memory/athos_postgres_9_0_5.md)" npm --prefix apps/backend run test -- athos-produto-fiscal.clone --runInBand --no-coverage</automated>
    <fails_when>non-zero exit, or any test skipped or failed [HEAD: no such file, exit 1]</fails_when>
    <automated>(cd apps/backend && npx --no-install tsc -p tsconfig.json --noEmit --incremental false)</automated>
    <fails_when>non-zero exit</fails_when>
  </verify>
  <done>A product created without fiscal data on the clone holds one coherent set, the response carries the three new keys, and A3, A4, A5 pass.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: The new fields except ipi, their defaults, IBS/CBS rules and configuration, and the lookup</name>
  <files>apps/backend/src/modules/integrations/athos/dto/create-produto.dto.ts, apps/backend/src/modules/integrations/athos/dto/create-produto.dto.test.ts, apps/backend/src/modules/integrations/athos/athos-produto-fiscal.util.ts, apps/backend/src/modules/integrations/athos/athos-produto-fiscal.util.test.ts, apps/backend/src/modules/integrations/athos/athos-produto-fiscal.db.ts, apps/backend/src/modules/integrations/athos/athos-produto.service.ts, apps/backend/src/modules/integrations/athos/athos-produto.service.test.ts, apps/backend/src/modules/integrations/athos/athos.service.ts, apps/backend/src/modules/integrations/athos/athos-produto.controller.ts, apps/backend/src/modules/integrations/athos/athos-produto.controller.test.ts, apps/backend/src/modules/integrations/athos/athos-produto-fiscal.clone.it.test.ts, .env.example, deploy/stack.env.example, deploy/docker-compose.vps.yml, deploy/docker-compose.box.vps.yml</files>
  <read_first>apps/backend/src/modules/integrations/athos/athos-composto-trava.ts; apps/backend/src/modules/integrations/athos/athos.service.ts (only buscarProdutoPorId and buscarMarcas, find them with grep); apps/backend/src/modules/integrations/athos/__fixtures__/composto.fixtures.ts (comTravaFalsa)</read_first>
  <behavior>
    - Each field: a valid value passes and invalid values give 400 through ValidationPipe with whitelist, transform and forbidNonWhitelisted (the main.ts options), for both DTOs; null passes; an nfse field is still refused
    - Every row of spec 3.2 except ipi, including mirrors using a sent piscst or tributacaonfe, and the interstate CFOP with its aviso
    - Config: all four empty is absent; one to three set is partial; bad CST or classification format, unknown code, foreign CST, classification without nfe and nfce, rate not a dot-decimal between 0 and 100, or a failing lookup query is invalid; complete and valid fills the four columns. Only complete and valid fills anything, and the creation succeeds in every case
    - User sends CST or classification: nothing comes from configuration; both sent without both rates adds an aviso
    - Edit: rules use sent else stored values and run only when an involved field is sent; clearing both CST and classification with null is allowed, clearing one is 422; an unrelated edit of a product with inconsistent stored values is not blocked
    - Edit sending any IBS/CBS rule field takes the lock and writes only what was sent; a 422 leaves no UPDATE
  </behavior>
  <action>
DTO: add the 25 section 2 fields other than ipi to CreateProdutoDto (UpdateProdutoDto inherits through PartialType). IsOptional on all; digit patterns with anchored Matches after IsString; MaxLength for ncmex and the two benefit codes; idcfopsaidaiterestadual is 6 followed by three digits; numeric fields use Type Number with IsNumber or IsInt, Min and Max per the table. Format errors are 400 (F6). ApiPropertyOptional with a Portuguese description and NO example on any of these fields (F5).

Util: add the exported list CAMPOS_FISCAIS_NOVOS of the new column names; a function returning the spec 3.2 defaults from the merged values (mirrors only when the source is not null; interstate CFOP only when the final idcfopsaida is 5102, else flag it); and lerPadraoIbsCbs(env) returning absent, partial, invalid or ok with the four values (values trimmed, empty string means not set; rates match digits with an optional dot fraction and are at most 100).

athos-produto-fiscal.db.ts (functions over a PoolClient): problemaIbsCbs(client, cst, cclasstrib) returning a Portuguese message or null, with empty string treated as missing: both missing is fine; exactly one is the pair error; otherwise one SELECT with EXISTS columns for CST in cst_ibscbs, classification in ibscbs_cclasstrib, and classification with nfe or nfce true; then report unknown CST, unknown classification, classification not starting with the CST (substr), classification not valid for NF-e nor NFC-e. Also a pure check for the reduction rule (put it in the util). consultarIbsCbs(client) returns classificacoes (cclasstrib, cst as substr of the first three, descricao, nfe, nfce, only those with nfe or nfce true, ordered) and csts (distinct cst with min(descricao), only CSTs having at least one of those classifications, ordered).

criarProduto, in this order after the set of task 1: apply the 3.2 defaults where null (record them; add the interstate CFOP aviso when it stays empty). If the DTO has neither CST nor classification, handle configuration: absent adds the "IBS/CBS sem configuracao" aviso; partial or invalid adds a "configuracao ignorada" aviso and logger.warn; ok is checked with problemaIbsCbs inside try/catch, where a problem or a thrown query means ignore the whole default with aviso and warn, else fill the four columns where null and record them in appliedDefaults. If the DTO has either code, never read configuration into it; validate the final pair and answer 422 (UnprocessableEntityException) on a problem; when both codes are sent and either rate is not, add the aviso that the omitted rates stay 0 (F10). Then the reduction rule on merged values, 422. Both checks run before the INSERT. The new columns join the INSERT through CAMPOS_FISCAIS_NOVOS.

Edit (F6, F7, F9): ALLOWED_UPDATE_FIELDS takes CAMPOS_FISCAIS_NOVOS; no default and no mirrored field on edit. travar becomes true also when cstibscbs, cclasstribibscbs, utilizareducaoibscbs, porcreducaoibs or porcreducaocbs is not undefined. Add those five columns to the current-row SELECT BEFORE valorvenda1, keeping its prefix and its ending. After the existing checks and before building the UPDATE: final value is the sent one when not undefined, else the stored one; run the pair check when CST or classification is sent; run the reduction rule when any of its three fields is sent; 422 on failure.

Lookup and read (F11): AthosService.buscarIbsCbs() following the buscarMarcas pattern over consultarIbsCbs; ProdutoController GET lookup/ibscbs declared beside the other lookups, before :idproduto, with ApiOperation and ApiOkResponse; add its controller test. Update the POST ApiOkResponse and description to the new response and defaults. buscarProdutoPorId already selects every column: do not change it, prove it in the clone test.

Config files (F5): the four variables, empty, in .env.example and deploy/stack.env.example next to ATHOS_SISTEMA_USUARIO_ID, with a comment saying all four or none, values come from the accountant, rates use a dot, and no example value; in both compose files as the variable name mapped to its interpolation with an empty fallback, in the backend service next to ATHOS_SISTEMA_USUARIO_ID. Preserve each file's BOM.

Existing tests: clear the four variables in beforeEach of the produto service test; OBSV-01b input gains every field of spec 3.2 that now has a default (assertion unchanged). Nothing else changes.

Clone test additions, with codes queried from the clone tables and test-named rates: create and edit each new field and read back the stored value from produto (A1) and through AthosService.buscarProdutoPorId; unknown code, foreign CST, CST alone and a classification without nfe and nfce (when the clone has one) give 422 and leave no product on create and an identical row on edit (A2); editing one field changes no other column, comparing the whole row apart from idusuarioalteracao, ultimaalteracao and sincronizado (A6); configuration absent, partial, invalid and complete, saving and restoring the four variables (A8); the lookup returns no classification with both flags false. Commit: feat(261231-iuu).
  </action>
  <verify>
    <automated>(unset $(env | grep -o '^ATHOS_[A-Z0-9_]*') DATABASE_URL; npm --prefix apps/backend run test -- athos-produto athos-composto athos-defaults create-produto.dto --no-coverage)</automated>
    <fails_when>non-zero exit, or fewer passed tests than after task 1</fails_when>
    <automated>ATHOS_IT_CLONE=1 ATHOS_PG_HOST=127.0.0.1 ATHOS_PG_PORT=5440 ATHOS_PG_DB=athos ATHOS_PG_USER=postgres ATHOS_PG_PASS="$(sed -n 's/.*user `postgres`\/`\([^`]*\)`.*/\1/p' memory/athos_postgres_9_0_5.md)" npm --prefix apps/backend run test -- athos-produto-fiscal.clone --runInBand --no-coverage</automated>
    <fails_when>non-zero exit, or any test skipped or failed</fails_when>
    <automated>(cd apps/backend && npx --no-install tsc -p tsconfig.json --noEmit --incremental false)</automated>
    <fails_when>non-zero exit</fails_when>
    <automated>for v in ATHOS_PADRAO_IBSCBS_CST ATHOS_PADRAO_IBSCBS_CCLASSTRIB ATHOS_PADRAO_IBS_ALIQUOTA ATHOS_PADRAO_CBS_ALIQUOTA; do for f in .env.example deploy/stack.env.example; do grep -qx "$v=" "$f" || exit 1; done; for f in deploy/docker-compose.vps.yml deploy/docker-compose.box.vps.yml; do grep -qF "$v: \${$v:-}" "$f" || exit 1; done; done # [HEAD=1 EXPECT==0]</automated>
    <fails_when>non-zero exit: a variable is missing or carries a value</fails_when>
  </verify>
  <done>All 25 fields are accepted, validated, stored and read back; IBS/CBS rules and the four configuration states behave as specified; the lookup answers.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 3: ipi enters cost and margins, composites follow, final checks</name>
  <files>apps/backend/src/modules/integrations/athos/athos-produto-custo.util.ts, apps/backend/src/modules/integrations/athos/athos-produto-custo.util.test.ts, apps/backend/src/modules/integrations/athos/dto/create-produto.dto.ts, apps/backend/src/modules/integrations/athos/dto/create-produto.dto.test.ts, apps/backend/src/modules/integrations/athos/athos-produto-fiscal.util.ts, apps/backend/src/modules/integrations/athos/athos-produto-fiscal.util.test.ts, apps/backend/src/modules/integrations/athos/athos-produto.service.ts, apps/backend/src/modules/integrations/athos/athos-produto.service.test.ts, apps/backend/src/modules/integrations/athos/athos-produto-fiscal.clone.it.test.ts</files>
  <read_first>apps/backend/src/modules/integrations/athos/athos-produto-custo.util.test.ts; apps/backend/src/modules/integrations/athos/athos-composto-custo.util.ts (custoUnitarioItem and colunasDoCusto only, find them with grep)</read_first>
  <behavior>
    - Creation: box cost 100 with ipi 10 gives real box cost 110; only a real cost of 110 with ipi 10 gives table cost 100 (same for only a real unit cost)
    - Edit of ipi alone: real costs and margins follow the stored box cost; table costs are not written
    - Edit of ipi with a sent real cost: the sent value prevails
    - ipi null counts as 0; every result without ipi is identical to today
    - ipi alone takes the lock and a composite above is recalculated in the same transaction
  </behavior>
  <action>
Add ipi to the DTO (0 to 100, same style as the other rates, no example), to CAMPOS_FISCAIS_NOVOS, to the 3.2 defaults (0), to DadosCustoDto and therefore to CHAVES_DE_CUSTO (F8, F7).
derivarCustosCriacao: ipi is the sent number or 0, rounded to 2 decimals like the column. When neither box nor unit table cost is sent, the table box cost is the informed real box cost divided by (1 + ipi/100); the real box cost computed from a table cost includes ipi. Explicit real values still prevail. With ipi 0 the arithmetic must reduce to today's. With no cost at all the 0.01 placeholders stay.
derivarCustosEdicao: when dto.ipi is not undefined, compute from the stored row with ipi replaced by the new value (null as 0, rounded to 2). Use that row in the existing table-cost branch. Add a branch, after the explicit real cost branches, for ipi alone: only when the stored box cost is above 0, derive custorealcaixa and custorealunitario and treat the cost as changed so margins follow; do not write valorcustocaixa or valorcustounitario. A sent ipi equal to the stored one still recalculates, as a resent quantidadecaixa does today.
Do not add ipi to the recalculation preview DTO (F13). Composite recalculation needs no new flow: confirm with tests that the values handed to planejarNoBanco carry the new ipi and costs.
Tests: util cases with round numbers; service cases for lock taken and, with clienteFalso and casoDoDocumento, the two composite levels recalculated; DTO cases for ipi; OBSV-01b input gains ipi (assertion unchanged). Existing cost assertions stay as they are.
Clone test (A7): creation with ipi stores the derived costs and margins, including the inverse case; then an item with price, a kit above it with a consistent cost and a composition row inserted by SQL through the test client, edit the item's ipi and read item cost and margin, kit cost and margin; repeat with ipi null. Clone cleanup must still report 0 leftovers.
Commit: feat(261231-iuu). Then run every final check below on the finished tree and record the printed totals.
  </action>
  <verify>
    <automated>(unset $(env | grep -o '^ATHOS_[A-Z0-9_]*') DATABASE_URL; npm --prefix apps/backend run test -- --ci --no-coverage)</automated>
    <fails_when>non-zero exit, any failed test, or fewer than 4922 passed [HEAD: 226 suites passed, 16 skipped; 4922 passed, 106 skipped, 5028 total]</fails_when>
    <automated>(cd apps/backend && npx --no-install tsc -p tsconfig.json --noEmit --incremental false && npx --no-install tsc -p tsconfig.build.json --noEmit --incremental false)</automated>
    <fails_when>non-zero exit [HEAD: both exit 0]</fails_when>
    <automated>ATHOS_IT_CLONE=1 ATHOS_PG_HOST=127.0.0.1 ATHOS_PG_PORT=5440 ATHOS_PG_DB=athos ATHOS_PG_USER=postgres ATHOS_PG_PASS="$(sed -n 's/.*user `postgres`\/`\([^`]*\)`.*/\1/p' memory/athos_postgres_9_0_5.md)" npm --prefix apps/backend run test -- athos-composto-custo.clone athos-composto-concorrencia.clone athos-produto-fiscal.clone --runInBand --no-coverage</automated>
    <fails_when>non-zero exit, fewer than 3 suites passed, or any test reported skipped or failed [HEAD: the two composite suites give 21 passed]</fails_when>
  </verify>
  <done>Editing or creating with ipi updates cost, margin and composites; the full suite, both type checks and the three clone suites pass with totals recorded.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| API client to backend | untrusted fiscal values and identifiers |
| backend to Athos database | writes land in the production ERP and can change issued invoices |
| deploy environment to backend | optional fiscal configuration, possibly wrong |
| developer machine to database and public repository | test writes and committed text |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-iuu-01 | Tampering | SQL built from request keys | high | mitigate | column names only from fixed lists, values as parameters, whitelist pipe |
| T-iuu-02 | Tampering | wrong fiscal combination on invoices | high | mitigate | whole coherent set, IBS/CBS cross-field checks, no IBS/CBS value in code, invalid configuration ignored |
| T-iuu-03 | Tampering | stored IBS/CBS pair changing between check and write | medium | mitigate | locked path with FOR UPDATE NOWAIT |
| T-iuu-04 | Tampering | stale composite cost after an ipi change | high | mitigate | ipi in the lock key list, recalculation in the same transaction |
| T-iuu-05 | Tampering | integration test reaching production | critical | mitigate | skip switch plus host, port and database lock before any client |
| T-iuu-06 | Information disclosure | store data or clone password in the public repository | medium | mitigate | invented round numbers only; password read on the command line |
| T-iuu-07 | Denial of service | creation failing because of configuration | medium | mitigate | configuration errors become avisos and log lines |
| T-iuu-SC | Tampering | npm/pip/cargo installs | high | accept | this plan installs no package |
</threat_model>

<verification>
- The three commands of task 3 pass on the final tree, and the config file check of task 2 still passes.
- git diff over pre-existing test files shows only the changes listed in the tasks.
- git status shows the user's uncommitted files untouched and no staged leftovers.
</verification>

<success_criteria>
The nine items of spec section 7 hold, with evidence for each, and nothing outside the listed files changed.
</success_criteria>

<output>
Create .planning/quick/261231-iuu-athos-api-de-produtos-com-todos-os-campo/261231-iuu-SUMMARY.md (leave it uncommitted for the orchestrator). No store data or IBS/CBS values in it. Include:
- Real final totals: full suite, both type checks, the three clone suites.
- Pending user confirmation (F4): when sent set values match no reference, the rest of the set is left empty.
- The 80% NCM rule is implemented literally (constants 5 and 0.8) and qualifies very few NCMs.
- Out of scope (F13): nfse fields; ipi is not in the recalculation preview.
- Interpretations: padroesAplicados lists defaults, not derived costs or margins; the lookup lists only CSTs that have an NF-e or NFC-e classification; ipi does not recalculate cost when the stored box cost is empty or 0; resending the same ipi recalculates the real cost by the formula, replacing a manually typed real cost; a creation with no cost keeps the 0.01 placeholders even with ipi.
- Not verified: PostgreSQL 9.0.5; that the production ATHOS_PG_USER can read cst_ibscbs and ibscbs_cclasstrib; the Athos screen and invoice behaviour with the new fields.
- IBS/CBS values are still to come from the accountant; both stacks need a redeploy; nothing was pushed.
</output>
