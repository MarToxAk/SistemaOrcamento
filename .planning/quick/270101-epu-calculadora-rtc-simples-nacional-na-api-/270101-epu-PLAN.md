---
phase: quick-270101-epu
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/backend/src/modules/integrations/calculadora-rtc/dto/conferir-ibscbs.dto.ts
  - apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.util.ts
  - apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.util.test.ts
  - apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.service.ts
  - apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.service.test.ts
  - apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.controller.ts
  - apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.controller.http.test.ts
  - apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.module.ts
  - apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.local.it.test.ts
  - apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.env.test.ts
  - apps/backend/src/modules/security/calculadora-app-auth.guard.ts
  - apps/backend/src/modules/security/calculadora-app-auth.guard.test.ts
  - apps/backend/src/modules/security/security.constants.ts
  - apps/backend/src/modules/security/security.module.ts
  - apps/backend/src/modules/app.module.ts
  - .env.example
  - deploy/stack.env.example
  - deploy/docker-compose.vps.yml
  - deploy/docker-compose.box.vps.yml
  - deploy/CALCULADORA_RTC_RUNBOOK.md
autonomous: false
requirements: [L1, L2, L3, L4, L5, L6, L7, L8]
user_setup:
  - service: calculadora-rtc
    why: "Self-hosted Receita Federal Simples Nacional calculator (IBS/CBS)"
    env_vars:
      - name: CALCULADORA_RTC_URL
        source: "Internal base URL of the calculator, including /api (runbook). Empty = feature off"
      - name: CALCULADORA_RTC_APP_KEY
        source: "New random key per store (openssl rand -hex 32), given only to the registration app"

estimate:
  tokens: 90000
  raw_tokens: 90000
  tasks: 3
  confidence: low

must_haves:
  truths:
    - "The registration app can check one product's IBS/CBS classification through POST /api/athos/produtos/conferencia-ibscbs and gets 200 only when the calculator calculated the item without errors"
    - "A client that holds only the shared products API key gets 401 and the calculator is not called"
    - "Refused input, calculator down, slow, not configured or answering anything unexpected never produces a 2xx answer, and lists no field as checked"
    - "Every answer from the calculator path lists the checked and unchecked fiscal fields, says the NCM is not proven and carries the calculator and database version when readable"
    - "The endpoint never picks or suggests a classification, never defaults activity or rates, and cannot write to Athos"
    - "With no URL configured, the rest of the products API behaves as before in both stores"
  artifacts:
    - path: "apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.util.ts"
      provides: "Pure request builder and fail-closed response mapper"
    - path: "apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.service.ts"
      provides: "HTTP calls to the calculator with timeout, off when unconfigured"
    - path: "apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.controller.ts"
      provides: "Endpoint and its Swagger contract"
    - path: "apps/backend/src/modules/security/calculadora-app-auth.guard.ts"
      provides: "Dedicated key for the registration app"
    - path: "deploy/CALCULADORA_RTC_RUNBOOK.md"
      provides: "Pinned packaging, network, update and smoke test"
  key_links:
    - from: "apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.controller.ts"
      to: "apps/backend/src/modules/security/calculadora-app-auth.guard.ts"
      via: "class-level UseGuards, on top of the global InternalAuthGuard"
      pattern: "CalculadoraAppAuthGuard"
    - from: "apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.service.ts"
      to: "apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.util.ts"
      via: "builds the request and interprets every answer"
      pattern: "interpretarResposta"
    - from: "apps/backend/src/modules/app.module.ts"
      to: "apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.module.ts"
      via: "module registration"
      pattern: "CalculadoraRtcModule"
---

<objective>
Add one endpoint to this backend's products API, POST /api/athos/produtos/conferencia-ibscbs, where the
product registration app checks a product's IBS/CBS classification with the Receita Federal Simples
Nacional calculator before it writes fiscal fields through the existing POST/PATCH athos/produtos.

Purpose: only checked classifications get written, and "not checked" is impossible to mistake for a pass.
Output: new module calculadora-rtc, a dedicated app key, env entries in both stacks, a packaging runbook.
No change to the existing products controller or service, to Athos, or to the client app itself.
</objective>

## Before execution

Execution approved by the user on 2027-01-01 with local commits only: code, tests and documentation. Installing or updating the calculator is NOT approved. No push, merge or deploy without asking.

