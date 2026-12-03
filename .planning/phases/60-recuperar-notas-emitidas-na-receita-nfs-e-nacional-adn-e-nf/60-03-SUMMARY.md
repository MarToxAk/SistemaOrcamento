---
phase: 60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf
plan: 03
subsystem: nfse-nacional
tags: [nfse, adn, eventos, cancelamento, danfse, prisma, migration]
status: complete

requires:
  - phase: 60-01
    provides: NfseEmitida.canceladaEm, importador ADN, cursor DfeSincronizacao, validar-cadeia-descartavel.sh
provides:
  - tabela NfseEventoAdn (trilha dos eventos de cancelamento do ADN, sem FK)
  - extrairEventoNfse (chNFSe 50 digitos, dhEvento/dhProc, marcador e101101)
  - importador trata EVENTO: grava trilha, marca canceladaEm sem apagar nota, libera titulos
  - DANFSe em horario de Brasilia (lerNfse + -3 h + desenharDanfse)
affects: [60-04, 60-05, 60-07, 60-10]

actuals:
  tokens: 14000
  tasks: 3
  commits: 3
plan_head_before: d225b9352f47c2472365f2d9ecba520bed307837
plan_head_after: 26b332f1487b0e1f70a09c31cdcfa73c97ef5a42

key-files:
  created:
    - apps/backend/prisma/migrations/20261203130000_add_nfse_evento_adn/migration.sql
  modified:
    - apps/backend/prisma/schema.prisma
    - apps/backend/src/modules/integrations/nfse/nfse-xml-parser.util.ts
    - apps/backend/src/modules/integrations/nfse/nfse-xml-parser.util.test.ts
    - apps/backend/src/modules/integrations/nfse/nfse-adn-importacao.service.ts
    - apps/backend/src/modules/integrations/nfse/nfse-adn-importacao.service.test.ts
    - apps/backend/src/modules/integrations/nfse/danfse-nacional-pdf.service.ts
    - apps/backend/src/modules/integrations/nfse/danfse-nacional-pdf.service.test.ts
    - apps/backend/src/types/nfse-node.d.ts

key-decisions:
  - "Cancelamento reconhecido por tipoEvento (4 tipos do nfse-node); fallback e101101 so quando tipoEvento vem vazio"
  - "Eventos aplicados em transacao: canceladaEm so em notas ainda nao canceladas, deleteMany dos vinculos de todas as notas da chave, evento marcado aplicado; sem nota = continua pendente"
  - "aplicarCancelamentosPendentes roda ao fim de cada lote (antes do cursor) e uma vez ao fim da execucao"

requirements-completed: [REC60-04, REC60-05]
duration: ~25min
completed: 2026-12-03
---

# Phase 60 Plan 03: Eventos de cancelamento do ADN e DANFSe em horario de Brasilia Summary

Eventos de cancelamento do ADN marcam NfseEmitida.canceladaEm (sem delete) e desfazem os vinculos com titulos de forma idempotente, inclusive quando o evento chega antes da nota; o DANFSe passa a imprimir a hora de emissao em horario de Brasilia.

## Tasks

| Task | Commit | Resultado |
| ---- | ------ | --------- |
| 1 - NfseEventoAdn + extrairEventoNfse | e3834d2b | migration aditiva sem FK; parser le chave/data/marcador, nunca lanca |
| 2 - Importador aplica cancelamentos | 4663f012 | trilha por NSU (upsert), canceladaEm, titulos liberados, pendentes, resumo estendido |
| 3 - DANFSe -3 h | 26b332f1 | lerNfse + copia com datas recuadas + desenharDanfse; competencia e XML intactos |

## Verificacao

- `validar-cadeia-descartavel.sh "... NfseEventoAdn ..." 1 "NfseEventoAdn"` e a variante final com 2 tabelas (`DfeSincronizacao`,`NfseEventoAdn`): exit 0, sem deriva, reaplicacao idempotente; nenhum container sobrou.
- `npm --prefix apps/backend run test -- nfse-xml-parser`: 9 passed. `nfse-adn-importacao`: 17 passed (6 novos de evento). `danfse-nacional-pdf cobranca.service.danfse`: 14 passed.
- `npm run test -- nfse cobranca --no-coverage`: 49 suites passed, 624 tests passed.
- `npx tsc --noEmit -p tsconfig.json` e `-p tsconfig.build.json`: exit 0.
- Migration sem DROP/ALTER COLUMN (grep = 0). Nenhum `nfseEmitida.delete` no importador (o fake de teste nem o expoe).
- TDD: testes novos de parser, importador e DANFSe falharam (red) antes das mudancas.

## Deviations from Plan

**1. [Rule 3 - Blocking] Shim de tipos nfse-node.d.ts estendido**
- **Found during:** Task 3
- **Issue:** `apps/backend/src/types/nfse-node.d.ts` (shim usado pelo ts-jest, resolucao nao exports-aware) so declarava `gerarDanfse` em `nfse-node/danfse`; `lerNfse`/`desenharDanfse` davam TS2339.
- **Fix:** adicionadas as declaracoes `NfseLegivel`, `lerNfse`, `desenharDanfse` apenas no bloco `nfse-node/danfse`. Arquivo fora de `files_modified` do plano; o bloco `nfse-node/cliente` nao foi tocado (cuidado com merge se 60-02 editar o mesmo arquivo).
- **Files modified:** apps/backend/src/types/nfse-node.d.ts
- **Commit:** 26b332f1

Fora isso, plano executado como escrito. ESLint nao executavel no backend (sem eslint.config.*), como no 60-01.

## Known Stubs

None.

## Threat Flags

None alem dos ja modelados (T-60-09 casa so por chave de 50 digitos; T-60-10 trilha sem FK e sem delete; T-60-11 limite de 1000 pendentes por rodada; T-60-12 so a data exibida muda, copia sem mutacao).

## Self-Check: PASSED

- FOUND: migration.sql, 8 arquivos modificados listados acima
- FOUND commits: 3 (plan_head_before..plan_head_after), ultimo 26b332f1
