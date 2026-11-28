---
phase: 56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do
plan: 14
subsystem: testing
tags: [jest, propostas, gerar, numero-proposta, legacy-recovery, nestjs]

requires:
  - phase: 56-01
    provides: gerar local com numero proprio P-NNNN, propostas-numero.util.ts, fake de Prisma com nextval
provides:
  - Suite completa do modulo propostas e tsc completo do backend verdes com o novo gerar
  - Teste HTTP do gerar sem Athos e sem flag (201, P-0001, sem idorcamentoAthos nem pdfSnapshot)
  - Tabela de casos de formatarNumeroProposta, parseNumeroProposta e numeroExibicaoProposta
  - Recuperacao de proposta LANCANDO legada da Fase 55 com estado semeado
  - obterPdf e duplicar de proposta numerada
affects: [56-04, 56-05, 56-06, 56-08]

actuals:
  tokens: 10500
  tasks: 2
  commits: 2

tech-stack:
  added: []
  patterns:
    - "Estado legado (LANCANDO) semeado direto no Prisma em memoria em vez de produzido por gerar"
    - "Sequence simulada do fake reiniciada por caso (prisma._sequencia.valor = 0) em suites HTTP que compartilham o fake"

key-files:
  created:
    - apps/backend/src/modules/propostas/propostas-numero.util.test.ts
  modified:
    - apps/backend/src/modules/propostas/dto/propostas.dto.ts
    - apps/backend/src/modules/propostas/propostas.http.test.ts
    - apps/backend/src/modules/propostas/propostas.lancamento.test.ts
    - apps/backend/src/modules/propostas/propostas.ciclo.test.ts
    - apps/backend/src/modules/propostas/propostas.gerar.test.ts

key-decisions:
  - "Os describes de lancamento que testavam o Athos dentro do gerar foram removidos (nao reescritos): concorrencia, validacoes, snapshot e falha de PDF ja estao em propostas.gerar.test.ts; entrada, erro definitivo, ambiguo e orfao ficam para o botao Lancar no Athos do plano 08"
  - "Cobertura de recuperarLancamento legado mantida integralmente com estado semeado (menos de 120 s, achado, nao achado, RASCUNHO/ENVIADA, inexistente)"

patterns-established:
  - "Mensagem de confirmar do GerarPropostaDto nao cita o Athos (gerar emite PDF oficial com numero proprio)"

requirements-completed: [P56-G1, P56-G2]

coverage:
  - id: D1
    description: "POST /propostas/:id/gerar responde 201 com numeroProposta 1 e numeroExibicao P-0001, sem Athos, sem flag, sem idorcamentoAthos e sem pdfSnapshot"
    requirement: P56-G1
    verification:
      - kind: integration
        ref: "apps/backend/src/modules/propostas/propostas.http.test.ts#POST :id/gerar"
        status: pass
    human_judgment: false
  - id: D2
    description: "Recuperacao de proposta LANCANDO legada continua protegida com estado semeado (T-56-41)"
    requirement: P56-G2
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.lancamento.test.ts#PropostasService.recuperarLancamento"
        status: pass
    human_judgment: false
  - id: D3
    description: "obterPdf de proposta numerada (Proposta-P-0012.pdf, regeneracao so do snapshot, 409 sem numero nem idorcamento) e duplicar de proposta numerada"
    requirement: P56-G1
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.ciclo.test.ts#obterPdf de proposta numerada (Fase 56)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Util de numero com tabela de casos (formatar, parse, numeroExibicao)"
    requirement: P56-G1
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas-numero.util.test.ts"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-11-28
status: complete
plan_head_before: 6a3d81a4fced420676c547f2729a8be6ff8b53f9
plan_head_after: 24bed14
commits: 2
---

# Phase 56 Plan 14: Migracao dos testes legados para o gerar local Summary

**Os 29 testes legados que dependiam do gerar com Athos foram migrados: a suite do modulo propostas (359 testes) e o tsc completo do backend estao verdes, com o gerar provado por HTTP (P-0001, sem Athos nem flag) e a recuperacao LANCANDO legada preservada com estado semeado.**

## Accomplishments

