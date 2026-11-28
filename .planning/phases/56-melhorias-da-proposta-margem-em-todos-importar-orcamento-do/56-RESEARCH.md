<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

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

### Claude's Discretion
- Layout da tela de itens (linha editavel, botao "Item avulso", modal "Colar lista", previa).
- Mensagens de erro e textos dos botoes.
- Selo visual na linha indicando item avulso x item do Athos.

### Deferred Ideas (OUT OF SCOPE)

## Deferred Ideas

- Importar orcamento do Athos para nova proposta (pendencia 2026-11-28-proposta-importar-orcamento-do-athos; tirada pela decisao 5b).
- Debito da Fase 44: SQL_LER_PRODUTOS zera custo quando imposto e NULL.
- Ler a lista direto do PDF/foto do pedido (OCR).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| P56-D1 | Item avulso sem cadastro: nome, unidade (padrao UN), quantidade e custo; idproduto/nomeAthos opcionais | Migration que so relaxa NOT NULL (verificada em Postgres 16, secao Migration); `AddItemPropostaDto` exige `idproduto` hoje (dto/propostas.dto.ts:70-80) e precisa ganhar o ramo avulso |
| P56-D2 | Busca Athos preenche nome, unidade, custo e preco, tudo editavel | `obterProdutoProposta` e `buscarProdutosProposta` ja devolvem descricao, unidade, custo e preco (athos-orcamento.service.ts); tela `busca-produto.tsx` ja consome `/api/propostas/produtos` |
| P56-D3 | Custo editavel em todos os itens; MARGEM recalcula preco, VALOR mantem | `UpdateItemPropostaDto` nao tem campo custo (dto:105-128); `recalcularItem` le custo do snapshot (service:604-615); precisa de custo na entrada |
| P56-D4 | Preco do avulso por margem ou digitado; item Athos sem ajuste usa cadastro | `resolverPrecoUnitarioCentavos` ja cobre MARGEM e VALOR (calc:154-184); falta o estado "sem preco" para avulso sem ajuste |
| P56-D5 | Item com preco zero bloqueia gerar, com mensagem listando linhas | `calcularLinhasProposta` rejeita preco <= 0 (calc:234-236) e `totalCentavos` propaga o erro (service:489-499): zero-preco hoje quebra adicionar/editar. Precisa de estado "sem preco" tolerado no total e bloqueio explicito em gerar |
| P56-L1 | Parser de colar lista (`;`, TAB, numero no inicio/fim), previa, linhas ilegiveis marcadas | Funcao pura nova; recomendacao: backend (fonte unica), endpoint de analise sem persistir. Ver "Architecture Patterns" e Q5-Q6 |
| P56-L2 | Confirmar cria avulsos em transacao unica; 200 linhas e 200 itens por proposta (422, nada gravado) | `MAX_LINHAS_PROPOSTA = 200` (calc:191) ja existe; `adicionarItem` checa o limite (service:503-505); lote novo com `$transaction` de array (padrao ja usado em service:545-564) |
| P56-G1 | Gerar nao chama Athos: snapshot, numero proprio, ENVIADA, PDF oficial | Hoje `gerar` exige flag (service:780) e reserva LANCANDO (service:784-797); novo fluxo local sem reserva Athos |
| P56-G2 | Numero Proposta.numeroProposta via sequence, atribuido so no gerar, exibido P-0001; antigas mantem o do Athos | Verificado em Postgres 16: `nextval` dentro do `UPDATE ... WHERE status='RASCUNHO'` nao consome numero quando nao casa linha (secao Code Examples). Sequence nao e modelada pelo Prisma: criar por SQL na migration |
| P56-G3 | Cliente do Athos ou digitado (nome obrigatorio para gerar) | `montarDadosCabecalho` ja grava `clienteOverride` sem idclienteAthos (service:462-474); `gerar` hoje exige `idclienteAthos` (service:761-767); `montarCliente` ja le override primeiro (propostas-pdf.util.ts) |
| P56-G4 | Lancar no Athos opcional, depois de gerada, uma vez, so com todos os itens e cliente Athos; PDF nao muda | Reaproveita `criarOrcamentoProposta` (athos-orcamento.service.ts:838) que exige `idproduto` por item (validarEntradaProposta); reserva nova com coluna propria (nao LANCANDO); PDF lido de `enviadaEm` e snapshot, nunca de Athos |
| P56-G5 | Lista e busca mostram/aceitam P-0001 e numero do Athos | `listar` filtra so `idorcamentoAthos` (numerico) e `clienteSnapshot` (service:1103-1112); precisa de numero proprio e de `clienteOverride` |
| P56-M1 | Margem por item sobre custo, ceil no centavo, BigInt; 15,60 a 350% = 70,20 | JA IMPLEMENTADO no util (`ajustarPrecoCentavos`, `resolverPrecoUnitarioCentavos` MARGEM); validar com teste de regressao |
| P56-M2 | Ajuste PERCENTUAL recusado na entrada; legados mantem preco gravado | DTO aceita PERCENTUAL hoje (dto:91); `ajusteArmazenado` le legado (service:216-224); falta regra "preco gravado" em editar custo/quantidade |
| P56-M3 | Aplicar margem em todos pula itens sem custo e informa quais | `aplicarPercentualEmTodos` substitui ajuste de todos (service:691-724); novo metodo com lista de pulados |
| P56-M4 | Rota POST :id/aplicar-margem substitui aplicar-percentual (controller, service, proxy) | Rota atual em controller:188-195 e allowlist `propostas-rotas.ts:43` |
| P56-M5 | Tela sem PERCENTUAL; rotulo legado so leitura | `tabela-itens.tsx` (linhas 20, 37-39, 60-65, 172-174, 341-400) e `formatadores.ts:82` oferecem PERCENTUAL |
| P56-A1 | Rotas de proposta abertas so com chave interna; config e templates/preview exigem admin | `@AdminOnly()` na classe (controller:61); `InternalAuthGuard` global (app.module.ts) ja exige `x-internal-api-key` |
| P56-A2 | Proxy: rotas abertas sem sessao; config sem sessao = 401; paginas sem PasswordGate | `route.ts` chama `requireAdminSession` para tudo; `decidirAcessoProxy` retorna 401 sem sessao (propostas-rotas.ts); `checar-propostas-rotas.mjs` testa esse comportamento (linhas 163-172) |
| P56-A3 | Chatwoot sugere cliente da conversa; operador confirma; nunca anexa sozinho | Padrao `chatwoot-dashboard-app:fetch-info` em `orcamento/novo/page.tsx` (linhas 251-257); busca `/api/athos/clientes` com `nome`/`documento` (`tomador-athos-search.tsx` 45-58) |
| P56-A4 | Builds do backend e frontend compilam; testes passam | Baseline medido nesta pesquisa: jest propostas 9 suites passando, 295 testes, 5 skipped; `checar-propostas-rotas.mjs` 101 OK; `checar-propostas-formatadores.mjs` exit 0 |
</phase_requirements>

# Phase 56: Proposta dinamica sem Athos (itens avulsos, colar lista, margem em todos, acesso sem senha) - Research

**Researched:** 2026-11-28
**Domain:** Propostas comerciais (NestJS 11 + Prisma 5 + Postgres 16 + Next.js 16 app router)
**Confidence:** HIGH para backend, schema, migration e SQL (codigo lido e SQL executado em Postgres 16 descartavel); MEDIUM para detalhes de UI (nao ha teste de componente no frontend)

## Summary

A Fase 55 ja tem quase toda a aritmetica (MARGEM, VALOR, ceil em BigInt, snapshot, reserva por compare-and-set, recuperacao pelo ref), mas esta acoplada ao Athos em tres pontos que esta fase precisa desfazer: (1) `gerar` exige `idclienteAthos`, exige a flag `PROPOSTA_ESCRITA_ATIVA` e chama `criarOrcamentoProposta` antes de emitir o PDF; (2) `PropostaItem` exige `idproduto` e `nomeAthos` (schema.prisma:685-687); (3) `obterPdf`, `montarContextoProposta` e `gerarOficial` exigem `idorcamentoAthos` e `athosData` para o PDF oficial. A tela e o proxy tambem estao presos a senha admin (`@AdminOnly()` na classe do controller, `requireAdminSession` no proxy).

A proposta recomendada e: `gerar` vira uma operacao LOCAL e atomica (uma transacao: `UPDATE "Proposta" SET status='ENVIADA', "numeroProposta"=nextval(...), "enviadaEm"=..., "pdfSnapshot"=... WHERE id=... AND status='RASCUNHO' RETURNING ...`), sem reserva LANCANDO, porque nao ha chamada externa que possa ficar ambigua. `lancarNoAthos` fica como segunda operacao, com marcador proprio (`lancandoAthosEm`) e nao com o status LANCANDO, para nao reverter a proposta para RASCUNHO por engano. A numeracao P-0001 usa a sequence do Postgres dentro do mesmo UPDATE, e foi verificada: quando a condicao nao casa, a sequence nao avanca.

