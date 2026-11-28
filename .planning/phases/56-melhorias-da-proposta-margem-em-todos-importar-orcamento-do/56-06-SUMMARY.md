---
phase: 56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do
plan: 06
subsystem: api
tags: [nestjs, propostas, item-avulso, margem, bigint, jest]

requires:
  - phase: 56-01
    provides: PropostaItem.idproduto e nomeAthos opcionais, fake de Prisma com sequence, codigo NOME_OBRIGATORIO
  - phase: 56-04
    provides: calcularLinhasPropostaTolerante (totais do rascunho aceitam item sem preco)
  - phase: 56-05
    provides: interceptor de classe e AdminOnly por metodo (a rota nova herda o acesso aberto com chave interna)
provides:
  - POST /propostas/:id/itens com item avulso (nome, unidade, custoUnitario, sem idproduto)
  - PATCH de item com custoUnitario e unidade; ajuste so VALOR, MARGEM ou NENHUM (PERCENTUAL responde 400)
  - Item legado PERCENTUAL preservado (preco gravado mantido, so o total da linha acompanha a quantidade)
  - POST /propostas/:id/aplicar-margem com lista de pulados; aplicar-percentual removida (404)
  - Campos avulso e semPreco em PropostaItemDetalhe; margem nula e abaixoDoCusto falso quando o preco e zero
  - Tipo PropostaComPulados
affects: [56-02, 56-07, 56-08, 56-09, 56-10]

actuals:
  tokens: 22000
  tasks: 3
  commits: 3

tech-stack:
  added: []
  patterns:
    - "Ramo avulso e ramo do Athos do mesmo POST separados por idproduto presente, com corpo misto recusado (422)"
    - "Item legado tratado no calculo como VALOR igual ao preco gravado, sem tocar ajusteTipo e ajusteValor"
    - "Operacao em massa pula e devolve o que nao pode tocar (pulados) em vez de falhar ou limpar"

key-files:
  created: []
  modified:
    - apps/backend/src/modules/propostas/dto/propostas.dto.ts
    - apps/backend/src/modules/propostas/propostas.service.ts
    - apps/backend/src/modules/propostas/propostas.controller.ts
    - apps/backend/src/modules/propostas/propostas.service.test.ts
    - apps/backend/src/modules/propostas/propostas.http.test.ts

key-decisions:
  - "O ramo avulso nunca chama o Athos; idproduto junto com nome, unidade ou custo responde 422 VALOR_INVALIDO"
  - "Item avulso entra com precoBase 0.000, preco e total 0.00; sem ajuste o recalculo devolve zero sem lancar"
  - "custoUnitario null no PATCH e tratado como zero; custo zerado e permitido, mas com ajuste MARGEM responde 422"
  - "aplicarMargemEmTodos usa o mesmo recalcularItem do PATCH (ceil no centavo em BigInt) e o total tolerante; margem 0 grava MARGEM 0.000 e nunca limpa"

patterns-established:
  - "PERCENTUAL existe so na leitura (ajusteArmazenado e itemParaDetalhe); nenhum caminho de escrita o grava mais"

requirements-completed: [P56-D1, P56-D2, P56-D3, P56-D4, P56-D5, P56-M1, P56-M2, P56-M3, P56-M4]

coverage:
  - id: D1
    description: "Item avulso por POST :id/itens (so nome, quantidade, unidade opcional, custo opcional): idproduto e nomeAthos nulos, unidade UN, preco 0,00, total tolerante, Athos nunca consultado; duplicar preserva o avulso"
    requirement: P56-D1
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.service.test.ts#PropostasService - item avulso (Fase 56)"
        status: pass
      - kind: integration
        ref: "apps/backend/src/modules/propostas/propostas.http.test.ts#item avulso (so nome, quantidade e unidade)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Item do Athos continua entrando so por idproduto e quantidade; nenhum DTO aceita preco final"
    requirement: P56-D2
    verification:
      - kind: integration
        ref: "apps/backend/src/modules/propostas/propostas.http.test.ts#preco final enviado pelo navegador e recusado (whitelist)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Custo editavel em todos os itens: MARGEM recalcula o preco, VALOR mantem, item do Athos sem ajuste mantem o preco do cadastro, avulso segue sem preco"
    requirement: P56-D3
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.service.test.ts#custo editavel e preco por margem ou digitado (Fase 56)"
        status: pass
      - kind: integration
        ref: "apps/backend/src/modules/propostas/propostas.http.test.ts#PATCH com custoUnitario valido"
        status: pass
    human_judgment: false
  - id: D4
    description: "Margem sobre o custo com teto no centavo em BigInt: custo 15,60 a 350% = 70,20; margem 0 = preco igual ao custo"
    requirement: P56-M1
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.service.test.ts#avulso com custo 15,60: MARGEM 350 vira 70,20 e MARGEM 0 vira 15,60"
        status: pass
    human_judgment: false
  - id: D5
    description: "PERCENTUAL recusado na entrada (400 HTTP, 422 no servico) e item legado PERCENTUAL mantem o preco gravado"
    requirement: P56-M2
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.service.test.ts#item legado PERCENTUAL"
        status: pass
      - kind: integration
        ref: "apps/backend/src/modules/propostas/propostas.http.test.ts#edita item (ajuste VALOR, nome)"
        status: pass
    human_judgment: false
  - id: D6
    description: "aplicar-margem aplica a mesma margem ao custo de cada item, pula e lista os sem custo, em uma transacao; aplicar-percentual responde 404"
    requirement: P56-M3
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.service.test.ts#PropostasService - aplicarMargemEmTodos (Fase 56)"
        status: pass
      - kind: integration
        ref: "apps/backend/src/modules/propostas/propostas.http.test.ts#edita item (ajuste VALOR, nome), aplica margem em todos"
        status: pass
    human_judgment: false
  - id: D7
    description: "Detalhe do item traz avulso e semPreco; margem nula e abaixoDoCusto falso com preco zero"
    requirement: P56-M4
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.service.test.ts#so com nome e quantidade"
        status: pass
    human_judgment: false

