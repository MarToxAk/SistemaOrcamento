# Phase 56: Melhorias da proposta: margem em todos, importar orcamento do Athos e acesso sem senha - Context

**Gathered:** 2026-11-28
**Status:** Ready for planning

<domain>
## Phase Boundary

Tres ajustes na proposta comercial da Fase 55 (decisoes D-01..D-31 da Fase 55 seguem valendo, salvo o que for revisado aqui):
1. Tirar o ajuste "Ajuste %" (PERCENTUAL) por item e trocar "Aplicar % em todos" por "Aplicar margem em todos os itens".
2. Criar uma proposta nova (rascunho) a partir de um orcamento existente no Athos, pelo numero (idorcamento), lendo o Athos somente com SELECT.
3. Propostas sem senha, com o mesmo acesso de /orcamento e /status (inclui gerar e lancar no Athos); Configuracoes continua com senha. Abrir dentro do Chatwoot preenchendo o cliente pela conversa.

Fontes: pendencias .planning/todos/pending/2026-11-28-proposta-tirar-ajuste-percentual.md, 2026-11-28-proposta-importar-orcamento-do-athos.md, 2026-11-28-senha-de-propostas-para-funcionario.md (decisao final do usuario ja registrada nelas). PR #87 (ajuste MARGEM) ja mergeado na main em 2026-11-28.

</domain>

<decisions>
## Implementation Decisions

### Margem em todos (decidido pelo usuario em 2026-11-28, pendencia tirar-ajuste-percentual)
- Remover o tipo de ajuste PERCENTUAL por item na tela e no DTO de entrada; ficam MARGEM (margem % sobre o custo, D-31 da Fase 55) e VALOR (preco unitario final em R$).
- "Aplicar % em todos os itens" vira "Aplicar margem em todos os itens": aplica a mesma margem sobre o custo de cada item (ceil no centavo por item, BigInt); itens sem custo ficam como estao e a resposta e a tela dizem quais foram pulados.
- Isto revisa D-11 da Fase 55 (aplicar % em todos) e a frase de D-31 que dizia que "Aplicar % em todos" ficava inalterado.

### Importar orcamento do Athos
- Preco base de cada item importado = preco ATUAL do cadastro (precovendaproduto(idproduto)), igual a adicionar item (D-01 da Fase 55); o valoritem do orcamento original NAO e usado.
- Desconto do orcamento original e ignorado (preco cheio do cadastro); o ajuste de preco e feito depois por margem ou valor. Coerente com D-03 da Fase 55 (proposta nao tem desconto).
- Do orcamento original vem: os produtos (idproduto) e as quantidades, e o cliente (idcliente) quando houver.
- Guardar o numero do orcamento de origem na proposta: coluna nova idorcamentoOrigem (Int, opcional) em Proposta, com migration so aditiva e idempotente; mostrar na tela da proposta e na lista; NAO aparece no PDF. O lancamento continua criando um orcamento NOVO no Athos (a proposta nunca altera o orcamento original). — **Reversibility:** costly — coluna persistida; propostas importadas antes de existir a coluna ficariam sem origem.
- Nunca escrever no Athos nesta leitura (so SELECT; producao em 192.168.33.198).

### Acesso sem senha (decidido pelo usuario em 2026-11-28, pendencia senha-de-propostas)
- /propostas e /propostas/<id> sem senha, com o mesmo mecanismo de /orcamento e /status: proxy do Next com backendFetch (INTERNAL_API_KEY no servidor), sem requireAdminSession; sem PasswordGate nas paginas; menu "Propostas" visivel sem senha.
- Inclui "Gerar e lancar no Athos" (aceito pelo usuario: gera sempre um orcamento, nao venda). Continua a confirmacao com caixa de ciencia + assinante e PROPOSTA_ESCRITA_ATIVA como liga/desliga.
- Configuracoes continua so com a senha de configuracoes: rotas config (GET/PATCH) e templates/preview seguem com sessao admin no proxy e @AdminOnly no backend. Backend: tirar @AdminOnly da classe PropostasController e aplicar so nessas rotas; demais rotas ficam com a chave interna global (InternalAuthGuard). — **Reversibility:** costly — muda o modelo de autorizacao das rotas de proposta (inclui uma rota que escreve no Athos de producao).
- Abrir Propostas dentro do Chatwoot e preencher o cliente pela conversa (postMessage fetch-info, como /orcamento/novo) ENTRA nesta fase. O fetch-info so preenche dados; nao e autenticacao.

