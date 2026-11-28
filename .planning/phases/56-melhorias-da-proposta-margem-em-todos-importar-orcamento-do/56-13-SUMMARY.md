---
phase: 56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do
plan: 13
subsystem: ui
tags: [nextjs, propostas, passwordgate, phase-gate, migration, numeracao, uat]

requires:
  - phase: 56-01
    provides: numeracao propria P-NNNN (sequence), numeroExibicao no resumo da proposta
  - phase: 56-05
    provides: busca q aceitando numero proprio, numero do Athos e nome do cliente
  - phase: 56-12
    provides: checagens executaveis do frontend (rotas, formatadores, Chatwoot)
provides:
  - /propostas e /propostas/[id] abrem sem PasswordGate (menu visivel); Configuracoes segue com senha
  - Coluna Numero da lista com P-NNNN (ou numero do Athos legado), "Rascunho" quando nulo, e linha "Athos nº N"
  - Gate de fase P56-A4 verde (suite, tsc, prisma validate, dois builds, tres checagens .mjs, migration x2, numeracao concorrente)
  - Tres human-checks registrados para o UAT de fim de fase
affects: [56-verify-work, UAT final da fase 56]

actuals:
  tokens: 1500
  tasks: 2
  commits: 1
plan_head_before: f03ec4de14d23d826cabc875f6f1c41c5cffbf88
plan_head_after: df53d19b8ff486c60c82cbcd81332a603ce0e72e

tech-stack:
  added: []
  patterns:
    - "Fragmento React (<>) no lugar do envoltorio de senha, mantendo RecursosBootstrap + AdminShell"

key-files:
  created: []
  modified:
    - apps/frontend/src/app/propostas/page.tsx
    - apps/frontend/src/app/propostas/[id]/page.tsx

key-decisions:
  - "Acesso sem senha igual a /orcamento e /status (decisao do usuario em CONTEXT); so Configuracoes > Dados bancarios segue com PasswordGate (T-56-40)"
  - "Segunda linha 'Athos nº N' so aparece quando a proposta tem numero proprio E idorcamentoAthos; proposta legada mostra apenas o numero do Athos"

requirements-completed: [P56-A2, P56-A3, P56-A4, P56-G5, P56-G1, P56-L1]

coverage:
  - id: D1
    description: "/propostas e /propostas/[id] sem PasswordGate; configuracoes/propostas mantem PasswordGate"
    requirement: "P56-A2"
    verification:
      - kind: other
        ref: "grep -c PasswordGate: propostas/page.tsx=0, propostas/[id]/page.tsx=0, configuracoes/propostas/page.tsx=3"
        status: pass
      - kind: automated_ui
        ref: "node apps/frontend/scripts/checar-propostas-rotas.mjs"
        status: pass
    human_judgment: true
    rationale: "Pagina mais sessao/cookies so se ve em janela anonima real (human-check 3)"
  - id: D2
    description: "Lista mostra numeroExibicao (P-NNNN / Athos legado) e busca por numero proprio, Athos ou cliente"
    requirement: "P56-G5"
    verification:
      - kind: other
        ref: "tsc --noEmit (frontend) e npm run build (frontend) verdes; checar-propostas-formatadores.mjs"
        status: pass
    human_judgment: false
  - id: D3
    description: "Gate de fase: suite propostas, tsc, prisma validate, builds, migration x2 e numeracao concorrente em Postgres descartavel"
    requirement: "P56-A4"
    verification:
      - kind: integration
        ref: "bash apps/backend/scripts/validar-numeracao-descartavel.sh (5 passed, 0 skipped)"
        status: pass
      - kind: integration
        ref: "bash apps/backend/scripts/validar-migration-descartavel.sh ... Proposta 32"
        status: pass
    human_judgment: false
  - id: D4
    description: "Chatwoot sugestao de cliente no iframe real"
    requirement: "P56-A3"
    verification: []
    human_judgment: true
    rationale: "Exige iframe real do Chatwoot e contato real (human-check 1)"
  - id: D5
    description: "Colagem real do pedido da Secretaria de Educacao e PDF P-0001"
    requirement: "P56-L1"
    verification: []
    human_judgment: true
    rationale: "Conferencia visual do PDF e do fluxo real; Athos de producao nao pode ser usado (human-check 2)"

