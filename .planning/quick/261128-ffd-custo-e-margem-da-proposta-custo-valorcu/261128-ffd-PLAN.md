---
phase: 261128-ffd-custo-e-margem-da-proposta
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/backend/src/modules/propostas/propostas-calc.util.ts
  - apps/backend/src/modules/propostas/propostas-calc.util.test.ts
  - apps/backend/src/modules/propostas/propostas.service.ts
  - apps/backend/src/modules/propostas/propostas.service.test.ts
  - apps/backend/src/modules/propostas/dto/propostas.dto.ts
  - apps/backend/src/modules/propostas/propostas.http.test.ts
  - apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts
  - apps/backend/src/modules/integrations/athos/athos-orcamento-proposta-leitura.test.ts
  - apps/backend/src/modules/integrations/athos/athos-proposta-leitura.clone.it.test.ts
  - apps/backend/src/modules/propostas/propostas.lancamento.test.ts
  - apps/frontend/src/app/propostas/_shared/tipos.ts
  - apps/frontend/src/app/propostas/_shared/formatadores.ts
  - apps/frontend/scripts/checar-propostas-formatadores.mjs
  - apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx
  - .planning/phases/55-proposta-comercial-atacado-e-revenda-para-orgaos-publicos/55-CONTEXT.md
autonomous: true
requirements: [P55-PRECO, P55-MONT]

estimate:
  tokens: 60000
  raw_tokens: 60000
  tasks: 3
  confidence: low

must_haves:
  truths:
    - "O custo unitario do item da proposta e o campo valorcustounitario do produto no Athos (Custo unit. da tela de produto), lido direto; NULL ou menor ou igual a zero = sem custo (custoUnitario null na API); a formula caixa/quantidade + impostos deixa de ser usada na proposta, e o SQL e o comportamento da Fase 44 ficam intocados (D-12 revisado, D-24 superada)."
    - "O preco base continua precovendaproduto(idproduto) (D-01). Existe o ajuste MARGEM por item: o usuario digita a margem % e o preco unitario final e ceil-no-centavo(custo x (1 + margem/100)) em BigInt, igual a tela de produto do Athos (custo 15,60 a 350% = 70,20); 0% = custo; margem negativa so vale se o resultado for maior que zero (maior que -100%)."
    - "MARGEM em item sem custo responde 422 (PropostaError VALOR_INVALIDO, mensagem legivel) e nada e gravado; PERCENTUAL, VALOR (preco final) e 'aplicar % em todos' continuam funcionando como antes (D-02, D-02a, D-11)."
    - "Ajuste nunca e desconto (D-03): o item com MARGEM chega ao Athos com o preco final e sem campo de desconto ou ajuste; o contrato de escrita do Athos nao muda."
    - "A margem exibida na montagem e markup sobre o custo (preco - custo) / custo, igual ao conceito de margemvenda do Athos (D-27 revisado); sem custo a margem e null (tela mostra traco) e nao ha destaque; abaixoDoCusto (preco < custo, D-13) continua destacando a linha sem bloquear."
    - "Custo e margem nunca aparecem no PDF (D-12, D-22): a lista branca do contexto do PDF nao muda e os testes do PDF seguem verdes."
    - "A tela de montagem oferece a opcao 'Margem %' no seletor de ajuste (habilitada so quando o item tem custo); nenhuma conta de preco e feita no navegador (D-02)."
    - "Nao ha mudanca de schema: PropostaItem.ajusteTipo e coluna TEXT sem CHECK (migration 20261128130000), entao MARGEM e so um novo valor de texto; nenhuma migration nova."
  artifacts:
    - path: "apps/backend/src/modules/propostas/propostas-calc.util.ts"
      provides: "parseMargemMilli, ramo MARGEM em resolverPrecoUnitarioCentavos (custoMilli), calcularMargem como markup com margem null sem custo"
      contains: "MARGEM"
    - path: "apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts"
      provides: "leitura direta de produto.valorcustounitario para a proposta, custoUnitario string|null"
      contains: "p.valorcustounitario"
    - path: "apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx"
      provides: "opcao Margem % no seletor de ajuste, margem s/ custo, custo e margem com traco quando nao ha custo"
      contains: "MARGEM"
  key_links:
    - from: "apps/backend/src/modules/propostas/propostas.service.ts"
      to: "apps/backend/src/modules/propostas/propostas-calc.util.ts"
      via: "recalcularItem chama calcularItemProposta com o custoMilli do snapshot; o ramo MARGEM resolve o preco a partir do custo"
      pattern: "calcularItemProposta"
    - from: "apps/backend/src/modules/propostas/propostas.service.ts"
      to: "apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts"
      via: "adicionarItem grava o snapshot de custo vindo de obterProdutoProposta (custoUnitario null vira 0 no snapshot e null na resposta)"
      pattern: "obterProdutoProposta"
    - from: "apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx"
      to: "apps/frontend/src/app/propostas/_shared/formatadores.ts"
      via: "tiposDeAjuste, rotuloAjuste e temCusto decidem as opcoes do seletor; formatarMargem e formatarDinheiro mostram traco para null"
      pattern: "tiposDeAjuste"
---

<objective>
Seguimento da Fase 55 (pedido do usuario em 2026-11-28): custo e margem da proposta comercial.

