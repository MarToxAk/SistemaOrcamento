---
phase: 56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do
plan: 08
subsystem: api
tags: [nestjs, propostas, athos, lancar, reserva, recuperacao, jest]

requires:
  - phase: 56-01
    provides: gerar local com numero P-NNNN, coluna lancandoAthosEm, codigos LANCAR_INDISPONIVEL e JA_LANCADA_NO_ATHOS, fake de Prisma
  - phase: 56-05
    provides: rotas abertas com chave interna e interceptor que oculta senhaBalcao sem chave admin
  - phase: 56-06
    provides: item avulso (idproduto nulo) que bloqueia o lancamento
  - phase: 56-07
    provides: itens em lote (avulsos) que o detalhe sinaliza como nao lancaveis
  - phase: 56-14
    provides: suite verde com gerar local; cenarios de erro do Athos deixados para este plano
provides:
  - PropostasService.lancarNoAthos, liberarReservaAthos, finalizarLancamentoNoAthos
  - POST /propostas/:id/lancar-no-athos (aberta, Throttle sensivel) e LancarNoAthosDto
  - recuperarLancamento estendido para proposta ENVIADA com reserva presa (formato liberada true)
  - calcularDisponibilidadeLancamento e motivosRequisitosLancamento (fonte unica das frases)
  - Campos lancarNoAthos { disponivel, motivos } e lancamentoAthosEmAndamento no detalhe
affects: [56-10 frontend (botao Lancar no Athos), 56-12]

actuals:
  tokens: 24000
  tasks: 3
  commits: 3

plan_head_before: 372daf93c957b7f21bf285535bd66c8830eddfa3
plan_head_after: 0fb0f3e4aa31c5b6bc4df9427fcd7dbd30525a2e
commits: 3
status: complete

tech-stack:
  added: []
  patterns:
    - "Reserva por compare-and-set em coluna dedicada (lancandoAthosEm), sem mudar o status nem o snapshot"
    - "Finalizacao que grava so os campos do Athos; o documento emitido nunca e regerado no lancamento"
    - "Decisao de habilitar o botao calculada no servidor (funcao pura) e devolvida no detalhe"

key-files:
  created:
    - apps/backend/src/modules/propostas/propostas.lancar-athos.test.ts
  modified:
    - apps/backend/src/modules/propostas/dto/propostas.dto.ts
    - apps/backend/src/modules/propostas/propostas.service.ts
    - apps/backend/src/modules/propostas/propostas.controller.ts
    - apps/backend/src/modules/propostas/propostas.http.test.ts

key-decisions:
  - "A reserva do lancamento usa updateMany com where { id, status ENVIADA, idorcamentoAthos nulo, lancandoAthosEm nulo }; contagem diferente de 1 vira 409 LANCAMENTO_EM_ANDAMENTO. O status nunca sai de ENVIADA."
  - "Erro definitivo do Athos libera a reserva (liberarReservaAthos); erro ambiguo consulta o ref antes de decidir; se a consulta falhar a reserva fica presa e a mensagem orienta a recuperar. reverterReserva ficou so para a recuperacao de proposta LANCANDO legada."
  - "erroFinalizacaoLocal ganhou o contexto reserva (a proposta continua gerada e com PDF) sem mudar o texto do contexto legado."
  - "Requisitos (cliente do Athos, itens com produto do Athos) saem de motivosRequisitosLancamento, usada tanto pelo 422 de lancarNoAthos quanto por calcularDisponibilidadeLancamento."

patterns-established:
  - "Recuperar atende dois estados: LANCANDO legada (reserva por status) e ENVIADA com lancandoAthosEm (reserva por coluna), sempre pelo ref e nunca com novo INSERT"

requirements-completed: [P56-G4]