| ID | Question | Status | Blocks | Buildable without it |
|----|----------|--------|--------|----------------------|
| D1 | Which application registers products | RESOLVED: it uses this system's existing products API | nothing | n/a |
| D2 | Route | RESOLVED: endpoint in this backend's products API, called by that app | nothing | n/a |
| D2b | Dedicated key or the existing API key | RESOLVED 2027-01-01: dedicated key. The check stays OPTIONAL (no enforcement in POST/PATCH) | nothing | n/a |
| D3 | Who supplies the effective pIBSSN/pCBSSN per annex (PGDAS-D, changes by period) and how the app receives them | OPEN (accountant) | real use | All tasks, with invented values. The app sends the rate line in each request; the backend stores none |
| D4 | cAtivSN per product; printing services may need another activity and NFS-e | OPEN (accountant) | real use; any service coverage | All tasks, goods only (NF-e/NFC-e, annex I or II). The app sends cAtivSN, no default |
| D5 | Must ibsaliquota/cbsaliquota in Athos be these effective rates | OPEN (accountant) | the app writing those two fields | All tasks. The response never tells the app to store rates |
| D6 | How each backend reaches the calculator, and updating it to a current database | OPEN (deploy) | deploy | All tasks. Today neither backend reaches the test instance (loopback only) |

## Locked constraints

- L1: the result goes only to holders of the dedicated key: the registration app and, authorized by the user on 2027-01-01, the MCP.
- L2: Athos never calls the calculator; the new endpoint never writes to Athos; Athos itself is not changed.
- L3: the calculator only validates and calculates. No choice or suggestion of classification. Missing classification, activity or rates is an error, never a default.
- L4: "not checked" never looks like a pass.
- L5: the IBS/CBS default variables of product creation stay empty and untouched.
- L6: both stores.
- L7: public repository: invented values only, no store data, prices, tokens or private hostnames.
- L8: no push, merge or deploy without asking; no write to production.

## Known limits (tell the user)

- Only cclasstribibscbs is confirmed (with cAtivSN, date and document type). CST, CSOSN, CFOP, ICMS, PIS, COFINS, IPI, CEST and rates are not checked by the calculator.
- NCM is not proven: class 000001 passes with a non-existent NCM. The endpoint always reports ncmConferido false. A real NCM check needs a reference table, not confirmed to exist; not in this plan.
- POST/PATCH athos/produtos stay unchanged and do not require a prior check. Calling the check first is the app's duty.

## Where this differs from the research file (verified on the local test instance, 1.0.2)

1. The endpoint named in the research, .../observabilidade/simples-nacional with versao 2.0.0, is marked deprecated in the instance's OpenAPI. This plan uses the successor .../simples-nacional/nao-assistido, versao 3.0.0.
2. Rates are not per item: they go in one operation-level line per annex (aliquotasEfetivas.anexoI, anexoII).
3. A missing or unknown activity gives estadoItem NAO_CALCULADO with motivoEstado, no erros array, and a partial tribCalc.
4. GET /versao/status compares the app version with the regular-regime release, so only its dbAtualizada flag is usable.
5. Simples 1.0.3 is a test-only change. The database moved to V0078, and IBS start dates changed between V0076 and V0078: update before real use.

<execution_context>
@~/.claude/gsd-core/workflows/execute-plan.md
@~/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@.planning/quick/270101-epu-calculadora-rtc-simples-nacional-na-api-/270101-epu-RESEARCH.md
@apps/backend/src/modules/security/admin-auth.guard.ts
@apps/backend/src/modules/app.module.ts
@apps/backend/src/modules/integrations/athos/dto/create-produto.dto.ts

## Calculator contract (base = CALCULADORA_RTC_URL)

- GET base/versao returns `versaoApp`, `versaoDb`, `dataVersaoDb` (among others).
- POST base/calculadora/observabilidade/simples-nacional/nao-assistido. Body: `id`, `versao` "3.0.0", `data`, `tpDoc`, `CRT` "1", `aliquotasEfetivas` { `anexoI`?: { `pIBSSN`, `pCBSSN` }, `anexoII`?: same }, `itens` [ { `numero`, `cAtivSN`, `cClassTrib`, `ncm`?, `baseCalculo`, `valorImpostoSeletivo` } ]. Amounts and rates are strings with dot decimals. Unknown properties are silently ignored, so names must be exact.
- HTTP 200: `oper`, `resolucaoAliquotas` { `avisos`, `itens` [ { `motivo`, `avisos` } ] }, `objetos` [ { `nObj`, `estadoItem`, `tribCalc`?, `erros`? [ { `code`, `title`, `detail`, `pointer` } ], `motivoEstado`? { `codigo`, `descricao` } } ], `total`.
- `estadoItem`: CALCULADO, NAO_CALCULADO, NAO_IMPLEMENTADO, INCONSISTENCIA_ENTRADA, FALHA_TECNICA.
- `tribCalc` on CALCULADO: `vBC`, `tpRBSN`, `pIBSSN`, `vIBSSN`, `pCBSSN`, `vCBSSN`, `totalItem`, `memoriaCalculo`.
- HTTP 422: `title`, `errors` [ { `code`, `title`, `detail`, `pointer` } ]. Missing rate line gives 422 VSN-039; a missing annex pair gives 200 with item errors VSN-004/VSN-006.
</context>

