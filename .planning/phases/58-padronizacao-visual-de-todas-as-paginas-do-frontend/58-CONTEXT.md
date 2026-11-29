# Phase 58: Padronizacao visual de todas as paginas do frontend - Context

**Gathered:** 2026-11-29
**Status:** Ready for planning
**Mode:** --auto (recommended options auto-selected under the user's standing instruction "pode aprovar tudo daqui para frente o recomendado")

<domain>
## Phase Boundary

Make every page under `apps/frontend/src/app` look like the newer pages (Propostas, Contas a receber):
same `AdminShell` (sidebar + header with title/subtitle/actions), `pa-*` cards/tables/buttons, typography and
tokens from the `bom-custo-design` skill. **Pure visual change — no behavior change**: same fetches, same
handlers, same routes, same query params, same data shown, same permissions/password gates.

Exceptions requested by the user (new behavior inside this phase): D-16 (Chatwoot-only block on /propostas), D-17 (send proposal PDF through Chatwoot), D-18/D-19 (CSV import + example/AI instructions).
Out of scope: new features, new fields, backend changes, refactoring business logic, dark mode, removing Bootstrap.
</domain>

<decisions>
## Implementation Decisions

### Route inventory (from scouting on 2026-11-29)
- **D-01:** Already on the standard (leave alone except token/consistency drift found by the UI audit):
  /propostas, /propostas/[id], /contas-receber (+ /boletos, /notas, /[idcliente]), /configuracoes/cobranca,
  /configuracoes/pesquisa, /configuracoes/propostas, /cupons.
- **D-02:** Internal pages to migrate into `AdminShell` with `pa-*` components:
  `/` (app/page.tsx, "Lista de Orcamentos" with old `orcamento-*` classes), `/orcamento` (591 lines),
  `/orcamento/novo` (885), `/orcamento/[id]` (1338), `/status` (Producao kanban, 542),
  `/configuracoes/templates` (templates-manager.tsx).
- **D-03:** Redirect-only routes stay as they are: `/configuracoes` -> templates, `/orcamento/andamento` -> /status.

### Customer-facing (public) pages
- **D-04:** `/orcamento/[id]/approve`, `/orcamento/[id]/status` and `/pesquisa/[token]` are opened by customers.
  They must NOT get the admin sidebar/navigation. They get a light public layout: brand header (logo + company
  name from `useEmpresa`), the same tokens/typography/cards of bom-custo-design, centered content, mobile-first.
  Researcher must confirm which of these three are really public (no password) before planning; if
  `/orcamento/[id]/status` turns out to be internal, it follows D-02.

### Shell placement
- **D-05:** Move `AdminShell` (and its `pa-*` styles) from `app/contas-receber/admin-shell.tsx` to a shared
  location (e.g. `src/components/admin-shell/`), keeping a re-export at the old path so existing imports keep
  working. Same for `RecursosBootstrap`. No visual change to pages already using it.
- **D-06:** `activeHref` of each migrated page maps to the existing `PA_NAV_ITEMS` entries ("/orcamento" for
  /, /orcamento, /orcamento/novo, /orcamento/[id]; "/status"; "/configuracoes/templates"). Home `/` keeps its
  current content (list of quotes) inside the shell — do not turn it into a dashboard.

### Bootstrap and CSS
- **D-07:** Keep Bootstrap 5.3.2 + bootstrap-icons (already used by the standard pages). Load them through
  `RecursosBootstrap` (with SRI) instead of the ad-hoc `<Script>`/`<link>` tags without integrity in legacy pages.
- **D-08:** Replace the legacy `orcamento-*` classes and inline style blocks with `pa-*` / bom-custo-design
  classes. Remove legacy CSS from globals.css only when no page uses it anymore (grep before deleting).
- **D-09:** Primary color keeps coming from `--cor-primaria` (EMPRESA_COR_PRIMARIA); no hard-coded brand colors.

### Big pages
- **D-10:** For `/orcamento/[id]` (1338 lines) and `/orcamento/novo` (885), change only JSX markup and classes.
  Extracting presentational subcomponents is allowed only when it is a pure move of markup (same props, no logic
  moved). State, effects, fetch calls and handlers stay byte-identical where possible.
- **D-11:** One plan per page (or small group), so a regression is easy to revert. Shell extraction (D-05) goes
  first, in its own wave.

### Chatwoot / narrow viewport
- **D-12:** Pages opened inside the Chatwoot Dashboard App iframe (/propostas, /orcamento*) must stay usable at
  ~400px width: sidebar collapsed by default on narrow screens (AdminShell already has the toggle), tables
  scroll horizontally, no horizontal page scroll.

### Design source
- **D-13:** Use the `bom-custo-design` skill (colors_and_type.css, ui_kits, Layout v2) as the visual source of
  truth and the `ui-ux-pro-max` skill for review. Produce a UI-SPEC via `/gsd-ui-phase 58` before planning
  (roadmap requirement).

### Verification
- **D-14:** "No behavior change" is checked by: `next build` passes; existing `.mjs` check scripts pass; a
  diff review per page confirming fetch URLs, handlers and state are unchanged; screenshots (before/after) of each
  migrated page at desktop and ~400px width when a browser is available.
- **D-15:** Final human UAT: user opens each migrated page in production and in Chatwoot.

### Chatwoot-only access for Propostas (user request 2026-11-29)
- **D-16:** `/propostas` and `/propostas/[id]` get the SAME Chatwoot-only block that `/orcamento`, `/orcamento/novo`
  and `/orcamento/[id]` already have: on load, post `chatwoot-dashboard-app:fetch-info` to `window.parent`; if not in
  an iframe -> "Esta página deve ser acessada através do Chatwoot"; if in an iframe but no conversation context
  arrives within ~3.5s -> "Não foi possível validar o contexto da conversa no Chatwoot"; while waiting ->
  "Autenticando com Chatwoot...". Extract the existing logic from `app/orcamento/page.tsx` (lines ~200-265) into a
  shared hook/component (e.g. `src/components/chatwoot-gate/`) and reuse it in both the orcamento pages and propostas,
  keeping orcamento behavior byte-for-byte equivalent. This is the ONLY intentional behavior change of the phase
  (exception to "no behavior change"). The propostas page must keep its existing Chatwoot contact suggestion
  (`sugestao-cliente-chatwoot.tsx`, which accepts postMessage only when `source === window.parent`). It is a
  client-side block, same strength as the orcamento pages; the `/api/propostas` proxy rules (exigeAdmin) are unchanged.
  `/status` currently has NO Chatwoot block and STAYS open outside Chatwoot (confirmed by the user on 2026-11-29: used outside Chatwoot).

### Send the proposal through Chatwoot (user request 2026-11-29)
- **D-17:** From `/propostas/[id]` (opened inside Chatwoot), a button "Enviar ao cliente pelo Chatwoot" sends the
  proposal PDF as an attachment into the CURRENT Chatwoot conversation, the same way quotes are sent today
  (reuse the existing quotes -> Chatwoot PDF sending code in the backend, e.g. `resendPdfToChatwoot` in
  `modules/quotes`, and the existing Chatwoot client). Chatwoot delivers it through whatever channel the
  conversation uses (WhatsApp, e-mail, etc.); no per-channel code. The conversation id comes from the Chatwoot
  context obtained by the D-16 gate. Only proposals that already have a generated PDF can be sent (button disabled
  otherwise, with a hint "Gere o PDF antes de enviar"). Short message text accompanies the PDF (e.g.
  "Segue a proposta P-NNNN."), following the quote message pattern. Re-sending is allowed. Recording the
  conversation id / sent-at on the proposal is at the planner's discretion (additive migration only, if needed).
  Respect existing rules: no test sends to real customers; tests mock the Chatwoot client.

### Import items from CSV + downloadable example (user request 2026-11-29)
- **D-18:** On the proposal editor, an "Importar CSV" action reads a CSV file in the browser and feeds the SAME
  preview/confirm flow as the existing "Colar lista" feature (reuse `analisarListaProposta` / colar-lista-modal
  logic: items become free-form items, unmatched/invalid lines shown before confirming). Columns: `item`
  (required), `quantidade` (required), `unidade` (optional, default "UN"), `custo` (optional). Accept `;` and `,`
  separators, UTF-8 with or without BOM, header row required, Brazilian decimals ("1.234,56") accepted.
- **D-19:** A "Baixar modelo CSV" link downloads an example file (`modelo-itens-proposta.csv`, `;`-separated, 3-5
  example rows) and the modal shows a ready-to-copy instruction text ("Copiar instrução para IA") telling any AI
  (ChatGPT, Gemini, Claude...) how to extract item name, quantity and unit from a document/list and output exactly
  this CSV format. Static assets; no AI call from the system.

### Post-research resolutions (orchestrator, recommended defaults under the user's standing approval, 2026-11-29)
- **D-20 (O-1):** No new "Novo Orçamento" button on `/` — keep content as is.
- **D-21 (O-2):** Extract only the `/orcamento` handshake variant (orcamento/page.tsx L189-269) verbatim into the shared gate; `/orcamento/novo` and `/orcamento/[id]` keep their own effects untouched in this phase.
- **D-22 (O-3):** The propostas gate accepts Chatwoot messages only when `event.source === window.parent` (same rule already used by sugestao-cliente-chatwoot). `/orcamento` keeps its current behavior (`exigirOrigemPai=false`).
- **D-23 (O-4):** `/pesquisa/[token]` loads only bootstrap-icons CSS (with SRI), not Bootstrap CSS.
- **D-24 (O-5):** Send through Chatwoot allowed only when the proposal has a PDF and status is not RASCUNHO nor CANCELADA.
- **D-25 (O-6):** The send route stays behind the frontend proxy with the internal key (no admin password — the page is used inside Chatwoot), BUT the backend must: (a) verify via the Chatwoot API that the conversation id exists before sending, (b) throttle per proposal (e.g. max 3 sends per minute) and globally, (c) check the `{enabled:false}` return of `sendAttachment` and answer 503 with a clear message when Chatwoot is not configured, (d) never log the PDF content. Recorded for UAT review.
- **D-26 (O-7):** Persist `chatwootConversationId` (Int, nullable) and `enviadaChatwootEm` (DateTime, nullable) on Proposta via an additive migration (`ADD COLUMN IF NOT EXISTS`); the page shows "Enviada pelo Chatwoot em dd/mm/aaaa hh:mm".
- **D-27 (O-8):** The example CSV and AI instruction use only `item;quantidade;unidade`. A `custo` column, if present, is ignored and the preview shows a notice "A coluna custo foi ignorada; preencha o custo na tabela." 
- **D-28 (O-9):** Preview must report the original CSV line number for invalid rows (map emitted line -> CSV line in the browser).
- **D-29 (O-10/O-11):** Gate markup uses the same Bootstrap classes as the orcamento gate; keep the "Autenticando com Chatwoot..." spinner state.
- **D-30:** Apply the research corrections to the UI-SPEC scope (7 files with raw Bootstrap loaders, all must go through RecursosBootstrap with SRI; orcamento-header in 5 files; home `/` has no Bootstrap today — loading it is allowed but must be checked visually). memory/frontend-architecture.md's description of `/status` as a customer page is stale; `/status` is the admin kanban and follows D-02.

### Claude's Discretion
- Exact file split, naming of shared components, order of pages inside waves, how to express empty/loading
  states as long as they use the standard pa-* look.
</decisions>

<canonical_refs>
## Canonical References

- `.planning/ROADMAP.md` (Phase 58 entry) - goal and listed routes
- `/root/SistemaOrcamento/.claude/skills/bom-custo-design/SKILL.md`, `README.md`, `colors_and_type.css`,
  `Layout v2.html`, `ui_kits/` - visual source of truth
- `apps/frontend/src/app/contas-receber/admin-shell.tsx` - AdminShell, PA_NAV_ITEMS, pa-* styles
- `apps/frontend/src/app/contas-receber/_shared/recursos-bootstrap.tsx` - Bootstrap/icon loader with SRI
- `apps/frontend/src/app/propostas/page.tsx`, `apps/frontend/src/app/contas-receber/page.tsx` - reference pages
- `apps/frontend/src/app/globals.css` - legacy `orcamento-*` classes
- `.planning/codebase/CONVENTIONS.md`, `.planning/codebase/STRUCTURE.md`
</canonical_refs>

<code_context>
## Existing Code Insights

- AdminShell props: `activeHref`, `title`, `subtitle?`, `actions?`, `children`; sidebar toggle `pa-sidebar-aberta`.
- Standard pages wrap content in `PasswordGate` where data is sensitive (contas-receber); legacy pages have their
  own gating — keep whatever each page has today.
- Legacy pages load Bootstrap via `next/script` + `<link>` without SRI and use `container my-5` layouts.
- `useEmpresa()` provides EMPRESA_NOME / EMPRESA_LOGO_URL; root layout sets `--cor-primaria`.
- Frontend check scripts in `apps/frontend/scripts/*.mjs` need Node >= 22.18.
</code_context>

<specifics>
## Specific Ideas

- User explicitly asked this phase to use the ui-ux-pro-max skill and to follow the look of Propostas and
  Contas a receber.
</specifics>

<deferred>
## Deferred Ideas

- Dark mode; replacing Bootstrap with Tailwind/shadcn; a real dashboard on `/`.
</deferred>

---
*Phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend*
*Context gathered: 2026-11-29 (auto mode)*
