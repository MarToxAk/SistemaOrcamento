# Phase 56: Melhorias da proposta (margem em todos, importar orcamento do Athos, acesso sem senha) - Research

**Researched:** 2026-11-28
**Domain:** Next.js 16 proxy + NestJS 11 / Prisma 5 backend; read-only PostgreSQL 9.0.5 (Athos ERP) reads
**Confidence:** HIGH for code-structure facts (files read this session); MEDIUM for PostgreSQL 9.0.5 SQL compatibility (the local clone is PG14); LOW for the Chatwoot dashboard-app configuration (external, not in repo)

<user_constraints>
## User Constraints (from CONTEXT.md)

Copied verbatim from `.planning/phases/56-melhorias-da-proposta-margem-em-todos-importar-orcamento-do/56-CONTEXT.md`.

### Locked Decisions

```
### Margem em todos (decidido pelo usuario em 2026-11-28, pendencia tirar-ajuste-percentual)
- Remover o tipo de ajuste PERCENTUAL por item na tela e no DTO de entrada; ficam MARGEM (margem % sobre o custo, D-31 da Fase 55) e VALOR (preco unitario final em R$).
- "Aplicar % em todos os itens" vira "Aplicar margem em todos os itens": aplica a mesma margem sobre o custo de cada item (ceil no centavo por item, BigInt); itens sem custo ficam como estao e a resposta e a tela dizem quais foram pulados.
- Isto revisa D-11 da Fase 55 (aplicar % em todos) e a frase de D-31 que dizia que "Aplicar % em todos" ficava inalterado.

### Importar orcamento do Athos
- Preco base de cada item importado = preco ATUAL do cadastro (precovendaproduto(idproduto)), igual a adicionar item (D-01 da Fase 55); o valoritem do orcamento original NAO e usado.
- Desconto do orcamento original e ignorado (preco cheio do cadastro); o ajuste de preco e feito depois por margem ou valor. Coerente com D-03 da Fase 55 (proposta nao tem desconto).
- Do orcamento original vem: os produtos (idproduto) e as quantidades, e o cliente (idcliente) quando houver.
- Guardar o numero do orcamento de origem na proposta: coluna nova idorcamentoOrigem (Int, opcional) em Proposta, com migration so aditiva e idempotente; mostrar na tela da proposta e na lista; NAO aparece no PDF. O lancamento continua criando um orcamento NOVO no Athos (a proposta nunca altera o orcamento original). — **Reversibility:** costly — coluna persistida; propostas importadas antes de existir a coluna ficariam sem origem.
- Nunca escrever no Athos nesta leitura (so SELECT; producao em 192.168.33.198).

### Acesso sem senha (decidido pelo usuario em 2026-11-28, pendencia senha-de-propostas)
- /propostas e /propostas/<id> sem senha, com o mesmo mecanismo de /orcamento e /status: proxy do Next com backendFetch (INTERNAL_API_KEY no servidor), sem requireAdminSession; sem PasswordGate nas paginas; menu "Propostas" visivel sem senha.
- Inclui "Gerar e lancar no Athos" (aceito pelo usuario: gera sempre um orcamento, nao venda). Continua a confirmacao com caixa de ciencia + assinante e PROPOSTA_ESCRITA_ATIVA como liga/desliga.
- Configuracoes continua so com a senha de configuracoes: rotas config (GET/PATCH) e templates/preview seguem com sessao admin no proxy e @AdminOnly no backend. Backend: tirar @AdminOnly da classe PropostasController e aplicar so nessas rotas; demais rotas ficam com a chave interna global (InternalAuthGuard). — **Reversibility:** costly — muda o modelo de autorizacao das rotas de proposta (inclui uma rota que escreve no Athos de producao).
- Abrir Propostas dentro do Chatwoot e preencher o cliente pela conversa (postMessage fetch-info, como /orcamento/novo) ENTRA nesta fase. O fetch-info so preenche dados; nao e autenticacao.

### Decided autonomously
- [Margem] Q: "Rota de aplicar em todos" → Selected: "POST :id/aplicar-margem substitui :id/aplicar-percentual (controller, service e lista permitida do proxy)" — so o frontend do proprio sistema chama a rota.
- [Margem] Q: "Limites da margem" → Selected: "mesmas regras do D-31 (maior que -100%, teto 100000%, ceil BigInt)" — regra local do util de calculo.
- [Margem] Q: "Itens ja salvos com PERCENTUAL" → Selected: "mantem o preco gravado; o tipo legado e so lido (exibido), nunca recalculado; o DTO de entrada nao aceita mais PERCENTUAL" — ajusteTipo e texto livre, sem migracao.
- [Importar] Q: "Onde importar" → Selected: "so como NOVA proposta (rascunho novo), nao dentro de uma existente" — botao e rota novos, faceis de estender.
- [Importar] Q: "Custo e nome dos itens" → Selected: "do cadastro atual do produto (D-12), o mesmo caminho de adicionar item" — reusa adicionarItem.
- [Importar] Q: "Cliente" → Selected: "usa o idcliente do orcamento quando houver; sem cliente o rascunho fica sem cliente (D-15)" — campo editavel depois.
- [Importar] Q: "Orcamento cancelado ou ja vendido" → Selected: "importa mesmo assim com aviso do status; orcamento inexistente = 404 claro" — so leitura, nada gravado no Athos.

### Claude's Discretion
- Layout do botao/modal "Nova proposta a partir do orcamento do Athos" e do aviso de itens pulados.
- Produto do orcamento que nao existe mais ou nao pode ser lido: pular com aviso (nao bloquear a importacao inteira).
```

**Decisions inherited from Phase 55 (still in force unless revised above):** D-01 (price = precovendaproduto), D-03 (adjustment is not discount), D-08/D-09 (only RASCUNHO editable; snapshot of prices/costs), D-12 (custo = valorcustounitario, NULL/zero = sem custo), D-15 (client required before generating), D-23 (ceil to the centavo with BigInt), D-30 (PROPOSTA_ESCRITA_ATIVA kill-switch), D-31 (MARGEM rules, revised here for PERCENTUAL removal and "Aplicar margem").

### Deferred Ideas (OUT OF SCOPE)
```
- Debito da Fase 44: SQL_LER_PRODUTOS zera custo quando imposto e NULL (fase propria).
```

### Requirement IDs
No requirement IDs were provided for this phase (ROADMAP lists them as TBD). This research uses derived labels so the planner can map tasks: **P56-M** (margem em todos), **P56-I** (importar orcamento do Athos), **P56-A** (acesso sem senha + Chatwoot prefill).
</user_constraints>

## Summary

Phase 56 changes three things in the Phase 55 proposal module, all inside existing code paths. No new packages are needed.

1. **P56-M (margem em todos).** Remove `PERCENTUAL` from the item adjustment input (DTO, service `resolverAjuste`, UI selector) and replace `POST :id/aplicar-percentual` with `POST :id/aplicar-margem`. The calculation already exists: `ajustarPrecoCentavos(custoMilli, parseMargemMilli(valor))` in `propostas-calc.util.ts` implements the exact ceil-in-BigInt rule. The new work is per-item skip logic (today `recalcularItem` throws `CUSTO_INDISPONIVEL` for a no-cost item, which would fail the whole batch) and a response that lists the skipped items. There is a conflict to resolve: the CONTEXT says legacy PERCENTUAL items are "nunca recalculado", but `atualizarItem` recomputes every item (including legacy PERCENTUAL) on any edit.
2. **P56-I (importar orcamento do Athos).** New draft proposal from an Athos orcamento number. Reads the orcamento with the existing read-only path (`AthosOrcamentoService.buscarOrcamento`, which runs inside `SET TRANSACTION READ ONLY`), takes `idproduto`, `quantidade` and `idcliente`, and re-prices each product from the current cadastro with `obterProdutoProposta` (`precovendaproduto`). Adds one nullable column `Proposta.idorcamentoOrigem`. Important trap: the existing `SQL_LER_ITENS` uses an inner `JOIN produto`, so items whose product no longer exists disappear silently; the importer cannot warn about them without a separate query.
3. **P56-A (acesso sem senha).** The Next proxy and the Nest controller currently gate every propostas route. The change splits them: config (GET/PATCH) and `templates/preview` stay admin-gated; everything else moves to `backendFetch` (internal key only). The proxy's allowlist decision function `decidirAcessoProxy` has no notion of "admin route" yet, so it must be extended. About ten backend HTTP assertions expect 401 without the admin key and will flip. The Chatwoot prefill is an extra: `/orcamento` and `/orcamento/novo` also contain a Chatwoot-only UI block (`Acesso Restrito`), which must NOT be copied into `/propostas` unless the user asks for it (open question Q1).

