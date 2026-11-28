---
phase: 56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do
plan: 01
subsystem: api
tags: [prisma, postgres, nestjs, sequence, migration, propostas]

requires:
  - phase: 55-proposta-comercial
    provides: modelo Proposta/PropostaItem, PropostasService.gerar com Athos, fake de Prisma
provides:
  - Proposta.numeroProposta (Int unica opcional, sequence Proposta_numeroProposta_seq) e Proposta.lancandoAthosEm
  - PropostaItem.idproduto e nomeAthos opcionais (item avulso)
  - PropostasService.gerar LOCAL (P-0001, sem Athos, sem flag) e tipos PropostaGerada (novo) e PropostaLancadaNoAthos
  - propostas-numero.util.ts (formatarNumeroProposta, parseNumeroProposta, numeroExibicaoProposta)
  - novos codigos de erro PRECO_SEM_VALOR, NOME_OBRIGATORIO, LANCAR_INDISPONIVEL, JA_LANCADA_NO_ATHOS
  - fake de Prisma com nextval, $transaction com funcao, _sequencia e emulacao de FOR UPDATE
  - IT de numeracao em Postgres 16 descartavel e scripts de validacao
affects: [56-04, 56-06, 56-08, 56-14]

actuals:
  tokens: 13150
  tasks: 2
  commits: 3

tech-stack:
  added: []
  patterns:
    - "Emissao com numero de sequence: SELECT FOR UPDATE condicional + UPDATE condicional com nextval na mesma transacao"
    - "IT contra Postgres descartavel com trava de host/porta/banco e describe.skip por variavel de ambiente"

key-files:
  created:
    - apps/backend/prisma/migrations/20261128140000_add_proposta_numero_lote/migration.sql
    - apps/backend/src/modules/propostas/propostas-numero.util.ts
    - apps/backend/src/modules/propostas/propostas.gerar.test.ts
    - apps/backend/src/modules/propostas/propostas-numeracao.it.test.ts
    - apps/backend/scripts/validar-numeracao-descartavel.sh
  modified:
    - apps/backend/prisma/schema.prisma
    - apps/backend/src/modules/propostas/propostas.errors.ts
    - apps/backend/src/modules/propostas/propostas.service.ts
    - apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts

key-decisions:
  - "gerar trava a linha com SELECT ... WHERE status = 'RASCUNHO' FOR UPDATE antes do UPDATE com nextval, porque o Postgres avalia nextval antes de esperar o lock e a corrida perdida queimaria um numero"
  - "O UPDATE com nextval recebe a data duas vezes (enviadaEm e atualizadoEm), logo os values do Prisma.sql sao [data, data, id]; o fake le o primeiro e o ultimo"
  - "Dados de teste de gerar sao semeados direto no fake (sem adicionarItem/Athos), para o teste nao depender da montagem de itens que o plano 06 muda"

patterns-established:
  - "Numero proprio P-NNNN: so existe depois do gerar; propostas legadas (idorcamentoAthos sem numeroProposta) seguem exibindo o numero do Athos via numeroExibicaoProposta"

requirements-completed: [P56-G1, P56-G2, P56-G3, P56-D1, P56-D5]

coverage:
  - id: D1
    description: "gerar emite localmente com numero P-NNNN, em uma transacao, sem chamar o Athos nem exigir PROPOSTA_ESCRITA_ATIVA"
    requirement: P56-G1
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.gerar.test.ts#(a) e (b)"
        status: pass
      - kind: integration
        ref: "bash apps/backend/scripts/validar-numeracao-descartavel.sh (casos a e e)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Corrida perdida responde 409 TRANSICAO_INVALIDA e nao consome numero da sequence"
    requirement: P56-G2
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.gerar.test.ts#(c)"
        status: pass
      - kind: integration
        ref: "bash apps/backend/scripts/validar-numeracao-descartavel.sh (casos b e c, Postgres 16 real)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Cliente do Athos OU digitado; preco zero responde 422 PRECO_SEM_VALOR listando linhas; assinante obrigatorio"
    requirement: P56-G3
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.gerar.test.ts#(d), (e), (f)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Migration aditiva e idempotente (colunas, sequence, unique, DROP NOT NULL), Proposta com 32 colunas"
    requirement: P56-D1
    verification:
      - kind: integration
        ref: "bash apps/backend/scripts/validar-migration-descartavel.sh .../20261128140000_add_proposta_numero_lote Proposta 32 .../20261128130000_add_proposta_comercial"
        status: pass
    human_judgment: false

duration: 70min
completed: 2026-11-28
status: complete
plan_head_before: bad9e60a619ea001c31060ad7e3155de00fffe6c
plan_head_after: 37a036fa583bbd857ddd05f2c458de4d17bd7974
commits: 3
---

# Phase 56 Plan 01: Gerar local com numero proprio P-NNNN Summary

**A proposta passa a ser emitida localmente: `gerar` atribui P-0001 por sequence do Postgres numa unica transacao, sem Athos e sem flag, provado em Prisma fake e em Postgres 16 descartavel real.**

## Accomplishments

