---
phase: 60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf
plan: 10
subsystem: nfse-nacional
tags: [nfe, sefaz, manifestacao, ciencia-da-operacao, evento-210210, xmldsig, nota-entrada, homologacao]
status: complete

requires:
  - phase: 60-09
    provides: NfeDistribuicaoService, ambiente (lerAmbienteNfe, origemNfe, tpAmbNfe, montarOpcoesTls), resumos de NF-e com cienciaStatus pendente
  - phase: 60-07
    provides: colunas cienciaStatus, cienciaEm, cienciaTentativas, cienciaUltimoErro em NotaEntrada
provides:
  - util puro do evento 210210 (montagem, assinatura XMLDSig RSA-SHA1, envelope SOAP 1.1/1.2, leitura do retorno)
  - NfeManifestacaoService.registrarCienciasPendentes com travas (flag, ambiente, 30 por ciclo, 3 tentativas, so terceiros)
  - ciencia no orquestrador (ordem ADN, NF-e, ciencia, vinculo) atras da mesma flag, com nfe.ciencias e erros "ciencia"
affects: [60-06]

actuals:
  tokens: 15000
  tasks: 3
  commits: 3
plan_head_before: db994f08af98261957cbe3f62bbc323ec8662135
plan_head_after: 5fcc351d96669ccfdf62549cbbbad5c5a963d0d1

key-files:
  created:
    - apps/backend/src/modules/integrations/nfse/nfe-manifestacao.util.ts
    - apps/backend/src/modules/integrations/nfse/nfe-manifestacao.service.ts
    - apps/backend/src/modules/integrations/nfse/nfe-manifestacao.test.ts
  modified:
    - apps/backend/src/modules/integrations/nfse/dfe-receita.service.ts
    - apps/backend/src/modules/integrations/nfse/dfe-receita.test.ts
    - apps/backend/src/modules/integrations/nfse/nfse.module.ts

key-decisions:
  - "Mesma flag NFE_DISTRIBUICAO_ATIVA e mesmo NFE_DISTRIBUICAO_AMBIENTE do plano 60-09 governam a ciencia: nao ha segunda flag; so o texto exato producao usa URL de producao, tpAmb 1 e origem sefaz (T-60-42)"
  - "HTTP diferente de 200 ou resposta sem retEnvEvento e tratado como falha de comunicacao: nao conta tentativa e interrompe o ciclo (evita queimar as 3 tentativas por indisponibilidade da SEFAZ)"
  - "Chave malformada (nao 44 digitos) ou com o CNPJ da propria empresa nas posicoes 6 a 19 vira sem_necessidade sem nenhum envio"
  - "Falha ao montar/assinar o evento ou ao gravar no banco interrompe o ciclo sem contar tentativa; logs so com err.code (Prisma P####, rede) e contagens"

requirements-completed: [REC60-11]
---

# Phase 60 Plan 10: Ciencia da Operacao (210210) automatica da NF-e Summary

Ciencia da Operacao automatica para cada NF-e de compra recebida so como resumo, assinada com o A1 (XMLDSig RSA-SHA1) e enviada ao RecepcaoEvento, atras da mesma flag desligada por padrao e, quando ligada, apontada para a homologacao; nenhuma requisicao real foi feita a SEFAZ.

## Tasks

| Task | Commit | Resultado |
| ---- | ------ | --------- |
| 1 - Util do evento 210210 | ffc97c84 | `montarEventoCiencia` (Id `ID210210`+chave+`01`, cOrgao 91, validacoes de chave/CNPJ/tpAmb/idLote/dhEvento), `assinarEvento` (RSA-SHA1, SHA1, C14N 1.0, enveloped, Signature depois de infEvento), `montarEnvelopeEvento`/`cabecalhosEvento` (SOAP 1.2 padrao ou 1.1), `interpretarRetEnvEvento` e `registradoOuDuplicado` (135, 136, 573), `formatarDhEvento` (-03:00), `urlRecepcaoEvento`; 20 testes com certificado descartavel, incluindo verificacao da assinatura e falha ao alterar um byte |
| 2 - NfeManifestacaoService | 976889f6 | flag estrita, ambiente por NFE_DISTRIBUICAO_AMBIENTE (padrao homologacao), candidatas por origem do ambiente, 30 por ciclo em sequencia, 3 tentativas, nunca para a propria empresa, rede/HTTP/resposta ilegivel sem tentativa e com interrupcao, erros so com err.code; 35 testes novos (55 no arquivo) |
| 3 - Orquestrador e modulo | 5fcc351d | ciencia entre a consulta de NF-e e o vinculo, so com a flag; roda mesmo com a consulta em "aguarde" ou com excecao; `nfe.ciencias` e `erros: "ciencia"`; `NfeManifestacaoService` em providers e exports; 5 testes novos |

