---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
reviewed: 2026-11-29T00:00:00Z
depth: standard
files_reviewed: 59
files_reviewed_list:
  - apps/backend/prisma/migrations/20261129150000_add_proposta_enviada_chatwoot/migration.sql
  - apps/backend/prisma/schema.prisma
  - apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts
  - apps/backend/src/modules/propostas/dto/propostas.dto.ts
  - apps/backend/src/modules/propostas/propostas-chatwoot.controller.ts
  - apps/backend/src/modules/propostas/propostas-chatwoot.service.ts
  - apps/backend/src/modules/propostas/propostas-envio-limite.util.test.ts
  - apps/backend/src/modules/propostas/propostas-envio-limite.util.ts
  - apps/backend/src/modules/propostas/propostas.enviar-chatwoot.http.test.ts
  - apps/backend/src/modules/propostas/propostas.enviar-chatwoot.test.ts
  - apps/backend/src/modules/propostas/propostas.errors.ts
  - apps/backend/src/modules/propostas/propostas.module.ts
  - apps/backend/src/modules/propostas/propostas.service.ts
  - apps/frontend/public/modelo-itens-proposta.csv
  - apps/frontend/scripts/checar-chatwoot-gate.mjs
  - apps/frontend/scripts/checar-csv-itens.mjs
  - apps/frontend/scripts/checar-envio-chatwoot.mjs
  - apps/frontend/scripts/checar-globals-css.mjs
  - apps/frontend/scripts/checar-pa-tokens.mjs
  - apps/frontend/scripts/checar-propostas-rotas.mjs
  - apps/frontend/scripts/checar-public-shell.mjs
  - apps/frontend/scripts/checar-recursos-bootstrap.mjs
  - apps/frontend/scripts/checar-sem-mudanca-comportamento.mjs
  - apps/frontend/scripts/checar-shell-rotas.mjs
  - apps/frontend/scripts/visual-gate-chatwoot.mjs
  - apps/frontend/scripts/visual-verificar.mjs
  - apps/frontend/scripts/visual/_lib.mjs
  - apps/frontend/src/app/configuracoes/templates/templates-manager.tsx
  - apps/frontend/src/app/contas-receber/[idcliente]/_abas/aba-gerar-boleto.tsx
  - apps/frontend/src/app/contas-receber/_shared/recursos-bootstrap.tsx
  - apps/frontend/src/app/contas-receber/admin-shell.tsx
  - apps/frontend/src/app/cupons/page.tsx
  - apps/frontend/src/app/globals.css
  - apps/frontend/src/app/orcamento/[id]/approve/page.tsx
  - apps/frontend/src/app/orcamento/[id]/page.tsx
  - apps/frontend/src/app/orcamento/[id]/status/page.tsx
  - apps/frontend/src/app/orcamento/novo/page.module.css
  - apps/frontend/src/app/orcamento/novo/page.tsx
  - apps/frontend/src/app/orcamento/page.tsx
  - apps/frontend/src/app/page.tsx
  - apps/frontend/src/app/pesquisa/[token]/pesquisa-cliente.tsx
  - apps/frontend/src/app/propostas/[id]/page.tsx
  - apps/frontend/src/app/propostas/_componentes/acoes-proposta.tsx
  - apps/frontend/src/app/propostas/_componentes/colar-lista-modal.tsx
  - apps/frontend/src/app/propostas/_shared/enviar-chatwoot.ts
  - apps/frontend/src/app/propostas/_shared/importar-csv.ts
  - apps/frontend/src/app/propostas/_shared/tipos.ts
  - apps/frontend/src/app/propostas/page.tsx
  - apps/frontend/src/app/status/page.tsx
  - apps/frontend/src/components/admin-shell/admin-shell.tsx
  - apps/frontend/src/components/admin-shell/empresa-resumo.tsx
  - apps/frontend/src/components/chatwoot-gate/chatwoot-gate-estado.tsx
  - apps/frontend/src/components/chatwoot-gate/chatwoot-gate-logica.ts
  - apps/frontend/src/components/chatwoot-gate/use-chatwoot-gate.ts
  - apps/frontend/src/components/password-gate.tsx
  - apps/frontend/src/components/public-shell/contraste.ts
  - apps/frontend/src/components/public-shell/public-shell.tsx
  - apps/frontend/src/components/recursos-bootstrap.tsx
  - apps/frontend/src/lib/propostas-rotas.ts