coverage:
  - id: D1
    description: "Lancar no Athos a partir de ENVIADA: grava so os dados do Athos, libera a reserva e deixa numero, enviadaEm, total, snapshot e PDF identicos; gerarOficial e capturarSnapshot nao sao chamados"
    requirement: P56-G4
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.lancar-athos.test.ts#caminho feliz e PDF inalterado"
        status: pass
    human_judgment: false
  - id: D2
    description: "Contexto do PDF (montarContextoProposta) antes e depois do lancamento e toEqual, com numero P-0001"
    requirement: P56-G4
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.lancar-athos.test.ts#o contexto do PDF antes e depois do lancamento e identico"
        status: pass
    human_judgment: false
  - id: D3
    description: "Requisitos e estado: so ENVIADA, uma vez so, so com cliente e itens do Athos, flag obrigatoria; duas chamadas simultaneas geram um unico criarOrcamentoProposta"
    requirement: P56-G4
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.lancar-athos.test.ts#requisitos e estado"
        status: pass
    human_judgment: false
  - id: D4
    description: "Erros do Athos (definitivo, ambiguo, consulta falhando, falha local depois do COMMIT) e recuperacao (120 s, acha pelo ref, libera com liberada true) sem tocar status, numero nem snapshot"
    requirement: P56-G4
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.lancar-athos.test.ts#erro definitivo, erro ambiguo, orfao e recuperacao"
        status: pass
    human_judgment: false
  - id: D5
    description: "Rota aberta: so a chave interna basta, corpo exige confirmar true, UUID validado, senhaBalcao nula sem chave admin, flag desligada 503"
    requirement: P56-G4
    verification:
      - kind: integration
        ref: "apps/backend/src/modules/propostas/propostas.http.test.ts#lancar no Athos (Fase 56, plano 56-08)"
        status: pass
    human_judgment: false
  - id: D6
    description: "Detalhe informa lancarNoAthos { disponivel, motivos } e lancamentoAthosEmAndamento, com as mesmas frases do 422"
    requirement: P56-G4
    verification:
      - kind: unit
        ref: "apps/backend/src/modules/propostas/propostas.lancar-athos.test.ts#calcularDisponibilidadeLancamento e disponibilidade no detalhe"
        status: pass
    human_judgment: false
---

# Phase 56 Plan 08: Lancar no Athos opcional Summary

**Botao opcional "Lancar no Athos": cria o orcamento no Athos de producao uma unica vez a partir de uma proposta ENVIADA, com reserva na coluna `lancandoAthosEm`, recuperacao pelo marcador ref e o PDF emitido intacto (provado por `toEqual` do contexto do PDF antes e depois).**

## Accomplishments

- `POST /propostas/:id/lancar-no-athos` (`LancarNoAthosDto` com `confirmar` igual a true, `Throttle` sensivel, sem `@AdminOnly`). O servico confere estado (ENVIADA, sem orcamento, sem reserva), requisitos (cliente do Athos e todos os itens com produto do Athos, todos os motivos juntos em 422 `LANCAR_INDISPONIVEL`), a flag `PROPOSTA_ESCRITA_ATIVA`, o total gravado e so entao reserva por compare-and-set.
- Entrada ao Athos montada como na Fase 55 (D-04): `idcliente`, `ref` de `refDoOrcamento(id)` e, por item, so `idproduto`, `quantidade`, `precoUnitario` e `custoUnitario` (item com MARGEM chega so com preco final e custo).
- Finalizacao grava apenas `idorcamentoAthos`, `senhaBalcao`, `athosData`, `athosHora` e libera `lancandoAthosEm`; nao toca `status`, `numeroProposta`, `enviadaEm`, `totalValor`, `pdfSnapshot`, `pdfObjectName` nem `pdfGeradoEm`, e nao chama `gerarOficial` nem `capturarSnapshot`.
- Erros do Athos: definitivo libera a reserva; ambiguo consulta o ref (achou finaliza sem novo INSERT, nao achou libera e repassa o erro, consulta falhando mantem a reserva com orientacao de recuperar); falha local depois do COMMIT mantem a reserva, cita o numero do orcamento na mensagem e registra numero e ref no log.
- `recuperarLancamento` atende tambem ENVIADA com reserva presa: antes de 120 s responde 409 sem consultar o Athos; depois acha pelo ref e finaliza, ou libera com `{ id, status: "ENVIADA", liberada: true, mensagem }`. O ramo da proposta LANCANDO legada ficou inalterado e seus testes seguem verdes.
- Detalhe da proposta com `lancamentoAthosEmAndamento` e `lancarNoAthos { disponivel, motivos }`, calculados por `calcularDisponibilidadeLancamento` (funcao pura exportada).

## Task Commits

1. **Task 1 (tracer): lancar no Athos ponta a ponta** - `d51c4bc` (feat)
2. **Task 2: erros do Athos, orfao e recuperacao** - `61dc2d6` (feat)
3. **Task 3: disponibilidade e reserva presa no detalhe** - `0fb0f3e` (feat)

Feedback gate do tracer: modo auto desligado; `<verify>` automatizado reexecutado de ponta a ponta (suites de lancar e HTTP, mais `tsc`) e passou antes de expandir.

