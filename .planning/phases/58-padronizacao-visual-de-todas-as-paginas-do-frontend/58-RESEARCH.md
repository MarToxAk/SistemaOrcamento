# Phase 58: Padronizacao visual de todas as paginas do frontend - Research

**Researched:** 2026-11-29
**Domain:** Next.js 16 App Router (client pages), Bootstrap/CSS system, Chatwoot dashboard-app iframe, proposal send/CSV import (backend + proxy)
**Confidence:** HIGH for code structure and line ranges (read in this session); MEDIUM for Chatwoot platform behavior (not in repo, [ASSUMED] where noted); HIGH for Next.js Script semantics (official docs + installed source)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions (verbatim, 58-CONTEXT.md)

- **D-01:** Already on the standard (leave alone except token/consistency drift found by the UI audit):
  /propostas, /propostas/[id], /contas-receber (+ /boletos, /notas, /[idcliente]), /configuracoes/cobranca,
  /configuracoes/pesquisa, /configuracoes/propostas, /cupons.
- **D-02:** Internal pages to migrate into `AdminShell` with `pa-*` components:
  `/` (app/page.tsx, "Lista de Orcamentos" with old `orcamento-*` classes), `/orcamento` (591 lines),
  `/orcamento/novo` (885), `/orcamento/[id]` (1338), `/status` (Producao kanban, 542),
  `/configuracoes/templates` (templates-manager.tsx).
- **D-03:** Redirect-only routes stay as they are: `/configuracoes` -> templates, `/orcamento/andamento` -> /status.
- **D-04:** `/orcamento/[id]/approve`, `/orcamento/[id]/status` and `/pesquisa/[token]` are opened by customers.
  They must NOT get the admin sidebar/navigation. They get a light public layout: brand header (logo + company
  name from `useEmpresa`), the same tokens/typography/cards of bom-custo-design, centered content, mobile-first.
  Researcher must confirm which of these three are really public (no password) before planning; if
  `/orcamento/[id]/status` turns out to be internal, it follows D-02.
- **D-05:** Move `AdminShell` (and its `pa-*` styles) from `app/contas-receber/admin-shell.tsx` to a shared
  location (e.g. `src/components/admin-shell/`), keeping a re-export at the old path so existing imports keep
  working. Same for `RecursosBootstrap`. No visual change to pages already using it.
- **D-06:** `activeHref` of each migrated page maps to the existing `PA_NAV_ITEMS` entries ("/orcamento" for
  /, /orcamento, /orcamento/novo, /orcamento/[id]; "/status"; "/configuracoes/templates"). Home `/` keeps its
  current content (list of quotes) inside the shell — do not turn it into a dashboard.
- **D-07:** Keep Bootstrap 5.3.2 + bootstrap-icons (already used by the standard pages). Load them through
  `RecursosBootstrap` (with SRI) instead of the ad-hoc `<Script>`/`<link>` tags without integrity in legacy pages.
- **D-08:** Replace the legacy `orcamento-*` classes and inline style blocks with `pa-*` / bom-custo-design
  classes. Remove legacy CSS from globals.css only when no page uses it anymore (grep before deleting).
- **D-09:** Primary color keeps coming from `--cor-primaria` (EMPRESA_COR_PRIMARIA); no hard-coded brand colors.
- **D-10:** For `/orcamento/[id]` (1338 lines) and `/orcamento/novo` (885), change only JSX markup and classes.
  Extracting presentational subcomponents is allowed only when it is a pure move of markup (same props, no logic
  moved). State, effects, fetch calls and handlers stay byte-identical where possible.
- **D-11:** One plan per page (or small group), so a regression is easy to revert. Shell extraction (D-05) goes
  first, in its own wave.
- **D-12:** Pages opened inside the Chatwoot Dashboard App iframe (/propostas, /orcamento*) must stay usable at
  ~400px width: sidebar collapsed by default on narrow screens (AdminShell already has the toggle), tables
  scroll horizontally, no horizontal page scroll.
- **D-13:** Use the `bom-custo-design` skill (colors_and_type.css, ui_kits, Layout v2) as the visual source of
  truth and the `ui-ux-pro-max` skill for review. Produce a UI-SPEC via `/gsd-ui-phase 58` before planning
  (roadmap requirement).
- **D-14:** "No behavior change" is checked by: `next build` passes; existing `.mjs` check scripts pass; a
  diff review per page confirming fetch URLs, handlers and state are unchanged; screenshots (before/after) of each
  migrated page at desktop and ~400px width when a browser is available.
- **D-15:** Final human UAT: user opens each migrated page in production and in Chatwoot.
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
  `/status` currently has NO Chatwoot block and stays as it is unless the user decides otherwise.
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
- **D-18:** On the proposal editor, an "Importar CSV" action reads a CSV file in the browser and feeds the SAME
  preview/confirm flow as the existing "Colar lista" feature (reuse `analisarListaProposta` / colar-lista-modal
  logic: items become free-form items, unmatched/invalid lines shown before confirming). Columns: `item`
  (required), `quantidade` (required), `unidade` (optional, default "UN"), `custo` (optional). Accept `;` and `,`
  separators, UTF-8 with or without BOM, header row required, Brazilian decimals ("1.234,56") accepted.
- **D-19:** A "Baixar modelo CSV" link downloads an example file (`modelo-itens-proposta.csv`, `;`-separated, 3-5
  example rows) and the modal shows a ready-to-copy instruction text ("Copiar instrução para IA") telling any AI
  (ChatGPT, Gemini, Claude...) how to extract item name, quantity and unit from a document/list and output exactly
  this CSV format. Static assets; no AI call from the system.

### Claude's Discretion
- Exact file split, naming of shared components, order of pages inside waves, how to express empty/loading
  states as long as they use the standard pa-* look.

### Deferred Ideas (OUT OF SCOPE)
- Dark mode; replacing Bootstrap with Tailwind/shadcn; a real dashboard on `/`.
- Phase requirement IDs: none assigned (ROADMAP entry says `TBD`), so no `<phase_requirements>` table is required. D-01..D-19 are the coverage anchor.
</user_constraints>

---

## Summary

Phase 58 is a visual migration of 9 legacy client pages into the existing `pa-*` AdminShell system, plus 3 public
pages onto a new PublicShell, plus a shared Chatwoot gate for `/propostas` (D-16), plus a send-to-Chatwoot action
for proposal PDFs (D-17) and a CSV import with downloadable template and copyable AI instruction (D-18, D-19).
The visual work is mostly markup and class moves; the risk is concentrated in four places: (1) Bootstrap is loaded
today by raw `<Script strategy="beforeInteractive">` and `<link>` tags inside page components, which the official Next.js
docs say must live in a root layout; (2) the Chatwoot handshake exists in three slightly different copies, so "extract
without behavior change" must be done as a verbatim move of the orcamento variant; (3) the proposal send endpoint
would be the first place this app sends a customer-visible message from an open (non-admin) proxy route; (4) the
Chatwoot client returns `{ enabled: false }` silently when unconfigured, and the existing quote resend ignores that flag.

Many UI-SPEC claims were re-checked against the tree; a handful are wrong or incomplete (section "Corrections to the UI-SPEC").
Every legacy page loads Bootstrap without SRI, not only the two the D6 gate names. The home page `/` loads no Bootstrap at all.

**Primary recommendation:** Wave 0 = shell + RecursosBootstrap move + token/spacing snaps + Chatwoot gate hook
(orcamento variant moved verbatim) + CSV/send backend as separate tracks. Keep Bootstrap loading through a loader that
is mounted in a root-compatible place (or accept and document the non-root `beforeInteractive` usage, see Pitfalls).
Do not unify the three Chatwoot handshake variants in this phase.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Sidebar, topbar, page title/actions (AdminShell) | Browser / Client | — | Client state (`sidebarAberta`), `useEmpresa` context |
| Bootstrap CSS/JS and icon font loading (SRI) | Browser / Client (via `<link>`/`<Script>`) | Root layout (required for beforeInteractive, see Pitfalls) | Loaded from jsDelivr CDN |
| Brand header and company data (`EMPRESA_*`) | Frontend Server (layout + props) | Browser (`useEmpresa`) | `getEmpresaConfig()` in root layout; pesquisa page reads it on server |
| Chatwoot-only access gate (D-16) | Browser / Client | — | postMessage handshake with `window.parent`; client-side only (same strength as orcamento) |
| Pesquisa public page data | Frontend Server (`force-dynamic` server component) | Browser (`PesquisaCliente`) | `carregarEstado(token)` runs on server |
| Proposal PDF send to Chatwoot (D-17) | API / Backend (Nest) | Frontend proxy (`/api/propostas/[[...path]]`) | Needs Chatwoot API key and MinIO bucket access; proxy only forwards |
| Proposal PDF storage | Database / Storage (MinIO bucket) | Backend | `pdfObjectName` in `Proposta`, bucket object under `propostas/` |
| CSV parse of items (D-18) | Browser / Client | Backend (`analisarListaProposta` via `/lista/analisar`) | File read and normalization in browser; line analysis stays on server |
| CSV template and AI instruction (D-19) | CDN / Static (Next `public/`) | Browser (clipboard) | Static asset; no AI call |

## Legacy page structure (line ranges, verified this session)

All line numbers below were read in this session (Read/awk output). "Valid body" is the part gated by
`validationState === "valid"` on the three orcamento pages.

