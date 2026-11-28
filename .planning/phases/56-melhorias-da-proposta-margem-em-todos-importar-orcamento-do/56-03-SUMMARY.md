---
phase: 56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do
plan: 03
subsystem: api
tags: [typescript, parser, propostas, colar-lista, jest, pure-function]

requires:
  - phase: 55-proposta-comercial
    provides: modulo propostas e convencao de utilitarios puros (propostas-calc.util.ts)
provides:
  - analisarListaProposta(texto): parser puro de "Colar lista" (nunca lanca, uma entrada por linha nao vazia)
  - tipos LinhaAnalisada e AnaliseLista (contrato consumido pelos planos 07 e 10)
affects: [56-07 servico de colar lista, 56-10 frontend previa de colar lista]

actuals:
  tokens: 6735
  tasks: 2
  commits: 3

plan_head_before: bad9e60a619ea001c31060ad7e3155de00fffe6c
plan_head_after: 3a8e9b6de756b9b7bde7c592aa6432afe3860498

tech-stack:
  added: []
  patterns:
    - "Funcao pura sem Nest/Prisma/I/O, JSDoc em portugues, mensagens de erro sem acento (como propostas-calc.util)"
    - "Parser sem regex com repeticao aninhada: split por separador e comparacoes simples (tempo linear)"

key-files:
  created:
    - apps/backend/src/modules/propostas/propostas-lista.util.ts
    - apps/backend/src/modules/propostas/propostas-lista.util.test.ts
  modified: []

key-decisions:
  - "Quantidade canonica em string decimal com ponto (ate 3 casas, sem zeros a direita), lida sem float: inteiro e fracao em milesimos"
  - "Qualquer ponto seguido de exatamente 3 digitos e ambiguo (milhar ou decimal) e vira erro; nada e adivinhado"
  - "Unidade logo depois do numero inicial so e consumida se sobrar nome e a proxima palavra nao for preposicao (de/da/do/das/dos/com/para): '2,5 resma de papel' mantem 'resma de papel' como nome"
  - "Erros preservam o nome identificado (quando valido) para a tela poder pre-preencher a correcao; erros de duas quantidades nao devolvem nome"
  - "TAB tem prioridade sobre ponto e virgula; ITEM so e descartado em linhas de TAB com exatamente 4 colunas (inteiro na primeira)"

patterns-established:
  - "Contagem validas/invalidas/ignoradas calculada no proprio parser, linha de cabecalho marcada ignorada: true sem erro"

requirements-completed: [P56-L1]

coverage:
  - id: D1
    description: "Parser puro analisarListaProposta le 'nome; quantidade[; unidade]', numero no inicio/fim (com unidade conhecida) e nunca lanca"
    requirement: P56-L1
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas-lista.util.test.ts#ponto e virgula / numero no inicio ou no fim / entrada vazia ou invalida"
        status: pass
    human_judgment: false
  - id: D2
    description: "Planilha com TAB (3 e 4 colunas, coluna ITEM ignorada), cabecalho ignorado sem erro, colunas demais e unidade longa marcadas"
    requirement: P56-L1
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas-lista.util.test.ts#planilha com TAB / cabecalho / colagem completa de planilha de brinquedos"
        status: pass
    human_judgment: false
  - id: D3
    description: "Ambiguidade nao e adivinhada (1.000, '10 Caneta 2') e entrada hostil (20000 caracteres, 5000 separadores) processa em menos de 200 ms"
    requirement: P56-L1
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas-lista.util.test.ts#limites e entrada hostil / dois numeros ambiguos / ponto de milhar ambiguo"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-11-28
status: complete
---

# Phase 56 Plan 03: Parser de Colar Lista Summary

**Parser puro `analisarListaProposta` que le planilha (TAB, coluna ITEM, cabecalho), `nome; quantidade; unidade` e numero no inicio/fim, marca o ambiguo (1.000, dois numeros) para corrigir e nunca lanca.**

## Performance

- **Duration:** ~25 min
- **Completed:** 2026-11-28T19:23:23Z
- **Tasks:** 2
- **Files modified:** 2 (ambos novos)

## Accomplishments

- `analisarListaProposta(texto): AnaliseLista` devolve uma `LinhaAnalisada` por linha nao vazia (numeracao original preservada, CRLF/CR/LF) mais contadores `validas`/`invalidas`/`ignoradas`.
- Formatos: `nome; quantidade`, `nome; quantidade; unidade`, TAB com 2, 3 e 4 colunas (inteiro na primeira de 4 colunas e o numero do item e e descartado), e texto livre com numero no inicio ou no fim, com unidade conhecida opcional ("Tatame 1m x 1m 20cm, 48 un" gives nome "Tatame 1m x 1m 20cm", quantidade "48", unidade "UN").
- Linha de cabecalho (>= 2 palavras de ITEM/MATERIAL/DESCRICAO/UNIDADE/UND/QUANTIDADE/QTD/QTDE, sem coluna numerica, sem acento e sem diferenciar maiuscula) vira `ignorada: true`, sem erro.
- Ambiguidade nao e adivinhada: ponto de milhar (1.000, 12.500), dois numeros ("10 Caneta 2"), quantidade fora de 0,001 a 10000, nome > 200 caracteres, unidade > 10 caracteres, colunas demais e mais de uma coluna numerica viram erro legivel por linha.
- Resistente a entrada hostil: sem regex aninhada; 20000 caracteres sem quebra e 5000 repeticoes de `;` ou TAB processam em bem menos de 200 ms (testado).
- 49 testes no arquivo, incluindo o pedido real da Secretaria de Educacao (ITEM | MATERIAL | UNIDADE | QUANTIDADE) e uma colagem completa de 12 itens.