1. Custo unitario do item = campo `valorcustounitario` do produto no Athos, lido direto no lugar da formula calculada (D-12 revisado, D-24 superada). NULL ou 0 = sem custo (null). Fase 44 intocada.
2. Preco base continua `precovendaproduto` (D-01).
3. Novo ajuste por item MARGEM: preco final = ceil-no-centavo(custo x (1 + margem/100)) em BigInt, regra da tela de produto do Athos (15,60 a 350% = 70,20). Sem custo: 422. PERCENTUAL, VALOR e "aplicar % em todos" inalterados. Ajuste nunca e desconto (D-03).
4. Margem exibida vira markup sobre o custo (preco - custo) / custo (D-27 revisado); destaque abaixoDoCusto (D-13) mantido; custo e margem nunca no PDF.
5. Frontend: opcao "Margem %" no seletor de ajuste, formatadores e checagem .mjs.
6. Testes: golden da conta, servico, HTTP, leitura do custo (pg mockado); suite completa verde; tsc do backend e do frontend limpos.

Purpose: o operador monta a proposta partindo do custo real do cadastro e define o preco pela margem, como na tela de produto do Athos, vendo a margem como o Athos a mostra.
Output: util de calculo, servico e DTO de propostas; leitura de custo do Athos; tela de itens; decisoes D-12, D-24, D-27 revisadas e D-31 no 55-CONTEXT.md.

Tracer: a primeira tarefa percorre um caminho so, de ponta a ponta no backend: PATCH HTTP de MARGEM 350 sobre custo 15,600 -> servico -> util BigInt -> Prisma em memoria -> resposta com preco 70,20 e margem 350,000. A troca da fonte do custo (SQL do Athos) e a tela expandem a partir dele.

Sobre o tamanho: a tarefa 1 toca 6 arquivos porque a mudanca de semantica da margem quebra expectativas de 2 testes existentes (servico e HTTP) que precisam ser corrigidas no mesmo commit; as edicoes em dto e http.test sao pequenas.
</objective>

<execution_context>
@~/.claude/gsd-core/workflows/execute-plan.md
@~/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@CLAUDE.md
@.planning/phases/55-proposta-comercial-atacado-e-revenda-para-orgaos-publicos/55-CONTEXT.md
@.planning/phases/55-proposta-comercial-atacado-e-revenda-para-orgaos-publicos/55-01-SUMMARY.md
@.planning/phases/55-proposta-comercial-atacado-e-revenda-para-orgaos-publicos/55-03-SUMMARY.md
@.planning/phases/55-proposta-comercial-atacado-e-revenda-para-orgaos-publicos/55-06-SUMMARY.md
@.planning/phases/55-proposta-comercial-atacado-e-revenda-para-orgaos-publicos/55-14-SUMMARY.md
@.planning/phases/55-proposta-comercial-atacado-e-revenda-para-orgaos-publicos/referencia/athos-cadastro-produto.md
@apps/backend/src/modules/propostas/propostas-calc.util.ts
@apps/backend/src/modules/propostas/propostas.service.ts
@apps/backend/src/modules/propostas/dto/propostas.dto.ts
@apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts
@apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx
@apps/frontend/src/app/propostas/_shared/formatadores.ts
@.claude/skills/bom-custo-design/SKILL.md

Fatos ja verificados no planejamento (nao reverificar):
- `produto.valorcustounitario` no clone athos-teste e `numeric(9,3)` (mesma escala do snapshot `PropostaItem.custoUnitario`, Decimal(12,3)); nao ha NULL entre produtos ativos, ha 2 com zero, 2408 com valor positivo.
- `PropostaItem.ajusteTipo` e TEXT sem CHECK; `ajusteValor` e Decimal(12,3). Sem migration.
- `ajustarPrecoCentavos(base, pct)` ja calcula o ceil unico em BigInt `(base x (100000 + pct) + 999999) / 1000000` com base em milesimos; para MARGEM a base e o custo.
- `converterErroCalculo` (propostas.service.ts) ja converte `CalcPropostaError` em `PropostaError` 422 VALOR_INVALIDO usando a mensagem do util (so LIMITE_ITENS mantem codigo proprio); nao precisa de codigo novo em propostas.errors.ts.
- Comandos validados no HEAD 203098d: `npm --prefix apps/backend exec -- tsc -p apps/backend/tsconfig.json --noEmit` (exit 0), `npm exec -w @orcamento/frontend -- tsc --noEmit -p tsconfig.json` (exit 0), `node apps/frontend/scripts/checar-propostas-formatadores.mjs` (exit 0). Backend: `npm --prefix apps/backend run test -- src/modules/propostas src/modules/integrations/athos/athos-orcamento-proposta-leitura.test.ts --no-coverage` = 10 suites passadas e 2 puladas, 273 testes.
- Nunca escrever no Athos de producao. O clone (127.0.0.1:5440, container athos-teste) pode ser lido, somente leitura, com a senha digitada inline no comando (ver memory/athos_postgres_9_0_5.md); nunca gravar a senha em arquivo.

Valores dourados (calculados em BigInt no planejamento; usar como esperado nos testes):
- Preco por MARGEM, custo em milesimos x margem: 15600 x 350 = 7020 centavos (70,20); 15600 x -50 = 780; 15600 x -10 = 1404; 1234 x 10 = 136 (1,3574 sobe para 1,36); 1234 x 0 = 124 (1,234 sobe para 1,24); 1500 x 0 = 150; 3500 x 10 = 385 (armadilha de float: 3,5 x 1,1 em float da 3,8500000000000005 e o ceil ingenuo daria 386); 10 x -99.999 = 1 centavo; margem -100 e recusada; 100000.001 e recusada (teto 100000).
- Markup (preco em centavos, custo em milesimos) em milesimos de percentual: (385, 1283) = 200078; (290, 3000) = -3333; (385, 3850) = 0; (7020, 15600) = 350000; (346, 1000) = 246000; (136, 1234) = 10211; custo 0 = margem null e abaixoDoCusto falso.
</context>

<tasks>