duration: ~25min
completed: 2026-11-28
status: complete
---

# Phase 56 Plan 13: Paginas sem senha, numero na lista e gate de fase Summary

**/propostas e /propostas/[id] abrem sem PasswordGate (Configuracoes segue protegida), a lista mostra o numero proprio P-NNNN com a referencia do Athos, e o gate completo da fase passa (544 testes, dois builds, migration x2, numeracao concorrente em Postgres descartavel).**

## Performance

- **Duration:** ~25 min
- **Tasks:** 2 (Task 1 tracer com commit de codigo; Task 2 so gate + este SUMMARY)
- **Files modified:** 2 (producao)

## Accomplishments

- `propostas/page.tsx`: removido import e envoltorio de senha (RecursosBootstrap + AdminShell dentro de fragmento); coluna "Número" usa `numeroExibicao` ou "Rascunho"; segunda linha pequena "Athos nº N" quando ha numero proprio e `idorcamentoAthos`; busca com placeholder e aria-label "Buscar por número (P-0001 ou do Athos) ou cliente" (o `q` segue indo ao backend, plano 05).
- `propostas/[id]/page.tsx`: removido import e envoltorio de senha; titulo, subtitulo e link "Voltar para a lista" intactos.
- Nenhum comentario cita o nome do componente de senha nos dois arquivos. `configuracoes/propostas/page.tsx` e o `AdminShell` nao foram tocados.

## Task Commits

1. **Task 1: Paginas de propostas sem senha e lista com numero proprio** - `df53d19` (feat)
2. **Task 2: Gate de fase** - sem codigo de producao; resultado registrado neste SUMMARY (commit docs)

## Acceptance criteria (Task 1)

| Criterio | Resultado |
|----------|-----------|
| `grep -c PasswordGate propostas/page.tsx` == 0 | PASS (0) |
| `grep -c PasswordGate propostas/[id]/page.tsx` == 0 | PASS (0) |
| `grep -c PasswordGate configuracoes/propostas/page.tsx` >= 3 | PASS (3) |
| Coluna Numero usa `numeroExibicao` | PASS |
| `tsc --noEmit` do frontend + tres checagens .mjs com codigo 0 | PASS |

## Phase gate results (P56-A4)

| # | Comando | Resultado |
|---|---------|-----------|
| 1 | Suite do modulo propostas (`npm run test -- src/modules/propostas`, em apps/backend) | exit 0; Test Suites: 3 skipped, 15 passed (15 of 18); Tests: 11 skipped, 544 passed, 555 total. Os 3 suites/11 testes skipped sao os ITs com Postgres real (so rodam com `PROPOSTA_IT_PG=1`, coberto no item 8). O stack trace `entity.too.large` no log e o 413 esperado do teste de limite de corpo. |
| 2 | `tsc -p tsconfig.json --noEmit` (backend) | exit 0, sem "error TS" |
| 3 | `prisma validate` com DATABASE_URL de mentira | "The schema at prisma/schema.prisma is valid" |
| 4 | Build do backend (`tsc -p tsconfig.build.json`) | exit 0 |
| 5 | Build do frontend (`next build`) | exit 0, "Compiled successfully", rotas `/propostas` e `/propostas/[id]` geradas; sem "Failed to compile"/"Build error" (apenas o aviso padrao de workspace root do Next) |
| 6 | `tsc --noEmit` do frontend | exit 0 |
| 7 | `checar-propostas-rotas.mjs`, `checar-propostas-formatadores.mjs`, `checar-propostas-chatwoot.mjs` | os tres exit 0 (so o aviso de "Reparsing as ES module") |
| 8 | `validar-migration-descartavel.sh 20261128140000_add_proposta_numero_lote Proposta 32 <prereq 20261128130000>` | "OK: Proposta com 32 colunas; migration aplicada duas vezes sem erro" (NOTICEs de "already exists, skipping" na 2a aplicacao = idempotente) |
| 9 | `validar-numeracao-descartavel.sh` | IT de numeracao: 1 suite, 5 passed, 0 skipped; "OK: numeracao validada em Postgres descartavel"; sem drift de schema da fase 56 |