<tasks>

<task type="tracer" tdd="true">
  <name>Task 1: End-to-end check of one product through the new endpoint (pass path, fail closed elsewhere)</name>
  <precondition>The user approved this plan (D1 and D2 already resolved).</precondition>
  <files>apps/backend/src/modules/integrations/calculadora-rtc/{dto/conferir-ibscbs.dto.ts, calculadora-rtc.util.ts, calculadora-rtc.service.ts, calculadora-rtc.controller.ts, calculadora-rtc.module.ts, calculadora-rtc.controller.http.test.ts}, apps/backend/src/modules/security/{calculadora-app-auth.guard.ts, security.constants.ts, security.module.ts}, apps/backend/src/modules/app.module.ts</files>
  <read_first>apps/backend/src/modules/quotes/quotes.controller.status.http.test.ts (HTTP test with real global guard and ValidationPipe), apps/backend/src/modules/security/admin-auth.guard.ts, apps/backend/src/modules/pesquisa/pesquisa-variacao.service.ts (outbound call, timeout, logging)</read_first>
  <behavior>
    - Both keys, valid body, mocked calculator answering CALCULADO: 200, resultado "conferido", checked fields cclasstribibscbs and cAtivSN, ncmConferido false, versions present
    - Outgoing body: versao "3.0.0", CRT "1", one item numero 1, valorImpostoSeletivo "0.00", only the annexes sent, ncm omitted when absent
    - Missing or wrong dedicated key, or only the shared key: 401, calculator not called; missing shared key: 401
    - Missing cclasstribibscbs, cAtivSN or rate line, numeric rate, unknown property: 400, not called
    - CALCULADORA_RTC_URL empty: 503 "nao_conferido", not called
    - Any other calculator outcome: 503 "nao_conferido"
  </behavior>
  <action>Write the HTTP test first (axios mocked for get and post; the test client uses global fetch), then wire one path through every layer.