<task type="tracer" tdd="true">
  <name>Task 1: Tracer - ajuste MARGEM e margem markup de ponta a ponta no backend (util, servico, DTO, HTTP)</name>
  <read_first>
    - apps/backend/src/modules/propostas/propostas-calc.util.ts (parsePercentualMilli, ajustarPrecoCentavos, resolverPrecoUnitarioCentavos, calcularMargem, calcularItemProposta)
    - apps/backend/src/modules/propostas/propostas-calc.util.test.ts (padrao de testes e helper codigoDe)
    - apps/backend/src/modules/propostas/propostas.service.ts (ajusteArmazenado, itemParaDetalhe, resolverAjuste, recalcularItem, atualizarItem, converterErroCalculo, adicionarItem)
    - apps/backend/src/modules/propostas/propostas.service.test.ts e propostas.http.test.ts (helpers comItem, esperarErro, chamar; o fake de Prisma em __fixtures__/prisma-proposta.fake.ts)
    - apps/backend/src/modules/propostas/dto/propostas.dto.ts (AjusteItemDto)
    - .planning/phases/55-proposta-comercial-atacado-e-revenda-para-orgaos-publicos/55-CONTEXT.md (D-02, D-02a, D-03, D-11, D-13, D-23, D-27)
  </read_first>
  <files>apps/backend/src/modules/propostas/propostas-calc.util.ts, apps/backend/src/modules/propostas/propostas-calc.util.test.ts, apps/backend/src/modules/propostas/propostas.service.ts, apps/backend/src/modules/propostas/propostas.service.test.ts, apps/backend/src/modules/propostas/dto/propostas.dto.ts, apps/backend/src/modules/propostas/propostas.http.test.ts</files>
  <behavior>
    - Util: custo 15600 milesimos x MARGEM 350 = 7020 centavos; 1234 x 10 = 136; 1234 x 0 = 124; 1500 x 0 = 150; 3500 x 10 = 385 (anti-float); 15600 x -50 = 780; 10 x -99.999 = 1; margem -100 e acima de 100000 recusadas (PERCENTUAL_INVALIDO); MARGEM sem custo (ausente ou 0) lanca CUSTO_INDISPONIVEL; PERCENTUAL e VALOR inalterados.
    - Margem markup: (385c, 1283) = 200078; (290c, 3000) = -3333 com abaixoDoCusto; (385c, 3850) = 0 sem destaque; (7020c, 15600) = 350000; custo 0 = margem null e sem destaque.
    - Servico: MARGEM 350 sobre custo "15.600" = preco "70.20", ajuste { tipo MARGEM, valor "350.000" }, margemPercentual "350.000"; sem custo = 422 VALOR_INVALIDO e nada gravado; NENHUM e "aplicar % em todos" substituem o ajuste MARGEM; editar quantidade preserva o ajuste.
    - HTTP: PATCH com MARGEM aceito (200); tipo desconhecido ou valor -100 = 400; margem na resposta e markup (3,46 sobre custo 1,000 = "246.000").
  </behavior>
  <action>