findings:
  critical: 1
  warning: 5
  info: 7
  total: 13
  necessity: 1
status: issues_found
---

# Phase 58: Code Review Report

**Reviewed:** 2026-11-29
**Depth:** standard
**Files Reviewed:** 59
**Status:** issues_found

## Summary

Scope: diff `bac1ee7..HEAD`. The visual migration itself is clean. I diffed the logic and prop lines of every migrated page against the base. The fetch URLs, handlers, state and `href`/`on*`/`disabled` props are unchanged, apart from the intended D-16/D-17/D-18 changes. `checar-sem-mudanca-comportamento`, `checar-chatwoot-gate`, `checar-csv-itens`, `checar-propostas-rotas` and `checar-envio-chatwoot` all pass. The backend suites `propostas.enviar-chatwoot*` and `propostas-envio-limite` pass (38 tests). No `dangerouslySetInnerHTML` was introduced. Every class listed in the removed `globals.css` blocks is unreferenced (no remaining users found). No new `href` is built from untrusted data.

The substantive problems are in the new, intentionally behavior-changing parts:

- **POST `/propostas/:id/enviar-chatwoot` is effectively unauthenticated and trusts a client-supplied `conversationId`.** This is a weaker model than the existing quote resend, which uses a server-stored conversation id.
- The global send limiter can be exhausted by anyone.
- The Chatwoot gate on `/propostas` has no origin binding.
- The CSV reader has a few edge-case bugs.

Necessity assessment: `necessity-review.md` was read. One necessity finding (WR-05).

## Critical Issues

### CR-01: Chatwoot send route lets any caller push any proposal PDF into any existing conversation (client-chosen `conversationId`, no binding, open proxy)

**File:** `apps/backend/src/modules/propostas/propostas-chatwoot.controller.ts:25-31`, `apps/backend/src/modules/propostas/propostas-chatwoot.service.ts:37-69`, `apps/frontend/src/lib/propostas-rotas.ts:56-57`

**Evidence:**
- The proxy allow-list opens `POST /api/propostas/:uuid/enviar-chatwoot` with the internal key only (`exigeAdmin` is false, no session needed). `GET /api/propostas` is also open, so proposal UUIDs are enumerable.
- The body's `conversationId` is an arbitrary integer (`@IsInt @Min(1) @Max(INT4_MAX)`). The service only checks that the conversation exists (`verificarConversa`). It never ties the conversation to the proposal, to its client, or to the caller.
- The `/propostas` Chatwoot gate is purely client-side. It is an in-browser check, so it protects nothing at this API layer.
- Contrast with `QuotesService.resendPdfToChatwoot` (`quotes.service.ts:1207-1212`). It takes the conversation id from the quote stored server-side (`quote.conversationId`), never from the request.

**Consequences:**
- Anyone who can reach the frontend can send the company's official proposal PDF (prices, customer name, CNPJ, bank data) to any real customer's WhatsApp or e-mail conversation, under the company's identity. Rate: 3/min per proposal, 20/min globally, so about 1,200 messages per hour.
- The 404 vs 200/409 difference (`CONVERSA_NAO_ENCONTRADA`) is also an oracle for enumerating valid Chatwoot conversation ids.
- D-25 accepted "internal key only", but the mitigations it lists (existence check, throttle) do not bound the destination. The throttle limits the rate, not who can send or where.

**Fix:** Bind the destination server-side and do not trust the body.
- Option A (preferred): require that the conversation belongs to the proposal's customer. Read the conversation (`getConversation` already returns `meta.sender.id`) and compare it with the proposal's customer or Chatwoot contact. Reject on mismatch with 403.
- Option B: require a short-lived signed token minted when the Chatwoot context is validated, or the admin key.
- Independently, return the same generic error for "conversation not found" and "proposal not sendable" so the endpoint is not an oracle.

```ts
// propostas-chatwoot.service.ts, after verificarConversa returns the payload
const sender = conversa?.meta?.sender?.id;
if (proposta.chatwootContactId == null || sender !== proposta.chatwootContactId) {
  throw new PropostaError("CONVERSA_NAO_ENCONTRADA", "Conversa nao encontrada.", 404);
}
```

## Warnings

### WR-01: The global send quota is consumed before the proposal is validated, so anyone can lock out the feature

**File:** `apps/backend/src/modules/propostas/propostas-chatwoot.service.ts:38-44`, `apps/backend/src/modules/propostas/propostas-envio-limite.util.ts:42-48`