DTO (per L3, no defaults): data YYYY-MM-DD; tpDoc "55" or "65"; cAtivSN 1-2 digits; cclasstribibscbs 6 digits (same name as the products API); ncm optional 8 digits; baseCalculo decimal string, up to 2 places; aliquotasEfetivas required nested object with anexoI and anexoII, at least one present, each with pIBSSN and pCBSSN decimal strings (up to 10 places). Use class-validator with nested validation and an explicit defined check on the rate line; anexoIII and above are not accepted (goods only, D4).
Util (pure): builds the request (CRT and versao fixed, UUID id) and maps the answer; in this task anything but exactly one object nObj 1, CALCULADO, without erros, with vIBSSN and vCBSSN, plus a readable /versao, is "nao_conferido".
Service: trims the trailing slash of CALCULADORA_RTC_URL; empty means no call; calls /versao and the calculation with axios, 8000 ms timeout plus abort signal, no redirects, no proxy, no retry, status never thrown; any exception is "nao_conferido". Log only a fixed reason and a status code, never URL, body, headers or error object.
Guard: same shape as AdminAuthGuard with header x-calculadora-api-key and env CALCULADORA_RTC_APP_KEY (constant-time compare); empty env rejects all; also reject when that value equals INTERNAL_API_KEY or ADMIN_API_KEY. Register it in SecurityModule.
Controller: prefix athos/produtos/conferencia-ibscbs (no collision with the existing products routes), POST answering 200, class-level guard, no Public decorator, so both keys are required (D2, D2b). Non-200 results are thrown as HttpException with the same body shape. Module has no Athos or database dependency (L2); register it in AppModule.
Response body: resultado, estadoItem, camposConferidos, camposNaoConferidos, ncmConferido, erros, avisos, calculo, calculadora { versaoApp, versaoBaseDados, dataBaseDados }. Messages in Brazilian Portuguese without accents, as the Athos messages.
camposNaoConferidos is a constant list of the product DTO's fiscal fields minus camposConferidos: ncm, ncmex, ncmtipo, cest, origem, origemnfe, tipoitem, icms, icmsnfe, tributacao, tributacaonfe, tributacaonfesimples, tributacaonfelucro, codigocsosn, codigocsosnnfe, idcfopsaida, idcfopsaidaiterestadual, cfopsat, cfoptroca, piscst, piscstnfe, pisaliquota, pisaliquotanfe, cofinscst, cofinscstnfe, cofinsaliquota, cofinsaliquotanfe, ipi, ipicst, ipisaida, codigoenquadramentoipi, codigobeneficiofiscal, codigobeneficiofiscalnfe, cstibscbs, cclasstribibscbs, ibsaliquota, cbsaliquota, utilizareducaoibscbs, porcreducaoibs, porcreducaocbs.</action>
  <verify>
    <automated>npm --prefix apps/backend test -- calculadora-rtc.controller && npm --prefix apps/backend run build</automated>
    <automated>test -d apps/backend/src/modules/integrations/calculadora-rtc && ! grep -rnE --exclude='*.test.ts' 'from "(\.\./)+(integrations/)?(athos|database)/' apps/backend/src/modules/integrations/calculadora-rtc  [HEAD=1 EXPECT==0]</automated>
  </verify>
  <done>An authenticated request travels endpoint, service, mapper and mocked calculator and returns "conferido"; every other case is non-2xx; backend builds.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Every refusal and not-checked state, field report, and client contract</name>
  <precondition>Task 1 committed.</precondition>
  <files>apps/backend/src/modules/integrations/calculadora-rtc/{calculadora-rtc.util.ts, calculadora-rtc.util.test.ts, calculadora-rtc.service.ts, calculadora-rtc.service.test.ts, calculadora-rtc.controller.ts, calculadora-rtc.local.it.test.ts}, apps/backend/src/modules/security/calculadora-app-auth.guard.test.ts</files>
  <read_first>apps/backend/src/modules/integrations/athos/athos-produto-fiscal.clone.it.test.ts (opt-in skip pattern), apps/backend/src/modules/security/admin-auth.guard.test.ts</read_first>
  <behavior>
    - CALCULADO without errors: 200 conferido
    - INCONSISTENCIA_ENTRADA, NAO_CALCULADO, CALCULADO with errors, HTTP 200 with top-level errors, calculator 422: 422 "reprovado" with codigo, mensagem, campo
    - NAO_IMPLEMENTADO: 422 "nao_conferido"
    - FALHA_TECNICA, unknown state, empty or several objects, unreadable body, missing values, any other status, timeout, unreachable, /versao failing: 503 "nao_conferido"
    - Every non-pass: camposConferidos empty, all fiscal fields unchecked, calculo null
  </behavior>
  <action>Status says whether the calculator answered (200 passed, 422 answered without approving, 503 no usable answer); resultado says what. Errors come from item erros, from motivoEstado (codigo, descricao) when NAO_CALCULADO, or from the 422 errors array; never read a partial tribCalc as success.
The util test reads the class-validator metadata of CreateProdutoDto and asserts every name in the fiscal field list of Task 1 exists there (test files may import it).
On "conferido" add fixed warnings: the calculator does not prove the NCM nor that the classification suits the product; the rates are effective Simples rates and must not be stored in ibsaliquota/cbsaliquota without the accountant's confirmation (D5). Pass through the calculator's own avisos as strings. The response carries no field proposing a classification or values to write (L3).
Swagger (the only contract delivered to the client, D2b): ApiSecurity InternalApiKey plus ApiHeader for the dedicated key, operation description (call before writing; write the checked cclasstribibscbs only after 200; goods only; 60 requests per minute, 429 means not checked), documented 200, 400, 401, 422, 503, DTO property descriptions without any example fiscal code or rate.
Tests use invented values only (L7). The local test calls the real service and runs only when CALCULADORA_RTC_IT_URL is set and points to a loopback host; skipped by default: one known-good class passes, class 999999 is refused.</action>
  <verify>
    <automated>npm --prefix apps/backend test -- calculadora  [HEAD=1 EXPECT==0]</automated>
    <automated>npm --prefix apps/backend run build</automated>
  </verify>
  <done>All states above are covered by passing tests with a mocked HTTP layer; the local test shows as skipped without its variable; Swagger decorators describe the contract.</done>
</task>