duration: 45min
completed: 2026-11-28
status: complete
plan_head_before: 8b7c7c89921a038ed00de1ce86c388f22b35fff2
plan_head_after: 8657ed3254f0c1dbbd07ee116bd2f7fa3d09d80c
commits: 3
---

# Phase 56 Plan 06: Itens dinamicos no backend Summary

**Item avulso sem cadastro no Athos, custo editavel em todos os itens, preco so por margem sobre o custo ou valor digitado (PERCENTUAL removido da entrada, legado preservado) e rota aplicar-margem com lista de itens pulados no lugar de aplicar-percentual.**

## Accomplishments

- `POST :id/itens` sem `idproduto` cria item avulso: `nome` obrigatorio (422 `NOME_OBRIGATORIO`), unidade padrao `UN` em maiuscula, custo opcional, preco zero. O ramo nunca chama o Athos; o ramo com `idproduto` ficou identico e recusa `nome`, `unidade` ou `custoUnitario` no mesmo corpo.
- Totais do rascunho passam por `calcularLinhasPropostaTolerante` (item sem preco soma zero); `gerar` continua barrando preco zero antes (`PRECO_SEM_VALOR`).
- `PATCH` de item aceita `custoUnitario` e `unidade`. Com MARGEM o preco acompanha o custo; com VALOR o preco fica; item do Athos sem ajuste mantem o preco do cadastro; avulso sem ajuste segue sem preco. `NENHUM` limpa o ajuste. Custo zerado com MARGEM responde 422.
- `AjusteItemDto` sem PERCENTUAL (400 pelo ValidationPipe) e `resolverAjuste` recusa o tipo se chamado fora do HTTP. Item legado PERCENTUAL e lido normalmente e, ao editar quantidade, nome ou custo, mantem o `precoUnitario` gravado e recalcula so o total da linha; so uma troca explicita de ajuste o substitui.
- `aplicarMargemEmTodos`: mesma margem sobre o custo de cada item com custo (teto no centavo, BigInt), substitui qualquer ajuste anterior, pula e devolve `pulados` (id, sequencia, nome), margem 0 nunca limpa, tudo em um unico `$transaction`. Rota `POST :id/aplicar-margem`; a antiga responde 404.
- `PropostaItemDetalhe` ganhou `avulso` e `semPreco`; com preco zero nao se chama `calcularMargem` (margem nula, `abaixoDoCusto` falso).

## Task Commits

1. **Task 1 (tracer): item avulso ponta a ponta** - `91c7bcc` (feat)
2. **Task 2: custo editavel, margem ou valor digitado, fim do PERCENTUAL na entrada** - `d8c345b` (feat)
3. **Task 3: aplicar margem em todos substitui aplicar percentual** - `8657ed3` (feat)

Tracer verificado de ponta a ponta (servico e HTTP, tsc) antes da expansao.

## Deviations from Plan

None - plan executed exactly as written. Observacoes de implementacao:

- `custoUnitario: null` no PATCH (permitido pelo `@IsOptional`) e tratado como zero.
- Testes antigos que criavam ajuste PERCENTUAL pela entrada foram migrados: leitura de legado semeado direto no fake (`semearLegado`), `NENHUM` com VALOR, e recusa do PERCENTUAL no servico; cobertura mantida ou ampliada. O teste "aplicarPercentualEmTodos troca a MARGEM" foi removido junto com o metodo.
- Mensagens de validacao do `AjusteItemDto` trocaram "percentual" por "margem".

## Premissa A10 (quem chama aplicar-percentual)

Busca textual em todo o repositorio (fora de node_modules, .next, dist e .planning): nenhum chamador externo. Restam referencias so no frontend da propria aplicacao:

- `apps/frontend/src/app/propostas/[id]/page.tsx` (`aplicarPercentual`, `POST /aplicar-percentual`) e `apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx` (prop `onAplicarPercentual`): ainda chamam a rota antiga, que agora responde 404. A migracao da tela e dos tipos e do plano de frontend (56-09); ate la o botao "Aplicar %" da tela falha.
- `apps/frontend/src/lib/propostas-rotas.ts` e `apps/frontend/scripts/checar-propostas-rotas.mjs` (plano 56-02) ja permitem `aplicar-margem` e tratam `aplicar-percentual` como removida.

## Known Stubs

None.

## Threat Flags

None. Nenhuma superficie nova alem da prevista (T-56-19 a T-56-22 mitigados e provados: preco final recusado por whitelist, PERCENTUAL recusado dos dois lados, margem em massa sem limpar nem tocar itens sem custo, limite de 200 itens no ramo avulso).

## Verification Run

- `npx jest src/modules/propostas`: 13 suites passaram (3 puladas por ambiente), 446 testes passaram, 11 pulados.
- `npx tsc -p tsconfig.json --noEmit` (backend): sem erros.
- `propostas-calc.util.test.ts` segue passando sem alteracao.

## Self-Check: PASSED

- Arquivos modificados presentes (dto, service, controller e os dois testes).
- Commits `91c7bcc`, `d8c345b` e `8657ed3` presentes no historico do branch.