## Contrato para os proximos planos

- `ResultadoBuscaReceita.nfe` agora e `ResumoNfeComCiencias | null` (`ResumoNfe & { ciencias: ResumoCiencias | null }`); `ciencias` e `null` quando a ciencia lancou excecao. `erros` aceita `"ciencia"`. Quando a consulta de NF-e falhou (`nfe` nulo) os numeros da ciencia vao so para o log (`ciencias=status:enviadas+duplicadas/rejeitadas`).
- `ResumoCiencias`: `status` (`desligada | ok | erro`), `enviadas`, `duplicadas`, `rejeitadas`, `ignoradas`, `interrompidoPorRede`.
- `status().nfe.cienciasHomologacao` (plano 60-09) passa a ser preenchido por este plano: conta `NotaEntrada` de origem `sefaz-hom` com `cienciaStatus` `enviada`.
- Plano 60-06 (UI): o tipo do POST ganhou `nfe.ciencias`; nenhuma alteracao no controller foi necessaria (o tipo antigo `ResumoNfe | null` continua aceitando o novo).

## Verificacao

- `npm --prefix apps/backend run test -- dfe-receita nfe-manifestacao nfe-distribuicao --no-coverage`: 3 suites, 148 testes verdes. `npx tsc --noEmit -p tsconfig.json` em apps/backend: exit 0.
- RED observado antes de cada implementacao: modulo `nfe-manifestacao.util` ausente (util movido temporariamente para fora para provar o vermelho); modulo `nfe-manifestacao.service` ausente; `Expected 5 arguments, but got 6` em dfe-receita.
- Criterios de aceite: util `rsa-sha1` = 1, `rsa-sha256` = 0, `210210` = 4; servico `NFE_DISTRIBUICAO_ATIVA` = 2, `NFE_DISTRIBUICAO_AMBIENTE` = 2, `console.|.delete(|rejectUnauthorized` = 0, `NFSE_NACIONAL_AMBIENTE` = 0; modulo `NfeManifestacaoService` = 3; orquestrador `registrarCienciasPendentes` = 1. Testes provam: flag desligada nao chama axios nem Prisma nem o certificado; so `tpEvento` 210210 sai; sem NFE_DISTRIBUICAO_AMBIENTE (e com `PRODUCAO`) o POST vai para a URL de homologacao com tpAmb 2 e so `producao` exato usa producao com tpAmb 1.
- Nenhuma chamada real a SEFAZ (homologacao ou producao) nem ao ADN: axios, certificado (gerado em memoria) e Prisma falsos em todos os testes. Nenhuma dependencia nova (`git diff --stat -- apps/backend/package.json` vazio).

### Gate final da fase 60 (rodado a partir da raiz do worktree)

| Comando | Resultado |
| ------- | --------- |
| `npm --prefix apps/backend run test -- nfe-manifestacao nfe-distribuicao dfe-receita nfse-adn-importacao --no-coverage` | exit 0, 4 suites, 175 testes verdes |
| `validar-cadeia-descartavel.sh` (4 tabelas, sem deriva em `NfseEmitida|DfeSincronizacao|NfseEventoAdn|NfseSugestaoVinculo|NotaEntrada`) | exit 0 ("conferencia devolveu '4'", "sem deriva") |
| Suite completa do backend contra a linha de base | exit 0: 3431 testes, 0 falhas, 0 suites falhas (as 2 falhas pre-existentes de `AthosService - anexarContaPagar` nao ocorreram neste ambiente; o criterio aceita ate 2 so dessa suite) |
| `tsc --noEmit` backend e frontend | exit 0 e exit 0 |
| `checar-notas`, `checar-receita`, `checar-notas-entrada`, `checar-shell-rotas`, `checar-pa-tokens` | todos exit 0 |
| `npm --workspace @orcamento/frontend run build` | exit 0; `apps/frontend/next-env.d.ts` restaurado com `git checkout --` |
| `docker ps -a ... validar-cadeia-descartavel|pg-fase60` | 0 containers sobrando |
| `grep -c "NFE_DISTRIBUICAO_AMBIENTE=homologacao" deploy/stack.env.example` | 1 |
| `git diff --stat -- apps/backend/package.json` | vazio |

