---
phase: 60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf
plan: 09
subsystem: nfse-nacional
tags: [nfe, sefaz, distribuicao-dfe, nota-entrada, soap, mtls, deploy-flag, homologacao]
status: complete

requires:
  - phase: 60-05
    provides: DfeReceitaService (executar, status), erros por etapa, flags de deploy NFSE_ADN_SYNC_ATIVA
  - phase: 60-07
    provides: tabela NotaEntrada (chaveAcesso unica, colunas de ciencia), DfeSincronizacao
provides:
  - util puro da Distribuicao DF-e de NF-e (envelope SOAP 1.1/1.2, parse por regex, gunzip limitado, classificacao, TLS, ambiente)
  - NfeDistribuicaoService.consultar com cursor e espera por ambiente (sefaz-nfe / sefaz-nfe-hom)
  - etapa de NF-e no orquestrador (so com NFE_DISTRIBUICAO_ATIVA true) e status().nfe
  - NFE_DISTRIBUICAO_ATIVA / _AMBIENTE / _CA_PEM / _SOAP_VERSAO nos dois composes e no stack.env.example
affects: [60-06, 60-10]

actuals:
  tokens: 23000
  tasks: 3
  commits: 3
plan_head_before: 9bbc1cf5402293569546d67cd48a6e9f4af40db7
plan_head_after: 28fcf1b993c07eb72f07cf70028069d3e1c6f3fb

key-files:
  created:
    - apps/backend/src/modules/integrations/nfse/nfe-distribuicao.util.ts
    - apps/backend/src/modules/integrations/nfse/nfe-distribuicao.service.ts
    - apps/backend/src/modules/integrations/nfse/nfe-distribuicao.test.ts
  modified:
    - apps/backend/src/modules/integrations/nfse/dfe-receita.service.ts
    - apps/backend/src/modules/integrations/nfse/dfe-receita.test.ts
    - apps/backend/src/modules/integrations/nfse/nfse.module.ts
    - apps/backend/src/modules/integrations/nfse/nfse-receita-deploy.env.test.ts
    - apps/backend/src/modules/cobranca/cobranca-receita.controller.ts
    - deploy/docker-compose.vps.yml
    - deploy/docker-compose.box.vps.yml
    - deploy/stack.env.example

key-decisions:
  - "Ambiente por NFE_DISTRIBUICAO_AMBIENTE com padrao homologacao: so o texto exato producao escolhe producao (T-60-41); cada ambiente tem cursor/espera (sefaz-nfe, sefaz-nfe-hom) e origem (sefaz, sefaz-hom) proprios"
  - "cStat 656 so registra o ultNSU informado (ultNsuInformado) e nao move o cursor; espera de 1 h persistida e lida antes de qualquer POST"
  - "Documento ilegivel ou acima de 5 MiB conta como invalido e segue, para nao travar o cursor para sempre; falha de gravacao no banco aborta o lote sem avancar o cursor"
  - "Erros de rede usam so err.code (validado por regex); erro de gravacao usa so o codigo Prisma; nenhum err, config, corpo ou PEM chega a ultimoErro ou a log"
  - "Fim da fila = ultNSU igual a maxNSU ou lote sem progresso de cursor (evita laco)"

requirements-completed: [REC60-10]
---

# Phase 60 Plan 09: NF-e de compra via SEFAZ (atras de flag) Summary

Distribuicao DF-e de NF-e (distNSU) gravando em NotaEntrada, desligada por padrao e, quando ligada, apontada para a homologacao ate o ambiente ser definido de forma deliberada como producao; nenhuma requisicao real foi feita a SEFAZ.

## Tasks

| Task | Commit | Resultado |
| ---- | ------ | --------- |
| 1 - Util puro | 7f0709ae | envelope NSU 15 digitos (SOAP 1.2/1.1), parse por regex (DOCTYPE ignorado), gunzip com maxOutputLength de 5 MiB, classificacao resumo/completa/evento com a regra da Pitfall 8, TLS com verificacao sempre ligada; 24 testes |
| 2 - NfeDistribuicaoService | e6bd860a | flag estrita, ambiente padrao homologacao, espera 137/fim da fila/656, cursor so apos gravar o lote, promocao resumo para completa, cancelamento 110111, erros sem segredo, limite de 40 lotes; 26 testes novos (50 no arquivo) |
| 3 - Orquestrador e deploy | 28fcf1b9 | etapa de NF-e entre ADN e vinculo so com a flag, `erros: "nfe"` isolado, `status().nfe` com `cienciasHomologacao`, modulo e quatro variaveis nos composes e no exemplo |

## Contrato para os proximos planos

