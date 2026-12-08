---
phase: 61-cotacao-de-precos-com-fornecedores-e-concorrentes
plan: 03
subsystem: backend/cotacoes + backend/integrations/chatwoot + deploy
status: complete
tags: [chatwoot, smtp, env-contract, message-builders]
requires: ["61-01"]
provides:
  - "cotacao-canais.util: resolverCanalChatwoot, resolverCanalEmail, resolverValidadeLinkDias, resolverCanais, CanalEstado"
  - "ChatwootContatosService.garantirConversa and ChatwootSaidaError (exported by ChatwootModule)"
  - "cotacao-mensagem.util: montarMensagemCotacao/Pedido, montarAssuntoCotacao/Pedido, textoParaHtml, limparLinhaUnica, formatarQuantidade"
  - "CotacaoEmailService (canal, enviar) on COTACAO_SMTP_*"
  - "Seven COTACAO_* variables in both compose files and both env examples (sending disabled by default)"
affects: [61-13, 61-16]
tech-stack:
  added: []
  patterns: ["pure channel resolvers over a plain env Record", "whitelist input types for outbound messages", "deploy contract test over compose and env examples"]
key-files:
  created:
    - apps/backend/src/modules/cotacoes/cotacao-canais.util.ts
    - apps/backend/src/modules/cotacoes/cotacao-canais.util.test.ts
    - apps/backend/src/modules/cotacoes/cotacoes-deploy.env.test.ts
    - apps/backend/src/modules/cotacoes/cotacao-mensagem.util.ts
    - apps/backend/src/modules/cotacoes/cotacao-mensagem.util.test.ts
    - apps/backend/src/modules/cotacoes/cotacao-email.service.ts
    - apps/backend/src/modules/cotacoes/cotacao-email.service.test.ts
    - apps/backend/src/modules/integrations/chatwoot/chatwoot-contatos.service.ts
    - apps/backend/src/modules/integrations/chatwoot/chatwoot-contatos.service.test.ts
  modified:
    - apps/backend/src/modules/integrations/chatwoot/chatwoot.module.ts
    - deploy/docker-compose.vps.yml
    - deploy/docker-compose.box.vps.yml
    - deploy/stack.env.example
    - .env.example
decisions:
  - "The channel resolver parses CHATWOOT_AUTOMATION_INBOX_IDS like the automation (default 1,21) but also drops empty entries, so an empty list disables nothing"
  - "Contact search accepts only exact digit equality of phone_number; a 422 on contact creation triggers exactly one re-search"
  - "Pedido (purchase order) messages are also capped at 3500 characters with a continuation line; the grand total is always kept"
  - "Config keys are read only as COTACAO_SMTP_*; the e-mail service builds its env Record from VARIAVEIS_EMAIL_COTACAO"
metrics:
  tasks: 3
  completed: 2026-12-08
actuals:
  tokens: 36000
  tasks: 3
  commits: 3
plan_head_before: e303c66607c1d19afd2a6d64f0490a0cb7b57350
plan_head_after: 178ead8b
---

# Phase 61 Plan 03: Supplier outreach channels Summary

Channel resolvers, per-store environment contract, a Chatwoot contact/conversation creator for the dedicated inbox, whitelist message builders and the comercial@ e-mail sender, all proven with mocked axios and nodemailer.

## What was built

- **Task 1** (`51f21af4`): `cotacao-canais.util.ts` (pure) plus the seven `COTACAO_*` variables in `deploy/docker-compose.vps.yml`, `deploy/docker-compose.box.vps.yml`, `.env.example` and `deploy/stack.env.example` (six empty, `COTACAO_LINK_VALIDADE_DIAS` 7; compose uses `${NAME:-}` / `${...:-7}`). `cotacoes-deploy.env.test.ts` enforces the contract. Edits were scoped appends; the BOM of `.env.example` and the existing encodings were kept.
- **Task 2** (`07a7995a`): `ChatwootContatosService.garantirConversa` (search, create, contact_inbox link, reuse of open/pending/snoozed conversation, create conversation) and `ChatwootSaidaError`; registered in `providers` and `exports` of `ChatwootModule`. Logs carry only the step and HTTP status.
- **Task 3** (`178ead8b`): `cotacao-mensagem.util.ts` (whitelist inputs, 3500-character cap without cutting a line, single-line subjects) and `CotacaoEmailService` on `COTACAO_SMTP_*` only (max 5 attachments / 10 MB, conservative recipient regex, transport error mapped to `ENVIO_FALHOU` logging only the error code).

## Verification

- `npm --prefix apps/backend run test -- cotacao-canais cotacoes-deploy.env`: 2 suites, 67 tests pass.
- `... -- chatwoot-contatos`: 18 tests pass; `... -- chatwoot`: 14 suites, 254 tests pass (existing suites green).
- `... -- cotacao-mensagem cotacao-email`: 2 suites, 40 tests pass (24 + 16); `... -- cotacao`: 5 suites, 104 tests pass.
- `npx tsc --noEmit -p apps/backend/tsconfig.json` exits 0.
- Acceptance greps: `COTACAO_` count 7 in both compose files; `^COTACAO_` count 7 in both env examples; `ChatwootContatosService` count 3 in the module; `COTACAO_SMTP_HOST` present in the e-mail service. `package-lock.json` unchanged (`npm ci --ignore-scripts` only).

## Deviations from Plan

**1. [Rule 1 - Bug] Literal U+2028/U+2029 written into a regex literal**
- **Found during:** Task 3 test run (TS1161 unterminated regex).
- **Fix:** replaced with `new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029]", "g")` (constant `CONTROLES`); no literal line-separator characters remain in the sources.
- **Commit:** `178ead8b` (never committed in the broken form).

Otherwise none: the plan was executed as written. The plan-commit ledger was created before the first task commit (`e303c666`), so `commits: 3` is measured.

## Notes for later plans

- 61-13 composes `garantirConversa` with `ChatwootService.sendOutgoingMessage` / `sendAttachment`, and reads channels via `resolverCanais` / `CotacaoEmailService.canal()`.
- The exact `source_id` behavior of the Channel::Api WhatsApp bridge (research assumption A1) is still to be confirmed manually in plan 61-16.
- `COTACAO_CHATWOOT_INBOX_ID` must be set per store to a dedicated API inbox outside `CHATWOOT_AUTOMATION_INBOX_IDS`; nothing was applied to any stack.

## Known Stubs

None.

## Threat Flags

None. T-61-09 to T-61-13 are mitigated as planned (automation-list collision disables the channel, whitelist message inputs, empty compose defaults and secret-free reasons/logs, control-character stripping and recipient regex, exact digit phone match). No network endpoint or Athos access was added; no real Chatwoot, SMTP or `.env` file was touched.

## Self-Check: PASSED

All 9 created and 5 modified files exist; commits `51f21af4`, `07a7995a` and `178ead8b` are ancestors of HEAD.