**Issue:**
- `limitador.tentar(id)` runs before `findUnique`, and it accepts any well-formed UUID.
- A caller who sends 20 requests per minute with random UUIDs fills the global window (`global: 20`). Every legitimate send then gets 429 `ENVIO_LIMITE` for the rest of that minute.
- The route needs no credentials beyond what the open proxy supplies. The per-IP `@Throttle` (10/min) is applied to the frontend proxy's address, not to the end user.

**Fix:**
- Look up the proposal first, so unknown ids cost nothing, and only then call `tentar(id)`.
- Or count global attempts only after a successful `findUnique`.
- Do the cheap checks (404, 409 for missing PDF or invalid status) before consuming quota.

### WR-02: The `/propostas` gate checks only `event.source === window.parent`, with no origin check and no frame-ancestors policy

**File:** `apps/frontend/src/components/chatwoot-gate/use-chatwoot-gate.ts:51`, `apps/frontend/src/components/chatwoot-gate/chatwoot-gate-logica.ts:138-146`, `apps/frontend/next.config.mjs`

**Issue:**
- Any site can iframe `/propostas/...`. The repo sets no `X-Frame-Options` and no CSP `frame-ancestors`. The framing page is then `window.parent` and passes the strict check.
- It can post `{conversation:{id:N}}` to set an arbitrary `conversationId`, which enables the send button.
- `event.origin` is never compared with the Chatwoot origin.
- When the page is top-level, `window.parent === window`, so a message posted by the page itself also satisfies `source === parent`. The 3.5 s timeout hides this, so it is harmless but unintended.

**Fix:**
- Compare `event.origin` with a configured Chatwoot origin (e.g. `NEXT_PUBLIC_CHATWOOT_ORIGIN`).
- Add `Content-Security-Policy: frame-ancestors <chatwoot origin>` for `/propostas*` and `/orcamento*` in `next.config`.
- Exclude the self-parent case: `source !== window` (or `window.parent !== window`) in `aceitaMensagem`.

### WR-03: CSV separator detection reads only the first physical line, so a leading blank line or a title row defeats comma files

**File:** `apps/frontend/src/app/propostas/_shared/importar-csv.ts:105-118`

**Evidence:** I ran `interpretarCsvItens("\nitem,quantidade\nA,1\n")`. It returns "O CSV precisa de cabeçalho com as colunas item e quantidade." `detectarSeparador` breaks at the first newline outside quotes. With a blank first line the counts are 0/0, it falls back to `;`, and the whole comma-separated header becomes one column. The same happens with a title row before the header. A user exporting from some tools (a leading blank line or BOM plus blank) gets a misleading "missing header" error although the file is valid.

**Fix:** Detect the separator on the first non-blank record.

```ts
for (let i = 0; i < texto.length; i += 1) {
  const c = texto[i];
  if (c === '"') entreAspas = !entreAspas;
  else if (!entreAspas) {
    if (c === "\n" || c === "\r") { if (pontoEVirgula + virgula > 0) break; else continue; }
    ...
```

### WR-04: Stale line-number map and notices after a failed CSV analysis

**File:** `apps/frontend/src/app/propostas/_componentes/colar-lista-modal.tsx:95-97, 64-68, 124-127`

**Issue:**
- `aoEscolherArquivo` calls `setMapaLinhas(leitura.linhasOrigem)` and `setAvisosCsv` before `await analisar(...)`.
- If the server analysis fails (network or 5xx), `analisar` returns early with `setErro` and leaves the previous `linhas` untouched.
- The previously rendered preview, built from other text, is then shown with the new CSV's `mapaLinhas`. `linhaExibida` displays wrong "line" numbers (D-28) and the `custo` notice for a different file.

**Fix:** Clear `linhas` before re-analysing, or commit `mapaLinhas` and `avisosCsv` only after `analisar` succeeds.

```ts
setLinhas(null);
setMapaLinhas(leitura.linhasOrigem);
setAvisosCsv(leitura.avisos);
await analisar(leitura.texto);
```

### WR-05: Necessity (cargo-culted pattern): `forwardRef(() => ChatwootModule)` where no cycle exists

