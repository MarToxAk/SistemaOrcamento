---
phase: 261128-ffd-custo-e-margem-da-proposta
plan: 01
subsystem: propostas
tags: [propostas, custo, margem, athos, bigint, nestjs, nextjs]
requires:
  - phase: 55
    provides: modulo de propostas (util de calculo, servico, tela de montagem, snapshot de item)
provides:
  - ajuste MARGEM por item (preco = ceil-no-centavo(custo x (1 + margem/100)) em BigInt)
  - custo da proposta lido direto de produto.valorcustounitario (null quando NULL ou zero)
  - margem exibida como markup sobre o custo
  - opcao "Margem %" e coluna "Margem s/ custo" na tela de montagem
affects: [propostas, athos-orcamento-leitura, 55-CONTEXT]
tech-stack:
  added: []
  patterns:
    - "BigInt unico ceil reaproveitado (ajustarPrecoCentavos) com o custo como base na MARGEM"
    - "custo ausente = null na API; snapshot guarda 0 (sem migration)"
key-files:
  created: []
  modified:
    - apps/backend/src/modules/propostas/propostas-calc.util.ts
    - apps/backend/src/modules/propostas/propostas-calc.util.test.ts
    - apps/backend/src/modules/propostas/propostas.service.ts
    - apps/backend/src/modules/propostas/propostas.service.test.ts
    - apps/backend/src/modules/propostas/dto/propostas.dto.ts
    - apps/backend/src/modules/propostas/propostas.http.test.ts
    - apps/backend/src/modules/propostas/propostas.lancamento.test.ts
    - apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts
    - apps/backend/src/modules/integrations/athos/athos-orcamento-proposta-leitura.test.ts
    - apps/backend/src/modules/integrations/athos/athos-proposta-leitura.clone.it.test.ts
    - apps/frontend/src/app/propostas/_shared/tipos.ts
    - apps/frontend/src/app/propostas/_shared/formatadores.ts
    - apps/frontend/scripts/checar-propostas-formatadores.mjs
    - apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx
    - .planning/phases/55-proposta-comercial-atacado-e-revenda-para-orgaos-publicos/55-CONTEXT.md
key-decisions:
  - "D-12 revisado: custo = produto.valorcustounitario lido direto; NULL ou menor ou igual a zero = sem custo (null)"
  - "D-24 superada por D-12 revisado; debito da formula da Fase 44 mantido e so dela"
  - "D-27 revisado: margem exibida = markup (preco - custo) / custo; sem custo = null e sem destaque"
  - "D-31 novo: ajuste MARGEM por item, sem custo = 422, nao e desconto (D-03), sem migration"
requirements-completed: [P55-PRECO, P55-MONT]
status: complete
commits: 3
plan_head_before: 8802b4a82e31b7fd25ab7625780007dda42d8f5b
plan_head_after: b429f682df9818ba09e31c7d000e2b9707c91896
actuals:
  tokens: 16700
  tasks: 3
  commits: 3
completed: 2026-11-28
---

# Quick 261128-ffd Plan 01: Custo e margem da proposta Summary

Ajuste MARGEM por item (custo 15,60 a 350% = 70,20, ceil no centavo em BigInt), custo lido direto de `produto.valorcustounitario` do Athos e margem exibida como markup sobre o custo, com a tela de montagem oferecendo "Margem %" quando o item tem custo.

## Accomplishments

