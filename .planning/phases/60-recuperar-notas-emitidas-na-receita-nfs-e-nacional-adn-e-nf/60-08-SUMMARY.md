---
phase: 60-recuperar-notas-emitidas-na-receita-nfs-e-nacional-adn-e-nf
plan: 08
subsystem: frontend-notas-entrada
tags: [nextjs, notas-entrada, nfse, nfe, proxy, admin-shell]
status: complete

requires:
  - phase: 60-07
    provides: GET /cobranca/notas-entrada, :id/xml, :id/pdf (backend)
provides:
  - util puro das notas de entrada (normalizar resposta, query com lista branca, situacao, nome de arquivo)
  - proxies Next autenticados de lista e download (xml/pdf em binario)
  - pagina /notas-entrada com filtros na URL e item de menu proprio
affects: [60-10]

actuals:
  tokens: 11000
  tasks: 3
  commits: 3
plan_head_before: 9bbc1cf5402293569546d67cd48a6e9f4af40db7
plan_head_after: c5da8579b413845b1e4b5c62cb65216771096370

key-files:
  created:
    - apps/frontend/src/app/notas-entrada/notas-entrada-util.ts
    - apps/frontend/src/app/notas-entrada/notas-entrada-lista.tsx
    - apps/frontend/src/app/notas-entrada/page.tsx
    - apps/frontend/scripts/checar-notas-entrada.mjs
    - apps/frontend/src/app/api/cobranca/notas-entrada/route.ts
    - apps/frontend/src/app/api/cobranca/notas-entrada/[id]/[arquivo]/route.ts
  modified:
    - apps/frontend/src/components/admin-shell/admin-shell.tsx
    - apps/frontend/scripts/checar-shell-rotas.mjs

key-decisions:
  - "Item de menu proprio no nivel raiz ('Notas de Entrada', /notas-entrada) em vez de filho de Contas a Receber, para nao misturar as areas"
  - "Util sem imports (type stripping); sanitizacao do nome de arquivo reimplementada localmente"
  - "Filtros na URL (tipo, de, ate, busca, canceladas); busca com atraso de 300 ms; erros de download mostram so a mensagem tratada"

requirements-completed: [REC60-09]
---

# Phase 60 Plan 08: Pagina Notas de Entrada Summary

Pagina /notas-entrada lista as NFS-e contratadas (e as NF-e de compra quando a SEFAZ estiver ligada) com filtros na URL e downloads de XML e PDF por proxies que exigem sessao de administrador; nada toca Contas a Pagar nem o Athos.

## Tasks

| Task | Commit | Resultado |
| ---- | ------ | --------- |
| 1. Util puro + checagem Node | 9afc6a65 | 5 funcoes e 2 tipos; 8 casos em checar-notas-entrada.mjs (vermelho observado: modulo inexistente) |
| 2. Proxies de lista e download | 65b004be | lista branca fechada, id so digitos, arquivo xml\|pdf, sessao antes de backendFetch; 3 casos estaticos (vermelho observado: rota inexistente) |
| 3. Pagina, menu e contrato | c5da8579 | tabela pa-table com situacao e botoes XML/PDF (desabilitados sem XML completo, com explicacao), item de menu, rota em checar-shell-rotas |

## Verification

- `node apps/frontend/scripts/checar-notas-entrada.mjs`: 11 casos OK.
- `npx tsc --noEmit -p apps/frontend/tsconfig.json`: exit 0.
- `checar-shell-rotas.mjs` (inclui OK /notas-entrada), `checar-pa-tokens.mjs`, `checar-notas.mjs`: exit 0, sem FALHA.
- Acceptance greps: `^import` no util = 0; `incluirCanceladas` no util = 1; `/notas-entrada` no admin-shell e no checar-shell-rotas = 1 cada; `dangerouslySetInnerHTML|console.` na lista = 0; `req.json|text|formData` na rota de lista = 0.
- `npm --workspace @orcamento/frontend run build`: exit 0; rotas `/notas-entrada`, `/api/cobranca/notas-entrada` e `/api/cobranca/notas-entrada/[id]/[arquivo]` presentes. `next-env.d.ts` restaurado, nao commitado.
- Pendente (manual, na verificacao da fase): revisao visual de /notas-entrada.

## Deviations from Plan

None - plan executed as written. Notas de processo: a escrita foi interrompida por limite de API entre as Tasks 1 e 2; os arquivos foram relidos e estavam completos. A pagina importa AdminShell de `@/components/admin-shell/admin-shell` (caminho canonico da Fase 58) e RecursosBootstrap de `contas-receber/_shared`, como a pagina de Notas Fiscais. O bloco `<style>` local dos filtros (.pa-filtros etc.) replica o de contas-receber/notas/page.tsx; nenhuma classe ou token novo foi criado.

## Known Stubs

None.

## Threat Flags

None. T-60-28 (sessao antes de backendFetch, checado estaticamente), T-60-29 (id so digitos, arquivo em lista fechada, nome saneado de novo por baixarArquivo) e T-60-30 (tudo texto React, sem console, erro so com mensagem do corpo) mitigados.

## Self-Check: PASSED

Arquivos criados presentes; commits 9afc6a65, 65b004be e c5da8579 sao ancestrais de HEAD.