1. `propostas-calc.util.ts`. (a) Ampliar `AjustePreco.tipo` com "MARGEM" (valor = margem em percentual sobre o custo) e `CalcPropostaCodigo` com "CUSTO_INDISPONIVEL". (b) Extrair o corpo de `parsePercentualMilli` para uma funcao interna parametrizada pelo teto (em milesimos de percentual), mantendo `parsePercentualMilli` identica em intervalo (maior que -100 e ate 1000) e em mensagens (a mensagem do intervalo passa a derivar o teto do parametro e continua dizendo "ate 1000" para o percentual); exportar `parseMargemMilli` com o mesmo piso exclusivo de -100 e teto de 100000 por cento (100000000 milesimos), porque markup sobre custo baixo passa de 1000% facilmente. A rejeicao de mais de 3 casas e de formato continua igual. (c) `resolverPrecoUnitarioCentavos` passa a aceitar `custoMilli?: bigint` na entrada; no ramo MARGEM, custo ausente ou menor ou igual a zero lanca `CalcPropostaError("CUSTO_INDISPONIVEL", ...)` com mensagem legivel em portugues dizendo que o produto nao tem custo cadastrado no Athos (Custo unit. zerado) e que o usuario deve escolher outro tipo de ajuste; com custo, o preco e `ajustarPrecoCentavos(custoMilli, parseMargemMilli(valor))` (mesmo ceil unico em BigInt, agora com o custo como base: atualizar o comentario da funcao para dizer que a base e o preco-base no PERCENTUAL e o custo na MARGEM). O guard final de resultado menor ou igual a zero continua valendo. (d) `calcularMargem` vira markup (D-27 revisado): `margemMilli = (precoMilli - custoMilli) x 100000 / custoMilli`, half-up afastando de zero tambem para negativo (mesma tecnica de hoje, com o custo como divisor); com `custoMilli` menor ou igual a zero devolve `{ margemMilli: null, abaixoDoCusto: false }`; `abaixoDoCusto` continua verdadeiro so quando preco < custo (D-13); tipo de retorno `margemMilli: bigint | null`; atualizar o comentario do cabecalho da funcao. (e) `calcularItemProposta` repassa `custoMilli` ao resolver e devolve `margemMilli: bigint | null`. Nenhuma funcao de arredondamento do JS: so BigInt (D-23).
2. `propostas.service.ts`. `PropostaItemDetalhe`: `ajuste.tipo` ganha "MARGEM"; `custoUnitario` e `margemPercentual` passam a `string | null` (null = sem custo; o snapshot guarda 0), com comentarios atualizados (margemPercentual e markup). `ajusteArmazenado`: ramo MARGEM normalizando o valor por `parseMargemMilli` + `milliParaTexto`. `itemParaDetalhe`: custo maior que zero devolve `custoUnitario` em texto de 3 casas e a margem de `calcularMargem`; sem custo devolve `custoUnitario: null`, `margemPercentual: null`, `abaixoDoCusto: false`. `resolverAjuste`: aceita MARGEM (valor normalizado por `parseMargemMilli`) com o tipo de retorno e do parametro derivados de `AjustePreco["tipo"]`. `recalcularItem` ja passa o `custoMilli` do snapshot: confirmar que MARGEM sem custo falha ali, ANTES da transacao, para nada ser gravado (a falha vira 422 VALOR_INVALIDO por `converterErroCalculo`, com a mensagem do util). Nao alterar `aplicarPercentualEmTodos` (continua substituindo qualquer ajuste, inclusive MARGEM, por PERCENTUAL, D-11), `duplicar` e `gerar` (copiam o preco final ja calculado; D-03 e D-09 preservados) nem propostas.errors.ts.
3. `dto/propostas.dto.ts`: `AjusteItemDto.tipo` aceita "MARGEM" (IsIn e tipo TS) e o comentario da classe descreve MARGEM como margem % sobre o custo, maior que -100 (o teto de 100000 e aplicado no util). Os limites de `valor` (Min -99.999, Max 1000000, ate 3 casas) nao mudam.
4. Testes (escrever primeiro, ver falhar, depois implementar). `propostas-calc.util.test.ts`: casos dourados do bloco Valores dourados do contexto para `resolverPrecoUnitarioCentavos` com MARGEM (incluindo a armadilha de float 3500 x 10 = 385, 0% = custo com sobe-centavo, margem negativa, -100 e 100000.001 recusadas com PERCENTUAL_INVALIDO, custo ausente e custo 0 com CUSTO_INDISPONIVEL), `parseMargemMilli` (aceita 350, "350.000", 100000; recusa -100, 100000.001, 4 casas, texto) e reescrever o bloco de `calcularMargem` para markup com os valores dourados (substituindo os 4 casos de margem liquida, inclusive o de custo zero, que passa a ser margem null) e o de `calcularItemProposta` (margemMilli 200078 no caso 385c/1283). `propostas.service.test.ts`: corrigir a expectativa de margem do caso "VALOR 2.90 com custo 3.000" para "-3.333" e adicionar casos de MARGEM (350 sobre custo 15.600 = "70.20" com total "70.20", quantidade 3 = total "210.60", ajuste persistido como MARGEM e "350.000"; ceil 1.234 a 10% = "1.36"; 0% = custo "1.50" com margem "0.000"; margem -10 sobre 15.600 = "14.04", abaixoDoCusto verdadeiro, margemPercentual "-10.000"; produto sem custo ("0.000") = item com custoUnitario null e margemPercentual null, MARGEM responde 422 VALOR_INVALIDO e o item fica como estava; margens invalidas -100, 10.5555 e 100000.001 respondem 422 sem gravar; NENHUM limpa o ajuste; aplicarPercentualEmTodos troca MARGEM por PERCENTUAL; editar quantidade preserva a MARGEM e recalcula o total; markup do item sem ajuste com preco 3.500 e custo 1.000 = "250.000"). `propostas.http.test.ts`: corrigir a expectativa do caso de criacao ("71.098" vira "246.000") e adicionar: PATCH MARGEM 350 sobre produto de custo "15.600" devolve 200 com precoUnitario "70.20", totalLinha "70.20", ajuste { tipo "MARGEM", valor "350.000" }, margemPercentual "350.000", abaixoDoCusto false e o GET seguinte igual ao PATCH; produto com custoUnitario null: item com custoUnitario null e margemPercentual null, PATCH MARGEM = 422 com codigo "VALOR_INVALIDO" e mensagem citando custo, e o GET mostra ajuste null; tipo "MARKUP" e valor -100 = 400 pelo ValidationPipe real.
  </action>
  <verify>
    <automated>npm --prefix apps/backend run test -- src/modules/propostas --no-coverage && npm --prefix apps/backend exec -- tsc -p apps/backend/tsconfig.json --noEmit && grep -v '^\s*\(//\|\*\|/\*\)' apps/backend/src/modules/propostas/propostas-calc.util.ts | grep -c 'Math\.' | grep -qx 0</automated>
    <fails_when>jest exits non-zero or prints a "Tests:" line with "failed", or any "error TS" line from tsc, or the non-comment lines of propostas-calc.util.ts contain a JS rounding call (count not 0) [HEAD=0 EXPECT==0, invariant guard of D-23]</fails_when>
  </verify>
  <acceptance_criteria>
    - Todas as suites de src/modules/propostas passam (inclusive propostas-pdf*.test.ts: custo e margem seguem fora do PDF) e o tsc do backend sai com exit 0.
    - `grep -c "MARGEM" apps/backend/src/modules/propostas/propostas-calc.util.ts` retorna pelo menos 3 [HEAD=0 EXPECT>=3].
    - `grep -c "MARGEM" apps/backend/src/modules/propostas/dto/propostas.dto.ts` retorna pelo menos 2 [HEAD=0 EXPECT>=2].
    - `grep -c "parseMargemMilli" apps/backend/src/modules/propostas/propostas.service.ts` retorna pelo menos 2 [HEAD=0 EXPECT>=2].
    - O preco 70,20 (15,60 a 350%) e o markup 350,000 sao provados por teste de util e por teste HTTP; MARGEM sem custo e provada 422 por teste de servico e por teste HTTP.
  </acceptance_criteria>
  <done>PATCH de MARGEM 350 sobre custo 15,600 devolve preco 70,20 e margem 350,000 por HTTP; sem custo devolve 422 sem gravar; a margem exibida e markup sobre o custo; PERCENTUAL, VALOR e aplicar % em todos seguem verdes.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Custo direto de produto.valorcustounitario na leitura da proposta (Athos somente leitura) e prova do preco final no lancamento</name>
  <read_first>
    - apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts (SQL_PROPOSTA_PRODUTOS_SELECT e o comentario acima dele, ProdutoPropostaResultado, mapearProdutoProposta, imports de paraMilli, milliParaTexto e CalcOrcamentoError)
    - apps/backend/src/modules/integrations/athos/athos-orcamento-proposta-leitura.test.ts (mock de pg e helpers linha, prepararPg, selectEmitido)
    - apps/backend/src/modules/integrations/athos/athos-proposta-leitura.clone.it.test.ts (IT de leitura no clone, trava dupla 127.0.0.1:5440)
    - apps/backend/src/modules/propostas/propostas.lancamento.test.ts (bloco "entrada enviada ao Athos (D-04)", helpers propostaPronta e produto)
    - .planning/phases/55-proposta-comercial-atacado-e-revenda-para-orgaos-publicos/55-CONTEXT.md (D-01, D-03, D-12, D-24, D-30)
  </read_first>
  <files>apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts, apps/backend/src/modules/integrations/athos/athos-orcamento-proposta-leitura.test.ts, apps/backend/src/modules/integrations/athos/athos-proposta-leitura.clone.it.test.ts, apps/backend/src/modules/propostas/propostas.lancamento.test.ts</files>
  <behavior>
    - A SELECT da proposta traz a coluna produto.valorcustounitario direto (sem formula de caixa/quantidade, sem impostos, sem COALESCE de custo) e mantem precovendaproduto(p.idproduto) como preco base (D-01).
    - "15.600" = "15.600"; "15.6" = "15.600"; "0.001" = "0.001"; null, "0.000", "0", "-1.000" e texto nao numerico = null (sem custo).
    - O item com MARGEM lancado chega a criarOrcamentoProposta com precoUnitario "70.20", custoUnitario "15.600" e somente os 4 campos permitidos (D-03: sem desconto nem ajuste).
  </behavior>
  <action>