- **Tarefa 1 (tracer, backend ponta a ponta):** `parseMargemMilli` (piso exclusivo -100, teto 100000%), ramo MARGEM em `resolverPrecoUnitarioCentavos` reutilizando o ceil unico de `ajustarPrecoCentavos` com o custo como base, `CUSTO_INDISPONIVEL` para item sem custo (vira 422 `VALOR_INVALIDO` com mensagem legivel, nada gravado), `calcularMargem` como markup com `margemMilli` null sem custo, servico e DTO aceitando MARGEM, `custoUnitario` e `margemPercentual` null na resposta quando o produto nao tem custo. Provado por HTTP real (PATCH MARGEM 350 sobre custo 15,600 = preco 70,20 e margem 350,000).
- **Tarefa 2 (Athos somente leitura):** a SELECT da proposta passou a ler `p.valorcustounitario` direto (sem formula de caixa/quantidade nem impostos), mantendo `precovendaproduto(p.idproduto)` (D-01); helper `custoDoCampo` normaliza em 3 casas e devolve null para NULL, zero, negativo ou texto invalido; Fase 44 (`SQL_LER_PRODUTOS`, busca da IA, escrita) intocada. Teste de lancamento prova D-03: o item com MARGEM chega ao Athos so com `idproduto`, `quantidade`, `precoUnitario` "70.20" e `custoUnitario` "15.600".
- **Tarefa 3 (tela e decisoes):** seletor de ajuste vem de `tiposDeAjuste(item.custoUnitario)` (MARGEM so com custo), `rotuloAjuste`, `temCusto`, leitor local `lerMargem`, ajuda sob o seletor, cabecalho "Margem s/ custo", tracos para custo e margem null; 55-CONTEXT.md com D-12 e D-27 revisados, D-24 superada e D-31 novo. Nenhuma conta de preco no navegador.

## Verification

| Verificacao | Resultado |
|---|---|
| Suite completa do backend (`npm --prefix apps/backend run test -- --no-coverage`) | 134 suites passaram e 7 puladas; 2432 testes passaram, 45 pulados |
| tsc do backend | exit 0 |
| tsc do frontend | exit 0 |
| `checar-propostas-formatadores.mjs` e `checar-propostas-rotas.mjs` | exit 0, sem SKIP, 99 linhas OK (inclui temCusto, tiposDeAjuste, rotuloAjuste, formatarMargem 350,0% e 246,0%, formatarDinheiro null) |
| Guard anti-arredondamento do JS em `propostas-calc.util.ts` (linhas nao comentadas) | 0 ocorrencias |
| Guard de SQL por regiao (custo direto >= 1, COALESCE de imposto = 0, valorcustocaixa = 0 na SELECT da proposta; formula da Fase 44 = 2) | 1 / 0 / 0 / 2 |
| Guard de escopo (prisma, calc util e controller da Fase 44) | 0 arquivos alterados |
| IT de leitura no clone athos-teste (127.0.0.1:5440, somente leitura, senha inline) | 3 testes passaram; o caso de custo zero nao foi exercitado porque o clone nao tem produto vendavel com `valorcustounitario` zero (aviso por console, conforme o plano) |

## Deviations from Plan

None - plan executed exactly as written.

Observacoes sem desvio de regra:

- A mensagem de erro de intervalo de `parsePercentualMilli` agora deriva o teto do parametro (`tetoMilli / 1000n`) e continua dizendo "ate 1000" para o percentual comum.
- Nos testes de servico, a mensagem do `PropostaError` e lida por `getResponse().mensagem` (o `message` do `HttpException` e o nome da classe).
- No ciclo TDD da tarefa 1, os testes foram escritos antes da implementacao no mesmo commit (um unico commit por tarefa, como o plano determina); nao houve commits separados de RED e GREEN.

## Known Stubs

None.

## Threat Flags

None - nenhuma superficie nova: a leitura do Athos segue em transacao READ ONLY com ROLLBACK, nenhum endpoint ou schema novo, custo e margem continuam fora do PDF (suites de PDF verdes).

## Notes

- Nenhuma migration: `PropostaItem.ajusteTipo` e TEXT sem CHECK, MARGEM e so um novo valor.
- Rascunhos ja montados mantem o custo antigo (formula calculada) no snapshot ate o item ser adicionado de novo (D-09, registrado em D-12 revisado; T-ffd-07 aceito).
- Item sem custo e lancado no Athos com `custoUnitario` "0.000" (snapshot), como o contrato de escrita ja aceitava.

## Self-Check: PASSED

- Arquivos modificados existem e estao commitados (`git status` limpo antes deste SUMMARY).
- Commits: 947c377 (tarefa 1), 5163566 (tarefa 2), b429f68 (tarefa 3), todos ancestrais de HEAD.
