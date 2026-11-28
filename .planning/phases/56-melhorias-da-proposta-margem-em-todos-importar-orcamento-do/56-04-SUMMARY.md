---
phase: 56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do
plan: 04
subsystem: api
tags: [propostas, pdf, handlebars, puppeteer, numero-proposta, jest, nestjs]

requires:
  - phase: 56-01
    provides: numeroProposta (P-NNNN), enviadaEm gravado na emissao, propostas-numero.util.ts
  - phase: 56-14
    provides: suite do modulo propostas migrada para o gerar local
provides:
  - calcularLinhasPropostaTolerante (previa e totais de rascunho aceitam item sem preco)
  - emissaoEmBrasilia (data e hora de enviadaEm em UTC-3, funcao pura)
  - montarContextoProposta com numero P-NNNN, emissao de enviadaEm e codigo em branco do avulso
  - PropostasPdfService.gerarOficial com caminho propostas/P-NNNN/Proposta-P-NNNN.pdf e rodape com numero proprio
affects: [56-06, 56-08]

plan_head_before: 6459e9233a11e4cdcfc59589200be49ed58c67a7
plan_head_after: 261e9f3d203531c44f7747b1571980dc1e655c86
actuals:
  tokens: 8300
  tasks: 2
  commits: 2

tech-stack:
  added: []
  patterns:
    - "Emissao do PDF vem de instante gravado (enviadaEm) convertido por deslocamento fixo UTC-3, nunca do relogio da leitura"
    - "Calculo tolerante (previa/rascunho) e estrito (oficial/lancamento) como funcoes irmas com a mesma aritmetica"
    - "Nome do objeto no bucket derivado so de inteiro formatado; prefixo P- separa do prefixo numerico legado do Athos"

key-files:
  created: []
  modified:
    - apps/backend/src/modules/propostas/propostas-calc.util.ts
    - apps/backend/src/modules/propostas/propostas-calc.util.test.ts
    - apps/backend/src/modules/propostas/propostas-pdf.util.ts
    - apps/backend/src/modules/propostas/propostas-pdf.test.ts
    - apps/backend/src/modules/propostas/propostas-pdf.service.ts
    - apps/backend/src/modules/propostas/propostas-pdf.service.test.ts
    - apps/backend/src/modules/propostas/propostas-pdf.smoke.test.ts

key-decisions:
  - "A guarda de gerarOficial vive em um metodo privado numeroDeExibicao: com numeroProposta exige inteiro seguro maior que zero e enviadaEm valido; sem ele vale a regra legada do Athos (PDF_INDISPONIVEL se faltar numero ou data)"
  - "O numero proprio vence os dados do Athos quando a proposta tem os dois"
  - "calcularLinhasPropostaTolerante mantem o teto de total por linha (LIMITE_LINHA_CENTAVOS) e dispensa so a exigencia de total maior que zero"

requirements-completed: [P56-G2, P56-D1, P56-D5]

coverage:
  - id: D1
    description: "PDF oficial numerado mostra P-NNNN e data e hora de emissao de enviadaEm no fuso de Brasilia (02:30Z de 28/11 vira 23:30 de 27/11), estavel entre leituras"
    requirement: P56-G2
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas-pdf.test.ts#montarContextoProposta com numero proprio (Fase 56)"
        status: pass
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas-pdf.service.test.ts#proposta numerada (Fase 56) duas chamadas entregam o mesmo HTML"
        status: pass
    human_judgment: false
  - id: D2
    description: "PDF legado da Fase 55 segue com numero e data do Athos e o mesmo caminho numerico"
    requirement: P56-G2
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas-pdf.service.test.ts#legada (Athos): armazena sob propostas/<idorcamento>/"
        status: pass
    human_judgment: false
  - id: D3
    description: "PDF novo gravado em propostas/P-0012/Proposta-P-0012.pdf com rodape do numero proprio, separado do prefixo legado"
    requirement: P56-G2
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas-pdf.service.test.ts#proposta numerada (Fase 56)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Item avulso sai com codigo em branco e unidade UN; previa aceita item sem preco e o oficial continua recusando preco zero"
    requirement: P56-D1
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas-pdf.test.ts#montarContextoProposta com numero proprio (Fase 56)"
        status: pass
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas-calc.util.test.ts#calcularLinhasPropostaTolerante"
        status: pass
      - kind: other
        ref: "RUN_PUPPETEER_SMOKE=1 npm --prefix apps/backend run test -- src/modules/propostas/propostas-pdf.smoke.test.ts --no-coverage (Chromium real, 3 passed)"
        status: pass
    human_judgment: false
  - id: D5
    description: "PDF oficial recusa proposta sem numero proprio e sem numero e data do Athos com PDF_INDISPONIVEL, sem renderizar nem armazenar"
    requirement: P56-D5
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas-pdf.service.test.ts#proposta sem numero proprio e sem numero ou data do Athos gera PDF_INDISPONIVEL"
        status: pass
    human_judgment: false

duration: 20min
completed: 2026-11-28
status: complete
---

# Phase 56 Plan 04: PDF oficial com numeracao propria Summary

**PDF oficial numerado P-NNNN com data e hora de emissao de enviadaEm em Brasilia (UTC-3 fixo, estavel ao regenerar), caminho propostas/P-NNNN separado do legado do Athos, codigo em branco para item avulso e previa tolerante a item sem preco.**

## Performance

