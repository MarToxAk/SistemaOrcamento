---
phase: 56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do
plan: 10
subsystem: ui
tags: [nextjs, react, propostas, colar-lista, lote, previa]

requires:
  - phase: 56-02
    provides: proxy de propostas liberando POST lista/analisar e POST :id/itens/lote
  - phase: 56-03
    provides: parser de colagem no backend (fonte unica do formato)
  - phase: 56-07
    provides: POST lista/analisar (previa) e POST :id/itens/lote (ate 200 itens avulsos, transacao unica)
  - phase: 56-09
    provides: tipos LinhaAnalisada e AnaliseLista em tipos.ts, bloco de adicionar item na pagina
provides:
  - Modal "Colar lista" com textarea, Analisar, previa editavel e confirmacao em lote
  - Helpers puros lerQuantidadeLote, montarItensLote, contarPrevia, resumoAnalise, podeConfirmarLote, validarTextoColado, linhasDaAnalise
  - Botao "Colar lista" e callbacks analisarLista e adicionarLote em propostas/[id]/page.tsx
affects: [56-11, 56-12, 56-13]

status: complete
actuals:
  tokens: 14000
  tasks: 2
  commits: 2
plan_head_before: 372daf93c957b7f21bf285535bd66c8830eddfa3
plan_head_after: f3f5e7e3e6e32fbb8f26f2582142628fc3df4b99

tech-stack:
  added: []
  patterns:
    - "Previa e a resposta do servidor: o navegador so valida campos (lerQuantidadeLote) e nunca interpreta o formato da colagem"
    - "Linha com erro do servidor so entra no lote depois de o operador mexer nela (flag corrigida) e ficar valida"
    - "Corpo do lote montado por funcao pura que so emite nome, quantidade e unidade"

key-files:
  created:
    - apps/frontend/src/app/propostas/_componentes/colar-lista-modal.tsx
  modified:
    - apps/frontend/src/app/propostas/_shared/formatadores.ts
    - apps/frontend/src/app/propostas/[id]/page.tsx
    - apps/frontend/scripts/checar-propostas-formatadores.mjs

key-decisions:
  - "montarItensLote aceita linhas do servidor (quantidade numero) e linhas editadas (quantidade texto) no mesmo formato LinhaPrevia, entao a mesma funcao serve Task 1 e Task 2"
  - "resumoAnalise recebe so as tres contagens; apos correcoes a tela usa contarPrevia(linhas) em vez de reanalisar"
  - "'Linhas lidas' no resumo significa linhas validas; partes zeradas sao omitidas"
  - "Unidade maxLength 10 e nome maxLength 200, iguais ao ItemLoteDto do backend"

requirements-completed: [P56-L1, P56-L2]

coverage:
  - id: L1
    description: "Previa vem do backend (POST /api/propostas/lista/analisar); linhas ilegiveis marcadas, corrigiveis ou removiveis; cabecalho ignorado exibido como tal"
    requirement: P56-L1
    verification:
      - kind: unit
        ref: "apps/frontend/scripts/checar-propostas-formatadores.mjs#montarItensLote, contarPrevia, resumoAnalise, linhasDaAnalise, validarTextoColado"
        status: pass
      - kind: typecheck
        ref: "npm exec -w @orcamento/frontend -- tsc --noEmit -p tsconfig.json"
        status: pass
    human_judgment: true
  - id: L2
    description: "Confirmar envia so nome, quantidade e unidade das linhas validas em uma chamada a POST /api/propostas/:id/itens/lote; erro do servidor aparece em texto e a previa e mantida"
    requirement: P56-L2
    verification:
      - kind: unit
        ref: "apps/frontend/scripts/checar-propostas-formatadores.mjs#montarItensLote nunca carrega preco, custo nem outros campos"
        status: pass
      - kind: typecheck
        ref: "npm exec -w @orcamento/frontend -- tsc --noEmit -p tsconfig.json"
        status: pass
    human_judgment: true
---

# Phase 56 Plan 10: Colar lista na proposta Summary

Modal "Colar lista" na tela da proposta: o texto e analisado pelo backend, a previa mostra nome, quantidade e unidade com as linhas ilegiveis marcadas para corrigir ou remover, e um clique cria todos os itens avulsos em uma chamada.

## What was done

- **Task 1 (tracer, commit 61840ce):** helpers puros em `formatadores.ts` (`lerQuantidadeLote`, `montarItensLote`, `contarPrevia`, `resumoAnalise`, `podeConfirmarLote`), `colar-lista-modal.tsx` no padrao de modal de `confirmar-lancamento.tsx` (Escape fecha so sem chamada pendente), botao "Colar lista" no card de adicionar item (so em RASCUNHO) e callbacks `analisarLista` (`POST /api/propostas/lista/analisar`, rota sem id) e `adicionarLote` (`POST /itens/lote` via `enviar`). Gate do tracer: `<verify>` e so automatizado; a checagem `.mjs` foi reexecutada e passou antes de expandir.
- **Task 2 (commit f3f5e7e):** previa editavel (nome, quantidade em texto, unidade, "Remover linha"); linha com erro mostra a mensagem do servidor e so passa a valer depois de corrigida e valida; contador do botao e resumo acompanham cada correcao (`contarPrevia`); `validarTextoColado` recusa vazio, mais de 20.000 caracteres ou mais de 200 linhas nao vazias antes de chamar o servidor; estado pendente trava Analisar, campos, Remover e Adicionar; reanalisar substitui a previa.

## Verification

- `node apps/frontend/scripts/checar-propostas-formatadores.mjs`: todas as linhas `OK`, nenhuma falha.
- `tsc --noEmit -p tsconfig.json` (frontend): sem erros.
- Nao houve teste manual no navegador (sem servidor de dev neste worktree); a interface fica para a verificacao humana.

## Deviations from Plan

None - plan executed as written. Notas: `contarPrevia`, `linhasDaAnalise` e `validarTextoColado` sao helpers adicionais (alem dos quatro listados) que sustentam a Task 2; `contarPrevia` ja entrou no commit da Task 1, e seus testes na Task 2.

## Known Stubs

None.

## Threat Flags

None. A previa e os campos sao renderizados como texto/valor React (T-56-32); limites de tamanho no navegador e estado pendente (T-56-33); nenhum pacote novo.

## Self-Check: PASSED

- FOUND: apps/frontend/src/app/propostas/_componentes/colar-lista-modal.tsx
- FOUND commits 61840ce, f3f5e7e (ancestors of HEAD)