Pendente (humano, fora do gate automatico): revisao visual manual no navegador de /contas-receber/notas (botao, selos, sugestoes, status) e /notas-entrada.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical functionality] `xMotivoLote` no retorno do lote**
- **Found during:** Task 2
- **Issue:** `interpretarRetEnvEvento` devolvia so `{ cStatLote, eventos }`; sem o motivo do lote, uma rejeicao de lote (cStat diferente de 128, sem retEvento) gravaria `cienciaUltimoErro` apenas com o codigo, sem o motivo exigido pelo plano ("cStat N: xMotivo").
- **Fix:** o retorno ganhou o campo `xMotivoLote` (leitura so do cabecalho do lote, antes do primeiro retEvento); testes do util ajustados.
- **Files modified:** nfe-manifestacao.util.ts, nfe-manifestacao.test.ts
- **Commit:** 976889f6

Notas de processo (sem desvio de comportamento): o teste de `dfe-receita.test.ts` do plano 60-09 que comparava `nfe` com `RESUMO_NFE` foi atualizado para incluir `ciencias`, porque o fake de ciencia agora devolve um resumo por padrao. `jest` imprime "A worker process has failed to exit gracefully" na execucao conjunta das 4 suites; as suites passam e a mensagem nao aparece ao rodar `nfe-manifestacao` isolado.

## Gate de homologacao

**Estado: PENDENTE (passo humano, depois do deploy).** Nada disso foi executado aqui: os executores nao enviam nenhuma requisicao real a SEFAZ (Ciencia da Operacao e um evento juridico irreversivel).

Sequencia obrigatoria antes de producao:

1. Deploy com `NFE_DISTRIBUICAO_ATIVA=true` e `NFE_DISTRIBUICAO_AMBIENTE` ausente ou `homologacao` (somente depois de confirmar que nenhum outro sistema consome o NSU do CNPJ).
2. Apertar "Buscar notas na Receita" em /contas-receber/notas.
3. Obter pelo menos UMA Ciencia (210210) aceita na homologacao (cStat 135/136, ou 573 duplicidade). Evidencia: `GET /cobranca/notas/buscar-receita/status` com `nfe.cienciasHomologacao >= 1`, ou linha `NotaEntrada` de origem `sefaz-hom` com `cienciaStatus = enviada`. Se a homologacao so devolver cStat 137 (nada distribuido), emitir uma NF-e de homologacao destinada ao CNPJ.
4. Registrar aqui data, ambiente e cStat da ciencia aceita:
   - Data: ______  Ambiente: homologacao  cStat: ______
5. So entao definir `NFE_DISTRIBUICAO_AMBIENTE=producao` no stack.env da VPS, de forma deliberada. Rejeicao na homologacao (cStat de erro, em `cienciaUltimoErro`) bloqueia o gate e deve ser corrigida antes de qualquer producao; o layout do evento (ASSUMED A5, baseado na implementacao aberta sped-nfe) so e provado nesse passo.

## Known Stubs

None.

## Threat Flags

None - sem superficie nova alem do servico SOAP RecepcaoEvento previsto no threat model (T-60-37..T-60-40 e T-60-42 mitigados e cobertos por teste: so candidatas do ambiente, checagem do CNPJ do emitente na chave, 30 por ciclo, tpEvento fixo, padrao homologacao, erros so com err.code, teste de nao vazamento da chave privada, round trip da assinatura).

## Self-Check: PASSED

Arquivos criados (util, servico, teste) e commits ffc97c84, 976889f6 e 5fcc351d confirmados no historico do branch worktree-agent-aacfb0f6aee23b2f8.