1. `athos-orcamento.service.ts`: em `SQL_PROPOSTA_PRODUTOS_SELECT` substituir a expressao de custo calculado (formula de caixa/quantidade com COALESCE por termo da D-24 original) pela coluna `p.valorcustounitario` (Custo unit. da tela de produto do Athos, numeric(9,3)); manter todas as outras colunas, JOINs, filtros e `precovendaproduto(p.idproduto)`; somente parametros `$n`, compativel com PostgreSQL 9.0.5; reescrever o comentario acima da constante dizendo que o custo e o campo valorcustounitario lido direto (D-12 revisado em 2026-11-28) e que a Fase 44 segue com a sua formula propria. `ProdutoPropostaResultado.custoUnitario` vira `string | null` (texto com 3 casas; null quando o campo e NULL ou menor ou igual a zero). Criar um helper de modulo (por exemplo `custoDoCampo`) usado por `mapearProdutoProposta`: null, undefined ou texto nao numerico = null; senao normalizar por `paraMilli` + `milliParaTexto` e devolver null quando o valor for menor ou igual a zero (capturar o erro tipado de conversao e devolver null). NAO alterar a busca e a SQL da Fase 44 (a constante de leitura de produtos do `criarOrcamento`, a SELECT de busca da IA, a validacao de produto da escrita da proposta) nem nenhuma funcao de escrita; a leitura continua em transacao READ ONLY com ROLLBACK, sem INSERT, UPDATE, DELETE nem COMMIT.
2. `athos-orcamento-proposta-leitura.test.ts` (escrever primeiro): o primeiro teste passa a exigir na SQL emitida `p.valorcustounitario` e `precovendaproduto(p.idproduto)`, e a NAO conter a formula antiga (nenhum COALESCE de imposto, nenhum uso de valorcustocaixa ou quantidadecaixa) nem LATERAL/FILTER/jsonb/ON CONFLICT; novo teste de mapeamento com a tabela de valores do bloco behavior (via `obterProdutoProposta` e via `buscarProdutosProposta`); o teste "preco nulo e descricaocurta nula" passa a esperar `custoUnitario` null (antes "0"); o teste de transacao somente leitura segue igual.
3. `athos-proposta-leitura.clone.it.test.ts` (so roda com ATHOS_IT_CLONE=1, trava dupla mantida, somente leitura): reescrever o cabecalho e o primeiro caso: escolher dinamicamente um produto ativo e vendavel com `valorcustounitario > 0` e `precovendaproduto(idproduto) > 0` e provar que `custoUnitario` devolvido e numericamente igual ao campo lido direto na mesma transacao de teste; adicionar um caso para produto com `valorcustounitario = 0`, quando existir no clone (escolha dinamica; sem produto assim, avisar por console e encerrar o caso), provando `custoUnitario` null; manter o caso da busca pelo id (primeira posicao e custo maior que zero). Remover a prova antiga do defeito da formula da Fase 44 (nao se aplica mais).
4. `propostas.lancamento.test.ts`: no bloco "entrada enviada ao Athos (D-04)", novo caso: proposta pronta com produto de preco "20.000" e custoUnitario "15.600", item ajustado por MARGEM 350 (via `atualizarItem`), gerar; a entrada de `criarOrcamentoProposta` traz o item com exatamente as chaves custoUnitario, idproduto, precoUnitario e quantidade, com precoUnitario "70.20" e custoUnitario "15.600", sem nenhuma chave de desconto, ajuste ou margem (D-03).
5. Se o container athos-teste estiver de pe, rodar o IT de leitura contra o clone, somente leitura, com a senha do clone digitada inline no comando (ATHOS_IT_CLONE=1, ATHOS_PG_HOST=127.0.0.1, ATHOS_PG_PORT=5440, ATHOS_PG_DB=athos, ATHOS_PG_USER=postgres, ATHOS_PG_PASS=senha-do-clone; ver memory/athos_postgres_9_0_5.md) e registrar o resultado no SUMMARY; a senha nunca entra em arquivo, commit ou plano. Se o container nao estiver de pe, registrar "IT nao executado" no SUMMARY (nao bloqueia a tarefa).
  </action>
  <verify>
    <automated>npm --prefix apps/backend run test -- src/modules/integrations/athos src/modules/propostas --no-coverage && npm --prefix apps/backend exec -- tsc -p apps/backend/tsconfig.json --noEmit && F=apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts && R=$(sed -n '/^const SQL_PROPOSTA_PRODUTOS_SELECT/,/^ WHERE p\.statusproduto/p' $F) && test "$(echo "$R" | grep -c 'p\.valorcustounitario')" -ge 1 && test "$(echo "$R" | grep -c 'COALESCE(p\.imposto')" = 0 && test "$(echo "$R" | grep -c 'p\.valorcustocaixa')" = 0 && test "$(sed -n '/^const SQL_LER_PRODUTOS = /,/FROM produto p WHERE/p' $F | grep -c 'p\.imposto + p\.ipi')" -ge 2</automated>
    <fails_when>jest exits non-zero or reports failed tests (including the Phase 44 suites in src/modules/integrations/athos), or any "error TS" line, or any of the SQL region gates fails: cost column count in the proposal SELECT region below 1 [HEAD=0 EXPECT>=1], per-term COALESCE of imposto in that region not 0 [HEAD=2 EXPECT==0], caixa cost column in that region not 0 [HEAD=2 EXPECT==0], Phase 44 SQL_LER_PRODUTOS formula count below 2 [HEAD=2 EXPECT>=2, invariant guard that Phase 44 is untouched]</fails_when>
  </verify>
  <acceptance_criteria>
    - As suites de src/modules/integrations/athos (inclusive service, calc.util, idempotencia, controller e proposta da Fase 44/55) e de src/modules/propostas passam; tsc do backend exit 0.
    - A leitura da proposta usa `p.valorcustounitario` direto, mantem `precovendaproduto(p.idproduto)` e continua em transacao READ ONLY sem escrita (o teste existente de transacao segue verde).
    - `custoUnitario` null para NULL, zero, negativo e texto invalido, provado por teste com pg mockado.
    - O item com MARGEM chega ao Athos so com preco final e custo, sem desconto (D-03), provado por teste.
  </acceptance_criteria>
  <done>O custo da proposta vem de produto.valorcustounitario lido direto; NULL ou 0 vira null; Fase 44 intocada; lancamento do item com MARGEM prova D-03.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 3: Tela - opcao "Margem %", margem s/ custo, custo e margem com traco sem custo; decisoes no CONTEXT</name>
  <read_first>
    - apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx (LinhaItem, seletor de ajuste, lerPercentual, lerPrecoFinal, cabecalho da tabela)
    - apps/frontend/src/app/propostas/_shared/formatadores.ts (lerDecimal, formatarDinheiro, formatarMargem, linhaEstado)
    - apps/frontend/src/app/propostas/_shared/tipos.ts (AjusteItem, ItemProposta, busca de produto)
    - apps/frontend/scripts/checar-propostas-formatadores.mjs (padrao caso(...) e os blocos de formatarMargem e linhaEstado)
    - .claude/skills/bom-custo-design/SKILL.md (padroes visuais; so ajuda textual e seletor, sem mudar o layout)
    - .planning/phases/55-proposta-comercial-atacado-e-revenda-para-orgaos-publicos/55-CONTEXT.md (D-02, D-12, D-13, D-24, D-27 e o fim da lista de decisoes)
  </read_first>
  <files>apps/frontend/src/app/propostas/_shared/tipos.ts, apps/frontend/src/app/propostas/_shared/formatadores.ts, apps/frontend/scripts/checar-propostas-formatadores.mjs, apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx, .planning/phases/55-proposta-comercial-atacado-e-revenda-para-orgaos-publicos/55-CONTEXT.md</files>
  <behavior>
    - formatarDinheiro(null) e formatarDinheiro(undefined) = o mesmo traco que ja devolve para texto invalido (custo ausente); formatarMargem("350.000") = "350,0%", "246.000" = "246,0%", "-3.333" = "-3,3%", null = o mesmo traco.
    - temCusto: "15.600" verdadeiro; null, undefined, "", "0", "0.000", "-1.000" e texto invalido falsos.
    - tiposDeAjuste(custo): NENHUM, PERCENTUAL, VALOR sempre; MARGEM so quando temCusto. rotuloAjuste: NENHUM, PERCENTUAL e VALOR devolvem exatamente os rotulos que o seletor ja usa hoje (com a acentuacao atual do arquivo), MARGEM devolve "Margem %"; tipo desconhecido volta como veio.
  </behavior>
  <action>