## Task Commits

1. **Task 1: Parser ponta a ponta com ponto e virgula e numero no inicio ou no fim** (tracer) - `d414a66` (feat)
2. **Task 2: Planilha com TAB, coluna ITEM, cabecalho e limites** (TDD)
   - RED: `3a91513` (test) - 15 testes novos falhando
   - GREEN: `3a8e9b6` (feat) - 49/49 passando

**Plan metadata:** commit docs deste SUMMARY (a seguir).

Tracer gate: `<verify>` automatizado re-executado apos o commit da Task 1 (24/24 passando) antes de expandir; modo padrao `end-of-phase`, sem checkpoint.

## Files Created/Modified

- `apps/backend/src/modules/propostas/propostas-lista.util.ts` - parser puro, tipos `LinhaAnalisada` e `AnaliseLista`, leitura de quantidade sem float.
- `apps/backend/src/modules/propostas/propostas-lista.util.test.ts` - tabela de casos (vazio/invalido, `;`, numero no inicio/fim, TAB, cabecalho, colagem completa, limites e entrada hostil).

## Decisions Made

- Quantidade lida em inteiro + fracao padded para 3 casas (milesimos) e devolvida como string canonica; sem `parseFloat`.
- Unidade apos numero inicial so e consumida quando ainda sobra nome e a proxima palavra nao e preposicao; assim "2,5 resma de papel" nao vira nome "de papel". Refinamento de "opcionalmente seguido de uma unidade conhecida" do plano.
- Linhas com erro mantem `nome` (se valido) para a tela pre-preencher a correcao; so o caso de "dois numeros" nao devolve nome.
- Uma linha de 3 colunas como `9<TAB>Peteca<TAB>UN` le o 9 como quantidade (unica coluna numerica). E inerente a regra "a unica coluna numerica e a quantidade" do plano; a previa deixa o vendedor corrigir.

## Deviations from Plan

None - plan executed exactly as written (o refinamento da preposicao esta em "Decisions Made" e nao contradiz o plano).

## Issues Encountered

- A verificacao `npm exec -w @orcamento/backend -- tsc -p tsconfig.json --noEmit` do plano sai com codigo 2 por 3 erros TS2550 PRE-EXISTENTES em arquivos de teste nao tocados por este plano (`Property 'at' does not exist`, target es2021): `athos-orcamento-proposta-leitura.test.ts` (linhas 113 e 116) e `nfse.service.liberacao.test.ts` (linha 221). Nenhum erro envolve `propostas-lista.util*.ts` (0 ocorrencias). Fora do escopo (scope boundary); nao corrigido. Sugestao: trocar `.at(-1)` por indexacao ou subir `lib`/`target` para es2022 em plano proprio.

## Deferred Issues

- 3 erros TS2550 pre-existentes acima (tsc do backend nao sai com 0 no baseline `bad9e60`).

## Known Stubs

None.

## Threat Flags

None - modulo puro, sem endpoint, auth, acesso a arquivo ou schema. T-56-09 (DoS por backtracking) mitigado e testado; T-56-11 (quantidade adivinhada) mitigado e testado; T-56-10 aceito (nome volta cru, escape no render).

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Planos 07 (servico/endpoint de analise e criacao em lote) e 10 (previa no frontend) podem importar `analisarListaProposta`, `LinhaAnalisada` e `AnaliseLista` de `propostas-lista.util.ts`. O limite de 200 linhas/200 itens e do servico (o parser devolve todas as linhas).

---
*Phase: 56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do*
*Completed: 2026-11-28*

## Self-Check: PASSED

- FOUND: apps/backend/src/modules/propostas/propostas-lista.util.ts
- FOUND: apps/backend/src/modules/propostas/propostas-lista.util.test.ts
- FOUND commits: d414a66, 3a91513, 3a8e9b6
- Acceptance criteria re-run: Jest 49/49 passing; "Tatame 1m x 1m 20cm, 48 un", "10 Caneta 2", "1.000 parafusos", `analisarListaProposta("")` and non-string inputs, ITEM column, header ignored, 20000-char perf all covered by passing tests. `tsc` shows 0 errors in plan files (3 pre-existing unrelated errors, see Issues Encountered).
