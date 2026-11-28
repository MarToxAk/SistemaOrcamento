---
phase: 56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do
plan: 09
subsystem: ui
tags: [nextjs, react, propostas, item-avulso, margem, tipos]

requires:
  - phase: 56-02
    provides: proxy de propostas liberando aplicar-margem (aplicar-percentual removida)
  - phase: 56-05
    provides: acesso aberto com chave interna nas rotas de propostas
  - phase: 56-06
    provides: POST itens avulso, PATCH custoUnitario e unidade, POST aplicar-margem com pulados, flags avulso e semPreco
provides:
  - Contrato de tipos do frontend da fase (item avulso, numero proprio, lancarNoAthos, pulados, analise de lista, ItemAvulsoEntrada)
  - Helpers ehItemAvulso, codigoItem, resumoPulados e linhaEstado com semPreco, cobertos pela checagem .mjs
  - ItemAvulsoForm e bloco "Item avulso" no card de adicionar item
  - TabelaItens com custo e unidade editaveis, ajuste so Nenhum/Preco final/Margem e barra "Aplicar margem em todos os itens"
affects: [56-10, 56-11, 56-12, 56-13]

actuals:
  tokens: 11700
  tasks: 2
  commits: 2

tech-stack:
  added: []
  patterns:
    - "Navegador so envia intencoes; preco, total e margem exibidos sao os do servidor (D-02)"
    - "PERCENTUAL existe so como rotulo de leitura de item legado, nunca no seletor nem no envio"
    - "Callback de operacao em massa le o corpo uma vez: detalhe vira estado, pulados voltam ao componente"

key-files:
  created:
    - apps/frontend/src/app/propostas/_componentes/item-avulso-form.tsx
  modified:
    - apps/frontend/src/app/propostas/_shared/tipos.ts
    - apps/frontend/src/app/propostas/_shared/formatadores.ts
    - apps/frontend/scripts/checar-propostas-formatadores.mjs
    - apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx
    - apps/frontend/src/app/propostas/[id]/page.tsx

key-decisions:
  - "Item legado PERCENTUAL: seletor volta a Nenhum e a tela mostra 'Percentual % (legado): N%' como texto; trocar o ajuste exige escolher Preco final ou Margem"
  - "Custo vazio no campo da tabela vale zero (limpa o custo); o servidor recusa MARGEM com custo zerado e a mensagem aparece na linha"
  - "Aria-labels e rotulos usam a sequencia do item (nao o idproduto), pois o avulso nao tem codigo"

patterns-established:
  - "linhaEstado: abaixoDoCusto (table-danger) tem prioridade sobre semPreco (table-warning)"
  - "resumoPulados aceita unknown e descarta entradas invalidas; o texto e renderizado como texto React"

requirements-completed: [P56-D1, P56-D2, P56-D3, P56-D4, P56-D5, P56-M3, P56-M5]

coverage:
  - id: D1
    description: "Formulario de item avulso envia { nome, quantidade, unidade, custoUnitario } para POST /api/propostas/:id/itens e nunca envia preco; a busca do Athos continua enviando so idproduto e quantidade"
    requirement: P56-D1
    verification:
      - kind: typecheck
        ref: "npm exec -w @orcamento/frontend -- tsc --noEmit -p tsconfig.json"
        status: pass
    human_judgment: true
  - id: D3
    description: "Custo e unidade editaveis em todos os itens, enviados ao sair do campo; preco exibido e o devolvido pelo servidor"
    requirement: P56-D3
    verification:
      - kind: typecheck
        ref: "npm exec -w @orcamento/frontend -- tsc --noEmit -p tsconfig.json"
        status: pass
    human_judgment: true
  - id: D5
    description: "tiposDeAjuste nunca oferece PERCENTUAL; rotulo legado somente leitura; nenhuma chamada da tela envia PERCENTUAL"
    requirement: P56-D5
    verification:
      - kind: unit
        ref: "apps/frontend/scripts/checar-propostas-formatadores.mjs#tiposDeAjuste e rotuloAjuste"
        status: pass
    human_judgment: false
  - id: M3
    description: "Barra 'Aplicar margem em todos os itens' envia { margem } e mostra os itens pulados em texto via resumoPulados"
    requirement: P56-M3
    verification:
      - kind: unit
        ref: "apps/frontend/scripts/checar-propostas-formatadores.mjs#resumoPulados"
        status: pass
    human_judgment: true
  - id: M5
    description: "Item sem preco destacado (table-warning) e avulso identificado; codigo e preco base ocultos para avulso; abaixoDoCusto tem prioridade"
    requirement: P56-M5
    verification:
      - kind: unit
        ref: "apps/frontend/scripts/checar-propostas-formatadores.mjs#linhaEstado semPreco, ehItemAvulso, codigoItem"
        status: pass
    human_judgment: true

duration: 25min
completed: 2026-11-28
status: complete
plan_head_before: 46e8b356c8a2da0b546c1b029870851e3350b982
plan_head_after: 621bd48bcfb2e74a53e10f257e1753c2b336e027
commits: 2
---

