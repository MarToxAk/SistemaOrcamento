---
phase: 61-cotacao-de-precos-com-fornecedores-e-concorrentes
plan: 15
subsystem: frontend/cotacoes
status: complete
tags: [nextjs, comparison, purchase-order, sending, confirmation-dialog, one-at-a-time-queue]
requires: ["61-10", "61-11", "61-13", "61-14", "61-19"]
provides:
  - "tipos-comparacao.ts: types of the comparison, orders, channels and send log"
  - "comparacao.ts: rotuloCobertura, destaqueDaOferta, contarOfertas, montarEscolhasManuais, podeGerarPedidos, podeEnviarCotacao, podeEnviarPedido, podeEnviarPor, rotuloErroEnvio, rotuloCanal, rotuloAviso, textoResultadoEnvio, proximaFila, iniciarEnvioFila, concluirEnvioFila, pararFila"
  - "Stage 4 page /cotacoes/[id]/comparacao (matrix + purchase orders) and stage 5 page /cotacoes/[id]/envio (channels, suppliers, queue, orders, send log)"
affects: [61-16]
tech-stack:
  added: []
  patterns: ["pure module with a single import (precos) and structural local types", "queue state in a ref so the 'one send at a time' check is synchronous", "dialog without recipient fields: body is only canais, confirmar: true and reenviar"]
key-files:
  created:
    - apps/frontend/src/app/cotacoes/_shared/tipos-comparacao.ts
    - apps/frontend/src/app/cotacoes/_shared/comparacao.ts
    - apps/frontend/scripts/checar-cotacao-comparacao.mjs
    - apps/frontend/src/app/cotacoes/_componentes/comparacao-tabela.tsx
    - apps/frontend/src/app/cotacoes/_componentes/pedidos-painel.tsx
    - apps/frontend/src/app/cotacoes/[id]/comparacao/page.tsx
    - apps/frontend/src/app/cotacoes/_componentes/confirmar-envio.tsx
    - apps/frontend/src/app/cotacoes/_componentes/envio-painel.tsx
    - apps/frontend/src/app/cotacoes/[id]/envio/page.tsx
  modified: []
decisions:
  - "destaqueDaOferta marks the server-chosen winner as melhor even in a tie; the other offers with an equal price are empate (compared as decimal text, so 10.0000 equals 10.00)"
  - "The queue never auto-advances: after each send the panel offers 'Confirmar o envio para <next>' which reopens the same dialog; an entry that failed can be retried (back to aguardando) inside the open dialog with Reenviar"
  - "Queue state lives in a ref mirrored to state, so iniciarEnvioFila throws synchronously when another send is in flight and the dialog then sends nothing"
  - "The dialog shows Reenviar only after the server answered JA_ENVIADO (HTTP 409 or an ignorado channel result) and hides Confirmar once a channel was delivered"
  - "Unknown server warnings are dropped instead of shown, so raw server text never reaches the log or the dialog"
metrics:
  tasks: 3
  completed: 2026-12-08
actuals:
  tokens: 19200
  tasks: 3
  commits: 3
plan_head_before: 6a63cb96353ec887b31ece4d1d3aa40d29d7a003
plan_head_after: c01d14e91802d56a85e443ee01f5e4a7f5c0e01c
---

# Phase 61 Plan 15: Comparison, purchase orders and sending screens Summary

Stages 4 and 5 of the cotacao workflow: an honest accepted-prices comparison with per-supplier coverage and a Nao comparavel label, optimized or hand-chosen purchase orders with PDF download and cancel, and a confirmed, one-at-a-time Envio stage for quotations and orders with a clean send log.

## What was built

