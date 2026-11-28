---
phase: 261128-g1i-template-base-com-instrucoes-para-ia
plan: 01
subsystem: pdf-templates
tags: [handlebars, pdf-templates, nestjs, nextjs, ai-template]

requires:
  - phase: 55-proposta-comercial-atacado-e-revenda-para-orgaos-publicos
    provides: montarContextoProposta, PROPOSTA_MOCK, familias de template (D-22), render hardened (D-02)
provides:
  - gerarTemplateBase(familia): um .hbs com instrucoes para IA + template padrao anotado + dados de exemplo
  - GET /pdf-templates/base?familia=ORCAMENTO|PROPOSTA (admin-only, download text/plain)
  - proxy admin /api/admin/templates/base e botao "Baixar template base" nas duas abas
  - montarContextoOrcamento puro (quotes-pdf-context.util.ts), usado pela producao e pela documentacao
affects: [pdf-templates, quotes, propostas, configuracoes-templates]

actuals:
  tokens: 56000
  tasks: 2
  commits: 2

tech-stack:
  added: []
  patterns:
    - "Catalogo de variaveis cruzado com o builder real (teste falha nos dois sentidos)"
    - "Ancoras literais unicas no preset para inserir comentarios Handlebars de duas travessoes"

key-files:
  created:
    - apps/backend/src/modules/pdf-templates/pdf-templates.base.ts
    - apps/backend/src/modules/pdf-templates/pdf-templates.base.test.ts
    - apps/backend/src/modules/quotes/quotes-pdf-context.util.ts
    - apps/frontend/src/app/api/admin/templates/base/route.ts
  modified:
    - apps/backend/src/modules/pdf-templates/pdf-templates.controller.ts
    - apps/backend/src/modules/quotes/quotes-pdf-storage.service.ts
    - apps/frontend/src/app/configuracoes/templates/templates-manager.tsx

key-decisions:
  - "Um unico .hbs por familia (sem zip nem LEIA-ME): instrucoes em comentario Handlebars de duas travessoes, corpo = template padrao com um comentario por bloco"
  - "Catalogo e JSON de exemplo derivados do builder real (montarContextoProposta com PROPOSTA_MOCK; montarContextoOrcamento com MOCK_QUOTE_PAYLOAD); nunca ConfigService, process.env, Prisma ou Athos"
  - "MOCK_QUOTE_PAYLOAD movido do controller para pdf-templates.base.ts com dataorcamento fixa (download deterministico)"
  - "pencilsTopUrl, pencilsBottomUrl e valoracrescimo NAO sao documentadas como variaveis (o servidor nao as fornece)"

patterns-established:
  - "CONFIGS_BASE exaustivo por PdfTemplateFamilia: nova familia sem template base nao compila"

requirements-completed: [P55-PDF]

coverage:
  - id: D1
    description: "Botao Baixar template base nas abas Orcamento e Proposta baixa um unico .hbs da familia"
    requirement: P55-PDF
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/pdf-templates/pdf-templates.base.test.ts#GET /api/pdf-templates/base (guards reais)"
        status: pass
    human_judgment: true
    rationale: "Botao e download no navegador nao foram verificados visualmente (sem navegador no ambiente de execucao)"
  - id: D2
    description: "Arquivo gerado: instrucoes + variaveis do builder real + dados de exemplo + template padrao anotado; render identico ao preset"
    requirement: P55-PDF
    verification:
      - kind: unit
        ref: "pdf-templates.base.test.ts#renderiza o MESMO HTML do template padrao da familia"
        status: pass
      - kind: unit
        ref: "pdf-templates.base.test.ts#documenta TODA variavel do builder real"
        status: pass
    human_judgment: false
  - id: D3
    description: "Arquivo baixado passa em validateUpload sem edicao e sem dado real"
    requirement: P55-PDF
    verification:
      - kind: unit
        ref: "pdf-templates.base.test.ts#passa em validateUpload SEM edicao e fica abaixo de 512 KB"
        status: pass
      - kind: unit
        ref: "pdf-templates.base.test.ts#nao vaza dado real"
        status: pass
    human_judgment: false
  - id: D4
    description: "Rota admin-only: 401 sem chave, 400 familia invalida, headers de download seguros; proxy exige sessao admin"
    requirement: P55-PDF
    verification:
      - kind: unit
        ref: "pdf-templates.base.test.ts#GET /api/pdf-templates/base (guards reais)"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-11-28