| Route file | Lines | Client | Export (line) | Main return | Bootstrap loader (raw) | Style block | Other notes |
|---|---|---|---|---|---|---|---|
| `app/page.tsx` | 145 | `"use client"` L1 | `OrcamentosListPage` L49 | L77-143 | **none** (no Script/link in file) | none | `getParamFromUrl("chatid")` L74, `"account_id"` L75 read during render; detail link L122 carries them; "Abrir conversa" `target="_blank"` L129 |
| `app/orcamento/page.tsx` | 591 | yes L2 | `OrcamentoListaPage` L160 | L358 | L360-363 (bootstrap bundle, icons JS, CSS, icons CSS; no integrity) | L566-588 | Helpers: `parseIncomingMessagePayload` L47, `normalizeChatwootPayload` L60, `getCreateQuoteHref` L84, `getQuoteDetailHref` L93, `showToast` L125-146 (uses `window.bootstrap.Toast`, L127-128); EventSource effect L174-187; **Chatwoot handshake effect L189-269**; fetch effect gated on validation (deps L313); gate markup L364-396 (checking L364, invalid L377, valid L397); valid body L397-560; `#toast-container` L561-565; add button L554 |
| `app/orcamento/novo/page.tsx` | 885 | yes L1 | `PreencherOrcamentoPage` L136 | L551 | L553-556 | L853-882 | `useRouter` L152; handshake effect L174-283 (different variant, see D-16 section); gate markup L558-594; valid body to L852; navigation `router.push(href)` L536 / `window.location.href = href` L538 |
| `app/orcamento/[id]/page.tsx` | 1338 | yes L1 | `OrcamentoDetailPage` L189 | L689 | L691-694 | L1279-1335 | Subcomponent `PagamentoIdentificado` L97-142 (precedent for pure markup extraction); handshake effect L246-303 (third variant); fetch effect L349-382 gated on validation; gate markup L696-728; valid body L728 to before the pdf modal; pdf modal L1256-1277 (`pdf-modal-backdrop` L1257, `<iframe id="iframe_show_document_modal">` L1268-1273); `target="_blank"` at L762, L957, L998, L1264 |
| `app/orcamento/[id]/approve/page.tsx` | 307 | yes L1 | `ApprovePage` L10 | L94 | L96-98 (bootstrap bundle with `strategy="beforeInteractive"`, CSS; no integrity) | L100-140 | `useSearchParams` L13 (token); buttons: "Aprovar Orçamento" label L221 (`btn btn-approve`, button L220); "Aprovando..." label L232 (button L230) |
| `app/orcamento/[id]/status/page.tsx` | 208 | yes L1 | `StatusPage` L21 | L65 | L67-69 (bundle, CSS; icons CSS; no integrity) | L71-101 | `STATUS_INFO` emoji map L10-19 (emoji at L11-18) |
| `app/status/page.tsx` | 542 | yes L1 | `StatusPage` L75 | L287 (kanban helper return L242) | L289-292 | L454-539 | `showToast` L52-73 (`window.bootstrap` L54); localStorage banner effects around L103-144 (EventSource closed at L144); `window.open(data.publicUrl, ...)` L205; toast text with emoji L133; EFI `✓ / ✗` text L335; `#toast-container` L452 |
| `configuracoes/templates/page.tsx` | 11 | server | default `TemplatesPage` L9 (renders `TemplatesManager`) | — | — | — | Server wrapper with `metadata` L5 |
| `configuracoes/templates/templates-manager.tsx` | 678 | yes L1 | `TemplatesManager` L32 | main return L450; early gate returns L371 and L390 | `bootstrapAssets` fragment L307-314 (L309-312) | `gateStyles` L316-367 (`pw-gate-*`) | `window.open(url, ...)` L153; download via `document.createElement("a")` L174-177 |
| `pesquisa/[token]/page.tsx` | 89 | **server** (no directive) | `PesquisaPage` L66 | L78-88 | none (only `<link>` icons with SRI, L80-85; `SRI_BOOTSTRAP_ICONS` L15) | none | `dynamic = "force-dynamic"` (grep: `export const dynamic`, L13); `generateMetadata` L17; `params: Promise<...>` (async) |
| `pesquisa/[token]/pesquisa-cliente.tsx` | 709 | yes L1 | `PesquisaCliente` L67 | L169 | none | L171-430 | Subcomponents: `Cabecalho` L470, `Formulario` L486, `Obrigado` L591, `CartaoCupom` L620, `BlocoGoogle` L655, `JaRespondida` L670, `Indisponivel` L682, `ErroCarregamento` L699 (reload button L704). Root element `.pesquisa-pagina` L170 |
| `propostas/page.tsx` (D-01 reference) | 259 | yes L1 | `PropostasPage` L208 | L236-259 | via `<RecursosBootstrap />` L238 | none | Topbar action "Nova proposta" button L244 (POST `/api/propostas` L218); `ListaDePropostas` L255 (mounts and fetches) |
| `propostas/[id]/page.tsx` (D-01 reference) | 419 | yes L1 | `PropostaPage` L397 | L401-419 | via `<RecursosBootstrap />` L403 | none | `DetalheProposta` L99 (mounted L415); "Colar lista" button L363; `ColarListaModal` L370; `analisarLista` L202-222; `adicionarLote` L225-229 |

Verified against the UI-SPEC scope map: `/orcamento/[id]/approve` (307), `/orcamento/[id]/status` (208), `/status` (542),
`/orcamento/[id]/status` is password-free (no `PasswordGate` import anywhere on this route; `PasswordGate` users are listed
in `components/password-gate.tsx` and the contas-receber / configuracoes routes only), and `/pesquisa/[token]` (89) is the server
entry for `pesquisa-cliente.tsx` (709). The UI-SPEC line counts (`/`, `/orcamento`, `/orcamento/novo`, `/orcamento/[id]`, `/status`) match `wc -l`.

### Corrections to the UI-SPEC (verified against the tree)

| UI-SPEC statement | What the tree shows | Consequence |
|---|---|---|
| "`btn-accent` ... used by `app/page.tsx`, `propostas`, `cupons`, `notas-fiscais`, `approve`" | `btn-accent` is referenced only in `app/page.tsx:121` (`className="btn btn-accent btn-sm"`). Scan over all `src` files (Python, see Validation) finds no other use. | Deletion of `.btn-accent` (globals.css:145-151) is safe after `/` migrates. The other pages named in the UI-SPEC do not use it. |
| "`btn-accent`, `btn-approve`" are in `globals.css` | `btn-approve` is **not** in `globals.css`; it is defined in the approve page's own `<style>` (`app/orcamento/[id]/approve/page.tsx:113-128`, `.btn-approve`, `:hover:not(:disabled)`, `:disabled`) | Remove the rule with the approve page's style block, not from globals. |
| "`orcamento-header` in 4 files" | `orcamento-header` is in 5 files: `app/page.tsx`, `orcamento/page.tsx`, `orcamento/novo/page.tsx`, `orcamento/[id]/page.tsx`, `status/page.tsx` (scan). | Migration must cover `status/page.tsx` too (it is in scope). |
| "`orcamento-section` in 4 files" | Correct for the 4 files (`orcamento/page.tsx:419`, `novo:617`, `[id]:788`, `status:342`). It is **not** a globals.css class; its rules are in each page's `<style>` (`orcamento/page.tsx:578`, `novo:857`, `[id]:1282`, `status:461`). | Deleted with each page's style block, not via globals.css. |
| "Bootstrap ... without SRI (`approve`, public `status`, `orcamento/*`)" and D6 gate names two pages | Raw Bootstrap loaders without integrity are in **seven** files: `orcamento/page.tsx:360-363`, `orcamento/novo:553-556`, `orcamento/[id]:691-694`, `status:289-292`, `templates-manager.tsx:309-312`, `approve:96-98`, `orcamento/[id]/status:67-69`. | D6 gate must cover all seven, not two. |
| Home `/` "Novo Orçamento" primary button in topbar (Scope Map, Focal Point table) | `app/page.tsx` has **no** such button today (only "Detalhes" and "Abrir conversa" per row). `btn-add-orcamento` exists only on `/orcamento` (`orcamento/page.tsx:554`). | Adding it to `/` is a new navigation affordance, not a visual copy. Flag as Open Question O-1. |
| Home `/` "Bootstrap" (implicit: standard pages use it) | `app/page.tsx` loads **no** Bootstrap. Its `btn`, `btn-accent`, `btn-sm`, `fw-semibold` classes are unstyled except for globals.css rules. | Migrating `/` to AdminShell + RecursosBootstrap is a larger visual change than the UI-SPEC implies. Call it out in UAT. |
| `/orcamento/[id]/status` "customer-facing and password-free" | Confirmed (no PasswordGate, no admin fetch beyond the public quote endpoint named in UI-SPEC). | Public layout is correct (D-04). |
| memory/frontend-architecture.md: `/status` = "Rastreamento de status para o cliente" | Stale. `/status` is the admin Producao kanban (`status/page.tsx`, `PA_NAV_ITEMS` label "Produção"). The customer page is `/orcamento/[id]/status`. | Do not use the memory note to classify `/status`. |
| `/pesquisa/[token]`: "Pesquisa keeps its own SRI icon link" plus RecursosBootstrap for PublicShell | Pesquisa uses almost no Bootstrap utility classes (grep: only `card`/`alerta`-like names in `pesquisa-cliente.tsx`). Adding bootstrap.min.css to this page would change its base styles (reset, fonts, buttons). | Load **only** the icon CSS on pesquisa (as today). Do not add the Bootstrap CSS there without a screenshot diff. Open Question O-4. |

## Standard Stack

### Core (already in repo; no new packages)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| next | 16.2.5 | App Router, `next/script`, server components | Installed version read via `node_modules/next/package.json` (`"version": "16.2.5"`, [VERIFIED: node_modules/next/package.json]) |
| react / react-dom | 18.3.1 | UI runtime | [VERIFIED: apps/frontend/package.json dependencies `"react": "18.3.1"`]; next peer range accepts `^18.2.0` [VERIFIED: node_modules/next/package.json peerDependencies] |
| bootstrap | 5.3.2 (CDN, SRI) | Grid, utilities, `bootstrap.Toast`, `btn-*`, `form-*` | Already used by all standard pages via `RecursosBootstrap` (`recursos-bootstrap.tsx:14-25`) |
| bootstrap-icons | 1.11.1 (CDN CSS, SRI) | `bi-*` icons | Same loader; the JS file the legacy pages load responds 404 on CDN per the comment at `recursos-bootstrap.tsx:8-9` (not re-tested this session) |
| pa-* CSS system | in-repo | AdminShell and all `pa-*` components | `contas-receber/admin-shell.tsx` `<style>` block, 72 selectors (UI-SPEC provenance) |
| Node | v22.22.1 | Check scripts (type stripping needs >= 22.18) | [VERIFIED: `node --version` run this session] |

### Supporting (existing, for D-17 backend and tests)

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| @nestjs/* | in-repo (backend) | Controllers, DTO validation (`class-validator`) | New send route and DTO |
| axios | in-repo (backend) | Chatwoot HTTP client (`chatwoot.service.ts`) | Already used by `sendAttachment` |
| jest | in-repo (backend) | Backend unit tests | Backend script `"test": "jest"` [VERIFIED: apps/backend/package.json:9] |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Hand-written CSV parser (D-18) | a CSV library (papaparse, csv-parse) | Library adds a new package that needs the legitimacy gate; the required subset (quotes, `;`/`,`, BOM, header) is ~60 lines. Recommended: hand-written. |
| jsdom/Testing Library for the gate hook | pure-logic `.mjs` check + Playwright e2e | jsdom is not in the repo (see Environment). Recommended: pure logic module + Playwright (already available, see Environment). |
| New `Proposta.chatwootConversationId` column | Send only, no persistence | Column is additive but needs a migration; planner's call (Open Question O-7). |

**Installation:** none required by this research. No new packages are recommended.

**Version verification:** Versions above are the installed ones (read from `node_modules` and `package.json`), not registry
lookups; no new package is proposed, so `npm view` checks are not needed.

## Package Legitimacy Audit

No external packages are recommended by this research. The CSV parser is planned as in-repo code and the test approach uses
tools already present on the host (Node 22.22.1, cached Chromium 129, cached Playwright 1.47.2). The Package Legitimacy Gate
(`gsd_run query package-legitimacy check`) was therefore not run; if the planner later adds a dependency (for example a CSV
library or jsdom), that dependency must pass the gate first and the install must be a `checkpoint:human-verify` task.

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| (none recommended) | — | — | — | — | — | — |

## Architecture Patterns

### Pattern 1: Shell extraction with re-exports (D-05, Wave 0)

Move the body of `apps/frontend/src/app/contas-receber/admin-shell.tsx` (533 lines) verbatim into
`apps/frontend/src/components/admin-shell/admin-shell.tsx`, keeping `PA_NAV_ITEMS`, `navItemAtivo`, `PaNavItem` exports.
Replace the old file with a re-export. Same for `recursos-bootstrap.tsx`.

Importers that must keep working (verified by grep this session; all of them compile against the re-export):

- AdminShell (`"./admin-shell"` / `"../admin-shell"` / `"../contas-receber/admin-shell"` / `"../../contas-receber/admin-shell"`):
  `app/contas-receber/page.tsx:5`, `contas-receber/[idcliente]/page.tsx:5`, `contas-receber/notas/page.tsx:5`,
  `contas-receber/boletos/page.tsx:5`, `propostas/[id]/page.tsx:5`, `configuracoes/pesquisa/page.tsx:6`,
  `configuracoes/cobranca/page.tsx:5`, `cupons/page.tsx:5`, `configuracoes/propostas/page.tsx:4`, `propostas/page.tsx:5`.
  (`configuracoes/pesquisa/config-form.tsx` and `contas-receber/admin-shell.tsx` also contain the string `AdminShell`; they are not the import site.)
- RecursosBootstrap (`_shared/recursos-bootstrap`): `contas-receber/[idcliente]/page.tsx:6`, `contas-receber/page.tsx:9`,
  `contas-receber/notas/page.tsx:9`, `contas-receber/boletos/page.tsx:7`, `propostas/[id]/page.tsx:6`,
  `configuracoes/propostas/page.tsx:5`, `configuracoes/pesquisa/page.tsx:7`, `cupons/page.tsx:6`, `propostas/page.tsx:6`,
  `configuracoes/cobranca/page.tsx:6`.

Re-export shape (proposal, names as in the source file): the old file keeps `export default` and the named exports
`PA_NAV_ITEMS`, `navItemAtivo`, `PaNavItem` (type). The source file declares `"use client";` at line 1 and
`export default function AdminShell` at line 54, `export const PA_NAV_ITEMS` at line 13, `export function navItemAtivo`
at line 42 [VERIFIED: apps/frontend/src/app/contas-receber/admin-shell.tsx:1,13,42,54]. A re-export file must also start with
`"use client";` if it is imported from client components only; it is safe to keep it client-marked.

### Pattern 2: AdminShell page skeleton (target shape for migrated pages)

Source pattern from `propostas/page.tsx:236-258` [VERIFIED: apps/frontend/src/app/propostas/page.tsx:236-258]:

```tsx
<>
  <RecursosBootstrap />
  <AdminShell
    activeHref="/propostas"
    title="Propostas"
    subtitle="Propostas comerciais para órgãos públicos"
    actions={<button type="button" className="pa-btn-accent" onClick={...}>...</button>}
  >
    {/* content in pa-card */}
  </AdminShell>