Pontos que o usuario precisa decidir antes do plano (detalhes em "Open Questions"): (a) custo e margem ficam visiveis para quem abre `/propostas` sem senha, inclusive via API; (b) o significado de busca por digitos puros (numero Athos ou P-number); (c) a data/hora de emissao reusa `enviadaEm` ou ganha colunas novas; (d) o formato de planilha de 4 colunas (ITEM | MATERIAL | UNIDADE | QUANTIDADE) entra no parser ou nao.

**Primary recommendation:** dividir a fase em tres trilhas: (1) dados e numeracao (migration + gerar local + PDF por numero proprio, com testes contra Postgres real); (2) itens (avulso, lote, custo editavel, margem em todos, parser puro no backend com endpoint de analise); (3) acesso (proxy por rota, remocao de PasswordGate, sugestao Chatwoot). A trilha 1 bloqueia as outras duas para PDF e lancamento.

**Nenhuma acao em producao:** esta pesquisa nao escreveu no Athos. Todo SQL foi executado em um container Postgres 16 descartavel, removido ao final.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Numero P-0001 (sequence + atomicidade) | Database / Storage | API (gerar) | A sequence e o unico lugar que garante unicidade sem race; o servico so dispara o UPDATE |
| Gerar proposta local (snapshot, status, PDF) | API / Backend | Database | Regra de negocio e validacao ficam no servico; persistencia atomica no Postgres |
| Calculo de preco, margem e total | API / Backend (BigInt) | Browser (so exibe) | Ja e a regra da Fase 55 (D-23, D-31); o navegador nunca calcula preco |
| Parser de colar lista | API / Backend (funcao pura, testavel com jest) | Browser (mostra a previa devolvida) | Fonte unica da regra; evita duas implementacoes divergirem |
| Lancamento no Athos (one-way) | API / Backend (AthosOrcamentoService, unico ponto de escrita) | Database (reserva por coluna) | Escrita de producao so por um servico, com flag propria |
| Busca de produto Athos (atalho) | API → Athos (somente leitura) | Browser (preenche campos editaveis) | Servidor reconsulta o produto ao adicionar (D-05) |
| Busca de cliente Athos | API → Athos (somente leitura) via `/api/athos/clientes` | Browser (`TomadorAthosSearch`) | Componente e proxy ja existem |
| Acesso sem senha vs admin | Frontend Server (proxy decide sessao por rota) | API (InternalAuthGuard para todas; AdminAuthGuard so em config/templates) | Proxy e o ponto que hoje exige sessao; backend ja aceita chave interna |
| Sugestao de cliente pelo Chatwoot | Browser (postMessage + UI de confirmacao) | API (busca) | Nao ha dado sensivel do Chatwoot no servidor; operador confirma |
| PDF oficial | API / Backend (PropostasPdfService) | Storage (bucket `propostas/...`) | Renderiza de snapshot; regenera identico se o arquivo sumir |

## Standard Stack

Nenhuma biblioteca nova. A fase usa a stack ja instalada.

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| @nestjs/core | ^11.1.19 (apps/backend/package.json) | Controllers, guards, validacao | Stack do backend; `InternalAuthGuard` global ja existe |
| @prisma/client / prisma | ^5.22.0 / ^5.19.1 declarados; 5.22.0 instalado (verificado em node_modules) | ORM; `$transaction`, `$queryRaw`, `$executeRaw` | Stack do backend |
| PostgreSQL | 16 (docker-compose.yml: `postgres:16-alpine`) | Sequence, unique index, transacao | Sequence nativa resolve numeracao sem race |
| Jest + ts-jest | jest ^30.3.0 (apps/backend/package.json) | Testes de servico e util | Runner do backend (`npm --workspace @orcamento/backend run test`) |
| Next.js / React | next ^16.2.5; react 18.3.1 (apps/frontend/package.json) | Paginas e proxy `app/api` | Stack do frontend |
| Node.js (ambiente) | v22.22.1 (medido) | Checagens `.mjs` com type stripping (exige >= 22.18) | Ja usado por `checar-propostas-rotas.mjs` |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| Intl.DateTimeFormat (nativo) | Node 22 | Data/hora em America/Sao_Paulo | Emissao da proposta (verificado: ver Code Examples) |
| BigInt (nativo) | — | Aritmetica de centavos e milesimos | Ja usado em `propostas-calc.util.ts` |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Sequence do Postgres | `MAX(numeroProposta)+1` na aplicacao | Race entre duas geracoes simultaneas; descartado (CONTEXT ja decidiu sequence) |
| Sequence do Postgres | Tabela contador com `UPDATE ... RETURNING` | Tambem atomica; mais codigo; sem vantagem aqui |
| Coluna `lancandoAthosEm` | Reusar status `LANCANDO` para o lancamento de ENVIADA | Ver Pitfall 6: o `reverterReserva` volta para RASCUNHO e reabriria a proposta |

**Installation:** nenhuma.

**Version verification:** versoes lidas de `apps/backend/package.json`, `apps/frontend/package.json` e `node_modules/prisma/package.json` nesta sessao. Nenhum registro npm foi consultado porque nenhum pacote novo entra.

## Package Legitimacy Audit

Nenhum pacote externo novo e necessario nesta fase. Nao ha `npm install` previsto.

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| — | — | — | — | — | — | Nenhum pacote novo |

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

## Architecture Patterns

### Estado atual x estado alvo (verificado no codigo)

| Ponto | Hoje (Fase 55) | Alvo (Fase 56) |
|-------|----------------|----------------|
| `gerar` | exige `idclienteAthos`, flag `PROPOSTA_ESCRITA_ATIVA`, reserva LANCANDO, chama Athos | local: exige nome do cliente (Athos ou digitado), itens com preco, assinante; sem flag; sem LANCANDO |
| `obterPdf` | exige `idorcamentoAthos` (service:374) | aceita `numeroProposta` OU `idorcamentoAthos` |
| `gerarOficial` | `objectName = propostas/${numero}/...` e exige `idorcamentoAthos`+`athosData` (pdf.service:154-181) | numero proprio com prefixo distinto; data/hora da emissao |
| `montarContextoProposta` | `numero = String(idorcamentoAthos)`, data de `athosData` (pdf.util:301-306, 341) | `numero` formatado P-0001 quando houver numeroProposta; legado inalterado |
| `PropostaItem` | `idproduto` e `nomeAthos` NOT NULL | ambos nullable; avulso = null |
| Preco avulso | n/a | `precoBase` 0.000 (coluna NOT NULL mantida); `precoUnitario` 0.00 = sem preco |
| `aplicarPercentualEmTodos` | aplica PERCENTUAL a todos, `0` limpa | `aplicarMargemEmTodos`: so itens com custo, reporta pulados, `0` = preco do custo |
| `DTO AjusteItemDto` | aceita PERCENTUAL, MARGEM, VALOR, NENHUM | aceita VALOR, MARGEM, NENHUM |
| Controller | `@AdminOnly()` na classe (controller:61) | sem classe; `@AdminOnly()` so em config, templates/preview |
| Proxy | `requireAdminSession` para tudo | sessao por rota |

### Fluxo recomendado: gerar (local, sem Athos)

```
POST /propostas/:id/gerar  {assinante..., confirmar: true}
  │
  ├─ 1. carregar + status == RASCUNHO            (senao 409 TRANSICAO_INVALIDA / ja emitida)
  ├─ 2. validar: cliente (idclienteAthos OU clienteOverride.razaoSocial)  -> CLIENTE_OBRIGATORIO
  │              itens > 0                                                  -> SEM_ITENS
  │              todos precoUnitario > 0                                    -> PRECO_SEM_VALOR (lista linhas)
  │              assinante.nome                                             -> ASSINANTE_OBRIGATORIO
  ├─ 3. snapshot = capturarSnapshot()            (le config bancaria, EMPRESA_*, template; NAO toca Athos)
  ├─ 4. $transaction interativa:
  │        UPDATE "Proposta" SET status='ENVIADA', "numeroProposta"=nextval(seq),
  │               "enviadaEm"=$now, "pdfSnapshot"=$snap, assinante..., "totalValor"=$total
  │        WHERE id=$id AND status='RASCUNHO'  RETURNING "numeroProposta"
  │        (0 linhas => 409 LANCAMENTO_EM_ANDAMENTO/TRANSICAO_INVALIDA; nextval NAO foi chamado)
  └─ 5. gerarOficial(snapshot) -> objectName; falha de PDF: pdfDisponivel=false + aviso
         (GET /pdf regenera a partir do snapshot, sem recaptura)
```

### Fluxo recomendado: lancar no Athos (opcional, uma vez, a partir de ENVIADA)

