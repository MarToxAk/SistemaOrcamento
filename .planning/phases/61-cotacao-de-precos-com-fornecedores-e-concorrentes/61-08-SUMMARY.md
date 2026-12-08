---
phase: 61-cotacao-de-precos-com-fornecedores-e-concorrentes
plan: 08
subsystem: backend/cotacoes + frontend public page
status: complete
tags: [public-link, token, throttling, nestjs, nextjs, public-shell]
requires: ["61-01", "61-03", "61-05", "61-06", "61-17"]
provides:
  - "gerarTokenLink, tokenLinkValido, classificarLink, montarUrlLink, montarLinhasDoLink, LIMITES_COTACAO_PUBLICA"
  - "CotacaoLinkService (gerar, revogar, garantirLink, obterPublica, responderPublica), exported from CotacaoLinkModule"
  - "Admin POST/DELETE /cotacoes/:id/fornecedores/:fornecedorId/link; public GET cotacao/publica/:token and POST cotacao/publica/:token/respostas"
  - "Public page /cotacao/[token] with proxy /cotacao/[token]/responder outside /api"
affects: [61-13, 61-16]
tech-stack:
  added: []
  patterns: ["same token generator, generic-error contract and in-memory limiter order as the pesquisa public controller", "validate then write: link submissions reuse validarLinhas and gravarRespostas (origem LINK)"]
key-files:
  created:
    - apps/backend/src/modules/cotacoes/cotacao-link.util.ts
    - apps/backend/src/modules/cotacoes/cotacao-link.util.test.ts
    - apps/backend/src/modules/cotacoes/cotacao-link.service.ts
    - apps/backend/src/modules/cotacoes/cotacao-link.test.ts
    - apps/backend/src/modules/cotacoes/cotacao-link.admin.controller.ts
    - apps/backend/src/modules/cotacoes/cotacao-link.public.controller.ts
    - apps/backend/src/modules/cotacoes/cotacao-link.http.test.ts
    - apps/backend/src/modules/cotacoes/dto/cotacao-link.dto.ts
    - apps/frontend/src/lib/cotacao-publica.ts
    - apps/frontend/src/app/cotacao/[token]/page.tsx
    - apps/frontend/src/app/cotacao/[token]/cotacao-fornecedor.tsx
    - apps/frontend/src/app/cotacao/[token]/responder/route.ts
    - apps/frontend/scripts/checar-cotacao-publica.mjs
  modified:
    - apps/backend/src/modules/cotacoes/cotacao-link.module.ts
    - apps/frontend/scripts/checar-shell-rotas.mjs
decisions:
  - "Public view shows the supplier's own price as comma text via formatarPrecoParaCsv (12,125 for 3 decimals), never the ambiguous dot form"
  - "Status ABERTA is required for read and answer (classificarLink); re-checked inside the write transaction together with the token, so a closed, cancelled or rotated link at write time answers the same generic INDISPONIVEL (satisfies the 61-18 T-61-90 assumption)"
  - "APP_BASE_URL is resolved before the token is stored, so a missing base URL changes nothing"
metrics:
  tasks: 3
  completed: 2026-12-08
actuals:
  tokens: 36000
  tasks: 3
  commits: 3
plan_head_before: 8d9ca2c47a2243384dd659766ddaec9bed757560
plan_head_after: 889e7ef114263870fc1b191b02cf288738d5ad3c
---

# Phase 61 Plan 08: Public supplier link Summary

A supplier opens a random 48-hex link with no login, types unit prices (and optional prazo and observacao) per item, and can reopen and correct until the cotacao closes or the link expires or is revoked; replies enter the same review table as CSV, marked LINK and PENDENTE.

## What was built

- **Task 1** (`403ec09d`): link util, DTOs and `CotacaoLinkService`. `gerar` rotates the token on every call, `revogar` keeps the token and sets `linkRevogadoEm`, `garantirLink` reuses an active link. `obterPublica` and `responderPublica` answer one generic INDISPONIVEL for malformed (no DB query), unknown, expired (exact boundary), revoked, rotated and non-ABERTA cotacao (RASCUNHO, FECHADA, CANCELADA).
- **Task 2** (`00110772`): public controller (`@Public`, `@SkipThrottle`, limiters real IP / route / token with the real IP trusted only with a valid internal key), admin controller (`@AdminOnly`, `THROTTLE_SENSITIVE`), `CotacaoLinkModule` filled (imports `CotacoesModule`, exports the service). `cotacoes.module.ts` and `app.module.ts` untouched.
- **Task 3** (`889e7ef1`): `/cotacao/[token]` page (PublicShell, noindex, no-referrer, server-resolved state), client form, proxy `/cotacao/[token]/responder` forwarding only the four typed fields plus `x-client-ip`, `checar-cotacao-publica.mjs` and the shell-route row.

## Verification

- `cotacao-link.util`: 31 tests; `cotacao-link` (service): 32; `cotacao-link.http`: 19 (floors 28 across util and service, 14 for HTTP).
- `npm --prefix apps/backend run test -- cotacao --no-coverage`: 20 suites, 604 tests passed (includes `cotacao-modulos`, left in its relaxed form).
- `npx tsc --noEmit` for backend and frontend: exit 0.
- `checar-cotacao-publica.mjs`: 13 OK lines; `checar-shell-rotas.mjs --rota=/cotacao/[token]`: `OK /cotacao/[token]` (full run: no FALHA); `checar-public-shell.mjs`, `checar-propostas-rotas.mjs`, `checar-cotacoes-rotas.mjs`: exit 0.
- Acceptance greps: `@Public()` = 1, `@AdminOnly()` = 1, `robots` in page = 1, `admin-shell` in client component = 0; no diff in `cotacoes.module.ts` or `app.module.ts`; `package-lock.json` unchanged.

## Deviations from Plan

**1. [Rule 3 - Blocking] Error code spelling.** The plan says `FORNECEDOR_NAO_ENCONTRADA`; the frozen `cotacoes.errors.ts` declares `FORNECEDOR_NAO_ENCONTRADO`, which is used (same as 61-05).

**2. [Rule 1 - Test harness] HTTP test uses wide limiters for the flow tests.** All requests come from one local socket and the shared socket bucket allows 20 per minute; the main describe injects large limiters and the 429 cases build their own tiny ones.

**3. [Rule 2 - Correctness] URL built before storing the token.** Without `APP_BASE_URL`, `gerar` fails with LINK_INDISPONIVEL before changing the stored token, so the previous link keeps working.

Otherwise executed as written. `npm ci --ignore-scripts` and `prisma:generate` were run (node_modules was missing; lockfile unchanged). Backend ESLint could not be run (no `eslint.config.*` in the repo).

## Known Stubs

None.

## Threat Flags

None beyond the plan's threat model. T-61-32 (format check before any query, one generic answer, three limiters), T-61-33 (fixed whitelist view, serialization test scans forbidden keys and the token), T-61-34 (DTO whitelist, supplier only from the token, two-token isolation test), T-61-35 (limiters, 200 items, field caps), T-61-36 (state re-checked in the transaction, closed/revoked/rotated tested), T-61-37 (token never logged, test captures Logger output), T-61-38 (shared price grammar, PENDENTE gate) are mitigated.

## Self-Check: PASSED

All created files exist; commits `403ec09d`, `00110772` and `889e7ef1` are ancestors of HEAD.