# Phase 56 Plan 09: Tela de itens dinamica Summary

**Item avulso pela tela, custo e unidade editaveis em todos os itens, ajuste so por preco final ou margem (PERCENTUAL virou rotulo de leitura) e "Aplicar margem em todos os itens" listando os itens pulados por falta de custo.**

## Accomplishments

- Contrato de tipos do frontend fixado em `tipos.ts`: `ItemProposta` com `avulso`, `semPreco`, `idproduto` e `nomeAthos` anulaveis; `PropostaDetalhe` e `PropostaResumo` com numero proprio; `lancarNoAthos`; novos `PuladoMargem`, `PropostaComPulados`, `LinhaAnalisada`, `AnaliseLista` e `ItemAvulsoEntrada` (usados pelos planos 10 a 13).
- `formatadores.ts`: `tiposDeAjuste` devolve `["NENHUM","VALOR"]` mais `"MARGEM"` com custo; `rotuloAjuste("PERCENTUAL")` = "Percentual % (legado)"; novos `ehItemAvulso`, `codigoItem`, `resumoPulados` ("2 itens pulados por falta de custo: linha 2 (Caneta), linha 5 (Papel A4)") e `linhaEstado` com `semPreco` (`table-warning`, `abaixoDoCusto` prioritario).
- `checar-propostas-formatadores.mjs`: casos atualizados e novos (111 linhas OK, zero falhas).
- `item-avulso-form.tsx`: nome (200), quantidade (padrao 1, ate 3 casas, 0,001 a 10.000), unidade (padrao UN, 10) e custo opcional (ate 3 casas, nao negativo); trava durante o envio, limpa e devolve o foco ao nome quando aceito, erro em texto.
- Pagina: card "Adicionar item" com dois blocos rotulados ("Buscar produto do Athos" e "Item avulso (sem cadastro no Athos)"); `adicionarAvulso` omite `unidade` e `custoUnitario` vazios; `aplicarMargem` faz POST `/aplicar-margem`, le o corpo uma vez, usa o detalhe como estado e devolve `pulados`.
- `tabela-itens.tsx`: selo Avulso/Athos, codigo "—" e preco base "—" para avulso, unidade e custo editaveis (enviam ao sair do campo quando mudaram), mensagem "Sem custo: informe o custo unitario para usar a margem.", destaque de linha sem preco, barra de margem em todos com aviso dos pulados (limpo ao editar o campo). `lerPercentual` e o ramo PERCENTUAL foram removidos.

## Task Commits

1. **Task 1 (tracer): item avulso ponta a ponta, tipos e formatadores** - `598ff62` (feat)
2. **Task 2: tabela com custo editavel, sem PERCENTUAL e com aplicar margem em todos** - `621bd48` (feat)

Tracer verificado de ponta a ponta (checagem `.mjs` e `tsc` do frontend, ambos com saida 0) antes de expandir.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Ajuste minimo de tipos em `tabela-itens.tsx` dentro da Task 1**
- **Found during:** Task 1 (tsc)
- **Issue:** Remover PERCENTUAL de `TipoAjusteTela` quebrava `tabela-itens.tsx` (estado do seletor tipado com o `ajuste.tipo` do servidor, que ainda inclui PERCENTUAL na leitura). O `tsc` e criterio de aceite da Task 1, mas o arquivo so estava na lista da Task 2.
- **Fix:** `tipoDoSeletor` (legado volta a Nenhum), remocao do ramo PERCENTUAL em `confirmarAjuste` e estreitamento de `IntencaoItem.ajuste.tipo`. A Task 2 completou o restante da tabela.
- **Files modified:** apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx
- **Commit:** 598ff62

Fora isso, o plano foi executado como escrito.

## Known Stubs

None.

## Threat Flags

None. T-56-30 mitigado (nenhum `dangerouslySetInnerHTML`; nome, unidade e pulados renderizados como texto React; `resumoPulados` so concatena texto). T-56-31 mitigado (o navegador envia so nome, quantidade, unidade, custo, margem e preco digitado; PERCENTUAL nao existe mais no envio; nenhum calculo de preco, total ou margem no cliente).

## Verification Run

- `node apps/frontend/scripts/checar-propostas-formatadores.mjs`: 111 casos OK, nenhuma falha.
- `node apps/frontend/scripts/checar-propostas-rotas.mjs`: concluida sem falha.
- `tsc --noEmit -p tsconfig.json` (frontend): sem erros.
- Sem configuracao de ESLint no frontend; sem teste de componente nesta fase. Comportamento da tela (formulario avulso, edicao de custo, barra de margem) nao foi exercitado em navegador: coberto por tipos e pelas checagens dos formatadores.

## Self-Check: PASSED

- Criado: item-avulso-form.tsx presente; modificados presentes (tipos, formatadores, .mjs, tabela, page).
- Commits `598ff62` e `621bd48` presentes no historico do branch.