<task type="auto">
  <name>Task 3: Configuration for both stores and packaging/update runbook</name>
  <files>.env.example, deploy/stack.env.example, deploy/docker-compose.vps.yml, deploy/docker-compose.box.vps.yml, apps/backend/src/modules/integrations/calculadora-rtc/calculadora-rtc.env.test.ts, deploy/CALCULADORA_RTC_RUNBOOK.md</files>
  <read_first>apps/backend/src/modules/pesquisa/pesquisa-variacao.env.test.ts, deploy/UPDATE_RUNBOOK.md</read_first>
  <action>Declare CALCULADORA_RTC_URL and CALCULADORA_RTC_APP_KEY once each, empty, in both env examples and in the backend service of both compose files (empty default), per L6; do not add them to REQUIRED_ENV_VARS and do not touch the IBS/CBS default variables (L5). Some of these files start with a BOM: edit in place, keep encoding. The env test mirrors the pesquisa one and asserts one empty declaration of each per file.
Runbook (Portuguese, documentation only, nothing is run by this task):
(a) pins, upgraded only together: calculadora-rtc-simples-nacional ad83b06e2672c45636124e3115974dcf5b39d3be (1.0.3) and calculadora-rtc-regime-regular ff5ac61d7cc3a6f74165a77c855739b4d454ae28 (1.8.0, database V0078), MIT, Java 25, no official image;
(b) build: copy flyway/ from the regime repository into the Simples one, run flyway:migrate with flyway/flyway-pro.conf, then package, using a Maven image with Java 25 because the repository lacks the wrapper jar. Simples tests were adjusted to V0077: review any failure on V0078 before skipping tests;
(c) run: Java 25 JRE, offline profile, memory limit, restart policy, default port 8082, never published on a public interface since it has no authentication;
(d) network (D6): attach it to each stack's Docker network under an alias; the papelaria backend shares another container's network namespace, so verify name resolution with a request from inside each backend; reattach after containers are recreated;
(e) smoke test with invented values (pass, refused class), GET /versao, /versao/status reading only dbAtualizada; rollback by emptying CALCULADORA_RTC_URL;
(f) short client contract, since Swagger is not served in production: the two headers, 200/422/503 meaning, never write a classification as checked without 200.
Use placeholders for hosts, networks, directories and keys (L7). Deploy itself waits for the user (L8).</action>
  <verify>
    <automated>npm --prefix apps/backend test -- calculadora-rtc.env</automated>
    <automated>grep -q ad83b06e2672c45636124e3115974dcf5b39d3be deploy/CALCULADORA_RTC_RUNBOOK.md && grep -q ff5ac61d7cc3a6f74165a77c855739b4d454ae28 deploy/CALCULADORA_RTC_RUNBOOK.md  [HEAD=2 EXPECT==0]</automated>
  </verify>
  <done>Both stacks declare the two variables empty (feature off), and the runbook pins both repositories and covers build, run, network, update, rollback and contract.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| client to backend | public API; input and keys are untrusted |
| backend to calculator | unauthenticated internal service; answers are untrusted |
| build host to public repositories | third-party source compiled and run |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-epu-01 | S/E | new endpoint, shared key held by many clients | high | mitigate | global guard plus dedicated key, constant-time compare, empty or duplicated key rejects |
| T-epu-02 | T | calculator answer read as a pass | high | mitigate | fail-closed mapper: 200 only for one clean CALCULADO item |
| T-epu-03 | T | request fields | medium | mitigate | strict DTO patterns, whitelist, fixed path, URL only from env |
| T-epu-04 | I | logs and errors | medium | mitigate | fixed reasons and status codes only; no URL, key, body or error object |
| T-epu-05 | D | slow or down calculator | medium | mitigate | 8 s timeout, no retry, existing throttler; products API does not depend on it |
| T-epu-06 | I/E | calculator port exposed | high | mitigate | runbook: internal network only, no public port |
| T-epu-07 | T | third-party build and stale database | medium | mitigate | both repositories pinned to full commits; version returned in every check |
| T-epu-08 | R | app writes without checking | medium | accept | products API unchanged by design; contract documents the order |
| T-epu-SC | Tampering | npm/pip/cargo installs | high | mitigate | none in this plan (axios already a dependency); a new package needs a blocking human checkpoint |
</threat_model>

<verification>
- `npm --prefix apps/backend run build` and `npm --prefix apps/backend test` pass, with the local calculator test skipped.
- The diff touches no file under apps/backend/src/modules/integrations/athos/.
- The diff contains no real key, hostname, store value or rate.
- No push, merge or deploy.
</verification>

<success_criteria>
- One endpoint in the products API, callable only with both keys, answering 200 solely for a clean calculation.
- Feature off by default in both stores; the products API behaves as before.
- Open items D2b, D3, D4, D5, D6 are reported to the user with the known limits.
</success_criteria>

<output>
Create `.planning/quick/270101-epu-calculadora-rtc-simples-nacional-na-api-/270101-epu-SUMMARY.md` when done.
</output>
