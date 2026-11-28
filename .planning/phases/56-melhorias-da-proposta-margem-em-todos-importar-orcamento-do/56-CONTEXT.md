# Phase 56: Proposta dinamica sem Athos: itens avulsos, colar lista, margem em todos e acesso sem senha - Context

**Gathered:** 2026-11-28 (revisado no mesmo dia: o usuario mudou o rumo da fase)
**Status:** Ready for planning

<domain>
## Phase Boundary

A proposta comercial da Fase 55 passa a ser montada TODA no nosso sistema, sem depender do cadastro do Athos e sem lancar
nada no Athos para emitir o PDF. Motivo (usuario, 2026-11-28): "preciso criar a proposta com alguns itens desatualizados ou
que nao tem cadastro e nao gostaria de criar no Athos antes porque ia demorar demais; precisa ser mais dinamico: colocar nome,
preco de custo, quantidade." Exemplos reais: pedido de orcamento da Secretaria Municipal de Educacao (lista de itens com
quantidade; o vendedor preenche valor e total a mao).

Entregas:
1. Item avulso (sem cadastro no Athos): nome, unidade, quantidade, custo; preco pela margem ou digitado.
2. Busca de produto do Athos continua como atalho: preenche nome, unidade, custo e preco, tudo editavel.
3. Colar lista: varios itens de uma vez (um por linha, com quantidade); depois so falta o custo de cada um.
4. "Gerar proposta" emite o PDF oficial com numeracao propria, SEM Athos. "Lancar no Athos" vira botao opcional posterior.
5. Margem em todos (tirar ajuste PERCENTUAL) - mantido do escopo anterior.
6. Propostas sem senha (como /orcamento e /status) e abrir pelo Chatwoot preenchendo o cliente - mantido.

Fora (decisao 5b do usuario): importar orcamento do Athos (perde sentido; vai para pendencias).

Decisoes D-01..D-31 da Fase 55 seguem valendo, salvo as revisadas aqui (D-01, D-05, D-07, D-11, D-17 e parte de D-31).

</domain>

<decisions>
## Implementation Decisions

### Athos na proposta (usuario: 1b)
- "Gerar proposta" NAO toca o Athos: valida, grava o snapshot do PDF, atribui o numero proprio, muda para ENVIADA e gera o
  PDF oficial. Revisa D-07 e D-17 da Fase 55.
- Numeracao propria: coluna nova Proposta.numeroProposta (Int, unica, opcional) preenchida por uma SEQUENCE do Postgres no
  momento de gerar (nunca no rascunho, para nao queimar numero). Exibicao "P-0001" (4 digitos com zeros, cresce alem disso).
  Data e hora da emissao vem do servidor (fuso America/Sao_Paulo). — **Reversibility:** costly — numero impresso em PDF
  entregue a cliente; nao pode ser renumerado depois.
- Propostas ja lancadas na Fase 55 (com idorcamentoAthos e sem numeroProposta) continuam exibindo e regenerando o PDF com o
  numero antigo do Athos; nada e renumerado.
- Botao opcional "Lancar no Athos" na proposta ja gerada (ENVIADA), uma vez so: cria o orcamento no Athos como hoje
  (mesmo fluxo de reserva/recuperacao, PROPOSTA_ESCRITA_ATIVA, caixa de ciencia). So habilita quando TODOS os itens tem
  produto do Athos e a proposta tem cliente do Athos; senao o botao explica o que falta. Guarda idorcamentoAthos como
  referencia; o PDF NAO muda (continua com o numero proprio). — **Reversibility:** costly — escreve no Athos de producao.

### Itens (usuario: 2a)
- Dois jeitos de adicionar: (a) item avulso digitado: nome (obrigatorio), unidade (opcional, padrao "UN"), quantidade,
  custo unitario; (b) buscar produto do Athos, que preenche nome, unidade, custo e preco atual (snapshot, D-12).
- PropostaItem.idproduto e nomeAthos passam a ser opcionais (null = avulso). Migration so relaxa NOT NULL e e idempotente;
  nenhum dado existente muda. — **Reversibility:** costly — mudanca de schema persistida.
- Custo e editavel em TODOS os itens (inclusive os vindos do Athos, cujo custo pode estar desatualizado). Editar o custo de
  item com ajuste MARGEM recalcula o preco; com VALOR mantem o preco.
- Preco do item avulso: margem % sobre o custo ou preco final digitado. Item do Athos sem ajuste usa o preco do cadastro.
- Item com preco final zero bloqueia "Gerar proposta" com mensagem clara dizendo quais linhas faltam preco.

