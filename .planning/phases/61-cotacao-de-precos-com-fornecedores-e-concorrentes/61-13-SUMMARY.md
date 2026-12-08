---
phase: 61-cotacao-de-precos-com-fornecedores-e-concorrentes
plan: 13
subsystem: backend/cotacoes
status: complete
tags: [chatwoot, email, whatsapp, pacing, audit, purchase-order]
requires: ["61-01", "61-03", "61-05", "61-06", "61-07", "61-08", "61-18", "61-19"]
provides:
  - "cotacao-envio.util: LIMITE_WHATSAPP_POR_HORA, ESPERA_MINIMA_S, ESPERA_MAXIMA_S, ESPERA_MAXIMA_MS, planejarCanais, calcularEspera, nomeAnexoCotacao, nomeAnexoPedido, emailValido"
  - "CotacaoEnvioService: canais, listarEnvios, enviarCotacao, enviarPedido (type ResultadoEnvio)"
  - "EnviarDto and CotacaoEnvioController: GET :id/canais, GET :id/envios, POST :id/fornecedores/:fornecedorId/enviar, POST pedidos/:pedidoId/enviar (admin only)"
  - "CotacaoEnvioModule filled (imports CotacoesModule, CotacaoLinkModule, CotacaoPedidoModule, ChatwootModule; provides CotacaoEmailService and CotacaoEnvioService)"
affects: [61-14, 61-15, 61-16]
tech-stack:
  added: []
  patterns: ["one channel implementation shared by cotacao and pedido through a PacoteEnvio", "audit rows hold codes and ids only", "in-memory pacing queue plus hourly cap per process"]
key-files:
  created:
    - apps/backend/src/modules/cotacoes/cotacao-envio.util.ts
    - apps/backend/src/modules/cotacoes/cotacao-envio.util.test.ts
    - apps/backend/src/modules/cotacoes/cotacao-envio.service.ts
    - apps/backend/src/modules/cotacoes/cotacao-envio.service.test.ts
    - apps/backend/src/modules/cotacoes/dto/cotacao-envio.dto.ts
    - apps/backend/src/modules/cotacoes/cotacao-envio.controller.ts
    - apps/backend/src/modules/cotacoes/cotacao-envio.http.test.ts
  modified:
    - apps/backend/src/modules/cotacoes/cotacao-envio.module.ts
decisions:
  - "Channel state returned by GET canais is the public shape { ativo } or { ativo, motivo }: the e-mail state of the resolver carries host, user and password and the Chatwoot state carries the inbox id, so neither is exposed"
  - "The WhatsApp hourly cap is consulted once per request, before link and spreadsheet are prepared, and a refusal is HTTP 429 (code CANAL_INDISPONIVEL) with nothing sent; the e-mail channel is not limited by it"
  - "When every channel that was attempted failed (no channel sent), the first failure is thrown with its mapped status (ENVIO_FALHOU 502, CANAL_INDISPONIVEL 409, CONTATO_AUSENTE 422); with at least one success the answer is 200 with one result per channel. The audit rows are written in both cases"
  - "Channels skipped by the plan (off, no contact, already sent) are reported as status ignorado with the code and the reason, and write no audit row; when every requested channel is skipped the first skip is thrown instead"
  - "WhatsApp sends are serialized through a promise queue so two simultaneous requests cannot skip the 3 to 9 s spacing, and a per-supplier in-flight guard turns a double click into 409 JA_ENVIADO"
  - "CotacaoEmailService already builds the HTML from the text (61-03), so the send passes only the plain text; no HTML parameter was added"
  - "The cotacao send requires status ABERTA (COTACAO_NAO_EDITAVEL otherwise); the order send accepts ABERTA or FECHADA"
metrics:
  tasks: 3
  completed: 2026-12-08
actuals:
  tokens: 25200
  tasks: 3
  commits: 3
plan_head_before: 35827ab8a352c1b4755ab8918dc39ab726877f5c
plan_head_after: ebfc49141747aebbe1686a572fcb369703e7f9e3
---

# Phase 61 Plan 13: Sending the cotacao and the purchase order Summary

Explicit, audited, paced and human-confirmed sends of the cotacao (D-13, D-16, D-17, D-19) and of the purchase order (D-15) to one supplier per request, over the dedicated Chatwoot inbox (WhatsApp) and/or the comercial@ e-mail account, with every collaborator mocked in tests.

## What was built