- **Duration:** ~20 min
- **Completed:** 2026-11-28
- **Tasks:** 2 (1 tracer + 1 auto)
- **Files modified:** 7 (nenhum criado)

## Accomplishments

- `calcularLinhasPropostaTolerante` em `propostas-calc.util.ts`: irma de `calcularLinhasProposta` que aceita preco zero (total zero), recusa preco negativo, mantem faixa de quantidade e limite de 200 linhas e devolve totais zerados para lista vazia. Resultado identico ao estrito quando todos os precos sao positivos. Pronta para o plano 06 (totais do rascunho).
- `emissaoEmBrasilia` em `propostas-pdf.util.ts`: pura, sem Intl, desloca o instante em UTC-3 e devolve `{ data: "YYYY-MM-DD", hora: "HH:MM" }`; data invalida lanca `Error`.
- `montarContextoProposta`: com `numeroProposta` usa `P-NNNN`, emissao de `enviadaEm` e validade a partir dela; sem ele o caminho legado (athosData, athosHora, idorcamentoAthos) fica identico. Item avulso (`idproduto` nulo ou ausente) sai com `codigo` vazio. A previa usa o calculo tolerante; o oficial segue estrito.
- `PropostasPdfService.gerarOficial`: numero de exibicao via `numeroDeExibicao`, caminho `propostas/P-0012/Proposta-P-0012.pdf` para numerada e `propostas/<idorcamento>/Proposta-<idorcamento>.pdf` para legada, rodape "Proposta comercial nº <numero> - <empresa>".
- Smoke com Chromium real cobre uma proposta numerada (P-0007, `enviadaEm` 2026-11-28T13:40:00Z) com item do catalogo e item avulso.

## Task Commits

1. **Task 1: contexto do PDF numerado (tracer)** - `3e95af2` (feat)
2. **Task 2: gerarOficial com numero proprio, caminho novo e rodape** - `261e9f3` (feat)

Tracer verificado de ponta a ponta (`propostas-pdf.test.ts` e `propostas-calc.util.test.ts`, 79 testes) antes da expansao.

## Files Created/Modified

- `apps/backend/src/modules/propostas/propostas-calc.util.ts` - `calcularLinhasPropostaTolerante`
- `apps/backend/src/modules/propostas/propostas-calc.util.test.ts` - 7 casos do tolerante
- `apps/backend/src/modules/propostas/propostas-pdf.util.ts` - `emissaoEmBrasilia`, numero proprio, avulso, previa tolerante
- `apps/backend/src/modules/propostas/propostas-pdf.test.ts` - casos de emissao, estabilidade, avulso, previa, legado e lista branca
- `apps/backend/src/modules/propostas/propostas-pdf.service.ts` - `gerarOficial` e `numeroDeExibicao`
- `apps/backend/src/modules/propostas/propostas-pdf.service.test.ts` - caminhos, rodape, estabilidade, PDF_INDISPONIVEL, 422 de preco zero
- `apps/backend/src/modules/propostas/propostas-pdf.smoke.test.ts` - proposta numerada com item avulso

## Decisions Made

- A guarda de `gerarOficial` valida tambem que `numeroProposta` e inteiro seguro maior que zero (defesa extra do T-56-12: o nome do objeto deriva so de inteiro formatado).
- Com `numeroProposta` e dados do Athos juntos, o numero proprio decide numero, data e caminho.
- O tolerante mantem o teto `LIMITE_LINHA_CENTAVOS` por linha; so a exigencia de total maior que zero foi retirada. Isso preserva o limite de armazenamento no Athos tambem na previa e e consistente com "igual ao estrito quando os precos sao positivos".

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None. O comando `tsc` do plano e `npm exec -w @orcamento/backend -- tsc -p tsconfig.json --noEmit` (o `-p` e resolvido a partir do workspace, nao da raiz); sai com codigo 0.

## Verification

- `npm --prefix apps/backend run test -- src/modules/propostas`: 12 suites passed, 3 skipped (smoke desabilitado por padrao), 385 tests passed.
- `RUN_PUPPETEER_SMOKE=1 npm --prefix apps/backend run test -- src/modules/propostas/propostas-pdf.smoke.test.ts --no-coverage`: 3 passed.
- `npm --prefix apps/backend run test -- src/modules/propostas/propostas-pdf.service.test.ts src/modules/quotes/quotes-pdf-storage`: 46 passed.
- `npm exec -w @orcamento/backend -- tsc -p tsconfig.json --noEmit`: sem erros.

## Known Stubs

None.

## Threat Flags

None. Nenhuma superficie nova alem das cobertas por T-56-12 (caminho separado `propostas/P-NNNN/`, derivado so de inteiro), T-56-13 (template Handlebars com escape, lista branca mantida) e T-56-14 (emissao de `enviadaEm`, teste de estabilidade com relogio simulado).

## Next Phase Readiness

Pronto para 56-06 (usa `calcularLinhasPropostaTolerante` nos totais do rascunho) e 56-08. Os chamadores existentes (`propostas.service.ts`) ja passam a linha completa do Prisma, que traz `numeroProposta` e `enviadaEm`.

## Self-Check: PASSED

- Arquivos modificados existem e estao commitados (`git status` limpo para o escopo do plano).
- Commits `3e95af2` e `261e9f3` presentes no HEAD.
- Suite do modulo, smoke com Chromium real e tsc completo com codigo 0.