### Itens nao cotados (usuario: 3b)
- Ficam fora do PDF: o vendedor simplesmente nao adiciona (ou remove) a linha. Sem status "nao cotado".

### Colar lista (usuario: 4a)
- Caixa de texto "Colar lista" na tela da proposta: um item por linha. Formatos aceitos por linha:
  "nome; quantidade", "nome; quantidade; unidade", colunas separadas por TAB (colado de planilha/PDF) e
  "quantidade nome"/"nome quantidade" quando o numero estiver no inicio ou no fim. Linhas vazias ignoradas.
- Mostra a previa (nome, quantidade, unidade) antes de confirmar; linhas que nao deu para ler aparecem marcadas para corrigir.
- Confirmar cria os itens avulsos de uma vez (uma chamada, transacao unica), sem custo e sem preco, na ordem colada.
- Limite de 200 linhas por colagem e 200 itens por proposta (422 claro, nada gravado).

### Margem em todos (mantido, pendencia tirar-ajuste-percentual)
- Remover o ajuste PERCENTUAL na tela e no DTO de entrada; ficam MARGEM (sobre o custo, D-31) e VALOR (preco final R$).
- "Aplicar % em todos" vira "Aplicar margem em todos os itens": mesma margem sobre o custo de cada item (ceil no centavo,
  BigInt); itens sem custo ficam como estao e a resposta/tela dizem quais foram pulados. Vale para avulsos e do Athos.
- Rota POST :id/aplicar-margem substitui :id/aplicar-percentual (controller, service e lista do proxy).
- Itens legados PERCENTUAL: mantem o precoUnitario gravado; ao editar outro campo recalcula so o total da linha.

### Cliente
- Cliente do Athos (busca) OU cliente digitado (nome obrigatorio; CNPJ/CPF, endereco, e-mail e telefone opcionais),
  usando os campos de sobrescrita do PDF (D-16). Gerar exige ao menos o nome do cliente. "Lancar no Athos" exige cliente
  do Athos. Revisa a regra CLIENTE_OBRIGATORIO do gerar da Fase 55.

### Acesso sem senha e Chatwoot (mantido, pendencia senha-de-propostas)
- /propostas e /propostas/<id> sem senha, como /orcamento e /status (proxy com backendFetch e INTERNAL_API_KEY, sem
  requireAdminSession, sem PasswordGate, menu visivel). Configuracoes (config GET/PATCH, templates/preview) seguem admin.
  Backend: tirar @AdminOnly da classe PropostasController e aplicar so nessas rotas. — **Reversibility:** costly.
- "Lancar no Athos" fica disponivel sem senha (aceito pelo usuario), protegido por PROPOSTA_ESCRITA_ATIVA e caixa de ciencia.
- Dentro do Chatwoot: postMessage fetch-info sugere o cliente do Athos pelo nome/documento do contato; o operador confirma
  com um clique; nunca anexa sozinho; contato so com telefone cai na busca normal. Sem bloqueio "so pelo Chatwoot".

