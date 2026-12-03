---
phase: 60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf
plan: 06
subsystem: notas-fiscais-ui
tags: [nfse, adn, nextjs, vinculo, contas-receber]
status: complete

requires:
  - phase: 60-02
    provides: recarregarChave em NotasFiscais, botao Buscar notas na Receita
  - phase: 60-04
    provides: GET/POST /cobranca/notas/sugestoes-vinculo
  - phase: 60-05
    provides: GET /cobranca/notas/buscar-receita/status
provides:
  - receita-util.ts (funcoes puras, sem imports) e checar-receita.mjs
  - proxies admin GET status, GET sugestoes-vinculo, POST sugestoes-vinculo/:id/:acao
  - StatusBuscaReceita (linha de status) e SugestoesVinculo (painel Vincular/Descartar/Desfazer)
affects: [60-10]

actuals:
  tokens: 14000
  tasks: 3
  commits: 3
plan_head_before: 9bbc1cf5402293569546d67cd48a6e9f4af40db7
plan_head_after: 9cb1bf00d1f0d0b39016dc0c5ffdb24001250d09

key-files:
  created:
    - apps/frontend/src/app/contas-receber/_shared/receita-util.ts
    - apps/frontend/scripts/checar-receita.mjs
    - apps/frontend/src/app/api/cobranca/notas/buscar-receita/status/route.ts
    - apps/frontend/src/app/api/cobranca/notas/sugestoes-vinculo/route.ts
    - apps/frontend/src/app/api/cobranca/notas/sugestoes-vinculo/[id]/[acao]/route.ts
    - apps/frontend/src/app/contas-receber/_componentes/status-busca-receita.tsx
    - apps/frontend/src/app/contas-receber/_componentes/sugestoes-vinculo.tsx
  modified:
    - apps/frontend/src/app/contas-receber/notas/page.tsx

key-decisions:
  - "Erro interno (ultimoErro) nunca chega a tela: linhaStatusBusca so diz 'A ultima tentativa falhou.'"
  - "Ultima execucao = a do ADN, com a do vinculo como alternativa; novas/atualizadas vem de adn.resumo.prestadorCriadas/prestadorAtualizadas (contrato real do 60-01/60-05)"
  - "Bloco nfe do status segue o contrato do 60-09 (resumo.entradasCriadas, esperaAte, ultimoErro); null com a flag desligada"
  - "Painel some quando nao ha sugestoes nem erro nem mensagem; abre sozinho so se houver pendentes"

requirements-completed: [REC60-07, REC60-08]
completed: 2026-12-03
---

# Phase 60 Plan 06: Revisao de vinculos e status da busca na Receita Summary

A pagina /contas-receber/notas mostra uma linha com o estado da busca na Receita e um painel recolhivel de sugestoes de vinculo (Vincular, Descartar) e vinculos automaticos recentes (Desfazer), tudo por tres proxies admin com lista branca.

## Tasks

| Task | Commit | Resultado |
| ---- | ------ | --------- |
| 1 - Funcoes puras + checar-receita.mjs | 1b302839 | 15 casos em Node (normalizacao defensiva, motivos, diferenca em centavos, mensagens 404/409, plural, fuso America/Sao_Paulo, erro nao vaza, bloco NF-e) |
| 2 - Tres proxies admin | 630d0849 | requireAdminSession antes de backendFetch, id 1-10 digitos, acao confirmar/rejeitar/desfazer, nenhum corpo repassado; casos estaticos em checar-receita.mjs |
| 3 - Componentes e pagina | 9cb1bf00 | linha de status (polling de 5 s so em andamento), painel de sugestoes com uma chamada por linha, integracao em notas/page.tsx |

## Verificacao

- RED confirmado antes de cada implementacao: checar-receita.mjs falhou com modulo inexistente (Task 1) e com ENOENT nas rotas (Task 2).
- `node apps/frontend/scripts/checar-receita.mjs`: 15 casos de funcoes + casos estaticos das 3 rotas, exit 0.
- `npx tsc --noEmit -p apps/frontend/tsconfig.json`: exit 0 apos cada task.
- `checar-notas.mjs`, `checar-pa-tokens.mjs`, `checar-shell-rotas.mjs`: exit 0.
- `npm --workspace @orcamento/frontend run build`: verde; `apps/frontend/next-env.d.ts` restaurado e nao commitado.
- Acceptance: "^import" em receita-util.ts = 0; America/Sao_Paulo = 1 (>=1); requireAdminSession na rota [acao] = 2; req.json/text/formData = 0; dangerouslySetInnerHTML = 0; console. = 0; SugestoesVinculo em page.tsx = 2.
- Revisao visual no navegador nao feita (fica para a verificacao da fase).

## Deviations from Plan

None - plano executado como escrito. Observacoes: a chamada de aoMudar incrementa recarregarChave, o que faz o painel recarregar uma segunda vez (inofensivo, sem efeito colateral); o contrato de status usa os nomes reais do 60-05 (adn.resumo.prestadorCriadas) e do 60-09 (nfe.resumo.entradasCriadas).

## Known Stubs

None.

## Threat Flags

None. T-60-25 (requireAdminSession antes de backendFetch, checado estaticamente), T-60-26 (id/acao em lista branca, sem corpo repassado) e T-60-27 (tudo como texto React, ultimoErro nunca exibido, sem console.log) mitigados.

## Self-Check: PASSED

- Os 8 arquivos (7 criados, 1 modificado) existem no worktree.
- Commits 1b302839, 630d0849 e 9cb1bf00 sao ancestrais de HEAD; `git rev-list --count 9bbc1cf5..HEAD` = 3 antes deste SUMMARY.