```
POST /propostas/:id/lancar-no-athos
  ├─ exigir: status ENVIADA, idorcamentoAthos IS NULL, numeroProposta NOT NULL (emitida pela Fase 56)
  ├─ exigir: idclienteAthos NOT NULL  -> "lancar exige cliente do Athos"
  ├─ exigir: todos os itens com idproduto NOT NULL -> lista os avulsos
  ├─ exigirEscritaPropostaAtiva()  (PROPOSTA_ESCRITA_ATIVA === "true")
  ├─ reserva: UPDATE ... SET "lancandoAthosEm"=now() WHERE id AND status='ENVIADA' AND "lancandoAthosEm" IS NULL AND "idorcamentoAthos" IS NULL
  ├─ criarOrcamentoProposta({ idcliente, ref: refDoOrcamento(id), itens })   (mesma entrada da Fase 55)
  │     erro definitivo (lista CODIGOS_ATHOS_DEFINITIVOS)  -> limpa lancandoAthosEm, repassa
  │     erro ambiguo -> buscarOrcamentoPorRefProposta(ref) -> achou: finaliza; nao achou: limpa; consulta falhou: mantem reserva
  └─ finaliza: SET idorcamentoAthos, senhaBalcao, athosData, athosHora, "lancandoAthosEm"=NULL
               WHERE id AND "lancandoAthosEm" IS NOT NULL   (NAO altera numeroProposta, pdfObjectName, enviadaEm, totalValor)
```

### Fluxo recomendado: colar lista

```
Browser: textarea "Colar lista"
  └─ POST /api/propostas/lista/analisar  {texto}          (sem id, sem persistir, rota aberta)
        -> backend: analisarListaProposta(texto) (funcao pura)
        -> { linhas: [{ linha, textoOriginal, nome?, quantidade?, unidade?, erro? }], validas, invalidas }
  Browser: mostra previa; usuario corrige/remove linhas marcadas
  └─ POST /api/propostas/:id/itens/lote  {itens:[{nome, quantidade, unidade?}]}  (so linhas validas)
        -> transacao unica; checa LIMITE 200 antes de gravar; nada gravado em caso de 422
```

### Recommended Project Structure (apenas arquivos novos ou alterados)

```
apps/backend/
├── prisma/migrations/20261128140000_add_proposta_numero_lote/migration.sql   # nova (nome sugerido)
├── prisma/schema.prisma                                                      # +numeroProposta, +lancandoAthosEm, idproduto/nomeAthos opcionais
└── src/modules/propostas/
    ├── propostas-lista.util.ts          # NOVO: parser puro (analisarListaProposta)
    ├── propostas-lista.util.test.ts     # NOVO
    ├── propostas-numero.util.ts         # NOVO: formatarNumeroProposta(n) -> "P-0001"; parseNumeroProposta("P-0001")
    ├── propostas.service.ts             # gerar local, lancarNoAthos, lote, aplicarMargemEmTodos, avulso
    ├── propostas.controller.ts          # sem @AdminOnly na classe
    ├── dto/propostas.dto.ts             # AddItem com idproduto opcional; AjusteItem sem PERCENTUAL; custo; lote; margem
    └── propostas-pdf.service.ts / propostas-pdf.util.ts   # numero proprio, prefixo de objeto, data de enviadaEm
apps/frontend/src/
├── lib/propostas-rotas.ts               # allowlist por rota + sessao por rota
├── app/api/propostas/[[...path]]/route.ts   # usa backendFetch nas abertas; adminBackendFetch so nas admin
├── app/propostas/page.tsx, [id]/page.tsx    # sem PasswordGate
├── app/propostas/_componentes/*         # tabela-itens (margem, avulso, custo editavel, colar lista), acoes (Lancar no Athos), sugestao Chatwoot
└── app/propostas/_shared/tipos.ts, formatadores.ts  # nullable idproduto/nomeAthos, numeroExibicao, tipos de ajuste sem PERCENTUAL
```

### Pattern 1: numeracao atomica dentro do CAS
**What:** o numero e atribuido pelo mesmo UPDATE que muda o status. Nao existe janela entre "reservar" e "numerar".
**When to use:** sempre que a sequence precisa ser consumida apenas se a transicao acontecer.
**Example:** ver "Code Examples".

### Pattern 2: funcao pura de parser com resultado por linha
**What:** `analisarListaProposta(texto)` nunca lanca; devolve uma entrada por linha nao vazia, com `erro` quando nao consegue ler.
**When to use:** colar lista (P56-L1). O servidor e a fonte; o navegador so renderiza.

### Pattern 3: rota aberta vs rota admin no mesmo controller
**What:** `InternalAuthGuard` (global) protege todas; `@AdminOnly()` so nas rotas de configuracao e templates. O proxy escolhe `backendFetch` (so chave interna) ou `adminBackendFetch` (interna + admin) conforme a rota.
**Evidence:** `backendFetch` injeta so `x-internal-api-key` (apps/frontend/src/lib/backend-client.ts); `adminBackendFetch` injeta as duas (apps/frontend/src/lib/admin-backend-client.ts).

### Anti-Patterns to Avoid
- **nextval em um SELECT separado antes do UPDATE:** consome numero quando a condicao falha (Pitfall 1).
- **Reusar LANCANDO para o Athos em propostas ja ENVIADAS:** `reverterReserva` volta para RASCUNHO (service:731-736) e reabriria a proposta emitida.
- **Calcular total com `calcularLinhasProposta` sobre itens com preco zero:** lanca PRECO_INVALIDO (calc:234-236).
- **Parser duplicado no navegador e no servidor:** diverge; manter so no backend.
- **Gravar `numeroProposta` no rascunho:** queima numero (CONTEXT ja proibe).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Numero sequencial sem race | `SELECT MAX()+1` em codigo | Sequence `nextval` dentro do UPDATE condicional | Verificado: atomico e nao consome sem casar linha |
| Dinheiro e margem | `Math.ceil` em float | `ajustarPrecoCentavos` e helpers BigInt existentes | Regra D-23; ja testada (15,60 x 350% = 70,20) |
| Busca de cliente Athos | Novo endpoint de busca | `/api/athos/clientes` + `TomadorAthosSearch` (params `nome`, `documento`, `idcliente`, `take`) | Ja existe e ja e usado por `cliente-painel.tsx` |
| Chatwoot fetch-info | Novo protocolo | Padrao de `orcamento/novo/page.tsx` (`chatwoot-dashboard-app:fetch-info`) | Mesmo contrato do Chatwoot |
| Validacao de DTO | Checagem manual | `class-validator` (`@IsIn`, `@ArrayMaxSize`, `@MaxLength`) como os DTOs atuais | Padrao do modulo |
| Limite de 200 itens | Checar so no front | Checar no servico antes de gravar, com 422 | Regra de dados; ja existe em `MAX_LINHAS_PROPOSTA` |

**Key insight:** quase tudo que a fase precisa ja existe em forma parcial. O risco esta em tocar fluxos que hoje dependem de Athos (gerar, PDF, listagem) sem quebrar as 295 propostas de teste existentes e as propostas legadas.

## Runtime State Inventory

> Aplica-se: a fase renomeia rota (`aplicar-percentual` para `aplicar-margem`), muda numeracao do PDF e o caminho do objeto no bucket.

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Stored data | Propostas da Fase 55 com `idorcamentoAthos` e `pdfObjectName` no formato `propostas/<idorcamento>/Proposta-<idorcamento>.pdf` (service:372-400; pdf.service:181). Itens com `ajusteTipo` = PERCENTUAL gravados (service:714-715) | Nenhuma migracao de dados. Legado continua lido. Codigo novo nao grava PERCENTUAL |
| Live service config | Variavel `PROPOSTA_ESCRITA_ATIVA` (athos-orcamento.service.ts:795-803), fora do git | Nenhuma mudanca de nome. Continua exigida so para lancar no Athos |
| OS-registered state | Nenhum (propostas nao registram nada no SO) | Nenhuma |
| Secrets/env vars | `INTERNAL_API_KEY` e `ADMIN_API_KEY` (usadas pelo proxy). Nenhum nome muda | Nenhuma. Confirmar que o proxy continua usando as duas chaves apenas no servidor |
| Build artifacts | Cliente Prisma gerado (`node_modules/.prisma`); `scripts/checar-propostas-rotas.mjs` depende da allowlist | `prisma generate` apos mudar o schema; atualizar o `.mjs` junto com a allowlist |

**Canonical question:** depois de atualizar todos os arquivos do repo, qual sistema ainda guarda o nome antigo? Resposta: a rota antiga `aplicar-percentual` nao tem cliente externo (so a tela da propria aplicacao); a Chatwoot nao chama essa rota; nada no Athos. Os PDFs antigos continuam no bucket com o caminho antigo, e isso e intencional.

## Common Pitfalls

### Pitfall 1: nextval fora do UPDATE condicional queima numero
**What goes wrong:** a sequence avanca mesmo quando a proposta ja nao esta em RASCUNHO (duas abas, duplo clique), deixando lacunas visiveis no P-0001.
**Why it happens:** `nextval` e volatil e nao e transacional.
**How to avoid:** `nextval` apenas dentro do `SET` do UPDATE que tem `WHERE ... AND status='RASCUNHO'`. Verificado: com 0 linhas casadas, `last_value=1, is_called=f` (sequence intacta).
**Warning signs:** saltos no numero entre propostas geradas em sequencia.

