---
phase: 56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do
plan: 05
subsystem: api
tags: [nestjs, interceptor, access-control, propostas, search, jest]

requires:
  - phase: 56-01
    provides: numeroProposta, numeroExibicaoProposta, parseNumeroProposta, gerar local, fake de Prisma com sequence
  - phase: 56-14
    provides: suite do modulo verde com o novo gerar
provides:
  - propostas-acesso.util.ts (chaveAdminValida, ocultarSenhaBalcao), puras
  - OcultarSenhaBalcaoInterceptor aplicado na classe do PropostasController
  - Controller sem AdminOnly de classe; AdminOnly por metodo so em GET config, PATCH config e POST templates/preview
  - PropostasService.listar com busca por P-NNNN, numero do Athos e cliente digitado
  - clienteNome da lista preferindo clienteOverride.razaoSocial
affects: [56-02, 56-06, 56-08]

actuals:
  tokens: 21000
  tasks: 2
  commits: 2

plan_head_before: 6459e9233a11e4cdcfc59589200be49ed58c67a7
plan_head_after: 2efb08374e822cc4d115f8f205e10f7a994d9495
status: complete

tech-stack:
  added: []
  patterns:
    - "Interceptor de classe que sanitiza o corpo de resposta conforme a chave admin do request, sem relaxar o guard global"
    - "Busca da lista por prefixo P-NNNN (so numero proprio), digitos (numero proprio OU Athos) ou nome (ILIKE parametrizado)"

key-files:
  created:
    - apps/backend/src/modules/propostas/propostas-acesso.util.ts
    - apps/backend/src/modules/propostas/propostas-acesso.util.test.ts
    - apps/backend/src/modules/propostas/propostas-acesso.interceptor.ts
  modified:
    - apps/backend/src/modules/propostas/propostas.controller.ts
    - apps/backend/src/modules/propostas/propostas.http.test.ts
    - apps/backend/src/modules/propostas/propostas.service.ts
    - apps/backend/src/modules/propostas/propostas.service.test.ts
    - apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts
    - apps/backend/src/modules/propostas/dto/propostas.dto.ts

key-decisions:
  - "O interceptor decide admin por chaveAdminValida (mesma semantica do AdminAuthGuard) e nunca lanca: chave errada ou ausente so zera senhaBalcao, nao devolve 401, porque a rota esta aberta"
  - "ocultarSenhaBalcao devolve copia profunda so de objetos simples e listas; Date, Buffer e primitivos passam intactos (PDF por @Res() devolve undefined e nao e tocado)"
  - "Busca numerica agora casa numeroProposta OU idorcamentoAthos; P-0001 casa so numeroProposta (decisao Pos-pesquisa)"

patterns-established:
  - "Testes de rotas que antes exigiam admin: 401 passa a valer so sem a chave interna; com so a interna a rota segue o fluxo normal"

requirements-completed: [P56-A1, P56-G5, P56-G3]

coverage:
  - id: D1
    description: "Rotas de proposta exigem so a chave interna; GET/PATCH config e POST templates/preview seguem com chave admin"
    requirement: P56-A1
    verification:
      - kind: integration
        ref: "apps/backend/src/modules/propostas/propostas.http.test.ts#acesso (Fase 56) (a)(b)(c)(d)"
        status: pass
    human_judgment: false
  - id: D2
    description: "senhaBalcao nula em detalhe e lista sem chave admin valida; com admin aparece; chave admin errada conta como sem admin"
    requirement: P56-A1
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas-acesso.util.test.ts"
        status: pass
      - kind: integration
        ref: "apps/backend/src/modules/propostas/propostas.http.test.ts#acesso (Fase 56) (e)(g)"
        status: pass
    human_judgment: false
  - id: D3
    description: "custoUnitario e margemPercentual continuam visiveis no detalhe sem chave admin"
    requirement: P56-A1
    verification:
      - kind: integration
        ref: "apps/backend/src/modules/propostas/propostas.http.test.ts#acesso (Fase 56) (f)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Busca da lista por P-0001 (so numero proprio), digitos (numero proprio OU Athos) e nome, incluindo cliente digitado; clienteNome e numeroExibicao na linha"
    requirement: P56-G5
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.service.test.ts#listar busca por numero proprio, numero do Athos e cliente digitado (Fase 56)"
        status: pass
    human_judgment: false
---

