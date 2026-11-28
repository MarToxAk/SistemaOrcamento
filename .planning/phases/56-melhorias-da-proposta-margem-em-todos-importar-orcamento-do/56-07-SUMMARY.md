---
phase: 56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do
plan: 07
subsystem: api
tags: [nestjs, propostas, colar-lista, lote, transacao, jest]

requires:
  - phase: 56-03
    provides: analisarListaProposta, LinhaAnalisada e AnaliseLista (parser puro)
  - phase: 56-06
    provides: item avulso, calcularLinhasPropostaTolerante no total do rascunho, NOME_OBRIGATORIO
provides:
  - POST /propostas/:id/itens/lote (ate 200 itens avulsos, transacao unica, sem custo e sem preco)
  - POST /propostas/lista/analisar (previa do parser, nunca grava)
  - DTOs ItemLoteDto, AddItensLoteDto e AnalisarListaDto
  - PropostasService.adicionarItensEmLote e PropostasService.analisarLista
affects: [56-08, 56-10 frontend previa e confirmacao de colar lista]

actuals:
  tokens: 14000
  tasks: 2
  commits: 2

plan_head_before: 46e8b356c8a2da0b546c1b029870851e3350b982
plan_head_after: 41f685fe828e3c008daf42d53c09db41503aa45b

tech-stack:
  added: []
  patterns:
    - "Lote atomico: monta e valida tudo em memoria, depois um unico $transaction([...creates, proposta.update])"
    - "Rota estatica lista/analisar declarada antes das parametricas; corpo validado por DTO com teto de tamanho"

key-files:
  created:
    - apps/backend/src/modules/propostas/propostas.lote.test.ts
  modified:
    - apps/backend/src/modules/propostas/dto/propostas.dto.ts
    - apps/backend/src/modules/propostas/propostas.service.ts
    - apps/backend/src/modules/propostas/propostas.controller.ts
    - apps/backend/src/modules/propostas/propostas.http.test.ts

key-decisions:
  - "Limite de 200 itens (existentes + lote) checado ANTES de qualquer outra validacao e de qualquer escrita; a mensagem cita quantos a proposta tem e quantos a colagem traz"
  - "Erros por item (nome em branco, quantidade fora da faixa, unidade longa) citam a posicao no lote; qualquer um deles aborta o lote inteiro"
  - "O DTO do item do lote nao tem campo de preco, custo nem idproduto: whitelist responde 400"
  - "analisarLista e sincrona e nao injeta nada alem do parser: nao ha caminho para banco ou Athos"

patterns-established:
  - "Round trip analise -> lote: as linhas validas da previa viram o corpo do lote sem divergencia (testado)"

requirements-completed: [P56-L1, P56-L2]

coverage:
  - id: L1
    description: "Analise do texto colado devolve linhas, validas, invalidas e ignoradas sem persistir; texto > 20000 caracteres 400; > 200 linhas 422 LIMITE_ITENS"
    requirement: P56-L1
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.lote.test.ts#PropostasService - analisarLista (Fase 56)"
        status: pass
      - kind: integration
        ref: "apps/backend/src/modules/propostas/propostas.http.test.ts#POST lista/analisar"
        status: pass
    human_judgment: false
  - id: L2
    description: "Lote cria itens avulsos em ordem, em transacao unica, sem preco e sem custo; estouro de 200 itens ou item invalido nao grava nada; Athos nunca chamado"
    requirement: P56-L2
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.lote.test.ts#PropostasService - adicionarItensEmLote (Fase 56)"
        status: pass
      - kind: integration
        ref: "apps/backend/src/modules/propostas/propostas.http.test.ts#POST :id/itens/lote"
        status: pass
    human_judgment: false

duration: 30min
completed: 2026-11-28
status: complete
---

# Phase 56 Plan 07: Colar Lista no Backend Summary

**Endpoint de lote que cria ate 200 itens avulsos em uma unica transacao (limite de 200 itens por proposta, nada gravado em caso de erro) e endpoint de analise que devolve a previa do parser sem gravar nada.**

## Accomplishments