### Pitfall 2: zero de preco quebra o total
**What goes wrong:** adicionar um avulso sem preco retorna 422 PRECO_INVALIDO, ou a lista nao carrega.
**Why it happens:** `calcularLinhasProposta` rejeita `precoCentavos <= 0` (calc:234-236) e `totalCentavos` propaga (service:489-499). `montarContextoProposta` chama o mesmo calculo (pdf.util, bloco `totais`).
**How to avoid:** criar funcao de soma que aceita zero (linha sem preco entra com total 0) e manter a rejeicao so em `gerar`/`lancarNoAthos`. Previa do PDF deve aceitar zero (marca "PRÉVIA").

### Pitfall 3: obterPdf so considera proposta com idorcamentoAthos
**What goes wrong:** uma proposta gerada localmente responde 409 PDF_INDISPONIVEL e nao pode ser baixada.
**Where:** service:374 (`const emitida = STATUS_COM_PDF.includes(proposta.status) && proposta.idorcamentoAthos != null;`).
**How to avoid:** `emitida = STATUS_COM_PDF.includes(status) && (numeroProposta != null || idorcamentoAthos != null)`.

### Pitfall 4: colisao de caminho de objeto no bucket
**What goes wrong:** se o objeto novo usar `propostas/${numero}/`, um numero proprio `12` sobrescreve (ou e confundido com) o PDF do orcamento Athos `12`.
**How to avoid:** prefixo distinto, por exemplo `propostas/P-0012/Proposta-P-0012.pdf`. Legado segue com o prefixo numerico.

### Pitfall 5: listagem e busca ignoram cliente digitado
**What goes wrong:** proposta com cliente digitado aparece sem nome na lista e nao aparece na busca por nome.
**Where:** `listar` le `clienteSnapshot` (service:1131) e a busca usa `"clienteSnapshot"->>'razaoSocial'` (service:1111).
**How to avoid:** `COALESCE` entre `clienteSnapshot` e `clienteOverride` na leitura e na busca.

### Pitfall 6: LANCANDO para o Athos em proposta ENVIADA
**What goes wrong:** `reverterReserva` (service:731-736) devolve a proposta a RASCUNHO e apaga `pdfSnapshot`; uma falha no lancamento reabriria uma proposta ja emitida.
**How to avoid:** coluna `lancandoAthosEm` e um reverter proprio que apenas zera essa coluna.

### Pitfall 7: "margem 0" nao pode limpar ajuste
**What goes wrong:** hoje `aplicarPercentualEmTodos` com 0 limpa o ajuste (service:699-701). Se a margem reusar essa regra, margem 0% vira "voltar ao preco do cadastro", que e outra coisa.
**How to avoid:** margem 0 = preco igual ao custo (com ceil de sub-centavo, D-31). Sem "limpar" na margem. Itens sem custo sao pulados, nunca limpos.

### Pitfall 8: editar custo de item legado PERCENTUAL recalcula preco
**What goes wrong:** `recalcularItem` (service:604-615) recalcula o preco a partir de `precoBase` e do ajuste. Para item PERCENTUAL legado, isso mantem o mesmo numero, mas quebra se a regra de P56-M2 for "mantem precoUnitario gravado".
**How to avoid:** para ajuste legado PERCENTUAL, recalcular somente `totalLinha` (P56-M2).

### Pitfall 9: `gerar` ainda exige a flag do Athos
**What goes wrong:** com `PROPOSTA_ESCRITA_ATIVA` desligada, `gerar` responde 503 ESCRITA_DESABILITADA mesmo sem tocar o Athos (service:780).
**How to avoid:** remover `exigirEscritaPropostaAtiva()` de `gerar`. Manter somente em `lancarNoAthos`.

### Pitfall 10: lancar com item avulso chega ao Athos sem `idproduto`
**What goes wrong:** `validarEntradaProposta` exige `idproduto` valido em cada item (athos-orcamento.service.ts, bloco `validarEntradaProposta`), resultando em 422 sem explicacao util.
**How to avoid:** `lancarNoAthos` bloqueia antes com a lista dos avulsos, como o CONTEXT pede.

### Pitfall 11: busca `q` numerica
**What goes wrong:** `q=12` hoje so procura `idorcamentoAthos` (service:1104-1105). Com numero proprio, o mesmo texto pode significar outra proposta.
**How to avoid:** ver Q2 (decisao do usuario). Padrao proposto: digitos puros casam `numeroProposta` OU `idorcamentoAthos`; `P-` prefixado casa so `numeroProposta`.

### Pitfall 12: Prisma devolve BigInt de `nextval` em `$queryRaw`
**What goes wrong:** `JSON.stringify` falha com BigInt na resposta.
**Evidence:** `pg_typeof(nextval(...))` retornou `bigint` no Postgres 16 (verificado). Converter com `Number()` antes de montar a resposta.

### Pitfall 13: proxy e controller divergentes
**What goes wrong:** rota liberada no proxy e bloqueada no backend (ou o contrario).
**How to avoid:** mudar `propostas-rotas.ts`, `route.ts`, controller e `checar-propostas-rotas.mjs` no mesmo plano. O `.mjs` hoje afirma 401 sem sessao em todas as rotas listadas (linhas 163-172): vai falhar de proposito e deve ser reescrito.

### Pitfall 14: postMessage sem checagem de origem
**What goes wrong:** a pagina de orcamento (`orcamento/novo/page.tsx`) aceita mensagens de qualquer origem; o padrao nao deve ser copiado para a sugestao de cliente.
**How to avoid:** aceitar apenas `event.source === window.parent` e validar o formato do payload. Sugestao nunca anexa sozinha (P56-A3).

### Pitfall 15: caixa de entrada grande
**What goes wrong:** o body-parser do Express rejeita acima de 100 KB (o teste HTTP existente mostra `PayloadTooLargeError` com `limit: 102400`). Um lote de 200 linhas cabe, mas colar um texto muito grande pode estourar.
**How to avoid:** `@MaxLength(20000)` no texto do analisar; no lote, limite de 200 itens no DTO com `@ArrayMaxSize(200)`.

### Pitfall 16: Handlebars com nome vindo da colagem
**What goes wrong:** nome colado com HTML cai no PDF oficial se o template usar `{{{ }}}`.
**How to avoid:** verificar que o template usa `{{nome}}` (escapado). Teste com `<b>x</b>`.

### Pitfall 17: unidade padrao
**What goes wrong:** o PDF usa `texto(item.unidade) ?? "UN"` (pdf.util). Se o banco guardar `""` em vez de null, a unidade some.
**How to avoid:** normalizar vazio para null na entrada.

## Code Examples

Skeletons para o planejador. Nomes novos (sequence, colunas, rotas) sao decisoes de desenho propostas, nao valores lidos do repo. Valores de enum e de erro citados vem de arquivos lidos (ver "Current code facts").

### Numero na emissao (atomico, verificado em Postgres 16)
```sql
-- Verificado: com a condicao falsa, nextval NAO e chamado (is_called = f depois do UPDATE sem linhas).
UPDATE "Proposta"
   SET "status" = 'ENVIADA',
       "numeroProposta" = nextval('"Proposta_numeroProposta_seq"'),
       "enviadaEm" = $1,
       "pdfSnapshot" = $2::jsonb
 WHERE "id" = $3 AND "status" = 'RASCUNHO'
RETURNING "numeroProposta";
```
```typescript
// Skeleton (Prisma 5 interativo; confirmar na Wave 0). Nao ha valor de dominio aqui alem dos citados.
const linhas = await this.prisma.$transaction(async (tx) => {
  return tx.$queryRaw<Array<{ numeroProposta: bigint }>>(Prisma.sql`
    UPDATE "Proposta" SET "status" = 'ENVIADA',
      "numeroProposta" = nextval('"Proposta_numeroProposta_seq"'), ...
    WHERE "id" = ${id} AND "status" = 'RASCUNHO'
    RETURNING "numeroProposta"`);
});
if (linhas.length !== 1) throw new PropostaError("TRANSICAO_INVALIDA", "...", 409);
const numero = Number(linhas[0].numeroProposta); // BigInt -> number antes do JSON
```

### Formatacao P-0001
```typescript
// Skeleton. Crescimento alem de 4 digitos e natural com padStart.
export const formatarNumeroProposta = (n: number): string => `P-${String(n).padStart(4, "0")}`;
```

### Data e hora de emissao em America/Sao_Paulo (verificado no Node 22.22.1)
```typescript
// Verificado: new Date("2026-11-28T02:30:00Z") em America/Sao_Paulo -> "2026-11-27, 23:30:00"
const partes = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
}).formatToParts(enviadaEm);
```
A data de emissao deve ser calculada a partir de `enviadaEm` gravado, nunca de `new Date()` no momento da leitura (senao o PDF regenerado muda de data).

### Lancamento sem mudar o PDF
```typescript
// Invariante a testar: montarContextoProposta(proposta antes do lancamento) deepEqual montarContextoProposta(proposta depois),
// exceto os campos de Athos (idorcamentoAthos, senhaBalcao) que nao entram no contexto.
```