**Primary recommendation:** Implement in this order: (1) calc/DTO/service for margem with per-item skip and a new `aplicar-margem` route; (2) migration `idorcamentoOrigem` plus a new import service method that reuses the `adicionarItem` product checks and writes through one `$transaction`; (3) the proxy split plus controller `@AdminOnly` moved to method level; (4) UI: remove `PasswordGate`, add the import modal, origin column/field, and the Chatwoot prefill. Update the test suites listed in Validation Architecture in the same wave as each change.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Margem em todos (calc + per-item skip) | API / Backend (`PropostasService`, `propostas-calc.util.ts`) | Browser (button, skipped-items message) | Money math must stay BigInt on the server (D-23); UI only sends intent |
| Read Athos orcamento and products (SELECT only) | API / Backend (`AthosOrcamentoService`) | Database / Storage (Athos PG 9.0.5, external) | Existing read-only transaction wrapper `lerSomenteLeitura` already enforces `SET TRANSACTION READ ONLY` |
| Import = new draft from orcamento | API / Backend (`PropostasService` + `AthosOrcamentoService` reads) | Browser (modal with number input, preview of warnings) | Snapshot of price/cost must be written by the server (D-09) |
| Persist `idorcamentoOrigem` | Database / Storage (Sistema PG, Prisma `Proposta`) | API / Backend (DTO/response field) | Additive column in the Sistema database; never in Athos |
| Exclude origin from PDF | API / Backend (`montarContextoProposta` whitelist in `propostas-pdf.util.ts`) | — | PDF builder uses an explicit whitelist; the new column is not added to it |
| Access split (open vs admin routes) | Frontend Server (Next proxy `api/propostas/[[...path]]/route.ts`) | API / Backend (`@AdminOnly` at method level, global `InternalAuthGuard`) | Two layers already exist; both must agree on which routes are admin |
| Chatwoot client prefill | Browser (postMessage `chatwoot-dashboard-app:fetch-info`) | Frontend Server (`/api/athos/clientes` proxy) | postMessage is UI-only; lookup goes through the existing Athos client proxy |
| Admin session for config/templates | Frontend Server (`requireAdminSession`, cookie) | API / Backend (`AdminAuthGuard`, `x-admin-api-key`) | Unchanged |

## Standard Stack

### Core (all already in the repository; no installation)

| Library | Version (from package.json) | Purpose | Why Standard in this repo |
|---------|-----------------------------|---------|---------------------------|
| @nestjs/common | `"^11.1.19"` (apps/backend) | Controllers, guards, `ParseUUIDPipe`, `Throttle` | Backend framework for every module |
| @prisma/client | `"^5.22.0"` (apps/backend) | Proposta / PropostaItem persistence, `$transaction` | ORM for the Sistema database |
| prisma (CLI) | `"^5.19.1"` (apps/backend devDeps) | `prisma generate`, migrations | Migrations are hand-written SQL in `prisma/migrations` |
| class-validator / class-transformer | `"^0.14.1"` / `"^0.5.1"` (apps/backend) | DTO validation (`@IsIn`, `@IsNumber`, `@Transform`) | Used by all DTOs in `propostas/dto/propostas.dto.ts` |
| next | `"^16.2.5"` (apps/frontend) | Route handlers (`params` is a Promise in the proxy) | Frontend framework |
| react / react-dom | `"18.3.1"` (apps/frontend) | UI | Frontend |
| jest / ts-jest | `"^30.3.0"` / `"^29.4.9"` (apps/backend devDeps) | Unit and HTTP tests | Backend test runner (`"test": "jest"`) |
| pg | (not read this session) | Athos read/write pool used by `athos-orcamento.service.ts` | Existing Athos connector |

### Supporting

| Asset | Where | Use |
|-------|-------|-----|
| `lerSomenteLeitura` | `athos-orcamento.service.ts` (~1098-1127) | Every new Athos read goes through it (READ ONLY, statement timeout, ROLLBACK) |
| `obterProdutoProposta` | `athos-orcamento.service.ts` (~1248) | Re-price an imported product at its current `precovendaproduto` |
| `buscarOrcamento` | `athos-orcamento.service.ts` (~1259) | Read orcamento header and items (404 `ORCAMENTO_INEXISTENTE`) |
| `buscarClienteParaProposta` | `athos.service.ts` | Validate and snapshot the imported client |
| `refDoOrcamento` | `athos-orcamento-idempotencia.service.ts` | Not needed by import (import writes nothing to Athos) |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Reusing `adicionarItem` per imported item | A new batch method | Batch is cleaner for N products (one read) but must replicate the same checks (`PRODUTO_INEXISTENTE`, `PRECO_INDISPONIVEL`, `QUANTIDADE_FRACIONADA`, limit 200). Recommended: extract the shared check into a private helper and use it from both `adicionarItem` and import |
| Reusing `buscarOrcamento` for items | A new LEFT JOIN query | `buscarOrcamento` drops orphan items silently (inner JOIN). A new query is needed to warn about "produto que nao existe mais". Do not change `SQL_LER_ITENS` (used by the IA read path) |
| Dialog library | Plain modal like `confirmar-lancamento.tsx` | No new dependency; the existing confirm component already implements a modal pattern |

**Installation:** none.

**Version verification:** not applicable; no package is added or upgraded.

## Package Legitimacy Audit

Not applicable: this phase installs no external packages. No `npm view`, `pip index` or `cargo search` gate is required. Every library above is already in the lockfile/package.json.

## Current-State Findings (what the code does today)

All of the following were read this session. Quotes are verbatim.

### Margem and percentual

- `apps/backend/src/modules/propostas/dto/propostas.dto.ts` line 91: `  @IsIn(["PERCENTUAL", "VALOR", "MARGEM", "NENHUM"])` (the item adjustment DTO still accepts PERCENTUAL).
- Same file, lines 131-135: `export class AplicarPercentualDto {` with `  @Min(-99.999)`, `  @Max(1000)`, `  percentual!: number;`. The new route needs a new DTO (`AplicarMargemDto`) with a margin max of `100000`.
- `apps/backend/src/modules/propostas/propostas-calc.util.ts` lines 66-75: `export function ajustarPrecoCentavos(precoMilli: bigint, pctMilli: bigint): bigint {` ... `return (precoMilli * fator + 999999n) / 1000000n;`. Margin = `custo x (1 + margem/100)` with one ceil. Arithmetic check: custo `15.600` (15600 milli) with margem `350` (350000 milli-percent) gives fator `450000`, result `7020` centavos = R$ 70,20, which matches the example in CONTEXT.
- Same file, lines 168-175: `} else if (ajuste.tipo === "MARGEM") {` then `if (custoMilli === undefined || custoMilli <= 0n) {` throws `CUSTO_INDISPONIVEL`. This throw is what must be caught per item in the batch.
- `apps/backend/src/modules/propostas/propostas.service.ts` lines 690-724, `aplicarPercentualEmTodos`: line 699 `const limpar = pctMilli === 0n;`, line 701 `const ajuste: AjustePreco | null = limpar ? null : { tipo: "PERCENTUAL", valor };`, and the update writes `ajusteTipo: limpar ? null : "PERCENTUAL"`. **Zero clears adjustments here**; for margem, 0 must mean "preco = custo" (D-31), not "clear". The UI text "Use 0 para limpar os ajustes" must change.
- `propostas.service.ts` lines 604-615, `recalcularItem`: calls `calcularItemProposta` with `custoMilli: milliDe(item.custoUnitario)`; any `CalcPropostaError` is converted by `converterErroCalculo` into a 422 for the whole call.
- `propostas.service.ts` lines 217-225, `ajusteArmazenado`: line 218 `if (item.ajusteTipo !== "PERCENTUAL" && item.ajusteTipo !== "VALOR" && item.ajusteTipo !== "MARGEM") return null;`. Legacy PERCENTUAL is still read here (good for display).
- `propostas.service.ts` lines 617-672, `atualizarItem`: line 650 `let ajuste: AjustePreco | null = ajusteArmazenado(item);` and line 658 `const calculo = this.recalcularItem(item, qMilli, ajuste);`. **Every edit of an item recomputes its price, including legacy PERCENTUAL items.** The CONTEXT says legacy items are "nunca recalculado". This is a conflict (see Pitfall 1).
- `apps/backend/prisma/schema.prisma` lines 695-696: `  /// Ajuste: "PERCENTUAL" ou "VALOR".` / `  ajusteTipo       String?`. The column is free text, so MARGEM needs no migration. The comment is stale (MARGEM exists) and should be updated.
- `apps/frontend/src/app/propostas/_shared/formatadores.ts` lines 78-84: `export type TipoAjusteTela = "NENHUM" | "PERCENTUAL" | "VALOR" | "MARGEM";` and `const base: TipoAjusteTela[] = ["NENHUM", "PERCENTUAL", "VALOR"];`. The selector must drop PERCENTUAL, but `rotuloAjuste` must keep a label for legacy items.
- `apps/frontend/src/app/propostas/_shared/tipos.ts` lines 46-48: `export interface AjusteItem {` / `  tipo: "PERCENTUAL" | "VALOR" | "MARGEM";` (legacy read type).
- `apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx` lines 37-39: `const PERCENTUAL_MIN = -99.999;`, `const PERCENTUAL_MAX = 1000;`, `const MARGEM_MAX = 100000;`. The "Aplicar % em todos os itens" bar is in the same file (`TabelaItens`, line ~341).
- `apps/frontend/src/app/propostas/[id]/page.tsx`: `aplicarPercentual` posts `"/aplicar-percentual"` (grep).
- `apps/frontend/src/lib/propostas-rotas.ts` line 43: `    if (ehUuid(a) && b === "aplicar-percentual") return m === "POST";` (allowlist entry to replace).

