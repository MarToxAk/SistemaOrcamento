---
phase: 61-cotacao-de-precos-com-fornecedores-e-concorrentes
plan: 20
subsystem: frontend/cotacoes
status: complete
tags: [nextjs, suppliers-panel, public-link, supplier-suggestions, registry-completion]
requires: ["61-08", "61-11", "61-12", "61-18"]
provides:
  - "cotacoes/_componentes/fornecedores-painel.tsx: suppliers card with three-source search, add/edit/remove, F01.. table, link control per row"
  - "cotacoes/_componentes/fornecedor-form.tsx: pa-modal form to add (athos, registro, sefaz, manual) and edit a supplier, with field-level server errors"
  - "cotacoes/_componentes/link-fornecedor.tsx: generate, copy and revoke the public link, URL kept only in component state"
  - "cotacoes/_componentes/sugestoes-painel.tsx: ranked suggestions that open the same form pre-filled"
  - "stage 1 page composes ItensPainel then FornecedoresPainel"
affects: [61-21]
key-files:
  created:
    - apps/frontend/src/app/cotacoes/_componentes/fornecedores-painel.tsx
    - apps/frontend/src/app/cotacoes/_componentes/fornecedor-form.tsx
    - apps/frontend/src/app/cotacoes/_componentes/link-fornecedor.tsx
    - apps/frontend/src/app/cotacoes/_componentes/sugestoes-painel.tsx
  modified:
    - apps/frontend/src/app/cotacoes/[id]/page.tsx
decisions:
  - "Add form sends only the contact fields the operator changed: an empty field would clear the contact the registry or Athos already knows"
  - "Suggestions show the last purchase with a date-only formatter (the API sends AAAA-MM-DD) instead of dataCurta, which would shift the day back through the Sao Paulo timezone"
  - "Response envelopes (resultados/athosIndisponivel and fornecedores/totalItens/athosIndisponivel) are typed locally in the components; tipos.ts is outside this plan's files"
metrics:
  tasks: 1
  completed: 2026-12-08
actuals:
  tokens: 14000
  tasks: 1
  commits: 1
plan_head_before: 608f83eaca40d29f2831a300994f0d29cc952fcf
plan_head_after: 1799ba594a058500286e8ac9c2eb7efcd7f9469d
---

# Phase 61 Plan 20: Suppliers panel, public link and suggestions Summary

Stage-1 page of the cotacao now has the suppliers half: operators search suppliers across the own registry, Athos and SEFAZ issuers, complete WhatsApp, e-mail and notes (saved only in this system), manage each supplier's public link and accept ranked suggestions through the same confirmation form.

## What was built

- **Task 1** (`1799ba59`): four components and the page composition.
  - `fornecedor-form.tsx`: modal with the `pa-modal` classes; name and document read-only for registry, Athos and SEFAZ origins, editable for a new manual supplier (and for a nameless suggestion); WhatsApp hint "com DDD, ex.: 12 99999-0000"; server codes WHATSAPP_INVALIDO and EMAIL_INVALIDO shown beside their field, the 409 duplicate and other errors in a general line; states that data never changes Athos.
  - `link-fornecedor.tsx`: shows `rotuloLink`, "Gerar link" / "Novo link" (with `window.confirm` when a link is active), read-only URL box with "Copiar" (clipboard, select-and-copy fallback message) and "Revogar" with confirmation. The URL lives in component state only and is dropped on revoke, regenerate or unmount.
  - `sugestoes-painel.tsx`: "Sugerir fornecedores" toggle, GET `/:id/sugestoes-fornecedores`, rows with name, formatted document, source pills (Athos, NF-e), "N de M itens", item codes, last purchase date, "Já na cotação" mark and "Adicionar" opening the form pre-filled; notices when Athos is unavailable or no item is linked to an Athos product; the list re-reads when the supplier count changes.
  - `fornecedores-painel.tsx`: `pa-card` with count, 350 ms / 2+ character search on `/busca/fornecedores` rendered as a static Bootstrap list-group (origin pill Cadastro, Athos or NF-e, document, known contacts, "Adicionar" or "Já na cotação"), "Fornecedor novo", Athos-unavailable notice, and a `pa-table` of suppliers with `link-fornecedor`, Editar and Remover (confirmation). Edits and the search area are shown only while `acoesDoStatus(status).editarFornecedores` is true; link revoke stays available in every status, generate only when editable (the server allows RASCUNHO and ABERTA).
  - `[id]/page.tsx`: renders `ItensPainel` then `FornecedoresPainel`.

## Verification

- `npx tsc --noEmit -p apps/frontend/tsconfig.json`: exit 0.
- `checar-recursos-bootstrap.mjs` for `app/cotacoes/[id]/page.tsx`: no `FALHA`.
- `checar-cotacoes-ui.mjs`: no `FALHA`; `checar-pa-tokens.mjs`: no `FALHA`; `checar-cotacoes-rotas.mjs`: no `FALHA`; `checar-shell-rotas.mjs --rota=/cotacoes/[id]`: `OK`, exit 0.
- Acceptance greps: `busca/fornecedores` in the panel = 2, `sugestoes-fornecedores` in the suggestions panel = 2, `FornecedoresPainel` in the page = 2, raw-HTML prop in the link component = 0. Extra greps over the four new files: no raw-HTML prop, no URL literal, no `linkToken`, no `console.`, no browser storage.
- Human check (live search, link round trip across clipboard and a private window, suggestion add) not executed: no running backend with Athos and SEFAZ data in this worktree.

## Deviations from Plan

**1. [Rule 1 - Bug avoidance] Last purchase date formatted without `dataCurta`.** The suggestions API returns `ultimaCompra` as a date-only `AAAA-MM-DD`. `dataCurta` parses it as UTC midnight and prints it in America/Sao_Paulo, which moves it to the previous day at 21:00. `sugestoes-painel.tsx` uses a local date-only formatter (falls back to `dataCurta` for full timestamps). `regras.ts` is outside this plan's files and was not touched.

**2. Manual form lets the operator type the document (optional).** The plan lists the document as read-only; for a brand-new manual supplier that would leave it permanently empty, and the backend accepts an optional CPF or CNPJ for `origem: "manual"`. For athos, registro and sefaz origins it stays read-only.

**3. Suggestions button sits at the top of the card body, not inside the header.** Its result list needs room and would not fit the `pa-card-header`; the component is still hosted by `FornecedoresPainel`.

**4. Add form sends only changed contact fields.** Needed so an untouched pre-filled WhatsApp or e-mail (from the registry or Athos) is not cleared by an empty string; the observation is sent only when filled.

Notes: `node_modules` was missing; `npm ci --ignore-scripts` was run (lockfile unchanged). The project has no ESLint config, so lint was not run. No backend change was needed: the proxy allowlist already covers the routes used.

## Known Stubs

None. The later stage pages (respostas, concorrentes, comparacao, envio) still belong to plans 61-14, 61-15 and 61-21.

## Threat Flags

None beyond the plan's threat model. T-61-64 (link URL only in component state, no storage or logging), T-61-92 (React text only, no raw-HTML prop, no URL built from API text), T-61-93 (`window.confirm` for remove, link replace and revoke, buttons gated by `acoesDoStatus`), T-61-94 (server messages beside WhatsApp and e-mail) mitigated. T-61-SC: no dependency added.

## Self-Check: PASSED

- FOUND: the four component files and the edited page.
- FOUND: commit `1799ba59` is an ancestor of HEAD.