### Esqueleto do parser (funcao pura)
```typescript
// Regras (P56-L1). Ordem: linha vazia -> ignora; TAB -> colunas; ';' -> colunas; senao numero no inicio ou no fim.
// Ambiguidade (dois numeros, ou nenhum) -> erro "nao consegui ler a quantidade", linha marcada.
export interface LinhaAnalisada { linha: number; textoOriginal: string; nome?: string; quantidade?: string; unidade?: string; erro?: string }
export function analisarListaProposta(texto: string): { linhas: LinhaAnalisada[] } { /* ... */ return { linhas: [] }; }
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Proposta so com cliente e produto do Athos | Proposta local com item avulso e cliente digitado | Fase 56 (2026-11-28) | Gerar nao depende do Athos |
| Numero da proposta = idorcamento do Athos | Numero proprio P-0001 + numero do Athos opcional | Fase 56 | Legado mantem o numero antigo |
| Ajuste PERCENTUAL + MARGEM + VALOR | MARGEM + VALOR (PERCENTUAL so leitura) | Fase 56 | Menos opcoes; legado preservado |
| Tela de propostas atras de senha | Propostas abertas; config admin | Fase 56 | Custo e margem ficam acessiveis (Q1) |

**Deprecated/outdated:**
- `POST :id/aplicar-percentual`: substituida por `POST :id/aplicar-margem`; a rota antiga sai da allowlist do proxy.
- `PasswordGate` em `propostas/page.tsx` e `propostas/[id]/page.tsx`: removido. Mantido em `configuracoes/propostas/page.tsx`.

## Migration Plan (verificado em Postgres 16)

Proposta de migration (nome sugerido `20261128140000_add_proposta_numero_lote`, depois de `20261128130000_add_proposta_comercial`):

```sql
-- Fase 56: numero proprio, reserva do lancamento no Athos e itens avulsos. ADITIVA e IDEMPOTENTE.
ALTER TABLE "Proposta" ADD COLUMN IF NOT EXISTS "numeroProposta" INTEGER;
ALTER TABLE "Proposta" ADD COLUMN IF NOT EXISTS "lancandoAthosEm" TIMESTAMP(3);
CREATE SEQUENCE IF NOT EXISTS "Proposta_numeroProposta_seq" START WITH 1 MINVALUE 1;
CREATE UNIQUE INDEX IF NOT EXISTS "Proposta_numeroProposta_key" ON "Proposta"("numeroProposta");
ALTER TABLE "PropostaItem" ALTER COLUMN "idproduto" DROP NOT NULL;
ALTER TABLE "PropostaItem" ALTER COLUMN "nomeAthos" DROP NOT NULL;
-- precoBase fica NOT NULL: avulso grava 0.000 (evita mexer em mais uma coluna).
```

Resultados verificados no Postgres 16.x (`postgres:16-alpine`, descartavel) com o script executado via `psql -v ON_ERROR_STOP=1`:
- `CREATE SEQUENCE IF NOT EXISTS` e `ADD COLUMN IF NOT EXISTS` repetidos: apenas NOTICE "already exists, skipping". Idempotentes.
- `CREATE UNIQUE INDEX IF NOT EXISTS` repetido: idempotente.
- `ALTER COLUMN ... DROP NOT NULL` repetido: sem erro; insercao sem `idproduto`/`nomeAthos` passou.
- Varias linhas com `numeroProposta` NULL: permitido pelo unique index (dois `INSERT` sem numero passaram).
- Duplicata de `numeroProposta`: rejeitada (`duplicate key value violates unique constraint "Proposta_numeroProposta_key"`).
- `pg_typeof(nextval(...))`: `bigint`.

Mudancas no `schema.prisma` a acompanhar: `numeroProposta Int? @unique` (Prisma gera `Proposta_numeroProposta_key`, o mesmo padrao de `idorcamentoAthos Int? @unique` que ja existe em schema.prisma:656); `lancandoAthosEm DateTime?`; em `PropostaItem`: `idproduto Int?` e `nomeAthos String?` (hoje schema.prisma:685 e 687 sao obrigatorios).

Pontos a validar em Wave 0: (a) `prisma migrate deploy` em banco descartavel aplicando todas as migracoes desde o inicio; (b) `prisma migrate diff` entre migracoes e schema sem drift causado pela sequence (a sequence nao esta no schema; ASSUMED que o Prisma a ignora); (c) rodar a migracao duas vezes.

## Current code facts (lidos nesta sessao)

| Fato | Fonte |
|------|-------|
| `export const MAX_LINHAS_PROPOSTA = 200;` | [VERIFIED: apps/backend/src/modules/propostas/propostas-calc.util.ts:191] |
| `if (centavos <= 0n) ... "Preco unitario final deve ser maior que zero."` e `if (precoCentavos <= 0n) throw ... "Preco do item ..."` | [VERIFIED: propostas-calc.util.ts:180-182, 234-236] |
| `MARGEM`: `custoMilli <= 0n` lanca CUSTO_INDISPONIVEL; `ajustarPrecoCentavos(custoMilli, parseMargemMilli(...))` | [VERIFIED: propostas-calc.util.ts:168-175] |
| `const STATUS_COM_PDF: readonly string[] = ["ENVIADA", "FECHADA", "CANCELADA"];` | [VERIFIED: propostas.service.ts:187] |
| `const CODIGOS_ATHOS_DEFINITIVOS` = ESCRITA_DESABILITADA, VALOR_INVALIDO, VALOR_FORA_DO_LIMITE, CLIENTE_INEXISTENTE, PRODUTO_INEXISTENTE, PRODUTO_INATIVO, QUANTIDADE_FRACIONADA, CONFIG_INVALIDA, FORMA_PAGAMENTO_INVALIDA, PERMISSAO_NEGADA | [VERIFIED: propostas.service.ts:173-184] |
| `if (proposta.idclienteAthos === null ...) throw new PropostaError("CLIENTE_OBRIGATORIO", ...)` | [VERIFIED: propostas.service.ts:761-767] |
| `this.athosOrcamento.exigirEscritaPropostaAtiva();` antes da reserva | [VERIFIED: propostas.service.ts:780] |
| `reverterReserva`: `data: { status: "RASCUNHO", lancandoEm: null, pdfSnapshot: Prisma.DbNull }` | [VERIFIED: propostas.service.ts:731-736] |
| `const emitida = STATUS_COM_PDF.includes(proposta.status) && proposta.idorcamentoAthos != null;` | [VERIFIED: propostas.service.ts:374] |
| `const nomeArquivo = \`Proposta-${proposta.idorcamentoAthos}.pdf\`;` | [VERIFIED: propostas.service.ts:382] |
| `const objectName = \`${PREFIXO_OBJETO}/${numero}/Proposta-${numero}.pdf\`;` com `PREFIXO_OBJETO = "propostas"` | [VERIFIED: propostas-pdf.service.ts:27, 181] |
| `if (proposta.idorcamentoAthos == null \|\| !textoNaoVazio(proposta.athosData)) throw ...("A proposta ainda nao tem numero e data do Athos; ...")` | [VERIFIED: propostas-pdf.service.ts:156-158] |
| `if (!previa && (proposta.idorcamentoAthos == null \|\| !proposta.athosData)) throw new Error("PDF oficial exige idorcamentoAthos e athosData (D-17).");` | [VERIFIED: propostas-pdf.util.ts:301-302] |
| `numero: previa ? null : String(proposta.idorcamentoAthos),` | [VERIFIED: propostas-pdf.util.ts:341] |
| `codigo: String(item.idproduto),` | [VERIFIED: propostas-pdf.util.ts, bloco `itens` de montarContextoProposta] |
| `const totais = entradasCalc.length > 0 ? calcularLinhasProposta(entradasCalc) : null;` | [VERIFIED: propostas-pdf.util.ts, montarContextoProposta] |
| Busca: `where.idorcamentoAthos = Number(q)` quando `q` so tem digitos; busca de cliente so em `clienteSnapshot` (`"clienteSnapshot"->>'razaoSocial'`) | [VERIFIED: propostas.service.ts:1103-1112] |
| `@AdminOnly()` na classe, comentario "toda rota exige x-admin-api-key" | [VERIFIED: propostas.controller.ts:58-61] |
| `@Post(":id/aplicar-percentual")` | [VERIFIED: propostas.controller.ts:188-189] |
| `if (ehUuid(a) && b === "aplicar-percentual") return m === "POST";` (allowlist) | [VERIFIED: apps/frontend/src/lib/propostas-rotas.ts:43] |
| `if (ehUuid(a) && b === "itens") return m === "POST";` e `n === 3`: so `PATCH`/`DELETE` em `:id/itens/:itemId` | [VERIFIED: propostas-rotas.ts:42, 53-56] |
| `@IsIn(["PERCENTUAL", "VALOR", "MARGEM", "NENHUM"])` em `AjusteItemDto` | [VERIFIED: dto/propostas.dto.ts:91] |
| `AddItemPropostaDto`: `idproduto!: number;` obrigatorio | [VERIFIED: dto/propostas.dto.ts:70-80] |
| `GerarPropostaDto`: `confirmar` com `@Equals(true, ...)` | [VERIFIED: dto/propostas.dto.ts:192-193] |
| `model PropostaItem`: `idproduto        Int`, `nomeAthos        String`, `precoBase        Decimal  @db.Decimal(12, 3)`, `custoUnitario    Decimal  @default(0) @db.Decimal(12, 3)` | [VERIFIED: apps/backend/prisma/schema.prisma:681-702] |
| `model Proposta`: `idorcamentoAthos Int?           @unique`, `lancandoEm       DateTime?`, `enviadaEm        DateTime?` | [VERIFIED: schema.prisma:656, 660, 661] |
| `enum PropostaStatus { RASCUNHO LANCANDO ENVIADA FECHADA CANCELADA }` | [VERIFIED: schema.prisma:621-627] |
| Migration da Fase 55: DO-block para enum, `CREATE TABLE IF NOT EXISTS`, `ADD CONSTRAINT` com checagem em pg_constraint, seed com `ON CONFLICT ("id") DO NOTHING` | [VERIFIED: prisma/migrations/20261128130000_add_proposta_comercial/migration.sql:7-116] |
| `const MAX_ITENS = 200;` no servico Athos | [VERIFIED: apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts:226] |
| `criarOrcamentoProposta` chama `exigirEscritaPropostaAtiva()`; `validarEntradaProposta` exige `idproduto` por item | [VERIFIED: athos-orcamento.service.ts:838-840, 1014-1040] |
| `exigirEscritaPropostaAtiva`: `if (process.env.PROPOSTA_ESCRITA_ATIVA !== "true")` | [VERIFIED: athos-orcamento.service.ts:795-796] |
| `buscarOrcamentoPorRefProposta` e somente leitura (`lerSomenteLeitura`) | [VERIFIED: athos-orcamento.service.ts:809-828] |
| `backendFetch` injeta so `x-internal-api-key`; `adminBackendFetch` injeta `x-internal-api-key` e `x-admin-api-key` | [VERIFIED: apps/frontend/src/lib/backend-client.ts; admin-backend-client.ts] |
| Proxy: `temSessao: requireAdminSession(req)` para todos os metodos | [VERIFIED: apps/frontend/src/app/api/propostas/[[...path]]/route.ts] |
| `/api/athos/clientes` ja usa `backendFetch` sem checar sessao | [VERIFIED: apps/frontend/src/app/api/athos/clientes/route.ts] |
| Parametros do `GET /athos/clientes`: `take`, `documento`, `idcliente`, `nome` | [VERIFIED: apps/frontend/src/app/orcamento/[id]/tomador-athos-search.tsx:45-58] (leitura parcial; confirmar no controller do Athos na Wave 0) |
| Menu: `{ href: "/propostas", label: "Propostas", icon: "file-earmark-ruled" }` visivel no shell | [VERIFIED: apps/frontend/src/app/contas-receber/admin-shell.tsx:25] |
| `PasswordGate` em `propostas/page.tsx:231-254`, `propostas/[id]/page.tsx:287-305`, `configuracoes/propostas/page.tsx:14-26` | [VERIFIED: grep de linhas, leitura parcial] |
| `aplicarPercentual` no detalhe chama `/aplicar-percentual` | [VERIFIED: apps/frontend/src/app/propostas/[id]/page.tsx:179-181] |
| `formatadores.ts`: `const base: TipoAjusteTela[] = ["NENHUM", "PERCENTUAL", "VALOR"];` | [VERIFIED: apps/frontend/src/app/propostas/_shared/formatadores.ts:82-83] |
| Template PROPOSTA: `numero` = "idorcamento do Athos"; `{{codigo}}` na coluna; titulo com `Nº {{numero}}` | [VERIFIED: apps/backend/templates/proposta-institucional.hbs:16, 35, 122, 169] |
| `InternalAuthGuard` registrado como `APP_GUARD` global | [VERIFIED: apps/backend/src/modules/app.module.ts:69-71] |