# Phase 56 Plan 05: Acesso das propostas e busca da lista Summary

**Rotas de proposta abertas so com a chave interna, senhaBalcao do Athos oculta sem chave admin valida por interceptor de classe, e lista que acha P-0001, o numero do Athos e o cliente digitado.**

## Performance

- **Tasks:** 2 (1 tracer + 1 auto)
- **Files:** 3 criados, 6 modificados
- **Verificacao final:** `npx jest src/modules/propostas` (13 suites passaram, 3 puladas por ambiente; 394 testes passaram, 10 pulados) e `tsc -p tsconfig.json --noEmit` sem erros

## Accomplishments

- `chaveAdminValida` e `ocultarSenhaBalcao` puras, com tabela de testes (chave correta, errada, vazia, ausente, lista, tamanhos diferentes; copia profunda sem mutar; lista de resumos; Date e Buffer preservados).
- `OcultarSenhaBalcaoInterceptor` na classe do controller: le `x-admin-api-key`, valida em tempo constante e zera `senhaBalcao` em qualquer profundidade da resposta quando a chave nao e valida (T-56-15).
- `@AdminOnly()` saiu da classe e entrou so em `GET config`, `PATCH config` e `POST templates/preview` (T-56-16); o `InternalAuthGuard` global continua exigido em tudo.
- Lista: `P-0001` filtra so `numeroProposta`; digitos casam `numeroProposta` OU `idorcamentoAthos`; texto faz ILIKE parametrizado em `clienteOverride.razaoSocial`, `clienteSnapshot.razaoSocial` e `clienteSnapshot.nomeFantasia`; `clienteNome` prefere o override.

## Task Commits

1. **Task 1: Acesso aberto com chave interna e senhaBalcao oculta sem admin** - `319f7c7` (feat)
2. **Task 2: Lista e busca com numero proprio, numero do Athos e cliente digitado** - `2efb083` (feat)

## Decisions Made

Ver `key-decisions` no frontmatter. Em particular: chave admin invalida nao responde 401 nas rotas abertas, apenas conta como "sem admin" (senhaBalcao fica null); o 401 por chave admin so vale nas tres rotas com `@AdminOnly()`.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Stub de `propostaConfig` no teste de acesso**
- **Found during:** Task 1 (teste (b) GET/PATCH config com admin devolvia 500)
- **Issue:** o fake de Prisma de proposta nao emula a tabela `propostaConfig`, usada por `obterConfigBancaria` e `salvarConfigBancaria`.
- **Fix:** o describe "acesso (Fase 56)" estende o fake com `Object.assign` e um stub minimo de `propostaConfig`; o PATCH usa um corpo valido do DTO. O fake compartilhado nao foi alterado.
- **Files modified:** apps/backend/src/modules/propostas/propostas.http.test.ts
- **Commit:** 319f7c7

**2. [Rule 1 - Teste desatualizado] Asserção de SQL da busca por nome**
- **Found during:** Task 2
- **Issue:** o teste existente esperava 2 ILIKE e 2 parametros; com `clienteOverride` sao 3.
- **Fix:** atualizado para 3 ILIKE, 3 valores e checagem de `"clienteOverride"->>'razaoSocial'`.
- **Commit:** 2efb083

Fora isso, o plano foi executado como escrito.

## Issues Encountered

Nenhum bloqueio. Os arquivos `node_modules` do worktree sao symlinks nao versionados (ambiente paralelo) e nao foram commitados.

## Known Stubs

Nenhum.

## Threat Flags

Nenhum. As superficies novas (rotas abertas, senhaBalcao, enumeracao pela lista aberta, custo e margem visiveis) ja estao no threat_model do plano (T-56-15 a T-56-18).

## User Setup Required

Nenhum.

## Next Phase Readiness

O frontend (plano 02 e seguintes) pode chamar as rotas de proposta so com a chave interna do proxy Next. A lista devolve `numeroExibicao`, `numeroProposta`, `idorcamentoAthos` e `clienteNome` ja resolvido (override antes do snapshot). `senhaBalcao` so chega ao navegador se o proxy repassar a chave admin.

## Self-Check: PASSED

- apps/backend/src/modules/propostas/propostas-acesso.util.ts, propostas-acesso.util.test.ts e propostas-acesso.interceptor.ts existem.
- Commits 319f7c7 e 2efb083 sao ancestrais de HEAD.
