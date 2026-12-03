---
phase: 60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf
plan: 04
subsystem: nfse-nacional
tags: [nfse, vinculo, contas-a-receber, athos-readonly, prisma, migration]
status: complete

requires:
  - phase: 60-01
    provides: NfseEmitida origem adn, tomadorDocumento/tomadorNome, idclienteAthos 0 = nao identificado
  - phase: 60-03
    provides: canceladaEm (nota cancelada nunca vincula), validar-cadeia-descartavel.sh
provides:
  - tabela NfseSugestaoVinculo (auditoria + sugestoes, sem FK) e coluna NfseEmitida.vinculoVerificadoEm
  - AthosService.buscarClientesPorDocumentos (SELECT parametrizado, somente leitura, erro propaga)
  - classificarVinculo (regra pura: automatico | sugestoes | nenhum)
  - NfseVinculoService (processarPendentes, listar, confirmar, rejeitar, desfazer)
  - rotas GET/POST /cobranca/notas/sugestoes-vinculo
affects: [60-05, 60-06, 60-07, 60-10]

actuals:
  tokens: 18000
  tasks: 3
  commits: 3
plan_head_before: 8f5de0fb3210f7d00fbe6696aee2f43d4fddc234
plan_head_after: 120f05edb661e73f19a04b926c4796d72d2ffa51

key-files:
  created:
    - apps/backend/prisma/migrations/20261203140000_add_nfse_sugestao_vinculo/migration.sql
    - apps/backend/src/modules/integrations/athos/athos-clientes-por-documento.test.ts
    - apps/backend/src/modules/integrations/nfse/nfse-vinculo.util.ts
    - apps/backend/src/modules/integrations/nfse/nfse-vinculo.util.test.ts
    - apps/backend/src/modules/integrations/nfse/nfse-vinculo.service.ts
    - apps/backend/src/modules/integrations/nfse/nfse-vinculo.service.test.ts
    - apps/backend/src/modules/cobranca/cobranca-sugestoes-vinculo.controller.ts
    - apps/backend/src/modules/cobranca/cobranca-sugestoes-vinculo.controller.test.ts
  modified:
    - apps/backend/prisma/schema.prisma
    - apps/backend/src/modules/integrations/athos/athos.service.ts
    - apps/backend/src/modules/integrations/nfse/nfse.module.ts
    - apps/backend/src/modules/cobranca/cobranca.module.ts

key-decisions:
  - "Automatico so com UM cliente identificado e UM titulo dentro de R$2,00 (centavos inteiros) e 30 dias; dois clientes nunca e automatico"
  - "Data do titulo = dataemissao quando existir, senao datavencimento; data da nota = dia em Sao Paulo (UTC-3)"
  - "Auditoria do automatico na propria NfseSugestaoVinculo (status automatica), desfazivel; par registrado em qualquer status nunca e recriado"
  - "Athos falho interrompe o laco e as notas nao avaliadas NAO recebem vinculoVerificadoEm"
  - "Notas dos ultimos 60 dias sao reavaliadas a cada execucao (o titulo pode nascer depois); as mais antigas so uma vez"

requirements-completed: [REC60-06]
duration: ~35min
completed: 2026-12-03
---

# Phase 60 Plan 04: Vinculo automatico e sugestoes de NFS-e importadas Summary

NFS-e importadas do ADN ganham cliente e vinculo automatico a um titulo do Contas a Receber apenas no caso inequivoco (cliente unico, titulo unico, valor a R$2,00, ate 30 dias); nos casos ambiguos viram ate 5 sugestoes por nota para confirmar, rejeitar ou desfazer por API, com o Athos somente lido.

## Tasks

| Task | Commit | Resultado |
| ---- | ------ | --------- |
| 1 - Migration + consulta por CPF/CNPJ | 252849e9 | NfseSugestaoVinculo sem FK, vinculoVerificadoEm, buscarClientesPorDocumentos, teste estatico PG 9.0 das 3 consultas |
| 2 - Regra pura + NfseVinculoService | 861d167d | classificarVinculo, processarPendentes/listar/confirmar/rejeitar/desfazer, provider em NfseModule |
| 3 - Rotas de sugestoes | 120f05ed | CobrancaSugestoesVinculoController (GET status pendente/automatica; 3 POST com ParseIntPipe), sem @Public |

## Contrato de listar (consumido pelo 60-06)

`GET /cobranca/notas/sugestoes-vinculo?status=pendente|automatica` devolve `{ itens: [{ id, status, motivo, criadoEm (ISO), idclienteAthos, nomeCliente (""), nota: { id, numero (string|null), valor (number), dataEmissao (ISO|null), tomadorNome (string|null), tomadorDocumento (string|null) }, titulo: { idcontareceber, valor (number), vencimento ("AAAA-MM-DD"|null) } }] }`. Ate 200 itens, mais recentes primeiro; "automatica" so dos ultimos 30 dias. POST confirmar/rejeitar/desfazer: 200 `{ ok: true }`, 404 sugestao inexistente, 409 estado mudou. Motivos: unico, varios_titulos, varios_clientes, data_distante.

## Funcoes e operadores SQL usados no Athos (compatibilidade PostgreSQL 9.0)