1. `tipos.ts`: `AjusteItem.tipo` ganha "MARGEM"; `ItemProposta.custoUnitario` e `margemPercentual` viram `string | null` (null = sem custo no Athos); o tipo do resultado da busca de produto que declara `custoUnitario` passa a `string | null`.
2. `formatadores.ts` (continua puro, sem imports, so sintaxe apagavel pelo type stripping: tipos por `export type`, sem enum nem namespace): `formatarDinheiro` aceita `string | null | undefined` (invalido ou ausente = traco, como ja ocorre em runtime); o comentario de `formatarMargem` passa a dizer que e markup sobre o custo (D-27 revisado); novas funcoes exportadas `temCusto(custoUnitario)` (verdadeiro so para decimal em texto maior que zero, sem ponto flutuante), `tiposDeAjuste(custoUnitario)` (lista ordenada NENHUM, PERCENTUAL, VALOR e, so com custo, MARGEM) e `rotuloAjuste(tipo)`; `linhaEstado` nao muda (a flag vem do servidor, D-13).
3. `checar-propostas-formatadores.mjs`: acrescentar casos executaveis para todos os itens do bloco behavior (formatarMargem com os novos valores, formatarDinheiro com null, temCusto, tiposDeAjuste com e sem custo garantindo que MARGEM so aparece com custo e que a ordem e fixa, rotuloAjuste inclusive tipo desconhecido); manter todos os casos existentes (linhaEstado, podeEditar etc.).
4. `tabela-itens.tsx`: `IntencaoItem.ajuste.tipo` e o tipo local do seletor ganham "MARGEM"; as opcoes do seletor vem de `tiposDeAjuste(item.custoUnitario)` com o texto de `rotuloAjuste`; novo leitor local `lerMargem` (ate 3 casas, aceita virgula, entre -99,999 e 100.000, com mensagem de erro no mesmo estilo de `lerPercentual`) usado em `confirmarAjuste` quando o tipo e MARGEM; texto de ajuda sob o seletor para MARGEM dizendo que o preco final e o custo mais a margem sobre o custo, arredondado para cima no centavo (nao e desconto); sem custo, texto discreto "Sem custo no Athos: margem indisponivel"; o cabecalho da coluna de margem passa de margem liquida para "Margem s/ custo" com `title` explicando (preco - custo) / custo; custo e margem sem valor aparecem como traco (ja vem de `formatarDinheiro` e `formatarMargem` com null); manter `linhaEstado`, `desabilitado` e a regra de que o navegador so envia intencoes (D-02). Strings da tela com a acentuacao correta do portugues, como as demais do arquivo.
5. `55-CONTEXT.md` (usar Edit, nunca reescrever o arquivo): reescrever D-12 como "revisado 2026-11-28" (custo = campo valorcustounitario do produto no Athos lido direto; NULL ou 0 = sem custo, custo e margem como traco e ajuste MARGEM indisponivel; custo e margem nunca no PDF; o custo gravado no orcamento do Athos passa a ser o do snapshot dessa fonte); marcar D-24 como superada por D-12 revisado (mantendo o debito da Fase 44 e a nota de que e so dela); reescrever D-27 como "revisado 2026-11-28" (markup sobre o custo `(preco - custo) / custo`, conceito de margemvenda do Athos, no lugar da margem liquida; sem custo = sem margem e sem destaque; abaixoDoCusto de D-13 segue valendo); acrescentar uma linha em D-02 apontando para D-31; e adicionar D-31 (2026-11-28, pedido do usuario): ajuste MARGEM por item, preco = ceil-no-centavo(custo x (1 + margem/100)) em BigInt como na tela de produto do Athos (15,60 a 350% = 70,20), sem custo = 422, margem negativa permitida desde que o resultado seja maior que zero, nao e desconto (D-03), "aplicar % em todos" (D-11) inalterado e substitui MARGEM por PERCENTUAL. Registrar tambem, em D-12, que propostas em rascunho ja montadas mantem o custo antigo do snapshot (D-09) ate o item ser adicionado de novo.
  </action>
  <verify>
    <automated>OUT=$(node apps/frontend/scripts/checar-propostas-formatadores.mjs 2>&1) && echo "$OUT" | tail -3 && ! echo "$OUT" | grep -q '^SKIP' && node apps/frontend/scripts/checar-propostas-rotas.mjs && npm exec -w @orcamento/frontend -- tsc --noEmit -p tsconfig.json && C=.planning/phases/55-proposta-comercial-atacado-e-revenda-para-orgaos-publicos/55-CONTEXT.md && test "$(grep -c 'D-31' $C)" -ge 2 && test "$(grep -c 'margem liquida igual ao Athos' $C)" = 0 && T=apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx && test "$(grep -c 'MARGEM' $T)" -ge 3 && test "$(grep -c 'tiposDeAjuste' $T)" -ge 2 && test "$(grep -c 'Margem l[^ ]*q\.' $T)" = 0</automated>
    <fails_when>non-zero exit, or output lacks OK lines (including the new temCusto, tiposDeAjuste and rotuloAjuste cases), or the output contains a line starting with "SKIP", or any tsc line "error TS", or a gate fails: D-31 count in 55-CONTEXT.md below 2 [HEAD=0 EXPECT>=2], old net-margin wording of D-27 still present [HEAD=1 EXPECT==0], MARGEM in tabela-itens.tsx below 3 [HEAD=0 EXPECT>=3], tiposDeAjuste in tabela-itens.tsx below 2 [HEAD=0 EXPECT>=2], old "Margem liq." header still present [HEAD=1 EXPECT==0]</fails_when>
  </verify>
  <acceptance_criteria>
    - Os dois scripts .mjs terminam com exit 0, sem SKIP, e o de formatadores imprime OK para os novos casos (temCusto, tiposDeAjuste sem MARGEM quando nao ha custo, rotuloAjuste, formatarMargem 350,0% e 246,0%, formatarDinheiro null).
    - tsc do frontend exit 0 sem "error TS".
    - A opcao "Margem %" so existe no seletor quando o item tem custo; custo e margem sem valor aparecem como traco; nenhuma conta de preco no navegador.
    - 55-CONTEXT.md tem D-12 e D-27 revisados, D-24 marcada como superada e D-31 novo, sem alterar nenhuma outra decisao.
    - `grep -c "dangerouslySetInnerHTML" apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx` retorna 0 [HEAD=0 EXPECT==0, invariant guard: texto da API so como texto React].
  </acceptance_criteria>
  <done>O operador escolhe "Margem %" quando ha custo, ve a margem como markup sobre o custo (ou traco sem custo), e as decisoes revisadas estao registradas no CONTEXT da Fase 55.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| navegador para API de propostas | intencao de ajuste (tipo e valor da margem) vinda do navegador; preco final e custo nunca vem dele |