- **Task 1** (`27debe5c`): `tipos-comparacao.ts` (types only, fields as returned by plans 61-10 and 61-13) and `comparacao.ts`, a pure module with one import (`compararDecimais` from `./precos`) and 16 exported functions. `checar-cotacao-comparacao.mjs` runs 35 `OK` cases (every behavior line plus static scans: no `parseFloat`, `toFixed` or `Number(` in the new shared files, no money arithmetic in the comparison components, no recipient input, `console.` or raw HTML in the send components).
- **Task 2** (`c56f6f3a`): `comparacao-tabela.tsx` (item x supplier matrix with price, prazo, line total, Menor preco / Empate pills, supplier header with coverage label, total, Nao comparavel and Menor total, pending-price warning with a link to Respostas, optimized total with per-supplier subtotals and items nobody quoted, radio per cell in manual mode), `pedidos-painel.tsx` (mode switch, Gerar pedidos disabled with the reason, orders table with PC-NNNN, supplier, items, total, status, Baixar PDF, Cancelar with `window.confirm`, link to Envio) and the page loading comparison and orders in parallel.
- **Task 3** (`c01d14e9`): `confirmar-envio.tsx` (`pa-modal` naming the supplier and what is sent, channel checkboxes disabled with the reason from `podeEnviarPor`, Reenviar after JA_ENVIADO, Confirmar envio, body only `{ canais, confirmar: true, reenviar? }`, per-channel result lines, 429 and channel errors shown inside the dialog), `envio-painel.tsx` (Canais card, Fornecedores table with badges and last-send dates, queue with progress list, Parar fila and a per-supplier confirmation, orders card, send log with friendly error labels) and the page loading channels, send log and orders in parallel.

## Verification

- `node apps/frontend/scripts/checar-cotacao-comparacao.mjs`: 35 `OK`, no `FALHA`, exit 0 (required at least 22).
- `npx tsc --noEmit -p apps/frontend/tsconfig.json`: exit 0, no `error TS`.
- `checar-shell-rotas.mjs` full run: exit 0, 29 `OK` lines, including all five cotacao stages (`/cotacoes`, `[id]`, `respostas`, `concorrentes`, `comparacao`, `envio`).
- `checar-recursos-bootstrap.mjs` for both new pages: all `OK`, no `FALHA`.
- `checar-cotacoes-ui.mjs` (39 OK), `checar-cotacao-csv.mjs` (56 OK), `checar-cotacoes-rotas.mjs` (101 OK): exit 0.
- Acceptance greps: `^import` in `comparacao.ts` = 1; `export function` = 16; `montarEscolhasManuais` in `pedidos-painel.tsx` = 2; `parseFloat|toFixed|reduce(` in `comparacao-tabela.tsx` = 0; `pedidos/` in `pedidos-painel.tsx` = 2; `confirmar: true` in `confirmar-envio.tsx` = 2; `proximaFila` in `envio-painel.tsx` = 2; recipient inputs in the dialog = 0. `checar-shell-rotas.mjs`, the layout and `package-lock.json` were not edited; no dependency added.
- The human checks (visual matrix, PDF layout, real delivery over WhatsApp and e-mail) are left to plan 61-16, as the plan states.

## Deviations from Plan

None in scope or files. Judgment calls inside the plan text, all recorded in the decisions above: the tie rule of `destaqueDaOferta`, the "Confirmar o envio para <next>" button as the way the queue asks for each supplier's own confirmation, and the extra helpers (`contarOfertas`, `podeEnviarCotacao`, `podeEnviarPedido`, `rotuloCanal`, `rotuloAviso`, `iniciarEnvioFila`, `concluirEnvioFila`, `pararFila`) needed by the screens. `comparacao.ts` declares small structural parameter types locally instead of importing the shared types, to stay at the single import the acceptance criterion requires.

## Known Stubs

None.

## Threat Flags

None beyond the plan's threat model. T-61-74 (one request at a time, a dialog per supplier, Reenviar for repeats, queue that waits for each confirmation), T-61-75 (no recipient field; body only canais, confirmar, reenviar; static scan), T-61-76 (log renders codes and friendly labels only; no `console.`), T-61-77 (Nao comparavel, coverage, pending warning with link, optimized total separate with items nobody quoted), T-61-78 (no arithmetic; static scan), T-61-79 (React text only, no raw HTML) are mitigated. No new endpoint, no Athos access, no real Chatwoot, SMTP or SEFAZ call.

## Self-Check: PASSED

All nine files exist; commits `27debe5c`, `c56f6f3a` and `c01d14e9` are ancestors of HEAD.
