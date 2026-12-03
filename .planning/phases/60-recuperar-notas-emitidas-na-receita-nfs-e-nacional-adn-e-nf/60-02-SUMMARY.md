---
phase: 60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf
plan: 02
subsystem: notas-fiscais-ui
tags: [nfse, adn, nestjs, nextjs, contas-receber]
status: complete

requires:
  - phase: 60-01
    provides: NfseEmitida origem/canceladaEm/tomadorNome e POST /cobranca/notas/buscar-receita
provides:
  - GET /cobranca/notas com origem, cancelada e tomadorNome nas NFS-e (aditivo)
  - nomeCliente = tomador do XML quando idclienteAthos 0
  - notas-util.ts - ehNotaDaReceita, clienteIdentificado, mensagemBuscaReceita
  - POST /api/cobranca/notas/buscar-receita (proxy admin)
  - Selos Receita/Cancelada e botao "Buscar notas na Receita" em /contas-receber/notas
affects: [60-03, 60-05]

actuals:
  tokens: 9000
  tasks: 3
  commits: 3
plan_head_before: d225b9352f47c2472365f2d9ecba520bed307837
plan_head_after: 9c5a082c1a65ef4efb17b77f6e571f17939113a9

key-files:
  created:
    - apps/frontend/src/app/api/cobranca/notas/buscar-receita/route.ts
  modified:
    - apps/backend/src/modules/cobranca/cobranca-notas.service.ts
    - apps/backend/src/modules/cobranca/cobranca-notas.lista.test.ts
    - apps/frontend/src/app/contas-receber/_shared/notas-util.ts
    - apps/frontend/scripts/checar-notas.mjs
    - apps/frontend/src/app/contas-receber/_componentes/notas-fiscais.tsx
    - apps/frontend/src/app/contas-receber/notas/page.tsx

key-decisions:
  - "origem so vira 'adn' quando o valor gravado e exatamente 'adn'; qualquer outro valor vira 'sistema'"
  - "Mensagem de sucesso le resumo.adn.prestadorCriadas/prestadorAtualizadas (contrato real do 60-01)"

requirements-completed: [REC60-03]
completed: 2026-12-03
---

# Phase 60 Plan 02: Notas da Receita na lista e botao de busca Summary

A pagina /contas-receber/notas mostra as NFS-e importadas do ADN com selo "Receita", as canceladas com selo "Cancelada" e o tomador do XML no lugar de "Sem cliente"; o botao "Buscar notas na Receita" dispara a importacao do 60-01 por um proxy admin e recarrega a lista.

## Tasks

| Task | Commit | Resultado |
| ---- | ------ | --------- |
| 1 - Lista expoe origem/cancelada/tomadorNome | a12b6ed1 | TDD: L1 ajustado e L1b novo viram vermelho antes do service; select sem xmlNacional |
| 2 - Funcoes puras + proxy | 73d61f58 | TDD: casos novos em checar-notas.mjs vermelhos ("is not a function") e depois verdes; proxy com requireAdminSession |
| 3 - Selos, tomador e botao | 9c5a082c | notas-fiscais.tsx (prop recarregarChave) e notas/page.tsx (botao em AdminShell actions, alert role=status) |

## Verificacao

- `npm --prefix apps/backend run test -- cobranca-notas --no-coverage`: 6 suites passed, 111 tests passed (2 suites skipped pre-existentes).
- `npx tsc --noEmit` backend e frontend: exit 0.
- `node apps/frontend/scripts/checar-notas.mjs`, `checar-pa-tokens.mjs`, `checar-shell-rotas.mjs`: exit 0.
- `npm --workspace @orcamento/frontend run build`: verde; next-env.d.ts restaurado e nao commitado.
- Acceptance greps: tomadorNome no service = 4 (>=3); requireAdminSession no proxy = 2; "^import" em notas-util.ts = 0; "Buscar notas na Receita" em page.tsx = 1; ehNotaDaReceita em notas-fiscais.tsx = 2; dangerouslySetInnerHTML = 0.
- Revisao visual no navegador nao feita (fica para a verificacao da fase).

## Deviations from Plan

None - plan executed as written.

## Known Stubs

None.

## Threat Flags

None - T-60-06 (requireAdminSession antes do backendFetch, sem corpo repassado), T-60-07 (tomador renderizado como texto React) e T-60-08 (botao desabilitado enquanto busca; 409 repassado) mitigados conforme o plano.

## Self-Check: PASSED

Arquivos e commits a12b6ed1, 73d61f58, 9c5a082c existem e sao ancestrais de HEAD.
