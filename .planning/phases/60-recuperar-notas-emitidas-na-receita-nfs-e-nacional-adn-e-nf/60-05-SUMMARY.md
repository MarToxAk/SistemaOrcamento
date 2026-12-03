---
phase: 60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf
plan: 05
subsystem: nfse-nacional
tags: [nfse, adn, orquestrador, cron, advisory-lock, deploy-flag]
status: complete

requires:
  - phase: 60-01
    provides: NfseAdnImportacaoService.importar(), CobrancaReceitaController, DfeSincronizacao
  - phase: 60-04
    provides: NfseVinculoService.processarPendentes(), NfseSugestaoVinculo
provides:
  - DfeReceitaService (executar, status) com execucao unica em memoria e por trava advisory 600101
  - DfeReceitaJob (cron 04:10 America/Sao_Paulo, kill-switch NFSE_ADN_SYNC_ATIVA === "true")
  - POST /cobranca/notas/buscar-receita orquestrado e GET /cobranca/notas/buscar-receita/status
  - NFSE_ADN_SYNC_ATIVA nos dois composes (padrao true) e no stack.env.example
affects: [60-06, 60-09, 60-10]

actuals:
  tokens: 14000
  tasks: 3
  commits: 3
plan_head_before: 693cf78ef37dc601eda7eedc531556955cf6babe
plan_head_after: a2374362e7217f0cf5aebf2235ee715c808fb3bd

key-files:
  created:
    - apps/backend/src/modules/integrations/nfse/dfe-receita.service.ts
    - apps/backend/src/modules/integrations/nfse/dfe-receita.job.ts
    - apps/backend/src/modules/integrations/nfse/dfe-receita.test.ts
    - apps/backend/src/modules/integrations/nfse/nfse-receita-deploy.env.test.ts
  modified:
    - apps/backend/src/modules/integrations/nfse/nfse.module.ts
    - apps/backend/src/modules/cobranca/cobranca-receita.controller.ts
    - apps/backend/src/modules/cobranca/cobranca-receita.controller.test.ts
    - deploy/docker-compose.vps.yml
    - deploy/docker-compose.box.vps.yml
    - deploy/stack.env.example

key-decisions:
  - "Execucao unica = campo booleano no processo + comTravaAdvisory (chave 600101); trava nao obtida e flag ocupada ambos viram { executou: false, motivo: em_andamento }"
  - "Cada etapa tem try/catch proprio: ADN fora do ar ainda roda o vinculo; so adn nulo gera 502 no botao"
  - "Excecao inesperada do orquestrador (ex.: falha da transacao) tambem vira 502 generico no controller e e capturada no job"
  - "status() devolve datas em ISO, ultimoNsu como texto, erro truncado em 300 e nfe null ate o plano 60-09"

requirements-completed: [REC60-08]
duration: ~25min
completed: 2026-12-03
---

# Phase 60 Plan 05: Orquestrador e job diario da busca na Receita Summary

Botao e job diario passam pelo mesmo `DfeReceitaService`: importacao do ADN e depois vinculo/sugestoes, nunca em duas execucoes simultaneas (processo e replicas), com falhas isoladas por etapa e estado consultavel por GET status.

## Tasks

| Task | Commit | Resultado |
| ---- | ------ | --------- |
| 1 - DfeReceitaService | 31c867e3 | executar (single-flight + trava 600101), isolamento de falhas, grava fonte `vinculo`, status sem BigInt cru |
| 2 - Job + controller + modulo | c0c95ac3 | `@Cron("10 4 * * *")` America/Sao_Paulo nome `dfe-receita`, kill-switch estrito; controller usa DfeReceitaService (409, 502, GET status); providers/exports no NfseModule |
| 3 - Flag de deploy | a2374362 | `NFSE_ADN_SYNC_ATIVA` (padrao true) nos dois composes e `=true` no stack.env.example, com teste de contrato |

## Contrato para os proximos planos

- `ResultadoBuscaReceita = { adn: ResumoImportacaoAdn | null, vinculo: ResumoVinculo | null, nfe: null, erros: ("adn"|"vinculo")[] }`; `ExecucaoReceita = { executou: true, resultado } | { executou: false, motivo: "em_andamento" }`.
- `StatusBuscaReceita = { emAndamento, jobAtivo, adn: { ultimaExecucaoEm, ultimoErro, resumo, ultimoNsu (texto) } | null, vinculo: { ultimaExecucaoEm, ultimoErro, resumo } | null, nfe: null, sugestoesPendentes }`.
- POST continua `200 { ok, resumo: { adn, vinculo, nfe } }`, `409` em andamento, `502` generico quando o ADN falha.
- Plano 60-09 deve trocar o tipo `nfe: null` e preencher `nfe` em `rodar()` e `status()`.

## Verificacao

- `npm --prefix apps/backend run test -- dfe-receita cobranca-receita nfse-receita-deploy nfse-deploy.env --no-coverage`: 4 suites, 53 testes verdes.
- `npx tsc --noEmit -p tsconfig.json` em apps/backend: sai 0.
- RED confirmado antes de cada implementacao (modulo ausente / metodo `status` ausente / 4 testes de deploy falhando).
- `git diff --stat -- deploy`: 7 linhas inseridas em 3 arquivos, nenhum segredo; `grep -c BEGIN deploy/stack.env.example` = 0.
- Criterios de aceite: `comTravaAdvisory` e `600101` presentes no servico; `NfseAdnImportacaoService` = 0 no controller; `buscar-receita/status` = 1; `DfeReceitaJob` presente no modulo; flag presente nos tres arquivos de deploy.

## Deviations from Plan

None - plan executed as written. Um detalhe de implementacao: `mensagem()` do servico tambem remove qualquer trecho a partir de `-----BEGIN` antes de logar/gravar (defesa em profundidade para T-60-18).

## Known Stubs

None. `nfe: null` e intencional e sera preenchido pelo plano 60-09.

## Threat Flags

None - nenhuma superficie nova alem das rotas ja previstas no threat model (ambas sob o guard global, sem IS_PUBLIC_KEY, assertado em teste).

## Self-Check: PASSED

Arquivos criados e commits 31c867e3, c0c95ac3, a2374362 confirmados no historico.