- Migration `20261128140000_add_proposta_numero_lote` aditiva e idempotente (4 `IF NOT EXISTS`, 2 `DROP NOT NULL`); aplicada duas vezes sem erro, `Proposta` termina com 32 colunas.
- Schema Prisma e cliente gerado coerentes (`numeroProposta`, `lancandoAthosEm`, `idproduto` e `nomeAthos` opcionais); `prisma validate`, `prisma generate` e `tsc -p tsconfig.build.json --noEmit` verdes.
- `gerar` reescrito: valida (cliente Athos OU digitado, itens, preco, assinante), captura o snapshot, confere o total, emite em `$transaction` e gera o PDF fora dela (falha de PDF devolve `pdfDisponivel: false` com `aviso`, emissao preservada). O shape antigo virou `PropostaLancadaNoAthos` (usado por `finalizarLancamento` e `recuperarLancamento`).
- `obterPdf` aceita proposta numerada (`Proposta-P-0001.pdf`) e legada (`Proposta-777.pdf`); `montarDetalhe` e `listar` expoem `numeroProposta` e `numeroExibicao`.
- `propostas.gerar.test.ts` com os 9 casos (a)-(i) passando; `propostas-numeracao.it.test.ts` com 5 casos passando contra Postgres 16 real (nenhum skipped).

## Task Commits

1. **Task 1 (tracer): gerar local ponta a ponta** - `eacc272` (feat)
2. **Task 2: validar migration e numeracao em Postgres descartavel** - `5e60124` (fix, correcao descoberta pelo IT) e `37a036f` (test, IT e script)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] A corrida perdida queimava um numero da sequence**
- **Found during:** Task 2 (primeira execucao do IT com Postgres real)
- **Issue:** O plano assumia que o UPDATE condicional `WHERE status = 'RASCUNHO'` nao avalia `nextval` quando perde a corrida. No READ COMMITTED o Postgres avalia a lista de colunas do UPDATE antes de esperar o lock da linha, entao a chamada perdedora consumia um numero (sequence em 4 apos 3 emissoes, buraco na numeracao). Os testes com Prisma em memoria nao enxergam isso; so o IT real pegou (casos c e d falharam).
- **Fix:** dentro da mesma transacao, `SELECT "id" FROM "Proposta" WHERE id AND status = 'RASCUNHO' FOR UPDATE` antes do UPDATE; quem perde espera o commit do vencedor, ve o status novo e sai com 409 sem tocar a sequence. O UPDATE condicional com `nextval` foi mantido. O fake emula o `FOR UPDATE` (devolve o id so se RASCUNHO).
- **Files modified:** `propostas.service.ts`, `__fixtures__/prisma-proposta.fake.ts`
- **Commit:** `5e60124`

**2. [Detalhe de implementacao] Parametros do UPDATE**
- O plano descreve os values como `[data, id]`; como `enviadaEm` e `atualizadoEm` recebem a data, o `Prisma.sql` gera `[data, data, id]`. O fake le o primeiro e o ultimo valor.

**3. [Detalhe de teste] Semeadura direta no fake**
- `propostas.gerar.test.ts` cria rascunho e itens direto no fake (item avulso com `idproduto` nulo) em vez de `adicionarItem`, para nao depender do Athos nem da montagem de itens que o plano 06 altera.

### Ambiente

- O worktree nao tem `node_modules`. Criei `node_modules` local (ignorado pelo git) com symlinks para o `node_modules` compartilhado, exceto `@prisma/client` e `.prisma`, copiados, para que `prisma generate` nao alterasse o cliente gerado compartilhado com o checkout principal e os outros agentes paralelos (confirmado: o cliente compartilhado segue sem `numeroProposta`).

## Known Issues / Handoff

- **Suite do modulo vermelha so nos legados, como previsto no plano:** `propostas.lancamento.test.ts` e `propostas.http.test.ts` (29 testes) dependem do `gerar` antigo com Athos; a migracao e do plano 14 (onda 2). Os demais 8 suites passam; `tsc` de producao verde.
- **PDF oficial de proposta numerada ainda falha em producao real ate o plano 04:** `PropostasPdfService.gerarOficial` (e `propostas-pdf.util.ts`) ainda exige `idorcamentoAthos` e `athosData`. Com o `gerar` novo isso cai no caminho `pdfDisponivel: false` com `aviso` (emissao preservada, numero gravado). Os testes mockam `gerarOficial`. O plano 04 deve trocar a exigencia por `numeroProposta` e `enviadaEm`.
- `duplicar` ainda le `idproduto`/`nomeAthos` como antes (agora anulaveis); `atualizarStatus` nao mudou.

## Known Stubs

None.

## Threat Flags

None. Nenhuma superficie nova alem da prevista no threat_model (T-56-01 a T-56-03 mitigados e provados: numero so no UPDATE condicional com trava, migration somente aditiva, `gerar` sem chamadas ao Athos verificado com `not.toHaveBeenCalled`).

## Verification Run

- `prisma validate` e `prisma generate`: ok.
- `jest propostas.gerar.test.ts`: 9/9.
- `tsc -p tsconfig.build.json --noEmit`: sem erros.
- `validar-migration-descartavel.sh ... Proposta 32 ...`: `OK: Proposta com 32 colunas`.
- `validar-numeracao-descartavel.sh`: IT 5/5 passed, sem skipped, prisma migrate diff sem drift da fase.
- Containers descartaveis removidos (`docker ps -a` sem `p56-pg` nem `pg54-validacao`). Nenhuma conexao a 5435, 5440 ou ao Athos de producao.

## Self-Check: PASSED

- Arquivos criados presentes (migration, util, gerar.test, numeracao.it.test, script).
- Commits `eacc272`, `5e60124`, `37a036f` presentes no historico do branch.
