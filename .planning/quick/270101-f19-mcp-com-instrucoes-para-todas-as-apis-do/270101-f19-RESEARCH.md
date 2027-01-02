# Research: MCP with instructions for all APIs of this system

Written by the orchestrator on 2027-01-01 from the code and from the running MCP (read only). PLANNING ONLY.

## User request
"Plan an MCP with the instructions for all the APIs I have." Interpreted as all HTTP APIs of this system (this repository), for both stores.
External systems (chat, bank, mail) are out of scope unless the user says otherwise.
The IBS/CBS check (quick 270101-epu) stays OPTIONAL by user decision: the MCP instructions recommend it, nothing enforces it.

## Locked constraints
- No push, merge or deploy without asking. Never write to production in tests. Both stores. Public repository: no tokens, hostnames, store data, prices.
- Every write is called only after the person confirms; show before and after (existing MCP rule, keep).

## Facts
- About 211 endpoints in about 40 controllers under apps/backend/src. Areas: athos (products, composition, quotes, sales, payables, receivables, customers),
  quotes, propostas, cotacoes, cobranca (boletos, e-mail, notes), quotes/:id/nfse, pesquisa, pdf-templates, chatwoot, efi, pdv, events.
- Swagger exists but is disabled when NODE_ENV=production (main.ts), and only part of the controllers have ApiOperation: cobranca, quotes, nfse, pdf-templates, pesquisa have none or almost none. Generated text alone is not enough.
- Auth: global InternalAuthGuard (x-internal-api-key), one shared key, all or nothing; some routes need x-admin-api-key; some are Public (webhooks, tokens of customers and suppliers).
- Rate limit: global throttler. Binary answers exist (PDF, XML, ZIP) and multipart uploads.
- An MCP already runs for one store: Python, FastMCP (mcp 1.30.0), httpx, streamable HTTP, stateless, 18 curated tools with read/write annotations,
  write-ahead log of previous values, Portuguese docstrings, retries only on 429. It covers products, composition, quotes (list, view, create, status), payables, banks, customers and corrections.
  It holds one API token and its only access control is a secret path in the URL. Its description says margins are not recalculated: outdated once PR 113 is merged.
- Nothing equivalent was found for the other store.

## Recommendation to evaluate
- Evolve the existing MCP instead of a second one. Not 211 tools: it floods the model context and makes wrong calls likely.
- Keep curated tools for daily work; add a small catalogue: list areas and operations, read the instructions of one operation, call a read operation, call a write operation with explicit confirmation.
- Catalogue = OpenAPI generated from the code at build time (static file, no Swagger in production) + hand-written instructions per operation or area (when to use, required fields, side effects, traps, order of calls).
  A test fails when an endpoint has no catalogue entry, so the instructions never fall behind.
- Risk class for every operation: read; write; sensitive (moves money state, contacts a customer or supplier, issues, cancels or manifests fiscal documents, deletes, batch changes); blocked (webhooks, public token pages, tracking pixel, SSE, health).
  Blocked can never be called; sensitive is off by default and enabled per operation by configuration.
- Secret URL alone is too weak once the catalogue can issue invoices or cancel boletos: plan real authentication.
- One instance per store, same code, different configuration; the store name must appear in every write confirmation.

## Traps worth putting in the instructions
- Payables: marking as paid requires idfuncionario; never change the due date in the payment PATCH; no special characters in observacao; the attachment endpoint can fail intermittently.
- Products: existence check before creating; price never changes by itself; composites: preview before confirmation; fiscal set rules; IBS/CBS check before writing the classification (optional).
- Quotes status change can notify the customer: default must be no notification.
- Writes must not be retried after a timeout: read the state first.

## Open decisions for the user
- M1: only this system or also external ones. M2: which sensitive operations to enable (default none). M3: where the code lives (this public repository or a private place). M4: authentication method supported by the clients used. M5: both stores now or the papelaria first.