**File:** `apps/backend/src/modules/propostas/propostas.module.ts:1,22`
**Category:** necessity
**Issue:**
- `forwardRef` is only needed for a circular module import. `ChatwootModule` (`integrations/chatwoot/chatwoot.module.ts`) imports nothing.
- The service injects `ChatwootService` with a plain constructor parameter, no `@Inject(forwardRef(...))`. So the `forwardRef` is inert.
- It was likely copied from `EfiModule`, which does have a cycle. It misleads readers into thinking a cycle exists.

**Fix:** `imports: [AthosModule, QuotesModule, ChatwootModule]`.

## Info

### IN-01: Chatwoot error detail is swallowed, which hurts diagnosis

**File:** `apps/backend/src/modules/propostas/propostas-chatwoot.service.ts:79-82, 95-97, 105-112`
**Issue:**
- `catch {}` discards the axios error. `sendAttachment` failures (401 bad token, 413, 422, timeout) all log the same line and map to 502.
- In `verificarConversa`, only 404 is distinguished.
- Not logging the payload is correct (D-25d), but the HTTP status and axios code are safe to log.

**Fix:** Capture `e` and log `status` and `code` only (never `response.data` or the config/headers).

### IN-02: CSV reader edge cases that fail quietly or confusingly

**File:** `apps/frontend/src/app/propostas/_shared/importar-csv.ts:40-100, 135-138`
**Issue:** I verified each of these with a script.
- An unmatched `"` opening a field swallows the rest of the file into one record. Rows after it vanish and no error is shown. Only a garbled row appears in the preview.
- Tab-delimited files (Excel "Text") are not recognized and give the generic header error.
- `normalizarQuantidade("1,234.56")` yields `1,23456`. The server then flags it, which is acceptable. `"1,234"` (US thousands) passes as 1.234. It is inherently ambiguous, so just document it.
- `ERRO_LINHAS` and `ERRO_CARACTERES` say "Cole em partes menores" although the user imported a file.

**Fix:** Report "aspas sem fechamento" when `entreAspas` is still true at EOF. Add `\t` to separator detection. Adjust the copy to "divida o arquivo".

### IN-03: URL fallback parameters in the gate are dead code (verbatim carry-over)

**File:** `apps/frontend/src/components/chatwoot-gate/chatwoot-gate-logica.ts:88-96`
**Issue:**
- `parseMaybeNumber(params.get("chatid"))` returns `0` (not `undefined`) when the parameter is absent, because `Number(null) === 0`. So `?? parseMaybeNumber(params.get("conversationId"))` is never evaluated.
- `conversationId`, `conversation_id`, `chatwoot_contact_id` and `contact_id` are therefore ignored. This was preserved on purpose (documented in 58-06-SUMMARY).
- Now that `/propostas` uses the hook, the dead fallbacks are shared by more pages.

**Fix:** Use `const n = parseMaybeNumber(v); return n && n > 0 ? n : undefined` per parameter, but only in a deliberate behavior-change plan.

### IN-04: The confirmation dialog does not identify the recipient

**File:** `apps/frontend/src/app/propostas/_componentes/acoes-proposta.tsx:310`
**Issue:**
- `window.confirm("Enviar a proposta ... ao cliente pelo Chatwoot?")` shows neither the contact nor the conversation id.
- `conversationId` is refreshed by every parent message, so it can change while the page stays open.
- The server sends to whatever id the page last held. A wrong-customer send is easy and irreversible.

**Fix:** Include the Chatwoot contact name or conversation number in the prompt, and re-handshake (`fetch-info`) right before sending.

### IN-05: Misleading labels and stale comments

**File:** `apps/frontend/src/components/chatwoot-gate/chatwoot-gate-estado.tsx:48-53`, `apps/frontend/src/components/public-shell/public-shell.tsx:8`
**Issue:**
- The gate offers "Abrir painel publico de producao (/status)". `/status` is now the admin kanban inside `AdminShell` (D-30), so the label "publico" is wrong. The gate is also shown for `/propostas`, where the link is irrelevant.
- The `PublicShell` header comment says the server component `pesquisa/[token]/page.tsx` also renders it, but that file is unchanged in this phase.

**Fix:** Pass `mostrarLinkStatus={false}` from the propostas pages and rename the label. Update the comment.

### IN-06: Pre-existing DOM-XSS sink in `showToast` (not introduced here)

**File:** `apps/frontend/src/app/status/page.tsx:64-67`, `apps/frontend/src/app/orcamento/page.tsx:85`
**Issue:**
- `wrapper.innerHTML` interpolates `message` unescaped.
- In `/status` the message includes `numeroordem` from the SSE JSON payload (`Pedido #${ordem}`).
- `/status` is reachable outside Chatwoot, so a hostile or compromised event source gets script execution there.