Fonte: manual oficial do PostgreSQL 9.0 (https://www.postgresql.org/docs/9.0/), paginas conferidas em 2026-12-03. Cobre as tres consultas da fase: `buscarClientesPorDocumentos` (nova), `buscarTitulosClienteContasReceber` e `buscarNomesClientes` (so lidas, nao alteradas). O teste `athos-clientes-por-documento.test.ts` captura o SQL das tres, exige que comece com SELECT, sem INSERT/UPDATE/DELETE, sem construcao posterior ao 9.0 e so com as funcoes abaixo (`FUNCOES_PERMITIDAS`, `CASTS_PERMITIDOS`).

| Construcao | Onde e usada | Manual 9.0 |
| ---------- | ------------ | ---------- |
| SELECT com LEFT JOIN, WHERE e ORDER BY | as 3 consultas | SQL basico (cap. 7 Queries, secao 7.2 Table Expressions) |
| COALESCE(a, b, ...) | buscarClientesPorDocumentos, buscarNomesClientes | secao 9.16 "Conditional Expressions" (9.16.2 COALESCE) |
| TRIM(coluna) | buscarTitulosClienteContasReceber (`TRIM(cr.statusconta)`) | secao 9.4 "String Functions and Operators", Table 9-6 |
| operador `\|\|` (concatenacao) | buscarNomesClientes (`'Cliente #' \|\| c.idcliente::text`) | secao 9.4, Table 9-6 |
| cast `::text` | buscarNomesClientes | secao 4.2.8 "Type Casts" (sintaxe `::`) |
| `= ANY($1)` com parametro array | buscarClientesPorDocumentos (2x), buscarNomesClientes | secao 9.21.3 "ANY/SOME (array)" (9.21 "Row and Array Comparisons") |
| REGEXP_REPLACE(coluna, '[^0-9]', '', 'g') | buscarClientesPorDocumentos (4x) | secao 9.7.3 "POSIX Regular Expressions" e Table 9-6 (flag `g` substitui toda ocorrencia); ja em producao em buscarClientes |
| IN com lista literal (`IN ('AVC', 'VEN')`) | buscarTitulosClienteContasReceber | secao 9.21.1 "IN" (9.21 "Row and Array Comparisons") |
| parametros numerados `$1` | as 3 consultas | secao 4.1.2.5 "Positional Parameters" / protocolo de consulta estendida |

Construcoes proibidas e checadas pelo teste: FILTER (WHERE, LATERAL, GROUPING SETS, pg_sequence, ON CONFLICT, SKIP LOCKED, WITH ORDINALITY, FETCH FIRST, jsonb, to_jsonb, operadores de seta de json, qualquer funcao fora da lista, qualquer cast diferente de `::text`. Nenhuma funcao nova alem das ja usadas pelo codigo existente (to_char, string_agg e array_agg NAO sao usadas). Nenhuma consulta foi executada no Athos de producao.

Mutacao de guarda: acrescentar `to_char(now(), 'YYYY')` ao SQL de buscarClientesPorDocumentos fez o teste falhar com "funcao fora da lista permitida: TO_CHAR" (revertido); o helper tambem e testado com LATERAL, FILTER e ON CONFLICT.

## Validacao no clone athos-teste

Clone `127.0.0.1:5440` (PostgreSQL 14.24, sessao com `default_transaction_read_only = on`, somente SELECT): o SQL exato de buscarClientesPorDocumentos, com 4 documentos de amostra reais do clone (2 CPF, 2 CNPJ), devolveu 4 linhas com as colunas `idcliente, cpf_digitos, cnpj_digitos`. Como o clone e PG 14, a compatibilidade com 9.0 vem da regra estatica e da tabela acima. Producao nao foi acessada.

## Verificacao

- `validar-cadeia-descartavel.sh "... table_name='NfseSugestaoVinculo'" 1 "NfseSugestaoVinculo|vinculoVerificadoEm"`: conferencia '1', sem deriva, reaplicacao idempotente. Variante final com 3 tabelas (`DfeSincronizacao`,`NfseEventoAdn`,`NfseSugestaoVinculo`): conferencia '3', exit 0; nenhum container sobrou.
- `npm run test -- nfse-vinculo athos-clientes-por-documento cobranca-sugestoes-vinculo`: 4 suites, 51 testes passando (14 util, 21 servico, 9 Athos, 7 controller).
- `npm run test -- nfse cobranca athos --no-coverage`: 89 suites passaram (6 puladas), 1421 testes passando, 0 falhas.
- `npx tsc --noEmit -p tsconfig.json` e `-p tsconfig.build.json`: exit 0.
- Migration sem DROP; nenhuma escrita no Athos (o fake do Athos no teste do servico so expoe as 3 funcoes de leitura e e afirmado).
- TDD: testes de Athos, controller e servico falharam (modulo/metodo ausente) antes da implementacao; o util e seu teste foram escritos juntos e validados juntos.

## Deviations from Plan

None - plano executado como escrito. Observacoes: a secao 7.2 de "Table Expressions" e a 4.2.8/4.1.2.5 foram acrescentadas como fonte das linhas de SQL basico/cast/parametro, que o plano listava sem secao; ESLint nao executavel no backend (sem eslint.config.*), como nos planos anteriores.

## Known Stubs

None.

## Threat Flags

None. Superficie nova (3 POST + 1 GET sob /cobranca) protegida pelo InternalAuthGuard global, sem @Public; T-60-13..T-60-16 mitigadas (documentos normalizados e parametrizados, Athos so leitura, auditoria 'automatica' + desfazer, no maximo 200 notas por execucao com cache de titulos por cliente).

## Self-Check: PASSED

- Arquivos criados e modificados (12) presentes no worktree.
- Commits 252849e9, 861d167d e 120f05ed ancestrais de HEAD; `git rev-list --count 8f5de0fb..HEAD` = 3 antes deste SUMMARY.