## Validation Architecture

> Inclui esta secao porque `workflow.nyquist_validation` nao esta definido como false.

### Test Framework
| Property | Value |
|----------|-------|
| Framework (backend) | Jest ^30.3.0 + ts-jest, `testRegex: '.*\\.test\\.ts$'`, rootDir `src` (apps/backend/jest.config.js) |
| Framework (frontend) | Sem runner de testes. Checagens `.mjs` executadas com Node >= 22.18 (`scripts/checar-propostas-rotas.mjs`, `scripts/checar-propostas-formatadores.mjs`) |
| Config file | apps/backend/jest.config.js; apps/frontend/scripts/*.mjs |
| Quick run command | `cd /root/SistemaOrcamento/apps/backend && npx jest src/modules/propostas/<arquivo>.test.ts` |
| Full suite command | `cd /root/SistemaOrcamento/apps/backend && npx jest src/modules/propostas` (baseline medido: 9 suites passam, 2 skipped, 295 testes passam, 5 skipped, ~27 s) |
| Frontend checks | `node apps/frontend/scripts/checar-propostas-rotas.mjs` (baseline: 101 OK) e `node apps/frontend/scripts/checar-propostas-formatadores.mjs` (baseline: exit 0, 99 OK) |
| Builds | `npm --workspace @orcamento/backend run build`; `npm --workspace @orcamento/frontend run build` (nao executados nesta pesquisa) |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| P56-D1 | avulso exige nome; unidade padrao; nomeAthos null | unit (service fake) | `npx jest src/modules/propostas/propostas.service.test.ts -t avulso` | ❌ Wave 0 (casos novos) |
| P56-D2 | busca Athos preenche campos; servidor reconsulta | unit | idem `-t produto` | ✅ parcial (adicionarItem existe) |
| P56-D3 | editar custo: MARGEM recalcula, VALOR mantem | unit (calc + service) | `npx jest propostas-calc.util.test.ts propostas.service.test.ts -t custo` | ❌ Wave 0 |
| P56-D4 | preco avulso por margem ou digitado; Athos sem ajuste = cadastro | unit | `npx jest propostas-calc.util.test.ts` | ✅ parcial |
| P56-D5 | gerar bloqueia preco zero listando linhas | unit | `npx jest propostas.lancamento.test.ts -t preco` (reescrito) | ❌ Wave 0 |
| P56-L1 | parser: `;`, TAB (3 e 4 colunas), numero inicio/fim, vazias, ilegiveis, ambiguidade | unit pura | `npx jest propostas-lista.util.test.ts` | ❌ Wave 0 |
| P56-L2 | lote: 200 ok, 201 = 422 sem gravar; transacao unica | unit + http | `npx jest propostas.service.test.ts propostas.http.test.ts -t lote` | ❌ Wave 0 |
| P56-G1 | gerar nao chama Athos nem exige flag | unit (mocks com `not.toHaveBeenCalled`) | `npx jest propostas.lancamento.test.ts -t gerar` | ❌ reescrever |
| P56-G2 | numero unico, sem queimar em CAS perdido; concorrencia real | integracao Postgres | `PROPOSTA_IT_PG=1 npx jest propostas-numeracao.it.test.ts` | ❌ Wave 0 |
| P56-G3 | cliente digitado aceito; sem nome = 422 | unit | `npx jest propostas.service.test.ts -t cliente` | ❌ Wave 0 |
| P56-G4 | lancar: exige cliente Athos e itens com idproduto; PDF identico antes/depois | unit | `npx jest propostas.lancamento.test.ts -t lancar` | ❌ Wave 0 |
| P56-G5 | busca por P-0001 e por numero Athos; lista mostra nome do override | unit | `npx jest propostas.service.test.ts -t listar` | ❌ Wave 0 |
| P56-M1 | 15,60 a 350% = 70,20 | unit | `npx jest propostas-calc.util.test.ts -t margem` | ✅ (verificar se ja cobre) |
| P56-M2 | PERCENTUAL recusado na entrada (400); legado mantem preco | http + unit | `npx jest propostas.http.test.ts -t percentual` | ❌ Wave 0 |
| P56-M3 | aplicar margem pula sem custo e informa | unit | `npx jest propostas.service.test.ts -t margem` | ❌ Wave 0 |
| P56-M4 | rota aplicar-margem; aplicar-percentual 404 | http + mjs | `npx jest propostas.http.test.ts`; `node scripts/checar-propostas-rotas.mjs` | ❌ atualizar |
| P56-M5 | tela sem PERCENTUAL | mjs (formatadores) + manual | `node scripts/checar-propostas-formatadores.mjs` | ❌ atualizar |
| P56-A1 | rotas abertas com chave interna; config/templates exigem admin | http | `npx jest propostas.http.test.ts -t acesso` | ❌ atualizar (hoje 401 sem admin em todas) |
| P56-A2 | proxy: aberto sem sessao; config sem sessao = 401; sem PasswordGate | mjs + manual | `node scripts/checar-propostas-rotas.mjs` | ❌ atualizar |
| P56-A3 | sugestao Chatwoot nunca anexa sozinha | manual (sem runner de componente) + mjs se a logica virar funcao pura | checkpoint manual | ❌ |
| P56-A4 | builds e testes | build | `npm --workspace @orcamento/backend run build`; idem frontend | ✅ |

### Sampling Rate
- **Por tarefa commitada:** `npx jest <arquivo tocado>`.
- **Por onda:** `npx jest src/modules/propostas` + os dois `.mjs` do frontend.
- **Gate de fase:** suite completa + builds + migracao verificada em Postgres descartavel + `PROPOSTA_IT_PG=1` para concorrencia.

### Wave 0 Gaps
- [ ] `apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts` nao suporta `$transaction(async tx => ...)`, `$queryRaw` nem `$executeRaw`. Estender o fake OU testar a numeracao so em Postgres real (recomendado: os dois).
- [ ] `propostas-lista.util.ts` + `propostas-lista.util.test.ts` (tabela de casos, incluindo "Tatame 1m x 1m 20cm, 48 un", "Caneta 10", "10 Caneta 2", "1.000 parafusos", TAB com 4 colunas).
- [ ] `propostas-numeracao.it.test.ts`: dois `gerar` em paralelo geram numeros distintos; um CAS perdido nao avanca a sequence (ler `last_value`/`is_called`). Guardado por variavel de ambiente, apontando para Postgres descartavel (nunca `orcamento-postgres` nem `athos-teste`).
- [ ] Scripts de migracao: aplicar `prisma migrate deploy` em banco vazio, depois rodar o SQL da nova migracao duas vezes.
- [ ] Atualizar `checar-propostas-rotas.mjs` (linhas 163-199 afirmam 401 sem sessao para todas as rotas listadas) e `checar-propostas-formatadores.mjs` (linha 95-103 sobre `tiposDeAjuste`).
- [ ] Reescrever `propostas.lancamento.test.ts` (16 casos) e parte de `propostas.ciclo.test.ts` (`obterPdf` exige idorcamento) para o novo gerar.
- [ ] Checagem de `montarContextoProposta` com item avulso (`codigo` vazio) e previa com item de preco zero.

### Procedimento de validacao de migracao (sem tocar em producao)
```bash
# Banco descartavel. Nao usar orcamento-postgres (5435) nem athos-teste (5440).
docker run -d --rm --name p56-pg -e POSTGRES_PASSWORD=test -p 127.0.0.1:55656:5432 postgres:16-alpine
# (aguardar pg_isready)
cd /root/SistemaOrcamento/apps/backend
DATABASE_URL='postgresql://postgres:test@127.0.0.1:55656/postgres' npx prisma migrate deploy
docker exec -i p56-pg psql -U postgres -v ON_ERROR_STOP=1 -f - < prisma/migrations/<nova>/migration.sql
docker exec -i p56-pg psql -U postgres -v ON_ERROR_STOP=1 -f - < prisma/migrations/<nova>/migration.sql   # segunda vez: idempotencia
docker stop p56-pg
```
Observacao: o script `psql` acima foi executado nesta pesquisa contra um banco `scratch` (ver Sources), com os resultados listados em "Migration Plan". O `prisma migrate deploy` completo NAO foi executado nesta pesquisa.

## Security Domain

> `security_enforcement` nao esta desativado; secao obrigatoria.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | parcial | Rotas de proposta abertas sem senha por decisao do usuario (CONTEXT). Controle: `InternalAuthGuard` (chave interna no servidor do proxy) |
| V3 Session Management | sim | Cookie admin existente (`orcamento_admin_session`) so para config/templates |
| V4 Access Control | sim | Separar rotas: abertas (`backendFetch`) vs admin (`adminBackendFetch` + `@AdminOnly()`); `decidirAcessoProxy` por rota |
| V5 Input Validation | sim | DTOs `class-validator` (`@IsIn`, `@MaxLength`, `@ArrayMaxSize`); parser com limites; nomes sempre renderizados como texto |
| V6 Cryptography | nao | Nada novo |
| V7 Error Handling and Logging | sim | Erros do Athos nao devem vazar host/credencial; manter `PropostaError` com mensagens neutras |
| V8 Data Protection | sim | Custo, margem, `senhaBalcao`, CPF de assinante e de cliente ficam expostos se as rotas abrirem (Q1) |
| V11 Business Logic | sim | Numeracao sem race (CAS + sequence); lancamento uma vez (`idorcamentoAthos` unico + reserva); proposta emitida nao editavel |
| V12 Files | sim | Caminho do objeto no bucket com prefixo fixo; nome de arquivo sem entrada do usuario |
| V13 API | sim | Allowlist por metodo+caminho no proxy; `ParseUUIDPipe` nas rotas com id |

### Known Threat Patterns

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Leitura de custo/margem por visitante sem senha (pagina ou API) | Information Disclosure | Q1: backend omitir custo sem chave admin, ou aceitar o risco registrado |
| Lancamento no Athos de producao por quem conhece o UUID | Tampering / Elevation | Flag `PROPOSTA_ESCRITA_ATIVA` + reserva + caixa de ciencia (CONTEXT aceitou sem senha). Registrar o risco; recomendado: `@AdminOnly()` tambem em `lancar-no-athos` (decisao do usuario) |
| Enumeracao de propostas por UUID | Information Disclosure | UUID v4 (default do schema); nao listar sem filtro na rota aberta (a listagem e `GET /propostas`, decidir se aberta) |
| Injecao via texto colado (nome com HTML) | Tampering / XSS no PDF | Handlebars escapado (`{{ }}`); React escapa na tela; sem `dangerouslySetInnerHTML` |
| Sugestao Chatwoot de cliente errado | Spoofing (dados) | Confirmacao manual; nunca anexa sozinha (P56-A3) |
| postMessage de origem estranha | Spoofing | `event.source === window.parent`; validar formato |
| Flood de analise de lista | DoS | `ThrottlerGuard` global ja existe; limite de 20000 caracteres no texto |
| Race em gerar (dois cliques) | Tampering (numero duplicado) | CAS + unique index em `numeroProposta` |
| Sobrescrita de PDF emitido | Tampering | Objeto so gravado na emissao; regeneracao usa snapshot; nada sobrescreve objeto existente sem checagem (validar com `objectExists`) |

## Assumptions Log

> Claims tagged `[ASSUMED]` precisam de confirmacao antes de virarem decisao travada.

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Prisma 5.22 `$transaction(async tx => ...)` com `tx.$queryRaw` e `$executeRaw` funciona como no skeleton | Code Examples, Architecture | Reescrever a transacao; sem perda de dados |
| A2 | `$queryRaw` devolve `bigint` para `nextval` e a conversao com `Number()` basta | Pitfall 12 | Resposta 500 se nao converter |
| A3 | `prisma migrate diff` nao acusa drift por causa da sequence fora do schema | Migration Plan | Falso positivo em CI; sem efeito em producao |
| A4 | O container de producao tem Intl com `America/Sao_Paulo` (o Node 22.22.1 local tem, verificado) | Code Examples | Hora errada no PDF; usar fallback UTC-3 fixo como o `hojeBrasilia()` atual |
| A5 | Build do frontend (`next build`) passa com a allowlist nova | Validation | Corrigir tipos; nao foi executado |
| A6 | O Chatwoot envia nome do contato e (talvez) CPF/CNPJ em atributo customizado; o nome do atributo e desconhecido | Architecture (sugestao) | Sugestao so por nome; sem perda |
| A7 | Heuristica de unidade (UN, PC, CX, M, KG...) em colunas de TAB | Parser | Nome e unidade trocados em linhas de planilha; a previa mostra e o operador corrige |
| A8 | Corpo de lote de 200 linhas cabe no limite de 100 KB do body-parser | Pitfall 15 | 413; reduzir ou aumentar limite |
| A9 | `GET /athos/clientes` aceita `nome`, `documento`, `idcliente`, `take` no controller do Athos | Standard Stack (reuso) | Sugestao Chatwoot quebra; confirmar com `grep` no controller `athos.controller.ts:141` |
| A10 | Nenhuma outra tela ou integracao chama `/api/propostas/*/aplicar-percentual` | Runtime State | Quebra silenciosa; buscar antes de remover |

## Open Questions (decisoes para o usuario, com recomendacao)

1. **Custo e margem sem senha (risco de exposicao).** Com as rotas abertas (CONTEXT P56-A1/A2), `GET /api/propostas/produtos` devolve `custoUnitario`, `GET /api/propostas/:id` devolve `custoUnitario` e `margemPercentual` por item, e `senhaBalcao` aparece na listagem. Quem abre a pagina ou chama a API sem login ve o custo.
   - Opcao A (literal do CONTEXT): tudo aberto, custo visivel para qualquer visitante.
   - Opcao B (recomendada): o proxy usa `backendFetch` quando nao ha sessao e `adminBackendFetch` quando ha; o backend omite `custoUnitario`, `margemPercentual`, `abaixoDoCusto`, `senhaBalcao`, CPF de assinante e de cliente quando a requisicao nao traz `x-admin-api-key`. Montagem sem senha ainda funciona (preco e total aparecem), mas custo e margem so com login.
   - Recomendacao: B. Confirmar, porque muda o que a tela aberta mostra.
2. **Busca com digitos puros.** `q=12` pode ser numero Athos 12 ou P-0012. Recomendacao: digitos puros casam `numeroProposta` OU `idorcamentoAthos`; `P-` prefixado casa so `numeroProposta`.
3. **Data e hora da emissao.** Recomendacao: reusar `enviadaEm` (gravado no mesmo UPDATE do numero) e formatar em America/Sao_Paulo. Alternativa: colunas novas `emitidaEm`. Escolher reuso evita mais colunas, mas o nome `enviadaEm` precisa de comentario no schema.
4. **Lancamento: coluna de reserva ou status.** Recomendacao: coluna `lancandoAthosEm`, sem usar LANCANDO (Pitfall 6). Propostas que ja estavam em LANCANDO no deploy continuam recuperaveis pelo fluxo atual.
5. **Planilha com quatro colunas (ITEM | MATERIAL | UNIDADE | QUANTIDADE).** O pedido real da Secretaria tem coluna de numero de item. Recomendacao: se a linha colada tiver 4 colunas e a primeira for inteira sem decimal, tratar como numero do item e ignorar; identificar unidade pelo conjunto de unidades conhecidas e quantidade pela coluna numerica.
6. **Quantidade com separador de milhar.** "1.000 parafusos" pode ser 1000 ou 1,000. Recomendacao: virgula e decimal, ponto so como decimal quando tiver 1 a 3 casas apos ponto e nao houver outro ponto; caso contrario marcar a linha para corrigir (nao adivinhar).
7. **Lancar no Athos sem senha.** O CONTEXT aceita. Pesquisa registra o risco: qualquer pessoa com o UUID da proposta dispara escrita em producao (protegida por flag e ciencia). Recomendacao: manter `@AdminOnly()` em `lancar-no-athos` mesmo com a pagina aberta; se o usuario mantiver a decisao, registrar em STATE.md.
8. **Lancar a partir de FECHADA.** O CONTEXT diz "ENVIADA". Recomendacao: somente ENVIADA; FECHADA nao lanca.
9. **Codigo do item avulso no PDF.** Coluna "Codigo" e `String(item.idproduto)`. Para avulso: vazio ou "-". Recomendacao: vazio.
10. **Assinantes recentes (`GET /propostas/assinantes`).** Traz nome, cargo e CPF de assinantes e e usado dentro da proposta. Recomendacao: aplicar a regra da Q1 (CPF so com admin).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | Jest, `.mjs` checks, build | ✓ | v22.22.1 | — |
| Jest (backend) | Testes | ✓ (node_modules presente) | ^30.3.0 declarado | — |
| Prisma CLI | migrate, generate | ✓ | 5.22.0 instalado | — |
| Docker CLI | Postgres descartavel | ✓ | 29.1.3 (cliente) | — |
| Docker daemon | Idem | ✓ (containers ativos) | — | — |
| Postgres 16 (imagem) | Validacao de migration e concorrencia | ✓ `postgres:16-alpine` (usado nesta pesquisa) | 16.x | — |
| psql | Scripts SQL | ✓ `/usr/bin/psql` | — | `docker exec ... psql` |
| `orcamento-postgres` (127.0.0.1:5435) | Banco de desenvolvimento do app | presente | — | NAO usar para migracao ou concorrencia (dados reais) |
| `athos-teste` (127.0.0.1:5440) | Clone do Athos para testes de lancamento (`ATHOS_IT_CLONE=1`) | presente | PG 14 (memoria) | So para lancar no Athos; nunca 192.168.33.198 |
| Athos producao 192.168.33.198 | — | PROIBIDO para escrita | — | — |
| Chatwoot | Sugestao de cliente | container presente | — | Operador digita o cliente |

**Missing dependencies with no fallback:** nenhuma.
**Missing dependencies with fallback:** nenhuma.

## Sources

### Primary (HIGH confidence) — lidos nesta sessao
- `.planning/phases/56-.../56-CONTEXT.md` (decisoes travadas)
- `.planning/phases/55-.../55-CONTEXT.md` (D-01..D-31)
- `apps/backend/src/modules/propostas/propostas.service.ts` (lido integralmente)
- `apps/backend/src/modules/propostas/propostas-calc.util.ts` (lido integralmente)
- `apps/backend/src/modules/propostas/propostas.controller.ts` (lido integralmente)
- `apps/backend/src/modules/propostas/dto/propostas.dto.ts` (lido integralmente)
- `apps/backend/src/modules/propostas/propostas-pdf.service.ts` (lido integralmente)
- `apps/backend/src/modules/propostas/propostas-pdf.util.ts` (trechos: interfaces, montarCliente, montarContextoProposta)
- `apps/backend/prisma/schema.prisma` (trechos 1-9, 620-713)
- `apps/backend/prisma/migrations/20261128130000_add_proposta_comercial/migration.sql` (lido integralmente)
- `apps/backend/prisma/migrations/20261128120000_add_pdf_template_familia/migration.sql` (lido)
- `apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts` (trechos 164-180, 222-233, 252-256, 780-840, 1014-1060, 1200-1300)
- `apps/frontend/src/lib/propostas-rotas.ts` (trechos)
- `apps/frontend/src/lib/backend-client.ts`, `admin-backend-client.ts`, `apps/frontend/src/app/api/propostas/[[...path]]/route.ts`
- `apps/frontend/src/app/contas-receber/admin-shell.tsx` (menu), `apps/frontend/src/app/propostas/page.tsx`, `_shared/tipos.ts`
- `apps/backend/src/modules/app.module.ts` (guards globais), `apps/backend/src/modules/security/admin-auth.guard.ts`
- `apps/backend/templates/proposta-institucional.hbs` (linhas de contrato via sed/grep)
- Baseline de testes: `npx jest src/modules/propostas` (apps/backend) e os dois `.mjs` do frontend, executados nesta sessao

### Experimentos (VERIFIED nesta sessao)
- Postgres 16 (`postgres:16-alpine`, container descartavel `research-pg-p56`, removido ao final): script de sequence, CAS, idempotencia, unique e NOT NULL executado com `psql -v ON_ERROR_STOP=1`; saida reproduzida em "Migration Plan".
- Node 22.22.1: `Intl.DateTimeFormat` com `timeZone: "America/Sao_Paulo"` para `2026-11-28T02:30:00Z` retornou `2026-11-27, 23:30:00`.

### Secondary / Tertiary
- Nenhuma fonte web consultada. Nenhum pacote novo avaliado.
- Itens sem fonte externa (Prisma interactive transaction, comportamento BigInt): tagged [ASSUMED] na tabela A1-A2.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — versoes lidas dos package.json e do node_modules.
- Architecture (gerar local, lancar com reserva propria, numeracao): HIGH para o SQL (verificado em Postgres 16); MEDIUM para o desenho do lancamento (depende das Q4 e Q7).
- Pitfalls: HIGH — cada um aponta para linha lida no codigo.
- Parser (regras de colar lista): MEDIUM — depende das Q5 e Q6; precisa de tabela de casos reais da Secretaria.
- UI e Chatwoot: MEDIUM — sem runner de componente; checkpoint manual.

**Research date:** 2026-11-28
**Valid until:** 2026-12-28 (estavel; revalidar se a migration 20261128130000 mudar ou se a Fase 55 for alterada)

## Project Constraints (from CLAUDE.md)

- Projeto (`/root/SistemaOrcamento/CLAUDE.md`): memoria versionada em `memory/`; idioma de comunicacao em portugues brasileiro (`memory/feedback_idioma.md`).
- Nao usar AskUserQuestion; perguntas como lista numerada em texto (`memory/feedback_askuserquestion.md`). As Open Questions acima seguem esse formato.
- Nao modificar codigo sem pedido explicito (`memory/feedback_nao_mexer_codigo.md`). Esta pesquisa nao alterou nenhum arquivo de codigo.
- Athos (`memory/athos_postgres_9_0_5.md`): o banco do Athos e PostgreSQL 9.0.5 de producao; nunca escrever em 192.168.33.198; testes de escrita so no clone `athos-teste` (127.0.0.1:5440). Esta pesquisa nao executou nenhuma escrita no Athos.
- URLs (`memory/project_urls.md`): backend VPS primeiro, depois localhost:4000.
- Subagentes trabalham e reportam em ingles (`memory/feedback_agentes_ingles.md`); este arquivo esta em portugues por ser artefato do usuario, como o CONTEXT.md.
- Migrations aditivas e idempotentes, validadas em Postgres descartavel (CONTEXT e padrao da Fase 55).
- Global (`/root/.claude/CLAUDE.md`): nao gravar dados de terceiros em servicos externos; esta pesquisa nao usou servicos externos.

## Pronto para planejamento

Resumo para o planejador:
1. Confirmar Q1 (custo sem senha) antes de desenhar a allowlist; ela muda o DTO de resposta e o proxy.
2. Migration em duas partes: schema aditivo (numeroProposta, lancandoAthosEm, nullable de idproduto/nomeAthos) e sequence por SQL.
3. Gerar local em uma transacao; PDF depois; nunca Athos.
4. Lancar no Athos com coluna propria de reserva; PDF nao muda; testar invariante do contexto.
5. Parser no backend com endpoint de analise; lote com 200 no DTO e no servico.
6. Proxy e controller na mesma tarefa; atualizar `checar-propostas-rotas.mjs`.
7. Testes de concorrencia em Postgres descartavel, nunca no banco do app nem no Athos.