**Fix:** Build the toast with `textContent` for the body, or escape `message`.

### IN-07: Clipboard feedback in the CSV modal is not announced

**File:** `apps/frontend/src/app/propostas/_componentes/colar-lista-modal.tsx` (`instrucaoAviso` span, ~line 196)
**Issue:** "Instrução copiada." and "Selecione e copie o texto." appear in a plain `<span>`. Screen-reader users get no confirmation. The fallback path (clipboard blocked inside the Chatwoot iframe) is exactly the case where the textarea must be found.

**Fix:** Add `role="status"` (or `aria-live="polite"`) to the span.

## Fix Status

Applied on 2026-11-29 on branch `feat/fase-58-padronizacao-visual` (one commit per finding, `fix(58): <ID> ...`).

| ID | Status | Notes |
|----|--------|-------|
| CR-01 | fixed: requires human verification | Backend binds the send to the proposal customer: after `getConversation`, the conversation sender (`phone_number`, `email`, `identifier`) must match the proposal's `contatoTelefone`/`contatoEmail` or the phone/e-mail inside `clienteSnapshot`/`clienteOverride` (phones by digits, +55 and 9th digit tolerant; e-mails case-insensitive). No contact on the proposal gives 409 `CLIENTE_SEM_CONTATO`; no match gives 409 `CONVERSA_DE_OUTRO_CLIENTE`. The 404 for a nonexistent conversation is kept. The route stays behind the internal key (orchestrator decision). pt-BR messages mapped in the frontend (`mensagemErroEnvioChatwoot`). Jest cases: phone, e-mail, mismatch, no-contact, log without PII. Note: the 404/409 difference still discloses whether a conversation id exists. |
| WR-01 | fixed | The per-proposal limiter (3/min) runs after the proposal lookup. A separate global limiter (60/min) counts every attempt, including unknown UUIDs. |
| WR-02 | fixed: requires human verification | Strict gate (`/propostas`) now also requires `event.origin` to equal the expected parent origin: `NEXT_PUBLIC_CHATWOOT_ORIGIN` (invalid value fails closed), else `location.ancestorOrigins[0]`, else the `document.referrer` origin (ignored when it is the page's own origin); with none of them, only the window check stays. The page's own window is no longer accepted as parent. `/orcamento` unchanged. No CSP/`frame-ancestors` header was added (out of scope by decision). |
| WR-03 | fixed | The separator is detected on the first line with content; blank lines and separator-only lines before the header are skipped. |
| WR-04 | fixed | `analisar` clears the preview before each new analysis, so a failure no longer leaves the old preview with the new line map. |
| WR-05 | fixed | `forwardRef` was inert (`ChatwootModule` has no imports and the service uses a plain constructor injection); replaced with a direct import. |
| IN-01 | not fixed | Out of the requested scope (diagnostic logging only). |
| IN-02 | fixed | Unclosed quote gives an explicit error with the opening line; TAB separator supported; file wording ("Divida o arquivo em partes menores"); file input also accepts `.tsv`/`.txt`. The `1,234` thousands ambiguity stays as is (server flags it). |
| IN-03 | not fixed | Dead URL fallbacks are a deliberate carry-over; changing them needs a behavior-change plan. |
| IN-04 | partially fixed | The confirm text now shows the conversation number. The re-handshake before sending was not added (not trivial); the server-side customer binding from CR-01 covers the wrong-customer case. |
| IN-05 | fixed | `/propostas` pages pass `mostrarLinkStatus={false}`; the label is now "Abrir painel de producao (/status)" (no "publico"); the `PublicShell` comment points to `pesquisa-cliente.tsx`. |
| IN-06 | fixed | Both `showToast` functions (`/status`, `/orcamento`) build DOM nodes with `textContent`; no `innerHTML` is left in `src`. |
| IN-07 | fixed | The clipboard feedback span is always rendered with `role="status"` and `aria-live="polite"`. |

**Verification:** all `apps/frontend/scripts/checar-*.mjs` exit 0; `tsc --noEmit` clean in frontend and backend; `next build` OK; `jest src/modules/propostas` 745 passed, 13 skipped (pre-existing skips), 0 failed. Run in the main checkout (no worktree).

---

_Reviewed: 2026-11-29_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
