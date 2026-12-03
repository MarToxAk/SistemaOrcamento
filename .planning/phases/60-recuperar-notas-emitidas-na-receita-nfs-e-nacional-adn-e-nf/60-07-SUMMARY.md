---
phase: 60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf
plan: 07
subsystem: nfse-nacional
tags: [nfse, nota-entrada, tomador, adn, prisma, migration, cobranca]
status: complete

requires:
  - phase: 60-03
    provides: NfseEventoAdn, aplicarCancelamentosPendentes, validar-cadeia-descartavel.sh
  - phase: 60-04
    provides: padrao de migration aditiva e de rotas sob /cobranca
provides:
  - tabela NotaEntrada (NFS-e e NF-e, chaveAcesso unica, colunas de ciencia para os planos de SEFAZ), DDL puro
  - importador ADN grava NFS-e em que somos tomador em NotaEntrada (cursor proprio adn-nfse-tomador)
  - cancelamento do ADN tambem marca canceladaEm em NotaEntrada
  - CobrancaNotasEntradaService e rotas GET /cobranca/notas-entrada, :id/xml, :id/pdf
affects: [60-08, 60-09, 60-10]

actuals:
  tokens: 21000
  tasks: 3
  commits: 3
plan_head_before: 693cf78ef37dc601eda7eedc531556955cf6babe
plan_head_after: 88224ffca58d473fb4d331c7845a68259a66fd8d

key-files:
  created:
    - apps/backend/prisma/migrations/20261203150000_add_nota_entrada/migration.sql
    - apps/backend/src/modules/cobranca/cobranca-notas-entrada.service.ts
    - apps/backend/src/modules/cobranca/cobranca-notas-entrada.controller.ts
    - apps/backend/src/modules/cobranca/cobranca-notas-entrada.test.ts
    - apps/backend/src/modules/cobranca/dto/listar-notas-entrada.query.dto.ts
  modified:
    - apps/backend/prisma/schema.prisma
    - apps/backend/src/modules/integrations/nfse/nfse-adn-importacao.service.ts
    - apps/backend/src/modules/integrations/nfse/nfse-adn-importacao.service.test.ts
    - apps/backend/src/modules/cobranca/cobranca.module.ts

key-decisions:
  - "Cursor proprio FONTE_ADN_TOMADOR: linha ausente conta como 0, a leitura parte do menor dos dois cursores, os dois so avancam apos o lote gravado e nunca diminuem (o do prestador so e regravado quando sobe)"
  - "XML de tomador acima de 5 MiB e parseado em memoria so para decidir o papel; vira NotaEntrada sem texto (xml nulo, xmlCompleto false); para prestador ou sem papel segue como invalido"
  - "Rotas e buscas por id excluem origem sefaz-hom; lista nunca seleciona xml"

requirements-completed: [REC60-09]
---

# Phase 60 Plan 07: Notas de entrada (NFS-e tomada) Summary

NotaEntrada guarda as NFS-e de servicos contratados vindas do ADN (inclusive as que um import anterior pulou, via cursor proprio do tomador), com cancelamento e rotas autenticadas de listagem e download de XML/PDF; Athos e Contas a Receber ficam intactos.

## Tasks

| Task | Commit | Resultado |
| ---- | ------ | --------- |
| 1. Tabela NotaEntrada | a49d25fe | model + migration idempotente de DDL puro; validada no Postgres descartavel (conferencia 1, sem deriva) |
| 2. Importador tomador + cursor | 5549f512 | ramo de tomador, gravarEntradaNfse, cancelamento em NotaEntrada, FONTE_ADN_TOMADOR; 27 testes |
| 3. Servico e rotas | 88224ffc | listar/baixarXml/gerarPdf, controller sem @Public, registrado no CobrancaModule; 16 testes |

## Verification

- `npm --prefix apps/backend run test -- nfse-adn-importacao cobranca-notas-entrada cobranca-receita cobranca-sugestoes`: 4 suites, 54 testes verdes.
- `validar-cadeia-descartavel.sh` (4 tabelas, regex NotaEntrada): `OK: conferencia devolveu '4'`, `OK: sem deriva`; reaplicacao da migration idempotente.
- `npx tsc --noEmit -p tsconfig.json` em apps/backend: exit 0.
- Migration sem UPDATE/INSERT/DELETE/TRUNCATE/DROP (grep = 0); `athosService` ausente do servico de entrada (grep = 0).

## Deviations from Plan

None - plan executed as written. Notas de processo: na Task 3 o teste e a implementacao foram escritos juntos (sem etapa vermelha separada); as Tasks 1 e 2 tiveram o vermelho observado (conferencia 0 vs 1; falha de compilacao TS dos campos novos). Os testes antigos do importador foram adaptados (mocks de notaEntrada e filtro de upserts por fonte) porque agora ha dois cursores.

## Known Stubs

None.

## Threat Flags

None (as rotas novas ficam atras do InternalAuthGuard global, assertado em teste; T-60-21..24 mitigados: nome saneado, sem xml na lista com teto de 500, logs so com id/mensagem, cursor idempotente).

## Self-Check: PASSED

Arquivos criados e commits a49d25fe, 5549f512, 88224ffc presentes no branch worktree-agent-aaea5c2c9615eb8cf.