- `ResultadoBuscaReceita.nfe: ResumoNfe | null`; `erros` aceita `"nfe"`. `StatusBuscaReceita.nfe` e `null` com a flag desligada; ligada: `{ ambiente, ultimaExecucaoEm, esperaAte, ultimoErro, resumo, cienciasHomologacao }` lida da linha do ambiente atual.
- `cienciasHomologacao` = `notaEntrada.count({ origem: "sefaz-hom", cienciaStatus: "enviada" })` (evidencia do gate; preenchida pelo plano 60-10).
- Resumos de NF-e autorizada nascem com `cienciaStatus: "pendente"` (insumo do 60-10); demais com `sem_necessidade`. `ResumoNfe.ultNsuInformado` (opcional) guarda o ultNSU de um 656.
- Plano 60-06 (UI): `nfe.status` pode ser `desligada | aguarde | ok | erro`; `nfe` e `null` no POST quando a flag esta desligada ou a etapa falhou.

## Verificacao

- `npm --prefix apps/backend run test -- dfe-receita nfe-distribuicao nfse-receita-deploy nfse-deploy.env --no-coverage`: 4 suites, 117 testes verdes. `cobranca-receita`: 7 testes verdes.
- `npx tsc --noEmit -p tsconfig.json` em apps/backend: exit 0.
- RED observado antes de cada implementacao: modulo `nfe-distribuicao.util` ausente; modulo `nfe-distribuicao.service` ausente; `Expected 4 arguments, but got 5` e 10 testes falhando em dfe-receita/deploy.
- Criterios de aceite: util `rejectUnauthorized: false` = 0, `maxOutputLength` = 1, `lerAmbienteNfe` = 1; servico `NFE_DISTRIBUICAO_ATIVA` = 2, `NFE_DISTRIBUICAO_AMBIENTE` = 2, `console.|.delete(` = 0, `rejectUnauthorized` = 0; composes = 1 e 1 (flag) e 1 e 1 (ambiente); `stack.env.example`: `ATIVA=false` = 1, `AMBIENTE=homologacao` = 1, `BEGIN` = 0; `NfeDistribuicaoService` no modulo = 3; `git diff --stat` de package.json e lockfiles vazio (nenhuma dependencia nova).
- Nenhuma chamada real a SEFAZ (nem homologacao) nem ao ADN: axios, certificado e Prisma falsos em todos os testes.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Tipo do resumo no controller**
- **Found during:** Task 3
- **Issue:** `ResumoBuscaReceita.nfe: null` em `cobranca-receita.controller.ts` (fora de `files_modified`) deixaria de compilar quando o orquestrador passa a devolver `ResumoNfe | null`; o `tsc` faz parte da verificacao da tarefa.
- **Fix:** troca de uma linha para `nfe: ResumoNfe | null` e o import do tipo; sem mudanca de comportamento.
- **Files modified:** apps/backend/src/modules/cobranca/cobranca-receita.controller.ts
- **Commit:** 28fcf1b9

Notas de processo (sem desvio de comportamento): a execucao foi interrompida por limite de API entre a Task 1 e a Task 2; retomada no mesmo worktree a partir do arquivo de teste ja escrito (conferido antes de continuar). O comentario dos composes evita citar o nome de `NFE_DISTRIBUICAO_AMBIENTE` para manter o contrato de "exatamente uma linha" dos testes de deploy.

## Gate de homologacao (passo humano, depois do deploy)

Nada disso foi executado aqui. Sequencia: (1) deploy com `NFE_DISTRIBUICAO_ATIVA=true` e `NFE_DISTRIBUICAO_AMBIENTE` ausente ou `homologacao`, somente depois de confirmar que nenhum outro sistema consome o NSU do CNPJ; (2) "Buscar notas na Receita" e conferir `nfe.ambiente = homologacao` em GET /cobranca/notas/buscar-receita/status; (3) obter uma Ciencia da Operacao aceita em homologacao (evidencia `nfe.cienciasHomologacao >= 1`, plano 60-10); se a homologacao so devolver cStat 137, emitir uma NF-e de homologacao destinada ao CNPJ; (4) so entao definir `NFE_DISTRIBUICAO_AMBIENTE=producao`.

## Known Stubs

None.

## Threat Flags

None - sem superficie nova alem do servico SOAP previsto no threat model (T-60-31..36 e T-60-41 mitigados e cobertos por teste: verificacao do servidor sempre ligada, erros so com err.code, limites de 5/20 MiB, 40 lotes e 30 s, espera persistida, regra de entrada da Pitfall 8, parse sem entidades, padrao homologacao).

## Self-Check: PASSED

Arquivos criados (util, servico, teste) e commits 7f0709ae, e6bd860a, 28fcf1b9 confirmados no historico do branch worktree-agent-ae840a28d60644abc.
