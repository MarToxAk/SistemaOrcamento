# Research: calculadora RTC Simples Nacional for the product registration app

> Corrected by 270101-epu-PLAN.md, section "Where this differs from the research file": use the nao-assistido endpoint, versao 3.0.0, with rates per annex.

Written by the orchestrator on 2027-01-01 from the public repositories, the local source and live
calls to the local test instance with invented data. PLANNING ONLY: no code until the user approves.

## Locked user decisions
- Company is Simples Nacional (CRT 1).
- The result goes ONLY to the product registration app, which uses AI only to register products.
- Athos never accesses the calculator. Do not change Athos itself.
- The app writes already checked fiscal fields through the existing products API (POST/PATCH athos/produtos).
- The calculator only validates and calculates. It never chooses the classification. No suggestion of cClassTrib anywhere.
- IBS/CBS env variables stay empty until the accountant supplies the values.
- No push, merge or deploy without asking. Never write to the production database.
- Every change applies to both stores (papelaria and Box); redeploy of both stacks.
- Public repository: no store data, costs, prices, tokens or private infrastructure details in docs or tests.

## Open decisions (must be in the plan as blocking or non-blocking)
- D1 (BLOCKING for the app side): which application is it. Several internal clients call the products API. Ask the user.
- D2: route. Recommended: endpoint in this backend with its own key, so only the app can call it
  (the current API token is shared by all clients). Alternative: app calls the calculator directly.
- D3: source of pIBSSN and pCBSSN (effective Simples rates, from PGDAS-D; they vary by period). Accountant.
- D4: cAtivSN per product. 01 is resale of goods / sale of goods industrialised by the taxpayer, Anexo I. Printing services may
  need another activity (and NFS-e). Accountant. The app must send it; no default.
- D5: whether ibsaliquota/cbsaliquota stored in Athos must be these effective rates. Not confirmed. Until the
  accountant answers, the check must not tell the app to store calculated rates.

## Calculator facts (source read and live calls)
- POST {base}/calculadora/observabilidade/simples-nacional. Body: id, versao "2.0.0", data YYYY-MM-DD, tpDoc "55"|"65", CRT "1", itens[].
  Item: numero (int), cAtivSN, cClassTrib, ncm OR nbs, baseCalculo, valorImpostoSeletivo, pIBSSN, pCBSSN, all strings with dot decimals.
- Unknown properties are silently ignored (a wrong name for data produced VSN-012, not a contract error).
- HTTP 200 even when an item is wrong: read objetos[].estadoItem and erros[]. Operation errors are HTTP 422 with errors[].
- estadoItem: CALCULADO, INCONSISTENCIA_ENTRADA, NAO_CALCULADO, NAO_IMPLEMENTADO, FALHA_TECNICA. Only CALCULADO is a pass.
- Success: tribCalc.vRBSNitem, tpRBSN, vBC, pIBSSN, vIBSSN, pCBSSN, vCBSSN, totalItem, memoriaCalculo.{ibs,cbs}.
- Live results (date 2027-01-02, tpDoc 65):
  - 000001 + valid NCM + rates: CALCULADO.
  - cClassTrib 999999: VSN-021.
  - 200003 + NCM 48201000: VSN-047 (NCM not linked), also returned when cAtivSN and rates are missing.
  - rates missing: VSN-004 and VSN-006.
  - **000001 + NCM 00000000: CALCULADO. 000001 without NCM: CALCULADO.** Nomenclature validation is PERMISSIVE for
    classes without an NCM list. A pass does NOT prove that the NCM exists or is right.
  - date in 2026: HTTP 422 VSN-015. Activities exist only from 2027.
- It does not receive CST (the first 3 digits of cClassTrib) and does not check CSOSN, CFOP, ICMS, PIS, COFINS, IPI or CEST.
- GET /versao (versaoApp, versaoDb, dataVersaoDb) and GET /versao/status (compares with the official online version).
- OpenAPI at {base}/api-docs.
- Also GET {base}/calculadora/simples-nacional/atividades?data=.

## Dependency and update
- The Simples repository has no data of its own: the flyway/ folder of calculadora-rtc-regime-regular generates the read-only SQLite file. Pin both repositories to a commit together.
- MIT licence, Java 25, no official Docker image or compose file. Simples 1.0.3 and regime 1.8.0 were published on 2026-12-30.
- A local test container already exists (1.0.2, DB V0074); the official online DB was at V0078 on 2027-01-01, and the published Simples changelog mentions V0077. Update before real use.
- The test container listens only on host loopback. The papelaria backend shares the network namespace of another container and Box uses its own network, so neither reaches it today: a deploy decision is needed.

## Integration points in this repository
- apps/backend/src/modules/integrations/athos/athos-produto.controller.ts (products API, guards, Swagger), athos-produto-fiscal.db.ts
  (problemaIbsCbs already checks that CST and cClassTrib exist, match and are valid for NF-e/NFC-e), DTO create-produto.dto.ts.
- The products API already validates and writes cstibscbs, cclasstribibscbs, ibsaliquota, cbsaliquota: no change there.
- Env variables go in .env.example, deploy/stack.env.example, deploy/docker-compose.vps.yml, deploy/docker-compose.box.vps.yml.

## Risks to cover
- Calculator down, slow or outdated: answer clearly "not checked", never as a pass; the products API must keep working.
- Do not log or return the key; timeout; no automatic retry loops.
- State which fields were and were not checked in the response (camposNaoConferidos), plus calculator version.
- NCM existence needs its own check, since the calculator is permissive. Find out if Athos has an NCM table (read on the clone) or report ncmConferido false.
- Base value is supplied by the app; no price read from Athos needed.