- `POST /propostas/:id/itens/lote`: `adicionarItensEmLote` carrega a proposta editavel, checa `existentes + lote <= 200` (422 `LIMITE_ITENS` citando os dois numeros), monta todos os dados em memoria (nome aparado e obrigatorio, unidade em maiuscula com padrao UN, quantidade em milesimos validada pelo calculo tolerante, sequencia continuando do maior existente, preco e custo zerados) e so entao grava com um unico `$transaction([...creates, proposta.update(totalValor)])`. Nunca chama o Athos.
- `POST /propostas/lista/analisar` (200): `analisarLista` chama `analisarListaProposta` e devolve `AnaliseLista`; mais de 200 linhas responde 422 `LIMITE_ITENS`. Metodo sincrono, sem acesso a banco ou Athos. Rota estatica declarada antes das parametricas; `Throttle` sensivel nas duas rotas.
- DTOs: `ItemLoteDto` (nome 1..200, quantidade 0,001..10000 com 3 casas, unidade opcional ate 10), `AddItensLoteDto` (1..200 itens, `ValidateNested`), `AnalisarListaDto` (texto ate 20000 caracteres, vazio aceito). Nenhum campo de preco ou custo.
- Testes: `propostas.lote.test.ts` (novo, 15 testes: lote de 3, continuacao de sequencia com itens do Athos, 199+2 estoura sem gravar, nome em branco no meio, quantidade fora da faixa, lote vazio, 200 itens, fora de RASCUNHO 409, 404, Athos intocado, previa do pedido real, texto vazio, 201 linhas, nada persistido, round trip) e dois blocos novos em `propostas.http.test.ts` (201/400/422/401, whitelist de campos de preco, UUID invalido, rota estatica nao capturada por `:id`, 20001 caracteres sem chamar o servico, GET 404).

## Task Commits

1. **Task 1 (tracer): lote de itens avulsos ponta a ponta** - `abbf160` (feat)
2. **Task 2: analise da lista colada com limites** - `41f685f` (feat)

Tracer gate: `<verify>` automatizado (jest dos dois arquivos e `tsc`) re-executado apos a Task 1 e verde antes de expandir (modo `end-of-phase`, sem checkpoint).

## Verification Run

- `npx jest src/modules/propostas` (apps/backend): 14 suites passaram, 3 puladas por ambiente, 475 testes passaram, 11 pulados.
- `npx tsc -p tsconfig.json --noEmit` (apps/backend): sem erros (exit 0).
- O log "PayloadTooLargeError" no stderr do Jest vem de teste preexistente do preview de template (corpo de 200 KB) e e esperado.

## Deviations from Plan

None - plan executed exactly as written. Observacoes:

- A unidade acima de 10 caracteres tambem e recusada no servico (422 `VALOR_INVALIDO`, citando a posicao) para chamadas fora do HTTP; no HTTP o DTO ja barra com 400.
- O DTO de Task 2 (`AnalisarListaDto`) foi adicionado so no commit da Task 2, mantendo os commits por tarefa independentes.

## Known Stubs

None.

## Threat Flags

None. Sem superficie alem da prevista no plano: T-56-23 (DoS) mitigado e testado (20001 caracteres 400, 201 itens 400, 201 linhas 422, `Throttle` sensivel, body-parser de 100 KB); T-56-24 (gravacao parcial) mitigado e testado (validacao em memoria e transacao unica; item invalido e estouro de limite nao gravam); T-56-25 aceito (nome e dado, escape no render).

## Notes for next plans

- O frontend (56-10) deve enviar ao lote apenas as linhas validas da previa, com `nome`, `quantidade` (numero) e `unidade`; o custo vem depois, linha a linha, pelo PATCH do item.
- Ambiente: o worktree nao tem `node_modules`; foram usados links simbolicos (nao versionados) para os do repositorio principal.

## Self-Check: PASSED

- FOUND: apps/backend/src/modules/propostas/propostas.lote.test.ts
- FOUND commits: abbf160, 41f685f (ancestrais de HEAD)
- Acceptance criteria re-checked by passing tests: lote de 3 itens 201 com total 0.00; 199+2 responde 422 LIMITE_ITENS com contagem inalterada; item invalido nao grava; analisar 200 com `ignoradas` 1 para o cabecalho; 20001 caracteres 400; 201 linhas 422; analisar nunca chama `$transaction`, `$queryRaw` nem Athos.