| API para Athos (PostgreSQL 9.0.5 de producao) | leitura somente leitura do produto, incluindo o custo; nenhuma escrita nova nesta mudanca |
| API para PDF e para rotas publicas | custo e margem sao dados internos e nao podem sair no PDF |

## STRIDE Threat Register

Os IDs seguem a convencao do plano rapido (phase "ffd"); nao ha outro plano na pasta, entao a numeracao comeca em 01.

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-ffd-01 | Tampering | `valor` da margem enviado pelo navegador (PATCH do item) | high | mitigate | ValidationPipe com whitelist e DTO (Min/Max, ate 3 casas) mais `parseMargemMilli` no util (piso exclusivo -100, teto 100000, texto estrito); o servidor recalcula a partir do snapshot de custo e nunca aceita preco final; testes HTTP e de util cobrem -100, 4 casas e acima do teto |
| T-ffd-02 | Information Disclosure | custo e margem vazando para o PDF da proposta | high | mitigate | a lista branca de `montarContextoProposta` nao e alterada; as suites propostas-pdf*.test.ts (sentinelas de custo e margem) rodam na tarefa 1 e na verificacao final |
| T-ffd-03 | Tampering | calculo de preco por MARGEM com float ou arredondamento divergente do Athos | medium | mitigate | conta so em BigInt reutilizando o ceil unico de `ajustarPrecoCentavos`; casos dourados incluem a armadilha de float (3,50 a 10% = 3,85) e o caso do Athos (15,60 a 350% = 70,20); guard de grep contra funcoes de arredondamento do JS |
| T-ffd-04 | Tampering | leitura do Athos de producao escrever por engano ou a mudanca de SQL afetar a Fase 44 | high | mitigate | so a constante de SELECT da proposta muda; leitura segue em transacao READ ONLY com ROLLBACK (teste existente); guard de SQL da Fase 44 por regiao e suites da Fase 44 rodando na tarefa 2; nenhum teste usa o Athos real (pg mockado; IT so no clone 127.0.0.1:5440 com trava dupla) |
| T-ffd-05 | Denial of Service | MARGEM muito alta gerando preco ou total fora dos limites do banco | low | mitigate | teto de 100000% no util e `calcularLinhasProposta` recusa linha fora do limite (VALOR_FORA_DO_LIMITE); colunas Decimal(12,2) e (12,3) comportam os valores permitidos |
| T-ffd-06 | Information Disclosure | senha do clone do Athos de teste em arquivo, commit ou plano | medium | mitigate | a senha so e digitada inline no comando do IT, citada apenas por referencia a memory/athos_postgres_9_0_5.md; nenhum arquivo novo a contem |
| T-ffd-07 | Tampering | rascunhos existentes manterem custo antigo (formula calculada) e divergirem do novo | low | accept | o custo e snapshot por item (D-09); registrado em D-12 revisado; o usuario re-adiciona o item para atualizar o custo |
| T-ffd-SC | Tampering | npm/pip/cargo installs | high | accept | nenhum pacote e instalado ou atualizado neste plano; nenhuma entrada em package.json |
</threat_model>