### Decided autonomously
- [Numero] Q: "Formato do numero" → Selected: "P-0001 por sequence do Postgres, atribuido so no gerar" — nao confunde com numero do Athos.
- [Numero] Q: "Propostas antigas" → Selected: "mantem o numero do Athos, sem renumerar" — nao altera PDF ja entregue.
- [Lancar] Q: "Quando lancar no Athos" → Selected: "so depois de gerada, uma vez, botao opcional" — reusa o fluxo da Fase 55.
- [Itens] Q: "Custo do Athos desatualizado" → Selected: "custo editavel em todos os itens" — pedido do usuario.
- [Cliente] Q: "Cliente sem cadastro no Athos" → Selected: "cliente digitado via campos de sobrescrita" — mesma motivacao dos itens.
- [Colar] Q: "Separadores" → Selected: "ponto e virgula, TAB e numero no inicio ou fim" — cobre colar de planilha, PDF e WhatsApp.
- [Assinante] Q: "Assinante no gerar sem Athos" → Selected: "continua obrigatorio (D-19)" — PDF sai assinado como hoje.
- [Pos-pesquisa] Q: "Custo e margem visiveis sem senha" → Selected: "visiveis (o vendedor digita o custo; esconder quebraria a funcao); so senhaBalcao fica fora das respostas sem admin" — acesso igual a /orcamento, aceito pelo usuario.
- [Pos-pesquisa] Q: "Lancar no Athos sem senha" → Selected: "aberto, como o usuario aceitou; guardas: PROPOSTA_ESCRITA_ATIVA, caixa de ciencia, so todos os itens e cliente do Athos, uma vez" — risco aceito: quem tiver o link da proposta consegue lancar.
- [Pos-pesquisa] Q: "Busca numerica" → Selected: "digitos casam numeroProposta e idorcamentoAthos; prefixo P- casa so numeroProposta".
- [Pos-pesquisa] Q: "Data/hora de emissao" → Selected: "reusa enviadaEm (America/Sao_Paulo)".
- [Pos-pesquisa] Q: "Reserva do lancar no Athos" → Selected: "coluna lancandoAthosEm com reversao propria; nunca volta a proposta para RASCUNHO nem apaga pdfSnapshot".
- [Pos-pesquisa] Q: "Numero na sequence" → Selected: "nextval dentro do UPDATE ... WHERE status='RASCUNHO' (nao queima numero)".
- [Pos-pesquisa] Q: "Colagem de planilha com coluna ITEM" → Selected: "inteiro na primeira coluna de 4 colunas e numero do item, ignorado".
- [Pos-pesquisa] Q: "Quantidade com separador de milhar (1.000)" → Selected: "marca a linha para corrigir, nao adivinha".
- [Pos-pesquisa] Q: "Lancar a partir de qual status" → Selected: "so ENVIADA".
- [Pos-pesquisa] Q: "Codigo do item avulso no PDF" → Selected: "em branco".
- [Pos-pesquisa] Q: "Margem 0 em todos" → Selected: "preco = custo (nao limpa o ajuste)".
- [Pos-pesquisa] Q: "Caminho do PDF novo" → Selected: "propostas/P-0001/... separado do caminho antigo por numero do Athos".

### Claude's Discretion
- Layout da tela de itens (linha editavel, botao "Item avulso", modal "Colar lista", previa).
- Mensagens de erro e textos dos botoes.
- Selo visual na linha indicando item avulso x item do Athos.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- apps/backend/src/modules/propostas/propostas.service.ts: criarRascunho, adicionarItem, atualizarItem, aplicarPercentualEmTodos
  (vira aplicar margem), gerar (hoje: reserva LANCANDO -> criarOrcamentoProposta -> finalizarLancamento), recuperarLancamento, duplicar.
- propostas-calc.util.ts: calculo BigInt MARGEM/VALOR/PERCENTUAL.
- propostas-pdf.service.ts / propostas-pdf.util.ts: PDF oficial hoje exige idorcamentoAthos e athosData (linhas 156 e 301) -
  passa a usar numeroProposta + data/hora de emissao, com fallback para o numero do Athos nas antigas.
- apps/frontend/src/app/orcamento/novo/page.tsx: padrao postMessage fetch-info do Chatwoot.

### Established Patterns
- Proxy Next com lista permitida: apps/frontend/src/app/api/propostas/[[...path]]/route.ts (hoje requireAdminSession).
- @AdminOnly na classe PropostasController (propostas.controller.ts:61); PasswordGate nas paginas de /propostas.
- Migrations Prisma idempotentes validadas em Postgres descartavel; testes calc/service/HTTP e .mjs no frontend.
- Athos de producao 192.168.33.198: nunca escrever em teste; usar athos-teste 127.0.0.1:5440.

### Integration Points
- Lista de propostas: mostrar numero proprio (P-0001) e, quando houver, o numero do orcamento do Athos.
- Busca da lista por numero passa a aceitar P-0001 e numero do Athos.

</code_context>

<specifics>
## Specific Ideas

- Pedido tipico: Secretaria de Educacao manda "Solicito orcamento dos itens relacionados abaixo" com ITEM | MATERIAL |
  UNIDADE | QUANTIDADE; resposta com VALOR e TOTAL por item e total geral, carimbo e assinatura.
- Ex.: Tatame 1m x 1m 20cm, 48 un; lista de 12 brinquedos, total 4.141,24.
- "Aplicar margem em todos" como na tela de produto do Athos (custo 15,60 a 350% = 70,20).

</specifics>

<deferred>
## Deferred Ideas

- Importar orcamento do Athos para nova proposta (pendencia 2026-11-28-proposta-importar-orcamento-do-athos; tirada pela decisao 5b).
- Debito da Fase 44: SQL_LER_PRODUTOS zera custo quando imposto e NULL.
- Ler a lista direto do PDF/foto do pedido (OCR).

</deferred>