</>
```

Mapping for migrated pages (UI-SPEC D-06): `/`, `/orcamento`, `/orcamento/novo`, `/orcamento/[id]` -> `activeHref="/orcamento"`;
`/status` -> `"/status"`; `/configuracoes/templates` -> `"/configuracoes/templates"`. `PA_NAV_ITEMS` contains exactly these hrefs
[VERIFIED: admin-shell.tsx:24-27,34 (`/orcamento`, `/status`, `/configuracoes/templates`)].

### Pattern 3: PublicShell (D-04) is a props-only component

`pesquisa/[token]/page.tsx` is a **server component** (`export default async function PesquisaPage`, L66; no `"use client"`).
A shell used there must not call `useEmpresa()` (client hook). Use props (`{ nome, logoUrl, whatsapp, telefones, corPrimaria? }`
per UI-SPEC) and pass values from `getEmpresaConfig()` (already used at `pesquisa/[token]/page.tsx:69-76`). Client pages
(`approve`, `orcamento/[id]/status`) pass `useEmpresa()` values. Server-compatible component: no hooks, no `"use client"` needed.

### Pattern 4: Chatwoot gate as a shared hook + presentational markup (D-16)

See the dedicated section "Chatwoot gate (D-16)". Shape: pure logic module (no React) + hook that holds the effect verbatim +
a presentational component that moves the three markup branches (checking / invalid / valid wrapper) without changing props or logic.

### Anti-Patterns to Avoid

- **Adding `overflow-x: hidden` to `body`** to hide table overflow: UI-SPEC rule 10 forbids it; use `pa-table-scroll`.
- **Calling `window.location` / `window.location.search` during render** in a branch that SSR renders: causes hydration mismatch (see Pitfalls).
- **Moving `useEffect` blocks to a different position in a component:** React runs effects in declaration order; the orcamento handshake must keep its position relative to the EventSource effect (L174) and the fetch effect (L271-313).
- **Deleting a class from `globals.css` in the same commit that migrates its last user without grep:** grep counts must be re-run per wave.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Bootstrap + icons loading with SRI | new loader | `RecursosBootstrap` (existing, SRI hashes `recursos-bootstrap.tsx:16,23,29`) | Hashes already computed and documented |
| Chatwoot API call to send a file | new HTTP code | `ChatwootService.sendAttachment` (`chatwoot.service.ts:278-343`) | Handles multipart, filename sanitization, private flag, timeouts |
| Proposal PDF object fetch | new MinIO client | `PropostasPdfService.baixarOficial` / `existeOficial` (`propostas-pdf.service.ts:299-305`) | Same bucket and prefix as generation |
| Proposal number text "P-NNNN" | new formatter | `formatarNumeroProposta` (`propostas-numero.util.ts:13-15`) and `numeroExibicaoProposta` | Single source of the display number |
| Line analysis of pasted/imported lists | new parser | `analisarListaProposta` via `POST /api/propostas/lista/analisar` (existing) | Same preview, same error messages |
| Item creation from list | new endpoint | `POST /itens/lote` (existing, `adicionarLote` at `[id]/page.tsx:225-227`) | Already validated by `ItemLoteDto` |
| Dropdown/modal chrome | new components | `pa-modal*` family (UI-SPEC) or existing `ColarListaModal` pattern | Keeps one look |
| CSV parsing | heavy library | ~60-line hand-written parser (see CSV section) | Small, testable as pure code; no new dependency |

**Key insight:** every backend capability needed for D-17 and D-18 already exists; the new work is wiring, one route, and a
small pure parser. Writing a second sender or a second analyser would duplicate the rules that the quote flow and the
colar-lista flow already test.

## Runtime State Inventory

Omitted: this is a visual migration plus a new feature, not a rename, refactor of stored keys, or data migration. The only
persistent change considered is an optional additive column for D-17 (Open Question O-7), which is a schema addition and
is covered in the D-17 section.

## Common Pitfalls

### Pitfall 1: `beforeInteractive` outside the root layout (documented, currently used)

**What goes wrong:** `RecursosBootstrap` (a client component) and every legacy page render
`<Script ... strategy="beforeInteractive" />` inside a page component, not in `app/layout.tsx`.
**Why it happens:** the pattern was copied from the page files. The official docs say beforeInteractive
"must be placed inside a root layout ... such as `app/layout.tsx`" [CITED: https://nextjs.org/docs/app/api-reference/components/script].
Also "These scripts run once per document load. A client-side navigation does not run them again" (same source).
In the installed Next 16.2.5, `beforeInteractive` is queued through an inline `self.__next_s` push at the point of render
[VERIFIED: node_modules/next/dist/client/script.js:230-274 (`if (strategy === 'beforeInteractive' || strategy === 'worker')` and `if (strategy === 'beforeInteractive') { ... dangerouslySetInnerHTML ... (self.__next_s=self.__next_s||[]).push(...)`)], so it works from non-root components today, but the docs do not promise it.
**How to avoid:** either (a) keep the current pattern (it works in production for contas-receber and propostas) and add a
browser check that `window.bootstrap` is defined on every migrated page (see Validation), or (b) move the Bootstrap JS/CSS into
`app/layout.tsx` so every route gets it (side effect: pesquisa and public pages would also receive Bootstrap CSS; see Pitfall 6).
Recommendation: (a) for this phase, because (b) changes the public pages. Record as a known deviation from the docs.
**Warning signs:** `typeof window.bootstrap === "undefined"` on a migrated page; toasts silently not shown (see Pitfall 2).

### Pitfall 2: Toasts depend on `window.bootstrap` and fail silently

**What goes wrong:** `showToast` returns early when `window.bootstrap` is missing (`orcamento/page.tsx:127-128`:
`const bs = (window as any).bootstrap;` / `if (!bs?.Toast) return;`; same in `status/page.tsx:54-55`).
**How to avoid:** keep `RecursosBootstrap` mounted in the same render tree as the page; verify with Playwright that
`window.bootstrap.Toast` exists after load on `/status` and `/orcamento`. Keep `#toast-container` ids (see Pitfall 3).

### Pitfall 3: `#toast-container` must keep its id

**What goes wrong:** `showToast` looks the container up by id (`orcamento/page.tsx:129`: `document.getElementById("toast-container")`;
`status/page.tsx:56`). The container is rendered in JSX at `orcamento/page.tsx:561-565` (inside the valid branch) and `status/page.tsx:452`.
**How to avoid:** when the valid body is restyled, keep a `<div id="toast-container" ...>` in the same render scope. On `/orcamento`
the container sits **after** the valid branch (L561), so it is rendered in the valid state only; the planner should keep that behavior or move it deliberately.

### Pitfall 4: Hydration mismatches from render-time `window` reads

**What goes wrong:** `getCreateQuoteHref()` (`orcamento/page.tsx:84-91`) and `getQuoteDetailHref()` (`:93-101`) read `window.location.search`,
and the home page reads `window` at render via `getParamFromUrl` (`app/page.tsx:43-47`, called at L74-75 during render).
Server output differs from client output when a value is consumed in SSR-rendered markup.
**Why it happens:** these client components are still prerendered on the server.
**How to avoid:** keep the href-building calls inside the valid branch (SSR renders "checking" there, so no mismatch). On `/`, the params are only
consumed inside the `!loading` branch (`app/page.tsx:92-139`); keep that. Do not move them into the topbar or header.

### Pitfall 5: Chatwoot iframe width and horizontal scroll

**What goes wrong:** `.pa-main` is a flex child without `min-width: 0` (admin-shell.tsx lines 254-260 set `flex: 1`, `margin-left: 250px`, no min-width),
so a wide `pa-table` expands the page inside a ~400px iframe.
**How to avoid:** add `min-width: 0` to `.pa-main` (UI-SPEC layout rule 3, confirmed required) and wrap tables in `pa-table-scroll`.

### Pitfall 6: Adding Bootstrap CSS to public pages changes them

**What goes wrong:** `/pesquisa/[token]` loads only the icon CSS today (`pesquisa/[token]/page.tsx:80-85`), and its styling is its own
`<style>` block (`pesquisa-cliente.tsx:171`). Adding `bootstrap.min.css` changes body defaults, button and form reset, and `h*` sizes.
**How to avoid:** load icons only on pesquisa; screenshot-diff before/after at 1280 and 400 px (Validation step 4).

### Pitfall 7: Global CSS leaks into every page

**What goes wrong:** `globals.css` is imported by the root layout (`app/layout.tsx:1`), so every class in it (including `.card`, `.btn-primary`,
`.btn-sm`, `.label`, `.value`, `.actions`, `.grid`, `.page`) applies everywhere. Its `body` rule (`globals.css:248-256`) sets Trebuchet MS and
a radial background. AdminShell overrides body background only while mounted (`admin-shell.tsx:150`).
**How to avoid:** the body change (UI-SPEC drift fix 4) affects **public and not-yet-migrated pages too**. Apply it only in the same wave as the
public-shell work, or verify pesquisa and any remaining legacy page with screenshots.

### Pitfall 8: CSS source order

**What goes wrong:** the AdminShell `<style>` is rendered inside the component body (`admin-shell.tsx:131-530`), so it is emitted after
the `<link>` tags of RecursosBootstrap and after the head `globals.css`. Equal-specificity rules in the shell win over both. Bootstrap rules with
the same selector as a `pa-*` rule are not an issue today (no shared selectors). Global `.btn-primary` / `.card` in globals.css are overridden
by Bootstrap only if Bootstrap comes later (it does, in body). Keep this order when moving the style block.
**Warning sign:** a `pa-*` component looks different when the shell style block is rendered in a different tree than before (e.g., the D-16 gate
rendered outside AdminShell loses `pa-*` rules). See Pitfall 9.

### Pitfall 9: The shell style block only exists while AdminShell is mounted

**What goes wrong:** when D-16 replaces AdminShell with the Chatwoot gate block for `/propostas`, the `pa-*` classes used by the gate block
(for example `pa-empty pa-empty-erro`) have no styles unless the shell `<style>` is rendered. Likewise, `body { background: var(--pa-bg) }` (`admin-shell.tsx:150`)
disappears.
**How to avoid:** either render the gate inside a `PaStylesheet` component that holds the shared `<style>` block (extracted from AdminShell), or
use Bootstrap classes for the gate markup (the orcamento gate uses Bootstrap `alert`/`spinner-border`, `orcamento/page.tsx:364-396`).

### Pitfall 10: `useSearchParams` needs a Suspense boundary for static prerender

**What goes wrong:** `approve/page.tsx:13` calls `useSearchParams()`. If the approve body is moved under a new PublicShell wrapper,
prerendering can fail. **Status:** [ASSUMED] (Next.js App Router behavior, recalled from training; not verified in this session). Verify with `next build`.
**How to avoid:** keep `useSearchParams` in a child component wrapped in `<Suspense>` if the build complains.

### Pitfall 11: Chatwoot iframe clipboard permission (D-19)

**What goes wrong:** `navigator.clipboard.writeText` inside a cross-origin iframe may be blocked by Permissions Policy unless the embedding
iframe grants `clipboard-write`. The Chatwoot dashboard-app iframe attributes are not in this repo.
**Status:** [ASSUMED] (browser policy, not verified here). **How to avoid:** use the clipboard API with a fallback that selects a visible
`<textarea readonly>` so the user can copy with Ctrl+C; test in Chatwoot UAT (D-15).

### Pitfall 12: Chatwoot handshake variants are not identical

**What goes wrong:** a naive "one hook for all three pages" changes behavior. Verified differences (diff of the three effect blocks):
- `orcamento/novo` pre-fills the form from URL params `nome/name/cliente`, `telefone/phone/phone_number`, `email` (its effect, after L240-250), which the other two do not do.
- `orcamento/[id]` does not read `chatid`/`conversationId`/`conversation_id` or `chatwootContactId`/`contact_id` from the URL; it uses only the
  message payload for `conversationId` (its handler at L261-272 sets `validated`, `validationState` only).
- `orcamento/page.tsx` reads URL conversation and contact ids (L204-219) and sets contact id from messages (L235-237); `novo` does the same.
**How to avoid:** extract **only the orcamento variant** (L189-269) as the shared hook; keep novo and [id] local until a separate decision (Open Question O-2).

### Pitfall 13: Client-side gate is not a security boundary

**What goes wrong:** the gate runs in the browser; anyone can call the open `/api/propostas/...` routes with the internal key path
(`propostas-rotas.ts:115-123`: only `config` and `templates/preview` require admin session). D-16 states the proxy rules are unchanged.
**How to avoid:** document it; for D-17 (sends a customer-visible message) add server-side protection (see D-17 section, Security Domain).

## Chatwoot embedding, new windows, and the gate (D-16)

### Which pages are reached from Chatwoot and how

- Handshake (postMessage) present on: `/orcamento` (`orcamento/page.tsx:240-249`), `/orcamento/novo` (`novo:254-262`),
  `/orcamento/[id]` (`[id]:274-283`). Propostas: `sugestao-cliente-chatwoot.tsx` (only when `window.parent !== window`, L51-53) posts
  `chatwoot-dashboard-app:fetch-info` (L67-68) and listens with a strict source check (L59-62 and `contatoDaMensagem` L147-151).
- `/` (home) reads `chatid`/`account_id` from the URL (`app/page.tsx:74-75`) and has no postMessage handshake.
- `/status` has no handshake and no URL context (no `chatid` read). Stays unchanged (D-16).
- No `frame-ancestors` or `X-Frame-Options` header exists in the repo (search over the whole repo, excluding node_modules). Chatwoot
  iframe embedding is therefore not blocked by app code. Infra headers (nginx, Docker) are not in the repo and are [ASSUMED] permissive.
- The Chatwoot configuration that points the dashboard app at these URLs is not in the repo (search found only planning notes). Treat the
  exact dashboard-app URL list as [ASSUMED] until confirmed in Chatwoot.

### New windows and layout assumptions

No new-window target depends on this app's full-width layout. Targets are PDFs and Chatwoot links:
- `app/page.tsx:129-130` "Abrir conversa" (`target="_blank"`, Chatwoot conversation URL).
- `orcamento/[id]/page.tsx:762`, `:957` (`btn-outline-primary`, NFS-e link), `:998` ("Abrir PDF"), `:1264` ("Nova Aba", `pdfViewerUrl`).
- `status/page.tsx:205` `window.open(data.publicUrl, "_blank", "noopener,noreferrer")`; `:270`, `:275` (PDF and Chatwoot links).
- `configuracoes/templates/templates-manager.tsx:153` `window.open(url, "_blank", "noopener,noreferrer")` (preview).
- The PDF modal iframe `iframe_show_document_modal` (`[id]:1268-1273`) uses `height: "100%"` inside `.pdf-modal-body`. The UI-SPEC `pa-modal` sets `max-height: 90vh`; an iframe with `height: 100%` needs a definite-height parent, so the modal body needs an explicit height (e.g. `height: 80vh`). Note it for the planner.

### Handshake code to extract (orcamento/page.tsx, verbatim source)

Verified lines (read this session): `orcamento/page.tsx:189-269`. Key verbatim lines:
- `const [validationState, setValidationState] = useState<"checking" | "valid" | "invalid">("checking");` (L162)
- `window.parent?.postMessage("chatwoot-dashboard-app:fetch-info", "*");` (L242) and `window.parent?.postMessage({ event: "chatwoot-dashboard-app:fetch-info" }, "*");` (L243)
- `const retryId = window.setTimeout(() => requestChatwootInfo(), 1200);` (L252)
- `const validationTimeout = window.setTimeout(() => {` ... `}, 3500);` (L253-262)
- Messages: `"Esta página deve ser acessada através do Chatwoot"` (L256), `"Não foi possível validar o contexto da conversa no Chatwoot"` (L259).
- Dev bypass: `(window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" || window.location.hostname === "0.0.0.0")` (L193-195) and `process.env.NODE_ENV === "development"` (L191): both set valid and return.

### Proposed design (D-16)

Files (proposal, names are Claude's discretion per CONTEXT):
- `apps/frontend/src/components/chatwoot-gate/chatwoot-gate-logica.ts` (pure, no React, no enums, type-strip friendly like `propostas/_shared/chatwoot-contato.ts`): `ehAmbienteDeDesenvolvimento(nodeEnv, hostname)`, `contextoDaUrl(search)` (same parameter names and positive-number rule as L204-219), `decidirEstado({ noIframe, validado })` returning the state and message, `aceitaMensagem({ source, pai, exigirOrigemPai })`.
- `apps/frontend/src/components/chatwoot-gate/use-chatwoot-gate.ts`: the effect body moved verbatim from L189-269 with an options object `{ exigirOrigemPai?: boolean }` (default `false` keeps orcamento identical). Returns `{ validationState, validationMessage, conversationId, chatwootContactId }`.
- `apps/frontend/src/components/chatwoot-gate/chatwoot-gate-estado.tsx`: presentational markup for the "checking" and "invalid" branches (copy the JSX at `orcamento/page.tsx:364-396` without changing text).

Orcamento equivalence rules:
1. Call `useChatwootGate()` at the same point in `OrcamentoListaPage` where the handshake effect is now (after the EventSource effect at L174-187, before the fetch effect at L271). React effect order is then unchanged.
2. Keep state setters and `setConversationId` / `setChatwootContactId` behavior identical (initial values `undefined`, L168-169).
3. Keep both `window.setTimeout` calls and the 3500 ms and 1200 ms constants.
4. `exigirOrigemPai` defaults to `false`, so the orcamento listener still accepts any message (current behavior).

Propostas (D-16):
- `/propostas/page.tsx` and `/propostas/[id]/page.tsx` call the hook with `{ exigirOrigemPai: true }` (recommended, see O-3).
- Gate placement: while `validationState !== "valid"`, render the gate instead of `ListaDePropostas` (`propostas/page.tsx:255`) and disable/hide the "Nova proposta" topbar action (`:244`); on `/propostas/[id]`, do not mount `DetalheProposta` (`[id]/page.tsx:415`) until valid, because it fetches on mount.
- Keep `<RecursosBootstrap />` outside the gate so the gate block has Bootstrap styles (Pitfall 9).

### Coexistence with `sugestao-cliente-chatwoot.tsx` (D-16)

- The suggestion component mounts inside `ClientePainel` (`cliente-painel.tsx:119`) and only registers its listener when inside an iframe (`sugestao:51-53`).
- It accepts a message only when `source === window.parent` (`chatwoot-contato.ts:147-151`: `if (source !== pai) return null;`).
- It requests context to `origemDoPai()` (document.referrer origin, else `"*"`, `sugestao:29-38`), while the gate posts to `"*"` (`orcamento/page.tsx:242-243`). Two `fetch-info` requests per load (gate + suggestion) are harmless (both read-only) but duplicate. Optional: the gate may post to the same origin, but that changes the orcamento copy; for propostas only it is a free choice.
- Both listeners receive the same Chatwoot reply. Neither mutates the other's state. The gate owns `conversationId` (for D-17); the suggestion owns the contact. No shared state is required.
- The suggestion is rendered only after the gate is valid (because it lives inside `DetalheProposta`), so no duplicate listener exists before validation.

### Test strategy (D-16)

1. **Pure logic check** (`apps/frontend/scripts/checar-chatwoot-gate.mjs`, Node >= 22.18, same pattern as `checar-propostas-chatwoot.mjs`): import
   `chatwoot-gate-logica.ts` directly. Cases: dev bypass by hostname and NODE_ENV; URL parse (`chatid`, `conversationId`, `conversation_id`; `0`, negative,
   non-numeric ignored); `decidirEstado` returns the exact pt-BR messages above when not in iframe and when in iframe without validation; `aceitaMensagem`
   rejects `source` null/undefined and any `source !== pai` when `exigirOrigemPai` is true, and accepts any source when false.
2. **Playwright e2e against `next start`** (production build, so NODE_ENV is not development): map a non-localhost hostname to 127.0.0.1 with Chromium's
   `--host-resolver-rules` so the dev bypass (`hostname === "localhost"`) does not fire. Cases: top-level load shows the "deve ser acessada" message after
   ~3.5 s; iframe parent that never replies shows "Não foi possível validar..."; iframe parent that replies with `{ event: "appContext", data: { conversation: { id: 123 } } }`
   (a **fake** payload posted by a local test harness) shows the content; a second cross-origin frame posting the same payload to the propostas page is rejected
   when strict. The reply format is [ASSUMED] (Chatwoot protocol not in repo); the test harness defines it, and UAT (D-15) confirms the real format.
3. Frontend build and types: `next build` and `tsc --noEmit` (not run in this research).

## Chatwoot send path (D-17): what exists today

### The quote flow (reference implementation)

1. HTTP route: `@Post(":id/pdf/send")` -> `resendPdf(id)` -> `this.quotesService.resendPdfToChatwoot(id)` (`quotes/quotes.controller.ts:99-101`) [VERIFIED: apps/backend/src/modules/quotes/quotes.controller.ts:99-101].
2. `resendPdfToChatwoot(identifier)` (`quotes/quotes.service.ts:1207-1270`) [VERIFIED: apps/backend/src/modules/quotes/quotes.service.ts:1207-1270]:
   - `findQuoteByIdentifier`; missing quote -> `NotFoundException("Orcamento nao encontrado")` (L1209).
   - `convId = quote.conversationId ? String(quote.conversationId) : undefined;` -> missing -> `BadRequestException("conversationId ausente no orcamento")` (L1211-1212). **The conversation id is stored on the Quote** (`Quote.conversationId`), set when the quote is created from Chatwoot.
   - PDF source: latest `quoteDocument` by `generatedAt desc` (L1219-1222); if `storagePath` exists and `quotesPdfStorageService.objectExists(...)` then `downloadObjectBuffer(...)` (L1224-1230); else `generateAndStore(this.mapQuoteBody(quote).body)` (L1237), persist `QuoteDocument` with `generatedBy: "resend"` (L1246), then download (L1252).
   - Any failure in PDF obtain -> `BadRequestException("Falha ao obter/gerar PDF para reenvio")` (L1256-1259).
   - Send: `await this.chatwootService.sendAttachment(convId, resolvedBuffer as Buffer, resolvedFileName!, resolvedContentType!);` (L1263). Failure -> `BadRequestException("Falha ao enviar PDF ao Chatwoot")` (L1264-1266). Returns `{ sent: true, message: "PDF reenviado ao Chatwoot" }` (L1269).
   - **Gap:** the return value of `sendAttachment` is not checked. `sendAttachment` returns `{ enabled: false, message: ... }` when config is missing (`chatwoot.service.ts:289-291`), so the quote resend reports success without sending. The proposal endpoint must check `enabled`.
3. Automatic path (quote "enviar" flow, `quotes.service.ts:2078-2141`): text first via `sendOutgoingMessage(convId, finalMessage)` (L2082), Pix copy-paste message (L2085), then the PDF via `sendAttachment` (L2132). PDF errors are swallowed with `logger.warn` (L2133-2135). Quote message text is Portuguese with WhatsApp markup, built at L2052-2075 (e.g. `Olá, ${...}! 👋\\n\\n📋 *Orçamento #${numero}*` at L2052). Do not copy emojis into the proposal text.
4. Client: `ChatwootService` (`integrations/chatwoot/chatwoot.service.ts`):
   - `sendOutgoingMessage(conversationId, message)` (L60-79): `POST ${baseUrl}/api/v1/accounts/${accountId}/conversations/${conversationId}/messages` with `{ content, message_type: "outgoing", private: false }`, timeout 10000, rethrows axios errors (L77). Returns `{ enabled: false, message: "Configuração do Chatwoot ausente." }` when config is missing (L65-66).
   - `sendAttachment(conversationId, buffer, fileName, contentType, opts?)` (L278-343): builds a multipart body by hand; `message_type=outgoing`, `private` (`opts.private === true`, default false), optional `content` (`opts.content`, trimmed, L303-317), file part `name="attachments[]"` with sanitized `filename` (`/[^A-Za-z0-9._-]/g` -> `_`, max 100 chars, L297), safe `Content-Type` fallback `application/octet-stream` (L298-300), timeout **30000** (L339). Same URL as above (L331). Config-missing returns `{ enabled: false }` (L289-291). Axios errors propagate.
   - `getConversation(conversationId)` (L132-151): `GET .../conversations/${conversationId}`; **returns `null` when config is missing** (L144-145); axios errors propagate (no catch).
   - Existing tests show the mock pattern: `{ provide: ChatwootService, useValue: { sendOutgoingMessage: jest.fn(), sendAttachment: jest.fn() } }` (`quotes/quotes.service.unit.test.ts:72`), and `sendAttachment: jest.fn().mockResolvedValue({ enabled: true })` (`quotes/quotes.service.mensagem.test.ts:119`).

### How the PDF is read from storage (both flows)

- Quote PDFs: `QuotesPdfStorageService` (`quotes/quotes-pdf-storage.service.ts`): `armazenarPdf(objectName, buffer)` (L381), `downloadObjectBuffer(objectName)` (L391), `objectExists(objectName)` (L407); MinIO bucket with `ensureBucket` (L435).
- Proposal PDFs use **the same service** (`propostas-pdf.service.ts:106`: `private readonly storage: QuotesPdfStorageService`), with a fixed prefix `PREFIXO_OBJETO = "propostas"` (`:34`, comment: "nao usa MINIO_PATH_PREFIX, que e dos orcamentos").
- Object name: `${PREFIXO_OBJETO}/${numero}/Proposta-${numero}.pdf` (`propostas-pdf.service.ts:199`), where `numero` is the display number derived from the proposal (`numeroExibicaoProposta`). The stored name is written to `Proposta.pdfObjectName` (`propostas.service.ts:604`, `:1271`, `:1526`: `data: { pdfObjectName: objectName, pdfGeradoEm: new Date(), pdfAssinado: assinado === true }`).
- Proposal download (`obterPdf`, `propostas.service.ts:578-607`): checks `STATUS_COM_PDF` and `numeroProposta` (L580), filename `Proposta-${numeroExibicaoProposta(proposta)}.pdf` (L584), serves from the bucket when `existeOficial(pdfObjectName)` (L586-588), **regenerates from `pdfSnapshot`** otherwise (L598-606). Regeneration must **not** happen in the send path (D-17: only proposals that already have a generated PDF can be sent).
- Signed PDFs: `pdfAssinado` (`schema.prisma:674`) and ICP-Brasil signing before storage (`propostas.service.ts:599-600` comment: a PDF without signature is never stored).

### Proposal data model (verified)

`model Proposta` (`apps/backend/prisma/schema.prisma:631-687`) [VERIFIED: schema.prisma:631-687]. Relevant fields verbatim:
- `status           PropostaStatus @default(RASCUNHO)` (L633)
- `numeroProposta   Int?           @unique` (L663)
- `enviadaEm        DateTime?` (L667) — set when generated ("Momento da emissao (gerar)"), not when sent to a customer
- `pdfObjectName    String?` (L670), `pdfGeradoEm      DateTime?` (L671), `pdfAssinado      Boolean   @default(false)` (L674), `pdfSnapshot      Json?` (L678)

**There is no conversation id on `Proposta`.** Confirmed by reading all fields (L632-686). The conversation id for D-17 comes only from the
Chatwoot context (D-16 gate) and is supplied in the request body.

`enum PropostaStatus` (`schema.prisma:621-627`) [VERIFIED: schema.prisma:621-627]: `RASCUNHO`, `LANCANDO`, `ENVIADA`, `FECHADA`, `CANCELADA`.
`STATUS_COM_PDF` is `["ENVIADA", "FECHADA", "CANCELADA"]` (`propostas.service.ts:260`) [VERIFIED: propostas.service.ts:260]. Note it includes `CANCELADA`.

### Proposed endpoint (D-17)

Frontend (client): button "Enviar ao cliente pelo Chatwoot" in `propostas/_componentes/acoes-proposta.tsx` (its `acoesDisponiveis(proposta.status, proposta.pdfDisponivel, ...)` call is at L397), disabled when
`!proposta.pdfDisponivel` with hint "Gere o PDF antes de enviar" (`pdfDisponivel` is a boolean on `PropostaDetalhe`, `_shared/tipos.ts:143` and `:169`), and when no conversation id is known from the gate.

Proxy: add to `rotaPropostaPermitida` (`apps/frontend/src/lib/propostas-rotas.ts`, n===2 block, lines 43-59):

```ts
// shape only; names proposed
if (ehUuid(a) && b === "enviar-chatwoot") return m === "POST";
```

Existing neighbors for the pattern: `if (ehUuid(a) && (b === "gerar" || b === "recuperar" || b === "duplicar" || b === "lancar-no-athos")) { return m === "POST"; }` (L50-52) [VERIFIED: propostas-rotas.ts:50-52]. Keep `exigeAdmin` unchanged (open route, internal key) unless the user approves the admin requirement (Security, O-6). The proxy also needs `checar-propostas-rotas.mjs` cases (the check currently has 134 passing assertions).

Backend:
- Controller: `@Post(":id/enviar-chatwoot")` with `@Throttle({ default: THROTTLE_SENSITIVE })` (same pattern as `@Post(":id/gerar")` at `propostas.controller.ts:231-233`) and `ParseUUIDPipe` on `:id` (pattern at L234).
- DTO (proposed): `EnviarPropostaChatwootDto` with `@IsInt() @Min(1) conversationId: number` (class-validator is already used in `propostas.dto.ts`; `ItemLoteDto` at L107-120 is the pattern).
- Module: `PropostasModule` (`propostas.module.ts`) currently imports `[AthosModule, QuotesModule]` only [VERIFIED: propostas.module.ts]. **Add `ChatwootModule`** (`integrations/chatwoot/chatwoot.module.ts` exports `ChatwootService`, `ChatwootAutomationService` [VERIFIED: chatwoot.module.ts]). `QuotesModule` exports only `QuotesService` and `QuotesPdfStorageService` [VERIFIED: quotes.module.ts:22], so ChatwootService is not available transitively.
- Service method (proposed `enviarAoChatwoot(id, conversationId)`):
  1. `carregar(id)` (existing loader used by `obterPdf` at L579).
  2. Guard: `pdfObjectName` null -> `PropostaError("PDF_INDISPONIVEL", "Gere o PDF antes de enviar.", 409)` (existing code `PDF_INDISPONIVEL` in `propostas.errors.ts`; status 409 used at `propostas.service.ts:582`).
  3. Guard: status (decision O-5). Recommended: allow `ENVIADA` and `FECHADA` only, reject `CANCELADA` with `TRANSICAO_INVALIDA` or a new code.
  4. `propostasPdf.existeOficial(objectName)` false -> 409 `PDF_INDISPONIVEL` (no regeneration).
  5. `buffer = await propostasPdf.baixarOficial(objectName)`; name `Proposta-${numeroExibicaoProposta(proposta)}.pdf` (same as `obterPdf` L584).
  6. Optional: `chatwoot.getConversation(String(conversationId))`: `null` -> 503 (not configured); axios 404 -> 404 "conversa nao encontrada" (verifies the id belongs to this account; see Security).
  7. `const r = await chatwoot.sendAttachment(String(conversationId), buffer, nome, "application/pdf", { content: \`Segue a proposta ${numero}.\` });` where `numero = formatarNumeroProposta(n)` (`propostas-numero.util.ts:13-15`: `` `${PREFIXO}${String(n).padStart(4, "0")}` ``, `PREFIXO = "P-"`).
  8. `if (r.enabled === false)` -> 503 (do not repeat the quote gap at `quotes.service.ts:1263`).
  9. Catch axios/other errors -> `PropostaError("...", "Falha ao enviar PDF ao Chatwoot.", 502)`; new codes must be added to the `PropostaCodigo` union (`propostas.errors.ts`).
  10. Return `{ enviada: true, mensagem: "PDF enviado ao Chatwoot." }` (no `senhaBalcao`; the response interceptor `OcultarSenhaBalcaoInterceptor` is already on the controller, `propostas.controller.ts:70`).

Message text: `Segue a proposta P-NNNN.` is in one multipart message via `content` (single call, so text and file cannot be split).
This differs from the quote flow (two calls). It is the safer choice: a partial send (text delivered, file failed) is impossible.

Re-send: allowed, no idempotency key (per D-17). Each click creates one more message in the conversation.

### Persisting the send (optional, O-7)

Additive migration only (no backfill). Proposed columns (names are proposals): `chatwootConversationId Int?` and `enviadaAoClienteEm DateTime?` on `Proposta`.
Migration folder: `apps/backend/prisma/migrations` exists [VERIFIED: directory listing]. Requires `prisma migrate` against Postgres at deploy. Fixture `apps/backend/src/modules/propostas/__fixtures__/prisma-proposta.fake.ts` may need the new nullable fields (it already lists `pdfObjectName: null` at L118).
If not persisted, the audit trail is the chat itself (Chatwoot message history) and the backend log.

### Error handling summary

| Failure | HTTP | Source of truth |
|---|---|---|
| Proposal not found | 404 | `carregar` / existing `PROPOSTA_NAO_ENCONTRADA` |
| No PDF generated | 409 `PDF_INDISPONIVEL` | `propostas.service.ts:582` pattern |
| PDF object missing in bucket | 409 `PDF_INDISPONIVEL` (no regeneration in send) | new guard |
| Chatwoot not configured (`enabled:false` or `getConversation` null) | 503 | new (fixes `quotes.service.ts:1263` gap) |
| Chatwoot HTTP error | 502 | new code |
| Conversation id invalid (non-positive) | 400 | DTO `@Min(1)` |

## CSV import (D-18) and template (D-19)

### Input and output of the existing analyser (verified)

Browser -> server: `POST /api/propostas/lista/analisar` with body `{ "texto": string }` (`propostas/[id]/page.tsx:206-209`). Proxy: `lista/analisar` POST is allowed (`propostas-rotas.ts:54`).
Server: `@Post("lista/analisar")` (`propostas.controller.ts:117-122`) -> `analisarListaProposta(dto.texto)` (`propostas-lista.util.ts:324`).
`AnalisarListaDto.texto` has `@IsString() @MaxLength(20000)` (`propostas.dto.ts:133-137`). `MAX_LINHAS_PROPOSTA = 200` (`propostas-calc.util.ts:191`); the service throws `LIMITE_ITENS` 422 above it (`propostas.service.ts:915-921`).

Output type (verbatim fields): `AnaliseLista { linhas: LinhaAnalisada[]; validas: number; invalidas: number; ignoradas: number }` and
`LinhaAnalisada { linha: number; textoOriginal: string; nome?: string; quantidade?: string; unidade?: string; erro?: string; ignorada?: true }`
[VERIFIED: apps/backend/src/modules/propostas/propostas-lista.util.ts:18-41].

Line rules (verified):
- Split by `\r\n|\r|\n`, skip blank lines, `linha` = original index (1-based, blanks counted) (L328-333).
- A line with a TAB splits on TAB; else a line with `;` splits on `;` (`analisarLinha` L312-313: `if (textoOriginal.includes("\t")) ...; if (textoOriginal.includes(";")) return analisarDelimitada(base, textoOriginal.split(";"), false);`). **Commas are not separators** on this path; a line with only commas goes to free text.
- Header: `ehCabecalho` needs at least 2 known words among `ITEM, MATERIAL, DESCRICAO, UNIDADE, UND, QUANTIDADE, QTD, QTDE` and no numeric column (`:243-259`) -> `ignorada: true`.
- Columns: exactly one numeric column (quantity), otherwise error `mais de uma coluna numerica: nao deu para saber qual e a quantidade` (`:272-273`) or `nao encontrei a quantidade` (`:271`). More than 3 columns -> `colunas demais; use nome; quantidade; unidade` (`MSG_COLUNAS_DEMAIS`, `:49`, `:305`).
- Quantity reader (`lerQuantidade`, `:96-144`): one separator only; `"quantidade em formato nao reconhecido; use apenas um separador decimal"` (L111) when two separators (so `1.234,56` is **rejected** as is); a `.` followed by exactly 3 digits is rejected as thousands (`MSG_MILHAR`, L121-122); decimals up to 3 for `,` and 2 for `.`; range 0.001 to 10000 (`QTD_MIN_MILLI`, `QTD_MAX_MILLI`, `:46-47`, `MSG_INTERVALO` L54).
- Unit: `UNIDADES_CONHECIDAS` set (`:58`), max 10 chars (`UNIDADE_MAX`, L44).

**Consequence for D-18:** the browser must normalize Brazilian numbers before the analysis call. `1.234,56` becomes `1234,56`. A value like `1.234` (dot plus three digits) is ambiguous on the server too; leave it to the server's `MSG_MILHAR` error (the user sees it in the preview).

### Input and output of the item creation step

- `ItemLoteDto` (`propostas.dto.ts:107-120`): `nome` (1-200 chars), `quantidade` (number, up to 3 decimals, 0.001-10000), `unidade?` (max 10). **No price field.** Its comment says cost comes later, line by line.
- Front: `montarItensLote(linhas)` maps preview rows to `ItemLote { nome; quantidade: number; unidade?: string }` (`propostas/_shared/formatadores.ts:394-435`). `adicionarLote(itens)` posts `{ itens }` to `/itens/lote` (`propostas/[id]/page.tsx:225-227`) with the note "so nome, quantidade e unidade (nunca preco nem custo)" (L224).
- **Consequence:** the `custo` column in D-18 cannot be stored by this path. Options are in O-8.

### Front-end list limits (verified)

`LIMITE_CARACTERES_COLAGEM = 20000` and `LIMITE_LINHAS_COLAGEM = 200` (`formadores.ts:469-470`); `validarTextoColado(texto)` returns pt-BR messages for empty, too long, and too many lines (`:476-486`). Reuse it on the generated text before `onAnalisar`.

### Mapping CSV -> analyser text (proposal)

Parser module (pure): `apps/frontend/src/app/propostas/_shared/importar-csv.ts` (proposal; or `components/`), type-strip safe.

1. Read the file as `ArrayBuffer` (`File.arrayBuffer()`). Decode with `new TextDecoder("utf-8", { fatal: true })`; on error fall back to `new TextDecoder("windows-1252")` (Excel "CSV" files are often ANSI). Strip a leading `` if present (TextDecoder strips BOM by default with `ignoreBOM: false`; verify in the check script).
2. Split lines `\r\n|\r|\n`; drop blank lines.
3. Delimiter: count `;` and `,` in the **header line outside quotes**; pick the larger (tie -> `;`).
4. Header: lowercase, accent-insensitive names must include `item` and `quantidade`; `unidade`, `custo` optional. Missing -> error "O CSV precisa de cabecalho com as colunas item e quantidade." (copy to confirm).
5. Rows: RFC-4180 subset: fields may be quoted with `"`; `""` is an escaped quote; quoted fields may contain the delimiter.
6. For each row: `nome = item.trim()` (required; max 200 after normalization); `quantidade` normalized (`1.234,56` -> `1234,56`; keep single comma/dot decimals); `unidade = (unidade || "UN").trim()`; `custo` read but not emitted (see O-8).
7. Emit analyser text: one line per item `nome;quantidade;unidade`. **Sanitize** `nome`: replace `;`, TAB, CR, LF with a space (the analyser splits on `;` and TAB). The header is **not** emitted (the analyser would ignore it anyway, but emitting it hides the browser header validation).
8. `validarTextoColado(texto)` on the emitted text; reject if more than 200 rows.
9. Call the existing `onAnalisar(texto)` (`propostas/[id]/page.tsx:202-222`), then the existing `ColarListaModal` preview (`linhasDaAnalise`, `montarItensLote`, `contarPrevia`), then `adicionarLote` (`:225-229`). No new server route is needed for D-18.

Line numbers in the preview refer to the **emitted** text, not the CSV file. Keep the CSV row number in the parser output if the preview must show it (the modal shows `l.textoOriginal`; it would show the emitted line). Decide in planning (O-9).

### CSV check cases (for `checar-csv-itens.mjs`)

- BOM + UTF-8 header; ANSI file with accents (windows-1252 fallback).
- `;` and `,` delimiters; quoted field with delimiter and `""`.
- `1.234,56` -> `1234,56`; `2,5` -> `2,5`; `1.000` -> left as is (server reports `MSG_MILHAR`).
- Missing `quantidade` column -> error; missing `unidade` -> `UN`.
- Name containing `;` -> replaced by space.
- 201 rows -> `validarTextoColado` error text.

### Template and AI instruction (D-19)

- Static file: `apps/frontend/public/modelo-itens-proposta.csv` (proposal). `apps/frontend/public/` exists with a `media` folder only [VERIFIED: directory listing]. Next serves `public/` at the site root, so the link is `<a href="/modelo-itens-proposta.csv" download>`.
- Content (proposal): `item;quantidade;unidade;custo` plus 3-5 example rows with `;`. Decision O-8 decides whether `custo` stays in the template (it will be ignored on import).
- Copy text: a constant string in the component (no AI call). Must not contain the characters that break downstream Athos fields if it is ever stored (CLAUDE.md rule for `observacao`); it is UI-only text, so Portuguese accents are fine.
- Copy button: `navigator.clipboard.writeText(texto)` with fallback to a selected `<textarea readonly>` (Pitfall 11).

## Proposal send to Chatwoot: security and limits

- The route is in the open proxy list (no admin session, internal key only) per `propostas-rotas.ts:115-123`. Any client that can reach the frontend
  could call `POST /api/propostas/:uuid/enviar-chatwoot` with any conversation id, and the backend would send a customer-visible PDF. This is the main
  new risk of D-17. Mitigations (choose in planning, O-6): require admin session for this route (`exigeAdmin` returns true for it; the gate then does
  not guard the send), or verify the conversation through `getConversation` (exists and belongs to the configured account) and keep the throttle.
- `conversationId` is user/client supplied (from the gate). Validate `Int` and `>= 1`.
- Chatwoot attachment size limits are not in the repo: [ASSUMED] the platform has a per-file limit; test with a real PDF size in UAT.
- Filename sanitization is already done in `sendAttachment` (`chatwoot.service.ts:297`).

## Code Examples

Shapes only. Every discrete value below is quoted from the file it comes from; new names are proposals.

### Existing Chatwoot attachment call (quote flow, verbatim call)

```ts
// Source: apps/backend/src/modules/quotes/quotes.service.ts:1263
await this.chatwootService.sendAttachment(convId, resolvedBuffer as Buffer, resolvedFileName!, resolvedContentType!);
```

### Proposed proposal send (shape; uses verified signatures)

```ts
// Source: signatures verified in chatwoot.service.ts:278-284 (sendAttachment) and propostas-numero.util.ts:13-15
const r = await this.chatwoot.sendAttachment(
  String(conversationId),
  buffer,
  `Proposta-${numero}.pdf`,            // numero = formatarNumeroProposta(n) -> "P-NNNN"
  "application/pdf",
  { content: `Segue a proposta ${numero}.` },
);
if (r.enabled === false) throw new ServiceUnavailableException("Chatwoot nao configurado."); // proposed
```

Note: `Proposta-${numero}.pdf` follows `obterPdf` (`propostas.service.ts:584`: `` `Proposta-${numeroExibicaoProposta(proposta)}.pdf` ``).

### Proposed route allow-list entry

```ts
// Source pattern: propostas-rotas.ts:50-52
if (ehUuid(a) && b === "enviar-chatwoot") return m === "POST";
```

### Analyser input line (verified format)

```text
Papel sulfite A4 75g;500;RESMA
```

Produces (per `analisarColunas`, `propostas-lista.util.ts:266-284`) `nome`, `quantidade`, `unidade` in `LinhaAnalisada`.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Raw `<Script strategy="beforeInteractive">` inside page components (this repo) | Official docs: beforeInteractive in root layout | Docs (lastUpdated 2026-08-21) [CITED: https://nextjs.org/docs/app/api-reference/components/script] | Works today (Pitfall 1); keep, verify with browser check |
| Legacy `bootstrap-icons.js` script | CSS-only icons (comment in `recursos-bootstrap.tsx:8-9`: JS responds 404 on CDN) | in-repo comment | Migrated pages stop loading a 404 script; no visual effect |

**Deprecated/outdated in the codebase:**
- `btn-accent`, `btn-ghost`, `btn-approve`, `orcamento-*` (see globals cleanup table below).
- Memory note about `/status` (stale; see corrections).

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Chatwoot dashboard-app reply payload shape (`{ event, data: { conversation: { id } } }`) | Chatwoot gate test strategy | Gate tests pass against a fake format; real format may differ (UAT catches) |
| A2 | Chatwoot dashboard-app iframe URL list and attributes (incl. `allow="clipboard-write"`) | Chatwoot embedding; Pitfall 11 | Copy button may need a textarea fallback in production |
| A3 | Next App Router `useSearchParams` needs a Suspense boundary for static prerender | Pitfall 10 | Build failure if approve body is moved; caught by `next build` |
| A4 | Chatwoot attachment size limit | Security | Large PDFs rejected; UAT with real file |
| A5 | Infra (nginx/Docker) sends no `X-Frame-Options`/`frame-ancestors` | Chatwoot embedding | Iframe blocked in production if infra adds headers; UAT |
| A6 | Permissions Policy default for `clipboard-write` in cross-origin iframes is restrictive | Pitfall 11 | Copy button fails inside Chatwoot; fallback covers it |
| A7 | `Proposta.enviadaEm` means "generated" and not "sent to customer" | Data model | Misreading would mis-label stats; read from schema comment L666 |

## Open Questions (decisions for the coordinator)

1. **O-1 (home `/`):** UI-SPEC asks for a "Novo Orçamento" topbar button on `/`, which does not exist today. Add it (new link to `/orcamento/novo` with the Chatwoot query preserved) or leave it out?
2. **O-2 (handshake variants):** extract only the orcamento variant (recommended), or also unify novo's URL prefill and [id]'s missing URL read? Recommendation: only the orcamento variant in this phase.
3. **O-3 (strictness for propostas):** `exigirOrigemPai: true` for propostas (recommended, matches the suggestion component's rule) vs identical to orcamento (accepts any source). This is a deliberate deviation from "same block".
4. **O-4 (pesquisa styling):** load only the icon CSS on `/pesquisa/[token]` (recommended) or Bootstrap CSS too (UI-SPEC wording)?
5. **O-5 (send status guard):** allow send only for `ENVIADA` and `FECHADA` (recommended), or also `CANCELADA` (`STATUS_COM_PDF` includes it)?
6. **O-6 (send auth):** keep the new route open like the other propostas routes (D-16 says proxy rules unchanged) and rely on conversation validation + throttle, or require admin session for `enviar-chatwoot`? The second blocks the gate-only flow; needs user approval.
7. **O-7 (persistence):** add additive columns (`chatwootConversationId Int?`, `enviadaAoClienteEm DateTime?`) or send without storing? Planner's discretion per D-17.
8. **O-8 (custo):** the lote path cannot store cost. Option A (recommended): read `custo` but do not import, show a notice in the preview; keep it in the template with a note. Option B: drop `custo` from the template. Option C: add a cost field to `ItemLoteDto` (backend change, out of phase scope).
9. **O-9 (preview line numbers):** show the CSV row number in the preview (needs a small extension of the modal) or the emitted line (no change)?
10. **O-10 (gate markup classes):** UI-SPEC does not say whether the gate block uses `pa-*` or Bootstrap alert classes; recommendation: Bootstrap classes (identical to orcamento, avoids Pitfall 9) and no restyle of the gate in this phase.
11. **O-11 (SSR of the gate):** the orcamento gate renders the "checking" spinner on the server; keep that for propostas (recommended).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | check scripts, Next, backend jest | yes | v22.22.1 (`node --version`) | — |
| npm | workspaces, `npm run build` | yes (npx present, v11.12.1 per `npx --version`) | 11.12.1 | — |
| Chromium | screenshots, gate e2e | yes | 129.0.6668.29 (`~/.cache/ms-playwright/chromium-1134/chrome-linux/chrome --version`) | — |
| Playwright library | driving Chromium | yes, **not a project dependency**: cached at `/root/.npm/_npx/a78846c3c5730f70/node_modules/playwright` | 1.47.2 (read from `package.json`) | Use only with user approval, or add as devDependency through the legitimacy gate |
| jsdom / Testing Library | hook tests | no (not in root or frontend node_modules) | — | Pure-logic `.mjs` check + Playwright |
| next build | D-14 gate | not run in this research (writes `.next`) | next 16.2.5 | Planner runs in wave 0 baseline |
| tsc | type check | not run in this research | typescript ^5.6.2 (frontend devDependency) | — |
| Chatwoot instance | UAT only | not used | — | Local stub server for e2e |

**Missing dependencies with no fallback:** none.
**Missing with fallback:** jsdom (fallback: pure-logic check + Playwright).

### Check-script baseline (run this session)

All seven scripts exit 0 (`node apps/frontend/scripts/<name>.mjs`); assertions printed as `OK`: checar-filtros-boletos 9,
checar-filtros-url 7, checar-notas 14, checar-ordenacao 21, checar-propostas-chatwoot 27, checar-propostas-formatadores 187,
checar-propostas-rotas 134. No failures and no SKIP (Node 22.22.1 >= 22.18). Each prints a harmless stderr warning about
`"type": "module"` in `apps/frontend/package.json`.

### Playwright smoke result (run this session)

A headless launch with `executablePath` set to the cached Chromium, 400 px viewport, screenshot and `scrollWidth` check ran
successfully: `launch OK, browser 129.0.6668.29 scrollWidth at 400px: 700` (the 700 is a deliberately wide test element). This
proves screenshots and overflow measurement are feasible without installing anything. The cached Playwright is used only from its npx cache path.

## Validation Architecture

> `workflow.nyquist_validation` is not checked here; the section is included as required by the research template.

### Test Framework

| Property | Value |
|----------|-------|
| Framework (frontend) | Node built-in `assert` + type-stripping `.mjs` scripts in `apps/frontend/scripts/` |
| Framework (backend) | Jest (`"test": "jest"`, `apps/backend/package.json:9`; `apps/backend/jest.config.js` present) |
| Browser checks | Playwright 1.47.2 (cached) + Chromium 129 (`executablePath`) — not a declared dependency |
| Config file | `apps/backend/jest.config.js`; frontend scripts have no config |
| Quick run command | `for f in apps/frontend/scripts/*.mjs; do node "$f" || exit 1; done` |
| Full suite command | the quick run + `npm --workspace @orcamento/backend run test -- propostas` + `npm --workspace @orcamento/frontend run build` |

### Phase Requirements -> Test Map (decisions as anchors; no REQ IDs assigned)

| Decision | Behavior | Test Type | Automated Command | File Exists? |
|----------|----------|-----------|-------------------|--------------|
| D-01..D-03 | every internal route renders inside AdminShell (or redirect) | static grep check | `node apps/frontend/scripts/checar-shell-rotas.mjs` (new) | ❌ Wave 0 |
| D-04 | public routes never import AdminShell; pesquisa server page passes props | static check | same script | ❌ Wave 0 |
| D-05 | old import paths still resolve; re-exports exist | build + static | `npm --workspace @orcamento/frontend run build` + check | ❌ Wave 0 (build exists) |
| D-07 | no raw `cdn.jsdelivr.net/npm/bootstrap` tag in migrated pages; SRI hashes equal `recursos-bootstrap.tsx` | static check | `node apps/frontend/scripts/checar-recursos-bootstrap.mjs` (new) | ❌ Wave 0 |
| D-08 | no `orcamento-*` class and no `container my-5` left in migrated files | grep gate | same check script | ❌ Wave 0 |
| D-10 | fetch URLs, handler names, hook call order unchanged in big pages | diff review | `git diff -U0 <base> -- <file>` filtered for `fetch(`, `useState`, `useEffect` | manual + script (new) |
| D-12 | no horizontal page scroll at 400 px | Playwright screenshot + scrollWidth | `node scratch/pw-overflow.cjs` (new, uses cached Playwright) | ❌ Wave 0 |
| D-14 | screenshots before/after at 1280 and 400 px | Playwright | same script; `before` from base commit build | ❌ Wave 0 |
| D-16 | gate logic: messages, dev bypass, URL ids, source rule | pure-logic check | `node apps/frontend/scripts/checar-chatwoot-gate.mjs` (new) | ❌ Wave 0 |
| D-16 | gate behavior in browser (top-level, iframe silent, iframe reply, foreign source) | Playwright e2e on `next start` with `--host-resolver-rules` | `node scratch/pw-gate.cjs` (new) | ❌ Wave 0 |
| D-16 | orcamento gate unchanged | diff review of the moved effect body + Playwright | manual diff + same e2e | manual |
| D-17 | send endpoint: 409 without PDF; 409 when object missing; 503 when `enabled:false`; success calls `sendAttachment` once with text and PDF name | Jest unit with mocked `ChatwootService` and `PropostasPdfService` | `npm --workspace @orcamento/backend run test -- propostas.enviar-chatwoot` | ❌ Wave 0 |
| D-17 | proxy allows POST `enviar-chatwoot`, rejects GET and other paths | pure-logic check | `node apps/frontend/scripts/checar-propostas-rotas.mjs` (extend) | ✅ file exists, cases to add |
| D-17 | button disabled without PDF and without conversation id | Playwright or component test | manual / e2e harness | manual |
| D-18 | CSV parse, normalization, header rule, 200-row limit | pure-logic check | `node apps/frontend/scripts/checar-csv-itens.mjs` (new) | ❌ Wave 0 |
| D-18 | CSV preview flows into `analisarListaProposta` and `/itens/lote` | Jest for backend untouched; browser e2e with a fixture CSV and stubbed `/api/propostas/lista/analisar` | Playwright e2e | ❌ Wave 0 |
| D-19 | template link downloads, copy text present | Playwright (`download` event) | e2e harness | ❌ Wave 0 |

### Sampling Rate

- Per task commit: the quick run command (all frontend `.mjs`).
- Per wave merge: quick run + frontend build + backend propostas tests.
- Phase gate: all of the above green, screenshots reviewed at 1280 and 400, then D-15 human UAT in production and in Chatwoot.

### Wave 0 Gaps

- [ ] `apps/frontend/scripts/checar-shell-rotas.mjs` — D-01..D-04 (grep-based; reads files with `fs`; no network)
- [ ] `apps/frontend/scripts/checar-recursos-bootstrap.mjs` — D-07/D-08 (SRI hashes equal to source; no raw CDN tag in migrated files)
- [ ] `apps/frontend/scripts/checar-chatwoot-gate.mjs` — D-16 pure logic
- [ ] `apps/frontend/scripts/checar-csv-itens.mjs` — D-18 pure parser
- [ ] extend `apps/frontend/scripts/checar-propostas-rotas.mjs` — `enviar-chatwoot` allow-list cases
- [ ] `apps/backend/src/modules/propostas/propostas.enviar-chatwoot.test.ts` — D-17 with mocked Chatwoot (follow `quotes.service.unit.test.ts` pattern; env `CHATWOOT_*` unset)
- [ ] Playwright scratch scripts (outside the repo or under `scratch/`, not committed by default): screenshots, overflow, gate e2e, CSV download, with a local harness page and a local stub for Chatwoot
- [ ] Baseline: `next build` on the base commit (before changes) to know the starting state

### How "no behavior change" is proven (per page)

1. `next build` and `tsc --noEmit` clean (not yet run).
2. Existing 7 check scripts still exit 0 (baseline above: 399 OK assertions).
3. Fetch and handler diff: for each migrated file, extract `fetch(` argument strings and `on[A-Z]\w*=` handler names from `git show <base>:<file>` and from the working tree; they must match except for the approved changes (D-16 gate, D-17 button, D-18 import button). Python or Node script, no network.
4. Screenshot diff: base and after, 1280 and 400 px, for `/`, `/orcamento`, `/orcamento/novo`, `/orcamento/[id]`, `/status`, `/configuracoes/templates`, `/orcamento/[id]/approve`, `/orcamento/[id]/status`, `/pesquisa/[token]` (UI-SPEC step 4). Plus `/propostas` and `/propostas/[id]` after D-16.
5. Overflow: `document.documentElement.scrollWidth <= window.innerWidth` at 400 px on each screen.
6. Bootstrap present: `typeof window.bootstrap?.Toast === "function"` on `/status` and `/orcamento` (Pitfall 2).
7. D3 check (UI-SPEC step 5): `EMPRESA_COR_PRIMARIA=#0d6efd` (white text) and `#fae32a` (ink text) for the public primary button.

### Never send to real customers (test rule for D-17)

- Jest tests use a mocked `ChatwootService`; they must also assert that no HTTP client was called (for example by mocking `axios` as `chatwoot.service.attachment.test.ts` does).
- Playwright and manual checks never click "Enviar ao cliente pelo Chatwoot" against a backend whose `CHATWOOT_BASE_URL` points to the real Chatwoot. Use a local stub HTTP server and set `CHATWOOT_BASE_URL` to it, with `CHATWOOT_ACCOUNT_ID` and `CHATWOOT_API_TOKEN` set to dummy values.
- Use conversation ids that do not exist in the real account in every automated test (e.g. `999999001`).
- Do not read or copy values from `.env` files into tests.

## Security Domain

`security_enforcement` is not disabled in config (absent = enabled).

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes (existing admin session for config and template preview only) | keep as is (`exigeAdmin`) |
| V3 Session Management | no change | — |
| V4 Access Control | yes (D-17 send is open by default) | O-6 decision; throttle `THROTTLE_SENSITIVE` on the route (pattern at `propostas.controller.ts:231-233`) |
| V5 Input Validation | yes (CSV, conversationId, texto) | DTO `@IsInt() @Min(1)`; `@MaxLength(20000)` on texto (existing); CSV size and row limits (client and server); `;`/TAB sanitization of names |
| V6 Cryptography | no change | — |
| V7 Error handling and logging | yes (send errors) | `PropostaError` codes with pt-BR messages without internal detail (`propostas.errors.ts` pattern) |
| V13 API | yes (new route) | allow-list entry (`propostas-rotas.ts`); 404 for unlisted routes (existing) |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Unauthenticated send of a customer-visible PDF to an arbitrary conversation id | Spoofing / Tampering / Elevation | O-6 (admin session) or `getConversation` verification + throttle; never log PDF bytes |
| Client-side gate bypass (`/propostas` without Chatwoot) | Elevation | Documented as UX gate only (same as orcamento); server still open (Pitfall 13) |
| CSV formula injection in item names (`=HYPERLINK(...)`) | Tampering | Names are rendered as React text (no `innerHTML`); no CSV export is planned in this phase; do not add CSV export without escaping |
| Oversized CSV / DoS | DoS | 200-row and 20000-char limits (`formadores.ts:469-470`, `propostas-calc.util.ts:191`); file size cap in the input handler (planner picks, e.g. 200 KB) |
| `innerHTML` with server text in toasts | Tampering (XSS) | Pre-existing: `showToast` builds `wrapper.innerHTML` with `${message}` (`orcamento/page.tsx:137-142`, `status/page.tsx` equivalent). Out of scope for this phase; do not widen it. Note for backlog. |
| Iframe clickjacking of the Chatwoot pages | Spoofing | No frame restriction in the repo (A5); out of scope |

## Project Constraints (from CLAUDE.md)

Directives found in the project and user instructions that apply to this research and to the phase:
- Respond to the user in Portuguese (`memory/feedback_idioma.md`); code, file names and technical comments stay in English where that is the project convention (memory note). This report is written in English per the orchestrator's instruction.
- Do not use AskUserQuestion; ask as a numbered text list (`memory/feedback_askuserquestion.md`). The Open Questions above are numbered for that purpose.
- Do not modify code unless the user explicitly asks to implement (`memory/feedback_nao_mexer_codigo.md`). This research changed no source file.
- Athos production: never write test data to the Athos database; do not run write tests against it (`memory/athos_postgres_9_0_5.md`). Relevant to D-18/D-17 only if item text ever reaches Athos.
- Athos rule: no special characters (arrows, emojis) in `observacao` fields (CLAUDE.md, Athos section) — relevant if proposal item names or messages are copied to Athos observacao. Not used in D-17 text (`Segue a proposta P-NNNN.`).
- Use VPS URL first, localhost fallback for the API (`memory/project_urls.md`); not relevant to the research itself.
- Frontend check scripts need Node >= 22.18 (CONTEXT code_context); satisfied (v22.22.1).
- Do not install anything globally (research instruction); the Playwright use here is from the cache only.

## Sources

### Primary (HIGH confidence — read in this session)
- `.planning/phases/58-padronizacao-visual-de-todas-as-paginas-do-frontend/58-CONTEXT.md` (D-01..D-19, read in full)
- `.planning/phases/58-padronizacao-visual-de-todas-as-paginas-do-frontend/58-UI-SPEC.md` (read in full; corrections above)
- `apps/frontend/src/app/layout.tsx`, `app/globals.css` (360 lines, read in full), `app/page.tsx` (145, read in full)
- `apps/frontend/src/app/contas-receber/_shared/recursos-bootstrap.tsx` (36, read in full; SRI hashes L16, L23, L29)
- `apps/frontend/src/app/contas-receber/admin-shell.tsx` (ranges 1-80, 80-140, 131-530 style map, 530-533)
- `apps/frontend/src/app/orcamento/page.tsx` (ranges 47-124, 160-270, 350-400, 550-566), `orcamento/[id]/page.tsx` (189-303, 684-760 region, 1256-1280), `orcamento/novo/page.tsx` (174-283 via diff, 545-556, 836-853), `status/page.tsx` (42-73, 287-290, 436-454), `orcamento/[id]/status/page.tsx` (1-22, 60-72), `orcamento/[id]/approve/page.tsx` (10-22, 216-236), `configuracoes/templates/templates-manager.tsx` (305-318, 366-372, 446-452), `pesquisa/[token]/page.tsx` (66-89), `pesquisa-cliente.tsx` (165-172)
- `apps/frontend/src/app/propostas/_componentes/sugestao-cliente-chatwoot.tsx` (40-110), `propostas/_shared/chatwoot-contato.ts` (read in full)
- `apps/frontend/src/lib/propostas-rotas.ts` (read in full), `app/api/propostas/[[...path]]/route.ts` (read in full)
- `apps/backend/src/modules/quotes/quotes.service.ts` (1200-1270, 2040-2150), `quotes.controller.ts` (92-102)
- `apps/backend/src/modules/integrations/chatwoot/chatwoot.service.ts` (60-79, 132-151, 278-344), `chatwoot.module.ts`
- `apps/backend/src/modules/propostas/propostas.service.ts` (260, 575-612, 913-923), `propostas.controller.ts` (70-120, 231-300), `propostas-lista.util.ts` (18-41, 96-146, 243-339), `propostas-numero.util.ts`, `propostas.errors.ts`, `propostas.module.ts`, `propostas-pdf.service.ts` (33-34, 100-106, 165-204, 299-305), `dto/propostas.dto.ts` (105-137)
- `apps/backend/prisma/schema.prisma` (621-687)
- `node_modules/next/package.json`, `node_modules/next/dist/client/script.js` (230-274)
- `apps/frontend/src/app/propostas/_shared/formatadores.ts` (394-486), `propostas/[id]/page.tsx` (99-102, 202-229, 363-415)

### Official docs (fetched this session)
- Next.js Script API reference, `beforeInteractive` (lastUpdated 2026-08-21): https://nextjs.org/docs/app/api-reference/components/script

### Runs (this session)
- Seven frontend check scripts (exit 0, 399 OK assertions in total)
- Chromium 129 + cached Playwright 1.47.2 smoke test (launch, screenshot, scrollWidth)
- Python scan of 147 source files for 51 `globals.css` selectors (table below)

### Tertiary (LOW, flagged)
- Chatwoot platform behavior beyond what the repo code calls (see Assumptions A1, A2, A4, A6)

## Globals cleanup table (grep scan this session)

Python scan (`/tmp/claude-0/-root-SistemaOrcamento/d4222bbe-c200-4242-ab6e-7adb78e34613/scratchpad/css_usage.py`), 147 source files, 51 selectors in `globals.css`.
Dynamic class names (for example `orcamento-status-${...}`) are a blind spot; the one dynamic case is handled explicitly.

| Selector group | Files using it today | Action after migration |
|---|---|---|
| `theme-light`, `theme-dark`, `shell`, `hero` | 0 | delete (UI-SPEC agrees) |
| `btn-secondary` | 0 | delete candidate (UI-SPEC keeps it under the "btn" group; flag) |
| `orcamento-alert-sucesso`, `orcamento-assina`, `orcamento-btn`, `orcamento-btn-modal`, `orcamento-fazantes`, `orcamento-field`, `orcamento-form`, `orcamento-input`, `orcamento-label`, `orcamento-modal*` (5), `orcamento-status-aprovado`, `-cancelado`, `-em_producao`, `-entregue`, `-pendente`, `-pronto_para_entrega`, `-emproducao`, `-prontoparaentrega` | 0 literal (status ones only through dynamic class in `app/page.tsx:114`) | delete |
| `orcamento-alert`, `orcamento-alert-info`, `orcamento-app`, `orcamento-card`, `orcamento-lista`, `orcamento-logo`, `orcamento-main`, `orcamento-status`, `orcamento-subtitle`, `orcamento-tabela`, `orcamento-title` | `app/page.tsx` only | delete after `/` migrates |
| `orcamento-header` | 5 files (`app/page.tsx`, `orcamento/page.tsx`, `orcamento/novo`, `orcamento/[id]`, `status`) | delete after all 5 migrate |
| `btn-accent` | `app/page.tsx` only (line 121) | delete after `/` migrates |
| `btn-sm` | 21 files | keep (UI-SPEC: verify before change) |
| `btn-primary` | 14 files | keep (UI-SPEC: deferred) |
| `card`, `label`, `value`, `list`, `actions`, `btn`, `grid`, `page` | 5, 28, 35, 4, 6, 28, 7, 3 files (word matches; some are false positives) | keep (UI-SPEC: deferred) |
| `hero` | 0 | delete |

Also outside globals.css: `.btn-approve` (approve page `<style>`), `orcamento-section` (4 page `<style>` blocks), `.kanban-*` (status page `<style>`, `kanban-` only in `status/page.tsx`).

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH (versions read from installed packages and package.json)
- Architecture (shell, shared components, Next Script behavior): HIGH for what the code does; MEDIUM for the docs-vs-usage gap (documented, not verified in the browser)
- Chatwoot embedding and reply protocol: MEDIUM (repo code only; platform behavior is [ASSUMED])
- D-17 send path: HIGH (read end to end in backend)
- D-18 CSV mapping: HIGH (analyser and DTO read in full for the relevant parts)
- Pitfalls: HIGH for code-derived pitfalls, MEDIUM for browser-policy items (A2, A6)

**Research date:** 2026-11-29
**Valid until:** 2026-12-29 (30 days; repo is actively changing, re-check line numbers if files move before planning)