<verification>
Rodar na raiz do repositorio, nesta ordem, ao fim das 3 tarefas:

1. Suite completa do backend: `npm --prefix apps/backend run test -- --no-coverage` fica verde (nenhum teste falhando; suites puladas sao as de clone e smoke ja puladas no HEAD).
2. tsc do backend: `npm --prefix apps/backend exec -- tsc -p apps/backend/tsconfig.json --noEmit` exit 0.
3. Frontend: `node apps/frontend/scripts/checar-propostas-formatadores.mjs && node apps/frontend/scripts/checar-propostas-rotas.mjs && npm exec -w @orcamento/frontend -- tsc --noEmit -p tsconfig.json` exit 0, sem SKIP.
4. Guard de escopo: `git diff --name-only 203098d HEAD -- apps/backend/prisma apps/backend/src/modules/integrations/athos/athos-orcamento-calc.util.ts apps/backend/src/modules/integrations/athos/athos-orcamento.controller.ts | wc -l` retorna 0 [HEAD=0 EXPECT==0, invariant guard: sem migration nem mudanca na Fase 44; 203098d e o HEAD em que o plano foi escrito].

<fails_when>qualquer teste do backend falhar, qualquer "error TS", o script de frontend imprimir SKIP ou sair com exit diferente de 0, ou o guard de escopo retornar valor diferente de 0</fails_when>
</verification>

<success_criteria>
- O custo do item vem de `valorcustounitario` do Athos (null quando NULL ou 0) e a Fase 44 continua intocada.
- Ajuste MARGEM por item: 15,60 a 350% = 70,20, ceil-no-centavo em BigInt, 0% = custo, margem negativa so com resultado maior que zero, 422 sem custo; PERCENTUAL, VALOR e "aplicar % em todos" iguais a antes; Athos continua recebendo preco final com desconto 0.
- Margem exibida e markup sobre o custo; abaixoDoCusto continua destacando; custo e margem fora do PDF.
- Tela com "Margem %" (so com custo), margem s/ custo e tracos; suite completa do backend, tsc dos dois apps e checagens .mjs verdes; CONTEXT da Fase 55 com D-12, D-24, D-27 e D-31 atualizados.
</success_criteria>

<output>
Create `.planning/quick/261128-ffd-custo-e-margem-da-proposta-custo-valorcu/261128-ffd-SUMMARY.md` when done
</output>