### Import (Athos read path)

- `apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts` lines 319-322 (`SQL_LER_ITENS`): `SELECT i.sequenciaitem, i.idproduto, p.descricaoproduto, i.quantidadeitem, i.valoritem,` / `FROM orcamento_item i JOIN produto p ON p.idproduto = i.idproduto` / `WHERE i.idorcamento = $1 ORDER BY i.sequenciaitem`. **Inner JOIN: orphan items vanish.** `buscarOrcamento` (lines 1259-1321) returns `itens` built from this result, so the importer cannot see them.
- Same file line 235: `const SQL_SOMENTE_LEITURA = "SET TRANSACTION READ ONLY";`; `lerSomenteLeitura` (lines 1098-1127) runs `BEGIN`, `SET TRANSACTION READ ONLY`, `SET LOCAL statement_timeout`, the callback, then `ROLLBACK`. This is the safe read wrapper to reuse.
- Same file line 1283: `const status = cab.statusorcamento === null || cab.statusorcamento === undefined ? "aberto" : cab.statusorcamento === true ? "convertido" : "outro";` and line 1293: `cancelado: boolOuNull(cab.cancelado),`. These are the fields for the "cancelado / ja convertido" warning. The meaning of `statusorcamento` is only the code's label (ASSUMED, see Assumptions A2).
- Same file lines 257-259 (`SQL_LER_PRODUTOS_PROPOSTA`): `FROM produto p WHERE p.idproduto = ANY($1::int[])`; lines 303-312 (`SQL_PROPOSTA_PRODUTOS_SELECT`) end with `WHERE p.statusproduto = true AND COALESCE(p.vendeproduto, true) = true`. So inactive or non-sellable products are already filtered out by `obterProdutoProposta` (returns null).
- Same file lines 33-52, `OrcamentoAthosCodigo`: includes `"PRODUTO_INEXISTENTE"`, `"PRODUTO_INATIVO"`, `"PRECO_INDISPONIVEL"`, `"QUANTIDADE_FRACIONADA"`, `"CLIENTE_INEXISTENTE"`, `"ORCAMENTO_INEXISTENTE"`. The import warnings should reuse these codes.
- `apps/backend/src/modules/propostas/propostas.service.ts` lines 501-567, `adicionarItem`: line 508 `const produto = await this.athosOrcamento.obterProdutoProposta(dto.idproduto);`; line 503 limit `LIMITE_ITENS` (MAX 200); line 529 `custoMilli = paraMilli(produto.custoUnitario ?? "0");`; line 530 `if (!produto.permiteFracionar && qMilli % 1000n !== 0n)` raises `QUANTIDADE_FRACIONADA`; the transaction at lines 545-564 creates the item and updates `totalValor`. Import should reuse this logic, not duplicate it.
- `propostas.service.ts` lines 423-438, `montarDadosCabecalho`: `const cliente: ClientePropostaDetalhe | null = await this.athos.buscarClienteParaProposta(dto.idclienteAthos);` and `if (!cliente) { throw new PropostaError("CLIENTE_INEXISTENTE", "Cliente nao encontrado no Athos.", 422);`. **A client removed from Athos would make the import fail** unless the importer catches this and leaves the client null with a warning.
- `propostas.service.ts` lines 1001-1006, `duplicar`: `status: "RASCUNHO",` / `duplicadaDeId: o.id,`. The duplicate copies fields one by one (lines 1007-1040) and will not copy a new `idorcamentoOrigem` unless added (open question Q2).
- `propostas.service.ts` lines 1100-1105, `listar`: a numeric `q` filters `where.idorcamentoAthos = Number(q)` (the **emitted** proposal number), not the origin.

### Access split