### Decided autonomously
- [Margem] Q: "Rota de aplicar em todos" → Selected: "POST :id/aplicar-margem substitui :id/aplicar-percentual (controller, service e lista permitida do proxy)" — so o frontend do proprio sistema chama a rota.
- [Margem] Q: "Limites da margem" → Selected: "mesmas regras do D-31 (maior que -100%, teto 100000%, ceil BigInt)" — regra local do util de calculo.
- [Margem] Q: "Itens ja salvos com PERCENTUAL" → Selected: "mantem o preco gravado; o tipo legado e so lido (exibido), nunca recalculado; o DTO de entrada nao aceita mais PERCENTUAL" — ajusteTipo e texto livre, sem migracao.
- [Importar] Q: "Onde importar" → Selected: "so como NOVA proposta (rascunho novo), nao dentro de uma existente" — botao e rota novos, faceis de estender.
- [Importar] Q: "Custo e nome dos itens" → Selected: "do cadastro atual do produto (D-12), o mesmo caminho de adicionar item" — reusa adicionarItem.
- [Importar] Q: "Cliente" → Selected: "usa o idcliente do orcamento quando houver; sem cliente o rascunho fica sem cliente (D-15)" — campo editavel depois.
- [Importar] Q: "Orcamento cancelado ou ja vendido" → Selected: "importa mesmo assim com aviso do status; orcamento inexistente = 404 claro" — so leitura, nada gravado no Athos.
- [Pos-pesquisa] Q: "Bloqueio de UI so-pelo-Chatwoot em /propostas" → Selected: "nao; /propostas abre fora do Chatwoot como /status, e dentro do Chatwoot preenche o cliente" — so muda a pagina.
- [Pos-pesquisa] Q: "Itens legados PERCENTUAL ao editar outro campo" → Selected: "manter o precoUnitario gravado e recalcular so o total da linha (quantidade x preco)" — regra local do service.
- [Pos-pesquisa] Q: "duplicar copia idorcamentoOrigem" → Selected: "sim" — uma linha no duplicar.
- [Pos-pesquisa] Q: "Reimportar o mesmo orcamento" → Selected: "permitido, com aviso; sem indice unico" — sem restricao no banco.
- [Pos-pesquisa] Q: "Orcamento com mais de 200 itens" → Selected: "422 claro, nada gravado" — limite em constante.
- [Pos-pesquisa] Q: "GET /propostas/assinantes (nome/CPF do assinante) sem senha" → Selected: "fica aberto como o resto de Propostas (necessario para gerar); mesmo nivel de acesso de /orcamento" — basta reaplicar @AdminOnly na rota.

### Claude's Discretion
- Layout do botao/modal "Nova proposta a partir do orcamento do Athos" e do aviso de itens pulados.
- Produto do orcamento que nao existe mais ou nao pode ser lido: pular com aviso (nao bloquear a importacao inteira).

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- apps/backend/src/modules/propostas/propostas.service.ts: criarRascunho, adicionarItem (snapshot de preco/custo/nome), aplicarPercentualEmTodos (vira aplicar margem), resolverAjuste/recalcularItem, duplicar.
- apps/backend/src/modules/propostas/propostas-calc.util.ts: calculo BigInt com MARGEM/VALOR/PERCENTUAL (PR #87).
- apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts: buscarOrcamento(idorcamento) com SQL_LER_ORCAMENTO (leitura do orcamento + itens, Fase 44).
- apps/frontend/src/app/orcamento/novo/page.tsx: padrao postMessage fetch-info do Chatwoot.
- apps/frontend/src/lib/backend-client.ts (backendFetch) usado por /orcamento e /status.

### Established Patterns
- Proxy do Next com lista permitida de rotas: apps/frontend/src/app/api/propostas/[[...path]]/route.ts (hoje exige requireAdminSession).
- @AdminOnly na classe PropostasController (apps/backend/src/modules/propostas/propostas.controller.ts:61).
- PasswordGate em apps/frontend/src/app/propostas/page.tsx e [id]/page.tsx.
- Migrations Prisma aditivas e idempotentes, validadas em Postgres descartavel (padrao da Fase 55).
- Testes: calc, service, HTTP (propostas.http.test.ts), formatadores .mjs no frontend.

### Integration Points
- Lista e tela da proposta (frontend) para mostrar idorcamentoOrigem.
- Menu/admin-shell para mostrar "Propostas" sem senha.

</code_context>

<specifics>
## Specific Ideas

- O usuario quer entregar Propostas ao funcionario sem senha, como /orcamento e /status, e poder abrir pelo Chatwoot.
- "Aplicar margem em todos" deve funcionar como a tela de produto do Athos (custo 15,60 a 350% = 70,20).

</specifics>

<deferred>
## Deferred Ideas

- Debito da Fase 44: SQL_LER_PRODUTOS zera custo quando imposto e NULL (fase propria).

</deferred>