## Risco aceito pelo usuario

A rota `POST /propostas/:id/lancar-no-athos` fica **aberta, sem senha e sem `@AdminOnly`, por decisao explicita do usuario** (CONTEXT, Pos-pesquisa "Lancar no Athos sem senha"). Consequencia aceita: quem tiver o link da proposta (e a chave interna que o frontend ja usa) consegue lancar o orcamento no **Athos de producao**, que nao tem cancelamento capturado (D-28) e portanto nao pode ser desfeito pelo sistema.

Guardas que permanecem (T-56-26, T-56-27):

- flag `PROPOSTA_ESCRITA_ATIVA` (D-30): desligada responde 503 `ESCRITA_DESABILITADA` sem reservar nem chamar o Athos;
- `confirmar: true` no corpo (DTO) e caixa de ciencia na tela;
- so proposta ENVIADA (ja gerada, com numero e PDF);
- uma vez so: reserva por compare-and-set em `lancandoAthosEm` e bloqueio por `idorcamentoAthos` ja preenchido (409 `JA_LANCADA_NO_ATHOS`);
- so com cliente do Athos e todos os itens com produto do Athos (item avulso bloqueia);
- marcador `ref` derivado do id da proposta e consulta por ref em erro ambiguo, para nunca duplicar o orcamento;
- `Throttle` sensivel na rota;
- `senhaBalcao` da resposta oculta sem chave admin (interceptor do plano 05).

O mesmo aviso esta no JSDoc da rota em `propostas.controller.ts`.

## Deviations from Plan

### Auto-fixed Issues

None - plan executed as written.

### Detalhes de implementacao

- **Estado semeado no fake.** O helper de teste semeia o rascunho direto no Prisma em memoria e o emite pelo `gerar` local real (numero P-0001), em vez de montar itens por `adicionarItem`, para nao depender do Athos nem do plano 06.
- **Frase do 422.** `lancarNoAthos` junta os motivos de `motivosRequisitosLancamento` com espaco; o detalhe devolve a mesma lista. Um teste confere `mensagem === motivos.join(" ")`.
- **Ordem das validacoes.** O 409 de status, de ja lancada e de reserva vem antes do 422 de requisitos, que vem antes da flag; assim a flag desligada nunca mascara o motivo do usuario e nenhuma reserva e feita sem passar por todas.

### Ambiente

- O worktree nao tem `node_modules`; criei dois symlinks locais (raiz e `apps/backend`) para o `node_modules` compartilhado. Ficam untracked e nao foram commitados. Nao rodei `prisma generate` (o cliente compartilhado ja traz `lancandoAthosEm` do plano 01).
- Nenhum teste usou banco real nem o Athos de producao; `AthosOrcamentoService`, `AthosService` e `PropostasPdfService` sao sempre mocks.

## Known Issues / Handoff

- **Frontend (planos 56-10 e 56-12):** os tipos `lancarNoAthos`, `lancamentoAthosEmAndamento` e o formato `liberada` do `recuperar` ja estao no contrato de `apps/frontend/src/app/propostas/_shared/tipos.ts`; o botao deve habilitar por `lancarNoAthos.disponivel`, listar `motivos` e exigir a caixa de ciencia (`confirmar: true`).
- A mensagem de erro de `lancarNoAthos` para status diferente de ENVIADA e fixa ("So uma proposta gerada (Enviada) pode ser lancada no Athos."); o detalhe traz frases mais especificas por status para a tela.
- O ruido `PayloadTooLargeError` nos logs do Jest vem de um teste ja existente do plano 07 (corpo de 200 mil caracteres) e nao e falha.

## Known Stubs

None.

## Threat Flags

None. A rota nova e a unica superficie adicionada e esta no threat_model do plano (T-56-26 a T-56-29); o risco residual esta registrado acima.

## Verification Run

- `npx jest src/modules/propostas` (apps/backend): 15 suites passed, 3 skipped (ITs com Postgres/Chromium descartaveis), 544 tests passed, 11 skipped, 0 failed.
- `npx tsc -p tsconfig.json --noEmit` (apps/backend): saida vazia, codigo 0.
- STATE.md e ROADMAP.md nao foram modificados (a cargo do orquestrador).

## Self-Check: PASSED

- Arquivo criado presente: `apps/backend/src/modules/propostas/propostas.lancar-athos.test.ts`.
- Commits `d51c4bc`, `61dc2d6` e `0fb0f3e` presentes no historico do branch.
