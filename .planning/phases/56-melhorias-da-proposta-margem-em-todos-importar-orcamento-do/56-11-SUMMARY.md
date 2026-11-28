---
phase: 56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do
plan: 11
subsystem: ui
tags: [nextjs, react, propostas, athos, frontend]

requires:
  - phase: 56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do
    provides: "plan 01 gerar sem Athos (numeroExibicao), plan 08 lancar-no-athos e recuperar com liberada, plan 09/10/12 tipos e componentes do frontend (lancarNoAthos, lancamentoAthosEmAndamento)"
provides:
  - "Gerar proposta na tela sem nenhuma mencao a Athos, com lista do que falta (mesmo criterio do servidor)"
  - "Botao opcional Lancar no Athos com modal de ciencia separado e motivos quando indisponivel"
  - "Recuperar lancamento para reserva presa e para LANCANDO legado, entendendo liberada"
  - "Numero P-NNNN (ou numero do Athos em legado) e cliente digitado em toda a tela"
affects: [56-13, verificacao da fase 56]

actuals:
  tokens: 9250
  tasks: 2
  commits: 2

plan_head_before: ca153d26f6088f024d9fda272036d6649d8b9abf
plan_head_after: 9c928799dba5f8ba68f1c611642f0ec47cbd840d
commits: 2

tech-stack:
  added: []
  patterns:
    - "Regras de estado de tela puras em formatadores.ts, provadas por checar-propostas-formatadores.mjs"
    - "O navegador so renderiza o que o servidor decide (lancarNoAthos, resposta de gerar e recuperar)"

key-files:
  created:
    - apps/frontend/src/app/propostas/_componentes/confirmar-lancar-athos.tsx
  modified:
    - apps/frontend/src/app/propostas/_shared/formatadores.ts
    - apps/frontend/scripts/checar-propostas-formatadores.mjs
    - apps/frontend/src/app/propostas/_componentes/confirmar-lancamento.tsx
    - apps/frontend/src/app/propostas/_componentes/acoes-proposta.tsx
    - apps/frontend/src/app/propostas/[id]/page.tsx

key-decisions:
  - "acoesDisponiveis com opcoes segue o plano literalmente: lancar aparece em ENVIADA sempre que jaLancada nao e true (inclusive com reserva presa); quem desabilita e o servidor via lancarNoAthos.disponivel/motivos"
  - "Texto de plural em bloqueiosParaGerar: 'linha 3' para uma e 'linhas 2, 5' para varias"
  - "Alerta extra em ENVIADA com reserva presa (lancamentoAthosEmAndamento) orientando Recuperar lancamento"

patterns-established:
  - "Modal de ciencia one-way: caixa de ciencia + estado pendente unico, habilitado por funcao pura (podeGerar, podeLancar)"

requirements-completed: [P56-G1, P56-G2, P56-G3, P56-G4, P56-D5]

duration: 25min
completed: 2026-11-28
status: complete
---

# Phase 56 Plan 11: Gerar sem Athos e Lancar no Athos opcional Summary

**Tela da proposta gera o PDF oficial com numero proprio P-NNNN sem falar de Athos e oferece Lancar no Athos como botao opcional posterior, com ciencia, motivos do servidor e recuperacao da reserva presa.**

## Performance

- **Duration:** ~25 min
- **Tasks:** 2 (1 tracer, 1 auto)
- **Files modified:** 6 (1 criado)

## Accomplishments

- Task 1 (tracer): `numeroDaProposta`, `nomeClienteProposta` e `bloqueiosParaGerar` em `formatadores.ts`; modal de gerar reescrito sem a palavra Athos (alerta de atencao, lista "Ainda falta para gerar", caixa "Entendi e quero gerar a proposta", botao "Gerar proposta"); acoes e pagina usam o numero proprio, o cliente digitado e o banner novo.
- Task 2: `acoesDisponiveis(status, pdf, opcoes?)` e `podeLancar`; novo `confirmar-lancar-athos.tsx`; botao "Lançar no Athos" habilitado so por `proposta.lancarNoAthos.disponivel`, com `motivos` em lista quando indisponivel; `POST /lancar-no-athos` com `{ confirmar: true }`; sucesso mostra "Orçamento nº N lançado no Athos." (+ "Senha do balcão: X." so quando numerica); `recuperar` trata `liberada`, ENVIADA com `idorcamentoAthos` e RASCUNHO legado; card da pagina mostra "Athos: orçamento nº N" e senha do balcao quando existirem.
- Checagem executavel: 177 linhas OK em `checar-propostas-formatadores.mjs` (casos novos: numeroDaProposta, nomeClienteProposta, bloqueiosParaGerar, acoesDisponiveis com opcoes, podeLancar), casos antigos inalterados.

## Task Commits

1. **Task 1: Gerar proposta sem Athos ponta a ponta** - `8a8aa77` (feat)
2. **Task 2: Botao opcional Lancar no Athos com ciencia, motivos e recuperacao** - `9c92879` (feat)

## Verification

- `node apps/frontend/scripts/checar-propostas-formatadores.mjs`: exit 0, 177 linhas OK.
- `npm exec -w @orcamento/frontend -- tsc --noEmit -p tsconfig.json`: exit 0, sem `error TS`.
- `grep -i athos` em `confirmar-lancamento.tsx`: nenhuma ocorrencia.
- Nenhuma chamada a `lancar-no-athos` foi feita contra backend real (so codigo e checagens puras).

## Deviations from Plan

None - plan executed exactly as written. Adicoes pequenas dentro do escopo: alerta informativo em ENVIADA com reserva presa e tratamento de plural em "linha/linhas" (o plano so exemplificava o plural).

## Known Stubs

None.

## Threat Flags

None. Mitigacoes T-56-34 e T-56-35 aplicadas: os dois modais exigem caixa de ciencia (`podeGerar`, `podeLancar`), um unico estado pendente trava todos os botoes e os textos explicam que o numero e proprio, a proposta deixa de ser editavel e o orcamento do Athos so e cancelado pelo Balcao.

## Self-Check: PASSED

- FOUND: apps/frontend/src/app/propostas/_componentes/confirmar-lancar-athos.tsx
- FOUND commits 8a8aa77 and 9c92879 in history