- **cotacao-envio.util.ts** (pure): `planejarCanais` decides per requested channel (deduplicated, WhatsApp before e-mail) between `enviar` and `pular` with `CANAL_INDISPONIVEL` (resolver reason), `CONTATO_AUSENTE` (no valid normalized WhatsApp or e-mail) or `JA_ENVIADO`; an empty or unknown request is an error result. `calcularEspera` returns the remaining spacing, never above 9000 ms. `nomeAnexoCotacao` and `nomeAnexoPedido` keep only letters, digits and dashes. `emailValido` mirrors the single-address rule of the e-mail service.
- **CotacaoEnvioService**:
  - `canais` returns the public state of both channels, the link validity and per supplier only booleans (valid WhatsApp, valid e-mail, active link) plus the date of the latest successful send per channel. No contact, token, host, user, password or inbox id appears in the payload.
  - `listarEnvios` returns up to 200 rows newest first with the supplier code and order number, never a phone or e-mail.
  - `enviarCotacao` follows the confirmar, ABERTA, items and supplier checks, plans the channels, reserves the hourly WhatsApp slot, then gets the link through `garantirLink` and the supplier xlsx through `gerarModeloXlsx` (failures become the warnings `link_indisponivel` and `planilha_indisponivel`). The text is built only by `montarMensagemCotacao` from item name, quantity and unit. WhatsApp: pacing wait, `garantirConversa` on the dedicated inbox, `sendOutgoingMessage`, then `sendAttachment` (failure is the warning `planilha_nao_enviada`), and the supplier `chatwootConversationId` is updated. E-mail: `CotacaoEmailService.enviar` with the xlsx attached.
  - `enviarPedido` reuses exactly the same channel code through a shared package (text, subject, attachment, audit fields): `obterParaEnvio` (cancelled is 409), cotacao ABERTA or FECHADA, recipients from the supplier row of the order, `montarMensagemPedido`, `obterPdf` attached as `PC-NNNN.pdf` (failures: `pdf_indisponivel`, `pdf_nao_enviado`).
  - Every attempt writes a `CotacaoEnvio` row (tipo, canal, status, erroCodigo, conversation id, pedidoCompraId). Collaborator errors are mapped to codes (`CHATWOOT_NAO_CONFIGURADO` to `CANAL_INDISPONIVEL`, `TELEFONE_INVALIDO` and e-mail or WhatsApp invalid to `CONTATO_AUSENTE`, everything else `ENVIO_FALHOU`); messages of collaborators are never forwarded.
- **EnviarDto / CotacaoEnvioController / CotacaoEnvioModule**: four admin-only routes (`THROTTLE_SENSITIVE` on the two POSTs, `ParseUUIDPipe` on every id), body `{ canais: 1 to 2 unique of chatwoot|email, confirmar: boolean, reenviar?: boolean }` with no recipient fields. `cotacoes.module.ts` and `app.module.ts` were not touched; the reserved-module assertion in `cotacao-modulos.test.ts` was not touched either (metadata keys only, as agreed).

## Verification

- `cotacao-envio.util`: 28 tests; `cotacao-envio.service`: 43 tests; `cotacao-envio.http`: 25 tests (96 in total, all green).
- `npm --prefix apps/backend run test -- cotacao --no-coverage`: 34 suites passed, 1 skipped (pre-existing), 953 tests passed, 2 skipped.
- `cotacoes-athos.guard`: 6 tests passed (no Athos write path).
- `(cd apps/backend && npx tsc --noEmit -p tsconfig.json)`: exit 0.
- A throwaway Nest DI check (deleted afterwards) compiled `CotacaoEnvioModule` with the real module graph (Cotacoes, Link, Pedido, Chatwoot, Quotes, Athos) and resolved `CotacaoEnvioService`.
- Test files contain only `*.exemplo.test` hosts; Chatwoot, e-mail, link, spreadsheet and PDF services are `jest.fn()` mocks, so no real Chatwoot, SMTP or storage is reachable.

## Deviations from Plan

None in scope or files. Two judgment calls are recorded in the decisions above because the plan left them open: the 429 for the hourly cap is thrown before any send (instead of per-channel), and a request where every attempted channel failed answers with the mapped error status instead of 200 (the audit rows are still written). Two small protections were added beyond the plan text under Rule 2 (correctness of the "one send at a time" contract): the WhatsApp promise queue and the in-flight guard against double clicks.

## Known limits and notes

- Pacing, the 30 per hour cap and the in-flight guard are per process (in memory), as the plan specifies; a restart or a second backend replica resets them.
- The text states "A planilha com os itens segue em anexo" whenever the xlsx was generated; if the WhatsApp attachment call then fails, the warning `planilha_nao_enviada` tells the operator, but the text already sent cannot be changed.
- The real WhatsApp bridge behaviour of `garantirConversa` (source_id of Channel::Api) is still the manual check of plan 61-16; nothing here exercises the live Chatwoot.

## Known Stubs

None.

## Threat Flags

None. All new surface (four admin routes, outbound Chatwoot and SMTP) is covered by the plan's threat register (T-61-56 to T-61-62), with the mitigations tested: whitelist builders only, no recipient in the DTO, confirmar/JA_ENVIADO/pacing/cap, scans proving no phone, e-mail, link or token in logs, audit rows and list payloads.

## Self-Check: PASSED

- Files: all eight files of the plan exist (7 created, `cotacao-envio.module.ts` modified).
- Commits: 763e7141, 0708a069 and ebfc4914 are ancestors of HEAD.