status: complete
commits: 2
plan_head_before: bf30bcf8ddf060c89ffe166a2773c44bf40204a0
plan_head_after: 097587a4ff37029a2fd081d075d31476b8da8445
---

# Phase 261128-g1i Plan 01: Template base com instrucoes para IA Summary

**Botao "Baixar template base" nas abas Orcamento e Proposta: um unico .hbs por familia com instrucoes para qualquer IA, lista de variaveis e JSON de exemplo gerados do builder real, e o template padrao anotado bloco a bloco, aprovado por validateUpload sem edicao.**

## Performance

- **Duration:** ~25 min
- **Tasks:** 2 (1 tracer + 1 expansao)
- **Files modified:** 7 (4 criados, 3 alterados)

## Accomplishments

- Tracer (PROPOSTA de ponta a ponta): gerador puro, `GET /pdf-templates/base` com `@AdminOnly()`, proxy admin do Next, botao na aba Proposta e teste HTTP com guards reais (200, 401 sem admin, 401 sem chave interna, 400 familia invalida).
- Expansao (ORCAMENTO): `montarContextoOrcamento` extraido de `QuotesPdfStorageService.renderHtml` sem mudar comportamento (os dois testes do storage seguem sem edicao e verdes); catalogo, ancoras e notas de pagina A4 de uma pagina; botao nas duas abas.
- O teste de cobertura morde: uma variavel nova no builder sem documentacao (ou documentada sem existir) falha, nas duas familias.
- Render do arquivo gerado e igual (espacos colapsados) ao do template padrao; sem chave tripla nem URL externa fora de xmlns; sem literais reais nem sentinelas de ambiente.

## Task Commits

1. **Task 1: Tracer - template base da PROPOSTA (gerador, GET /pdf-templates/base, proxy, botao)** - `28a473d` (feat)
2. **Task 2: Expansao - ORCAMENTO e botao nas duas abas** - `097587a` (feat)

## Verification

- Backend completo: 135 suites passaram, 2461 testes passaram (7 suites / 45 testes ja eram skip).
- `tsc --noEmit` backend e frontend: exit 0.
- Frontend `apps/frontend/scripts/checar-*.mjs`: 6 de 6 verdes.
- Gates de grep das duas tarefas: todos passaram; `quotes-pdf-storage.test.ts` e `quotes-pdf-storage.service.test.ts` sem diff.
- NAO verificado visualmente: o botao e o download nas duas abas (sem navegador no ambiente).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Instrucao com sinal de maior no texto gerado**
- **Found during:** Task 1 (teste "comentarios nao tem tag aberta")
- **Issue:** a frase "Configuracoes > Templates de PDF" violava a regra de nao usar `<` nem `>` nos comentarios gerados.
- **Fix:** trocado por "Configuracoes, Templates de PDF".
- **Commit:** 28a473d

**2. [Rule 1 - Bug] Teste de URL externa rejeitava o xmlns do CSS do quote-default**
- **Found during:** Task 2
- **Issue:** o quote-default tem um data URI em CSS com `xmlns='http://www.w3.org/...'` entre aspas simples; a excecao do teste so cobria aspas duplas.
- **Fix:** a excecao do teste aceita aspas simples e duplas (continua restrita a namespaces w3.org).
- **Commit:** 097587a

**Total deviations:** 2 auto-fixed (Rule 1). **Impact:** nenhum; ambos so ajustaram texto/teste.

## Auth Gates

Nenhum.

## Known Stubs

Nenhum.

## Threat Flags

Nenhum alem do threat_model do plano (T-g1i-01..06 mitigados: dados so de mocks, `@AdminOnly` + `requireAdminSession`, familia validada e nome de arquivo vindo de tabela constante, download `text/plain` + `attachment` + `nosniff`).

## Self-Check: PASSED

- FOUND: apps/backend/src/modules/pdf-templates/pdf-templates.base.ts
- FOUND: apps/backend/src/modules/pdf-templates/pdf-templates.base.test.ts
- FOUND: apps/backend/src/modules/quotes/quotes-pdf-context.util.ts
- FOUND: apps/frontend/src/app/api/admin/templates/base/route.ts
- FOUND: 28a473d, 097587a (ancestrais de HEAD)
