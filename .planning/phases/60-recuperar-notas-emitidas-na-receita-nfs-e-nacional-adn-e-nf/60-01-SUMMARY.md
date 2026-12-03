---
phase: 60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf
plan: 01
subsystem: nfse-nacional
tags: [nfse, adn, prisma, postgres, nestjs, dfe, migration]
status: complete

requires:
  - phase: 54
    provides: NFS-e Nacional (certificado A1, nfse-node/cliente, NfseEmitida.xmlNacional)
provides:
  - NfseEmitida origem 'adn' criada a partir de NFS-e prestador do ADN (inclui notas emitidas fora do sistema)
  - Cursor proprio DfeSincronizacao (fonte 'adn-nfse', NSU 0), separado do NfseDfeSync id=1
  - parseNfseXml com emitente e tomador (documento + nome)
  - POST /cobranca/notas/buscar-receita (contrato { ok, resumo: { adn, vinculo, nfe } })
  - scripts/validar-cadeia-descartavel.sh (cadeia de migrations em Postgres descartavel)
affects: [60-02, 60-03, 60-04, 60-05, 60-07, 60-10]

actuals:
  tokens: 11000
  tasks: 3
  commits: 3
plan_head_before: 7735e01a8e07bbf727b0670e098e6d55d901f836
plan_head_after: 87a748ade62902bcd6aa721e134628b76633ee7c

tech-stack:
  added: []
  patterns:
    - "cursor por fonte em DfeSincronizacao, gravado so depois do lote inteiro persistido"
    - "dedupe por chaveAcesso, com match por numeroNfse so se sem chave e data a no maximo 2 dias"
    - "single-flight em memoria no controller (409)"

key-files:
  created:
    - apps/backend/prisma/migrations/20261203120000_add_notas_receita_adn/migration.sql
    - apps/backend/scripts/validar-cadeia-descartavel.sh
    - apps/backend/src/modules/integrations/nfse/nfse-adn-importacao.service.ts
    - apps/backend/src/modules/integrations/nfse/nfse-adn-importacao.service.test.ts
    - apps/backend/src/modules/integrations/nfse/nfse-xml-parser.util.test.ts
    - apps/backend/src/modules/cobranca/cobranca-receita.controller.ts
    - apps/backend/src/modules/cobranca/cobranca-receita.controller.test.ts
  modified:
    - apps/backend/prisma/schema.prisma
    - apps/backend/src/modules/integrations/nfse/nfse-xml-parser.util.ts
    - apps/backend/src/modules/integrations/nfse/nfse.module.ts
    - apps/backend/src/modules/cobranca/cobranca.module.ts

key-decisions:
  - "idclienteAthos continua NOT NULL; 0 = tomador sem cliente identificado (convencao ja usada pela lista)"
  - "Servico legado NfseNacionalDistribuicaoService e a rota nfse/sincronizar-dfe ficam intactos"
  - "Persistencia de erro/resumo usa upsert do mesmo cursor, sem tocar ultimoNsu; testes distinguem pelo campo ultimoNsu no update"

requirements-completed: [REC60-01, REC60-02]
duration: ~35min
completed: 2026-12-03
---

# Phase 60 Plan 01: Tracer ADN -> NfseEmitida origem adn Summary

NFS-e em que somos prestador (inclusive emitidas no portal Emissor Nacional) vira linha NfseEmitida origem 'adn', lida do ADN desde o NSU 0 por um cursor proprio que so avanca depois do lote gravado, disparada por POST /cobranca/notas/buscar-receita.

## Tasks

| Task | Commit | Resultado |
| ---- | ------ | --------- |
| 1 - Tracer (migration, parser, importador minimo) | 6e84f7d6 | migration aditiva/idempotente, DfeSincronizacao, parser com emitente/tomador, script descartavel |
| 2 - Importador completo | 451615fa | laco ate E2220/100 lotes, dedupe, cursor so apos gravar, erro truncado sem PEM, teto 5 MiB |
| 3 - Rota buscar-receita | 87a748ad | 409 concorrente, 502 generico, sem @Public, providers registrados |

## Verificacao

- `validar-cadeia-descartavel.sh "select count(*) ... NfseEmitida ... 4" 4 "NfseEmitida|DfeSincronizacao"`: exit 0 (cadeia completa via prisma migrate deploy, ultima migration reaplicada sem erro, 4 colunas, sem deriva nos objetos da fase). Container `validar-cadeia-descartavel-<pid>` removido; nenhum sobrou.
- `npm --prefix apps/backend run test -- nfse-xml-parser nfse-adn-importacao cobranca-receita --no-coverage`: verde (5 + 11 + 4 testes).
- `npm --prefix apps/backend run test -- nfse cobranca --no-coverage`: 49 suites passed, 612 tests passed (regressao do parser estendido).
- `npx tsc --noEmit -p tsconfig.json` em apps/backend: exit 0.
- `grep -c -E "DROP|ALTER COLUMN"` na migration: 0. `git diff` do servico legado: vazio.

## Deviations from Plan

None - plan executed as written. Notas:
- TDD da tarefa 2: o codigo do laco foi escrito antes da extensao dos testes (testes novos passaram de primeira; nao houve fase red separada para a tarefa 2).
- ESLint nao e executavel no backend (sem eslint.config.*); sem lint rodado.

## Known Stubs

None. `vinculo` e `nfe` na resposta da rota sao `null` por contrato (preenchidos pelo plano 60-05).

## Threat Flags

None alem dos ja modelados (T-60-01..05 mitigados: logs so com contagens/err.message truncado sem PEM, teto 5 MiB/100 lotes/SEM_PROGRESSO, cursor so apos gravar, rota sem @Public + 409, migration aditiva validada so em Postgres descartavel).

## Self-Check: PASSED

- FOUND: migration.sql, validar-cadeia-descartavel.sh, nfse-adn-importacao.service.ts (+test), nfse-xml-parser.util.test.ts, cobranca-receita.controller.ts (+test)
- FOUND commits: 6e84f7d6, 451615fa, 87a748ad