- `GerarPropostaDto.confirmar`: mensagem nova ("gerar emite o PDF oficial com numero proprio e nao pode ser desfeito"), JSDoc atualizado; nenhum campo mudou.
- `propostas.http.test.ts` (somente o describe "gerar e recuperar"): caso novo "confirmar ausente ou falso responde 400 e a mensagem nao cita o Athos"; "flag desligada 503" virou "gerar nao exige a flag nem chama o Athos" (201, os 3 mocks do Athos sem chamadas); "gerar valido" afirma `numeroProposta` 1, `numeroExibicao` "P-0001", ausencia de `idorcamentoAthos` e de pdfSnapshot. Testes de acesso/401 intocados (plano 05).
- `propostas-numero.util.test.ts` novo: tabela de formatar (1, 12, 999, 9999, 12345, INT4 max), parse (validos e nulos: "12", "P-", "P-0", "P-99999999999", "P-2147483648" etc.) e numeroExibicao (numero proprio vence o do Athos; so Athos devolve "777"; nenhum devolve null).
- `propostas.lancamento.test.ts` reescrito: 5 casos de `recuperarLancamento` legado com estado semeado direto no fake (menos de 120 s sem consultar o Athos; depois de 120 s finaliza ENVIADA com 777/4321, chama `gerarOficial` com o snapshot gravado e nao chama `criarOrcamentoProposta`; sem orcamento volta a RASCUNHO; RASCUNHO/ENVIADA 409; inexistente 404) e o caso "detalhe nunca expoe pdfSnapshot" usando o novo gerar. Cabecalho explica a mudanca.
- `propostas.ciclo.test.ts`: `semear` ganhou `numeroProposta`; novo describe "obterPdf de proposta numerada (Fase 56)" (arquivo armazenado com nome `Proposta-P-0012.pdf`, regeneracao so do snapshot, 409 sem numero nem idorcamento, numero proprio vence o do Athos) e caso de `duplicar` de proposta numerada (copia RASCUNHO sem `numeroProposta` nem `lancandoAthosEm`). Casos legados (777) identicos.

## Task Commits

1. **Task 1 (tracer): gerar por HTTP com numero proprio e mensagem do DTO** - `8b68b1a` (test)
2. **Task 2: migrar lancamento legado e ciclo, cobrir o util de numero** - `24bed14` (test)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Import dinamico quebrava o tsc completo em propostas.gerar.test.ts**
- **Found during:** Task 2 (verify `tsc -p tsconfig.json --noEmit`)
- **Issue:** `await import("./propostas.errors")` no caso (g) de `propostas.gerar.test.ts` (plano 01) gerava `TS2307: Cannot find module` no tsc completo, embora o Jest passasse. O criterio do plano exige tsc completo com codigo 0.
- **Fix:** trocado por import estatico de `PropostaError` no topo do arquivo; nenhuma assercao mudou.
- **Files modified:** `apps/backend/src/modules/propostas/propostas.gerar.test.ts` (nao listado em files_modified do plano)
- **Commit:** `24bed14`

**2. [Detalhe de teste] Sequence simulada reiniciada por caso**
- O describe HTTP de gerar compartilha um unico fake entre os casos; sem reinicio, o segundo gerar recebia P-0002. `beforeEach` passou a zerar `prisma._sequencia.valor`, para cada caso recomecar em P-0001.

### Ambiente

- O worktree nao tem `node_modules`; criei dois symlinks locais (raiz e `apps/backend`) para o `node_modules` compartilhado. O cliente Prisma compartilhado ja esta com o schema do 56-01, entao nao rodei `prisma generate`. Os symlinks ficam untracked e nao foram commitados.

## Known Issues / Handoff

- 3 suites seguem puladas por desenho (IT de numeracao, IT de clone e smoke de PDF, dependem de Postgres/Chromium descartaveis).
- Cenarios de erro do Athos antes dentro do gerar (entrada enviada, erro definitivo, ambiguo, orfao depois do COMMIT) nao tem mais cobertura ate o plano 08 refaze-los para o botao "Lancar no Athos". Nenhum cenario de recuperacao legada foi perdido.

## Known Stubs

None.

## Threat Flags

None. Nenhum codigo de producao alterado alem da mensagem do DTO; nenhum acesso a banco real nem ao Athos.

## Verification Run

- `npx jest src/modules/propostas` (apps/backend): 12 suites passed, 3 skipped, 359 tests passed, 10 skipped, 0 failed.
- `tsc -p tsconfig.json --noEmit` e `tsc -p tsconfig.build.json --noEmit`: exit 0.
- STATE.md e ROADMAP.md nao foram modificados.

## Self-Check: PASSED

- Arquivo criado presente: `propostas-numero.util.test.ts`.
- Commits `8b68b1a` e `24bed14` presentes no historico do branch.