- `apps/backend/src/modules/propostas/propostas.controller.ts` line 61: `@AdminOnly()` on the class (line 58-62 block); line 62 `@Controller("propostas")`. Route order matters: `@Get("produtos")` (line 72), `@Get("config")` (78), `@Patch("config")` (84), `@Get("assinantes")` (91), `@Get("clientes/:idcliente")` (97), `@Get()` (103), `@Post()` (109), `@Post("templates/preview")` (120), then parametric `@Get(":id")` (145).
- `apps/backend/src/modules/security/admin.decorator.ts`: `export const AdminOnly = () => applyDecorators(UseGuards(AdminAuthGuard));` (method-level use is supported).
- `apps/backend/src/modules/app.module.ts` lines 65-72: `APP_GUARD` for `ThrottlerGuard` and `InternalAuthGuard` (global). So the internal key is always required; `@AdminOnly` adds the admin key on top.
- `apps/frontend/src/app/api/propostas/[[...path]]/route.ts` lines 19-25: `async function encaminhar(...)`, `const decisao = decidirAcessoProxy({` / `temSessao: requireAdminSession(req),`. Every request needs a session; the function then calls `adminBackendFetch` (admin + internal keys) for every allowed path.
- `apps/frontend/src/lib/admin-session.ts` lines 84-88: `export function requireAdminSession(req: NextRequest): boolean {` / `if (!process.env.CONFIG_PANEL_PASSWORD) return true;` / cookie check. Note: when `CONFIG_PANEL_PASSWORD` is unset, `requireAdminSession` returns true (ASSUMED deployment behavior; by design per the file's comment).
- `apps/frontend/src/lib/propostas-rotas.ts` lines 24-57, `rotaPropostaPermitida`: n===1 allows GET only for `produtos` and `assinantes`; `config` allows GET/PATCH (line 34); a UUID allows GET/PATCH; n===2 has `aplicar-percentual` (line 43) and `templates/preview` POST (line 49). **There is no POST branch for a one-segment static path** (needed for import), and no GET branch for `orcamento-athos/:id` (needed for a preview).
- `decidirAcessoProxy` (end of the same file): 401 for any request without session (before the allowlist check), 404 for non-allowlisted routes with session, otherwise returns `caminho`. It has no field that says "this route needs admin".
- `apps/frontend/src/app/propostas/page.tsx` lines 228-233: `return (` / `<PasswordGate` / `title="Propostas"` / `description="Esta área exibe propostas comerciais com custo e margem. Digite a senha de configurações para continuar."`. `[id]/page.tsx` has the same wrapper (grep; around line 287).
- `apps/frontend/src/app/contas-receber/admin-shell.tsx` line 25: `{ href: "/propostas", label: "Propostas", icon: "file-earmark-ruled" },`. The menu entry is already visible without a password; no change needed to the menu itself. The `configuracoes/propostas` link stays behind its own gate.
- `apps/frontend/src/app/configuracoes/propostas/page.tsx` and `configuracoes/templates` also use `PasswordGate` (grep). They must keep it.

### Chatwoot prefill

- `apps/frontend/src/app/orcamento/novo/page.tsx` line 254 and 256 post `window.parent?.postMessage("chatwoot-dashboard-app:fetch-info", "*")` and the object form. The message handler and helpers `parseIncomingMessagePayload` (line 69) and `normalizeChatwootPayload` (line 95) are **local to that file (not exported)**. To reuse them, extract to `src/lib/` (touches the orcamento page) or copy them into a propostas helper.
- **Blocking gate to avoid copying:** `apps/frontend/src/app/orcamento/novo/page.tsx` line 273: `setValidationMessage("Esta página deve ser acessada através do Chatwoot");`; `apps/frontend/src/app/orcamento/page.tsx` line 272 `if (validationState !== "valid") {` and line 377 `{validationState === "invalid" && (`, which renders "Acesso Restrito ... só pode ser acessada através do Chatwoot Dashboard". So `/orcamento` blocks outside the iframe. A grep of `src/app/status/page.tsx` found no `validationState` or postMessage, so `/status` does not block. The CONTEXT asks for the `/status` access model (no password, proxy), not this UI block.
- Athos client search (`GET /athos/clientes`, `athos.service.ts` `buscarClientes`): line 1413-1416 `const hasFiltro = (nomeFilter && nomeFilter.length >= 3) || (documentoFilter && documentoFilter.length > 0) || (idclienteFilter != null ...)`. Name search needs **3 or more characters**; there is **no phone filter**. The Next proxy route `apps/frontend/src/app/api/athos/clientes/route.ts` already uses `backendFetch` (no session), so the prefill can reuse it.

### Tests that encode the old behavior

- `apps/backend/src/modules/propostas/propostas.http.test.ts` lines 102-104 `it("sem a chave admin -> 401 e nada e criado", ...)` (POST `/propostas` with `admin: null`) and lines 190-193 `// Todas exigem a chave admin.` with a loop over `/propostas/produtos?q=x`, `/propostas/assinantes`, `/propostas/clientes/5`, `/propostas` expecting 401. These flip. A grep finds 10 `admin: null` cases in total (gerar ~432-436, recuperar ~494-497, pdf ~708-713, previa ~748-752, duplicar ~777-782, status ~823-825, templates/preview ~910-912). Only the templates/preview case stays valid (it is still admin-only).
- `apps/backend/src/modules/propostas/propostas.service.test.ts`: describe blocks "ajuste MARGEM sobre o custo (D-31)" (line ~162, test at line ~260 "aplicarPercentualEmTodos troca a MARGEM por PERCENTUAL") and "aplicarPercentualEmTodos (D-11)" (line ~305). Both must be rewritten.
- `apps/backend/src/modules/propostas/propostas-calc.util.test.ts` has 25 references to PERCENTUAL (keep the util arithmetic for legacy reads; remove input-path tests).
- `apps/frontend/scripts/checar-propostas-formatadores.mjs` lines 96 and 100 assert `tiposDeAjuste` includes `"PERCENTUAL"`; line 107 `rotuloAjuste("PERCENTUAL")` must keep a label for legacy.
- `apps/frontend/scripts/checar-propostas-rotas.mjs` lines 32 (`aplicar-percentual`) and 72 (`GET aplicar-percentual`) and the "sem sessao = 401" cases must be rewritten.

## Architecture Patterns

### Flow A: Margem em todos (P56-M)

```
Browser (tabela-itens: "Aplicar margem em todos os itens", input margem)
  -> POST /api/propostas/:id/aplicar-margem   {margem}        (Next proxy, open, backendFetch)
  -> POST /propostas/:id/aplicar-margem       {margem}        (Nest, internal key only)
     PropostasService.aplicarMargemEmTodos:
       1. carregarEditavel(id)                               (RASCUNHO only, D-08)
       2. margem = parseMargemMilli(dto.margem)              (BigInt; -100 < m <= 100000)
       3. for each item (sequencia order):
            custo = milliDe(item.custoUnitario)
            if custo <= 0  -> pulados.push({...})            (no change, no error)
            else           -> calcularItemProposta({ajuste: {tipo:"MARGEM", valor}, ...})
       4. if nenhum item aplicado -> 422 (nothing to apply)
       5. one $transaction: update items (ajusteTipo "MARGEM", ajusteValor, precoUnitario, totalLinha) + proposta.totalValor
  <- PropostaDetalhe + { pulados: [{ id, nome, motivo: "SEM_CUSTO" }] }   (additive field)
```

### Flow B: Importar orcamento do Athos (P56-I)

```
Browser (modal: numero do orcamento) --GET preview (optional, recommended)--> 
  Nest: GET /propostas/orcamento-athos/:idorcamento   (static route declared BEFORE @Get(":id"))
     AthosOrcamentoService.buscarOrcamento(n)          -> SELECT only, READ ONLY tx (404 if absent)
     + new LEFT JOIN item read (warns about orphan products)  -> SELECT only
     + obterProdutoProposta per item (or one batch read)     -> SELECT only, precovendaproduto
  <- { origem: {idorcamento, status, cancelado, data, idcliente}, itens: [{idproduto, quantidade, situacao}] }

Browser (confirm) --> POST /propostas/importar-orcamento { idorcamento }   (proposed name)
  PropostasService.importarOrcamentoAthos(n):
     1. origem = buscarOrcamento(n)                                  (404 ORCAMENTO_INEXISTENTE passes through)
     2. cliente = origem.idcliente ? buscarClienteParaProposta(...) : null
          (null => keep draft without client, add aviso CLIENTE_INEXISTENTE; do NOT throw)
     3. for each orcamento item (cap 200):
          produto = obterProdutoProposta(idproduto)
          null / PRECO_INDISPONIVEL / QUANTIDADE_FRACIONADA / QUANTIDADE_INVALIDA -> aviso + skip
          else -> same snapshot as adicionarItem: precoBase = precovendaproduto,
                  custoUnitario = valorcustounitario, ajuste = null (D-01, D-03, D-12)
     4. $transaction: proposta.create({ status RASCUNHO, idorcamentoOrigem: n, idclienteAthos,
                       clienteSnapshot, itens: { create: [...] }, totalValor })   (nested create as in duplicar)
  <- PropostaDetalhe + { avisos: [...], origem: {...} }
```

Nothing in Flow B writes to Athos. `criarOrcamentoProposta` is not called.

### Flow C: Access split (P56-A)

```
Browser -> /api/propostas/... (Next)
  route.ts encaminhar():
    exigeAdmin = (GET|PATCH "config") || (POST "templates/preview")   [new helper in propostas-rotas.ts]
    if exigeAdmin:  requireAdminSession(req) ? adminBackendFetch(...) : 401
    else:           backendFetch(...)            (internal key only; no admin key, no session)
  -> Nest: PropostasController
       class: no @AdminOnly
       method @AdminOnly: GET config, PATCH config, POST templates/preview
       InternalAuthGuard (global) on every route
```

### Flow D: Chatwoot prefill (inside P56-A)

```
/propostas/<id> loaded inside Chatwoot iframe
  -> window.parent.postMessage("chatwoot-dashboard-app:fetch-info", "*")      (same as /orcamento/novo)
  <- message with conversation/contact
  -> nome (>= 3 chars) -> GET /api/athos/clientes?nome=...                  (existing open proxy)
       1 match  -> suggest; user confirms -> PATCH /api/propostas/:id { idclienteAthos }
       0 or >1  -> show list; never auto-attach an ambiguous client
```

### Recommended Project Structure (touched files only)

```
apps/backend/prisma/migrations/<ts>_add_proposta_idorcamento_origem/migration.sql   (new)
apps/backend/prisma/schema.prisma                                                    (Proposta.idorcamentoOrigem; fix ajusteTipo comment)
apps/backend/src/modules/propostas/
  dto/propostas.dto.ts            (AjusteItemDto: drop PERCENTUAL; AplicarMargemDto; ImportarOrcamentoDto)
  propostas.controller.ts         (remove class @AdminOnly; method-level on config/templates; new routes)
  propostas.service.ts            (resolverAjuste without PERCENTUAL; aplicarMargemEmTodos; importarOrcamentoAthos; origin in detail/listing)
  propostas-calc.util.ts          (keep PERCENTUAL read path; no logic change expected)
apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts
                                  (new read-only SQL with LEFT JOIN for orphan detection; do NOT change SQL_LER_ITENS)
apps/frontend/src/app/api/propostas/[[...path]]/route.ts     (split open vs admin)
apps/frontend/src/lib/propostas-rotas.ts                     (allowlist: aplicar-margem, importar-orcamento, orcamento-athos/:id; exigeAdmin)
apps/frontend/src/app/propostas/page.tsx, [id]/page.tsx       (remove PasswordGate; import modal; origin display; Chatwoot prefill)
apps/frontend/src/app/propostas/_componentes/tabela-itens.tsx (margem bar; drop PERCENTUAL option; legacy label)
apps/frontend/src/app/propostas/_shared/formatadores.ts, tipos.ts
```

### Pattern 1: Per-item skip with a single response

Use the existing `calcularItemProposta` for each item and catch only the "no cost" case, so other errors (bad margin, bad quantity) still reject the whole call:

```ts
// Source: propostas-calc.util.ts resolverPrecoUnitarioCentavos (lines 166-175) and propostas.service.ts recalcularItem (lines 604-615)
const pulados: Array<{ id: string; nome: string; motivo: "SEM_CUSTO" }> = [];
for (const item of proposta.itens) {
  if (milliDe(item.custoUnitario) <= 0n) {          // custo NULL/zero = sem custo (D-12)
    pulados.push({ id: item.id, nome: item.nome, motivo: "SEM_CUSTO" });
    continue;
  }
  const calculo = this.recalcularItem(item, milliDe(item.quantidade), { tipo: "MARGEM", valor });
  // collect precoUnitario/totalLinha for the transaction
}
```

Note: `valor` must come from `parseMargemMilli` (out-of-range margin must reject the whole call before the loop, as `aplicarPercentualEmTodos` does at lines 693-698).

### Pattern 2: Additive migration (idempotent, same style as the Phase 55 and pdf-template migrations)

```sql
-- Fase 56: origem do orcamento importado (aditiva e idempotente).
ALTER TABLE "Proposta" ADD COLUMN IF NOT EXISTS "idorcamentoOrigem" INTEGER;
```

The idempotent column pattern is the one already used in `prisma/migrations/20261128120000_add_pdf_template_familia/migration.sql` line 16: `ALTER TABLE "PdfTemplate" ADD COLUMN IF NOT EXISTS "familia" "PdfTemplateFamilia" NOT NULL DEFAULT 'ORCAMENTO';`. The new column has no default, so existing rows get NULL (= "sem origem"), which matches the CONTEXT.

### Pattern 3: Method-level admin guard

```ts
// Source: propostas.controller.ts (class-level @AdminOnly at line 61) and security/admin.decorator.ts
@Get("config")
@AdminOnly()
async obterConfig() { ... }
```

Remove the class-level decorator at line 61 and add `@AdminOnly()` to the three admin handlers (GET config line 78, PATCH config line 84, POST templates/preview line 120). Keep `@ApiHeader({ name: "x-admin-api-key", required: true })` only on those handlers if Swagger should reflect it.

### Anti-Patterns to Avoid

- **Copying the Chatwoot `validationState` gate from `/orcamento/novo` into `/propostas`.** It blocks direct access and is not part of the agreed model (Q1).
- **Changing `SQL_LER_ITENS` to a LEFT JOIN.** The IA read path (`buscarOrcamento` consumers) would start returning items with `descricao` null. Add a separate query.
- **Using `adminBackendFetch` for open routes.** It sends the admin key to routes that no longer need it. Use `backendFetch` for open routes.
- **Putting the new POST route after `@Post(":id/...")` declarations without checking order.** For GET, `@Get(":id")` at controller line 145 would catch a one-segment static path; declare static GETs before it.
- **Letting the importer throw on a missing Athos client.** `montarDadosCabecalho` throws `CLIENTE_INEXISTENTE`; the importer must catch it and continue without a client.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Margin price math | A new formula or float `Math.ceil` | `ajustarPrecoCentavos` + `parseMargemMilli` (propostas-calc.util.ts) | Already BigInt, already tested (D-23, D-31) |
| Athos read-only guarantee | Raw `pool.query` without the wrapper | `lerSomenteLeitura` (athos-orcamento.service.ts) | Enforces `SET TRANSACTION READ ONLY`, statement timeout, ROLLBACK, host guard |
| Product validity and price snapshot | Custom SQL per import | `obterProdutoProposta` (SELECT with `precovendaproduto`, `statusproduto`, `vendeproduto`) | Same rules as "adicionar item" (D-01, D-05) |
| Orcamento header/items/payments read | New header parser | `buscarOrcamento` (404 `ORCAMENTO_INEXISTENTE`, `status`, `cancelado`) | Already used by the Fase 44 read path |
| Client snapshot | Manual `clienteSnapshot` build | `this.athos.buscarClienteParaProposta` | Keeps the D-25 razao social rules |
| Admin vs open route gating | Ad hoc `if` in the Next route | One pure decision function (`decidirAcessoProxy` + helper) with a checker script | Existing pattern; testable with `checar-propostas-rotas.mjs` |
| Chatwoot payload parsing | Re-invent it | Extract `parseIncomingMessagePayload` / `normalizeChatwootPayload` from `orcamento/novo/page.tsx` (lines 69, 95) into a shared module | Same message formats; avoids drift |
| Confirmation dialog | `window.prompt` / new library | Plain modal like `_componentes/confirmar-lancamento.tsx` | Existing UX pattern; no dependency |

**Key insight:** every risky piece (money, Athos reads, gating) already has one correct implementation. The phase is wiring, not new mechanics.

## Common Pitfalls

### Pitfall 1: Legacy PERCENTUAL items are recomputed on every edit (CONFLICT)

**What goes wrong:** CONTEXT says legacy PERCENTUAL items keep the saved price and "nunca recalculado". Current code (`atualizarItem`, line 650 `let ajuste: AjustePreco | null = ajusteArmazenado(item);` then line 658 `this.recalcularItem(item, qMilli, ajuste)`) recomputes them on any edit (quantity, name, description).
**Why it happens:** `atualizarItem` always recalculates from `ajusteArmazenado`.
**How to avoid:** Decide explicitly. Recommended (matches the literal CONTEXT): if `item.ajusteTipo === "PERCENTUAL"`, keep `precoUnitario` as stored and recompute only `totalLinha` from the new quantity. Alternative: keep recomputing; this is safe only while the PERCENTUAL branch stays in `resolverPrecoUnitarioCentavos`. The planner must pick one and write a test.
**Warning signs:** a legacy item's price changes after a name-only edit.

### Pitfall 2: Orphan products vanish from the orcamento read

**What goes wrong:** `SQL_LER_ITENS` (lines 319-322) uses `JOIN produto`. An orcamento item whose product row no longer exists is not returned, so `buscarOrcamento().itens` is shorter than the Athos orcamento and no warning is possible.
**How to avoid:** Add a dedicated read (`FROM orcamento_item i LEFT JOIN produto p ON ...`) inside `lerSomenteLeitura`, used only by the import preview/import. Keep `SQL_LER_ITENS` unchanged.
**Warning signs:** imported proposal has fewer items than the orcamento and no aviso.

### Pitfall 3: Margin zero does not mean "clear"

**What goes wrong:** `aplicarPercentualEmTodos` treats `0` as "limpar ajustes" (service line 699-701). For margem, D-31 says 0% = preco igual ao custo (ceil). Copying the old branch would clear adjustments instead.
**How to avoid:** Remove the `limpar` branch from the margem method. Keep the UI hint in sync (the current hint in `tabela-itens.tsx` says "Use 0 para limpar os ajustes").
**Warning signs:** margin 0 sets `ajusteTipo` to null.

### Pitfall 4: One no-cost item fails the whole batch

**What goes wrong:** `recalcularItem` converts `CUSTO_INDISPONIVEL` into a 422 for the whole call (`converterErroCalculo`, service lines 604-615).
**How to avoid:** Check `custoUnitario <= 0` before calling the calc (Pattern 1). Only parse errors on the margin should reject the call.
**Warning signs:** one product without cost blocks "aplicar margem em todos".

### Pitfall 5: Proxy allowlist and auth are one decision, but two places must agree

**What goes wrong:** `rotaPropostaPermitida` (`propostas-rotas.ts`) decides which routes exist. `encaminhar` (`route.ts`) decides auth. If the new admin routes are not marked in the proxy, `config` becomes open at the Next layer (the backend would still reject without `x-admin-api-key`, but only if the controller keeps method-level `@AdminOnly`).
**How to avoid:** Add the `exigeAdmin` derivation in the same module as the allowlist and test both with `checar-propostas-rotas.mjs`.
**Warning signs:** `GET /api/propostas/config` returns 200 without a cookie.

### Pitfall 6: Route order in Nest

**What goes wrong:** A new one-segment static GET (for example `orcamento-athos` with a body-less preview) placed after `@Get(":id")` (controller line 145) is matched by `:id` and fails `ParseUUIDPipe` with 400.
**How to avoid:** Declare new static routes before `@Get(":id")`. Also, a POST `importar-orcamento` must not be shadowed by any `@Post(":id")` (none exists today, but keep it static and early).

### Pitfall 7: Client removed from Athos

**What goes wrong:** `montarDadosCabecalho` (service lines 431-436) throws `CLIENTE_INEXISTENTE` (422) when the orcamento's `idcliente` no longer exists.
**How to avoid:** In the importer, call `buscarClienteParaProposta` inside try/catch (or check null) and add an aviso; leave `idclienteAthos` null (the draft then needs a client before `gerar`, which already returns `CLIENTE_OBRIGATORIO`, service line ~761).

### Pitfall 8: Athos client search needs 3 characters and has no phone filter

**What goes wrong:** The Chatwoot prefill often has only a phone number or a short name. `buscarClientes` ignores name queries shorter than 3 characters (`athos.service.ts` line 1414 `(nomeFilter && nomeFilter.length >= 3)`).
**How to avoid:** Prefill name only when length >= 3; never attach automatically when the result count is not exactly 1; show a list for the user to choose.

### Pitfall 9: Athos is PostgreSQL 9.0.5; the local clone is PG14

**What goes wrong:** The clone `athos-teste` runs PG14 (project memory). A query that passes the clone integration test can still fail on production 9.0.5 (for example, features added after 9.0).
**How to avoid:** Restrict new SQL to constructs already used in the existing `SQL_*` constants of `athos-orcamento.service.ts` (`ANY($1::int[])`, `LEFT JOIN`, `COALESCE`, `to_char`, `ILIKE` with `$n` parameters). Do not add `FILTER`, `LATERAL` or JSON functions. Treat the clone as necessary but not sufficient (see Assumptions A1).
**Warning signs:** `ERRO_BANCO` from the production Athos only.

### Pitfall 10: Duplicate imports are allowed and not warned

**What goes wrong:** Importing the same orcamento twice creates two drafts with the same origin. The CONTEXT does not forbid it.
**How to avoid:** Recommended: no unique index (legitimate re-quotes exist); optionally return an aviso when another proposta with the same `idorcamentoOrigem` exists (open question Q3).

### Pitfall 11: `idorcamentoOrigem` leaking into the PDF

**What goes wrong:** `obterParaPdf` returns the whole Prisma row cast to `PropostaParaPdf` (service line 363-364). Only `montarContextoProposta` (`propostas-pdf.util.ts` line 297+) whitelists fields. Adding fields to the object is safe; reading them into the PDF is not.
**How to avoid:** Do not add the field to `montarContextoProposta`; add a test that the rendered context has no origin key.

### Pitfall 12: Public exposure of signer CPF and client data

**What goes wrong:** `GET /propostas/assinantes` returns `cpf` for each signer (`AssinanteRecente` interface, service lines 156-160: `nome`, `cargo`, `cpf`). After the split, these routes need only the internal key. Anyone who can reach the Next app can read them.
**How to avoid:** Accepted risk by the CONTEXT for the proposal routes; the planner should still consider keeping `assinantes` admin-only (it is not config) and record the decision. See Security Domain.

### Pitfall 13: Frontend type union after removing PERCENTUAL

**What goes wrong:** Legacy items still return `ajuste.tipo === "PERCENTUAL"` (`ajusteArmazenado`). If the select options drop PERCENTUAL, the control shows the wrong option or no option.
**How to avoid:** Keep a read-only label (`rotuloAjuste`, `formatadores.ts`) for PERCENTUAL, but do not offer it in `tiposDeAjuste`. Render legacy items as text "Percentual % (legado)" without an editable select value.

## Code Examples

### Route allowlist additions (proposed, shape from `propostas-rotas.ts` lines 30-50)

```ts
// Source: apps/frontend/src/lib/propostas-rotas.ts lines 30-34 and 42-49 (current shape)
if (n === 1) {
  const [a] = segmentos;
  if (m === "POST" && a === "importar-orcamento") return true;            // proposed name
  // ...existing branches...
}
if (n === 2) {
  const [a, b] = segmentos;
  if (a === "orcamento-athos" && ehInteiro(b)) return m === "GET";         // proposed preview
  if (ehUuid(a) && b === "aplicar-margem") return m === "POST";            // replaces aplicar-percentual (line 43)
  // ...
}
```

### Admin predicate for the proxy (proposed)

```ts
// Routes that still need sessao admin + x-admin-api-key (CONTEXT: config GET/PATCH, templates/preview).
export function rotaExigeAdmin(metodo: string, segmentos: string[]): boolean {
  const m = String(metodo).toUpperCase();
  if (segmentos.length === 1 && segmentos[0] === "config") return m === "GET" || m === "PATCH"; // line 34 shape
  if (segmentos.length === 2 && segmentos[0] === "templates" && segmentos[1] === "preview") return m === "POST"; // line 49 shape
  return false;
}
```

### Read-only orphan-aware item query (proposed; identifiers verbatim from `SQL_LER_ITENS`, lines 319-322)

```sql
SELECT i.sequenciaitem, i.idproduto, p.descricaoproduto, i.quantidadeitem
  FROM orcamento_item i LEFT JOIN produto p ON p.idproduto = i.idproduto
 WHERE i.idorcamento = $1 ORDER BY i.sequenciaitem
```

Run only through `lerSomenteLeitura`. Use `$1` for the number. PG 9.0.5 compatibility is ASSUMED (A1).

### Margin application call (values verbatim from `propostas-calc.util.ts` line 44 and line 168)

```ts
// export type AjustePreco = { tipo: "PERCENTUAL" | "VALOR" | "MARGEM"; valor: number | string };   (line 44)
// } else if (ajuste.tipo === "MARGEM") {                                                          (line 168)
const calculo = calcularItemProposta({
  precoBaseMilli: milliDe(item.precoBase),
  ajuste: { tipo: "MARGEM", valor: margemTexto },
  qMilli: milliDe(item.quantidade),
  custoMilli: milliDe(item.custoUnitario),
});
```

### Nest method-level guard (decorator from `security/admin.decorator.ts`)

```ts
@Get("config")
@AdminOnly()
@ApiOperation({ summary: "Dados bancarios impressos no PDF da proposta (Configuracoes > Propostas)" })
async obterConfig(): Promise<ConfigBancariaProposta> { ... }
```

## State of the Art (what this phase replaces)

| Old Approach | Current Approach (this phase) | Impact |
|--------------|-------------------------------|--------|
| `POST :id/aplicar-percentual` ("Aplicar % em todos") | `POST :id/aplicar-margem` (margin over cost, per-item skip) | Route, service method, proxy allowlist (`propostas-rotas.ts` line 43), UI bar, tests |
| Item adjustment PERCENTUAL (input) | MARGEM and VALOR only; PERCENTUAL read-only for legacy | DTO line 91, service `resolverAjuste`, selector options |
| Class-level `@AdminOnly` on `PropostasController` (controller line 61) | Method-level on config and templates preview | Backend tests that expect 401 without admin key |
| `requireAdminSession` + `adminBackendFetch` for all propostas routes | Open routes use `backendFetch`; admin routes keep the cookie + admin key | Proxy `encaminhar`, `decidirAcessoProxy` |
| `PasswordGate` on `/propostas` and `/propostas/[id]` | No gate | `propostas/page.tsx` lines 228-233 and `[id]/page.tsx` wrappers |

**Deprecated/outdated in the repo after this phase:**
- `AplicarPercentualDto` and the `aplicarPercentualEmTodos` service method: remove (or keep only if a test asserts 404).
- `schema.prisma` comment on `ajusteTipo` (line 695): stale, update text.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | Backend jest, frontend `.mjs` checks (Node >= 22.18 for type stripping) | yes | v22.22.1 (`node --version`) | — |
| backend node_modules | jest, tsc, prisma | yes | — | — |
| frontend node_modules | `.mjs` checks, next build | yes | — | — |
| Docker | `validar-migration-descartavel.sh` (disposable PG container) | yes (`docker ps` works) | — | Run the migration SQL against any local disposable PG |
| psql | migration script | yes (command found) | — | — |
| Athos clone `athos-teste` (127.0.0.1:5440, PG14) | Clone integration tests (`ATHOS_IT_CLONE=1`) | yes (`athos-teste Up 2 weeks`) | PG14 (not 9.0.5) | — |
| Athos production (192.168.33.198, PG 9.0.5) | NOT to be used by tests or research | — | 9.0.5 | Never write; do not connect for testing |
| Chatwoot dashboard app (URL registration) | Opening Propostas inside Chatwoot | external, not verified | — | Open the URL directly (no gate in `/propostas`) |

**Missing dependencies with no fallback:** none for code work.
**Missing dependencies with fallback:** none. The Chatwoot registration is external and needs the user (Q4).

## Validation Architecture

> `workflow.nyquist_validation` is absent from `.planning/config.json` (treated as enabled).

### Test Framework

| Property | Value |
|----------|-------|
| Backend framework | Jest 30 + ts-jest (`apps/backend/jest.config.js`, `testRegex: '.*\\.test\\.ts$'`, `rootDir: 'src'`) |
| Frontend framework | No Jest. Plain Node assert scripts in `apps/frontend/scripts/*.mjs` (Node >= 22.18) |
| Config files | `apps/backend/jest.config.js`; root `package.json` scripts: `"test": "npm --workspace @orcamento/backend run test"` |
| Quick run (backend propostas) | `npx jest --config apps/backend/jest.config.js apps/backend/src/modules/propostas --no-coverage` |
| Quick run (frontend checks) | `node apps/frontend/scripts/checar-propostas-rotas.mjs && node apps/frontend/scripts/checar-propostas-formatadores.mjs` |
| Full suite | `npm test` (root) — backend jest; then the frontend `.mjs` checks |

**Baseline measured this session (no code changed):**
- `npx jest --config apps/backend/jest.config.js apps/backend/src/modules/propostas apps/backend/src/modules/integrations/athos/athos-orcamento-proposta-leitura.test.ts --no-coverage` → **10 suites passed, 2 skipped; 315 tests passed, 5 skipped** (~13 s). Expected stderr noise (logged `PayloadTooLargeError` and Nest error logs) comes from tests that assert errors.
- `node apps/frontend/scripts/checar-propostas-rotas.mjs` → "Checagem das rotas de propostas concluida." (exit 0)
- `node apps/frontend/scripts/checar-propostas-formatadores.mjs` → `OK ...` lines (exit 0)

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| P56-M1 | MARGEM math (ceil, 0% = custo, 350% of 15,60 = 70,20, limits -100 < m <= 100000) | unit | `npx jest --config apps/backend/jest.config.js apps/backend/src/modules/propostas/propostas-calc.util.test.ts` | Yes; add cases |
| P56-M2 | PERCENTUAL rejected in DTO and service input (400/422) | unit + HTTP | `npx jest ... propostas.http.test.ts propostas.service.test.ts` | Yes; rewrite |
| P56-M3 | `aplicarMargemEmTodos`: skips no-cost items, reports them, 0 does not clear, transaction totals | unit | `npx jest ... propostas.service.test.ts -t "margem"` | Yes; rewrite the `aplicarPercentualEmTodos` describe blocks |
| P56-M4 | Route `POST :id/aplicar-margem` 200 / 404 for old route / 401 without internal key | HTTP | `npx jest ... propostas.http.test.ts` | Yes; update |
| P56-M5 | Adjustment selector shows no PERCENTUAL option; legacy label kept | frontend script | `node apps/frontend/scripts/checar-propostas-formatadores.mjs` | Yes; update lines 96, 100, 107 |
| P56-M6 | Proxy allowlist: `aplicar-margem` allowed, `aplicar-percentual` 404 | frontend script | `node apps/frontend/scripts/checar-propostas-rotas.mjs` | Yes; update lines 32, 72 |
| P56-I1 | Import happy path: products/quantities/idcliente, price = precovendaproduto, discount ignored, `idorcamentoOrigem` set | unit (mock `AthosOrcamentoService`) | `npx jest ... propostas.service.test.ts -t "importar"` | No; Wave 0 |
| P56-I2 | Warnings: orphan item, inactive product, fractional quantity, missing client, orcamento convertido/cancelado | unit | same | No; Wave 0 |
| P56-I3 | 404 for missing orcamento (`ORCAMENTO_INEXISTENTE`), nothing created | unit + HTTP | `npx jest ... propostas.http.test.ts` | No; Wave 0 |
| P56-I4 | Read-only against Athos: no write SQL in the import path (assert the code path only calls `lerSomenteLeitura`-wrapped methods; grep `INSERT|UPDATE|DELETE` in the new code) | unit (spy) + static grep | `npx jest ... athos-orcamento.service.test.ts` plus `grep -nE "INSERT|UPDATE|DELETE" apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts` (review manually) | Partial; add spy test |
| P56-I5 | New Athos read SQL works on the clone | clone integration (gated) | `ATHOS_IT_CLONE=1 ATHOS_PG_HOST=127.0.0.1 ATHOS_PG_PORT=5440 ATHOS_PG_DB=athos ATHOS_PG_USER=postgres ATHOS_PG_PASS=<clone-password> npm --workspace @orcamento/backend run test -- athos-proposta-leitura.clone --no-coverage` (copy the pattern of `athos-proposta-leitura.clone.it.test.ts`) | No; Wave 0 (new file, e.g. `athos-orcamento-importacao.clone.it.test.ts`) |
| P56-I6 | Migration additive and idempotent, column added | migration check | `apps/backend/scripts/validar-migration-descartavel.sh apps/backend/prisma/migrations/<ts>_add_proposta_idorcamento_origem Proposta 31 apps/backend/prisma/migrations/20261128130000_add_proposta_comercial` (needs Docker; script applies the prerequisite once, then the new migration twice) | No; Wave 0 |
| P56-I7 | `idorcamentoOrigem` not in PDF context | unit | `npx jest ... propostas-pdf.test.ts` | Yes; add assertion |
| P56-A1 | Open routes reachable with internal key only; config/templates need admin | HTTP | `npx jest ... propostas.http.test.ts` | Yes; rewrite the `admin: null` cases (about 10) |
| P56-A2 | Proxy: no session on open routes → allowed; config without session → 401 | frontend script | `node apps/frontend/scripts/checar-propostas-rotas.mjs` | Yes; rewrite |
| P56-A3 | Chatwoot prefill: payload parsing and "never auto-attach ambiguous client" | frontend script (if extracted) + manual | `node apps/frontend/scripts/checar-propostas-chatwoot.mjs` (to create) + manual iframe check | No; Wave 0 |
| P56-A4 | Frontend type/build still compiles | build | `npm --workspace @orcamento/frontend run build` (slow; run at wave end) and `npm --workspace @orcamento/backend run build` | Existing scripts |

### Sampling Rate
- **Per task commit:** the single jest file touched by the task (`npx jest --config apps/backend/jest.config.js <file> --no-coverage`) and the relevant `.mjs` script.
- **Per wave merge:** `npx jest --config apps/backend/jest.config.js apps/backend/src/modules/propostas apps/backend/src/modules/integrations/athos --no-coverage` plus both `.mjs` checks.
- **Phase gate:** full `npm test` green, both `.mjs` checks green, migration script green, clone IT green (with `ATHOS_IT_CLONE=1`), and a manual check of `/propostas` in a browser without a password and inside Chatwoot.

### Wave 0 Gaps
- [ ] New unit test cases for import in `apps/backend/src/modules/propostas/propostas.service.test.ts` (fake `AthosOrcamentoService` returning `buscarOrcamento` / `obterProdutoProposta` results) — covers P56-I1..I3.
- [ ] New clone IT file for the orphan-aware item read, gated like `athos-proposta-leitura.clone.it.test.ts` (`describe` only when `ATHOS_IT_CLONE === "1"`, host lock 127.0.0.1:5440) — covers P56-I5.
- [ ] `apps/backend/prisma/migrations/<ts>_add_proposta_idorcamento_origem/migration.sql` — covers P56-I6.
- [ ] `apps/frontend/scripts/checar-propostas-chatwoot.mjs` if the payload helpers are extracted — covers P56-A3.
- [ ] Rewrite the HTTP and rotas checks listed above (they encode the old 401 model).
- [ ] `propostas-pdf.test.ts` assertion that the origin number is not on the PDF context — covers P56-I7.

*(If the planner adds no clone test, mark P56-I5 manual-only and justify.)*

## Security Domain

> `security_enforcement` is absent from `.planning/config.json` (treated as enabled).

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no change in auth mechanism for config; proposal routes lose the admin session requirement | Internal API key (`InternalAuthGuard`, `timingSafeEqual`) for server-to-server; admin cookie unchanged for config |
| V3 Session Management | yes (admin cookie still used for config/templates) | Existing HMAC cookie `requireAdminSession` / `isValidSessionToken`; unchanged |
| V4 Access Control | yes — this phase changes the model | Explicit route-by-route classification in one place (`rotaExigeAdmin`) + method-level `@AdminOnly` on config/templates; checker script |
| V5 Input Validation | yes | DTO with `class-validator` (`idorcamento` integer 1..2147483647; margin `@IsNumber({ maxDecimalPlaces: 3 })`, range); existing parsers `parseMargemMilli` and the `MAX_INT4` guard in `obterProdutoProposta` |
| V6 Cryptography | no new crypto | Never hand-roll; existing HMAC and `timingSafeEqual` only |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Unauthenticated `POST :id/gerar` writes an orcamento to production Athos | Tampering / Elevation | Accepted by user (CONTEXT). Keep `PROPOSTA_ESCRITA_ATIVA` kill-switch (D-30), `confirmar: true` DTO, UI ciencia checkbox; server-side `INTERNAL_API_KEY` only |
| Unauthenticated read of signer CPF (`GET /propostas/assinantes`) and client data | Information disclosure | Accepted for the proposal routes by user; recommend keeping `assinantes` and `:id` detail behind admin or documenting the risk (Q5) |
| SQL injection in the origin number | Tampering | Parameterized `$1` only; integer parsed before SQL (`Number.isSafeInteger` check in `buscarOrcamento`) |
| Writes to Athos by the import | Tampering | Import uses only `lerSomenteLeitura` paths; add a unit spy test that `criarOrcamentoProposta` and `criarOrcamento` are never called |
| Admin key leaked to browser or open routes | Information disclosure | Open routes use `backendFetch` (internal key only); `adminBackendFetch` only for config/templates |
| Large import causing many Athos round trips | DoS | Cap at `MAX_LINHAS_PROPOSTA` (200) and a single batch product read preferred over N transactions |
| Stale or ambiguous Chatwoot client attached to a proposal | Integrity | Never auto-attach when results != 1; user confirms |
| Enumeration of routes via 401/404 | Information disclosure | Existing proxy returns 401 before allowlist; keep order |

## Assumptions Log

> Claims tagged `[ASSUMED]` in this research. Each needs confirmation before it becomes a locked decision.

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | New Athos SQL that works on the PG14 clone also works on PostgreSQL 9.0.5 if it uses only constructs already present in `SQL_*` constants | Pitfall 9 / Validation | Production `ERRO_BANCO` on the import preview; the clone cannot prove 9.0.5 compatibility |
| A2 | `statusorcamento = true` means "convertido" and `NULL` means "aberto" (the code's labels; semantics not checked against the Athos schema) | Current-State / import warnings | Wrong status text in the aviso ("ja vendido" may be incorrect) |
| A3 | `Proposta` currently has 30 columns, so the validation script's expected count after adding `idorcamentoOrigem` is 31 (counted from migration `20261128130000_add_proposta_comercial`) | Validation | Script reports a count mismatch; re-count with the script output |
| A4 | The Chatwoot dashboard app is (or will be) configured to load `/propostas` in an iframe; registration is outside the repo | Environment / Q4 | Prefill never triggers in Chatwoot |
| A5 | `usuario_leitura` (Athos read user) can SELECT `orcamento`, `orcamento_item`, `produto` (already true for Fase 44 reads per project memory) | Standard stack | Permission error (`42501`) on the import read; mapped to `PERMISSAO_NEGADA` already |
| A6 | Deployments without `CONFIG_PANEL_PASSWORD` make `requireAdminSession` return true (code path read; deploy config not checked) | Access split | Config reachable without cookie in such deployments (backend key still required) |
| A7 | `pg` version and Athos PG configuration details were not read this session | Standard stack | None for the plan; listed for completeness |

**If this table is non-empty:** A1, A2 and A4 need user or DBA confirmation before the affected tasks are locked. A3 is resolved by running the migration script.

## Open Questions

1. **Q1 — Chatwoot-only UI gate on /propostas?**
   - What we know: `/orcamento` and `/orcamento/novo` block outside the iframe with "Acesso Restrito ... Chatwoot Dashboard" (`orcamento/page.tsx` line 377, `orcamento/novo/page.tsx` line 273). `/status` does not (grep).
   - What's unclear: CONTEXT says "mesmo acesso de /orcamento e /status" (mechanism) and "abrir dentro do Chatwoot" (feature). Does the user want Propostas to be Chatwoot-only in the UI as well?
   - Recommendation: no blocking gate on `/propostas` (the mechanism is the proxy; prefill is optional). Ask the user to confirm (text question in pt-BR per project memory).

2. **Q2 — Does `duplicar` copy `idorcamentoOrigem`?**
   - What we know: `duplicar` copies fields one by one (service lines 1001-1040) and sets `duplicadaDeId`.
   - Recommendation: copy it (the duplicate re-quotes the same orcamento; `duplicadaDeId` already tracks the chain).

3. **Q3 — Warn on re-import of the same orcamento?**
   - Recommendation: allow; return an aviso listing existing proposals with the same origin; no unique index.

4. **Q4 — Chatwoot dashboard-app registration.**
   - The URL configured in Chatwoot for the dashboard app is not in the repo. The user must register `/propostas` (or the conversation-scoped URL) there. Not a code task.

5. **Q5 — Keep `GET /propostas/assinantes` (cpf) and `GET /propostas/:id` admin-only?**
   - CONTEXT says "demais rotas ficam com a chave interna global". Confirm that signer CPF and client snapshot may be open to anyone who reaches `/propostas`.

6. **Q6 — Legacy PERCENTUAL edits (Pitfall 1).**
   - Options: (A, recommended) keep the stored price and recompute only the line total; (B) keep recomputing with the legacy formula.

7. **Q7 — Import of an orcamento with more than 200 items.**
   - Options: 422 with message (recommended, explicit) or import the first 200 with aviso.

8. **Q8 — Margem 0% semantics in the UI.**
   - D-31 says 0% = custo. Confirm the hint text changes accordingly (old text said 0 clears).

9. **Q9 — Import preview before creation.**
   - Recommended: modal calls the GET preview first (shows status, avisos per item), then creates. Confirm UX.

## Sources

### Primary (read this session — HIGH for code structure)
- `.planning/phases/56-.../56-CONTEXT.md` and `56-DISCUSSION-LOG.md` — user decisions (locked)
- `.planning/phases/55-.../55-CONTEXT.md` — Phase 55 decisions D-01..D-31
- `.planning/todos/pending/2026-11-28-proposta-tirar-ajuste-percentual.md`, `...-importar-orcamento-do-athos.md`, `...-senha-de-propostas-para-funcionario.md`
- `apps/backend/src/modules/propostas/propostas.controller.ts` (Read)
- `apps/backend/src/modules/propostas/dto/propostas.dto.ts` (Read)
- `apps/backend/src/modules/propostas/propostas-calc.util.ts` (Read)
- `apps/backend/src/modules/propostas/propostas.service.ts` (Read in ranges 1-240, 240-740, 738-887, 1001-1006, 1100-1105; other ranges via shell read)
- `apps/backend/src/modules/integrations/athos/athos-orcamento.service.ts` (Read: 33-54, 230-390, 1095-1395; shell read elsewhere)
- `apps/backend/src/modules/integrations/athos/athos.service.ts` (Read: 1399-1416)
- `apps/backend/src/modules/security/admin.decorator.ts`, `internal-auth.guard.ts`, `admin-auth.guard.ts` (shell read)
- `apps/backend/src/modules/app.module.ts` (shell read, lines 60-75)
- `apps/backend/prisma/schema.prisma` (Read 694-697); migrations `20261128130000_add_proposta_comercial` (Read 17-18), `20261128120000_add_pdf_template_familia` (Read 13-16)
- `apps/backend/scripts/validar-migration-descartavel.sh` (Read 1-12)
- `apps/backend/src/modules/propostas/propostas.http.test.ts` (Read 100-104, 190-193)
- `apps/frontend/src/app/api/propostas/[[...path]]/route.ts` (Read 14-25); `apps/frontend/src/lib/propostas-rotas.ts` (Read 14-59); `apps/frontend/src/lib/admin-session.ts` (Read 78-88)
- `apps/frontend/src/app/propostas/page.tsx` (Read 228-233), `_componentes/tabela-itens.tsx` (Read 36-39, 340-341), `_shared/formatadores.ts` (Read 78-84), `_shared/tipos.ts` (Read 46-48)
- `apps/frontend/src/app/orcamento/novo/page.tsx` (Read 270-275), `apps/frontend/src/app/orcamento/page.tsx` (Read 272, 376-379)
- `apps/frontend/src/app/contas-receber/admin-shell.tsx` (Read 22-27)
- `apps/backend/package.json`, `apps/frontend/package.json` (Read)
- Project memory (provided in context): `memory/athos_postgres_9_0_5.md` — Athos is PG 9.0.5 in production; clone `athos-teste` is PG14; production host must not be written
- Test runs (this session): backend jest propostas baseline; `checar-propostas-rotas.mjs` and `checar-propostas-formatadores.mjs` baseline

### Secondary (grep / shell read — MEDIUM)
- `apps/frontend/scripts/checar-propostas-rotas.mjs`, `checar-propostas-formatadores.mjs` (structure and line references from grep)
- `apps/backend/src/modules/integrations/athos/athos-proposta-leitura.clone.it.test.ts` (header only; gating pattern)
- `apps/backend/src/modules/propostas/propostas.service.test.ts` (describe names from grep)

### Tertiary (training knowledge — LOW, see Assumptions)
- PostgreSQL 9.0 feature availability for new SQL (A1) — [ASSUMED]

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — versions read from package.json this session
- Architecture (margem, import, access split): HIGH — code paths read; the only design conflicts are listed as questions
- Athos SQL on PG 9.0.5: MEDIUM — clone is PG14; production constraint argued from code and project memory
- Pitfalls: HIGH for code-level pitfalls (verified by reading); MEDIUM for UX pitfalls (need user answers)
- Chatwoot registration: LOW — external

**Research date:** 2026-11-28
**Valid until:** 2026-12-28 (stable code paths; re-check if `propostas` files change before planning)