Nenhum teste nem comando deste plano tocou `orcamento-postgres` (5435), `athos-teste` (5440) nem o Athos de producao (192.168.33.198). Os scripts usam apenas containers `postgres:16-alpine` em 127.0.0.1 (55454 e 55656), removidos pelo `trap` ao final (conferido: nenhum container `p56-pg` ou `pg54-validacao` restante). Nenhuma chamada a `lancar-no-athos`.

## Decisions Made

Acesso sem senha e lista com numero proprio conforme CONTEXT; ver `key-decisions` no frontmatter.

## Deviations from Plan

None - plan executed exactly as written. (Ajustes de ambiente, nao de codigo: o worktree nao tem `node_modules`; criei tres symlinks untracked (raiz, `apps/backend`, `apps/frontend`) para o `node_modules` compartilhado e nao os commitei. Por causa do symlink de `@orcamento/*`, os builds foram rodados com `npm run build` dentro de `apps/backend` e `apps/frontend` do proprio worktree, e nao via `npm --workspace`, que resolveria para o checkout principal. O `next build` regravou `apps/frontend/next-env.d.ts`; revertido com `git checkout -- <arquivo>`. Nao rodei `prisma generate`.)

## Known Stubs

None.

## Threat Flags

None. T-56-40 (Configuracoes aberta por engano): so os dois arquivos de propostas perderam o envoltorio; `configuracoes/propostas/page.tsx` mantem 3 ocorrencias de PasswordGate; o human-check 3 confirma na janela anonima.

## Human checks para o UAT de fim de fase (end-of-phase)

Registrados aqui, nao aguardados. Nenhum deles pode clicar em "Lançar no Athos" contra o Athos de producao.

1. **Chatwoot (P56-A3).** Abrir /propostas dentro de uma conversa do Chatwoot (iframe do dashboard app). Em uma proposta em rascunho sem cliente do Athos, conferir o painel Cliente; repetir com um contato que so tem telefone.
   - Esperado: aparece "Sugestão do Chatwoot" com o(s) cliente(s) do Athos achado(s) pelo CPF/CNPJ ou nome do contato; nada fica anexado ate clicar em "Usar este cliente"; contato so com telefone nao mostra sugestao e a busca normal continua funcionando; fora do Chatwoot nao aparece sugestao nem bloqueio.
   - Por que humano: precisa do iframe real e de um contato real.
2. **Colagem real com PDF P-0001 (P56-L1, P56-G1).** Em /propostas criar proposta nova, "Colar lista" com o pedido real da Secretaria de Educacao (12 brinquedos; colunas ITEM, MATERIAL, UNIDADE, QUANTIDADE), conferir a previa, corrigir/remover linhas marcadas, confirmar, preencher o custo de cada item, "Aplicar margem em todos os itens", digitar o cliente (sem cadastro no Athos), preencher o assinante e clicar em "Gerar proposta"; baixar o PDF. NAO clicar em "Lançar no Athos".
   - Esperado: linhas legiveis entram como itens avulsos na ordem; marcadas aparecem para corrigir; itens sem custo listados como pulados na margem; PDF com numero P-0001 (ou o proximo da sequence), data/hora de Brasilia, codigo em branco nos itens avulsos, valores e total conferindo com a tela (total 4.141,24 com os precos do pedido), carimbo e assinatura; nenhum orcamento novo no Athos.
   - Por que humano: conferencia visual do PDF e do fluxo real de digitacao; Athos de producao nao serve para teste de escrita.
3. **Janela anonima (P56-A2).** Abrir /propostas e uma proposta em janela anonima (sem sessao admin); depois abrir Configuracoes > Dados bancarios (propostas) na mesma janela.
   - Esperado: /propostas e /propostas/<id> abrem sem pedir senha, com o menu "Propostas" visivel; a senha do balcao do Athos nao aparece em nenhuma tela; Configuracoes > Dados bancarios continua pedindo a senha de configuracoes.
   - Por que humano: depende de sessao real do navegador e cookies.

## Next Phase Readiness

Todos os 14 planos da fase 56 tem codigo e gate automatizado verde; resta o UAT humano acima (`/gsd-verify-work 56`).

## Self-Check: PASSED

- `apps/frontend/src/app/propostas/page.tsx` e `apps/frontend/src/app/propostas/[id]/page.tsx` existem e contem 0 ocorrencias de PasswordGate.
- Commit `df53d19` e ancestral de HEAD.
